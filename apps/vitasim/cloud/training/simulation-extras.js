/* Optional controls for regular training. The official exam interface is unchanged. */
(()=>{
"use strict";
const remote=window.VitaRemoteCloud;if(!remote||remote.examLinked||remote.room!=="3")return;
const strip=document.getElementById("remoteSoundStrip");if(!strip)return;
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const panel=node("details",undefined,"simulation-extras");panel.hidden=true;panel.append(node("summary","Leitstelle · Befunde · Sounds"));
const tabs=node("div",undefined,"extras-tabs"),body=node("div",undefined,"extras-body"),message=node("p","","extras-status");message.setAttribute("role","status");panel.append(tabs,body,message);strip.after(panel);
let mode="dispatch",runId=null,seen=0,caseMedia=null,mediaError="",lastSignature="",lastConnected=false,armed=false,revealed=null,playing="",s=null;
const player=node("audio");player.preload="none";panel.append(player);
const volume=node("input");volume.type="range";volume.min=0;volume.max=100;volume.value=70;volume.setAttribute("aria-label","Lautstärke");player.volume=.7;volume.oninput=()=>player.volume=Number(volume.value)/100;
const loop=node("input");loop.type="checkbox";loop.onchange=()=>player.loop=loop.checked;
const status=t=>message.textContent=t;
const button=(text,action,cls)=>{const b=node("button",text,cls);b.type="button";b.onclick=()=>Promise.resolve(action()).catch(e=>status(e.message));return b;};
const label=(t,e)=>{const l=node("label",t);l.append(e);return l;};
const fmt=ms=>{const sec=Math.max(0,Math.ceil(ms/1000));return Math.floor(sec/60)+":"+String(sec%60).padStart(2,"0");};
const names={notarzt:"Notarzt nachfordern",rettungsmittel:"Weiteres Rettungsmittel",polizei:"Polizei",feuerwehr:"Feuerwehr",klinik:"Krankenhaus anmelden",leitstelle:"Rückmeldung Leitstelle",zusatz:"Zusatzinformation"};
for(const [k,t] of [["dispatch","Leitstelle"],["findings","Befunde"],["sound","Sounds"]]){const b=button(t,()=>{mode=k;render();});b.dataset.mode=k;tabs.append(b);}
function stop(){player.pause();player.removeAttribute("src");playing="";}
async function play(name,automatic=false){
 if(!caseMedia||mediaError)throw Error(mediaError||"Sounddateien werden geladen.");
 const media=caseMedia.sounds.find(x=>x.name===name);if(!media)throw Error("Sound nicht verfügbar.");
 stop();player.src=media.data;player.loop=loop.checked;await player.play();playing=name;status((automatic?"Automatik: ":"Wiedergabe: ")+(s.caseDefinition.soundTitles?.[name]||name));if(!automatic)await remote.command({type:"note",text:"Sound gestartet: "+(s.caseDefinition.soundTitles?.[name]||name)});render();
}
player.onended=()=>{playing="";if(mode==="sound")render();};
function render(){
 tabs.querySelectorAll("button").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.mode===mode)));body.replaceChildren();
 if(!s)return;
 if(mode==="dispatch"){
  const form=node("form",undefined,"extras-form"),kind=node("select");for(const [v,t] of Object.entries(names))kind.append(new Option(t,v));const minutes=node("input");minutes.type="number";minutes.min=0;minutes.max=60;minutes.value=8;minutes.required=true;const text=node("textarea");text.maxLength=400;text.placeholder="Simulierte Rückmeldung / Zusatzinformation";text.rows=2;
  const ml=label("Ankunft in Minuten (0 = manuell)",minutes);kind.onchange=()=>{ml.hidden=!["notarzt","rettungsmittel","polizei","feuerwehr"].includes(kind.value);};
  const go=node("button","Simulierte Meldung dokumentieren","extras-primary");go.type="submit";form.append(label("Anforderung",kind),ml,label("Nachricht",text),go);form.onsubmit=async e=>{e.preventDefault();go.disabled=true;try{await remote.command({type:"dispatchRequest",kind:kind.value,minutes:ml.hidden?0:Number(minutes.value),message:text.value});status("Meldung dokumentiert.");}catch(e){status(e.message);}finally{go.disabled=false;}};body.append(form);
  const rows=node("div",undefined,"extras-list");for(const d of s.dispatchRequests||[]){const row=node("div",undefined,"extras-row"),desc=node("div");desc.append(node("b",names[d.kind]),node("small",[d.status==="pending"?"Offen":d.status==="arrived"?"Eingetroffen":d.status==="cancelled"?"Storniert":"Dokumentiert",d.message].filter(Boolean).join(" · ")));if(d.status==="pending"&&d.dueMs!=null){const timer=node("small",fmt(d.dueMs-s.elapsedMs));timer.dataset.due=d.dueMs;desc.append(timer);}row.append(desc);if(d.status==="pending"){row.append(button("Eingetroffen",()=>remote.command({type:"dispatchResolve",id:d.id,status:"arrived"})),button("Stornieren",()=>remote.command({type:"dispatchResolve",id:d.id,status:"cancelled"})));}rows.append(row);}body.append(rows);
 }else if(mode==="findings"){
  const list=s.caseDefinition.findings||[];if(!list.length){body.append(node("p","Keine interaktiven Befunde im Falleditor hinterlegt."));return;}
  for(const [i,f] of list.entries()){const row=node("div",undefined,"extras-row");row.append(node("b",f.title),button("Befund zeigen",async()=>{await remote.command({type:"revealFinding",index:i});revealed=i;render();},"extras-primary"));body.append(row);}
  if(revealed!=null&&list[revealed]){const f=list[revealed],card=node("div",undefined,"extras-result");card.append(node("h3",f.title),node("p",f.text));const image=caseMedia?.images.find(x=>x.name===f.image);if(image&&!mediaError){const img=node("img");img.src=image.data;img.alt=f.title;card.append(img);}card.append(button("Schließen",()=>{revealed=null;render();}));body.append(card);}
 }else{
  body.append(node("p","Ausgabe über dieses Steuergerät oder seinen verbundenen Lautsprecher. Automatische Sounds erst nach Freigabe und während einer Live-Verbindung."));
  const controls=node("div",undefined,"extras-row");controls.append(label("Lautstärke",volume),label("Wiederholen",loop),button("■ Stop",()=>{stop();render();}),button(armed?"Automatik aktiv ✓":"Automatik freigeben",()=>{armed=!armed;if(!armed)stop();status(armed?"Automatik aktiviert. Falls der Browser Audio blockiert, zunächst einen Sound manuell abspielen.":"Automatik deaktiviert.");render();}));body.append(controls);
  if(mediaError)body.append(node("p",mediaError));
  for(const name of s.caseDefinition.sounds||[]){const row=node("div",undefined,"extras-row");row.append(node("b",s.caseDefinition.soundTitles?.[name]||name),button(playing===name?"▶ Erneut spielen":"▶ Abspielen",()=>play(name),"extras-primary"));body.append(row);}if(!(s.caseDefinition.sounds||[]).length)body.append(node("p","Keine Sounds hinterlegt."));
 }
}
async function tick(){
 const next=remote.snapshot();if(!next)return;
 s=next;const live=["running","paused"].includes(s.phase)&&!s.freeMode&&s.caseDefinition?.caseMode!=="algorithm",connected=remote.connected();
 panel.hidden=!live;document.body.classList.toggle("extended-sounds",live);if(!live){if(playing)stop();return;}
 if(runId!==s.runId){stop();runId=s.runId;seen=s.documentation.length;revealed=null;armed=false;caseMedia=null;mediaError="";lastSignature="";lastConnected=connected;const expected=runId;remote.record(s.caseId).then(r=>{if(expected!==runId)return;if(s.caseRevision!=null&&r.revision!==s.caseRevision)mediaError="Fall wurde seit dem Start geändert; Medien aus dieser Version sind nicht verfügbar.";else caseMedia=r;if(mode!=="dispatch")render();}).catch(e=>{if(expected===runId){mediaError=e.message;status(mediaError);}});}
 if(!connected){if(playing)stop();lastConnected=false;seen=s.documentation.length;status("Keine Live-Verbindung");}
 else if(!lastConnected){lastConnected=true;seen=s.documentation.length;}
 else if(s.documentation.length>seen){const fresh=s.documentation.slice(seen);seen=s.documentation.length;if(armed&&s.phase==="running"){const cue=fresh.flatMap(d=>Object.entries(s.caseDefinition.soundCues||{}).filter(([,ref])=>d.type==="event"&&d.action===ref).map(([name])=>name)).at(-1);if(cue)play(cue,true).catch(e=>status("Automatischer Sound: "+e.message));}}
 if(s.phase==="paused"&&playing)stop();
 const sig=JSON.stringify([runId,s.dispatchRequests,s.revealedFindings]);if(sig!==lastSignature){if(!(mode==="dispatch"&&body.querySelector("form")?.contains(document.activeElement))){lastSignature=sig;if(mode==="dispatch"||!body.children.length)render();}}
 for(const t of body.querySelectorAll("[data-due]"))t.textContent=fmt(Number(t.dataset.due)-s.elapsedMs);
}
addEventListener("pagehide",stop);setInterval(()=>tick().catch(e=>status(e.message)),500);remote.ready.then(tick).catch(()=>{});
})();
