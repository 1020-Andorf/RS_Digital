"use strict";
const $=id=>document.getElementById(id);
const fields={active:"active",wissen:"wissenFlag",redaktion:"redaktion",vitasim:"vitasim",pruefung:"pruefungFlag",admin:"adminFlag"};
const names={wissen:"Wissen",redaktion:"Redaktion",vitasim:"VitaSim",pruefung:"Prüfung",admin:"Administration"};
async function api(path,data){
 const r=await fetch("/api/platform/"+path,{method:data===undefined?"GET":"POST",headers:data===undefined?{}:{"Content-Type":"application/json"},body:data===undefined?undefined:JSON.stringify(data),cache:"no-store"});
 let x;try{x=await r.json();}catch{throw Error("Anmeldung oder Serververbindung prüfen (HTTP "+r.status+")");}
 if(!r.ok)throw Error(x.error||"HTTP "+r.status);return x;
}
function status(text){$("status").textContent=text;$("status").hidden=!text;}
function edit(m={}){
 $("email").value=m.email||"";$("email").readOnly=!!m.email;$("name").value=m.display_name||"";
 for(const [key,id] of Object.entries(fields))$(id).checked=key==="active"?m.active!==0:!!m[key];
 $("memberForm").hidden=false;$("adminStatus").textContent="";$("email").focus();
}
async function members(){
 const {members}=await api("users");const host=$("members");host.replaceChildren();
 for(const m of members){
  const r=document.createElement("tr");for(const t of [m.display_name?m.display_name+" · "+m.email:m.email,Object.entries(names).filter(([k])=>m[k]).map(([,v])=>v).join(", ")||"Keine",m.active?"Aktiv":"Gesperrt"]){const c=document.createElement("td");c.textContent=t;r.append(c);}
  const c=document.createElement("td"),b=document.createElement("button");b.className="secondary";b.textContent="Bearbeiten";b.onclick=()=>edit(m);c.append(b);r.append(c);host.append(r);
 }
}
$("newMember").onclick=()=>edit();$("cancelMember").onclick=()=>$("memberForm").hidden=true;
$("memberForm").onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;
 try{await api("users",{email:$("email").value.trim(),display_name:$("name").value,...Object.fromEntries(Object.entries(fields).map(([k,id])=>[k,$(id).checked]))});await members();$("adminStatus").textContent="Gespeichert.";}
 catch(e){$("adminStatus").textContent=e.message;}finally{b.disabled=false;}
};
document.querySelectorAll("[data-room]").forEach(b=>b.onclick=async()=>{const btns=[...document.querySelectorAll("[data-room]")];btns.forEach(x=>x.disabled=true);$("roomStatus").textContent="Trainingsraum wird geöffnet …";try{await api("room",{room:b.dataset.room});location.href="/vitasim/?room="+b.dataset.room+"&resume=control";}
 catch(e){$("roomStatus").textContent=e.message;btns.forEach(x=>x.disabled=false);}});
(async()=>{try{const m=await api("me");$("account").textContent=m.name;$("welcome").textContent="Willkommen, "+m.name+".";for(const [id,k] of [["sim","vitasim"],["wissen","wissen"],["pruefung","pruefung"],["admin","admin"]])$(id).hidden=!m.permissions[k];if(m.permissions.wissen&&!m.wissenLive)$("wissenMode").textContent="Lokaler Wissensstand · Live-API noch nicht eingerichtet";if(!Object.values(m.permissions).some(Boolean))status("Keine Module freigeschaltet. Bitte an die Plattformverwaltung wenden.");if(m.permissions.admin)await members();}catch(e){status(e.message);}})();
