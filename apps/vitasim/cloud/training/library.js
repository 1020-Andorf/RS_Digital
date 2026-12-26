"use strict";
const cloud=window.VitaCloud, statusEl=document.getElementById("cloudLibraryStatus");
const q=document.getElementById("q"),cat=document.getElementById("cat"),diff=document.getElementById("diff"),difficultyFilter=document.getElementById("difficultyFilter"),count=document.getElementById("count"),grid=document.getElementById("grid");

const el=id=>document.getElementById(id);
let libraryMode=["exam","free","evening"].includes(new URLSearchParams(location.search).get("view"))?new URLSearchParams(location.search).get("view"):"scenario";
let canEditCases=false,deleting=false;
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
  const actions=card.querySelector(".case-tile-actions"),utilities=card.querySelector(".case-tile-utilities"),edit=actions.querySelector("[data-edit]");
  if(utilities&&edit){const menu=document.createElement("details");menu.className="ux-case-menu";const summary=document.createElement("summary");summary.setAttribute("aria-label","Weitere Fallaktionen");summary.title="Weitere Fallaktionen";summary.innerHTML=ux.icon("more");const content=document.createElement("div");content.className="ux-case-menu-content";content.append(edit,...utilities.children);menu.append(summary,content);head.append(menu);utilities.remove();}
 }
}
window.addEventListener("click",e=>{for(const menu of grid.querySelectorAll(".ux-case-menu[open]"))if(!menu.contains(e.target))menu.open=false;});
window.addEventListener("keydown",e=>{if(e.key==="Escape")for(const menu of grid.querySelectorAll(".ux-case-menu[open]")){menu.open=false;menu.querySelector("summary")?.focus();}});
function status(t){statusEl.textContent=t;}
function setLibraryMode(mode){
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
async function reload(){try{if(!(await cloud.presence()).controller){cloud.go("notes.html");return;}const [rows,s,allowed]=await Promise.all([cloud.api("cases"),cloud.api("state"),cloud.editorAllowed()]);canEditCases=allowed;el("newCase").hidden=!allowed;el("archiveClear").hidden=!allowed;grid.classList.toggle("can-edit-cases",allowed);document.querySelector(".workspace-tiles").classList.toggle("can-edit-cases",allowed);cases=rows;updateRoom(s);status("");render();}catch(e){if(e.status===401||e.status===403){location.replace("/vitasim/?room="+cloud.room+"&login=1");return;}status(e.message);grid.replaceChildren();}}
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
setLibraryMode(libraryMode);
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
 if(libraryClosed||cloud.room!=="3")return;
 const url=new URL("/api/room/"+cloud.room+"/socket",location.href);url.protocol=url.protocol==="https:"?"wss:":"ws:";
 librarySocket=new WebSocket(url);librarySocket.onmessage=e=>{try{const m=JSON.parse(e.data);if(m.type==="state"&&m.data.audience==="control"){libraryRetry=0;updateRoom(m.data);}}catch{}};
 librarySocket.onclose=()=>{if(!libraryClosed)reconnectTimer=setTimeout(watchRoom,Math.min(15000,1000*2**libraryRetry++));};
}
addEventListener("pagehide",()=>{libraryClosed=true;clearTimeout(reconnectTimer);librarySocket?.close();});
addEventListener("pageshow",e=>{if(e.persisted){libraryClosed=false;reload();watchRoom();}});
reload().then(()=>{if(roomState)watchRoom();});

// The library stays usable when a WebSocket stalls; actions still fetch an
// authoritative version and never start a second run from a stale screen.
setInterval(async()=>{if(libraryClosed||cloud.room!=="3"||roomCheck||Date.now()-lastRoomUpdate<10000)return;roomCheck=true;
 try{updateRoom(await cloud.api("state"));if(statusEl.textContent==="Raumverbindung unterbrochen")status("");}
 catch{status("Raumverbindung unterbrochen");el("freeSetupStart").disabled=true;}
 finally{roomCheck=false;}
},5000);
