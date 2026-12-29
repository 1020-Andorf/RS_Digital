"use strict";
(()=>{
const $=id=>document.getElementById(id==="status"&&document.getElementById("trainingPanel")?"trainingPanelStatus":id),api=async(path,data)=>{const r=await fetch("/api/platform/workspace/"+path,data===undefined?{}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});const b=await r.json();if(!r.ok)throw Error(b.error||"Anfrage fehlgeschlagen");return b;},run=async f=>{try{$("status").textContent="";await f();}catch(e){$("status").textContent=e.message;}},el=(tag,text)=>{const x=document.createElement(tag);x.textContent=text;return x;};
let selected;
function opt(select,value,label){const o=el("option",label);o.value=value;select.append(o);}
async function rooms(){const rows=await api("rooms");$("rooms").replaceChildren();for(const r of rows){const row=el("div","");row.className="user-card";row.append(el("strong",["","RS Prüfung – Intern","RS Prüfung – Trauma","OST Übungsraum"][Number(r.room)]),el("p",(r.reserved?"Prüfung reserviert":({idle:"Bereit",running:"Läuft",paused:"Pausiert",stopped:"Beendet"})[r.phase]||"Nicht verfügbar")+" · Steuerung: "+(r.controller?"aktiv":"keine Geräte-Lease")+" · Beobachter: "+(r.observers??"–")+" · Monitor: "+(r.monitors??"–")+" · BLE: "+(r.ble??"–")));$("rooms").append(row);}}
let caseMeasureCatalog={measures:[],groups:[]};
const esc=value=>String(value??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
function useMeasureCatalog(c){
 caseMeasureCatalog=c;
 $("cloudMeasureGroup").replaceChildren(...c.groups.map(g=>new Option(g.title,g.key)));
 const list=$("caseMeasureVisibility");list.replaceChildren();
 for(const m of c.measures.filter(window.rsIsAction)){
  const b=el("button",m.label);b.type="button";b.dataset.measureId=m.id;
  b.append(el("small",m.displayName||"Bearbeiten"));list.append(b);
 }
}
async function measures(){
 useMeasureCatalog((await api("training-catalog")).measures);
 $("newMeasure").disabled=false;
 $("newMeasure").onclick=()=>{startMeasureEdit();$("cloudMeasureCreate").open=true;$("cloudMeasureName").focus()};
}
/*measure-controls*/
async function cases(){const [a,b]=await Promise.all([api("cases"),api("trash")]);$("case").replaceChildren();opt($("case"),"","Fall auswählen");for(const r of a)opt($("case"),r.id,r.name);for(const r of b)opt($("case"),r.id,"Papierkorb · "+r.name);if(selected)$("case").value=selected;await history();}
async function history(){selected=$("case").value;$("history").replaceChildren();if(!selected)return;const h=await api("history?id="+encodeURIComponent(selected));$("history").append(el("p",h.deleted?"Gelöscht":("Aktuelle Version: "+h.revision)));for(const v of h.versions){const row=el("div","");row.className="user-card";row.append(el("strong","Version "+v.revision+" · "+v.name),el("p",v.updatedAt?new Date(v.updatedAt).toLocaleString("de-AT"):"Ausgangsversion"));const b=el("button","Wiederherstellen");b.onclick=()=>run(async()=>{if(!await window.RSDialog.choice("Version "+v.revision+" als aktuellen Fall wiederherstellen?"))return;await api("restore",{id:selected,revision:v.revision,expectedRevision:h.revision});await cases();$("status").textContent="Version wiederhergestellt.";});row.append(b);$("history").append(row);}if(!h.versions.length)$("history").append(el("p","Keine gespeicherten früheren Versionen."));}
$("case").onchange=()=>run(history);$("refresh").onclick=()=>run(rooms);run(async()=>{await Promise.all([rooms(),measures(),cases()]);});setInterval(()=>{if(!$("rooms").closest("[hidden]"))run(rooms)},15000);
})();
