import {createTrainingPanel} from "./training-panel.js";
const $=id=>document.getElementById(id);
const defs={hr:["Herzfrequenz","/min",0,300,1],spo2:["SpO₂","%",0,100,1],rr:["Atemfrequenz","/min",0,100,1],systolic:["RR systolisch","mmHg",0,300,1],diastolic:["RR diastolisch","mmHg",0,200,1],temp:["Temperatur","°C",20,45,.1],etco2:["etCO₂","kPa",0,20,.1],glucose:["Blutzucker","mg/dl",0,800,1]};
let room="",role="",snapshot=null,receivedAt=0,socket=null,online=false,retry=0,reconnectTimer=null,busy=false,epoch=0,checking=false,lastContact=0,socketLive=false;
const uri=action=>"/api/room/"+room+"/"+action;
const msg=(id,t)=>$(id).textContent=t;
async function api(action,data){
 const r=await fetch(uri(action),{method:data===undefined?"GET":"POST",headers:data===undefined?{}:{"Content-Type":"application/json"},body:data===undefined?undefined:JSON.stringify(data),cache:"no-store",...(typeof AbortSignal!=="undefined"&&AbortSignal.timeout?{signal:AbortSignal.timeout(8000)}:{})});
 const b=await r.json();if(!r.ok)throw Object.assign(Error(b.error||"Fehler"),{status:r.status});return b;
}
const trainingPanel=createTrainingPanel(api,command);
function makeViews(){
 for(const [k,[label,unit,min,max,step]] of Object.entries(defs)){
  const form=document.createElement("article");form.className="vital";
  form.innerHTML=`<small>${label} · ${unit}</small><strong class="number" id="control-${k}">–</strong><form><input type="number" aria-label="${label}" min="${min}" max="${max}" step="${step}" required><button>Setzen</button></form><label class="release"><input type="checkbox">Am Monitor freigeben</label>`;
  const input=form.querySelector('input[type="number"]'), release=form.querySelector('input[type="checkbox"]');
  form.querySelector("form").onsubmit=e=>{e.preventDefault();command({type:"set",values:{[k]:Number(input.value)}})};
  release.onchange=()=>command({type:"visibility",values:{[k]:release.checked}});
  $("editGrid").append(form);form.dataset.key=k;
  const monitor=document.createElement("div");monitor.className="monitor-value";const caption=document.createElement("small");caption.textContent=label+" · "+unit;
  const num=document.createElement("strong");num.id="monitor-"+k;num.textContent="–";monitor.append(caption,num);$("monitorGrid").append(monitor);
  const opt=document.createElement("option");opt.value=k;opt.textContent=label;$("transitionKey").append(opt);
 }
}
function clock(ms){const s=Math.floor(Math.max(0,ms)/1000);return String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0");}
function curve(f,c){f=Math.max(0,Math.min(1,f));return c==="smooth"?f*f*(3-2*f):c==="fast"?1-Math.pow(1-f,2.7):c==="delayed"?Math.pow(f,2.4):f}
function liveView(){
 if(!snapshot)return null;const s=structuredClone(snapshot),dt=online?performance.now()-receivedAt:0;
 if(s.phase==="running"){
   const safe=Math.max(0,Math.min(dt,s.startedAt+14400000-s.at));s.elapsedMs+=safe;
   for(const [k,tr] of Object.entries(s.transitions)){s.values[k]=tr.start+(tr.target-tr.start)*curve((tr.elapsedMs+safe)/tr.durationMs,tr.curve);}
 }
 if(s.startedAt!==null&&s.at+dt>=s.startedAt+14400000&&["running","paused"].includes(s.phase))s.phase="stopped";
 return s;
}
function tick(){
 const s=liveView();if(!s)return;
 msg("clock",clock(s.elapsedMs));msg("phase",({idle:"Bereit",running:"Läuft",paused:"Pausiert",stopped:"Beendet"})[s.phase]);
 for(const [k,d] of Object.entries(defs)){
   const v=s.values[k], val=v==null?"–":d[4]===.1?v.toFixed(1):String(Math.round(v));
   msg("control-"+k,val);msg("monitor-"+k,online&&["running","paused"].includes(s.phase)?val:"–");
 }
 trainingPanel.connection(online,busy);
 const live=["running","paused"].includes(s.phase);$("load").disabled=!online||busy||live;$("start").disabled=!online||busy||s.phase!=="idle";$("pause").disabled=!online||busy||s.phase!=="running";$("resume").disabled=!online||busy||s.phase!=="paused";$("stop").disabled=!online||busy||!live;
 document.querySelectorAll("#editGrid input,#editGrid button,#transitionForm input,#transitionForm select,#transitionForm button,#noteForm input,#noteForm button").forEach(el=>el.disabled=!online||busy||!live);
}
function accept(s){
 if(snapshot&&(s.version<snapshot.version||s.version===snapshot.version&&s.at<snapshot.at))return;
 snapshot=s;receivedAt=performance.now();lastContact=receivedAt;if(role==="control"){trainingPanel.update(s);$("freeLink").href="/training/free-simulation.html?room="+encodeURIComponent(room);$("remoteLink").href="/training/"+(s.freeMode&&["running","paused"].includes(s.phase)?"free-simulation.html":"remote.html")+"?room="+encodeURIComponent(room);$("libraryLink").href="/training/library.html?room="+encodeURIComponent(room);if([...$("cases").options].some(o=>o.value===s.caseId))$("cases").value=s.caseId;}msg("caseName",role==="control"?s.caseName:"Patientenmonitor");
 for(const el of $("editGrid").children){const k=el.dataset.key;const input=el.querySelector('input[type="number"]');if(document.activeElement!==input)input.value=s.values[k]??"";el.querySelector('input[type="checkbox"]').checked=s.visible[k];}
 $("notes").replaceChildren();for(const n of s.notes||[]){const li=document.createElement("li");li.textContent=clock(n.elapsedMs)+" · "+n.text;$("notes").append(li);}
 tick();
}
function connected(v){online=v;msg("connection",v?(socketLive?"Live verbunden":"Verbunden · Ersatzverbindung"):"Keine Live-Verbindung");tick();}
function connect(){
 const current=epoch, u=new URL(uri("socket"),location.href);u.protocol=location.protocol==="https:"?"wss:":"ws:";
 socket=new WebSocket(u);
 socket.onmessage=e=>{if(current!==epoch)return;try{const m=JSON.parse(e.data);if(m.type==="state"){retry=0;socketLive=true;connected(true);accept(m.data);}}catch{}};
 socket.onclose=()=>{if(current!==epoch)return;socketLive=false;connected(false);const delay=Math.min(30000,1000*Math.pow(2,retry++));reconnectTimer=setTimeout(async()=>{if(current!==epoch)return;try{const fresh=await api("state");if(current!==epoch)return;connected(true);accept(fresh);connect();}catch(e){if(e.status===401){leave(false);msg("loginMessage","Sitzung abgelaufen. Bitte erneut anmelden.");}else connect();}},delay);};
 socket.onerror=()=>socket.close();
}
async function command(payload){
 if(!online||busy||!snapshot)return;busy=true;msg("message","");tick();
 try{const result=await api("action",{...payload,version:snapshot.version});accept(result);}
 catch(e){msg("message",e.status?e.message:"Speicherstatus unklar – Befehl nicht automatisch wiederholt.");try{accept(await api("state"));}catch{connected(false);}}
 finally{busy=false;tick();}
}
async function leave(logout=true){epoch++;socketLive=false;clearTimeout(reconnectTimer);socket?.close();connected(false);if(logout)try{await api("logout",{});}catch{}snapshot=null;busy=false;$("workspace").hidden=true;$("login").hidden=false;}
async function enter(){
 const state=await api("state");if(state.audience!==role)throw Error("Falsche Rolle – bitte anmelden.");
 if(role==="control"){const cases=await api("cases");$("cases").replaceChildren(...cases.map(c=>new Option(c.name,c.id)));await trainingPanel.load();}
 $("controller").hidden=role!=="control";$("monitor").hidden=role!=="monitor";
 msg("roomLabel",({"1":"RS Prüfung - Intern","2":"RS Prüfung - Trauma","3":"OST Übungsraum"}[room]||room)+" · "+(role==="control"?"Ausbilder":"Monitor"));
 $("workspace").hidden=false;$("login").hidden=true;accept(state);epoch++;retry=0;connect();
}
$("loginForm").onsubmit=async e=>{
 e.preventDefault();room=$("room").value;role=$("role").value;msg("loginMessage","");const button=e.submitter;button.disabled=true;
 try{await api("login",{role,code:$("code").value});$("code").value="";await enter();}
 catch(e){msg("loginMessage",e.message);}finally{button.disabled=false;}
};
$("leave").onclick=()=>leave();
for(const type of ["start","pause","resume","stop"])$(type).onclick=()=>command({type});
$("load").onclick=async()=>{if(await window.RSDialog.choice("Aktuellen Fall und Notizen dieses Raums verwerfen und neue Vorlage laden?"))command({type:"load",caseId:$("cases").value});};
$("transitionForm").onsubmit=e=>{e.preventDefault();command({type:"transition",key:$("transitionKey").value,target:Number($("target").value),seconds:Number($("seconds").value),curve:$("curve").value});};
$("noteForm").onsubmit=async e=>{e.preventDefault();const n=$("note");await command({type:"note",text:n.value});if(!$("message").textContent)n.value="";};
async function checkConnection(){
 if(!snapshot||checking||online&&performance.now()-lastContact<10000)return;checking=true;const current=epoch;
 try{const fresh=await api("state");if(current!==epoch)return;connected(true);accept(fresh);}
 catch(e){if(current!==epoch)return;connected(false);if(e.status===401){leave(false);msg("loginMessage","Sitzung abgelaufen. Bitte erneut anmelden.");}}
 finally{checking=false;}
}
window.addEventListener("offline",()=>{socketLive=false;connected(false);});window.addEventListener("online",checkConnection);
makeViews();setInterval(tick,250);setInterval(checkConnection,5000);
const params=new URLSearchParams(location.search);
if(params.get("resume")==="control"&&["1","2","3"].includes(params.get("room"))){room=params.get("room");role="control";$("room").value=room;enter().catch(e=>msg("loginMessage",e.message));}

