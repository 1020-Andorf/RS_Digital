"use strict";
const cloud=window.VitaCloud, statusEl=document.getElementById("cloudLibraryStatus");
const q=document.getElementById("q"),cat=document.getElementById("cat"),diff=document.getElementById("diff"),difficultyFilter=document.getElementById("difficultyFilter"),count=document.getElementById("count"),grid=document.getElementById("grid");

const el=id=>document.getElementById(id);
let libraryMode=["exam","free","evening"].includes(new URLSearchParams(location.search).get("view"))?new URLSearchParams(location.search).get("view"):"scenario";
let canPrintCases=false,canEditCases=false,deleting=false;
let roomState,lastRoomUpdate=0,roomCheck=false,startPending=false,librarySocket,reconnectTimer,libraryClosed=false,libraryRetry=0;
// Preferences stay in this browser, never in the shared case catalogue.
const ux=window.VitaUX, pref=ux.read("library-"+cloud.room,{});
let favoriteIds=new Set(Array.isArray(pref.favorites)?pref.favorites:[]),recentIds=Array.isArray(pref.recent)?pref.recent:[],libraryScope="all";
const tools=document.querySelector(".case-library-tools"),filterDialog=document.createElement("dialog");filterDialog.className="ux-dialog ux-filter-dialog";filterDialog.setAttribute("aria-label","Fallfilter");
const filterTitle=document.createElement("h2");filterTitle.textContent="Fallfilter";filterDialog.append(filterTitle);
const filterButton=document.createElement("button");filterButton.type="button";filterButton.className="ux-filter-button";filterButton.innerHTML=ux.icon("filter")+'<span>Filter</span>';filterButton.onclick=()=>filterDialog.showModal();tools.append(filterButton);
for(const [field,title] of [[cat,"Kategorie"],[difficultyFilter,"Schwierigkeit"],[diff,"Fallmerkmale"]]){const l=document.createElement("label");l.textContent=title;l.append(field);filterDialog.append(l);if([...field.options].some(o=>o.value===pref.filters?.[field.id]))field.value=pref.filters[field.id];}
const filterActions=document.createElement("div");filterActions.className="ux-filter-actions";const reset=document.createElement("button"),apply=document.createElement("button");reset.textContent="Zurücksetzen";apply.textContent="Anwenden";reset.onclick=()=>{for(const f of [cat,difficultyFilter,diff])f.value="";render();};apply.onclick=()=>filterDialog.close();filterActions.append(reset,apply);filterDialog.append(filterActions);document.body.append(filterDialog);
const scopes=document.createElement("div");scopes.className="ux-library-scopes";
for(const [key,title] of [["all","Alle Fälle"],["favorites","Favoriten"],["recent","Zuletzt verwendet"]]){const b=document.createElement("button");b.type="button";b.dataset.scope=key;b.textContent=title;b.setAttribute("aria-pressed",String(key===libraryScope));b.onclick=()=>{libraryScope=key;for(const x of scopes.children)x.setAttribute("aria-pressed",String(x===b));render();};scopes.append(b);}
tools.after(scopes);
function saveLibraryPreferences(){ux.write("library-"+cloud.room,{favorites:[...favoriteIds],recent:recentIds,filters:Object.fromEntries([cat,difficultyFilter,diff].map(f=>[f.id,f.value]))});}
function libraryVisibleCases(rows){saveLibraryPreferences();filterButton.querySelector("span").textContent="Filter"+([cat,difficultyFilter,diff].some(f=>f.value)?" · aktiv":"");return libraryScope==="favorites"?rows.filter(p=>favoriteIds.has(p.id)):libraryScope==="recent"?rows.filter(p=>recentIds.includes(p.id)).sort((a,b)=>recentIds.indexOf(a.id)-recentIds.indexOf(b.id)):rows;}
function rememberCaseStart(id){recentIds=[id,...recentIds.filter(x=>x!==id)].slice(0,20);saveLibraryPreferences();}
function enhanceLibraryCards(){
 for(const card of grid.querySelectorAll("[data-case-id]")){
  const id=card.dataset.caseId,head=card.querySelector(".case-tile-head"),fav=document.createElement("button");fav.type="button";fav.className="ux-favorite";fav.innerHTML=ux.icon("star");fav.setAttribute("aria-pressed",String(favoriteIds.has(id)));fav.setAttribute("aria-label",favoriteIds.has(id)?"Favorit entfernen":"Zu Favoriten hinzufügen");fav.onclick=()=>{if(favoriteIds.has(id))favoriteIds.delete(id);else favoriteIds.add(id);render();};head.append(fav);
  if(canPrintCases){
  const pdf=document.createElement("button");pdf.type="button";pdf.className="case-print";pdf.textContent="PDF";
  pdf.title="Fall drucken oder als PDF speichern";
  pdf.onclick=e=>{e.stopPropagation();printExample(id).catch(e=>status(e.message));};head.append(pdf);
  }
  const actions=card.querySelector(".case-tile-actions"),utilities=card.querySelector(".case-tile-utilities"),edit=actions.querySelector("[data-edit]");
  if(utilities&&edit){const menu=document.createElement("details");menu.className="ux-case-menu";const summary=document.createElement("summary");summary.setAttribute("aria-label","Weitere Fallaktionen");summary.title="Weitere Fallaktionen";summary.innerHTML=ux.icon("more");const content=document.createElement("div");content.className="ux-case-menu-content";content.append(edit,...utilities.children);menu.append(summary,content);head.append(menu);utilities.remove();}
 }
}
window.addEventListener("click",e=>{for(const menu of grid.querySelectorAll(".ux-case-menu[open]"))if(!menu.contains(e.target))menu.open=false;});
window.addEventListener("keydown",e=>{if(e.key==="Escape")for(const menu of grid.querySelectorAll(".ux-case-menu[open]")){menu.open=false;menu.querySelector("summary")?.focus();}});
function status(t){statusEl.textContent=t;}
const planningSession=signedInForPrint();
function setLibraryMode(mode){
 if(mode==="evening"&&!canPrintCases)mode="scenario";
 libraryMode=mode;el("scenarioTab").setAttribute("aria-pressed",String(mode==="scenario"));el("examTab").setAttribute("aria-pressed",String(mode==="exam"));
 el("freeSimulation").setAttribute("aria-pressed",String(mode==="free"));el("eveningTab").setAttribute("aria-pressed",String(mode==="evening"));
 const free=mode==="free",evening=mode==="evening";el("freeSetup").hidden=!free;el("eveningPanel").hidden=!evening;el("libraryHeading").hidden=evening;for(const node of [document.querySelector(".case-library-tools"),scopes,count,grid])node.hidden=free||evening;
 el("libraryHeading").classList.toggle("free-setup-heading",free);
 el("libraryHeading").textContent=free?"Startparameter · Freies Training":mode==="exam"?"RS-Prüfungsbeispiele":"Fallbibliothek";
 const url=new URL(location.href);if(mode!=="scenario")url.searchParams.set("view",mode);else url.searchParams.delete("view");history.replaceState(null,"",url);
 render();
}
function updateRoom(s){
 if(roomState&&(s.version<roomState.version||s.version===roomState.version&&s.at<roomState.at))return;
 roomState=s;lastRoomUpdate=Date.now();try{sessionStorage.setItem("rs-vitasim-room",cloud.room);}catch{}el("cloudRoom").textContent=cloud.roomName;const active=["running","paused"].includes(s.phase);
 el("activeTraining").hidden=!active;
 el("freeSetupStart").disabled=active||startPending;
 if(active)el("activeTrainingLabel").textContent=(s.phase==="paused"?"Pausiert: ":"Laufendes Training: ")+s.caseName;
}
async function reload(){try{if(!(await cloud.presence()).controller){cloud.go("notes.html");return;}const [rows,s,allowed,loggedIn]=await Promise.all([cloud.api("cases"),cloud.api("state"),cloud.editorAllowed(),planningSession]);canPrintCases=loggedIn;el("eveningTab").hidden=!loggedIn;canEditCases=allowed;el("newCase").hidden=!allowed;el("archiveClear").hidden=!allowed;grid.classList.toggle("can-edit-cases",allowed);document.querySelector(".workspace-tiles").classList.toggle("can-edit-cases",allowed);cases=rows;updateRoom(s);status("");render();}catch(e){if(e.status===401||e.status===403){location.replace("/vitasim/?room="+cloud.room+"&login=1");return;}status(e.message);grid.replaceChildren();}}
for(const el of [q,cat,diff,difficultyFilter])el.addEventListener("input",render);
el("eveningTab").onclick=()=>setLibraryMode("evening");el("scenarioTab").onclick=()=>setLibraryMode("scenario");el("examTab").onclick=()=>setLibraryMode("exam");
el("freeSimulation").onclick=async()=>{setLibraryMode("free");try{updateRoom(await cloud.api("state"));}catch(e){status(e.message);}};
el("freeSetupForm").onsubmit=async e=>{
 e.preventDefault();if(startPending)return;startPending=true;const button=el("freeSetupStart"),error=el("freeSetupError");button.disabled=true;error.textContent="";
 try{
  const s=await cloud.api("state");updateRoom(s);if(["running","paused"].includes(s.phase))throw Error("Ein Training läuft bereits. Bitte zuerst beenden.");
  button.disabled=true;const {rhythm,...raw}=Object.fromEntries(new FormData(e.target));const values=Object.fromEntries(Object.entries(raw).map(([k,v])=>[k,Number(v)]));
  if(values.diastolic>=values.systolic)throw Error("Der diastolische Druck muss unter dem systolischen liegen.");
  values.etco2/=7.50062;
  await cloud.api("action",{type:"freeStart",version:s.version,rhythm,values});cloud.go("free-simulation.html");
 }catch(e){startPending=false;error.textContent=e.message;button.disabled=["running","paused"].includes(roomState?.phase);}
};
el("newCase").onclick=()=>{if(canEditCases)cloud.go("editor.html",{view:libraryMode});};
el("openNotes").onclick=async()=>{if((await cloud.presence()).count===1)cloud.go("notes.html");};
window.addEventListener("vitasim-presence",e=>{const a=e.detail;if(!a.controller){cloud.go("notes.html");return;}el("openNotes").hidden=a.count!==1;});
el("resumeTraining").onclick=()=>cloud.go(roomState?.freeMode?"free-simulation.html":"remote.html");
el("cloudLogout").onclick=async()=>{try{await cloud.api("presence",{leave:true});await cloud.api("logout",{});try{sessionStorage.removeItem("rs-vitasim-room");}catch{}location.replace("/vitasim/?login=1");}catch(e){status(e.message);}};
const archivePanel=el("archivePanel");
let archiveRows=[],archiveRoomState=null,archiveRequest=0;
function closeArchive(){if(archivePanel.open)archivePanel.close();}
archivePanel.addEventListener("close",()=>{el("archiveToggle").setAttribute("aria-expanded","false");el("archiveToggle").focus?.();});
archivePanel.addEventListener("click",e=>{if(e.target===archivePanel)closeArchive();});
el("archiveClose").onclick=closeArchive;
el("archiveToggle").onclick=async()=>{if(archivePanel.open){closeArchive();return;}el("archiveSearch").value="";el("archiveClearStatus").textContent="";archivePanel.showModal();el("archiveToggle").setAttribute("aria-expanded","true");await refreshArchive();};
el("archiveSearch").oninput=()=>renderArchive();
function renderArchive(){
 const list=el("archiveList"),s=archiveRoomState;if(!s)return;
 const needle=el("archiveSearch").value.trim().toLocaleLowerCase("de");
 list.replaceChildren();if(!archiveRows.length){list.textContent="Keine abgeschlossenen Trainings.";return;}
 const rows=archiveRows.filter(a=>[a.caseName,a.purpose,new Date(a.archivedAt).toLocaleString("de-AT")].join(" ").toLocaleLowerCase("de").includes(needle));
 if(!rows.length){list.textContent="Keine passenden Trainings.";return;}
 for(const a of rows){const row=document.createElement("li"),label=document.createElement("div"),name=document.createElement("strong"),detail=document.createElement("small"),report=document.createElement("a");
  name.textContent=a.caseName;detail.textContent=[new Date(a.archivedAt).toLocaleString("de-AT"),a.purpose?.includes("Prüfung")?"Prüfung":a.purpose?"Üben":"",Number.isFinite(a.elapsedMs)?Math.floor(a.elapsedMs/60000)+":"+String(Math.floor(a.elapsedMs/1000)%60).padStart(2,"0")+" Min.":""].filter(Boolean).join(" · ");label.className="archive-entry-label";label.append(name,detail);
  report.textContent="Dokumentation";report.href="/training/debriefing.html?"+new URLSearchParams({room:cloud.room,id:a.id});const actions=document.createElement("div");actions.className="archive-actions";actions.append(report);
  if(s.phase==="stopped"&&!s.freeMode&&a.id===s.runId){const guide=document.createElement("a");guide.textContent="Debriefing";guide.href="/training/remote.html?"+new URLSearchParams({room:cloud.room,review:a.id});actions.append(guide);}
  const download=document.createElement("a");download.textContent="JSON";download.href="/api/room/"+cloud.room+"/archive?id="+encodeURIComponent(a.id);download.download="vitasim-"+a.id+".json";actions.append(download);row.append(label,actions);list.append(row);
 }
}
async function refreshArchive(){
 const request=++archiveRequest,list=el("archiveList");archiveRoomState=null;el("archiveClear").disabled=true;list.textContent="Lade Trainings …";
 try{const [rows,s]=await Promise.all([cloud.api("archives"),cloud.api("state")]);if(request!==archiveRequest)return;updateRoom(s);archiveRows=rows;archiveRoomState=s;el("archiveClear").disabled=!rows.length||["running","paused"].includes(s.phase);renderArchive();}
 catch(e){if(request===archiveRequest)list.textContent=e.message;}
}

el("archiveClear").onclick=async()=>{if(!canEditCases)return;const b=el("archiveClear"),line=el("archiveClearStatus");b.disabled=true;try{const typed=await window.RSDialog.ask("Alle abgeschlossenen Trainings in Raum "+cloud.room+" endgültig löschen? Die Dokumentationen und Bewertungen dieses Raums werden entfernt. Fallvorlagen und andere Räume bleiben erhalten. Bitte LEEREN eingeben.");if(typed===null)return;if(typed.trim()!=="LEEREN"){line.textContent="Nicht gelöscht: Löschbestätigung stimmt nicht.";return;}const r=await cloud.api("archive-clear",{confirm:"LEEREN"});line.textContent=r.deleted+" abgeschlossene Trainings gelöscht.";}catch(e){line.textContent=e.message;}finally{await refreshArchive();}};
planningSession.then(ok=>{
 canPrintCases=ok;
 el("eveningTab").hidden=!ok;
 setLibraryMode(libraryMode);
});
async function openDuplicate(id){
 if(!canEditCases)return;
 const newId=await window.RSDialog.ask("Neue eindeutige Fall-ID (Kleinbuchstaben, Zahlen, Bindestrich):",id+"-kopie");if(!newId)return;
 const name=await window.RSDialog.ask("Titel der Fallkopie:",(cases.find(c=>c.id===id)?.name||id)+" – Kopie");if(!name)return;
 try{const item=await cloud.api("case?id="+encodeURIComponent(id));item.preset.id=newId;item.preset.name=name;item.preset.rsExamExample=false;await cloud.api("case-save",{preset:item.preset,images:item.images,sounds:item.sounds,expectedRevision:null});await reload();}catch(e){status(e.message);}
}
function openVariant(id){if(!canEditCases)return;cloud.go("editor.html",{id,variant:"1",view:libraryMode});}
async function openDelete(id){
 if(!canEditCases||deleting)return;
 const p=cases.find(x=>x.id===id);if(!p)return;
 deleting=true;
 try{
  if(!await window.RSDialog.choice("Fall „"+p.name+"“ aus der gemeinsamen Cloud-Bibliothek löschen?"))return;
  await cloud.api("case-delete",{id,expectedRevision:p.revision});
  await reload();
  window.RSDialog.notice("Fall gelöscht: "+p.name);
 }catch(e){status(e.message);window.RSDialog.notice("Fall konnte nicht gelöscht werden: "+e.message);}
 finally{deleting=false;}
}
function watchRoom(){
 if(libraryClosed||!/^(?:[3-9]|[1-9]\d{1,3})(?:\/b)?$/.test(cloud.room))return;
 const url=new URL("/api/room/"+cloud.room+"/socket",location.href);url.protocol=url.protocol==="https:"?"wss:":"ws:";
 librarySocket=new WebSocket(url);librarySocket.onmessage=e=>{try{const m=JSON.parse(e.data);if(m.type==="state"&&m.data.audience==="control"){libraryRetry=0;updateRoom(m.data);}}catch{}};
 librarySocket.onclose=()=>{if(!libraryClosed)reconnectTimer=setTimeout(watchRoom,Math.min(15000,1000*2**libraryRetry++));};
}
addEventListener("pagehide",()=>{libraryClosed=true;clearTimeout(reconnectTimer);librarySocket?.close();});
addEventListener("pageshow",e=>{if(e.persisted){location.reload();}});
reload().then(()=>{if(roomState)watchRoom();});

// The library stays usable when a WebSocket stalls; actions still fetch an
// authoritative version and never start a second run from a stale screen.
setInterval(async()=>{if(libraryClosed||!/^(?:[3-9]|[1-9]\d{1,3})(?:\/b)?$/.test(cloud.room)||roomCheck||Date.now()-lastRoomUpdate<10000)return;roomCheck=true;
 try{updateRoom(await cloud.api("state"));if(statusEl.textContent==="Raumverbindung unterbrochen")status("");}
 catch{status("Raumverbindung unterbrochen");el("freeSetupStart").disabled=true;}
 finally{roomCheck=false;}
},5000);

// A training-room PIN alone is not a personal platform session.
async function signedInForPrint(){
 try{
  const response=await fetch("/api/platform/me",{cache:"no-store"});
  return response.ok&&(await response.json()).loggedIn===true;
 }catch{return false;}
}
window.addEventListener("focus",async()=>{
 const allowed=await signedInForPrint();
 if(!libraryClosed&&allowed!==canPrintCases){location.reload();}
});

async function printExample(id){
 if(!canPrintCases)return;
 const w=window.open("","_blank");
 if(!w)throw Error("Bitte Pop-ups für die Druckansicht erlauben.");
 w.opener=null;
 const doc=w.document;
 doc.title="RS Digital · Übungsbeispiel";
 doc.documentElement.lang="de";
 function add(tag,text,parent=doc.body,cls=""){
  const n=doc.createElement(tag);n.className=cls;n.textContent=text;parent.append(n);return n;
 }
 const loading=add("p","Druckansicht wird vorbereitet …");
 try{
  if(!await signedInForPrint()){
   canPrintCases=false;location.reload();throw Error("Bitte für den PDF-Export persönlich anmelden.");
  }
  const {preset:p,images=[]}=await cloud.api("case?id="+encodeURIComponent(id));
  if(w.closed)return;
  loading.remove();
  add("style",`
   @page{size:A4;margin:15mm 15mm 17mm}
   *{box-sizing:border-box;print-color-adjust:exact;-webkit-print-color-adjust:exact}
   :root{--ink:#1d3046;--red:#af1031;--line:#d7dfe5;--quiet:#506277}
   body{margin:0;background:#edf0f3;color:var(--ink);font:10pt/1.35 Arial,sans-serif;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
   article{background:white;max-width:210mm;margin:6mm auto;padding:15mm;break-before:page}
   article:first-of-type{break-before:auto}
   button{display:block;margin:18px auto;background:var(--red);color:white;border:0;border-radius:10px;padding:14px 20px;cursor:pointer}
   header{display:flex;align-items:center;gap:3mm;border-bottom:1pt solid var(--ink);padding-bottom:3mm;margin-bottom:6mm;break-after:avoid}
   header b{font-size:13pt;letter-spacing:-.4pt;border-left:3pt solid var(--red);padding-left:2.5mm}
   header span,small,th{font-size:8pt;letter-spacing:.6pt;font-weight:bold;text-transform:uppercase}
   header span{margin-left:auto;color:var(--red)}
   header em{border-left:1px solid var(--line);padding-left:3mm;font:700 10pt Arial}
   h1,h2,h3{break-after:avoid;margin:0}
   h1{font-size:21pt;line-height:1.13;letter-spacing:-.6pt;margin-bottom:5mm}
   h2{color:var(--red);font-size:12pt;display:flex;align-items:center;gap:3mm;margin:5mm 0 2mm}
   h2:after{content:"";flex:1;height:1px;background:var(--line)}
   h3{font-size:11pt}
   p{margin:1mm 0;white-space:pre-wrap;orphans:3;widows:3}
   .field{display:grid;grid-template-columns:52mm minmax(0,1fr);gap:3mm;border-bottom:.5pt solid var(--line);padding:1.55mm 0;break-inside:avoid}
   .field b{font-size:9pt;color:var(--quiet);align-self:baseline}
   .field p{margin:0}
   .field i{font:700 9pt Arial;color:var(--red);display:inline-block;width:6mm}
   .stats{display:grid;grid-template-columns:repeat(4,1fr);gap:2mm;break-inside:avoid}
   .stat{padding:2mm 3mm;border: .6pt solid var(--line);border-radius:2mm;background:#f6f8fa}
   .stat small, .unit{color:var(--quiet);display:block;text-transform:none;letter-spacing:.1pt}
   .stat strong{font-size:15pt;margin-right:1.5mm}
   .unit{display:inline;font-size:8.5pt}
   table{border-collapse:collapse;width:100%;table-layout:fixed;margin:2mm 0}
   tr,.event,figure{break-inside:avoid}
   th,td{padding:1.8mm 1mm;text-align:center;border-bottom:.6pt solid var(--line)}
   th{background:#edf1f5;letter-spacing:0;text-transform:none;color:var(--ink);font-size:9pt}
   th small{display:block;margin-top:1mm;font-size:7.5pt;letter-spacing:0;text-transform:none;font-weight:400}
   th:first-child,td:first-child{width:44mm;text-align:left;padding-left:2mm;font-weight:bold}
   tbody tr:first-child{color:var(--red);background:#fff5f6}
   .brief{margin:1.5mm 0;padding:1.5mm 3mm;border:0.6pt solid var(--line);border-radius:2mm}
   .brief h3{font-size:9pt;color:var(--quiet)}
   .brief p{margin-bottom:0}
   .event{padding:1.6mm 0;border-bottom:.5pt solid var(--line)}
   .event span{float:right;color:var(--red);font-weight:bold;margin-left:3mm}
   .event p{margin:0;color:#354b62}
   figure{margin:5mm 0}
   img{max-width:100%;max-height:185mm;display:block;margin:3mm auto}
   figcaption{font-weight:bold}
   @media print{body{background:white}article{padding:0;margin:0;max-width:none}button{display:none}}
  `,doc.head);
  const control=add("button","Drucken / Als PDF speichern");
  control.onclick=()=>w.print();
  let page;
  function sheet(role,title,number){
   page=add("article","");
   const head=add("header","",page);
   add("b","RS Digital",head);add("span",role,head);add("em",number,head);
   add("h1",title,page);
  }
  function field(label,value,letter){
   if(!["string","number"].includes(typeof value)||!String(value).trim())return;
   const box=add("div","",page,"field"),key=add("b","",box);
   if(letter)add("i",letter,key);
   key.append(label);add("p",value,box);
  }
  const trainer="Nur für Ausbilder";
  sheet("Mannschaft  /  Simulation","Einsatzmeldung","01");
  for(const [key,name] of dispatchKeys)field(name,p.dispatch?.[key]);
  if(!dispatchKeys.some(([key])=>p.dispatch?.[key]))add("p","Die Übungsleitung gibt die Einsatzmeldung mündlich bekannt.",page);
  sheet(trainer,p.name||"Fallbeispiel","02");
  add("h2","3S · Ersteinschätzung",page);
  field("Szene",p.scene);field("Sicherheit",p.safety);field("Situation",p.situation||p.caseText||p.description);
  const metrics=[["hr","HF","/min"],["spo2","SpO₂","%"],["rr","AF","/min"],["bp","RR","mmHg"],["temp","Temp.","°C"],["glucose","BZ","mg/dl"],["etco2","etCO₂","kPa"]];
  const num=v=>v==null||v===""?"–":String(v).replace(/(\d)\.(\d)/,"$1,$2");
  const value=(v,k)=>k!=="bp"?num(v?.[k]):v?.systolic==null&&v?.diastolic==null?"–":num(v.systolic)+"/"+num(v.diastolic);
  add("h2","Ausgangswerte",page);
  const stats=add("div","",page,"stats");
  for(const [key,label,unit] of [...metrics,["rhythm","Rhythmus",""]]){
   const card=add("div","",stats,"stat");
   add("small",label,card);
   const result=key==="rhythm"?String(p.rhythm||"–").toUpperCase():value(p.values,key);
   const number=add("strong",result,card);if(result.length>7)number.style.fontSize="11pt";
   if(result!=="–")add("span",unit,card,"unit");
  }
  for(const key of ["sample","opqrst"]){
   const entries=Object.entries(CASE_ANAM_LABELS[key]).filter(([letter])=>String(p[key]?.[letter]??"").trim());
   if(!entries.length)continue;
   add("h2",key==="sample"?"SAMPLE(R)":"OPQRST",page);
   for(const [letter,label] of entries)field(label,p[key][letter],letter);
  }
  const names={better:"Besserung",worse:"Verschlechterung",critical:"Kritischer Zustand",stabilize:"Stabilisierung"};
  const events=[...Object.entries(p.developments||{}),...(p.customDevelopments||[]).map((v,i)=>["custom:"+i,v])].filter(([,v])=>v&&typeof v==="object");
  const eventName=(k,v)=>v.name||v.title||names[k]||(k.startsWith("custom:")?"Verlauf "+(Number(k.slice(7))+1):k);
  const sets=[["Ereignisse",p.eventCards],["Automatische Trigger",p.autoTriggers],["Varianten",p.variants]];
  const clean=v=>typeof v==="string"?v.trim():"";
  const used=new Set([p.scene,p.safety,p.situation||p.caseText||p.description].map(clean));
  function unique(rows){
   return rows.filter(([,text])=>{
    const v=clean(text);
    if(!v||used.has(v))return false;
    used.add(v);return true;
   });
  }
  const guidance=unique([["Ausbildungsziel",p.trainingGoal],["Ausbilderhinweis",p.instructorText]]);
  const context=unique([["Fallbeschreibung",p.caseText],["Hintergrund",p.backgroundInfo],["Hintergrund",p.backgroundText],["Beschreibung",p.description],["Kurzbeschreibung",p.libraryText]]);
  const hasEvents=events.length||sets.some(([,a])=>a?.length);
  if(guidance.length||context.length||hasEvents){
   sheet(trainer,guidance.length||context.length?"Ausbilderinfos":"Fallverlauf","03");
   add("p",p.name||"",page);
   function briefing(label,text){
    const block=add("div","",page,"brief");
    add("h3",label,block);add("p",text,block);
   }
   for(const row of guidance)briefing(...row);
   if(context.length){
    add("h2","Hintergrundinfos",page);
    for(const row of context)briefing(...row);
   }
   if(events.some(([,v])=>v.values||v.targets)){
    add("h2","Vitalwerte im Vergleich",page);
    const table=add("table","",page),tr=table.createTHead().insertRow();
    add("th","Phase",tr);
    for(const [,label,unit] of metrics)add("small",unit,add("th",label,tr));
    const body=table.createTBody();
    for(const [key,item] of [["initial",p],...events]){
     const values=item.values||item.targets;if(!values)continue;
     const row=body.insertRow();add("td",key==="initial"?"Ausgangslage":eventName(key,item),row);
     for(const [k] of metrics)add("td",value(values,k),row);
    }
    add("p","–  Kein Wert hinterlegt",page);
   }
   for(const [title,items] of [["Verlaufsoptionen",events],...sets.map(([t,a])=>[t,(a||[]).map((v,i)=>[String(i+1),v])])]){
    if(!items.length)continue;
    add("h2",title,page);
    for(const [key,item] of items)if(item){
     const block=add("div","",page,"event");
     if(item.duration!=null)add("span",item.duration+" s",block);
     add("h3",eventName(key,item),block);
     const target=item.action?.event||item.action;
     const linked=events.find(([k])=>k===target);
     const info=[item.description,item.actorHint&&"Hinweis für die Patientendarstellung · "+item.actorHint,item.rhythm&&"Rhythmus "+String(item.rhythm).toUpperCase(),typeof target==="string"&&"Ereignis "+(linked?eventName(...linked):names[target]||target)];
     if(title!=="Verlaufsoptionen")for(const [k,l,u] of metrics){
      const v=value(item.values||item.targets,k);if(v!=="–")info.push(l+" "+v+" "+u);
     }
     if(info.some(Boolean))add("p",info.filter(Boolean).join(" · "),block);
    }
   }
  }
  const waits=[];
  for(const image of images)if(/^data:image\//i.test(image.data)){
   if(!waits.length)sheet(trainer,"Bildmaterial",page===doc.querySelectorAll("article")[1]?"03":"04");
   const figure=add("figure","",page);add("figcaption",p.imageTitles?.[image.name]||image.name,figure);
   const img=add("img","",figure);img.src=image.data;waits.push(img.decode().catch(()=>{img.alt="Bild nicht verfügbar";}));
  }
  await Promise.all(waits);
  if(!w.closed)w.print();
 }catch(e){if(!w.closed)w.close();throw e;}
}
