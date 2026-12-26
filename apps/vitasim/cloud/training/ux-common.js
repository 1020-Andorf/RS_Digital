/* Local UI preferences and readable, compact device status; no patient data stored here. */
(()=>{
"use strict";
const paths={wifi:'<path d="M2 8a16 16 0 0 1 20 0M5 12a11 11 0 0 1 14 0m-11 4a6 6 0 0 1 8 0m-4 4h.01"/>',monitor:'<rect x="3" y="3" width="18" height="14" rx="2"/><path d="M8 21h8m-4-4v4"/>',users:'<circle cx="9" cy="8" r="3"/><path d="M2 20v-2a7 7 0 0 1 14 0v2m1-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5"/>',bluetooth:'<path d="m6 7 12 10-6 4V3l6 4L6 17"/>',activity:'<path d="M2 12h5l3-7 4 14 3-7h5"/>',note:'<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6m-6 4h6m-6 4h4"/>',stop:'<rect x="6" y="6" width="12" height="12" rx="1"/>',star:'<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9z"/>',filter:'<path d="M4 6h16M7 12h10m-7 6h4"/>',more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>'};
const icon=name=>'<svg class="ux-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(paths[name]||'')+'</svg>';
function read(key,fallback){try{return JSON.parse(localStorage.getItem("rs-ux:"+key))??fallback;}catch{return fallback;}}
function write(key,value){try{localStorage.setItem("rs-ux:"+key,JSON.stringify(value));return true;}catch{return false;}}
function deviceStatus(host,d){
 if(!host)return;
 const ok=!!d;host.dataset.connection=ok?"ok":"lost";host.dataset.empty="false";
 const entries=[["wifi","Steuerung",ok?Number(!!d.controller):null],["users","Beobachter",ok?d.observers:null],["monitor","Raummonitor",ok?d.monitors:null],["bluetooth","BLE-Connector",ok?d.ble:null]];
 let button=host.querySelector("button");
 if(!button){host.replaceChildren();button=document.createElement("button");button.type="button";button.className="ux-device-button";host.append(button);button.onclick=()=>{
  const dialog=document.createElement("dialog");dialog.className="ux-dialog";dialog.setAttribute("aria-label","Gerätestatus");
  const h=document.createElement("h2");h.textContent="Gerätestatus";const list=document.createElement("div");list.className="ux-device-detail";
  for(const [name,label,n] of host.uxDevices){const row=document.createElement("div");row.innerHTML=icon(name);const t=document.createElement("span");t.textContent=label;const v=document.createElement("b");v.textContent=n===null?"Unbekannt":n?String(n)+" verbunden":"Nicht verbunden";row.append(t,v);list.append(row);}
  const close=document.createElement("button");close.textContent="Schließen";close.onclick=()=>dialog.close();dialog.append(h,list,close);document.body.append(dialog);dialog.addEventListener("close",()=>{dialog.remove();button.focus();},{once:true});dialog.showModal();
 };}
 host.uxDevices=entries;button.innerHTML=entries.map(([key,label,n])=>'<span class="ux-device '+(n===null?"lost":n?"online":"off")+'" title="'+label+'">'+icon(key)+(Number.isInteger(n)?'<small>'+n+'</small>':'')+'</span>').join("");
 const summary=entries.map(([,label,n])=>label+": "+(n??"unbekannt")).join(" · ");button.setAttribute("aria-label","Gerätestatus: "+summary);host.title=summary;host.dataset.compact=summary;
}
window.VitaUX={icon,read,write,deviceStatus};
})();
