import {readFileSync,writeFileSync,mkdirSync,copyFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {join,dirname} from "node:path";
const root=dirname(fileURLToPath(import.meta.url)),source=join(root,"../app/public"),out=join(root,"public/training");
mkdirSync(join(out,"js/core"),{recursive:true});
for(const f of ["style.css","academy.css","smart-training.css","pin-unified.css","typography-unified.css","trainer-preview.css","js/vitasim-notice.js","js/core/utils.js"])copyFileSync(join(source,f),join(out,f));
for(const f of ["library.js","editor.js","shared.js","training.css"])copyFileSync(join(root,"training",f),join(out,f));
let lib=readFileSync(join(source,"library.html"),"utf8");
const lim=lib.indexOf('<div id="autosaveBanner"');
if(lim<0)throw Error("Originalbibliothek geändert");
lib=lib.slice(0,lim)+`
<div class="library-bottom-actions"><button id="freeSimulation" class="library-bottom-link">Freie Simulation</button><button id="newCase" class="library-bottom-link primary">+ Neuer Fall</button><button id="importCase" class="library-bottom-link">Fallpaket importieren</button></div>
<p id="cloudLibraryStatus" role="status"></p><dialog id="cloudPreview"><div id="cloudPreviewContent"></div><div class="cloud-buttons"><button id="closePreview">Schließen</button><button id="loadCase">Fall übernehmen</button></div></dialog>
</main><script src="/training/js/core/utils.js"></script><script src="/training/shared.js"></script><script src="/training/library-cards.js"></script><script src="/training/library.js"></script></body></html>`;
lib=lib.replace(/(href|src)="\/(academy\.css|smart-training\.css|pin-unified\.css|typography-unified\.css|trainer-preview\.css|js\/vitasim-notice\.js)/g,'$1="/training/$2');
lib=lib.replace('</head>','<link rel="stylesheet" href="/training/training.css"></head>');
writeFileSync(join(out,"library.html"),lib);
const original=readFileSync(join(source,"js/pages/library.js"),"utf8");
const start=original.indexOf("let cases=[];"),end=original.indexOf("async function reloadCases()");
if(start<0||end<=start)throw Error("Original-Kartenrenderer geändert");
let cards=original.slice(start,end);
cards=cards.replace(/function openEditor\(id\)\{[\s\S]*?\n\}/,'function openEditor(id){window.VitaCloud.go("editor.html",{id});}');
writeFileSync(join(out,"library-cards.js"),cards);
let editor=readFileSync(join(source,"offline-falleditor.html"),"utf8");
editor=editor.replace(/<link rel="manifest"[^>]+>/,'').replace('src="/js/vitasim-notice.js"','src="/training/js/vitasim-notice.js"');
editor=editor.replace(/<div id="offlinePinGate"[\s\S]*?(?=<div class="offline-shell">)/,'<div id="offlinePinGate" class="offline-pin-gate"><div class="offline-pin-box"><h2>Cloud-Zugang</h2><p id="offlinePinStatus">Anmeldung wird geprüft …</p><a href="/">Zur Anmeldung</a></div></div>\n');
// The original offline editor calls this before its const $ helper is initialized.
// newCase() already renders the measure list after all declarations.
editor=editor.replace(/^renderOfflineMeasureVisibility\(\[\]\);\r?\n/m,'');
editor=editor.replace(/function unlockOfflineEditor\(\)\{[^\n]+\}/,'function unlockOfflineEditor(){}');
editor=editor.replace(/if\(sessionStorage\.getItem\('vitasimOfflineEditorUnlocked'\)[^\n]+\n/,'');
editor=editor.replace(/if\('serviceWorker' in navigator[^\n]+\n/,'');
editor=editor.replace('<script src="/js/core/device-client.js"></script>','<script src="/training/shared.js"></script><script src="/training/editor.js"></script>');
editor=editor.replace('Offline / GitHub Pages · gleiche Fallstruktur wie VitaSim am Pi','Cloud-Fallbibliothek · Original-Falleditor').replace('V3.1.12 · OFFLINE BEREIT','VitaSim Cloud');
editor=editor.replace('<div id="status" class="offline-status" aria-live="polite"></div>',`<div id="status" class="offline-status" aria-live="polite"></div>
<section class="editor-card"><div class="fall-editor-subtitle fall-band fall-band-case">3S, Kategorie und Ausbildungsziel</div><div class="editor-grid editor-window">
<div class="field"><label>Kategorie</label><select id="cloudCategory"><option value="">Automatisch</option>${["Internistisch","Trauma","Pädiatrisch","Neurologie","Atemweg","Kreislauf","Reanimation","Gynäkologie","Toxikologie","Sonstiges"].map(c=>'<option>'+c+'</option>').join("")}</select></div>
<div class="field"><label>Schlagwörter (Komma)</label><input id="cloudKeywords"></div>
<div class="field full"><label>Szene</label><textarea id="cloudScene"></textarea></div><div class="field full"><label>Sicherheit</label><textarea id="cloudSafety"></textarea></div>
<div class="field full"><label>Situation</label><textarea id="cloudSituation"></textarea></div><div class="field full"><label>Ausbildungsziel</label><textarea id="cloudGoal"></textarea></div>
<div class="field full"><label>Ausbilderhinweis</label><textarea id="cloudInstructor"></textarea></div>
</div></section>`);
editor=editor.replace('<button type="button" onclick="newCase()">Neuer Fall</button>','<button type="button" id="backToLibrary">Fallbibliothek</button><button type="button" id="saveCloudCase" class="export-action">In Cloud speichern</button><button type="button" onclick="newCase()">Neuer Fall</button>');
editor=editor.replace('src="${x.data}"','src="${esc(x.data)}"');
editor=editor.replace(/href="\.\/(style\.css|typography-unified\.css)"/g,'href="/training/$1"');
editor=editor.replace('</head>','<link rel="stylesheet" href="/training/training.css"></head>');
if(!editor.includes('id="saveCloudCase"')||editor.includes('navigator.serviceWorker.register')||editor.includes("pin==='0000'"))throw Error("Originaleditor-Integration fehlgeschlagen");
// Port the original online editor's template and automatic-trigger sections, retaining
// the already accepted standalone editor and cloud-specific media upload behavior.
const originalControl=readFileSync(join(source,"control.html"),"utf8");
const extract=(a,b)=>{const i=originalControl.indexOf(a),j=originalControl.indexOf(b,i);if(i<0||j<=i)throw Error("Online-Falleditor geändert: "+a);return originalControl.slice(i,j);};
const triggerMarkup=extract('    <div class="fall-editor-subtitle fall-band fall-band-triggers">','    <section class="case-ui-config"');
const templateMarkup=extract('    <div class="fall-template-bar">','    <div class="fall-editor-subtitle fall-band fall-band-case">');
const templateSource=extract('const FALL_TEMPLATES={','function applyFallTemplate()');
let triggerSource=extract('let editorAutoTriggers=[];','function updateCaseModeUI()');
triggerSource=triggerSource.replace('return measureReactionEventOptions(selected)','return cloudEventOptions(selected)').replace('Date.now()','crypto.randomUUID()').replace('editorAutoTriggers.push({','if(editorAutoTriggers.length>=50){setStatus("Maximal 50 Trigger pro Fall.");return;}editorAutoTriggers.push({').replace("nur einmal auslösen","nur einmal auslösen (sonst bei erneuter Erfüllung)");
editor=editor.replace('<div id="status" class="offline-status" aria-live="polite"></div>','<div id="status" class="offline-status" aria-live="polite"></div>'+templateMarkup);
editor=editor.replace(/<section class="measure-reaction-config">[\s\S]*?<\/section>/,triggerMarkup+'<p class="helper">Reaktion auf Maßnahmen: Maßnahmendokumentation als Triggerbedingung auswählen. Ältere manuelle Reaktionsdaten bleiben im Fall erhalten.</p><div id="measureReactionConfigRows" hidden></div>');
editor=editor.replace('Verknüpfungen mit Maßnahmenreaktionen bleiben möglich.','Automatische Trigger können es dennoch verwenden.');
editor=editor.replace('GitHub-Pages-fähiger Offline-Falleditor. Neue Fälle starten ohne automatisch angelegte Standardereignisse. Der Export erzeugt eine .vitasimexport-Datei mit eingebetteten Bildern für den Import am Pi.','VitaSim Cloud · Fallpakete mit Bildern und Sounds exportierbar. Cloud-Pilot: maximal 1 MiB pro Paket.');
editor=editor.replace('<script src="/training/shared.js"></script>','<script src="/training/shared.js"></script>');
const startup="\nnewCase();";
if(!editor.includes(startup))throw Error("Original-Editorstart fehlt");
editor=editor.replace(startup,"\nconst escapeHtml=esc,escapeUi=esc;let caseMeasureCatalog={measures:[]};\n"+templateSource+triggerSource+startup);
// Preserve hidden and documentation-only event mappings instead of rebuilding them destructively.
const rb=editor.indexOf('function rebuildCustomCardActions()'),re=editor.indexOf('function persistEvent(',rb);
if(rb<0||re<0)throw Error("Original-Ereigniseditor geändert");
editor=editor.slice(0,rb)+`function rebuildCustomCardActions(){customDevelopments.forEach((d,i)=>{const ref='custom:'+i;const old=eventCards.find(c=>c.action===ref)||eventCards.find(c=>c.action==='none'&&c.name===d.name&&d.docOnly);if(old){old.action=ref;old.name=d.name;old.category=d.category||'Patient';old.description=d.description||'';}else eventCards.push({name:d.name,category:d.category||'Patient',action:ref,description:d.description||'',hidden:false});});}\n`+editor.slice(re);
editor=editor.replace("action:d.docOnly?'none':'custom:'+i","action:'custom:'+i");
editor=editor.replace("eventCards=eventCards.filter(c=>String(c.action||'')!==k);selectEventOptions", "eventCards=eventCards.filter(c=>String(c.action||'')!==k);eventCards.push({name:coreLabels[k],action:k,hidden:true});selectEventOptions");
editor=editor.replace("const first=document.querySelector('.editor-card')","const first=$('presetSampleS')?.closest('.editor-card')");
editor=editor.replace("function normalizeDev(d={},fallback=defaultVitals()){return {","function normalizeDev(d={},fallback=defaultVitals()){return {...d,");
editor=editor.replace("developments[k]={description:d.description","developments[k]={...developments[k],description:d.description");
editor=editor.replace("customDevelopments[i]={name:d.name","customDevelopments[i]={...previous,name:d.name");
// Changes in visible event titles / hidden state must survive switching events.
editor=editor.replace("storeEventDraft(previous);currentEventKey=next;","if(previous&&$('ueName').value.trim())persistEvent(previous);else storeEventDraft(previous);currentEventKey=next;");
editor=editor.replace('src="/training/editor.js"></script>','src="/training/editor.js"></script>');
editor=editor.replace(/8\*1024\*1024|12\*1024\*1024/g,'700*1024').replace(/größer als (?:8|12) MB/g,'größer als 700 KiB').replace(/bis (?:8|12) MB/g,'bis 700 KiB je Datei, insgesamt 1 MiB pro Fallpaket');
writeFileSync(join(out,"editor.html"),editor);
console.log("Original-Fallbibliothek und Falleditor erzeugt.");

// Original VitaSim 3.20.44 remote (separate route; pilot remains available).
const remoteFiles=["cpr-ui-v3.20.44.css","smart-training.js","measure-tools.js","assessment-templates.js","js/core/api.js","js/core/store.js","js/remote/state.js","js/remote/actions.js","js/rs-dual.js","js/remote/debriefing.js","js/training-round-shared.js","js/remote/guided-assessment.js"];
for(const f of remoteFiles){mkdirSync(dirname(join(out,f)),{recursive:true});copyFileSync(join(source,f),join(out,f));}
copyFileSync(join(root,"training/remote-cloud.js"),join(out,"remote-cloud.js"));
let remote=readFileSync(join(source,"remote.html"),"utf8");
remote=remote.replace(/<script src="\/js\/core\/device-client\.js"><\/script>/,'');
remote=remote.replace(/(src|href)="\/(?!\/)([^"]+\.(?:js|css)(?:\?[^"]*)?)"/g,'$1="/training/$2"');
remote=remote.replace('<body>',`<body class="cloud-remote-locked">
<div id="cloudRemoteGate" role="alert"><h2>VitaSim Cloud</h2><p>Anmeldung wird geprüft …</p><a href="/">Zur Anmeldung</a></div>
<script src="/training/remote-cloud.js"></script>`);
remote=remote.replace('</head>',`<style>
#cloudRemoteGate{position:fixed;inset:0;z-index:99999;background:#edf6fb;color:#143e5e;padding:40px;font-family:system-ui}
#cloudRemoteGate[hidden]{display:none!important}.cloud-remote-locked main{visibility:hidden!important}
#prepSection:not([hidden]){display:block!important}#prepSection[hidden]{display:none!important}
#presetSelect:not([hidden]){display:block!important;width:100%;margin-bottom:14px}
#presentCaseBtn,#remoteImageStrip,[data-vital="ecg"],#remoteDeviceTopPill{display:none!important}
body.cloud-idle .remote-patient-controls{display:none!important}
body:not(.algorithm-case):not(.role-control) .training-ui .live-evaluation:not([hidden]){display:block!important}
body.algorithm-case .training-ui .live-evaluation{display:none!important}
.cloud-remote-links{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}
#cloudRemoteNotice{font-size:13px;color:#49677d;margin:8px 0}
</style></head>`);
remote=remote.replace('id="presetSelect" aria-label="Fall auswählen" hidden','id="presetSelect" aria-label="Fall auswählen"');
remote=remote.replace('<main class="remote">','<main class="remote"><div class="cloud-remote-links"><a class="cockpit-link" href="#" onclick="VitaRemoteCloud.goPilot();return false">Cloud-Pilot / Archiv / Checklisten</a></div><p id="cloudRemoteNotice">Original VitaSim-Fernbedienung · Cloud-Vorschau · Geräte über den Windows-BLE-Connector. Bewertungen werden im Trainingsraum gespeichert. Debriefing vorerst im Cloud-Archiv.</p>');
remote=remote.replace('Vorschau am Monitor','Fallvorschau').replace('Die Fallvorschau ist hier bereits integriert. Die Monitorvorschau ist optional; „Fall starten“ startet Timer und Aufzeichnung direkt.','Fall starten aktiviert die Steuerung und Dokumentation.');
writeFileSync(join(out,"remote.html"),remote);
let page=readFileSync(join(source,"js/pages/remote.js"),"utf8");
function change(old,next){if(!page.includes(old))throw Error("Original-Fernbedienung geändert: "+old.slice(0,70));page=page.replace(old,next);}
change("trainingUi.hidden=!running;prepSection.hidden=true;","trainingUi.hidden=!running;prepSection.hidden=running;document.body.classList.toggle('cloud-idle',!running);");
change("location.href=target||'/';","if(target==='/library.html')VitaRemoteCloud.goLibrary();else VitaRemoteCloud.goPilot();");
// Navigation is not a stop action in cloud mode; another instructor can stay connected.
const navStart=page.indexOf("async function navigateRemoteAway("),navEnd=page.indexOf("function toggleDocGroup(",navStart);
page=page.slice(0,navStart)+`async function navigateRemoteAway(ev,target){ev?.preventDefault();if(target==='/library.html')VitaRemoteCloud.goLibrary();else VitaRemoteCloud.goPilot();return false;}\n\n`+page.slice(navEnd);
change("replaceSelectedPreset(presets.find(p=>p.id===id)||null);","replaceSelectedPreset((await VitaRemoteCloud.record(id)).preset);");
// Keep the variant and purpose chosen in the original library when opening its prepared room.
change("if(startCaseBtn)startCaseBtn.hidden=false;if(presentCaseBtn)", "if(variant&&id===state.selectedPreset)variant.value=state.variantIndex==null?'':String(state.variantIndex);if(startCaseBtn)startCaseBtn.hidden=false;if(presentCaseBtn)");
change("await selectPreset(preferred)}catch(e)", "await selectPreset(preferred);if(preferred===state.selectedPreset){const m=state.trainingMeta||{};document.getElementById('remoteExercisePurpose').value=m.purpose||'';(m.participants||[]).forEach((p,i)=>{const a=document.getElementById('rtName'+(i+1)),b=document.getElementById('rtRole'+(i+1));if(a)a.value=p.name;if(b)b.value=p.role;});}}catch(e)");
change('src="/case-images/${encodeURIComponent(img)}"','src="${esc(VitaRemoteCloud.media(img))}"');
change("const src='/case-sounds/'+encoded","const src=VitaRemoteCloud.media(decodeURIComponent(encoded))");
change("await fetch('/api/case-intro',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({visible:false})}).catch(()=>{});","/* monitor preview omitted */");
// The original calls setup both before and after Start. Setup is committed before Start.
change("await fetch('/api/case-intro',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({visible:false})}).catch(()=>{});","/* monitor preview omitted */");
change("await saveRemoteParticipants().catch(()=>{});","/* participants saved before start */");
change("await saveRemoteParticipants();replaceRemoteState(await fetch('/api/state'","replaceRemoteState(await fetch('/api/state'");
change("await flushAlgorithmCommentSaves();await saveAssessmentSession();","await flushAlgorithmCommentSaves();");
// Restore original live evaluation and keep the original CPR layout.
change("trainingUi.hidden=!running;prepSection.hidden=running;", "trainingUi.hidden=!running;prepSection.hidden=running;document.querySelector('.live-evaluation').hidden=!running||remoteCaseMode==='algorithm';");
change("function algorithmQcpr(){return localStorage.getItem('vitasim.algorithm.qcpr')==='1'}","function algorithmQcpr(){return !!state.algorithmQcpr}");
change("function toggleAlgorithmQcpr(checked){localStorage.setItem('vitasim.algorithm.qcpr',checked?'1':'0');renderAlgorithmCaseWorkspace()}","async function toggleAlgorithmQcpr(checked){try{await flushAlgorithmCommentSaves();replaceRemoteState(await VitaRemoteCloud.command({type:'algorithmQcpr',enabled:checked}));renderAlgorithmCaseWorkspace()}catch(e){vitaNotice(e.message,true);renderAlgorithmCaseWorkspace()}}");
change("ROSC aktiviert – Vitalparameter sind auf den Monitoren sichtbar.","ROSC aktiviert – Vitalparameter können jetzt einzeln freigegeben werden.");
change("async function patchAssessmentEntry(kind,id,patch){try{","let cloudAssessmentWrites=0;async function patchAssessmentEntry(kind,id,patch){cloudAssessmentWrites++;try{");
change("console.warn('Bewertung konnte nicht gespeichert werden',e);throw e}}","console.warn('Bewertung konnte nicht gespeichert werden',e);vitaNotice(e.message,true);cloudEvalSignature='';throw e}finally{cloudAssessmentWrites--}}");
change("algorithmSaving=algorithmSaving.catch(()=>{}).then(async()=>{","cloudQueuedAlgorithm++;algorithmSaving=algorithmSaving.catch(()=>{}).then(async()=>{");
change("let algorithmSaving=Promise.resolve();","let algorithmSaving=Promise.resolve(),cloudQueuedAlgorithm=0,cloudAlgorithmError=null;");
change("console.warn(e)});\n  return algorithmSaving;","console.warn(e);cloudAlgorithmError=e}).finally(()=>{cloudQueuedAlgorithm--});\n  return algorithmSaving;");
change("await algorithmSaving;","await algorithmSaving;if(cloudAlgorithmError){const e=cloudAlgorithmError;cloudAlgorithmError=null;throw e;}");
change("glucose:[0,1000]","glucose:[0,800]");
change("presetSelect.addEventListener('change',()=>selectPreset(presetSelect.value));","presetSelect.addEventListener('change',()=>selectPreset(presetSelect.value).catch(e=>vitaNotice(e.message,true)));");
change("encodeURIComponent(name)}',this)","encodeURIComponent(name).replace(/'/g,'%27')}',this)");
// Cloud already archives on stop. Full original graphical debriefing is a later migration.
change("await openDebriefOverlay()","VitaRemoteCloud.goDebrief()");
change("setInterval(()=>{if(state.running)loadExtras()},1800);setInterval(()=>{if(state.running)refreshRemoteDashboardData()},2500);","setInterval(()=>{if(state.running)refreshRemoteDashboardData()},2500);");
change("changedPreset=s.selectedPreset!==state.selectedPreset;","changedPreset=s.selectedPreset!==state.selectedPreset||s.noteSessionToken!==state.noteSessionToken||(!state.running&&s.running);");
change("if(changedPreset)loadExtras();render();","if(s.freeSimulationActive){VitaRemoteCloud.goFree();return;}if(changedPreset&&state.running)loadExtras();render();if(state.running)refreshRemoteDashboardData();");
change("replaceRemoteState(s);render();await loadPresets();","if(s.freeSimulationActive){VitaRemoteCloud.goFree();return;}replaceRemoteState(s);render();await loadPresets();");
change("await loadAssessmentSession();}});","await loadAssessmentSession();}}).catch(e=>vitaNotice(e.message,true));");
// Use correct HTTP status for original immediate vital and visibility controls, restore on rejection.
change("await fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({monitorModules:vitalPatch(key,on)})})}catch(e){console.warn(e)}","const r=await fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({monitorModules:vitalPatch(key,on)})});if(!r.ok)throw Error((await r.json()).error);await refreshRemoteActionState()}catch(e){vitaNotice(e.message,true);await refreshRemoteActionState()}");
const vitalStart=page.indexOf("async function remoteCommitVital("),vitalEnd=page.indexOf("function renderVitalPicker(",vitalStart);
if(vitalStart<0||vitalEnd<0)throw Error("Vitalwerteditor fehlt");
// Push updates from other instructors without polling the worker. Never replace
// an actively edited comment or a local queued assessment.
page += `
let cloudEvalSignature='';
setInterval(()=>{if(!state.running||cloudAssessmentWrites||cloudQueuedAlgorithm||algorithmPendingComments.size||document.activeElement?.matches?.('#algorithmCaseWorkspace input')||criticalSubModalActionId)return;
 const next=VitaRemoteCloud.session(),sig=JSON.stringify([next,state.algorithmQcpr,state.cprRoscActive]);
 if(sig===cloudEvalSignature)return;cloudEvalSignature=sig;
 replaceRemoteAssessment(next);liveCriticalRenderSignature='';renderLiveCritical(true);renderAlgorithmCaseWorkspace();render();
},500);
`;
page=page.slice(0,vitalStart)+`async function remoteCommitVital(key,val){try{const seconds=Number(document.getElementById('remoteGradientSeconds')?.value||0),n=Number(val);if(!Number.isFinite(n))return;const r=await fetch('/api/manual-vital',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key,primary:n,seconds})});const o=await r.json();if(!r.ok)throw Error(o.error);replaceRemoteState(o.state);render();}catch(e){vitaNotice(e.message,true);await refreshRemoteActionState();}}\n`+page.slice(vitalEnd);
mkdirSync(join(out,"js/pages"),{recursive:true});writeFileSync(join(out,"js/pages/remote.js"),page);
let notesSource=readFileSync(join(source,"js/optional-notes.js"),"utf8");
notesSource=notesSource.replace("const key='vitasim.personalNotes.v1', metaKey='vitasim.personalNotes.meta.v1';","const suffix='.cloud.room.'+VitaRemoteCloud.room;const key='vitasim.personalNotes.v1'+suffix, metaKey='vitasim.personalNotes.meta.v1'+suffix;").replace("const marksKey='vitasim.trainerObservations.v1', enabledKey='vitasim.trainerNotes.enabled.v1';","const marksKey='vitasim.trainerObservations.v1'+suffix, enabledKey='vitasim.trainerNotes.enabled.v1'+suffix;");
notesSource=notesSource.replace("function saveNote(text){const note=", "async function saveNote(text){try{await VitaRemoteCloud.command({type:'note',text});}catch(e){vitaNotice('Cloud-Notiz nicht gespeichert: '+e.message,true);return false;}const note=");
notesSource=notesSource.replace("if(write(key,[...load(),note].slice(-1000)))renderAll()}","if(write(key,[...load(),note].slice(-1000)))renderAll();return true;}");
notesSource=notesSource.replace("save.onclick=()=>{const text=input.value.trim();if(!text)return;saveNote(text.slice(0,3000));input.value=''}","input.maxLength=500;save.onclick=async()=>{const text=input.value.trim();if(!text)return;save.disabled=true;try{if(await saveNote(text)&&input.value.trim()===text)input.value='';}finally{save.disabled=false;}}");
notesSource=notesSource.replace("Nur auf diesem Gerät","Beobachtungsraster lokal · Zusatznotizen auch im Cloud-Archiv");
writeFileSync(join(out,"js/optional-notes.js"),notesSource);
console.log("Original-Fernbedienung und Cloud-Adapter erzeugt.");

// Phase 6: original standalone printable debrief report, scoped to a saved run.
copyFileSync(join(root,"training/debrief-cloud.js"),join(out,"debrief-cloud.js"));
let report=readFileSync(join(source,"debriefing.html"),"utf8");
report=report.replace(/(src|href)="\/(?!\/)([^"]+\.(?:js|css)(?:\?[^"]*)?)"/g,'$1="/training/$2"');
report=report.replace(/<script src="\/training\/js\/core\/device-client\.js"><\/script>/,"");
report=report.replace(/<button[^>]+id="monitorBtn"[^>]*>.*?<\/button>/,'');
report=report.replace('onclick="history.back()"','onclick="VitaCloud.home()"');
report=report.replace('</head>',`<style>
.cloud-review{margin:18px auto;max-width:1000px;background:white;padding:18px;border:1px solid #cfdce5;border-radius:12px;color:#234661}
.cloud-review details{border-bottom:1px solid #d5e0e7;padding:8px}.cloud-review summary{cursor:pointer;font-weight:700}
.cloud-review form{display:grid;gap:8px;margin:12px 0}.cloud-review label{display:grid;gap:4px}.cloud-review textarea{min-height:60px}.cloud-review input,.cloud-review select,.cloud-review textarea{border:1px solid #abc0d0;border-radius:6px;padding:8px;font:inherit;width:100%;box-sizing:border-box}.cloud-review button{justify-self:start;padding:8px 14px;border:0;border-radius:6px;background:#215775;color:white;cursor:pointer}
@media print{.cloud-review{display:none!important}}
</style></head>`);
report=report.replace('<article class="report">','<section class="cloud-review"><h2>Nachbesprechung &amp; Abschlussbewertung</h2><p>Bewertungen werden im ausgewählten Trainingsarchiv gespeichert. Bei Konflikten Seite neu laden.</p><div id="cloudReviewStatus" role="status"></div><details><summary>Bewertungen ergänzen</summary><div id="cloudReviewEditor"></div></details><details><summary>Reflexion dokumentieren</summary><div id="cloudReflectionEditor"></div></details></section><article class="report">');
report=report.replace('<section class="section"><h2>Anamnese', '<section class="section"><h2>Reflexion</h2><div id="cloudReflectionPrint"></div></section><section class="section"><h2>Anamnese');
report=report.replace('<script src="/training/js/pages/debriefing.js"></script>','<script src="/training/shared.js"></script><script src="/training/debrief-cloud.js"></script><script src="/training/js/pages/debriefing.js"></script>');
if(!report.includes('debrief-cloud.js'))throw Error("Original-Debriefing geändert");
writeFileSync(join(out,"debriefing.html"),report);
let reportJs=readFileSync(join(source,"js/pages/debriefing.js"),"utf8");
reportJs=reportJs.replace("if(!r.length)return null;return r.reduce","if(!r.length||t>r.at(-1).t)return null;return r.reduce");
reportJs=reportJs.replace('renderTimeline();renderEvents();','renderTimeline();renderEvents();await VitaDebriefCloud.initialize();');
writeFileSync(join(out,"js/pages/debriefing.js"),reportJs);

// Phase 7: original free-simulation controls, using the same authorized room.
let free=readFileSync(join(source,"free-simulation.html"),"utf8");
free=free.replace(/<script src="\/(?:js\/core\/device-client|js\/free-guided-review)\.js"><\/script>/g,"");
free=free.replace(/(src|href)="\/(?!\/)([^"]+\.(?:js|css)(?:\?[^"]*)?)"/g,'$1="/training/$2"');
free=free.replace('<body>','<body class="cloud-remote-locked"><div id="cloudRemoteGate" role="alert"><h2>VitaSim Cloud</h2><p>Anmeldung wird geprüft …</p><a href="/">Zur Anmeldung</a></div><script src="/training/remote-cloud.js"></script>');
free=free.replace('</head>',`<style>#cloudRemoteGate{position:fixed;inset:0;background:#edf6fb;z-index:99999;padding:40px}#cloudRemoteGate[hidden]{display:none!important}.cloud-remote-locked main{visibility:hidden!important}[data-vital="ecg"],#freeDeviceTopPill{display:none!important}#assessmentList:not([hidden]){display:grid!important;gap:6px;margin-top:8px}#cloudFreeNote{margin:6px 0}.cloud-free-status{padding:10px 0;color:#315b77}</style></head>`);
function fchange(old,next){if(!free.includes(old))throw Error("Freie Simulation geändert: "+old.slice(0,70));free=free.replace(old,next);}
fchange("if(!o.state.freeDocumentationEnabled){const enabled=await post('/api/free-simulation/documentation',{enabled:true});if(enabled.state)o.state=enabled.state;}","");
fchange("freeNotify(e.message);location.href='/'","freeNotify(e.message)");
fchange("if(showSummary)await window.freeGuidedReview.open(go,elapsed);else location.href=go","VitaRemoteCloud.goDebrief()");
fchange("if(freeState?.freeSimulationActive){try{await finishFree(target,true)}catch(e){freeNotify(e.message)}}else location.href=target","if(target==='/library.html')VitaRemoteCloud.goLibrary();else VitaRemoteCloud.goPilot()");
fchange("if(state.freeSimulationActive){await startFree();return;}","if(state.freeSimulationActive){await startFree();return;}if(state.running){freeNotify('Ein Szenario läuft bereits in diesem Raum.');VitaRemoteCloud.goPilot();return;}");
fchange("const sig=JSON.stringify([m.state.checklistAssessments||{},m.state.freeDocumentationEntries||[]]);setInputs(m.state);","if(freeState?.freeSimulationActive&&!m.state.freeSimulationActive){if(m.state.freeMode)VitaRemoteCloud.goDebrief();else VitaRemoteCloud.goPilot();return;}const sig=JSON.stringify([m.state.checklistAssessments||{},m.state.freeDocumentationEntries||[]]);setInputs(m.state);");
fchange("initDocumentation();configureFreeStart();","VitaRemoteCloud.ready.then(async()=>{await initDocumentation();await configureFreeStart()}).catch(e=>freeNotify(e.message));");
fchange('const r=await fetch(\'/api/state\',{method:\'POST\',headers:{\'Content-Type\':\'application/json\'},body:JSON.stringify({monitorModules:patch})});if(r.ok)freeState=await r.json();','const r=await fetch(\'/api/state\',{method:\'POST\',headers:{\'Content-Type\':\'application/json\'},body:JSON.stringify({monitorModules:patch})});if(!r.ok)throw Error((await r.json()).error);freeState=await r.json();');
free=free.replace('<option value="etco2">EtCO₂</option>','<option value="etco2">EtCO₂ (kPa)</option>');
free=free.replace('id="assessmentList" hidden','id="assessmentList"').replace('glucose:[0,1000,1]','glucose:[0,800,1]');
free=free.replace('<span>Nur dieses Gerät</span>','<span>Beobachtungsraster lokal</span>');
free=free.replace('</textarea></details><button type="button" id="freeObservationClear"','</textarea><button type="button" id="cloudFreeNote">Notiz ins Cloud-Archiv übernehmen</button></details><button type="button" id="freeObservationClear"');
free=free.replace('</body>',`<script>
document.getElementById('cloudFreeNote').onclick=async()=>{const t=document.getElementById('freeObservationText');try{if(!VitaRemoteCloud.legacy().freeSimulationActive)throw Error('Keine freie Simulation aktiv');await VitaRemoteCloud.command({type:'note',text:t.value.trim()});freeNotify('Notiz gespeichert')}catch(e){freeNotify(e.message)}};
setInterval(()=>{if(!VitaRemoteCloud.connected())return;try{const s=VitaRemoteCloud.legacy();if(s.freeSimulationActive){setInputs(s);document.getElementById('docEnabled').checked=!!s.freeDocumentationEnabled;document.getElementById('docPanel').hidden=!s.freeDocumentationEnabled;}else if(freeState?.freeSimulationActive){setInputs(s);if(s.freeMode)VitaRemoteCloud.goDebrief();else VitaRemoteCloud.goPilot();}}catch(e){}},250);
let freeAssessmentSig='';setInterval(()=>{if(!freeState?.freeSimulationActive||freeSubModalActionId)return;const s=VitaRemoteCloud.session(),sig=JSON.stringify(s.criticalAssessments);if(sig!==freeAssessmentSig){freeAssessmentSig=sig;assessmentSession=s;renderAssessments();renderDocSummary();}},700);
</script></body>`);
if(!free.includes("remote-cloud.js"))throw Error("Cloud-Startschranke fehlt");
writeFileSync(join(out,"free-simulation.html"),free);
let freeObs=readFileSync(join(source,"js/free-observation.js"),"utf8");
freeObs=freeObs.replace("key='vitasim.trainerObservations.v1',freeKey='vitasim.notesFreeDraft.v1'","key='vitasim.trainerObservations.v1.cloud.free.'+VitaRemoteCloud.room,freeKey='vitasim.notesFreeDraft.v1.cloud.free.'+VitaRemoteCloud.room");
writeFileSync(join(out,"js/free-observation.js"),freeObs);
