import {readFileSync,writeFileSync,mkdirSync,copyFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {join,dirname} from "node:path";
import {CATEGORIES} from "./src/case-category.mjs";
import {DIFFICULTIES} from "./src/case-difficulty.mjs";
const difficultyOptions=Object.entries(DIFFICULTIES).map(([v,l])=>`<option value="${v}">${l}</option>`).join("");
const root=dirname(fileURLToPath(import.meta.url)),source=join(root,"../app/public"),out=join(root,"public/training");
// Source files may be checked out with CRLF on Windows. The build performs
// exact multiline replacements, so normalize text before any transformation.
const readText=path=>readFileSync(path,"utf8").replace(/\r\n/g,"\n");
mkdirSync(join(out,"js/core"),{recursive:true});
for(const f of ["style.css","academy.css","smart-training.css","pin-unified.css","typography-unified.css","trainer-preview.css","js/vitasim-notice.js","js/core/utils.js"])copyFileSync(join(source,f),join(out,f));
for(const f of ["library.js","case-start.js","editor.js","shared.js","training.css","notes.html","notes.css","notes.js","evening.js","simulation-extras.js","simulation-extras.css","presentation-controls.js","presentation-controls.css","ux-common.js","ux.css","ux-remote.js"])copyFileSync(join(root,"training",f),join(out,f));
// Only remove the stock observation prompts from action pickers. Archives and custom entries retain their IDs.
const prompts=[
  "abcde-unstrukturiert",
  "sampler-vergessen",
  "opqrst-unvollstaendig",
  "fast-vergessen",
  "diagnostik-zu-spaet",
  "massnahmen-verzoegert",
  "prioritaeten-nicht-passend",
  "abcde-diagnostik-freier-kommentar",
  "crm-10-for-10",
  "crm-closed-loop-unklar",
  "crm-rollen-nicht-klar",
  "crm-kommunikation-unstrukturiert",
  "crm-reevaluation-vergessen",
  "crm-ressourcen-zu-spaet",
  "crm-freier-kommentar"
];
const picker=`window.rsIsAction=m=>!${JSON.stringify(prompts)}.includes(m.id);\n`;
writeFileSync(join(out,"editor.js"),'"use strict";\n'+picker+readText(join(root,"training/editor.js"))+"\n;"+readText(join(root,"training/editor-header.js")));
let lib=readText(join(source,"library.html"));
const lim=lib.indexOf('<div id="autosaveBanner"');
const preview=lib.match(/<div id="caseStartPreview"[\s\S]*?<\/section><\/div>/)?.[0];
if(lim<0||!preview)throw Error("Originalbibliothek geändert");
lib=lib.slice(0,lim)+`
${preview.replace('<div class="case-start-launch">','<p id="caseStartStatus" role="alert"></p><div class="case-start-launch">')}
</main><script src="/training/js/core/utils.js"></script><script src="/training/shared.js"></script><script src="/training/library-cards.js"></script><script src="/training/library.js"></script><script src="/training/case-start-ui.js"></script><script src="/training/case-start.js"></script><script src="/training/evening.js"></script></body></html>`;
lib=lib.replace(/<nav class="page-quicknav"[\s\S]*?<\/nav>/,'');
lib=lib.replace(/<div class="title-row">[\s\S]*?<div class="case-library-tools">/, `<header class="workspace-head"><h1>Szenarientrainings</h1><div class="workspace-room"><span id="cloudRoom"></span><span id="cloudDeviceStatus" class="cloud-device-status" role="status">Gerätestatus wird geladen …</span><button id="archiveToggle" type="button" aria-expanded="false" aria-haspopup="dialog" aria-controls="archivePanel" aria-label="Trainingsarchiv" title="Trainingsarchiv">Archiv</button><button id="cloudLogout" type="button" aria-label="Raum verlassen">Verlassen</button></div></header>
<nav class="workspace-tiles" aria-label="Trainingsbereiche">
<button type="button" id="scenarioTab" class="workspace-tile scenario" aria-pressed="true"><span class="workspace-icon"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18v14H3zM8 6V3h8v3M9 13h6m-3-3v6"/></svg></span><span>Szenarientrainings</span></button>
<button type="button" id="examTab" class="workspace-tile exam" aria-pressed="false"><span class="workspace-icon"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2m-7 8 2 2 5-5m-6 8h6"/></svg></span><span>RS-Prüfungsbeispiele</span></button>
<button type="button" id="freeSimulation" class="workspace-tile free" aria-pressed="false"><span class="workspace-icon"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12h5l3-7 4 14 3-7h5"/></svg></span><span>Freies Training</span></button>
<button type="button" id="eveningTab" hidden class="workspace-tile evening" aria-pressed="false"><span class="workspace-icon"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/><path d="M7 14h3m-3 3h7"/></svg></span><span>Übungsabende</span></button>
<button type="button" id="newCase" hidden class="workspace-tile editor"><span class="workspace-icon"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4H5v16h14v-7m-9 3 2-5 7-7 3 3-7 7-5 2z"/></svg></span><span>Falleditor</span></button>
</nav><div id="activeTraining" class="workspace-active" hidden><span id="activeTrainingLabel"></span><div class="workspace-active-actions"><button id="openNotes" type="button">Notizansicht</button><button id="resumeTraining" type="button">Fortsetzen →</button></div></div>
<dialog id="archivePanel" class="workspace-archive" aria-labelledby="archiveHeading"><header class="archive-panel-tools"><h2 id="archiveHeading">Trainingsarchiv</h2><button type="button" id="archiveClose" aria-label="Archiv schließen" title="Schließen">×</button></header><div class="archive-panel-body"><div class="archive-filter-bar"><input id="archiveSearch" type="search" placeholder="Training suchen …" aria-label="Trainingsarchiv durchsuchen"><button type="button" id="archiveClear" hidden disabled>Fallarchiv leeren</button></div><p id="archiveClearStatus" role="status"></p><ul id="archiveList" aria-live="polite"></ul></div></dialog><section id="eveningPanel" class="evening-panel" hidden></section><p id="cloudLibraryStatus" role="status"></p><h2 id="libraryHeading" class="workspace-heading">Fallbibliothek</h2><div class="case-library-tools">`);
lib=lib.replace(/(href|src)="\/(academy\.css|smart-training\.css|pin-unified\.css|typography-unified\.css|trainer-preview\.css|js\/vitasim-notice\.js)/g,'$1="/training/$2');
// Free training is configured in the library, before entering the live control page.
const freeFields=[["hr","Herzfrequenz","/min",80,0,300,1],["spo2","SpO₂","%",98,0,100,1],["rr","Atemfrequenz","/min",16,0,100,1],["systolic","RR systolisch","mmHg",120,0,300,1],["diastolic","RR diastolisch","mmHg",80,0,200,1],["temp","Temperatur","°C",36.8,20,45,.1],["etco2","EtCO₂","mmHg",35,0,150,1],["glucose","Blutzucker","mg/dl",100,0,800,1]];
lib=lib.replace('<div class="case-library-tools">',`<section id="freeSetup" class="free-setup" hidden><form id="freeSetupForm"><div class="free-setup-grid">${freeFields.map(([key,label,unit,value,min,max,step])=>`<label class="free-setup-field"><span>${label}</span><div><input name="${key}" type="number" value="${value}" min="${min}" max="${max}" step="${step}" required><span>${unit}</span></div></label>`).join("")}<label class="free-setup-field"><span>EKG-Rhythmus</span><select name="rhythm">${[["sinus","Sinusrhythmus"],["svt","SVT"],["vt","VT"],["vf","Kammerflimmern"],["asystole","Asystolie"],["stemi","STEMI"],["bigeminy","Bigeminus"],["torsades","Torsade de pointes"],["av1","AV-Block I°"],["av2mobitz1","AV-Block II° Wenckebach"],["av2mobitz2","AV-Block II° Mobitz II"],["av3","AV-Block III°"]].map(([value,label])=>`<option value="${value}">${label}</option>`).join("")}</select></label></div><div class="free-setup-actions"><p id="freeSetupError" role="alert"></p><button id="freeSetupStart" type="submit" disabled>Training starten</button></div></form></section><div class="case-library-tools">`);
lib=lib.replace(/<select id="cat">[\s\S]*?<\/select>/,`<select id="cat" aria-label="Kategorie"><option value="">Alle Kategorien</option>${CATEGORIES.map(c=>'<option>'+c+'</option>').join("")}</select>`);
lib=lib.replace('<select id="diff">',`<select id="difficultyFilter" aria-label="Schwierigkeitsstufe"><option value="">Alle Schwierigkeitsstufen</option>${difficultyOptions}</select><select id="diff" aria-label="Fallmerkmale">`);
lib=lib.replace('</head>','<link rel="stylesheet" href="/training/training.css"></head>');
const monitorControls='<link rel="stylesheet" href="/training/presentation-controls.css">';
const monitorScript='<script src="/training/presentation-controls.js"></script>';
const monitorButton='<button id="presentationOpen" type="button" title="Raummonitor oder Smart-TV koppeln" aria-label="Raummonitor oder Smart-TV koppeln"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 9V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-7M2 12a9 9 0 0 1 9 9M2 16a5 5 0 0 1 5 5"/><circle cx="2.5" cy="20.5" r="1.25" fill="currentColor" stroke="none"/></svg><span>Monitor koppeln</span></button>';
lib=lib.replace('</head>',monitorControls+'</head>').replace('</body>',monitorScript+'</body>').replace('<button id="archiveToggle"',monitorButton+'<button id="archiveToggle"');
lib=lib.replace("</head>",'<link rel="stylesheet" href="/training/ux.css"></head>').replace('<script src="/training/shared.js">','<script src="/training/ux-common.js"></script><script src="/training/shared.js">');
writeFileSync(join(out,"library.html"),lib);
const original=readText(join(source,"js/pages/library.js"));
const start=original.indexOf("let cases=[];"),end=original.indexOf("async function reloadCases()");
if(start<0||end<=start)throw Error("Original-Kartenrenderer geändert");
let cards=original.slice(start,end);
cards='const difficultyLabels='+JSON.stringify(DIFFICULTIES)+';\nfunction difficultyOf(p){return Object.hasOwn(difficultyLabels,p.difficulty)?p.difficulty:"unrated"}\n'+cards;
cards=cards.replace("const list=cases.filter(p=>(","const list=cases.filter(p=>(!difficultyFilter.value||difficultyOf(p)===difficultyFilter.value)&&(");

cards=cards.replace(/function openEditor\(id\)\{[\s\S]*?\n\}/,'function openEditor(id){window.VitaCloud.go("editor.html",{id,view:libraryMode});}');
cards=cards.replace("const list=cases.filter(p=>","const available=cases.filter(p=>libraryMode==='exam'?p.rsExamExample===true:p.rsExamExample!==true);const list=available.filter(p=>").replace("list.length+' von '+cases.length","list.length+' von '+available.length").replace("${esc(catOf(p))}</span>","${esc(catOf(p))}</span>${p.rsExamExample===true?'<span class=\"case-tag exam-tag\">RS-Prüfungsbeispiel</span>':''}");
cards=cards.replace('${esc(catOf(p))}</span>','${esc(catOf(p))}</span><span class="case-tag difficulty-tag difficulty-${difficultyOf(p)}">${difficultyLabels[difficultyOf(p)]}</span>');
// Keep independent title, metadata and keyword rows even on cards without tags.
cards=cards.replace('<h3>${esc(p.name)}</h3><div class="case-tags">','<h3>${esc(p.name)}</h3></div></div><div class="case-tags">')
 .replace('</div></div></div>\n    ${keywordMarkup(p)}','</div>\n    ${keywordMarkup(p)}')
 .replace(/return tags.length\?/, "return ")
 .replace(/join\(''\)}<\/div>`:''}/,"join('')}</div>`}");
cards=cards.replace(/function catOf\(p\)\{[^\n]*\}/,'function catOf(p){return p.category==="Trauma"||!p.category&&inferredCat(p)==="Trauma"?"Trauma":"Internistisch"}');
cards=cards.replace('<button type="button" class="edit" data-edit="${esc(p.id)}">Bearbeiten</button>', '${canEditCases?`<button type="button" class="edit" data-edit="${esc(p.id)}">Bearbeiten</button>`:""}');
cards=cards.replace('<div class="case-tile-utilities">','${canEditCases?`<div class="case-tile-utilities">').replace('Löschen</button></div>\n  </article>', 'Löschen</button></div>`:""}\n  </article>');
cards=cards.replace("const list=available.filter","let list=available.filter").replace("  count.textContent=list.length", "  list=libraryVisibleCases(list);\n  count.textContent=list.length").replace('<article class="case-tile">','<article class="case-tile" data-case-id="${esc(p.id)}">').replace("  grid.querySelectorAll('[data-duplicate]')","  enhanceLibraryCards();\n  grid.querySelectorAll('[data-duplicate]')");
writeFileSync(join(out,"library-cards.js"),cards);
// Keep the Pi form helpers and preflight; the cloud wizard has its own responsive layout.
function originalPart(src,a,b){const i=src.indexOf(a),j=src.indexOf(b,i);if(i<0||j<=i)throw Error("Original-Vorschau geändert: "+a);return src.slice(i,j);}
const previewUI=originalPart(original,"function caseStartVariantOptions","async function applyCaseStartPreset")+originalPart(original,"const CASE_ANAM_LABELS","function caseStartIcon");
const preflight=originalPart(readText(join(source,"js/pages/remote.js")),"function checkRemoteCaseBeforeStart","async function startSelectedCase");
writeFileSync(join(out,"case-start-ui.js"),previewUI+preflight);

let editor=readText(join(source,"offline-falleditor.html")).replace(/<title>[^<]*<\/title>/,"<title>Falleditor | RS-Ausbildung</title>");
editor=editor.replace(/<link rel="manifest"[^>]+>/,'').replace('src="/js/vitasim-notice.js"','src="/training/js/vitasim-notice.js"');
editor=editor.replace(/<div id="offlinePinGate"[\s\S]*?(?=<div class="offline-shell">)/,'<div id="offlinePinGate" class="offline-pin-gate"><div class="offline-pin-box"><h2>Cloud-Zugang</h2><p id="offlinePinStatus">Anmeldung wird geprüft …</p><a href="/">Zur Anmeldung</a></div></div>\n');
// The original offline editor calls this before its const $ helper is initialized.
// newCase() already renders the measure list after all declarations.
editor=editor.replace(/^renderOfflineMeasureVisibility\(\[\]\);\r?\n/m,'');
editor=editor.replace(/function unlockOfflineEditor\(\)\{[^\n]+\}/,'function unlockOfflineEditor(){}');
editor=editor.replace(/if\(sessionStorage\.getItem\('vitasimOfflineEditorUnlocked'\)[^\n]+\n/,'');
editor=editor.replace(/if\('serviceWorker' in navigator[^\n]+\n/,'');
editor=editor.replace('<script src="/js/core/device-client.js"></script>','<script src="/training/shared.js"></script><script src="/training/editor.js"></script>');
editor=editor.replace('<div class="fall-editor-subtitle fall-band fall-band-sounds">Sounds</div>','<div class="fall-editor-subtitle fall-band fall-band-images">Interaktive Befunde &amp; Medikation</div><section class="fall-images-window"><p class="helper">Befunde und Medikamentenlisten im Training gezielt anzeigen. Zugeordnete Medikamentenbilder erscheinen nicht in der Fallvorschau oder am Monitor.</p><div id="cloudFindings"></div><div class="finding-editor-actions"><button id="cloudFindingAdd" type="button">＋ Befund hinzufügen</button><button id="cloudMedicationAdd" type="button">＋ Medikamentenbefund</button></div></section><div class="fall-editor-subtitle fall-band fall-band-sounds">Sounds</div>');
editor=editor.replace(/<header class="offline-head">[\s\S]*?<\/header>/,'<header class="offline-head"><div class="editor-heading"><h1 id="editorCaseTitle">Falleditor</h1></div></header>');
editor=editor.replace('<div id="status" class="offline-status" aria-live="polite"></div>',`<div id="status" class="offline-status" aria-live="polite"></div>
<section class="editor-card"><div class="fall-editor-subtitle fall-band fall-band-case">3S, Kategorie und Ausbildungsziel</div><div class="editor-grid editor-window">
<div class="field"><label>Kategorie</label><select id="cloudCategory">${CATEGORIES.map(c=>'<option>'+c+'</option>').join("")}</select></div>
<div class="field"><label for="cloudDifficulty">Schwierigkeitsstufe</label><select id="cloudDifficulty"><option value="unrated">Nicht eingestuft</option>${difficultyOptions.replace('<option value="unrated">Nicht eingestuft</option>','')}</select></div>
<div class="field full"><label>Schlagwörter (Komma)</label><input id="cloudKeywords"></div><div class="field full"><label class="cloud-exam-check"><input type="checkbox" id="cloudExamExample"> Für RS-Prüfungsbeispiele freigeben</label></div>
<div class="field full"><label>Szene</label><textarea id="cloudScene"></textarea></div><div class="field full"><label>Sicherheit</label><textarea id="cloudSafety"></textarea></div>
<div class="field full"><label>Situation</label><textarea id="cloudSituation"></textarea></div><div class="field full"><label>Ausbildungsziel</label><textarea id="cloudGoal"></textarea></div>
<div class="field full"><label>Ausbilderhinweis</label><textarea id="cloudInstructor"></textarea></div>
</div></section>
<section class="editor-card"><div class="fall-editor-subtitle fall-band fall-band-case">Einsatzmeldung für Teilnehmende</div><div class="editor-grid editor-window">
<div class="field full"><p class="dispatch-editor-hint">Nur die hier eingetragenen fiktiven Einsatzdaten werden vor dem Start am Tablet gezeigt. Keine Lösungen oder internen Ausbilderhinweise eintragen. Leere Felder bleiben unangezeigt.</p></div>
<div class="field"><label for="cloudDispatchKeyword">Einsatzstichwort</label><input id="cloudDispatchKeyword" maxlength="160" placeholder="z. B. Bauchschmerzen"></div>
<div class="field"><label for="cloudDispatchUnit">Einsatzmittel</label><input id="cloudDispatchUnit" maxlength="120" placeholder="z. B. SEW"></div>
<div class="field"><label for="cloudDispatchLocation">Einsatzort</label><input id="cloudDispatchLocation" maxlength="240" placeholder="Fiktiver Einsatzort"></div>
<div class="field"><label for="cloudDispatchPatient">Patienteninformation</label><input id="cloudDispatchPatient" maxlength="240" placeholder="z. B. weiblich, 29 Jahre"></div>
<div class="field full"><label for="cloudDispatchDetails">Meldung / Zusatzinformationen</label><textarea id="cloudDispatchDetails" maxlength="1500" rows="3" placeholder="Informationen der Leitstelle"></textarea></div>
</div></section>`);
// Keep description, dispatch and instructor details in briefing order. The original
// SAMPLE/media card keeps its own container so the CPR-mode controls still work.
const descriptionStart=editor.indexOf('<section class="editor-card">\n  <div class="fall-editor-subtitle fall-band fall-band-case">Fallbeschreibung</div>');
const anamStart=editor.indexOf('  <div class="fall-editor-subtitle fall-band fall-band-anam">',descriptionStart);
const threeStart=editor.indexOf('<section class="editor-card"><div class="fall-editor-subtitle fall-band fall-band-case">3S,');
const dispatchStart=editor.indexOf('<section class="editor-card"><div class="fall-editor-subtitle fall-band fall-band-case">Einsatzmeldung für Teilnehmende');
if(threeStart<0||dispatchStart<=threeStart||descriptionStart<=dispatchStart||anamStart<=descriptionStart)throw Error("Falleditor: Reihenfolge konnte nicht zugeordnet werden");
editor=editor.slice(0,threeStart)+editor.slice(descriptionStart,anamStart)+'</section>\n'+editor.slice(dispatchStart,descriptionStart)+editor.slice(threeStart,dispatchStart)+'<section class="editor-card">\n'+editor.slice(anamStart);
editor=editor.replace('<div class="fall-editor-subtitle fall-band fall-band-images">Fallbilder</div>','<div class="fall-editor-subtitle fall-band fall-band-images">Fallbilder &amp; Anzeigezeitpunkt</div>');
editor=editor.replace('<label>Bilder des Falls</label><input id="presetImageUpload" type="file" accept="image/jpeg,image/png,image/webp" multiple><div class="helper">Bilder werden direkt in die .vitasimexport-Datei eingebettet und beim Import am Pi hochgeladen.</div>', `<div class="editor-media-uploads"><div class="editor-media-upload"><strong>Vor Beginn · Szenenbilder</strong><small>In der Einsatzbesprechung am Tablet zeigen.</small><label class="editor-upload-action">＋ Szenenbilder hinzufügen<input id="presetImageUpload" type="file" accept="image/jpeg,image/png,image/webp" multiple></label></div><div class="editor-media-upload"><strong>Im Training · Fallbilder</strong><small>Während des Falls bei Bedarf über Befunde öffnen.</small><label class="editor-upload-action">＋ Trainingsbilder hinzufügen<input id="presetTrainingImageUpload" type="file" accept="image/jpeg,image/png,image/webp" multiple></label></div><div class="editor-media-upload"><strong>Befundmedien</strong><small>Nur über einen zugeordneten Befund anzeigen.</small><label class="editor-upload-action">＋ Befundbilder hinzufügen<input id="presetFindingImageUpload" type="file" accept="image/jpeg,image/png,image/webp" multiple></label></div></div><p class="helper">Die Anzeigezeitpunkte können bei jedem Bild geändert werden. Bilder werden nur einmal gespeichert.</p>`);
editor=editor.replace('<label>Sounds des Falls</label><input id="presetSoundUpload" type="file" accept="audio/mpeg,audio/wav,audio/ogg,audio/mp4,audio/aac,.mp3,.wav,.ogg,.m4a,.aac" multiple><div class="helper">Sounds werden direkt in die .vitasimexport-Datei eingebettet.</div>', `<div class="editor-media-upload sound-upload"><strong>Sounds im Training</strong><small>Audiodateien hochladen, benennen und optional mit einem Fallereignis verknüpfen. Die Wiedergabe erfolgt am Steuergerät.</small><label class="editor-upload-action">＋ Sounds hinzufügen<input id="presetSoundUpload" type="file" accept="audio/mpeg,audio/wav,audio/ogg,audio/mp4,audio/aac,.mp3,.wav,.ogg,.m4a,.aac" multiple></label></div><p class="helper">Dateien bis 2 MiB, Fallpaket insgesamt maximal 3 MiB. Automatische Sounds müssen im laufenden Training freigegeben werden.</p>`);
editor=editor.replace(/<div class="offline-toolbar">[\s\S]*?(?=<div id="status")/, `<div class="offline-toolbar cloud-editor-toolbar">
<div class="editor-tool-group"><button type="button" onclick="newCase()">+ Neu</button><button type="button" id="templateToggle" aria-expanded="false" aria-controls="caseTemplates">Fallvorlage</button><details class="editor-file-menu"><summary>Fallimport</summary><div class="editor-menu-items"><button type="button" onclick="document.getElementById('packageOpen').click()">Fallpaket öffnen</button><button type="button" onclick="document.getElementById('jsonOpen').click()">JSON öffnen</button></div></details><input id="packageOpen" type="file" hidden><input id="jsonOpen" type="file" accept="application/json,.json" hidden>
<details class="editor-file-menu"><summary>Exportieren</summary><div class="editor-menu-items"><button type="button" onclick="exportPackage()">Fallpaket exportieren</button><button type="button" onclick="downloadJson()">JSON exportieren</button></div></details><div class="editor-save-actions"><button type="button" id="backToLibrary">Zur Fallbibliothek</button><button type="button" id="saveCloudCase" class="export-action">Fall speichern</button></div></div>
</div>`);
editor=editor.replace(/<\/header>\s*(<div class="offline-toolbar cloud-editor-toolbar">[\s\S]*?)(?=<div id="status")/,'$1</header>');
editor=editor.replace(/<div class="offline-toolbar"><button[^>]+onclick="exportPackage\(\)"[^>]*>[^<]*<\/button><\/div>/,"");
editor=editor.replace('src="${x.data}"','src="${esc(x.data)}"');
editor=editor.replace(/href="\.\/(style\.css|typography-unified\.css)"/g,'href="/training/$1"');
editor=editor.replace('</head>','<link rel="stylesheet" href="/training/training.css"></head>');
if(!editor.includes('id="saveCloudCase"')||editor.includes('navigator.serviceWorker.register')||editor.includes("pin==='0000'"))throw Error("Originaleditor-Integration fehlgeschlagen");
// Port the original online editor's template and automatic-trigger sections, retaining
// the already accepted standalone editor and cloud-specific media upload behavior.
const originalControl=readText(join(source,"control.html"));
const extract=(a,b)=>{const i=originalControl.indexOf(a),j=originalControl.indexOf(b,i);if(i<0||j<=i)throw Error("Online-Falleditor geändert: "+a);return originalControl.slice(i,j);};
const triggerMarkup=extract('    <div class="fall-editor-subtitle fall-band fall-band-triggers">','    <section class="case-ui-config"');
const templateMarkup=`<section id="caseTemplates" hidden><div class="cloud-template-head"><div><h2>Fallvorlage wählen</h2><p>Grundstruktur wählen und anschließend anpassen.</p></div><button type="button" class="cloud-template-apply" onclick="applyFallTemplate()">Vorlage anwenden</button></div><div class="cloud-template-grid" role="group" aria-label="Fallvorlagen">${[['blank','Leer'],['internal','Internistischer Notfall'],['trauma','Trauma'],['pediatric','Pädiatrie'],['resus','Reanimation'],['algorithm','CPR-Training']].map(([key,title])=>`<button type="button" class="cloud-template-tile" data-template="${key}" aria-pressed="${key==='blank'}" onclick="selectCloudTemplate(this)"><strong>${title}</strong></button>`).join('')}</div><select id="fallTemplateSelect" hidden aria-label="Fallvorlage">${['blank','internal','trauma','pediatric','resus','algorithm'].map(key=>`<option value="${key}">${key}</option>`).join('')}</select></section>`;
const templateSource=extract('const FALL_TEMPLATES={','function applyFallTemplate()');
let triggerSource=extract('let editorAutoTriggers=[];','function updateCaseModeUI()');
triggerSource=triggerSource.replace('return measureReactionEventOptions(selected)','return cloudEventOptions(selected)').replace('Date.now()','crypto.randomUUID()').replace('editorAutoTriggers.push({','if(editorAutoTriggers.length>=50){setStatus("Maximal 50 Trigger pro Fall.");return;}editorAutoTriggers.push({').replace("nur einmal auslösen","nur einmal auslösen (sonst bei erneuter Erfüllung)");
editor=editor.replace('<div id="status" class="offline-status" aria-live="polite"></div>','<div id="status" class="offline-status" aria-live="polite"></div>'+templateMarkup);
editor=editor.replace(/<section class="measure-reaction-config">[\s\S]*?<\/section>/,triggerMarkup+'<p class="helper">Reaktion auf Maßnahmen: Maßnahmendokumentation als Triggerbedingung auswählen. Ältere manuelle Reaktionsdaten bleiben im Fall erhalten.</p>');
editor=editor.replace('Verknüpfungen mit Maßnahmenreaktionen bleiben möglich.','Automatische Trigger können es dennoch verwenden.');
editor=editor.replace('GitHub-Pages-fähiger Offline-Falleditor. Neue Fälle starten ohne automatisch angelegte Standardereignisse. Der Export erzeugt eine .vitasimexport-Datei mit eingebetteten Bildern für den Import am Pi.','Szenarientrainings · Fallpakete mit Bildern und Sounds exportierbar. Cloud-Pilot: maximal 3 MiB pro Paket.');
// Keep measures below the event editor and directly above case variants.
const measureCard=editor.match(/<section class="editor-card" id="offlineCaseUiCard">[\s\S]*?<\/section>/)?.[0];
if(!measureCard||!editor.includes('<section class="editor-card" id="offlineVariantsCard">'))throw Error("Falleditor: Maßnahmen oder Varianten fehlen");
const trendChoices='<option value="">Automatisch</option><option value="up">↗ Steigend</option><option value="down">↘ Fallend</option><option value="flat">→ Gleichbleibend</option><option value="none">Ohne Pfeil</option>';
editor=editor.replace(/<label>[^<]*<input id="ueName"[^>]*><\/label>/,'$&<label>Trend der Szenariokachel<select id="ueTrend">'+trendChoices+'</select></label>')
 .replace("function clearEventForm(){","function clearEventForm(){$('ueTrend').value='';")
 .replace("const card=cardForAction(action,d.name);","const card=cardForAction(action,d.name);$('ueTrend').value=d.trend||'';");
const newMeasureForm=`<details id="cloudMeasureCreate" class="cloud-measure-create"><summary id="cloudMeasureSummary">＋ Neue Maßnahme hinzufügen</summary><form id="cloudMeasureForm"><label>Bezeichnung<input id="cloudMeasureName" maxlength="120" required></label><label>Anzeigename der Kachel<input id="cloudDisplayName" list="cloudNameOptions" maxlength="40" placeholder="Kürzel wählen oder eingeben"><datalist id="cloudNameOptions"></datalist></label><label>Gruppe<select id="cloudMeasureGroup" required></select></label><label>Qualifikation<select id="cloudMeasureLevel"><option value="RS">RS</option><option value="NFS">NFS</option><option value="all">Alle</option></select></label><div class="cloud-measure-fields"><div class="cloud-measure-field-head"><strong>Auswahlgruppen</strong><button type="button" class="cloud-measure-secondary" id="cloudMeasureAddField">＋ Gruppe</button></div><div id="cloudMeasureFields"></div></div><div class="cloud-measure-actions"><p id="cloudMeasureStatus" role="status">Änderungen werden im gemeinsamen Katalog gespeichert. Die Fallauswahl wird separat gespeichert.</p><button type="button" class="cloud-measure-secondary" id="cloudMeasureCancel">Abbrechen</button><button type="submit" id="cloudMeasureSave">Maßnahme anlegen</button></div></form></details>`;
const updatedMeasureCard=measureCard.replace('<div id="caseMeasureVisibility" class="case-measure-visibility"></div>','<div id="caseMeasureVisibility" class="case-measure-visibility"></div>'+newMeasureForm);
editor=editor.replace(measureCard,"").replace('<section class="editor-card" id="offlineVariantsCard">',updatedMeasureCard+'\n<section class="editor-card" id="offlineVariantsCard">');
// The catalogue now includes labels provided by editors: always escape option labels.
editor=editor.replace("<label><input type=\"checkbox\" value=\"${id}\" ${!none&&(all||set.has(id))?'checked':''}> ${l}</label>","<div class=\"cloud-measure-tile\"><label><input type=\"checkbox\" value=\"${esc(id)}\" ${!none&&(all||set.has(id))?'checked':''}> <span>${esc(l)}</span></label><button type=\"button\" class=\"cloud-measure-edit\" data-measure-id=\"${esc(id)}\" aria-label=\"Optionen bearbeiten: ${esc(l)}\" title=\"Optionen bearbeiten\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M4 20l4-1 12-12-3-3L5 16zM14 7l3 3\"/></svg></button></div>");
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
editor=editor.replace("first.querySelector('.fall-band-images')?.toggleAttribute('hidden',algo);first.querySelector('.fall-images-window')?.toggleAttribute('hidden',algo);","first.querySelectorAll('.fall-band-images,.fall-images-window').forEach(x=>x.toggleAttribute('hidden',algo));");
editor=editor.replace("['offlineStartCard','offlineEventsCard','offlineVariantsCard']","['offlineEventsCard','offlineVariantsCard']")
 .replace("if(algo&&!$('presetAlgorithmId')?.value)$('presetAlgorithmId').value='reanimation-erwachsene'","const heading=$('offlineStartCard')?.querySelector('.fall-band-start');if(heading)heading.textContent=algo?'Simulationswerte (nach ROSC)':'Ausgangssituation'")
 .replace('<small>Für CPR-Simulationen eignet sich besonders „Reanimation (Erwachsene)“.</small></label>','<p class="cloud-checklist-help">Die Auswahl legt die interaktive Bewertung für den Fall fest. PDF-Dokumente werden getrennt verwaltet.</p><p id="cloudChecklistStatus" role="status"></p></label><div class="cloud-checklist-tools"><details id="cloudChecklistPreview"><summary>Kriterien ansehen</summary><div></div></details><a href="/praxisanleiter/?tab=checklisten" target="_blank" rel="noopener">Übungschecklisten und PDF-Upload ↗</a></div>');

editor=editor.replace("function normalizeDev(d={},fallback=defaultVitals()){return {","function normalizeDev(d={},fallback=defaultVitals()){return {...d,");
editor=editor.replace("developments[k]={description:d.description","developments[k]={...developments[k],description:d.description");
editor=editor.replace("customDevelopments[i]={name:d.name","customDevelopments[i]={...previous,name:d.name");
// Changes in visible event titles / hidden state must survive switching events.
editor=editor.replace("storeEventDraft(previous);currentEventKey=next;","if(previous&&$('ueName').value.trim())persistEvent(previous);else storeEventDraft(previous);currentEventKey=next;");
editor=editor.replace('src="/training/editor.js"></script>','src="/training/editor.js"></script>');
editor=editor.replace(/8\*1024\*1024|12\*1024\*1024/g,'2*1024*1024').replace(/größer als (?:8|12) MB/g,'größer als 2 MiB').replace(/bis (?:8|12) MB/g,'bis 2 MiB je Datei, insgesamt 3 MiB pro Fallpaket');
editor=editor.replace("</head>",'<link rel="stylesheet" href="/training/ux.css"></head>').replace('<script src="/training/shared.js">','<script src="/training/ux-common.js"></script><script src="/training/shared.js">');
editor=editor.replaceAll("description:d.description,duration:d.duration","trend:$('ueTrend').value,description:d.description,duration:d.duration")
 .replace("function autoTriggerMeasureOptions(selected=''){return (caseMeasureCatalog.measures||[]).map","function autoTriggerMeasureOptions(selected=''){return (caseMeasureCatalog.measures||[]).filter(m=>window.rsIsAction(m)||m.label===selected).map");
writeFileSync(join(out,"editor.html"),editor);
console.log("Original-Fallbibliothek und Falleditor erzeugt.");

// Original VitaSim 3.20.44 remote (separate route; pilot remains available).
const remoteFiles=["cpr-ui-v3.20.44.css","smart-training.js","measure-tools.js","assessment-templates.js","js/core/api.js","js/core/store.js","js/remote/state.js","js/remote/actions.js","js/rs-dual.js","js/remote/debriefing.js","js/training-round-shared.js","js/remote/guided-assessment.js"];
for(const f of remoteFiles){mkdirSync(dirname(join(out,f)),{recursive:true});copyFileSync(join(source,f),join(out,f));}
copyFileSync(join(root,"training/remote-cloud.js"),join(out,"remote-cloud.js"));
copyFileSync(join(root,"training/review-model.js"),join(out,"review-model.js"));
copyFileSync(join(root,"training/home.js"),join(out,"home.js"));
let remote=readText(join(source,"remote.html"));
remote=remote.replaceAll(">VitaSim Fernbedienung<",">Szenarientrainings<");
remote=remote.replace(/<script src="\/js\/core\/device-client\.js"><\/script>/,'');
remote=remote.replace(/(src|href)="\/(?!\/)([^"]+\.(?:js|css)(?:\?[^"]*)?)"/g,'$1="/training/$2"');
remote=remote.replace('<body>',`<body class="cloud-remote-locked">
<div id="cloudRemoteGate" role="alert"><h2>Szenarientrainings</h2><p>Anmeldung wird geprüft …</p><button type="button" onclick="location.reload()">Erneut versuchen</button> <a href="/">Zur Anmeldung</a></div>
<script src="/training/review-model.js"></script><script src="/training/remote-cloud.js"></script>`);
remote=remote.replace('</head>',`<style>
#cloudRemoteGate{position:fixed;inset:0;z-index:99999;background:#edf6fb;color:#143e5e;padding:40px;font-family:system-ui}
#cloudRemoteGate[hidden]{display:none!important}.cloud-remote-locked main{visibility:hidden!important}
#prepSection:not([hidden]){display:block!important}#prepSection[hidden]{display:none!important}
#presetSelect:not([hidden]){display:block!important;width:100%;margin-bottom:14px}
#presentCaseBtn,#remoteImageStrip,[data-vital="ecg"],#debriefMonitorBtn{display:none!important}
body.cloud-idle .remote-patient-controls{display:none!important}
.training-ui .live-evaluation{display:none!important}
#cloudReopenReview[hidden]{display:none!important}
.cloud-multiple-instructors .cloud-training-notes,.exam-linked .cloud-training-notes,.exam-linked #guidedSkip,.exam-linked #guidedSummarySkip{display:none!important}
#conn[data-connection=lost],#freeConn[data-connection=lost],.cloud-device-status[data-connection=lost]{color:#a03943!important;background:#fbe9e9!important;border-color:#e0b5b9!important}
#conn[data-connection=lost]::before,.cloud-device-status[data-connection=lost]::before{background:#a03943!important}
body.cloud-connection-lost .remote-patient-controls{opacity:.57}
#cloudRemoteNotice{font-size:13px;color:#49677d;margin:8px 0}
</style></head>`);
remote=remote.replace('id="presetSelect" aria-label="Fall auswählen" hidden','id="presetSelect" aria-label="Fall auswählen"');
remote=remote.replace(/<a class="cockpit-link" href="\/" onclick="return navigateRemoteAway\(event,'\/'\)">[\s\S]*?<\/a>/,'<button class="cockpit-link" type="button" id="cloudReopenReview" hidden>Debriefing öffnen</button>').replace('<span>Zurück</span>','<span>Fallbibliothek</span>');
remote=remote.replace('Vorschau am Monitor','Fallvorschau').replace('Die Fallvorschau ist hier bereits integriert. Die Monitorvorschau ist optional; „Fall starten“ startet Timer und Aufzeichnung direkt.','Fall starten aktiviert die Steuerung und Dokumentation.');
remote=remote.replace('<span>Fallbibliothek</span></a>',`<span>Fallbibliothek</span></a><button class="cockpit-link cloud-training-notes" title="Notizansicht" aria-label="Notizansicht" type="button" onclick="VitaRemoteCloud.goNotes()">Notizansicht</button>`);
writeFileSync(join(out,"remote.html"),remote);
let page=readText(join(source,"js/pages/remote.js")).replaceAll("VitaSim Fernbedienung","Szenarientrainings");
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
change("trainingUi.hidden=!running;prepSection.hidden=running;", "trainingUi.hidden=!running;prepSection.hidden=running;document.querySelector('.live-evaluation').hidden=true;");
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
// Stop archives atomically; reopen the original Pi overlay on this fixed archive.
change("await openDebriefOverlay()","await VitaRemoteCloud.beginReview(VitaRemoteCloud.lastStoppedRun());await openDebriefOverlay()");
// Avoid replacing the scrollable Anamnese on every data refresh. A changed
// case/variant still refreshes the content.
change("setInterval(()=>{if(state.running)loadExtras()},1800);setInterval(()=>{if(state.running)refreshRemoteDashboardData()},2500);","setInterval(()=>{if(state.running)refreshRemoteDashboardData()},2500);");
change("changedPreset=s.selectedPreset!==state.selectedPreset;","changedPreset=s.selectedPreset!==state.selectedPreset||s.noteSessionToken!==state.noteSessionToken||(!state.running&&s.running);");
change("if(changedPreset)loadExtras();render();","if(s.freeSimulationActive){VitaRemoteCloud.goFree();return;}if(changedPreset&&state.running)loadExtras();render();if(state.running)refreshRemoteDashboardData();");
change("replaceRemoteState(s);render();await loadPresets();","if(s.freeSimulationActive){VitaRemoteCloud.goFree();return;}replaceRemoteState(s);render();await loadPresets();");
change("await loadAssessmentSession();}});","await loadAssessmentSession();}}).catch(e=>vitaNotice(e.message,true));");
// Use correct HTTP status for original immediate vital and visibility controls, restore on rejection.
change("await fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({monitorModules:vitalPatch(key,on)})})}catch(e){console.warn(e)}","const r=await fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({monitorModules:vitalPatch(key,on)})});if(!r.ok)throw Error((await r.json()).error);await refreshRemoteActionState()}catch(e){vitaNotice(e.message,true);await refreshRemoteActionState()}");
// Im Übungsmodus auch im laufenden CPR-Training keine Punktehinweise zeigen.
page=page.replace("esc(a.subtitle||'Training: Status direkt in der Checkliste dokumentieren.')",
 "algorithmHasV8()?'Status für PO und GO dokumentieren.':esc(a.subtitle||'Training: Status direkt in der Checkliste dokumentieren.')")
 .replace("'Algorithmustraining: Keine Zusatznotizen und keine separate Abschlussbewertung.'",
 "algorithmHasV8()?'Die Rückmeldungen können in der Nachbesprechung ergänzt werden.':'Algorithmustraining: Keine Zusatznotizen und keine separate Abschlussbewertung.'")
 .replace("algorithmQcpr()?'Die drei QCPR-Kriterien",
 "!exam?(algorithmQcpr()?'Die QCPR-Kriterien sind aktiv.':'Die Qualität der Herzdruckmassage wird ohne QCPR beurteilt.'):algorithmQcpr()?'Die drei QCPR-Kriterien");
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
page=page.replace("label.toLocaleLowerCase('de').includes(q)||g.title", "label.toLocaleLowerCase('de').includes(q)||window.RSMeasureLabels?.matches(label,q)||g.title");
mkdirSync(join(out,"js/pages"),{recursive:true});writeFileSync(join(out,"js/pages/remote.js"),page);
const tileSource=readText(join(root,"training/observation-tiles.js"))+"\n";
writeFileSync(join(out,"notes.js"),tileSource+readText(join(root,"training/notes.js")));
let notesSource=readText(join(source,"js/optional-notes.js"));
notesSource=notesSource.replace("const key='vitasim.personalNotes.v1', metaKey='vitasim.personalNotes.meta.v1';","const suffix='.cloud.room.'+VitaRemoteCloud.room;const key='vitasim.personalNotes.v1'+suffix, metaKey='vitasim.personalNotes.meta.v1'+suffix;").replace("const marksKey='vitasim.trainerObservations.v1', enabledKey='vitasim.trainerNotes.enabled.v1';","const marksKey='vitasim.trainerObservations.v1'+suffix, enabledKey='vitasim.trainerNotes.enabled.v1'+suffix;");
notesSource=notesSource.replace("function saveNote(text){const note=", "async function saveNote(text){try{await VitaRemoteCloud.command({type:'note',text});}catch(e){vitaNotice('Cloud-Notiz nicht gespeichert: '+e.message,true);return false;}const note=");
notesSource=notesSource.replace("if(write(key,[...load(),note].slice(-1000)))renderAll()}","if(write(key,[...load(),note].slice(-1000)))renderAll();return true;}");
notesSource=notesSource.replace("save.onclick=()=>{const text=input.value.trim();if(!text)return;saveNote(text.slice(0,3000));input.value=''}","input.maxLength=500;save.onclick=async()=>{const text=input.value.trim();if(!text)return;save.disabled=true;try{if(await saveNote(text)&&input.value.trim()===text)input.value='';}finally{save.disabled=false;}}");
notesSource=notesSource.replace("Nur auf diesem Gerät","Beobachtungsraster lokal · Zusatznotizen auch im Cloud-Archiv");
// A full-width table per observer instead of an overflowing narrow sidebar.
const summaryStart=notesSource.indexOf('  out.replaceChildren();let count=0;');
const summaryEnd=notesSource.indexOf('\n function renderPopup()',summaryStart);
if(summaryStart<0||summaryEnd<0)throw Error("Original-Beobachtungsübersicht geändert");
notesSource=notesSource.slice(0,summaryStart)+`  out.replaceChildren();
  const review=VitaRemoteCloud.review(),groups=[];
  if(!review||knownToken===review.runId)groups.push({label:'Steuerung · dieses Gerät',rows:observations(),notes:load()});
  for(const observer of review?.observers||[])groups.push({label:observer.label,rows:observer.rows||{},text:observer.text});
  for(const g of groups){
   const entries=Object.entries(g.rows).filter(([,r])=>r.mark||r.comment?.trim());
   if(!entries.length&&!g.text&&!g.notes?.length)continue;
   const section=el('section','tn-review-group');section.append(el('h3','',g.label));
   if(entries.length){
    const wrapper=el('div','tn-review-table-wrap'),table=el('table','tn-review-table'),head=el('thead'),header=el('tr');
    for(const text of ['Bereich','Bewertung','Zeit','Kommentar'])header.append(el('th','',text));
    head.append(header);table.append(head);const tbody=el('tbody');
    for(const [id,title] of [...categories,['RE','Reevaluierung']]){const r=g.rows[id];if(!r||(!r.mark&&!r.comment?.trim()))continue;
     const row=el('tr');row.append(el('th','',title),el('td',r.mark==='yes'?'yes':r.mark==='no'?'no':'unset',r.mark==='yes'?'✓ Durchgeführt':r.mark==='partial'?'Teilweise':r.mark==='no'?'✗ Auffällig':'–'),el('td','tn-review-time',r.time||'–'),el('td','',r.comment||'–'));tbody.append(row);
    }
    table.append(tbody);wrapper.append(table);section.append(wrapper);
   }
   for(const note of g.notes||[]){const row=el('div','tn-summary-free');row.append(el('time','',note.time||'–'),el('span','',note.text||''));section.append(row);}
   if(g.text)section.append(el('p','tn-review-text',g.text));out.append(section);
  }
  if(!out.children.length)out.append(el('p','tn-summary-empty','Noch keine Beobachtungen.'));
 }
`+notesSource.slice(summaryEnd);
notesSource=notesSource.replace("window.addEventListener('storage',","window.addEventListener('vitasim-observers',renderSummary);window.addEventListener('storage',");
remote=remote.replace('<span>Nur dieses Gerät</span>','');
writeFileSync(join(out,"js/optional-notes.js"),tileSource+notesSource);
console.log("Original-Fernbedienung und Cloud-Adapter erzeugt.");

// Original overlay and guided assessment are retained; only storage/navigation are adapted.
let overlayJs=readText(join(source,"js/remote/debriefing.js"));
overlayJs=overlayJs.replace("state.selectedPreset?fetch('/api/preset?id='+encodeURIComponent(state.selectedPreset),{cache:'no-store'}).then(r=>r.json()):Promise.resolve({})","fetch('/api/preset',{cache:'no-store'}).then(r=>r.json())");
overlayJs=overlayJs.replaceAll(".then(r=>r.json())",".then(async r=>{if(!r.ok)throw Error('Debriefing-Daten nicht erreichbar');return r.json()})");
overlayJs=overlayJs.replace("debriefData.session.exercisePurpose=debriefData.session.exercisePurpose||liveDebriefSession.exercisePurpose||sessionStorage.getItem('vitasimExercisePurpose')||'';","window.vitaSkipRsAssessment=false;");
overlayJs=overlayJs.replace("debriefData.session.criticalAssessments={...(liveDebriefSession.criticalAssessments||{}),...(debriefData.session.criticalAssessments||{})};","debriefData.session.criticalAssessments=debriefData.session.criticalAssessments||{};");
overlayJs=overlayJs.replace("debriefData.session.algorithmAssessments={...(liveDebriefSession.algorithmAssessments||{}),...(debriefData.session.algorithmAssessments||{})};","debriefData.session.algorithmAssessments=debriefData.session.algorithmAssessments||{};");
overlayJs=overlayJs.replace("renderDebriefTimeline();debriefBackdrop.hidden=false", "renderDebriefTimeline();debriefStatus.textContent=a.historyTruncated?'Aufzeichnung unvollständig – nur gespeicherter Verlauf.':!a.vitals?.length?'Kein historischer Vitalverlauf vorhanden.':'';debriefBackdrop.hidden=false");
overlayJs=overlayJs.replaceAll("state.caseName||se.caseName","se.caseName").replaceAll("state.caseName||s.caseName","s.caseName");
overlayJs=overlayJs.replace("if(!rows.length)return null;return rows.reduce","if(!rows.length||t>rows.at(-1).t)return null;return rows.reduce");
overlayJs=overlayJs.replace("const raw=debriefData.session.exercisePurpose||liveDebriefSession.exercisePurpose||window.VitaSimState.session.get('vitasimExercisePurpose','')||''","const raw=debriefData.session.exercisePurpose||''");
// The original finish/print path must not navigate away after a failed save.
const saveStart=overlayJs.indexOf("async function saveDebriefAssessment()"),saveEnd=overlayJs.indexOf("function evidenceForCritical",saveStart);
if(saveStart<0||saveEnd<0)throw Error("Debriefing-Speicherfunktion fehlt");
overlayJs=overlayJs.slice(0,saveStart)+`async function saveDebriefAssessment(){try{if(window.RSReview?.dirty()&&!await window.RSReview.save())return false;const r=await fetch('/api/debriefing/session/save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(debriefData.session)});const out=await r.json();if(!r.ok||!out.ok)throw Error(out.error||'Speichern fehlgeschlagen');debriefData.session=out.session;debriefStatus.textContent='Bewertung gespeichert.';return true;}catch(e){debriefStatus.textContent=e.message;vitaNotice(e.message,true);return false;}}\n`+overlayJs.slice(saveEnd);
overlayJs=overlayJs.replace("await saveDebriefAssessment();\n    const host=", "if(!await saveDebriefAssessment())return;\n    const host=");
const finishStart=overlayJs.indexOf("async function finishDebriefFromOverlay()");
if(finishStart<0)throw Error("Debriefing-Abschluss fehlt");
overlayJs=overlayJs.slice(0,finishStart)+`async function finishDebriefFromOverlay(){if((VitaRemoteCloud.examLinked||!window.vitaSkipRsAssessment)&&typeof guidedRsCanFinish==='function'&&!guidedRsCanFinish())return;if(!await saveDebriefAssessment()){const b=document.getElementById('trainingRoundNext');if(b)b.disabled=false;return;}if(VitaRemoteCloud.examLinked){try{await VitaRemoteCloud.finishExam();}catch(e){if(typeof vitaNotice==="function")vitaNotice(e.message,true);const b=document.getElementById("trainingRoundNext");if(b)b.disabled=false;}return;}await window.VitaPresentation?.reset();VitaRemoteCloud.goLibrary();}\n`;
overlayJs=overlayJs.replace("function closeDebriefOverlay(){debriefBackdrop.hidden=true;document.body.style.overflow='';const vo=document.getElementById('debriefVitalsOverlay');if(vo)vo.hidden=true;saveDebriefAssessment()}","async function closeDebriefOverlay(){if(!await saveDebriefAssessment())return;await window.VitaPresentation?.reset();VitaRemoteCloud.endReview();debriefBackdrop.hidden=true;document.body.style.overflow='';const vo=document.getElementById('debriefVitalsOverlay');if(vo)vo.hidden=true;}");
overlayJs=overlayJs.replace("vitaNotice('Debriefing konnte nicht geladen werden.')","VitaRemoteCloud.endReview();debriefBackdrop.hidden=true;document.body.style.overflow='';const retry=document.getElementById('cloudReopenReview');if(retry)retry.hidden=false;vitaNotice('Debriefing konnte nicht geladen werden. Bitte erneut öffnen. Der beendete Fall bleibt gespeichert.',true)");
overlayJs=overlayJs.replace("const isV8=!!remoteAlgorithmPath?.rubricRows?.length;","const remoteAlgorithmPath=VitaRemoteCloud.review()?.caseDefinition?.caseMode==='algorithm'?cloudReviewAlgorithm:null;const isV8=!!remoteAlgorithmPath?.rubricRows?.length;");
overlayJs=overlayJs.replace("const qcpr=typeof algorithmQcpr==='function'&&algorithmQcpr();","const qcpr=!!s.algorithmQcpr;");
overlayJs=overlayJs.replace("const rowMax=(i,r)=>isV8?algorithmRoleMax(i,r):algoMaximum(i);","const rowMax=(i,r)=>{if(!isV8)return algoMaximum(i);const row=remoteAlgorithmPath.rubricRows[i],k=r.toLowerCase(),label=row[k]||'';if(/^QCPR:/.test(label)&&!qcpr||/Herzdruckmassage: (?:korrekte )?Frequenz, Drucktiefe(?: und|,) Entlastung/i.test(label)&&qcpr)return 0;return Number(row[k+'Max']||0)};");
overlayJs=overlayJs.replaceAll("state.cprRoscActive","s.cprRoscActive").replaceAll("state.cprRoscAt","s.cprRoscAt");
overlayJs="let cloudReviewAlgorithm=null;\n"+overlayJs;
overlayJs=overlayJs.replace("debriefData={analysis:a,session:se,catalog:cat,preset,assessmentCatalog};","debriefData={analysis:a,session:se,catalog:cat,preset,assessmentCatalog};cloudReviewAlgorithm=(await fetch('/api/algorithms').then(r=>r.json())).paths.find(x=>x.id===preset.algorithmId)||null;");
overlayJs=overlayJs.replace("const xx=x(e.t);svg+=`<line","const xx=x(e.t),measure=String(e.label||\"\").startsWith(\"DOKUMENTIERT: \");if(measure)svg+=`<circle cx=\"${xx}\" cy=\"${T+3}\" r=\"3\" fill=\"#edb34d\"><title>${esc(fmt(e.t)+\" \u00b7 \"+e.label)}</title></circle>`;svg+=`<line").replace("?'#62b6ff':'#6d8799'","?'#62b6ff':measure?'#edb34d':'#6d8799'").replace("'.95':'.14'","'.95':measure?'.65':'.14'");
writeFileSync(join(out,"js/remote/debriefing.js"),overlayJs);
copyFileSync(join(root,"training/rs-review.js"),join(out,"rs-review.js"));
copyFileSync(join(root,"training/rs-review.css"),join(out,"rs-review.css"));
remote=remote.replace('<span id="remoteDeviceTopPill" class="top-device-state">0 Geräte verbunden</span>','<span id="cloudDeviceStatus" class="top-device-state cloud-device-status" role="status">Gerätestatus wird geladen …</span>');
remote=remote.replace('<div id="remoteAnamSheetBody"></div>','<div id="remoteAnamSheetBody" tabindex="0" aria-label="Patienteninformationen"></div>');
remote=remote.replace('<div id="guidedRsRoleSwitch"></div>','<h3 id="guidedPanelTitle" class="rs-review-heading"></h3><div id="guidedRsRoleSwitch"></div>');
remote=remote.replace('onclick="debriefPrevEvent()">←</button>','onclick="debriefPrevEvent()" aria-label="Vorheriges Ereignis"><svg class="rs-back-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5m7-7-7 7 7 7"/></svg></button>');
remote=remote.replace('<aside id="trainerAssessmentNotes"', '<aside id="practiceMeasures" class="practice-measures" hidden aria-labelledby="practiceMeasuresTitle"><h3 id="practiceMeasuresTitle">Dokumentierte Maßnahmen</h3><div id="practiceMeasuresBody"></div></aside><section id="practiceCpr" aria-label="CPR-Checkliste im Übungsmodus" hidden></section><aside id="trainerAssessmentNotes"');
remote=remote.replace('</head>','<link rel="stylesheet" href="/training/rs-review.css"><link rel="stylesheet" href="/training/simulation-extras.css"></head>').replace('</body>','<script src="/training/rs-review.js"></script><script src="/training/simulation-extras.js"></script></body>');
// Keep the original guided overlay accessible when a stopped run is reopened.
let openScript=`<script>
(()=>{const b=document.getElementById('cloudReopenReview'),id=new URLSearchParams(location.search).get('review');async function open(archiveId){try{await VitaRemoteCloud.beginReview(archiveId);await openDebriefOverlay()}catch(e){vitaNotice(e.message,true)}}b.onclick=()=>open();VitaRemoteCloud.ready.then(s=>{b.hidden=s.phase!=='stopped'||s.freeMode;if(id&&id===s.runId&&s.phase==='stopped')open(id);});setInterval(()=>{try{b.hidden=VitaRemoteCloud.phase()!=="stopped"||VitaRemoteCloud.legacy().freeMode||!!VitaRemoteCloud.review()}catch{}},500)})();
</script>`;
remote=remote.replace('</body>',openScript+monitorScript+'</body>').replace('</head>',monitorControls+'</head>').replace('</span><div class="remote-top-status">',monitorButton+'</span><div class="remote-top-status">');remote=remote.replace('</head>','<link rel="stylesheet" href="/training/ux.css"></head>').replace('<script src="/training/review-model.js">','<script src="/training/ux-common.js"></script><script src="/training/review-model.js">').replace('</body>','<script src="/training/ux-remote.js"></script></body>');writeFileSync(join(out,"remote.html"),remote);

// Phase 6: original standalone printable debrief report, scoped to a saved run.
copyFileSync(join(root,"training/debrief-cloud.js"),join(out,"debrief-cloud.js"));
let report=readText(join(source,"debriefing.html"));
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
report=report.replace('<script src="/training/js/pages/debriefing.js"></script>','<script src="/training/shared.js"></script><script src="/training/review-model.js"></script><script src="/training/debrief-cloud.js"></script><script src="/training/js/pages/debriefing.js"></script>');
if(!report.includes('debrief-cloud.js'))throw Error("Original-Debriefing geändert");
writeFileSync(join(out,"debriefing.html"),report);
let reportJs=readText(join(source,"js/pages/debriefing.js"));
reportJs=reportJs.replace("if(!r.length)return null;return r.reduce","if(!r.length||t>r.at(-1).t)return null;return r.reduce");
reportJs=reportJs.replace('renderTimeline();renderEvents();','renderTimeline();renderEvents();await VitaDebriefCloud.initialize();');
writeFileSync(join(out,"js/pages/debriefing.js"),reportJs);

// Phase 7: original free-simulation controls, using the same authorized room.
let free=readText(join(source,"free-simulation.html")).replace("<h1>Freie Simulation</h1>","<h1>Freies Training</h1>");
free=free.replace(/<script src="\/(?:js\/core\/device-client)\.js"><\/script>/g,"");
free=free.replace(/(src|href)="\/(?!\/)([^"]+\.(?:js|css)(?:\?[^"]*)?)"/g,'$1="/training/$2"');
free=free.replace(/<button class="cockpit-link" type="button" onclick="leaveFreeSimulation\('\/'\)">[\s\S]*?<\/button>/,'').replace('<span>Zurück</span>','<span>Fallbibliothek</span>');
free=free.replace('<body>','<body class="cloud-remote-locked"><div id="cloudRemoteGate" role="alert"><h2>Szenarientrainings</h2><p>Anmeldung wird geprüft …</p><button type="button" onclick="location.reload()">Erneut versuchen</button> <a href="/">Zur Anmeldung</a></div><script src="/training/remote-cloud.js"></script>');
free=free.replace('<span id="freeDeviceTopPill" class="top-device-state" hidden></span>','<span id="cloudDeviceStatus" class="top-device-state cloud-device-status" role="status">Gerätestatus wird geladen …</span>');
free=free.replace('</head>',`<style>#cloudRemoteGate{position:fixed;inset:0;background:#edf6fb;z-index:99999;padding:40px}#cloudRemoteGate[hidden]{display:none!important}.cloud-remote-locked main{visibility:hidden!important}[data-vital="ecg"],#freeDeviceTopPill{display:none!important}#assessmentList,#freeObservationRows{display:none!important}.doc-columns{grid-template-columns:1fr!important}.cloud-multiple-instructors .cloud-training-notes{display:none!important}#cloudFreeNote{margin:6px 0}.cloud-free-status{padding:10px 0;color:#315b77}</style></head>`);
function fchange(old,next){if(!free.includes(old))throw Error("Freie Simulation geändert: "+old.slice(0,70));free=free.replace(old,next);}
fchange("async function startFree(){try{const o=await post('/api/free-simulation/start');","async function startFree(result=null){try{const o=result||await post('/api/free-simulation/start');");
fchange("await startFree();\n}\ninitDocumentation();configureFreeStart();","await startFree(result);\n}\ninitDocumentation();configureFreeStart();");
fchange("if(!o.state.freeDocumentationEnabled){const enabled=await post('/api/free-simulation/documentation',{enabled:true});if(enabled.state)o.state=enabled.state;}","");
fchange("freeNotify(e.message);location.href='/'","freeNotify(e.message)");
fchange("if(showSummary)await window.freeGuidedReview.open(go,elapsed);else location.href=go","if(showSummary){if(document.getElementById('freeReviewOverlay').hidden)await window.freeGuidedReview.open('/training/library.html?room='+VitaRemoteCloud.room+'&view=free',elapsed)}else VitaRemoteCloud.goPilot()");
fchange("if(freeState?.freeSimulationActive){try{await finishFree(target,true)}catch(e){freeNotify(e.message)}}else location.href=target","if(target==='/library.html')VitaRemoteCloud.goLibrary();else VitaRemoteCloud.goPilot()");
fchange("if(state.freeSimulationActive){await startFree();return;}","if(state.freeSimulationActive){await startFree();return;}if(state.running){freeNotify('Ein Szenario läuft bereits in diesem Raum.');VitaRemoteCloud.goPilot();return;}location.replace('/training/library.html?room='+VitaRemoteCloud.room+'&view=free');return;");
fchange("const sig=JSON.stringify([m.state.checklistAssessments||{},m.state.freeDocumentationEntries||[]]);setInputs(m.state);","if(freeState?.freeSimulationActive&&!m.state.freeSimulationActive){if(m.state.freeMode){if(document.getElementById('freeReviewOverlay').hidden)window.freeGuidedReview.open('/training/library.html?room='+VitaRemoteCloud.room+'&view=free',m.state.elapsed);}else VitaRemoteCloud.goPilot();return;}const sig=JSON.stringify([m.state.checklistAssessments||{},m.state.freeDocumentationEntries||[]]);setInputs(m.state);");
fchange("initDocumentation();configureFreeStart();","VitaRemoteCloud.ready.then(async()=>{await initDocumentation();await configureFreeStart()}).catch(e=>freeNotify(e.message));");
// The library is the sole cloud start form. The controller only resumes an active free run.
const freeFormStart=free.indexOf("const freeInitialFields="),freeFormEnd=free.indexOf("VitaRemoteCloud.ready.then(async()=>{await initDocumentation();await configureFreeStart()}",freeFormStart);
if(freeFormStart<0||freeFormEnd<0)throw Error("Freie Startmaske nicht gefunden");
free=free.slice(0,freeFormStart)+`async function configureFreeStart(){
 const state=await fetch('/api/state',{cache:'no-store'}).then(r=>r.json());
 if(state.freeSimulationActive){await startFree();return;}
 if(state.running){VitaRemoteCloud.goLibrary();return;}
 location.replace('/training/library.html?room='+VitaRemoteCloud.room+'&view=free');
}
`+free.slice(freeFormEnd);

fchange('const r=await fetch(\'/api/state\',{method:\'POST\',headers:{\'Content-Type\':\'application/json\'},body:JSON.stringify({monitorModules:patch})});if(r.ok)freeState=await r.json();','const r=await fetch(\'/api/state\',{method:\'POST\',headers:{\'Content-Type\':\'application/json\'},body:JSON.stringify({monitorModules:patch})});if(!r.ok)throw Error((await r.json()).error);freeState=await r.json();');
free=free.replace('<option value="etco2">EtCO₂</option>','<option value="etco2">EtCO₂ (kPa)</option>');
free=free.replace("Steuerung + Bewertung","Steuerung + Dokumentation").replace('glucose:[0,1000,1]','glucose:[0,800,1]');
free=free.replace('<span>Nur dieses Gerät</span>','<span>Beobachtungsraster lokal</span>');
free=free.replace('</textarea></details><button type="button" id="freeObservationClear"','</textarea><button type="button" id="cloudFreeNote">Notiz ins Cloud-Archiv übernehmen</button></details><button type="button" id="freeObservationClear"');
free=free.replace('</body>',`<script>
document.getElementById('cloudFreeNote').onclick=async()=>{const t=document.getElementById('freeObservationText');try{if(!VitaRemoteCloud.legacy().freeSimulationActive)throw Error('Keine freie Simulation aktiv');await VitaRemoteCloud.command({type:'note',text:t.value.trim()});freeNotify('Notiz gespeichert')}catch(e){freeNotify(e.message)}};
setInterval(()=>{if(!VitaRemoteCloud.connected())return;try{const s=VitaRemoteCloud.legacy();if(s.freeSimulationActive){setInputs(s);document.getElementById('docEnabled').checked=!!s.freeDocumentationEnabled;document.getElementById('docPanel').hidden=!s.freeDocumentationEnabled;}else if(freeState?.freeSimulationActive){setInputs(s);if(s.freeMode){if(document.getElementById("freeReviewOverlay").hidden)window.freeGuidedReview.open("/training/library.html?room="+VitaRemoteCloud.room+"&view=free",s.elapsed);}else VitaRemoteCloud.goPilot();}}catch(e){}},250);
let freeAssessmentSig='';setInterval(()=>{if(!freeState?.freeSimulationActive||freeSubModalActionId)return;const s=VitaRemoteCloud.session(),sig=JSON.stringify(s.criticalAssessments);if(sig!==freeAssessmentSig){freeAssessmentSig=sig;assessmentSession=s;renderAssessments();renderDocSummary();}},700);
</script></body>`);
if(!free.includes("remote-cloud.js"))throw Error("Cloud-Startschranke fehlt");
free=free.replace('<span>Fallbibliothek</span></button>',`<span>Fallbibliothek</span></button><button class="cockpit-link cloud-training-notes" type="button" onclick="VitaRemoteCloud.goNotes()">Notizansicht</button>`);
free=free.replace('</body>',monitorScript+'</body>').replace('</head>',monitorControls+'</head>').replace('<span id="cloudDeviceStatus"',monitorButton+'<span id="cloudDeviceStatus"');
writeFileSync(join(out,"free-simulation.html"),free);
let freeObs=readText(join(source,"js/free-observation.js"));
freeObs=freeObs.replace("key='vitasim.trainerObservations.v1',freeKey='vitasim.notesFreeDraft.v1'","key='vitasim.trainerObservations.v1.cloud.free.'+VitaRemoteCloud.room,freeKey='vitasim.notesFreeDraft.v1.cloud.free.'+VitaRemoteCloud.room");
writeFileSync(join(out,"js/free-observation.js"),freeObs);

writeFileSync(join(out,"js/free-guided-review.js"),'window.freeGuidedReview={async open(target){location.href=target||"/training/library.html";}};');

// Both controllers load the same measure tools before their page scripts.
const toolsPath=join(out,"measure-tools.js");
writeFileSync(toolsPath,picker+readText(join(source,"measure-tools.js")).replace("return catalogPromise;","const data=await catalogPromise;return {...data,measures:data.measures.filter(window.rsIsAction)};")+"\n;"+readText(join(root,"training/measure-labels.js")));
