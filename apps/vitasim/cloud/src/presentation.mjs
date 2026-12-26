import {view,RANGES} from "./state.mjs";

export const QUESTIONS=[
 "Was war die Verdachtsdiagnose dieses Beispiels und wie seid ihr darauf gekommen?",
 "Wurde die Sicherheit beurteilt und die korrekte PSA getragen?",
 "Wurde der Erste Eindruck und die Maßnahmen korrekt beurteilt / durchgeführt (AVPU, MILS, Blutstillung)?",
 "Wurde das ABCDE Schema korrekt durchgeführt, alle Buchstaben erhoben und erkannte Probleme behoben (Sauerstoffgabe, Lagerung, Wärmeerhalt, …)?",
 "Wurden alle nötigen Vitalparameter korrekt gemessen und interpretiert?",
 "Waren die weiteren gesetzten Maßnahmen in Ordnung (Schienung, Schaufeltrage, Wundversorgung, …)?",
 "War die Kommunikation im Team (CRM) und die Kommunikation mit dem Patienten in Ordnung?"
];
const active=s=>["running","paused"].includes(s.phase);
const str=(v,max=2000)=>String(v??"").slice(0,max);
const keys=Object.keys(RANGES);
const values=v=>Object.fromEntries(keys.map(k=>[k,Number.isFinite(v?.[k])?v[k]:null]));
export function publicDisplay(s,p,now=Date.now()){
 const usable=p&&p.runId===s.runId&&p.phaseGroup===(active(s)?"live":s.phase)&&(!s.examId||["auto","vitals","black","standby"].includes(p.mode))&&p.until>now;
 const mode=usable&&p.mode!=="auto"?p.mode:active(s)?"vitals":"standby";
 const result={mode,id:usable?p.id:null,phase:s.phase};
 if(mode==="vitals"){const v=view(s,"monitor",now);result.values=values(v.values);result.elapsedMs=v.elapsedMs;}
 else if(usable){result.content=p.content||null;result.media=!!p.media;}
 return result;
}
export async function makeDisplay(s,b,record,now=Date.now()){
 const mode=b.mode,live=active(s);
 if(!["auto","vitals","black","standby","dispatch","intro-image","training-image","finding","question","history"].includes(mode))throw Error("Unbekannte Monitoransicht");
 if(s.examId&&!["auto","vitals","black","standby"].includes(mode))throw Error("Prüfungsinhalte sind nicht freigegeben");
 const p={id:crypto.randomUUID(),mode,runId:s.runId,phaseGroup:live?"live":s.phase,until:now+4*3600000};
 const media=(rec,name)=>{if(!rec?.images?.some(x=>x.name===name))throw Error("Bild nicht verfügbar");p.media={caseId:rec.id,revision:rec.revision,name};};
 if(["dispatch","intro-image"].includes(mode)){
  if(live||!record)throw Error("Nur vor dem Szenariostart verfügbar");
  const f=record.preset,allowed=f.introImages??f.images??record.images.map(x=>x.name);
  const privateImages=new Set((f.findings||[]).flatMap(x=>[x.image,...(x.medications||[]).map(m=>m.image)]).filter(Boolean));
  if(mode==="dispatch"){
   const fields=["keyword","location","patient","details","unit"].map(k=>[k,str(f.dispatch?.[k])]).filter(x=>x[1]);
   p.content={title:"Einsatzmeldung",fields};
   if(!fields.length){const n=allowed.find(n=>!privateImages.has(n)&&/einsatz[\s_-]*meldung|alarmierung|terminalmeldung/i.test(n+" "+(f.imageTitles?.[n]||"")));if(n)media(record,n);}
  }else{
   if(!allowed.includes(b.name)||privateImages.has(b.name))throw Error("Bild nicht freigegeben");
   p.content={title:"Szenenbild"};media(record,b.name);
  }
  p.until=now+15*60000;
 }
 if(["training-image","finding"].includes(mode)){
  if(!live||!record||record.revision!==s.caseRevision)throw Error("Fallmedien nicht verfügbar");
  const f=s.caseDefinition;
  if(mode==="training-image"){
   const privateImages=new Set((f.findings||[]).flatMap(x=>[x.image,...(x.medications||[]).map(m=>m.image)]).filter(Boolean));
   if(!(f.monitorImages??f.images??[]).includes(b.name)||privateImages.has(b.name))throw Error("Bild nicht freigegeben");
   p.content={title:"Fallbild"};media(record,b.name);
  }else{
   if(!Number.isInteger(b.index)||!s.revealedFindings?.includes(b.index))throw Error("Befund noch nicht freigegeben");
   const fnd=f.findings?.[b.index];if(!fnd)throw Error("Befund fehlt");
   p.content={title:str(fnd.title,200),text:str(fnd.text,4000),medications:(fnd.medications||[]).map(m=>({name:str(m.name,200),strength:str(m.strength,100),schedule:str(m.schedule,200)}))};
   if(fnd.image)media(record,fnd.image);
  }
 }
 if(["question","history"].includes(mode)){
  if(s.phase!=="stopped"||s.examId)throw Error("Nur im Trainingsdebriefing verfügbar");
  if(mode==="question"){
   if(!Number.isInteger(b.index)||!QUESTIONS[b.index])throw Error("Ungültige Debriefingfrage");
   p.content={index:b.index,total:QUESTIONS.length,text:QUESTIONS[b.index]};
  }else{
   const h=s.vitalHistory||[],rows=[],end=s.historyTruncated?(h.at(-1)?.t||0):s.elapsedMs,step=Math.max(1000,Math.ceil(end/120)),curve=(f,c)=>c==="smooth"?f*f*(3-2*f):c==="fast"?1-Math.pow(1-f,2.7):c==="delayed"?Math.pow(f,2.4):f;
   const at=(e,t)=>{const v=values(e.values);for(const [k,tr] of Object.entries(e.transitions||{})){if(keys.includes(k)){const f=Math.max(0,Math.min(1,(tr.elapsedMs+t-e.t)/tr.durationMs));v[k]=tr.start+(tr.target-tr.start)*curve(f,tr.curve);}}return {t,values:v};};
   let i=0;for(let t=0;h.length&&t<end;t+=step){while(i+1<h.length&&h[i+1].t<=t)i++;rows.push(at(h[i],t));}
   if(h.length){while(i+1<h.length&&h[i+1].t<=end)i++;rows.push(at(h[i],end));}
   if(!s.historyTruncated)rows.push({t:s.elapsedMs,values:values(s.values)});
   p.content={duration:s.elapsedMs,rows,truncated:!!s.historyTruncated,markers:(s.documentation||[]).filter(d=>d.type==="measure").slice(0,500).map(d=>({t:d.elapsedMs}))};
  }
 }
 return p;
}
