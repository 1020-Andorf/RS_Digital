/* Quick controls for regular training. The official exam interface is unchanged. */
(()=>{
"use strict";
const remote=window.VitaRemoteCloud;if(!remote||remote.examLinked||remote.room!=="3")return;
const strip=document.getElementById("remoteSoundStrip");if(!strip)return;
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const panel=node("section",undefined,"simulation-extras");panel.hidden=true;panel.id="simulationExtrasPanel";panel.setAttribute("aria-label","Trainingsfunktionen");
const tabs=node("div",undefined,"extras-tabs"),body=node("div",undefined,"extras-body"),message=node("p","","extras-status");message.setAttribute("role","status");body.hidden=true;document.body.append(panel);
let mode="",commMode="dispatch",live=false,runId=null,seen=0,caseMedia=null,mediaError="",lastSignature="",lastConnected=false,armed=false,revealed=null,shownImage=null,playing="",s=null,busy=false,playEpoch=0;
const player=node("audio");player.preload="none";panel.append(player);
const volume=node("input");volume.type="range";volume.min=0;volume.max=100;volume.value=70;volume.setAttribute("aria-label","Lautstärke");player.volume=.7;volume.oninput=()=>{player.volume=Number(volume.value)/100;if(volumeValue)volumeValue.textContent=volume.value+" %";};
const loop=node("input");loop.type="checkbox";loop.onchange=()=>player.loop=loop.checked;
const status=t=>message.textContent=t;
const button=(text,action,cls)=>{const b=node("button",text,cls);b.type="button";b.onclick=()=>Promise.resolve(action()).catch(e=>status(e.message));return b;};
const label=(t,e)=>{const l=node("label",t);l.append(e);return l;};
const fmt=ms=>{const sec=Math.max(0,Math.ceil(ms/1000));return Math.floor(sec/60)+":"+String(sec%60).padStart(2,"0");};
const names={notarzt:"Notarzt nachfordern",rettungsmittel:"Weiteres Rettungsmittel",polizei:"Polizei",feuerwehr:"Feuerwehr",klinik:"Krankenhaus anmelden",leitstelle:"Rückmeldung Leitstelle",zusatz:"Zusatzinformation"};
const incoming=new Set(["notarzt","rettungsmittel","polizei","feuerwehr"]);
const dock=node("div",undefined,"extras-dock");dock.hidden=true;document.body.append(dock);
const head=node("header",undefined,"extras-sheet-head"),heading=node("h2","Leitstelle & Sounds");
const closePanel=button("×",()=>openMode(""),"extras-close");closePanel.setAttribute("aria-label","Fenster schließen");head.append(heading,closePanel);panel.append(head,tabs,body,message);
function openMode(next){
 mode=next;if(mode==="dispatch"||mode==="sound")commMode=mode;
 if(mode&&typeof toggleRemoteAnamnesis==="function")toggleRemoteAnamnesis(false);
 render();
}
function fab(title,svg,action){
 const b=button("",action,"extras-fab");b.title=title;b.setAttribute("aria-label",title);b.setAttribute("aria-controls",panel.id);
 const glyph=node("span",undefined,"extras-fab-icon");glyph.setAttribute("aria-hidden","true");glyph.innerHTML=svg;
 const badge=node("span","","extras-fab-badge");badge.hidden=true;b.append(glyph,badge);dock.append(b);return b;
}
const mic=fab("Leitstelle und Sounds",'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 9v3m-4 0h8"/></svg>',()=>openMode(mode==="dispatch"||mode==="sound"?"":commMode));
const findingFab=fab("Befunde und Fallbilder",'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="4" width="14" height="18" rx="2"/><path d="M9 4V2h6v2m-6 7h6m-6 4h6m-6 4h3"/></svg>',()=>openMode(mode==="findings"?"":"findings"));
const tabButtons={};for(const [k,t] of [["dispatch","Leitstelle"],["sound","Sounds"]]){
 const b=button("",()=>openMode(k),"extras-tab");b.dataset.mode=k;b.append(node("b",t),node("small",""));b.setAttribute("aria-controls","simulationExtrasBody");tabs.append(b);tabButtons[k]=b;
}
body.id="simulationExtrasBody";const quickStop=button("■",()=>{stop();status("Sound gestoppt.");},"extras-stop extras-fab");quickStop.setAttribute("aria-label","Sound stoppen");quickStop.title="Sound stoppen";quickStop.hidden=true;dock.append(quickStop);
document.getElementById("remoteAnamFab")?.addEventListener("click",()=>{if(mode)openMode("");});
document.addEventListener?.("keydown",e=>{if(e.key==="Escape"&&mode&&!resultDialog.open)openMode("");});
const resultDialog=node("dialog",undefined,"extras-finding-dialog");resultDialog.setAttribute("aria-labelledby","extrasFindingTitle");const resultHead=node("header"),resultTitle=node("h2");resultTitle.id="extrasFindingTitle";const closeResult=button("×",()=>resultDialog.close(),"extras-close");closeResult.setAttribute("aria-label","Befund schließen");resultHead.append(resultTitle,closeResult);const resultContent=node("div",undefined,"extras-result");const resultFoot=node("footer");resultFoot.append(button("Befund schließen",()=>resultDialog.close(),"extras-primary"));resultDialog.append(resultHead,resultContent,resultFoot);document.body.append(resultDialog);resultDialog.addEventListener("close",()=>{revealed=null;shownImage=null;});
let volumeValue=null,dispatchList=null,dispatchChoice=null;
const freshDraft=()=>({kind:"notarzt",minutes:8,message:""});let draft=freshDraft();
function syncState(){const next=remote.snapshot();if(next&&next.runId===runId)s=next;}
function stop(){playEpoch++;player.pause();player.removeAttribute("src");playing="";updateToolbar();if(mode==="sound")updateSoundTiles();}
async function play(name,automatic=false){
 if(!caseMedia||mediaError)throw Error(mediaError||"Sounddateien werden geladen.");
 if(!remote.connected()||s?.phase!=="running")throw Error("Sound nur bei laufendem, verbundenem Szenario.");
 const media=caseMedia.sounds.find(x=>x.name===name);if(!media)throw Error("Sound nicht verfügbar.");
 stop();const epoch=playEpoch,expected=runId;player.src=media.data;player.loop=loop.checked;await player.play();
 if(epoch!==playEpoch||expected!==runId)return;
 playing=name;status((automatic?"Automatik: ":"Wiedergabe: ")+(s.caseDefinition.soundTitles?.[name]||name));updateToolbar();updateSoundTiles();
 if(!automatic)await remote.command({type:"note",text:"Sound gestartet: "+(s.caseDefinition.soundTitles?.[name]||name)});
}
player.onended=()=>{playing="";updateToolbar();updateSoundTiles();};
function updateToolbar(){
 if(!s)return;
 const counts={dispatch:(s.dispatchRequests||[]).filter(d=>d.status==="pending").length+" offen",findings:(s.caseDefinition.findings||[]).length+" Befunde"+(trainingImageNames().length?" · "+trainingImageNames().length+" Bilder":""),sound:playing?"Wiedergabe aktiv":(s.caseDefinition.sounds||[]).length+" Sounds"};
 for(const [k,b] of Object.entries(tabButtons)){b.setAttribute("aria-expanded",String(k===mode));b.setAttribute("aria-pressed",String(k===mode));if(b.lastChild.textContent!==counts[k])b.lastChild.textContent=counts[k];}
 const pending=(s.dispatchRequests||[]).filter(d=>d.status==="pending").length,n=(s.caseDefinition.findings||[]).length+trainingImageNames().length;
 for(const [b,active,badge] of [[mic,mode==="dispatch"||mode==="sound",playing?"▶":pending||""],[findingFab,mode==="findings",n||""]]){
  b.setAttribute("aria-expanded",String(active));b.setAttribute("aria-pressed",String(active));b.lastChild.textContent=badge;b.lastChild.hidden=!badge;
 }
 quickStop.hidden=!playing;panel.classList.toggle("extras-expanded",!!mode);
}
async function send(payload){if(busy)return;busy=true;try{await remote.command(payload);syncState();}finally{busy=false;}}
function renderDispatch(){
 const grid=node("div",undefined,"extras-quick-grid");dispatchChoice={};
 for(const [kind,text] of Object.entries(names)){const b=button(text,()=>{draft.kind=kind;updateDispatchChoice();},"extras-choice");b.setAttribute("aria-pressed",String(draft.kind===kind));dispatchChoice[kind]=b;grid.append(b);}
 body.append(grid);
 const form=node("form",undefined,"extras-form"),minutes=node("input");minutes.type="number";minutes.min=0;minutes.max=60;minutes.value=draft.minutes;minutes.required=true;minutes.setAttribute("aria-label","Ankunft in Minuten");
 const text=node("textarea");text.maxLength=400;text.placeholder="Rückmeldung (optional)";text.rows=1;text.value=draft.message;text.oninput=()=>draft.message=text.value;
 const chips=node("div",undefined,"extras-eta-options"),etaButtons=[];for(const m of [0,5,8,10,15]){const b=button(m===0?"Manuell":m+" Min.",()=>{draft.minutes=m;minutes.value=m;updateEta();},"extras-chip");b.dataset.minutes=m;etaButtons.push(b);chips.append(b);}
 const ml=node("div",undefined,"extras-eta");ml.append(node("b","Simulierte Ankunft"),chips,label("Eigene Minuten",minutes));
 const updateEta=()=>{for(const b of etaButtons)b.setAttribute("aria-pressed",String(Number(b.dataset.minutes)===draft.minutes));};minutes.oninput=()=>{draft.minutes=Number(minutes.value);updateEta();};
 const go=node("button",undefined,"extras-primary extras-send");go.type="submit";
 function updateDispatchChoice(){for(const [kind,b] of Object.entries(dispatchChoice))b.setAttribute("aria-pressed",String(kind===draft.kind));ml.hidden=!incoming.has(draft.kind);go.textContent=incoming.has(draft.kind)?"Anforderung dokumentieren":"Meldung dokumentieren";form.classList.toggle("extras-no-eta",ml.hidden);}
 form.append(ml,label("Nachricht",text),go);form.onsubmit=async e=>{e.preventDefault();if(busy)return;go.disabled=true;const expected=runId;try{await send({type:"dispatchRequest",kind:draft.kind,minutes:ml.hidden?0:Number(minutes.value),message:text.value});if(expected!==runId)return;draft.message="";text.value="";status("Meldung dokumentiert.");updateToolbar();renderDispatchRows();}catch(e){status(e.message);}finally{go.disabled=false;}};
 body.append(form);updateDispatchChoice();updateEta();dispatchList=node("div",undefined,"extras-list");body.append(dispatchList);renderDispatchRows();
}
function renderDispatchRows(){
 if(!dispatchList||mode!=="dispatch")return;dispatchList.replaceChildren();
 const requests=s.dispatchRequests||[];if(!requests.length)return;
 const heading=node("h3","Meldungen","extras-list-title");dispatchList.append(heading);
 for(const d of [...requests].reverse()){
  const row=node("div",undefined,"extras-row"),desc=node("div");desc.append(node("b",names[d.kind]),node("small",d.message||""));
  const state=node("div",undefined,"extras-dispatch-meta");state.append(node("span",d.status==="pending"?"Offen":d.status==="arrived"?"Eingetroffen":d.status==="cancelled"?"Storniert":"Dokumentiert","extras-state "+d.status));
  if(d.status==="pending"&&d.dueMs!=null){const timer=node("b",fmt(d.dueMs-s.elapsedMs),"extras-countdown");timer.dataset.due=d.dueMs;state.append(timer);}
  row.append(desc,state);if(d.status==="pending"){
   const actions=node("div",undefined,"extras-row-actions");
   for(const [t,value] of [["Eingetroffen","arrived"],["Stornieren","cancelled"]])actions.append(button(t,async()=>{if(busy)return;await send({type:"dispatchResolve",id:d.id,status:value});updateToolbar();renderDispatchRows();},value==="arrived"?"extras-primary":"extras-danger"));row.append(actions);
  }
  dispatchList.append(row);
 }
}
function findingImage(name,title){
 const image=caseMedia?.images.find(x=>x.name===name);if(image&&!mediaError){const img=node("img");img.src=image.data;img.alt=title;return img;}
 return node("small",mediaError||"Bild wird geladen.");
}
function showFinding(i){
 if(!s?.caseDefinition?.findings?.[i])return;revealed=i;shownImage=null;const f=s.caseDefinition.findings[i];resultTitle.textContent=f.title;resultContent.replaceChildren();
 if(f.kind==="medication"){
  resultContent.append(node("small","Simulationsbefund · Medikamentenanamnese","extras-med-label"));
  const list=node("div",undefined,"extras-med-list");
  for(const m of f.medications||[]){
   const card=node("article",undefined,"extras-med-card"),title=node("div",undefined,"extras-med-title");title.append(node("b",m.name));if(m.strength)title.append(node("span",m.strength));card.append(title);
   if(m.schedule)card.append(node("small","Einnahme laut Fall: "+m.schedule));
   if(m.note)card.append(node("p",m.note));
   if(m.image){const details=node("details"),summary=node("summary","Packungsfoto ansehen");details.append(summary,findingImage(m.image,m.name));card.append(details);}
   list.append(card);
  }
  if(list.children.length)resultContent.append(list);
 }
 if(f.text)resultContent.append(node("p",f.text));
 if(f.image)resultContent.append(findingImage(f.image,f.title));
 if(!resultDialog.open)resultDialog.showModal();
}
function trainingImageNames(){
 const p=s?.caseDefinition;if(!p)return [];
 const privateImages=new Set((p.findings||[]).filter(f=>f.kind==="medication").flatMap(f=>[f.image,...(f.medications||[]).map(m=>m.image)]).filter(Boolean));
 return [...new Set(p.monitorImages??p.images??[])].filter(n=>!privateImages.has(n));
}
function showTrainingImage(name){
 if(!trainingImageNames().includes(name))return;
 revealed=null;shownImage=name;const title=s.caseDefinition.imageTitles?.[name]||name;
 resultTitle.textContent=title;resultContent.replaceChildren(findingImage(name,title));if(!resultDialog.open)resultDialog.showModal();
}
function renderFindings(){
 const list=s.caseDefinition.findings||[],pictures=trainingImageNames();if(!list.length&&!pictures.length){body.append(node("p","Keine interaktiven Befunde oder Trainingsbilder im Falleditor hinterlegt.","extras-empty"));return;}

 for(const [medication,title] of [[true,"Medikation"],[false,"Untersuchungsbefunde"]]){
  const entries=list.map((f,i)=>[f,i]).filter(([f])=>(f.kind==="medication")===medication);if(!entries.length)continue;
  const section=node("section",undefined,"extras-finding-group"),grid=node("div",undefined,"extras-tile-grid");section.append(node("h3",title,"extras-list-title"),grid);
  for(const [f,i] of entries){const known=(s.revealedFindings||[]).includes(i);const b=button("",async()=>{if(busy)return;const expected=runId;b.disabled=true;try{await send({type:"revealFinding",index:i});if(expected!==runId||!["running","paused"].includes(s.phase))return;render();showFinding(i);}finally{b.disabled=false;}},"extras-finding-tile"+(medication?" extras-med-tile":""));b.append(node("b",f.title),node("small",known?"✓ Bereits gezeigt":medication?((f.medications||[]).length?f.medications.length+" Medikamente · Anzeigen →":"Medikation anzeigen →"):f.image?"Bild / Text anzeigen →":"Befund anzeigen →"));grid.append(b);}
  body.append(section);
 }
 if(pictures.length){
  const section=node("section",undefined,"extras-finding-group"),grid=node("div",undefined,"extras-tile-grid");section.append(node("h3","Fallbilder im Training","extras-list-title"),grid);
  for(const name of pictures){
   const b=button("",async()=>{if(busy)return;const expected=runId;if(!caseMedia||mediaError)throw Error(mediaError||"Bilder werden geladen.");if(!caseMedia.images.some(x=>x.name===name))throw Error("Bild ist nicht verfügbar.");const title=s.caseDefinition.imageTitles?.[name]||name;await send({type:"note",text:"Fallbild gezeigt: "+title});if(expected===runId&&["running","paused"].includes(s.phase))showTrainingImage(name);},"extras-finding-tile");
   b.append(node("b",s.caseDefinition.imageTitles?.[name]||name),node("small","Bild anzeigen →"));grid.append(b);
  }body.append(section);
 }
}
function updateSoundTiles(){
 if(mode!=="sound"||!s)return;
 for(const b of body.querySelectorAll("[data-sound]")){const running=playing===b.dataset.sound;b.setAttribute("aria-pressed",String(running));b.firstChild.textContent=running?"■":"▶";b.lastChild.textContent=running?"Wiedergabe aktiv":s.caseDefinition.soundCues?.[b.dataset.sound]?"Mit Ereignis verknüpft":"Abspielen";}
}
function renderSound(){
 const controls=node("div",undefined,"extras-sound-controls"),volumeLabel=node("div",undefined,"extras-volume");const vtitle=node("div",undefined,"extras-volume-title");volumeValue=node("b",volume.value+" %");vtitle.append(node("span","Lautstärke"),volumeValue);volumeLabel.append(vtitle,volume);
 const loopLabel=label("Wiederholen",loop);loopLabel.className="extras-check";
 const auto=button(armed?"✓ Automatik aktiv":"Automatik freigeben",()=>{armed=!armed;if(!armed)stop();status(armed?"Automatik freigegeben. Bei Browser-Blockierung zuerst einen Sound manuell abspielen.":"Automatik deaktiviert.");render();},"extras-auto");auto.setAttribute("aria-pressed",String(armed));controls.append(volumeLabel,loopLabel,auto);body.append(controls);
 if(mediaError)body.append(node("p",mediaError,"extras-empty"));
 const files=s.caseDefinition.sounds||[];if(!files.length){body.append(node("p","Keine Sounds hinterlegt.","extras-empty"));return;}
 const grid=node("div",undefined,"extras-tile-grid");for(const name of files){const b=button("",()=>{if(playing===name){stop();status("Sound gestoppt.");}else return play(name);},"extras-sound-tile");b.dataset.sound=name;b.append(node("span","▶","extras-sound-symbol"),node("b",s.caseDefinition.soundTitles?.[name]||name),node("small","Abspielen"));grid.append(b);}body.append(grid);updateSoundTiles();
 body.append(node("small","Wiedergabe über dieses Steuergerät.","extras-hint"));
}
function render(){
 dispatchList=null;body.replaceChildren();updateToolbar();panel.hidden=!live||!mode;body.hidden=!mode;tabs.hidden=mode==="findings";heading.textContent=mode==="findings"?"Befunde & Fallbilder":"Leitstelle & Sounds";if(!s||!mode)return;
 if(mode==="dispatch")renderDispatch();else if(mode==="findings")renderFindings();else renderSound();
}
async function tick(){
 const next=remote.snapshot();if(!next)return;
 s=next;live=["running","paused"].includes(s.phase)&&!s.freeMode&&s.caseDefinition?.caseMode!=="algorithm";const connected=remote.connected();
 panel.hidden=!live||!mode;dock.hidden=!live;document.body.classList.toggle("extended-sounds",live);if(!live){if(playing||player.src)stop();if(resultDialog.open)resultDialog.close();if(mode){mode="";render();}return;}
 if(runId!==s.runId){
  stop();runId=s.runId;seen=s.documentation.length;revealed=null;shownImage=null;armed=false;caseMedia=null;mediaError="";lastSignature="";lastConnected=connected;draft=freshDraft();mode="";commMode="dispatch";status("");if(resultDialog.open)resultDialog.close();render();const expected=runId;
  remote.record(s.caseId).then(r=>{if(expected!==runId)return;if(s.caseRevision!=null&&r.revision!==s.caseRevision)mediaError="Fall wurde seit dem Start geändert; Medien aus dieser Version sind nicht verfügbar.";else caseMedia=r;if(mode==="sound")render();if(resultDialog.open&&revealed!=null)showFinding(revealed);else if(resultDialog.open&&shownImage)showTrainingImage(shownImage);}).catch(e=>{if(expected===runId){mediaError=e.message;status(mediaError);}});
 }
 if(!connected){if(playing||player.src)stop();lastConnected=false;seen=s.documentation.length;status("Keine Live-Verbindung");}
 else if(!lastConnected){lastConnected=true;seen=s.documentation.length;status("");}
 else if(s.documentation.length>seen){const fresh=s.documentation.slice(seen);seen=s.documentation.length;if(armed&&s.phase==="running"){const cue=fresh.flatMap(d=>Object.entries(s.caseDefinition.soundCues||{}).filter(([,ref])=>d.type==="event"&&d.action===ref).map(([name])=>name)).at(-1);if(cue)play(cue,true).catch(e=>status("Automatischer Sound: "+e.message));}}
 if(s.phase==="paused"&&(playing||player.src))stop();
 const sig=JSON.stringify([runId,s.dispatchRequests,s.revealedFindings]);if(sig!==lastSignature){lastSignature=sig;if(mode==="dispatch")renderDispatchRows();if(mode==="findings")render();}
 updateToolbar();for(const t of body.querySelectorAll("[data-due]"))t.textContent=fmt(Number(t.dataset.due)-s.elapsedMs);
}
addEventListener("pagehide",stop);setInterval(()=>tick().catch(e=>status(e.message)),500);remote.ready.then(tick).catch(()=>{});
})();
