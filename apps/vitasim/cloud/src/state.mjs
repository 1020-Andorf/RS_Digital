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
      s.trainingMeta={purpose,participants};break;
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
    case "measure":{
      needLive();if(s.freeMode&&!s.freeDocumentationEnabled)fail("Dokumentation deaktiviert");const m=(s.measureCatalog||measures).measures.find(x=>x.id===cmd.id);if(!m)fail("Unbekannte Maßnahme");
      const allowed=s.caseDefinition.measureVisibility||[];if(allowed.includes("__none__")||allowed.length&&!allowed.includes(m.id))fail("Maßnahme für diesen Fall nicht freigegeben");
      const details=Array.isArray(cmd.details)?cmd.details:[];
      if(details.length>(m.fields||[]).length||details.some(x=>typeof x!=="string"||x.length>180))fail("Ungültige Maßnahmendetails");
      if(s.documentation.length>=500)fail("Dokumentationslimit erreicht");
      const roles=Array.isArray(cmd.roles)?[...new Set(cmd.roles.filter(r=>["PO","GO"].includes(r)))]:[];
      const prior=cmd.editLatest===true?s.documentation.findLastIndex(d=>d.type==="measure"&&d.id===m.id):-1;
      if(prior>=0){s.documentation[prior]={...s.documentation[prior],details,roles,comment:String(cmd.comment||"").slice(0,500)};break;}
      s.documentation.push({at:now,elapsedMs:s.elapsedMs,type:"measure",id:m.id,label:m.label,details,roles,comment:String(cmd.comment||"").slice(0,500)});
      break;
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
  const automatic=evaluate(s,event);if(trajectory||automatic)recordHistory(s);s.version++;return s;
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
    delete v.measureCatalog;delete v.caseRevision;delete v.examId;delete v.caseId;delete v.caseName;delete v.notes;delete v.caseDefinition;delete v.variantIndex;delete v.documentation;delete v.assessments;delete v.algorithmScores;delete v.trainingMeta;delete v.firedTriggers;delete v.automation;delete v.activeDevelopment;delete v.trainerHint;delete v.criticalAssessments;delete v.roleAssessments;delete v.algorithmAssessments;delete v.algorithmQcpr;delete v.cprRoscActive;delete v.cprRoscAt;delete v.freeMode;delete v.freeDocumentationEnabled;
    for(const k of keys)if(!v.visible[k]||!["running","paused"].includes(v.phase)){v.values[k]=null;delete v.transitions[k];}
    if(!v.visible.hr||!["running","paused"].includes(v.phase))v.rhythm=null;
  }
  return v;
}

// The Durable Object owns the clock. Replay only scheduled boundary points, not every second.
export function settleAutomation(old,now=Date.now()){
 let s=advance(old,old.at),changed=evaluate(s,event);if(changed)recordHistory(s);
 for(let i=0;i<512&&s.at<now;i++){
  const next=nextAutomationAt(s,LIMIT_MS);
  if(next===null||next>now)break;
  const phase=s.phase;s=advance(s,Math.max(s.at+1,next));
  {const fired=evaluate(s,event);if(fired||phase!==s.phase)recordHistory(s);changed=fired||changed||phase!==s.phase;}
 }
 const phase=s.phase;s=advance(s,now);
 {const fired=evaluate(s,event);if(fired||phase!==s.phase)recordHistory(s);changed=fired||changed||phase!==s.phase;}
 if(changed)s.version=old.version+1;
 return {state:s,changed};
}
export function alarmAt(s){return nextAutomationAt(s,LIMIT_MS);}
