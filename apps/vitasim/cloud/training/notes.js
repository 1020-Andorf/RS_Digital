"use strict";
(()=>{
 const cloud=window.VitaCloud,$=id=>document.getElementById(id);
 const groups=[["3S","Szene · Sicherheit · Situation"],["EE","Erster Eindruck"],["A","Atemweg"],["B","Atmung"],["C","Kreislauf"],["D","Neurologie"],["E","Exposure / Umgebung"],["APP","Apparative Diagnostik"],["MASS","Weitere Maßnahmen"],["KOM","Kommunikation / Teamarbeit"],["RE","Reevaluierung"]];
 const vitals=[["HF","hr","/min"],["SpO₂","spo2","%"],["AF","rr","/min"],["RR",["systolic","diastolic"],"mmHg"],["Temp.","temp","°C"],["etCO₂","etco2","kPa"],["BZ","glucose","mg/dl"]];
 const key="rs-vitasim-observer-"+cloud.room;
 let state=null,live=false,access=null,receivedAt=0,ws,timer,retry=0,closed=false,draft=null,checking=false;
 const active=s=>!!s&&["running","paused"].includes(s.phase);
 const fmt=ms=>{const sec=Math.max(0,Math.floor(ms/1000));return String(Math.floor(sec/60)).padStart(2,"0")+":"+String(sec%60).padStart(2,"0");};
 function read(){try{return JSON.parse(localStorage.getItem(key)||"null");}catch{return null;}}
 let saved=read(),pending={},syncing=false;
 try{pending=JSON.parse(localStorage.getItem(key+"-outbox")||"{}");}catch{}
 function persistPending(){try{localStorage.setItem(key+"-outbox",JSON.stringify(pending));}catch{$("notesError").textContent="Lokaler Speicher voll – Notizen vor dem Schließen sichern.";}}
 async function flush(){
  if(syncing)return;syncing=true;
  try{for(const [id,b] of Object.entries(pending)){
   try{await cloud.api("observation",b);if(pending[id]?.revision===b.revision){delete pending[id];persistPending();}}
   catch(e){$("notesError").textContent=e.status===404?"Training nicht mehr verfügbar – lokale Notizen bitte sichern.":"Notizen noch nicht synchronisiert. Erneuter Versuch bei Verbindung.";if(e.status===404)continue;break;}
  }if(!Object.keys(pending).length)$("notesError").textContent="";
  }finally{syncing=false;}
 }
 function enqueue(){if(!draft)return;draft.revision=Math.max(Date.now(),(draft.revision||0)+1);pending[draft.runId]={runId:draft.runId,revision:draft.revision,rows:JSON.parse(JSON.stringify(draft.rows)),text:draft.text};persistPending();clearTimeout(syncTimer);syncTimer=setTimeout(flush,450);}
 let syncTimer;
 function save(sync=false){if(state?.runId===draft.runId&&!draft.ended)draft.duration=elapsed();if(sync)enqueue();saved=draft;try{localStorage.setItem(key,JSON.stringify(draft));}catch{$("notesError").textContent="Browserspeicher nicht verfügbar. Diese Notizen bleiben nur bis zum Verlassen der Seite erhalten.";}}
 function make(tag,txt,cls){const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;if(cls)e.className=cls;return e;}
 function mark(id,value){const r=draft.rows[id]||{};r.mark=r.mark===value?"":value;r.time=fmt(elapsed());draft.rows[id]=r;save(true);updateMarks(id);}
 function updateMarks(id){for(const b of $("notesChecklist").querySelectorAll("button[data-group='"+id+"']"))b.setAttribute("aria-pressed",String(draft.rows[id]?.mark===b.dataset.mark));}
 function buildChecklist(){
  const target=$("notesChecklist");target.replaceChildren();
  for(const [id,title] of groups){
   const row=make("div",undefined,"notes-observation"),label=make("div",undefined,"notes-category");label.append(make("strong",id),make("span",title));row.append(label);
   const actions=make("div",undefined,"notes-marks");
   for(const [value,name] of [["yes","✓ Durchgeführt"],["no","✕ Auffällig"]]){
    const b=make("button",name);b.type="button";b.dataset.group=id;b.dataset.mark=value;b.setAttribute("aria-label",title+": "+name);b.onclick=()=>mark(id,value);actions.append(b);
   }
   const input=make("input");input.maxLength=500;input.placeholder="Kurzkommentar …";input.setAttribute("aria-label","Kommentar "+title);input.value=draft.rows[id]?.comment||"";
   input.oninput=()=>{draft.rows[id]={...draft.rows[id],comment:input.value,time:fmt(elapsed())};save(true);};
   row.append(actions,input);target.append(row);updateMarks(id);
  }
  $("notesText").value=draft.text||"";
 }
 function elapsed(){return state?state.elapsedMs+(live&&state.phase==="running"?Math.max(0,Date.now()-receivedAt):0):0;}
 function begin(s){
  draft=saved?.runId===s.runId?saved:{runId:s.runId,name:s.caseName,rows:{},text:"",done:false,ended:false};
  save();buildChecklist();
 }
 function summary(){
  $("notesSummaryCase").textContent=draft.name+" · "+fmt(draft.duration||0);
  const target=$("notesSummaryRows");target.replaceChildren();
  for(const [id,title] of groups){const r=draft.rows[id];if(!r?.mark&&!r?.comment)continue;
   const line=make("div",undefined,"notes-summary-row");line.append(make("strong",id+" · "+title),make("span",r.mark==="yes"?"✓ Durchgeführt":r.mark==="no"?"✕ Auffällig":"–"),make("span",r.comment||""),make("small",r.time||""));target.append(line);}
  if(draft.text)target.append(make("p",draft.text,"notes-summary-text"));
  if(!target.children.length)target.append(make("p","Keine Beobachtungen dokumentiert."));
 }
 function accept(s){
  if(s.audience!=="control")throw Error("Ausbilder-Zugang erforderlich");
  if(state&&(s.version<state.version||s.version===state.version&&s.at<state.at))return;
  const previous=state;state=s;receivedAt=Date.now();
  // A new active run always wins over a finished or unconfirmed summary.
  if(!draft&&saved&&!saved.done)draft=saved;
  if(active(s)&&(!draft||draft.runId!==s.runId))begin(s);
  else if(draft&&!draft.done&&!draft.ended&&(draft.runId!==s.runId||s.phase==="stopped")){
   draft.ended=true;draft.duration=previous?.runId===draft.runId?previous.elapsedMs:s.runId===draft.runId?s.elapsedMs:draft.duration||0;if(s.runId===draft.runId)draft.duration=s.elapsedMs;save();summary();
  }
  else if(active(s)&&draft?.runId===s.runId&&!draft.ended&&!$("notesChecklist").children.length)buildChecklist();
  if(active(s)&&draft?.runId===s.runId&&!draft.ended&&!draft.done)save();
  if(draft?.ended&&!draft.done)summary();
  render();
 }
 function render(){
  const reviewing=!!draft?.ended&&!draft.done,running=active(state)&&!!draft&&draft.runId===state.runId&&!draft.done&&!draft.ended;
  $("notesWaiting").hidden=reviewing||running;$("notesLive").hidden=!running;$("notesSummary").hidden=!reviewing;
  $("notesCase").textContent=reviewing?draft.name:running?state.caseName:"Kein aktives Szenario";
  $("notesStatus").parentElement?.parentElement?.setAttribute("data-connection",live?"ok":"lost");
  $("notesStatus").textContent=!live?"Keine Live-Verbindung · Werte nicht aktuell":reviewing?"Szenario beendet":running?(state.phase==="paused"?"Training pausiert":"Training läuft"):"Bereit für das nächste Szenario";
  $("notesControl").hidden=!(access?.controller&&access.count===1);
  clock();
 }
 function clock(){
  $("notesClock").textContent=active(state)?fmt(elapsed()):"";
  if($("notesLive").hidden||!state)return;
  // State snapshots include transitions. Interpolate the same curves as the remote.
  const values={...state.values},dt=live&&state.phase==="running"?Math.max(0,Date.now()-receivedAt):0;
  for(const [k,t] of Object.entries(state.transitions||{})){const f=Math.min(1,(t.elapsedMs+dt)/t.durationMs),v=t.curve==="smooth"?f*f*(3-2*f):t.curve==="fast"?1-Math.pow(1-f,2.7):t.curve==="delayed"?Math.pow(f,2.4):f;values[k]=t.start+(t.target-t.start)*v;}
  const host=$("notesVitals");if(!host.children.length)for(const [title,,unit] of vitals){const cell=make("div",undefined,"notes-vital");cell.append(make("span",title),make("strong","–"),make("small",unit));host.append(cell);}
  vitals.forEach(([,k],i)=>{const f=n=>Number.isFinite(values[n])?(n==="temp"||n==="etco2"?values[n].toFixed(1):Math.round(values[n])):"–";host.children[i].querySelector("strong").textContent=!live?"–":Array.isArray(k)?k.map(f).join("/"):f(k);});
 }
 function role(a){access=a;if(state&&a.controller&&a.count>1&&!(draft?.ended&&!draft.done)){cloud.go(active(state)?state.freeMode?"free-simulation.html":"remote.html":"library.html");return;}render();}
 window.addEventListener("vitasim-presence",e=>role(e.detail));
 async function connect(){
  if(closed)return;
  try{
   access=await cloud.presence();const fresh=await cloud.api("state");live=true;accept(fresh);role(access);flush();
   const url=new URL("/api/room/"+cloud.room+"/socket",location.href);url.protocol=url.protocol==="https:"?"wss:":"ws:";
   ws=new WebSocket(url);
   ws.onmessage=e=>{try{const m=JSON.parse(e.data);if(m.type==="state"){live=true;retry=0;accept(m.data);flush();}}catch(err){$("notesError").textContent=err.message;ws.close();}};
   ws.onclose=()=>{live=false;render();if(!closed)timer=setTimeout(connect,Math.min(15000,1000*2**retry++));};
  }catch(e){live=false;render();$("notesError").textContent=e.message;if(!closed&&![401,403].includes(e.status))timer=setTimeout(connect,Math.min(15000,1000*2**retry++));}
 }
 $("notesControl").onclick=async()=>{const a=await cloud.presence();if(a.controller&&a.count===1)cloud.go(active(state)?state.freeMode?"free-simulation.html":"remote.html":"library.html");};
 $("notesLogout").onclick=async()=>{try{await cloud.api("presence",{leave:true});await cloud.api("logout",{});sessionStorage.removeItem("rs-vitasim-room");location.replace("/vitasim/?login=1");}catch(e){$("notesError").textContent=e.message;}};
 $("notesText").oninput=()=>{if(draft){draft.text=$("notesText").value;save(true);}};
 $("notesPrint").onclick=()=>window.print();
 $("notesDone").onclick=()=>{draft.done=true;save(true);flush();if(active(state)&&state.runId!==draft.runId)begin(state);role(access||{controller:false,count:0});render();};
 async function checkConnection(){
  if(closed||checking||Date.now()-receivedAt<10000&&live)return;checking=true;
  try{const fresh=await cloud.api("state");live=true;accept(fresh);flush();}
  catch(e){live=false;render();if(e.status===401||e.status===403)$( "notesError").textContent="Anmeldung abgelaufen. Lokal gespeicherte Notizen bleiben erhalten.";}
  finally{checking=false;}
 }
 addEventListener("offline",()=>{live=false;render();});addEventListener("online",checkConnection);
 setInterval(checkConnection,5000);
 addEventListener("pagehide",()=>{closed=true;clearTimeout(timer);ws?.close();});
 addEventListener("pageshow",e=>{if(e.persisted){closed=false;connect();}});
 setInterval(clock,500);setInterval(flush,5000);connect();
})();
