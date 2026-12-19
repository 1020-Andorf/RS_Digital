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
<div class="library-bottom-actions"><button id="newCase" class="library-bottom-link primary">+ Neuer Fall</button><button id="importCase" class="library-bottom-link">Fallpaket importieren</button></div>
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
.cloud-remote-links{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}
#cloudRemoteNotice{font-size:13px;color:#49677d;margin:8px 0}
</style></head>`);
remote=remote.replace('id="presetSelect" aria-label="Fall auswählen" hidden','id="presetSelect" aria-label="Fall auswählen"');
remote=remote.replace('<main class="remote">','<main class="remote"><div class="cloud-remote-links"><a class="cockpit-link" href="#" onclick="VitaRemoteCloud.goPilot();return false">Cloud-Pilot / Archiv / Checklisten</a></div><p id="cloudRemoteNotice">Original VitaSim-Fernbedienung · Cloud-Vorschau · Geräte über den Windows-BLE-Connector. Algorithmus-/Prüfungsbewertung und Debriefing vorerst in der Pilotansicht.</p>');
remote=remote.replace('Vorschau am Monitor','Fallvorschau').replace('Die Fallvorschau ist hier bereits integriert. Die Monitorvorschau ist optional; „Fall starten“ startet Timer und Aufzeichnung direkt.','Fall starten aktiviert die Steuerung und Dokumentation.');
writeFileSync(join(out,"remote.html"),remote);
let page=readFileSync(join(source,"js/pages/remote.js"),"utf8");
function change(old,next){if(!page.includes(old))throw Error("Original-Fernbedienung geändert: "+old.slice(0,70));page=page.replace(old,next);}
change("trainingUi.hidden=!running;prepSection.hidden=true;","trainingUi.hidden=!running;prepSection.hidden=running;document.body.classList.toggle('cloud-idle',!running);");
change("location.href=target||'/';","if(target==='/library.html')VitaRemoteCloud.goLibrary();else VitaRemoteCloud.goPilot();");
// Navigation is not a stop action in cloud mode; another instructor can stay connected.
const navStart=page.indexOf("async function navigateRemoteAway("),navEnd=page.indexOf("function toggleDocGroup(",navStart);
page=page.slice(0,navStart)+`async function navigateRemoteAway(ev,target){ev?.preventDefault();if(target==='/library.html')VitaRemoteCloud.goLibrary();else VitaRemoteCloud.goPilot();return false;}\n\n`+page.slice(navEnd);
change("replaceSelectedPreset(presets.find(p=>p.id===id)||null);","replaceSelectedPreset((await VitaRemoteCloud.record(id)).preset);if(selectedPreset.caseMode==='algorithm'){VitaRemoteCloud.goPilot();return;}");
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
change("await flushAlgorithmCommentSaves();await saveAssessmentSession();","");
change("glucose:[0,1000]","glucose:[0,800]");
change("presetSelect.addEventListener('change',()=>selectPreset(presetSelect.value));","presetSelect.addEventListener('change',()=>selectPreset(presetSelect.value).catch(e=>vitaNotice(e.message,true)));");
change("encodeURIComponent(name)}',this)","encodeURIComponent(name).replace(/'/g,'%27')}',this)");
// Cloud already archives on stop. Full original graphical debriefing is a later migration.
change("await openDebriefOverlay()","VitaRemoteCloud.goPilot()");
change("setInterval(()=>{if(state.running)loadExtras()},1800);setInterval(()=>{if(state.running)refreshRemoteDashboardData()},2500);","setInterval(()=>{if(state.running)refreshRemoteDashboardData()},2500);");
change("changedPreset=s.selectedPreset!==state.selectedPreset;","changedPreset=s.selectedPreset!==state.selectedPreset||s.noteSessionToken!==state.noteSessionToken||(!state.running&&s.running);");
change("if(changedPreset)loadExtras();render();","if(changedPreset&&state.running)loadExtras();render();if(state.running)refreshRemoteDashboardData();");
change("await loadPresets();if(state.running)","await loadPresets();if(state.running&&state.selectedPreset){const p=await VitaRemoteCloud.record(state.selectedPreset);if(p.preset.caseMode==='algorithm'){VitaRemoteCloud.goPilot();return;}}if(state.running)");
change("await loadAssessmentSession();}});","await loadAssessmentSession();}}).catch(e=>vitaNotice(e.message,true));");
// Use correct HTTP status for original immediate vital and visibility controls, restore on rejection.
change("await fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({monitorModules:vitalPatch(key,on)})})}catch(e){console.warn(e)}","const r=await fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({monitorModules:vitalPatch(key,on)})});if(!r.ok)throw Error((await r.json()).error);await refreshRemoteActionState()}catch(e){vitaNotice(e.message,true);await refreshRemoteActionState()}");
const vitalStart=page.indexOf("async function remoteCommitVital("),vitalEnd=page.indexOf("function renderVitalPicker(",vitalStart);
if(vitalStart<0||vitalEnd<0)throw Error("Vitalwerteditor fehlt");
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
