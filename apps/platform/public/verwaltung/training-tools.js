"use strict";
(()=>{
const $=id=>document.getElementById(id==="status"&&document.getElementById("trainingPanel")?"trainingPanelStatus":id),api=async(path,data)=>{const r=await fetch("/api/platform/workspace/"+path,data===undefined?{}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});const b=await r.json();if(!r.ok)throw Error(b.error||"Anfrage fehlgeschlagen");return b;},run=async f=>{try{$("status").textContent="";await f();}catch(e){$("status").textContent=e.message;}},el=(tag,text)=>{const x=document.createElement(tag);x.textContent=text;return x;};
let selected;
function opt(select,value,label){const o=el("option",label);o.value=value;select.append(o);}
async function rooms(){const rows=await api("rooms");$("rooms").replaceChildren();for(const r of rows){const row=el("div","");row.className="user-card";row.dataset.fixedRoom=r.room;row.append(el("strong",["","RS Prüfung – Intern","RS Prüfung – Trauma","OST Übungsraum"][Number(r.room)]),el("p",(r.reserved?"Prüfung reserviert":({idle:"Bereit",running:"Läuft",paused:"Pausiert",stopped:"Beendet"})[r.phase]||"Nicht verfügbar")+" · Steuerung: "+(r.controller?"aktiv":"keine Geräte-Lease")+" · Beobachter: "+(r.observers??"–")+" · Monitor: "+(r.monitors??"–")+" · BLE: "+(r.ble??"–")));$("rooms").append(row);}}
let caseMeasureCatalog={measures:[],groups:[]};
const esc=value=>String(value??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
function useMeasureCatalog(c){
 caseMeasureCatalog=c;
 $("cloudMeasureGroup").replaceChildren(...c.groups.map(g=>new Option(g.title,g.key)));
 const list=$("caseMeasureVisibility");list.replaceChildren();
 for(const m of c.measures.filter(window.rsIsAction)){
  const b=el("button",m.label);b.type="button";b.dataset.measureId=m.id;
  b.setAttribute("aria-label",m.label+" bearbeiten");
  if(m.displayName)b.append(el("small",m.displayName));
  const pen=el("span","");pen.className="catalog-pen";
  pen.innerHTML='<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4"/></svg>';
  b.append(pen);list.append(b);
 }
}
async function measures(){
 useMeasureCatalog((await api("training-catalog")).measures);
 $("newMeasure").disabled=false;
 $("newMeasure").onclick=()=>{startMeasureEdit();$("cloudMeasureCreate").open=true;$("cloudMeasureName").focus()};
}
/*measure-controls*/
const removeMeasure=el("button","Maßnahme löschen");
removeMeasure.type="button";removeMeasure.id="deleteCatalogMeasure";
$("cloudMeasureCancel").before(removeMeasure);
const formBox=$("cloudMeasureCreate");
$("cloudMeasureSummary").tabIndex=-1;
$("cloudMeasureSummary").onclick=e=>e.preventDefault();
const updateRemove=()=>{removeMeasure.hidden=!measureEditId};
formBox.addEventListener("toggle",updateRemove);
new MutationObserver(updateRemove).observe($("cloudMeasureSummary"),{childList:true});
updateRemove();
removeMeasure.onclick=async()=>{
 const id=measureEditId,revision=measureEditRevision;
 const m=caseMeasureCatalog.measures.find(x=>x.id===id);
 const controls=[$("cloudMeasureSave"),$("cloudMeasureCancel"),$("newMeasure"),removeMeasure];
 if(!m||controls.some(b=>b.disabled))return;
 controls.forEach(b=>b.disabled=true);
 try{
  if(!await window.RSDialog.choice("„"+m.label+"“ aus dem gemeinsamen Maßnahmenkatalog löschen?"))return;
  const next=await api("measure-delete",{id,revision});
  useMeasureCatalog(next);
  startMeasureEdit();formBox.open=false;
  $("status").textContent="„"+m.label+"“ wurde gelöscht.";
  $("newMeasure").focus();
 }catch(e){$("cloudMeasureStatus").textContent=e.message}
 finally{controls.forEach(b=>b.disabled=false)}
};
async function cases(){const [a,b]=await Promise.all([api("cases"),api("trash")]);$("case").replaceChildren();opt($("case"),"","Fall auswählen");for(const r of a)opt($("case"),r.id,r.name);for(const r of b)opt($("case"),r.id,"Papierkorb · "+r.name);if(selected)$("case").value=selected;await history();}
async function history(){selected=$("case").value;$("history").replaceChildren();if(!selected)return;const h=await api("history?id="+encodeURIComponent(selected));$("history").append(el("p",h.deleted?"Gelöscht":("Aktuelle Version: "+h.revision)));for(const v of h.versions){const row=el("div","");row.className="user-card";row.dataset.fixedRoom=r.room;row.append(el("strong","Version "+v.revision+" · "+v.name),el("p",v.updatedAt?new Date(v.updatedAt).toLocaleString("de-AT"):"Ausgangsversion"));const b=el("button","Wiederherstellen");b.onclick=()=>run(async()=>{if(!await window.RSDialog.choice("Version "+v.revision+" als aktuellen Fall wiederherstellen?"))return;await api("restore",{id:selected,revision:v.revision,expectedRevision:h.revision});await cases();$("status").textContent="Version wiederhergestellt.";});row.append(b);$("history").append(row);}if(!h.versions.length)$("history").append(el("p","Keine gespeicherten früheren Versionen."));}
$("case").onchange=()=>run(history);$("refresh").onclick=()=>run(rooms);run(async()=>{await Promise.all([rooms(),measures(),cases()]);});setInterval(()=>{if(!$("rooms").closest("[hidden]"))run(rooms)},15000);
})();

(()=>{
 const root=document.getElementById("roomDirectory");
 if(!root)return;
 function add(parent,tag,text="",cls=""){
  const n=document.createElement(tag);n.textContent=text;n.className=cls;parent.append(n);return n;
 }
 const list=add(root,"div","","managed-rooms"),msg=add(root,"p","","hint");
 msg.setAttribute("role","status");
 async function api(data){
  const res=await fetch("/api/platform/manage-rooms",data?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)}:{cache:"no-store"});
  const b=await res.json();if(!res.ok)throw Error(b.error||"Raumdaten nicht verfügbar");return b;
 }
 function button(parent,title,fn,cls=""){
  const b=add(parent,"button",title,cls);b.type="button";
  b.onclick=async()=>{b.disabled=true;msg.textContent="";try{await fn();}catch(e){msg.textContent=e.message;}finally{b.disabled=false;}};
  return b;
 }
 function edit(r={}){
  const dialog=add(document.body,"dialog","","room-form"),form=add(dialog,"form");
  add(form,"h2",r.id?r.name+" bearbeiten":"Neuer Trainingsraum");
  function input(title,value,max){
   const el=add(add(form,"label",title),"input");el.value=value||"";el.maxLength=max;return el;
  }
  const name=input("Raumname",r.name,60),place=input("Standort",r.location,80);
  name.required=true;
  const pin=input(r.id?"Neuer Raumcode (leer lassen zum Beibehalten)":"Raumcode (6 bis 8 Ziffern)","",8);
  pin.type="password";pin.inputMode="numeric";pin.autocomplete="new-password";pin.pattern="[0-9]{6,8}";pin.required=!r.id;
  function check(text,on){
   const label=add(form,"label","","room-check"),b=add(label,"input");b.type="checkbox";b.checked=on;label.append(text);return b;
  }
  const active=check("Raum aktiv",r.active!==false),rotate=r.id&&check("BLE-Schlüssel erneuern",false);
  add(form,"p",r.id?"Eine Änderung am Raumcode, am BLE-Schlüssel oder am Aktivstatus trennt alle verbundenen Geräte. Die Archive bleiben erhalten.":"Aktive Räume sind in der Raumauswahl sichtbar. Den separaten BLE-Schlüssel findest du nach dem Speichern beim Raum.","hint");
  const err=add(form,"p"),row=add(form,"div","","room-actions");
  button(row,"Abbrechen",()=>dialog.close());
  const save=add(row,"button","Speichern","primary");save.type="submit";
  form.onsubmit=async e=>{
   e.preventDefault();save.disabled=true;
   try{
    await api({op:r.id?"update":"create",id:r.id,version:r.version,name:name.value,location:place.value,pin:pin.value,active:active.checked,rotate:!!rotate?.checked});
    dialog.close();await refresh();
   }catch(e){err.textContent=e.message;}finally{save.disabled=false;}
  };
  dialog.onclose=()=>dialog.remove();dialog.showModal();
 }
 function bleButton(controls,r){
    button(controls,"BLE-Schlüssel",async()=>{
     const data=await api({op:"ble",id:r.id});
     const dialog=add(document.body,"dialog","","room-form");
     add(dialog,"h2","BLE Connector · "+r.name);
     add(dialog,"p","Im Connector „"+r.name+"“ auswählen. Den Schlüssel nur auf dem vorgesehenen Gerät verwenden.");
     const input=add(dialog,"input");input.readOnly=true;input.value=data.ble;input.onclick=()=>input.select();
     const actions=add(dialog,"div","","room-actions");
     button(actions,"Schließen",()=>dialog.close());
     button(actions,"Kopieren",async()=>{input.select();await navigator.clipboard.writeText(input.value);dialog.close();},"primary");
     dialog.onclose=()=>dialog.remove();dialog.showModal();
    });
 }
 function fixedButtons(){
  for(const row of document.querySelectorAll("#rooms [data-fixed-room]")){
   if(!row.querySelector("button"))bleButton(row,{id:row.dataset.fixedRoom,name:row.querySelector("strong").textContent});
  }
 }
 new MutationObserver(fixedButtons).observe(document.getElementById("rooms"),{childList:true});
 fixedButtons();
 async function refresh(){
  const rows=await api();list.replaceChildren();
  for(const r of rows){
   const row=add(list,"article"),info=add(row,"div"),controls=add(row,"div","","room-actions");
   add(info,"strong",r.name);
   add(info,"small",[r.location,r.active?"Aktiv":"Inaktiv"].filter(Boolean).join(" · "));
   const url=location.origin+"/vitasim/?room="+r.id+"&login=1";
   if(r.active){
    const status=add(info,"small");
    button(controls,"Status",async()=>{
     const res=await fetch("/api/platform/workspace/rooms?id="+r.id,{cache:"no-store"});
     const v=await res.json();if(!res.ok)throw Error(v.error||"Status nicht verfügbar");
     status.textContent=[({idle:"Bereit",running:"Läuft",paused:"Pausiert",stopped:"Beendet"})[v.phase],"Steuerung "+(v.controller?1:0),"Beobachter "+v.observers,"Monitor "+v.monitors,"BLE "+v.ble].join(" · ");
    });
    button(controls,"QR-Code",async()=>{
     const {labelQR}=await import("/wissen/rs-qr.js");
     const a=document.createElement("a");a.href=labelQR(url,r.name);a.download="RS-Raum-"+r.name.replace(/[^a-zA-Z0-9äöüÄÖÜß_-]/g,"-")+".png";a.click();
    });
   }
   bleButton(controls,r);
   button(controls,"Bearbeiten",()=>edit(r));
   button(controls,"Löschen",()=>{
    const dialog=add(document.body,"dialog","","room-form");
    add(dialog,"h2","„"+r.name+"“ löschen?");
    add(dialog,"p",r.name+" wird dauerhaft aus der Raumliste entfernt. Schlüssel und Zugänge verfallen. Die bisherigen Archive bleiben gespeichert, sind aber über diesen Raum nicht mehr abrufbar.");
    const confirm=add(add(dialog,"label","Zur Bestätigung den Raumnamen eingeben"),"input");
    confirm.autocomplete="off";
    const err=add(dialog,"p"),row=add(dialog,"div","","room-actions");
    button(row,"Abbrechen",()=>dialog.close());
    const del=button(row,"Raum löschen",async()=>{
     if(confirm.value!==r.name)return;
     try{await api({op:"delete",id:r.id,version:r.version,confirm:r.id});dialog.close();await refresh();}
     catch(e){err.textContent=e.message;}
    },"primary");
    del.disabled=true;confirm.oninput=()=>del.disabled=confirm.value!==r.name;
    dialog.onclose=()=>dialog.remove();dialog.showModal();
   });

  }
 }
 button(document.getElementById("roomActions"),"+ Neuer Raum",()=>edit(),"primary");
 document.getElementById("refresh").addEventListener("click",()=>refresh().catch(e=>msg.textContent=e.message));
 refresh().catch(e=>msg.textContent=e.message);
})();
