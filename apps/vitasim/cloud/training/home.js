/* Public room entry; the room assigns the first instructor control. */
(()=>{
"use strict";
const $=id=>document.getElementById(id),params=new URLSearchParams(location.search);
let remembered="";try{remembered=sessionStorage.getItem("rs-vitasim-room")||"";}catch{}
const raw=params.get("room")||remembered.split("/")[0]||"3";
let base=raw.split("/")[0];
if(!/^(?:[3-9]|[1-9]\d{1,3})$/.test(base))base="3";
let room=base+(params.get("slot")==="B"||raw.endsWith("/b")?"/b":"");
async function api(action,body){const r=await fetch("/api/room/"+(action==="login"?base:room)+"/"+action,{method:body===undefined?"GET":"POST",headers:body===undefined?{}:{"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body),cache:"no-store"});const data=await r.json();if(!r.ok)throw Error(data.error||"HTTP "+r.status);return data;}
async function enter(s){
 if(s.audience!=="control")throw Error("Ausbilder-Zugang erforderlich");
 try{sessionStorage.setItem("rs-vitasim-room",room);}catch{}
 const access=await api("presence",{});
 const dest=new URLSearchParams({room});
 if(access.controller&&params.get("view")==="evening"){
  dest.set("view","evening");
  for(const name of ["plan","liste","mode","kurs","from"])if(params.has(name))dest.set(name,params.get(name));
 }
 location.replace("/training/"+(access.controller?"library.html":"notes.html")+"?"+dest);
}
async function init(){
 const select=$("room");
 const submit=document.querySelector?.("#cloudLoginForm button");if(submit)submit.disabled=true;
 if(select.options){
  let rows=[];
  try{const r=await fetch("/api/platform/training-rooms",{cache:"no-store",signal:globalThis.AbortSignal?.timeout?.(5000)});if(r.ok)rows=await r.json();}catch{}
  for(const entry of [{id:"3",name:"OST Übungsraum"},...rows]){
   const label=entry.id==="3"?entry.name:entry.id+" · "+entry.name;
   if(entry.id!=="3")select.append(new Option(label,entry.id));
   if(params.get("from")!=="academy")select.append(new Option(label+" · Patient B",entry.id+"/b"));
   try{sessionStorage.setItem("room-name:"+entry.id,entry.name);}catch{}
  }
  select.onchange=()=>{
   const dest=new URL(location.href);
   dest.searchParams.set("room",select.value.split("/")[0]);
   if(select.value.endsWith("/b")){dest.searchParams.set("slot","B");dest.searchParams.set("view","evening");}
   else dest.searchParams.delete("slot");
   dest.searchParams.set("login","1");location.replace(dest);
  };
 }
 select.value=room;
 if(!select.value){$("loginMessage").textContent="Raum nicht verfügbar. Bitte einen anderen Raum wählen.";return;}
if(submit)submit.disabled=false;
$("cloudLoginForm").onsubmit=async e=>{e.preventDefault();const btn=e.submitter;btn.disabled=true;$("loginMessage").textContent="";try{await api("login",{role:"control",code:$("code").value});$("code").value="";await enter(await api("state"));}catch(e){$("loginMessage").textContent=e.message;}finally{btn.disabled=false;}};
if(params.get("login")!=="1"&&(params.get("resume")==="control"||remembered===room)){
 api("state").then(enter).catch(()=>{try{sessionStorage.removeItem("rs-vitasim-room");}catch{}});
}
}
init();
})();
