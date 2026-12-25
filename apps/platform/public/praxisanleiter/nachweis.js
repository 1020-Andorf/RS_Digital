"use strict";
(()=>{
const $=id=>document.getElementById(id),api=async(p,b)=>{const r=await fetch("/api/platform/workspace/"+p,b===undefined?{}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(b)}),v=await r.json();if(!r.ok)throw Error(v.error||"Anfrage fehlgeschlagen");return v;},run=async f=>{try{await f();$("status").textContent="";}catch(e){$("status").textContent=e.message;}};
let data;const entry=$("entry"),people=$("people"),opt=(s,v,t)=>{const o=document.createElement("option");o.value=v;o.textContent=t;s.append(o);};
function render(){const p=people.value,r=data.entries.filter(e=>e.person===p).sort((a,b)=>b.date.localeCompare(a.date));$("entries").replaceChildren();for(const k of ["skill","scenario","goal"]){const h=document.createElement("p");h.textContent=({skill:"Fertigkeiten",scenario:"Szenarien",goal:"Lernziele"})[k]+": "+r.filter(e=>e.kind===k).length;$("entries").append(h);}for(const e of r){const row=document.createElement("div");row.className="user-card";const title=document.createElement("strong"),note=document.createElement("p");title.textContent=e.date+" · "+e.title;note.textContent=e.note;row.append(title,note);$("entries").append(row);}entry.querySelector("button").disabled=!p;$("remove").disabled=!p;}
async function load(){const old=people.value;data=await api("register");people.replaceChildren();opt(people,"","Auswählen");for(const p of data.people)opt(people,p.id,p.course+" · "+p.name);people.value=old;render();}
$("person").onsubmit=e=>{e.preventDefault();run(async()=>{await api("register",{type:"person",...Object.fromEntries(new FormData(e.target))});e.target.reset();await load();});};
people.onchange=render;entry.onsubmit=e=>{e.preventDefault();run(async()=>{await api("register",{type:"entry",person:people.value,...Object.fromEntries(new FormData(entry))});await load();});};
$("remove").onclick=()=>run(async()=>{if(!await window.RSDialog.choice("Teilnehmer und alle zugehörigen Nachweise endgültig löschen?"))return;await api("register",{type:"remove",person:people.value,confirm:"LÖSCHEN"});await load();});
$("runs").onchange=()=>{if(!$("runs").value)return;entry.elements.kind.value="scenario";entry.elements.title.value=$("runs").selectedOptions[0].textContent;};
entry.elements.kind.onchange=()=>{if(entry.elements.kind.value!=="scenario")$("runs").value="";};
entry.elements.date.value=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Vienna"}).format(new Date());
run(load);run(async()=>{for(const a of await api("register-archives"))opt($("runs"),a.id,a.caseName+" · "+new Date(a.archivedAt).toLocaleDateString("de-AT"));});
fetch("/api/wissen/progress").then(r=>r.json()).then(b=>{for(const c of b.items||[])opt($("courses"),c.name,c.name);}).catch(()=>{});
})();
