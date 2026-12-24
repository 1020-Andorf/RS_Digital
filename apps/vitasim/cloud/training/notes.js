"use strict";
(()=>{
 const cloud=window.VitaCloud,$=id=>document.getElementById(id),input=$("notesText");
 let state=null,live=false,busy=false,draftRun=null,receivedAt=0,retry=0,ws,timer,closed=false;
 const active=s=>!!s&&["running","paused"].includes(s.phase);
 const fmt=ms=>{const sec=Math.max(0,Math.floor(ms/1000));return String(Math.floor(sec/60)).padStart(2,"0")+":"+String(sec%60).padStart(2,"0");};
 function accept(s){
  if(s.audience!=="control")throw Error("Ausbilder-Zugang erforderlich");
  if(state&&(s.version<state.version||s.version===state.version&&s.at<state.at))return;
  state=s;receivedAt=Date.now();render();
 }
 function render(){
  const running=active(state);
  $("notesCase").textContent=state?.caseName||"Kein Training ausgewählt";
  $("notesStatus").textContent=!live?"Keine Live-Verbindung":state?.phase==="running"?"Training läuft":state?.phase==="paused"?"Training pausiert":state?.phase==="stopped"?"Training beendet · Notizen im Archiv":"Kein aktives Training";
  $("notesSubmit").disabled=!live||!running||busy||!input.value.trim()||draftRun!==state?.runId;
  $("notesControl").disabled=!live||!running;
  const rows=[...(state?.notes||[]).map(x=>({...x,kind:"Notiz",text:x.text})),...(state?.documentation||[]).map(x=>({...x,kind:"Dokumentation",text:x.label+(x.comment?" · "+x.comment:"")}))].sort((a,b)=>a.elapsedMs-b.elapsedMs||a.at-b.at).reverse();
  $("notesTimeline").replaceChildren(...rows.map(x=>{const li=document.createElement("li"),time=document.createElement("time"),p=document.createElement("p");time.textContent=fmt(x.elapsedMs)+" · "+x.kind;p.textContent=x.text;li.append(time,p);return li;}));
  $("notesEmpty").hidden=rows.length>0;
  if(input.value.trim()&&draftRun&&draftRun!==state?.runId)$("notesError").textContent="Der Trainingsfall hat gewechselt. Alte Notiz kopieren oder leeren, bevor du fortfährst.";
  clock();
 }
 function clock(){if(!state)return;$("notesClock").textContent=fmt(state.elapsedMs+(live&&state.phase==="running"?Math.max(0,Date.now()-receivedAt):0));}
 async function connect(){
  if(closed)return;
  try{
   accept(await cloud.api("state"));
   const url=new URL("/api/room/"+cloud.room+"/socket",location.href);url.protocol=url.protocol==="https:"?"wss:":"ws:";
   ws=new WebSocket(url);
   ws.onmessage=e=>{try{const m=JSON.parse(e.data);if(m.type==="state"){live=true;retry=0;accept(m.data);}}catch(err){$("notesError").textContent=err.message;ws.close();}};
   ws.onclose=()=>{live=false;render();if(!closed)timer=setTimeout(connect,Math.min(15000,1000*2**retry++));};
  }catch(e){live=false;render();$("notesError").textContent=e.message;if(!closed&&![401,403].includes(e.status))timer=setTimeout(connect,Math.min(15000,1000*2**retry++));}
 }
 $("notesRoom").textContent=cloud.roomName||"OST Übungsraum";
 $("notesBack").onclick=()=>cloud.go("library.html");
 $("notesControl").onclick=()=>{if(active(state))cloud.go(state.freeMode?"free-simulation.html":"remote.html");};
 input.oninput=()=>{if(!input.value.trim())draftRun=null;else if(!draftRun)draftRun=state?.runId;render();};
 $("notesClear").onclick=()=>{input.value="";draftRun=null;$("notesError").textContent="";render();};
 $("notesForm").onsubmit=async e=>{
  e.preventDefault();if(!live||!active(state)||busy||draftRun!==state.runId)return;
  busy=true;$("notesError").textContent="";render();const runId=state.runId,text=input.value.trim();
  try{
   const fresh=await cloud.api("state");accept(fresh);
   if(!live||!active(fresh)||fresh.runId!==runId)throw Error("Training hat gewechselt oder ist nicht mehr aktiv.");
   const saved=await cloud.api("action",{type:"note",version:fresh.version,text});accept(saved);
   if(input.value.trim()===text){input.value="";draftRun=null;}
  }catch(err){$("notesError").textContent=err.status===409?"Der Trainingszustand hat sich geändert. Bitte Verlauf prüfen und erneut speichern.":err.message;}
  finally{busy=false;render();}
 };
 addEventListener("pagehide",()=>{closed=true;clearTimeout(timer);ws?.close();});
 addEventListener("pageshow",e=>{if(e.persisted){closed=false;connect();}});
 setInterval(clock,1000);connect();
})();
