/* Adapter for the original VitaSim remote, not a second backend. All writes use the
   authenticated, versioned cloud commands. Local reads use the WebSocket snapshot. */
(()=>{
"use strict";
const room=new URLSearchParams(location.search).get("room");
const nativeFetch=window.fetch.bind(window),NativeSocket=window.WebSocket;
const nativeEventSource=window.EventSource;
const params=new URLSearchParams(location.search),examId=params.get("exam"),examSession=params.get("session");
const valid=examId?["1","2"].includes(room):/^(?:[3-9]|[1-9]\d{1,3})(?:\/b)?$/.test(room);
const examBase=examId?"/api/sessions/"+encodeURIComponent(examSession||"")+"/stations/"+room+"/simulation/":null;
const url=path=>examBase?examBase+"remote/"+encodeURIComponent(examId)+"/"+path:"/api/room/"+room+"/"+path;
const roomName=({"1":"RS Prüfung - Intern","2":"RS Prüfung - Trauma","3":"OST Übungsraum","3/b":"OST Übungsraum · Patient B"})[room]||("Übungsraum "+room);
document.addEventListener?.("DOMContentLoaded",()=>{
 if(room?.endsWith("/b"))document.getElementById?.("presentationOpen")?.remove();
 ready.then(()=>{
  const slot=room?.endsWith("/b")?"B":snap?.trainingMeta?.plan?.patient;
  const bar=document.querySelector?.(".remote-top-status")||document.querySelector?.(".remote-top-links");
  if(slot&&bar){const badge=document.createElement("strong");badge.textContent="Patient "+slot;bar.prepend(badge);}
 }).catch(()=>{});
 if(roomName)document.title=roomName+" | VitaSim";
 ready.then(refreshDevices).catch(()=>{});
 if(examId){
  document.body.classList.add("exam-linked");
  const back=document.querySelector(".remote-top-links a");if(back)back.textContent="Zur digitalen Prüfung";
 }
});
const examReturn=()=>"/pruefung/?session="+encodeURIComponent(examSession||"")+"&station="+room;
function mainExamTab(){
 try{
  const parent=window.opener;
  return params.get("examTab")==="1"&&parent&&!parent.closed&&parent.location.origin===location.origin?parent:null;
 }catch{return null;}
}
function returnToExam(){
 const parent=mainExamTab();
 if(parent){try{parent.focus();return;}catch{}}
 location.href=examReturn();
}
async function finishExam(){
 await reviewQueue;
 const r=await nativeFetch(examBase+"collect/"+encodeURIComponent(examId),{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"});
 const b=await r.json();if(!r.ok)throw err(b.error||"Übernahme fehlgeschlagen",r.status);
 // Only close a secondary tab after the server has committed the scores.
 const parent=mainExamTab();
 if(parent){
  try{
   parent.postMessage({type:"rs-exam-collected",sessionId:examSession,station:Number(room),examId},location.origin);
   try{parent.focus();}catch{}
   window.close();
   // If the browser disallows closing, keep a working return path.
   setTimeout(()=>{if(!window.closed)location.href=b.url;},250);
   return;
  }catch{}
 }
 location.href=b.url;
}

let snap=null,received=0,catalog=null,connected=false,ws=null,retry=0,source=null,queue=Promise.resolve();
let connectionEpoch=0,frozenAt=0,lastContact=0,socketLive=false,retryTimer=null,checking=false,suspended=false,authorized=true;
const records=new Map(),assets=new Map();
let review=null,lastStoppedRun=null,reviewQueue=Promise.resolve();
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json"}});
const err=(message,status=400)=>Object.assign(new Error(message),{status});
async function api(path,body){
 if(!valid)throw err("Trainingsraum fehlt – bitte erneut anmelden.",401);
 const r=await nativeFetch(url(path),{method:body===undefined?"GET":"POST",headers:body===undefined?{}:{"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body),cache:"no-store",...(typeof AbortSignal!=="undefined"&&AbortSignal.timeout?{signal:AbortSignal.timeout(8000)}:{})});
 const b=await r.json();if(!r.ok)throw err(b.error||"HTTP "+r.status,r.status);return b;
}
function accept(s){
 if(s.audience!=="control")throw err("Ausbilder-Zugang erforderlich",403);
 if(snap&&(s.version<snap.version||s.version===snap.version&&s.at<snap.at))return;
 snap=s;received=performance.now();if(!connected)frozenAt=received;
}
function live(){
 if(!snap)throw err("Keine Raumverbindung",503);
 const s=structuredClone(snap),dt=Math.max(0,(connected?performance.now():frozenAt||received)-received);
 if(s.phase==="running"){
  const safe=Math.max(0,Math.min(dt,s.startedAt+14400000-s.at));s.elapsedMs+=safe;
  for(const [k,t] of Object.entries(s.transitions)){
   const f=Math.min(1,(t.elapsedMs+safe)/t.durationMs),v=t.curve==="smooth"?f*f*(3-2*f):t.curve==="fast"?1-Math.pow(1-f,2.7):t.curve==="delayed"?Math.pow(f,2.4):f;
   s.values[k]=t.start+(t.target-t.start)*v;t.elapsedMs+=safe;if(f>=1)delete s.transitions[k];
  }
 }
 if(s.startedAt!==null&&s.at+dt>=s.startedAt+14400000&&["running","paused"].includes(s.phase)){s.phase="stopped";s.transitions={};}
 return s;
}
function legacy(s=live()){
 const v=s.visible,checks={};
 for(const d of s.documentation||[])if(d.type==="measure"){const prior=checks[d.label];checks[d.label]={rating:"ok",roles:d.roles||[],comment:d.comment||"",updatedAt:d.at,entryCount:(prior?.entryCount||0)+1};}
 return {...s.values,freeSimulationActive:!!s.freeMode&&["running","paused"].includes(s.phase),freeMode:!!s.freeMode,freeDocumentationEnabled:!!s.freeDocumentationEnabled,freeDocumentationEntries:(s.documentation||[]).filter(d=>d.type==="measure").map(d=>({label:d.label,comment:d.comment,elapsed:d.elapsedMs/1000,createdAt:d.at})),cprRoscActive:!!s.cprRoscActive,cprRoscAt:(s.cprRoscAt||0)/1000,algorithmQcpr:!!s.algorithmQcpr,activeDevelopment:Object.keys(s.transitions).length?s.activeDevelopment:null,trainerHint:s.trainerHint,event:s.activeDevelopment?.label||"",variantIndex:s.variantIndex,trainingMeta:s.trainingMeta,selectedPreset:s.caseId,caseName:s.caseName,running:["running","paused"].includes(s.phase),paused:s.phase==="paused",elapsed:s.elapsedMs/1000,rhythm:s.rhythm,noteSessionToken:s.runId,monitorModules:{hr:v.hr,spo2:v.spo2,resp:v.rr,nibp:v.systolic&&v.diastolic,temp:v.temp,etco2:v.etco2,glucose:v.glucose},transitions:Object.fromEntries(Object.entries(s.transitions).map(([k,t])=>[k,{...t,duration:t.durationMs/1000,elapsed:t.elapsedMs/1000}])),checklistAssessments:checks,displayMode:"rs"};
}
function session(s=live()){
 const m=s.trainingMeta||{};return {caseName:s.caseName,exercisePurpose:m.purpose||"",trainees:(m.participants||[]).map(x=>x.name),traineeRoles:(m.participants||[]).map(x=>x.role),criticalAssessments:s.criticalAssessments||{},roleAssessments:s.roleAssessments||{PO:{},GO:{}},algorithmAssessments:s.algorithmAssessments||{},criticalMarkers:{},criticalScheme:{}};
}
function timeline(s=live()){
 const events=[...(s.documentation||[]).map(d=>({t:d.elapsedMs/1000,label:(d.type==="measure"?"DOKUMENTIERT: ":"")+d.label+(d.comment?" – Kommentar: "+d.comment:"")})),...(s.notes||[]).map(d=>({t:d.elapsedMs/1000,label:d.text}))].sort((a,b)=>a.t-b.t);
 return {duration:s.elapsedMs/1000,events};
}
async function record(id){
 if(!records.has(id)){const p=api("case?id="+encodeURIComponent(id));records.set(id,p);p.catch(()=>records.delete(id));}
 const r=await records.get(id);assets.clear();for(const m of [...r.images,...r.sounds])assets.set(m.name,m.data);return r;
}
function media(name){return assets.get(name)||"";}
function showGate(message){const gate=document.getElementById("cloudRemoteGate");if(gate){gate.hidden=false;gate.querySelector("p").textContent=message;}document.body.classList.add("cloud-remote-locked");}
let instructorAccess=null;
async function renewControl(){
 if(examId)return;
 instructorAccess=await api("presence",{});
 if(!instructorAccess.controller){location.replace("/training/notes.html?room="+room);throw err("Beobachteransicht wird geöffnet",403);}
 document.body.classList.toggle("cloud-multiple-instructors",instructorAccess.count>1);
}
if(!examId&&valid)setInterval(()=>{if(!suspended&&authorized)renewControl().catch(e=>{if(e.status===401||e.status===403)authFailure(e);});},8000);
const ready=Promise.resolve().then(renewControl).then(()=>api("state")).then(s=>{accept(s);document.body.classList.remove("cloud-remote-locked");document.getElementById("cloudRemoteGate").hidden=true;return s;}).catch(e=>{showGate(e.message);throw e;});
ready.catch(()=>{});
function emit(){if(review||!source||!snap)return;try{source.onmessage?.({data:JSON.stringify({type:"state",state:legacy()})});}catch(e){console.error("VitaSim render",e);}}
function connection(ok,transport=""){
 if(!ok&&connected){connectionEpoch++;frozenAt=performance.now();}
 connected=ok;
 if(ok)lastContact=performance.now();
 const conn=document.getElementById("conn")||document.getElementById("freeConn");
 if(conn){conn.textContent=ok?(transport==="http"&&!examId?"Verbunden · Ersatzverbindung":"Verbunden"):"Verbindung unterbrochen · Steuerung gesperrt";if(conn.dataset)conn.dataset.connection=ok?"ok":"lost";}
 document.body.classList.toggle("cloud-connection-lost",!ok);
 if(!ok)source?.onerror?.();
 // The original error handler writes its own generic label; restore the precise one.
 if(conn&&!ok)conn.textContent="Verbindung unterbrochen · Steuerung gesperrt";
}
function authFailure(e){if(e.status===401||e.status===403){authorized=false;connection(false);showGate(e.message);try{ws?.close();}catch{}return true;}return false;}
async function refreshState(){
 if(checking||suspended||!authorized||source?.closed)return false;
 checking=true;
 try{const next=await api(examId&&connected&&snap?"state?version="+snap.version:"state");if(suspended||!authorized||source?.closed)return false;if(!next.unchanged)accept(next);connection(true,socketLive?"socket":"http");emit();connection(true,socketLive?"socket":"http");return true;}
 catch(e){if(!socketLive||performance.now()-lastContact>15000)connection(false);authFailure(e);return false;}
 finally{checking=false;}
}
function scheduleReconnect(){
 if(suspended||!authorized||source?.closed||retryTimer!==null)return;
 retryTimer=setTimeout(async()=>{retryTimer=null;if(suspended||!authorized||source?.closed)return;await refreshState();if(!examId)connect();},Math.min(30000,1000*2**retry++));
}
function connect(){
 if(suspended||!authorized||source?.closed)return;
 const u=new URL(url("socket"),location.href);u.protocol=location.protocol==="https:"?"wss:":"ws:";
 let socket;try{socket=new NativeSocket(u);}catch{scheduleReconnect();return;}ws=socket;
 socket.onmessage=e=>{if(ws!==socket||source?.closed||suspended||!authorized)return;try{const m=JSON.parse(e.data);if(m.type!=="state")return;accept(m.data);socketLive=true;retry=0;connection(true,"socket");emit();connection(true,"socket");}catch(e){authFailure(e);}};
 socket.onclose=()=>{if(ws!==socket)return;socketLive=false;ws=null;connection(false);scheduleReconnect();};
 socket.onerror=()=>socket.close();
}
window.EventSource=function(path,...args){
 if(path!=="/events")return new nativeEventSource(path,...args);
 source=this;this.closed=false;this.close=()=>{this.closed=true;ws?.close();};
 ready.then(()=>{if(!examId)return connect();
  connection(true,"http");emit();
  const poll=async()=>{if(source?.closed||!authorized)return;if(!suspended)await refreshState();setTimeout(poll,1200);};poll();
 }).catch(()=>this.onerror?.());
};
// A silent socket is normal between events. Verify it via HTTP only after a quiet
// period and use the fresh state as a fallback; never replay an uncertain write.
setInterval(()=>{if(examId||!source||source.closed||suspended||!authorized)return;
 if(performance.now()-lastContact>10000){
  if(performance.now()-lastContact>15000){connection(false);if(socketLive){socketLive=false;try{ws?.close();}catch{}}}
  refreshState();
 }
},5000);
window.addEventListener?.("offline",()=>{socketLive=false;connection(false);try{ws?.close();}catch{}});
window.addEventListener?.("online",()=>{if(!source||source.closed||suspended||!authorized)return;refreshState();if(!examId&&!ws)scheduleReconnect();});
window.addEventListener?.("pagehide",()=>{suspended=true;connection(false);try{ws?.close();}catch{}});
window.addEventListener?.("pageshow",e=>{if(e.persisted){suspended=false;refreshState();if(!examId&&!ws)scheduleReconnect();}});
let statusBusy=false;
async function refreshDevices(){
 const host=document.getElementById("cloudDeviceStatus");if(!host||statusBusy||suspended||!authorized)return;statusBusy=true;
 try{const d=await api("room-status");const compact=[!examId&&d.observers?"Beob. "+d.observers:"",d.monitors?"TV "+d.monitors:"",d.ble?"BLE "+d.ble:""].filter(Boolean).join(" · ")||"Keine Zusatzgeräte";
  if(window.VitaUX)window.VitaUX.deviceStatus(host,d);else host.textContent=compact;host.title=(examId?"":"Steuerung "+(d.controller?1:0)+" · Beobachter "+d.observers+" · ")+"Monitor "+d.monitors+" · BLE-Connector "+d.ble+" · "+new Date(d.checkedAt).toLocaleTimeString("de-AT");if(host.dataset){host.dataset.connection="ok";host.dataset.compact=compact;host.dataset.empty=String(!window.VitaUX&&!d.observers&&!d.monitors&&!d.ble);}
  if(review&&!examId){try{const id=review.runId,fresh=await api("archive?id="+encodeURIComponent(id));if(review?.runId===id&&JSON.stringify(review.observers)!==JSON.stringify(fresh.observers)){review={...review,observers:fresh.observers};window.dispatchEvent?.(new Event("vitasim-observers"));}}catch{}}
 }catch{if(window.VitaUX)window.VitaUX.deviceStatus(host,null);else host.textContent="Gerätestatus nicht verfügbar";if(host.dataset){host.dataset.connection="lost";host.dataset.compact="Geräte offline";host.dataset.empty="false";}}finally{statusBusy=false;}
}
setInterval(refreshDevices,10000);
async function goNotes(){if(examId)return;try{await renewControl();if(instructorAccess.count===1)location.href="/training/notes.html?room="+room;}catch(e){if(e.status!==403)showGate(e.message);}}
function command(payload){
 const targetRun=snap?.runId,epoch=connectionEpoch;
 if(!connected)return Promise.reject(err("Keine Live-Verbindung – Befehl nicht gesendet",503));
 const run=queue.then(async()=>{await ready;if(review)throw err("Debriefing aktiv – Live-Befehl nicht gesendet",409);if(!connected||epoch!==connectionEpoch)throw err("Verbindung unterbrochen – Befehl nicht gesendet",503);
  if(snap.runId!==targetRun)throw err("Training hat gewechselt – Änderung nicht gespeichert",409);
  try{const s=await api("action",{...payload,version:snap.version});if(payload.type==="stop")lastStoppedRun=s.runId;accept(s);emit();return legacy();}
  catch(e){if(!e.status){connection(false);refreshState();throw err("Speicherstatus unklar – Verbindung prüfen, Befehl nicht automatisch wiederholt.",503);}if(e.status===409){const runId=snap.runId;accept(await api("state"));emit();
   if(snap.runId===runId&&["criticalPatch","algorithmPatch"].includes(payload.type)&&["running","paused"].includes(snap.phase)){
    accept(await api("action",{...payload,version:snap.version}));emit();return legacy();
   }
  }throw e;}
 });queue=run.catch(()=>{});return run;
}
async function getCatalog(){if(snap?.measureCatalog){const c=await (catalog||(catalog=api("training-catalog").catch(e=>{catalog=null;throw e;})));return {...c,measures:snap.measureCatalog};}if(!catalog)catalog=api("training-catalog").catch(e=>{catalog=null;throw e;});return catalog;}
async function beginReview(id=snap?.runId){
 await ready;
 if(!/^[a-f0-9-]{36}$/.test(id||""))throw err("Archiv-ID fehlt");
 // Request a fixed archived run, never the current room's mutable state.
 review=await api("archive?id="+encodeURIComponent(id));
 if(review.runId!==id)throw err("Falsches Archiv",409);
 return review;
}
function reviewSave(payload){
 const selected=review?.runId;
 const run=reviewQueue.then(async()=>{
  if(!review||review.runId!==selected)throw err("Debriefing hat gewechselt",409);
  const updated=await api("archive-save",{id:selected,revision:review.reviewRevision??0,...payload});
  if(updated.runId!==selected)throw err("Falsches Archiv",409);
  review=updated;return {ok:true,session:VitaReviewModel.sessionOf(review)};
 });
 reviewQueue=run.catch(()=>{});return run;
}
async function reviewRoute(path,method,p){
 if(method==="GET"){
  if(path==="/api/debriefing/session")return VitaReviewModel.sessionOf(review);
  if(path==="/api/recording/analysis")return VitaReviewModel.analysisOf(review);
  if(path==="/api/preset")return review.caseDefinition||{};
 }
 if(method==="POST"&&path==="/api/debriefing/session/save"){
  // Only the diagnosis is edited via a full session save in the original guided UI.
  // Never overwrite other archived assessments with a stale snapshot.
  const g=p.guided||{},current=review.guided||{};
  if(g.diagnosisLevel!==undefined&&(g.diagnosisLevel!==current.diagnosisLevel||String(g.diagnosisComment||"")!==String(current.diagnosisComment||"")))
   return reviewSave({type:"diagnosis",level:g.diagnosisLevel,comment:String(g.diagnosisComment||"")});
  const fresh=await api("archive?id="+encodeURIComponent(review.runId));
  if((fresh.reviewRevision??0)!==(review.reviewRevision??0))throw err("Archiv wurde inzwischen geändert. Debriefing erneut öffnen.",409);
  return {ok:true,session:VitaReviewModel.sessionOf(review)};
 }
 if(method==="POST"&&path==="/api/debriefing/assessment/patch"){
  if(!["critical","algorithm"].includes(p.kind))throw err("Unbekannte Bewertung");
  const fields=p.kind==="critical"?["level","points","comment","subpoints"]:["poLevel","poPoints","poComment","goLevel","goPoints","goComment","level","points","comment"];
  const patch=Object.fromEntries(Object.entries(p.patch||{}).filter(([k])=>fields.includes(k)));
  return reviewSave({type:p.kind==="critical"?"criticalPatch":"algorithmPatch",criterion:p.id,role:p.role||"PO",patch});
 }
}
async function route(path,method,p,params){
 await ready;
 if(review){const result=await reviewRoute(path,method,p);if(result!==undefined)return result;}
 if(method==="GET"){
  if(path==="/api/state")return legacy();
  if(path==="/api/presets")return api("cases");
  if(path==="/api/preset"){
   const id=params.get("id"),r=await record(id);
   return snap.caseId===id&&["running","paused"].includes(snap.phase)?snap.caseDefinition:r.preset;
  }
  if(path==="/api/measure-catalog")return (await getCatalog()).measures;
  if(path==="/api/assessment-catalog")return (await getCatalog()).assessments;
  if(path==="/api/algorithms")return (await getCatalog()).algorithms;
  if(path==="/api/debriefing/session")return session();
  if(path==="/api/recording/analysis")return timeline();
 }
 if(method==="POST"){
  const freePage=location.pathname?.endsWith("/free-simulation.html");
  if(freePage&&path!=="/api/free-simulation/start"&&(!snap.freeMode||!["running","paused"].includes(snap.phase)))throw err("Keine freie Simulation aktiv",409);
  const ok=async c=>({ok:true,state:await command(c)});
  if(path==="/api/free-simulation/start"){
   if(snap.freeMode&&["running","paused"].includes(snap.phase))return {ok:true,resumed:true,state:legacy()};
   if(!p.initialValues||typeof p.initialValues!=="object"||Array.isArray(p.initialValues))throw err("Startwerte fehlen");
   // Original Pi form submits rhythm alongside eight numeric vital values.
   const {rhythm="sinus",...values}=p.initialValues;
   return ok({type:"freeStart",rhythm,values:{...values,etco2:typeof values.etco2==="number"?values.etco2/7.50062:values.etco2}});
  }
  if(path==="/api/free-simulation/documentation"){const state=await command({type:"freeDocumentation",enabled:p.enabled});return {ok:true,enabled:state.freeDocumentationEnabled,state};}
  if(path==="/api/free-simulation/pause"){const state=await command({type:snap.phase==="paused"?"resume":"pause"});return {ok:true,paused:state.paused,state};}
  if(path==="/api/free-simulation/end")return ok({type:"stop"});
  if(path==="/api/preset/apply"){await record(p.id);return command({type:"load",caseId:p.id,variantIndex:p.variantIndex});}
  if(path==="/api/debriefing/session/save"){
   if(!["running","paused"].includes(snap.phase)&&Array.isArray(p.trainees))await command({type:"setup",purpose:p.exercisePurpose,participants:p.trainees.map((name,i)=>({name,role:p.traineeRoles?.[i]}))});
   // Live assessment is saved via individual patches, never a full overwrite.
   return {ok:true,session:session()};
  }
  if(path==="/api/debriefing/assessment/patch"){
   if(!["critical","algorithm"].includes(p.kind))throw err("Unbekannte Bewertung");
   await command({type:p.kind==="critical"?"criticalPatch":"algorithmPatch",id:p.id,role:p.role||"PO",patch:p.patch});
   return {ok:true,session:session()};
  }
  if(path==="/api/cpr/rosc")return ok({type:"rosc"});
  if(path==="/api/algorithm/qcpr")return ok({type:"algorithmQcpr",enabled:p.enabled});
  if(path==="/api/recording/start")return ok({type:"start"});
  if(path==="/api/training/pause")return ok({type:snap.phase==="paused"?"resume":"pause"});
  if(path==="/api/training/end")return ok({type:"stop"});
  if(path==="/api/manual-vital")return ok({type:"manual",values:p.key==="bp"?{systolic:p.primary,diastolic:p.secondary}:{[p.key]:p.primary},seconds:p.seconds});
  if(path==="/api/transition")return ok({type:"transition",key:p.key,target:p.target,seconds:p.seconds});
  if(path==="/api/state"){
   if(p.monitorModules){
    const map={hr:["hr"],spo2:["spo2"],resp:["rr"],nibp:["systolic","diastolic"],temp:["temp"],etco2:["etco2"],glucose:["glucose"]},values={};
    for(const [k,v] of Object.entries(p.monitorModules))for(const key of map[k]||[])values[key]=v;
    if(!Object.keys(values).length)throw err("EKG-Monitor nicht Teil dieser Migration",501);
    return command({type:"visibility",values});
   }
   const keys=["hr","spo2","rr","systolic","diastolic","temp","etco2","glucose"],values=Object.fromEntries(Object.entries(p).filter(([k])=>keys.includes(k)));
   if(Object.keys(values).length)return command({type:"set",values});
  }
  if(path==="/api/rhythm")return command({type:"rhythm",rhythm:p.rhythm});
  if(path==="/api/development/trigger")return ok({type:"development",kind:p.kind});
  if(path==="/api/trainer/event-card")return ok({type:"event",index:p.index});
  if(path==="/api/transition/cancel")return ok({type:"cancelTransition"});
  if(path==="/api/documentation/event")return ok({type:"note",text:p.label});
  if(path==="/api/checklist/assessment"){
   const m=(await getCatalog()).measures.measures.find(x=>x.label===p.label);if(!m)throw err("Maßnahme nicht im Katalog");
   return ok({type:"measure",id:m.id,comment:p.comment,roles:p.roles,editLatest:p.append===false});
  }
 }
 throw err("Diese Pi-Funktion ist noch nicht migriert: "+path,501);
}
window.fetch=async (input,opts={})=>{
 const u=new URL(typeof input==="string"?input:input.url||String(input),location.href);
 if(u.origin!==location.origin||!u.pathname.startsWith("/api/")||u.pathname.startsWith("/api/room/"))return nativeFetch(input,opts);
 try{return json(await route(u.pathname,(opts.method||"GET").toUpperCase(),opts.body?JSON.parse(opts.body):{},u.searchParams));}
 catch(e){return json({ok:false,error:e.message},e.status||500);}
};
window.VitaRemoteCloud={presentationApi:api,ready,snapshot:()=>snap?live():null,goNotes,record,media,legacy,session,timeline,command,room,connected:()=>connected,beginReview,lastStoppedRun:()=>lastStoppedRun,phase:()=>snap?.phase,review:()=>review,endReview:()=>{review=null;},examLinked:!!examId,finishExam,savePair:(criterion,PO,GO)=>reviewSave({type:"criticalPair",criterion,patches:{PO,GO}}),saveDiagnosis:(level,comment)=>reviewSave({type:"diagnosis",level,comment}),examReportUrl:role=>url("report-pdf?role="+encodeURIComponent(role)),goLibrary:()=>examId?returnToExam():location.href="/training/library.html?room="+room,goFree:()=>location.href="/training/free-simulation.html?room="+room,goDebrief:()=>location.href="/training/debriefing.html?room="+room+"&id="+encodeURIComponent(snap.runId),goPilot:()=>examId?returnToExam():location.href="/vitasim/?room="+room+"&resume=control"};
// Timer and interpolation remain in the browser, never a polling request.
setInterval(()=>{if(review||!snap||!connected||typeof window.replaceRemoteState!=="function")return;
 const s=legacy(),wasRunning=window.VitaSimRemote?.state?.server?.get()?.running;window.replaceRemoteState(s);if(wasRunning!==s.running&&typeof window.render==="function")window.render();
 if(typeof window.renderRemoteVitalDisplays==="function")window.renderRemoteVitalDisplays();
 if(typeof window.renderRemoteProcessStatus==="function")window.renderRemoteProcessStatus();
 const timer=document.getElementById("timer");if(timer)timer.textContent=String(Math.floor(s.elapsed/60)).padStart(2,"0")+":"+String(Math.floor(s.elapsed%60)).padStart(2,"0");
},250);
})();
