import {recordHistory} from "./history.mjs";
import {initEvaluation,criticalPatch,algorithmPatch} from "./evaluation.mjs";
import {evaluate,nextAutomationAt} from "./automation.mjs";
import engine from "../../app/server/services/simulation-engine.js";
import {CASES} from "./cases.mjs";
import {measures,assessments,algorithms} from "./catalog.mjs";
const {curveFactor, VALUE_KEYS}=engine;
export {VALUE_KEYS};
export const LIMIT_MS=4*60*60*1000;
const clone=x=>structuredClone(x);
export const RANGES={hr:[0,300],spo2:[0,100],rr:[0,100],systolic:[0,300],diastolic:[0,200],temp:[20,45],etco2:[0,20],glucose:[0,800]};
const rhythms=["sinus","svt","vt","vf","asystole","stemi","bigeminy","torsades","av1","av2mobitz1","av2mobitz2","av3"];
const keys=Object.keys(RANGES), curves=["linear","smooth","fast","delayed"];
const fail=m=>{throw Object.assign(Error(m),{status:400})};
const conflicts=m=>{throw Object.assign(Error(m),{status:409})};
const check=(k,v)=>{if(!keys.includes(k)||typeof v!=="number"||!Number.isFinite(v)||v<RANGES[k][0]||v>RANGES[k][1])fail("Ungültiger Vitalparameter: "+k);return v;};
export function initial(now=Date.now(),id="normal",preset,variantIndex=null){
  const p=preset||(Object.hasOwn(CASES,id)?CASES[id]:null);if(!p)fail("Unbekannter Fall");
  if(p.caseMode==="algorithm"&&!algorithms.paths.some(a=>a.id===p.algorithmId))fail("CPR-Checkliste fehlt oder ist nicht im Cloud-Katalog vorhanden.");
  const variant=variantIndex==null?null:p.variants?.[variantIndex];
  if(variantIndex!=null&&(!Number.isInteger(variantIndex)||!variant))fail("Unbekannte Fallvariante");
  const values=Object.fromEntries(keys.map(k=>[k,check(k,variant?.values?.[k]??p.values[k])]));
  const caseDefinition=clone(p);
  return {version:0,runId:crypto.randomUUID(),caseId:id,caseName:(p.name||id)+(variant?" · "+variant.name:""),caseDefinition,variantIndex,phase:"idle",startedAt:null,elapsedMs:0,at:now,values,visible:Object.fromEntries(keys.map(k=>[k,false])),transitions:{},rhythm:variant?.rhythm||p.rhythm||"sinus",notes:[],documentation:[],assessments:{},algorithmScores:{},trainingMeta:{},firedTriggers:[]};
}
export function advance(s,now=Date.now()){
  const out=clone(s);
  out.caseDefinition??=clone(Object.hasOwn(CASES,out.caseId)?CASES[out.caseId]:{name:out.caseName});
  out.documentation??=[];out.assessments??={};out.algorithmScores??={};out.trainingMeta??={};out.firedTriggers??=[];initEvaluation(out);
  const end=out.startedAt===null?now:Math.min(now,out.startedAt+LIMIT_MS);
  if(out.phase==="running"){
    const dt=Math.max(0,end-out.at);
    out.elapsedMs+=dt;
    for(const [k,tr] of Object.entries(out.transitions)){
      tr.elapsedMs=Math.min(tr.durationMs,tr.elapsedMs+dt);
      out.values[k]=tr.start+(tr.target-tr.start)*curveFactor(tr.elapsedMs/tr.durationMs,tr.curve);
      if(tr.elapsedMs>=tr.durationMs)delete out.transitions[k];
    }
  }
  if(out.startedAt!==null&&now>=out.startedAt+LIMIT_MS&&["running","paused"].includes(out.phase)){out.phase="stopped";out.transitions={};}
  if(!Object.keys(out.transitions).length)delete out.activeDevelopment;
  out.at=now;
  return out;
}
const dispatchLabels={notarzt:"Notarzt",rettungsmittel:"Weiteres Rettungsmittel",polizei:"Polizei",feuerwehr:"Feuerwehr",klinik:"Krankenhaus anmelden",leitstelle:"Lagemeldung",zusatz:"Zusatzinformation"};
function addDoc(s,now,label,comment=""){if(s.documentation.length>=500)fail("Dokumentationslimit erreicht");s.documentation.push({at:now,elapsedMs:s.elapsedMs,type:"event",label,comment});}
function dispatchDue(s){
 let changed=false;
 if(s.phase==="running")for(const d of s.dispatchRequests||[])if(d.status==="pending"&&d.dueMs!=null&&s.elapsedMs>=d.dueMs){d.status="arrived";if(s.documentation.length<500)addDoc(s,s.at,"Leitstelle · Eingetroffen: "+dispatchLabels[d.kind]);changed=true;}
 return changed;
}
function nextBoundary(s){const a=nextAutomationAt(s,LIMIT_MS);if(s.phase!=="running")return a;const due=(s.dispatchRequests||[]).filter(d=>d.status==="pending"&&d.dueMs!=null).map(d=>s.at+Math.max(1,d.dueMs-s.elapsedMs));return due.length?Math.min(a??Infinity,...due):a;}
export function apply(old,cmd,now=Date.now(),preset){
  if(!cmd||typeof cmd!=="object"||typeof cmd.type!=="string")fail("Befehl fehlt");
  if(!Number.isInteger(cmd.version)||cmd.version!==old.version)conflicts("Veralteter Stand – bitte erneut laden");
  const s=advance(old,now);
  const live=["running","paused"].includes(s.phase);
  const needLive=()=>{if(!live)conflicts("Training ist nicht aktiv");};
  const trajectory=["start","set","manual","development","transition","event","cancelTransition","stop","rosc"].includes(cmd.type);
  if(trajectory&&live)recordHistory(s);
  switch(cmd.type){
    case "freeStart":{
      if(live)conflicts("Laufendes Training zuerst beenden");
      const values=cmd.values;
      if(!values||typeof values!=="object"||Object.keys(values).length!==keys.length)fail("Alle Startwerte erforderlich");
      for(const k of keys)check(k,values[k]);
      if(values.diastolic>=values.systolic)fail("Ungültiger Startblutdruck");
      const rhythm=cmd.rhythm??"sinus";if(!rhythms.includes(rhythm))fail("Ungültiger Rhythmus");
      const next=initial(now,"free-simulation",{name:"Freie Simulation",values,caseMode:"scenario",rhythm,autoTriggers:[],measureVisibility:[]});
      if(cmd.measureCatalog)next.measureCatalog=cmd.measureCatalog;next.freeMode=true;next.freeDocumentationEnabled=true;next.trainingMeta={purpose:"Freies Üben",participants:[]};next.phase="running";next.startedAt=now;next.version=s.version+1;recordHistory(next);return next;
    }
    case "freeDocumentation":needLive();if(!s.freeMode||typeof cmd.enabled!=="boolean")fail("Freie Simulation nicht aktiv");s.freeDocumentationEnabled=cmd.enabled;break;
    case "startCase":{
      // Single transaction: prepare, save participants, and start without a second preview.
      const loaded=apply(old,{...cmd,type:"load"},now,preset);
      const configured=apply(loaded,{...cmd,type:"setup",version:loaded.version},now);
      return apply(configured,{type:"start",version:configured.version},now);
    }
    case "load":{
      if(live)conflicts("Training zuerst beenden");
      const next=initial(now,String(cmd.caseId||""),preset,cmd.variantIndex??null);
      if(cmd.measureCatalog)next.measureCatalog=cmd.measureCatalog;next.caseRevision=cmd.caseRevision??null;next.version=s.version+1;return next;
    }
    case "setup":{
      if(live)conflicts("Training bereits aktiv");
      const purpose=String(cmd.purpose||"").slice(0,100);
      const participants=Array.isArray(cmd.participants)?cmd.participants.slice(0,3).map(x=>({name:String(x.name||"").trim().slice(0,80),role:x.role==="GO"?"GO":"PO"})):[];
      s.trainingMeta={purpose,participants,...(cmd.planContext?{plan:cmd.planContext}:{})};break;
    }
    case "start":if(s.phase!=="idle")conflicts("Fall neu laden, um ein Training zu starten");s.phase="running";s.startedAt=now;break;
    case "pause":if(s.phase!=="running")conflicts("Training läuft nicht");s.phase="paused";break;
    case "resume":if(s.phase!=="paused")conflicts("Training ist nicht pausiert");s.phase="running";break;
    case "stop":needLive();s.phase="stopped";s.transitions={};delete s.activeDevelopment;break;
    case "set":{
      needLive();if(!cmd.values||typeof cmd.values!=="object"||Array.isArray(cmd.values))fail("Werte fehlen");
      for(const [k,v] of Object.entries(cmd.values)){s.values[k]=check(k,v);delete s.transitions[k];} delete s.activeDevelopment;break;
    }
    case "visibility":{
      needLive();if(s.caseDefinition.caseMode==="algorithm"&&!s.cprRoscActive)fail("Vitalparameter erst nach ROSC freigeben");if(!cmd.values||typeof cmd.values!=="object"||Array.isArray(cmd.values))fail("Freigabe fehlt");
      for(const [k,v] of Object.entries(cmd.values)){if(!keys.includes(k)||typeof v!=="boolean")fail("Ungültige Freigabe");s.visible[k]=v;}break;
    }
    case "manual":{
      needLive();const vs=cmd.values,sec=cmd.seconds;
      if(!vs||typeof vs!=="object"||Array.isArray(vs)||!Object.keys(vs).length||!Number.isFinite(sec)||sec<0||sec>3600)fail("Ungültige Wertänderung");
      for(const [k,v] of Object.entries(vs))check(k,v);
      delete s.activeDevelopment;
      for(const [k,v] of Object.entries(vs)){
        if(sec===0){s.values[k]=v;delete s.transitions[k];}
        else s.transitions[k]={start:s.values[k],target:v,durationMs:sec*1000,elapsedMs:0,curve:"linear"};
      }
      break;
    }
    case "rhythm":{
      needLive();if(!rhythms.includes(cmd.rhythm))fail("Ungültiger Rhythmus");
      s.rhythm=cmd.rhythm;break;
    }
    case "development":{
      needLive();const labels={worse:"Verschlechterung",better:"Besserung",critical:"Kritischer Zustand",stabilize:"Stabilisierung"};
      const kind=cmd.kind;if(!Object.hasOwn(labels,kind)||s.caseDefinition.hiddenCoreEvents?.includes(kind)||s.caseDefinition.eventCards?.some(c=>c.action===kind&&c.hidden))fail("Fallentwicklung nicht freigegeben");
      event(s,kind,s.caseDefinition.eventCards?.find(c=>c.action===kind)?.name||labels[kind],now);break;
    }
    case "transition":{
      needLive();const k=cmd.key, target=check(k,cmd.target);
      if(typeof cmd.seconds!=="number"||!Number.isFinite(cmd.seconds)||cmd.seconds<1||cmd.seconds>3600||!curves.includes(cmd.curve||"linear"))fail("Ungültige Verlaufsdauer oder Kurve");
      delete s.activeDevelopment;s.transitions[k]={start:s.values[k],target,durationMs:cmd.seconds*1000,elapsedMs:0,curve:cmd.curve||"linear"};break;
    }
    case "event":{
      needLive();const cards=s.caseDefinition.eventCards||[],card=cards[cmd.index];
      if(!Number.isInteger(cmd.index)||!card||card.hidden)fail("Unbekanntes Fallereignis");
      let action=card.action;
      if(action==="none"){const matches=(s.caseDefinition.customDevelopments||[]).map((d,i)=>d.docOnly&&d.name===card.name?i:-1).filter(i=>i>=0);if(matches.length===1)action="custom:"+matches[0];}
      event(s,action,card.name,now);break;
    }
    case "dispatchRequest":{
      needLive();if(s.examId)fail("Nur im Übungsbetrieb");if(!Object.hasOwn(dispatchLabels,cmd.kind)||!Number.isInteger(cmd.minutes)||cmd.minutes<0||cmd.minutes>60||typeof cmd.message!=="string"||cmd.message.length>400)fail("Ungültige Leitstellenmeldung");
      s.dispatchRequests??=[];if(s.dispatchRequests.length>=30)fail("Leitstellenlimit erreicht");
      const canArrive=["notarzt","rettungsmittel","polizei","feuerwehr"].includes(cmd.kind),dueMs=canArrive&&cmd.minutes>0?s.elapsedMs+cmd.minutes*60000:null;
      const d={id:crypto.randomUUID(),kind:cmd.kind,status:canArrive?"pending":"done",dueMs,message:cmd.message,elapsedMs:s.elapsedMs};
      s.dispatchRequests.push(d);addDoc(s,now,"Leitstelle · "+dispatchLabels[cmd.kind],cmd.message+(dueMs?" · Ankunft in "+cmd.minutes+" Min.":""));break;
    }
    case "dispatchResolve":{
      needLive();if(s.examId)fail("Nur im Übungsbetrieb");const d=(s.dispatchRequests||[]).find(x=>x.id===cmd.id);if(!d||d.status!=="pending"||!["arrived","cancelled"].includes(cmd.status))fail("Anforderung nicht offen");
      d.status=cmd.status;addDoc(s,now,"Leitstelle · "+(d.status==="arrived"?"Eingetroffen: ":"Storniert: ")+dispatchLabels[d.kind]);break;
    }
    case "revealFinding":{
      needLive();if(s.examId)fail("Nur im Übungsbetrieb");const f=s.caseDefinition.findings?.[cmd.index];if(!Number.isInteger(cmd.index)||!f)fail("Befund nicht vorhanden");
      s.revealedFindings??=[];if(!s.revealedFindings.includes(cmd.index)){s.revealedFindings.push(cmd.index);addDoc(s,now,"Befund freigegeben: "+f.title);}break;
    }
    case "measure":{
      needLive();if(s.freeMode&&!s.freeDocumentationEnabled)fail("Dokumentation deaktiviert");const m=(s.measureCatalog||measures).measures.find(x=>x.id===cmd.id);if(!m)fail("Unbekannte Maßnahme");
      const allowed=s.caseDefinition.measureVisibility||[];if(allowed.includes("__none__")||allowed.length&&!allowed.includes(m.id))fail("Maßnahme für diesen Fall nicht freigegeben");
      const details=Array.isArray(cmd.details)?cmd.details:[];
      if(details.length>(m.fields||[]).length||details.some(x=>typeof x!=="string"||x.length>180))fail("Ungültige Maßnahmendetails");
      if(s.documentation.length>=500)fail("Dokumentationslimit erreicht");
      const roles=Array.isArray(cmd.roles)?[...new Set(cmd.roles.filter(r=>["PO","GO"].includes(r)))]:[];
      const prior=cmd.editLatest===true?s.documentation.findLastIndex(d=>d.type==="measure"&&d.id===m.id):-1;
      if(prior>=0){s.documentation[prior]={...s.documentation[prior],details,roles,comment:String(cmd.comment||"").slice(0,500)};break;}
      const entryId=typeof cmd.entryId==="string"&&/^[a-f0-9-]{36}$/i.test(cmd.entryId)?cmd.entryId:crypto.randomUUID();
      if(s.documentation.some(d=>d.entryId===entryId))conflicts("Maßnahme wurde bereits gespeichert");
      s.documentation.push({entryId,at:now,elapsedMs:s.elapsedMs,type:"measure",id:m.id,label:m.label,details,roles,comment:String(cmd.comment||"").slice(0,500)});
      break;
    }
    case "undoMeasure":{
      needLive();if(s.examId||/Prüfung/i.test(s.trainingMeta?.purpose||""))fail("Rückgängig nur beim Üben");
      const d=s.documentation.at(-1);
      if(!d||d.type!=="measure"||!d.entryId||d.entryId!==cmd.entryId||now-d.at>30000)conflicts("Maßnahme nicht mehr rückgängig zu machen");
      const rules=s.caseDefinition.autoTriggers||[];
      if(rules.some(t=>t.enabled!==false&&(t.conditions?.length?t.conditions:[t.condition]).some(c=>c?.type==="measure"&&(c.measure===d.id||c.measure===d.label||s.measureCatalog?.measures?.some(m=>m.id===d.id&&m.aliases?.includes(c.measure))))))conflicts("Maßnahme kann eine Fallautomatik ausgelöst haben und bleibt dokumentiert");
      s.documentation.pop();break;
    }
    case "criticalPatch":needLive();if(s.freeMode&&!s.freeDocumentationEnabled)fail("Dokumentation deaktiviert");criticalPatch(s,cmd,now);break;
    case "algorithmPatch":needLive();algorithmPatch(s,cmd,now);break;
    case "algorithmQcpr":{
      needLive();if(s.caseDefinition.caseMode!=="algorithm"||typeof cmd.enabled!=="boolean")fail("QCPR nicht verfügbar");
      s.algorithmQcpr=cmd.enabled;break;
    }
    case "rosc":{
      needLive();if(s.caseDefinition.caseMode!=="algorithm")fail("ROSC nur im CPR-Training verfügbar");
      if(!s.cprRoscActive){
        if(s.documentation.length>=500)fail("Dokumentationslimit erreicht");
        s.cprRoscActive=true;s.cprRoscAt=s.elapsedMs;
        for(const k of keys)s.visible[k]=false;
        s.documentation.push({at:now,elapsedMs:s.elapsedMs,type:"event",action:"rosc",label:"ROSC – Spontankreislauf wiederhergestellt; Messwerte noch ausgeblendet"});
      }break;
    }
    case "assessment":{
      needLive();if(s.freeMode&&!s.freeDocumentationEnabled)fail("Dokumentation deaktiviert");const a=assessments.actions.find(x=>x.id===cmd.id);if(!a)fail("Unbekannter Bewertungspunkt");
      if(!["unrated","full","partial","none"].includes(cmd.level))fail("Ungültige Bewertung");
      const subpoints=Array.isArray(cmd.subpoints)?[...new Set(cmd.subpoints.filter(id=>a.subpoints?.some(x=>x.id===id)))]:[];
      criticalPatch(s,{id:a.id,role:"PO",patch:{level:cmd.level,comment:String(cmd.comment||"").slice(0,500),subpoints:Object.fromEntries((a.subpoints||[]).map(x=>[x.id,{level:subpoints.includes(x.id)?"full":"unrated"}]))}},now);break;
    }
    case "algorithmScore":{
      needLive();if(!Number.isInteger(cmd.row)||!["PO","GO"].includes(cmd.role))fail("Unbekannter Checklistenpunkt");
      algorithmPatch(s,{id:"step-"+cmd.row,patch:{[cmd.role.toLowerCase()+"Points"]:cmd.points}},now);break;
    }
    case "cancelTransition":needLive();s.transitions={};delete s.activeDevelopment;break;
    case "note":{
      needLive();const message=typeof cmd.text==="string"?cmd.text.trim():"";
      if(!message||message.length>500||s.notes.length>=250)fail("Notiz leer, zu lang oder Limit erreicht");
      s.notes.push({at:now,elapsedMs:s.elapsedMs,text:message});break;
    }
    default:fail("Unbekannter Befehl");
  }
  const automatic=evaluate(s,event);dispatchDue(s);if(trajectory||automatic)recordHistory(s);s.version++;return s;
}
function event(s,action,label,now){
  recordHistory(s);
  if(s.documentation.length>=500)fail("Dokumentationslimit erreicht");
  let d=null;
  if(/^custom:\d+$/.test(action||""))d=s.caseDefinition.customDevelopments?.[Number(action.split(":")[1])];
  else if(["worse","better","critical","stabilize"].includes(action))d=s.caseDefinition.developments?.[action];
  else if(action!=="none")fail("Unbekannte Fallentwicklung");
  if(action!=="none"&&!d)fail("Fallentwicklung fehlt");
  if(d&&!d.docOnly){
    const sec=Number(d.duration);if(!Number.isFinite(sec)||sec<1||sec>3600)fail("Ungültige Entwicklungsdauer");
    const targets=Object.fromEntries(keys.map(k=>[k,check(k,d.values?.[k]??s.values[k])]));
    for(const k of keys){const target=targets[k];const c=d.curves?.[k]||d.curve||"linear";
      s.transitions[k]={start:s.values[k],target,durationMs:sec*1000,elapsedMs:0,curve:curves.includes(c)?c:"linear"};}
    s.activeDevelopment={key:action,label:String(label||d.name||action).slice(0,180),startedAt:now,duration:sec,actorHint:String(d.actorHint||"").slice(0,500)};
    if(["sinus","svt","vt","vf","asystole","stemi","bigeminy","torsades","av1","av2mobitz1","av2mobitz2","av3"].includes(d.rhythm))s.rhythm=d.rhythm;
  }
  if(d?.actorHint)s.trainerHint={at:now,text:String(d.actorHint).slice(0,500)};
  s.documentation.push({at:now,elapsedMs:s.elapsedMs,type:"event",action,label:String(label||d?.name||action).slice(0,180),comment:String(d?.actorHint||"").slice(0,500)});
}
export function view(s,role,now=Date.now()){
  const v=advance(s,now);v.audience=role;delete v.vitalHistory;delete v.historyTruncated;
  if(role==="monitor"||role==="ble"){
    delete v.dispatchRequests;delete v.revealedFindings;delete v.measureCatalog;delete v.caseRevision;delete v.examId;delete v.caseId;delete v.caseName;delete v.notes;delete v.caseDefinition;delete v.variantIndex;delete v.documentation;delete v.assessments;delete v.algorithmScores;delete v.trainingMeta;delete v.firedTriggers;delete v.automation;delete v.activeDevelopment;delete v.trainerHint;delete v.criticalAssessments;delete v.roleAssessments;delete v.algorithmAssessments;delete v.algorithmQcpr;delete v.cprRoscActive;delete v.cprRoscAt;delete v.freeMode;delete v.freeDocumentationEnabled;
    for(const k of keys)if(!v.visible[k]||!["running","paused"].includes(v.phase)){v.values[k]=null;delete v.transitions[k];}
    if(!v.visible.hr||!["running","paused"].includes(v.phase))v.rhythm=null;
  }
  return v;
}

// The Durable Object owns the clock. Replay only scheduled boundary points, not every second.
export function settleAutomation(old,now=Date.now()){
 let s=advance(old,old.at),changed=evaluate(s,event);changed=dispatchDue(s)||changed;if(changed)recordHistory(s);
 for(let i=0;i<512&&s.at<now;i++){
  const next=nextBoundary(s);
  if(next===null||next>now)break;
  const phase=s.phase;s=advance(s,Math.max(s.at+1,next));
  {const auto=evaluate(s,event),arrived=dispatchDue(s),fired=auto||arrived;if(fired||phase!==s.phase)recordHistory(s);changed=fired||changed||phase!==s.phase;}
 }
 const phase=s.phase;s=advance(s,now);
 {const auto=evaluate(s,event),arrived=dispatchDue(s),fired=auto||arrived;if(fired||phase!==s.phase)recordHistory(s);changed=fired||changed||phase!==s.phase;}
 if(changed)s.version=old.version+1;
 return {state:s,changed};
}
export function alarmAt(s){return nextBoundary(s);}
