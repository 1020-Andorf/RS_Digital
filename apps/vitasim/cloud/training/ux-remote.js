/* Enhancements to the existing remote. The exam workflow retains its original documentation and controls. */
(()=>{
"use strict";
const remote=window.VitaRemoteCloud,ux=window.VitaUX;
if(!remote||!ux||remote.examLinked)return;
const $=id=>document.getElementById(id);
const practice=s=>s&&s.caseDefinition?.caseMode!=="algorithm"&&!s.freeMode&&!/Prüfung/i.test(s.trainingMeta?.purpose||"");
const active=s=>s&&["running","paused"].includes(s.phase);
const button=(text,action,icon)=>{const b=document.createElement("button");b.type="button";if(icon)b.innerHTML=ux.icon(icon);const label=document.createElement("span");label.textContent=text;b.append(label);b.onclick=action;return b;};
const bar=document.createElement("nav");bar.className="ux-mobile-dock";bar.hidden=true;bar.setAttribute("aria-label","Trainings-Schnellzugriff");
const click=selector=>document.querySelector(selector)?.click();
const closePanels=()=>{if(document.querySelector(".extras-fab[aria-expanded=true]"))click(".extras-fab[aria-expanded=true]");if(typeof toggleRemoteAnamnesis==="function")toggleRemoteAnamnesis(false);};
const vital=button("Vitalwerte",()=>{closePanels();document.querySelector(".remote-patient-controls")?.scrollIntoView({block:"start",behavior:"smooth"});},"activity");
const sounds=button("Sounds",()=>click(".extras-dock button[aria-label='Leitstelle und Sounds']"));
const findings=button("Befunde",()=>click(".extras-dock button[aria-label='Befunde und Fallbilder']"),"note");
const anam=button("Anamnese",()=>click("#remoteAnamFab"),"users");
const stopSound=button("Ton aus",()=>click(".extras-dock .extras-stop"),"stop");stopSound.hidden=true;
const end=button("Beenden",()=>click("#endBtn"),"stop");end.className="ux-end";
bar.append(vital,sounds,stopSound,findings,anam,end);document.body.append(bar);
const mic=document.querySelector(".extras-dock button[aria-label='Leitstelle und Sounds'] svg");if(mic)sounds.prepend(mic.cloneNode(true));
const toast=document.createElement("div");toast.className="ux-measure-toast";toast.setAttribute("role","status");toast.hidden=true;document.body.append(toast);
let toastTimer;
function notify(s,id,label,entryId){
 clearTimeout(toastTimer);toast.replaceChildren();const text=document.createElement("span");text.textContent="✓ "+label+" dokumentiert";toast.append(text);
 const m=s.measureCatalog?.measures?.find(x=>x.id===id);
 const affected=(s.caseDefinition.autoTriggers||[]).some(t=>t.enabled!==false&&(t.conditions?.length?t.conditions:[t.condition]).some(c=>c?.type==="measure"&&(c.measure===id||c.measure===m?.label)));
 if(!affected){const b=button("Rückgängig",async()=>{b.disabled=true;try{if(remote.snapshot()?.runId!==s.runId)throw Error("Training hat gewechselt");await remote.command({type:"undoMeasure",entryId});text.textContent="Dokumentation rückgängig gemacht";b.remove();renderRemoteMeasures(true);}catch(e){text.textContent=e.message;b.remove();}clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.hidden=true,4500);});toast.append(b);}
 toast.hidden=false;toastTimer=setTimeout(()=>toast.hidden=true,10000);
}
let quickHost,quickSig="";
function recentMeasure(s,id){const key="measures:"+s.caseId,counts=ux.read(key,{});counts[id]=(Number(counts[id])||0)+1;ux.write(key,counts);quickSig="";}
const originalSelect=selectRemoteMeasure,originalSave=saveRemoteMeasure,originalEnd=endTraining;
let ending=false;
endTraining=async function(){const s=remote.snapshot();if(!practice(s))return originalEnd();if(ending||!remote.connected()||!active(s))return;ending=true;try{if(await window.RSDialog.choice("Training beenden und Debriefing öffnen?")&&remote.snapshot()?.runId===s.runId&&active(remote.snapshot()))await originalEnd();}finally{ending=false;}};

async function save(s,m,comment,append){
 const entryId=crypto.randomUUID();await remote.command({type:"measure",id:m.id,comment,roles:[],editLatest:!append,entryId});
 if(remote.snapshot()?.runId!==s.runId)return;
 recentMeasure(s,m.id);if(append)notify(s,m.id,m.label,entryId);else vitaNotice("Maßnahme aktualisiert");renderRemoteMeasures(true);
}
saveRemoteMeasure=async function(comment="",append=false,triggerReaction=false){
 const s=remote.snapshot(),m=s?.measureCatalog?.measures?.find(x=>x.label===remoteMeasureLabel);if(!practice(s)||!m)return originalSave(comment,append,triggerReaction);
 // A first entry is new even when the legacy interface passes append=false.
 return save(s,m,comment,append||!remoteMeasureStatus(m.label));
};
selectRemoteMeasure=async function(label,forceDetails=false){
 const s=remote.snapshot(),m=s?.measureCatalog?.measures?.find(x=>x.label===label);
 if(!practice(s)||!m||forceDetails||m.fields?.length||label==="Freier Kommentar"||["DIAG","CRM"].includes(m.group))return originalSelect(label);
 if(docBusy)return;docBusy=true;try{await save(s,m,"",true);}catch(e){vitaNotice(e.message,true);}finally{docBusy=false;renderRemoteMeasures(true);}
};
function renderQuick(s){
 const host=$("remoteMeasureGroups");if(!host)return;
 if(!quickHost){quickHost=document.createElement("section");quickHost.className="ux-quick-measures";host.before(quickHost);}
 quickHost.hidden=!practice(s)||!active(s);if(quickHost.hidden)return;
 const allowed=s.caseDefinition.measureVisibility||[],counts=ux.read("measures:"+s.caseId,{}),items=(s.measureCatalog?.measures||[]).filter(m=>!["DIAG","CRM"].includes(m.group)&&m.label!=="Freier Kommentar"&&(!allowed.length||allowed.includes(m.id)));
 const top=items.sort((a,b)=>(counts[b.id]||0)-(counts[a.id]||0)).slice(0,4);
 const sig=JSON.stringify([s.runId,top.map(m=>m.id),items.map(m=>m.id)]);if(sig===quickSig)return;quickSig=sig;
 quickHost.replaceChildren();if(!top.length){quickHost.hidden=true;return;}
 const title=document.createElement("h3");title.textContent="Schnellzugriff";quickHost.append(title);
 const slots=document.createElement("div");slots.className="ux-quick-grid";
 for(const m of top)slots.append(button(m.label,()=>selectRemoteMeasure(m.label)));
 const details=document.createElement("select");details.setAttribute("aria-label","Maßnahme mit Kommentar oder Details");details.append(new Option("Mit Kommentar / Details …",""),...items.map(m=>new Option(m.label,m.label)));details.onchange=()=>{const v=details.value;details.value="";if(v)selectRemoteMeasure(v,true);};
 quickHost.append(slots,details);
}
const reviewNav=document.createElement("nav");reviewNav.className="ux-review-nav";reviewNav.setAttribute("aria-label","Debriefing-Bereiche");reviewNav.hidden=true;
const reviewHead=document.querySelector("#debriefBackdrop .debrief-head");
if(reviewHead){for(const [title,id] of [["Abschlussrunde","guidedAssessmentPanel"],["Maßnahmen","practiceMeasures"],["Beobachtungen","trainerAssessmentNotes"],["Vitalverlauf","debriefVitalsOverlay"]]){
 const b=button(title,()=>{if(id==="debriefVitalsOverlay"){guidedToggleVitals(true);return;}guidedToggleVitals(false);$(id)?.scrollIntoView({block:"start",behavior:"smooth"});});b.dataset.target=id;reviewNav.append(b);
 }reviewHead.after(reviewNav);}
const chart=$("debriefChart");if(chart){const key=document.createElement("p");key.className="ux-chart-key";key.textContent="Goldene Markierung = dokumentierte Maßnahme";chart.before(key);}
let lastRun;
function tick(){
 const s=remote.snapshot(),show=active(s)&&s.caseDefinition?.caseMode!=="algorithm"&&!s.freeMode&&!remote.review()&&!document.body.classList.contains("role-evaluation");
 bar.hidden=!show;document.body.classList.toggle("ux-live-dock",!!show);
 const stop=document.querySelector(".extras-dock .extras-stop");stopSound.hidden=!stop||stop.hidden;
 if(lastRun!==s?.runId||!active(s)){toast.hidden=true;lastRun=s?.runId;}
 renderQuick(s||{});reviewNav.hidden=!remote.review()||$("practiceMeasures")?.hidden!==false;for(const b of reviewNav.children)b.disabled=b.dataset.target!=="debriefVitalsOverlay"&&$(b.dataset.target)?.hidden===true;
}
setInterval(tick,400);remote.ready.then(tick).catch(()=>{});
})();
