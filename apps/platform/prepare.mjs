// Build private static assets only. Never copy secrets, config, raw data exports or backend code.
import {cpSync,existsSync,mkdirSync,readFileSync,readdirSync,rmSync,writeFileSync,statSync} from "node:fs";
import {join,dirname,basename} from "node:path";
import {fileURLToPath} from "node:url";
import {execFileSync} from "node:child_process";
const root=dirname(fileURLToPath(import.meta.url)),apps=dirname(root),out=join(root,"dist");
execFileSync(process.execPath,[join(apps,"vitasim/cloud/prepare-training.mjs")],{stdio:"inherit"});
rmSync(out,{recursive:true,force:true});mkdirSync(out,{recursive:true});
cpSync(join(root,"public"),out,{recursive:true});
cpSync(join(apps,"wissen/rs-dialog.js"),join(out,"rs-dialog.js"));
const copy=(from,to)=>{mkdirSync(dirname(to),{recursive:true});cpSync(from,to,{recursive:true});};
const nav=(current,file)=>{
 const item=(key,href,label,extra="")=>`<a href="${href}"${extra}${current===key?' aria-current="page"':''}>${label}</a>`;
 return `<nav class="rs-platform-nav" aria-label="RS-Ausbildung"><div class="rs-nav-inner"><a class="rs-nav-brand" href="/"><b>RS-Ausbildung</b></a><div class="rs-nav-links">${item("home","/","Übersicht")}${item("vitasim","/vitasim/","Szenarientrainings")}${item("wissen","/wissen/","Wissen")}${item("praxis","/praxisanleiter/","Ausbildung")}${item("pruefung","/pruefung/","Digitale RS Prüfung"," data-rs-exam hidden")}</div><div class="rs-nav-account"><a href="/login" data-rs-login aria-label="Anmelden" title="Anmelden">Anmelden</a><button type="button" class="rs-account-toggle" data-rs-account-toggle hidden aria-label="Kontomenü öffnen" aria-expanded="false" aria-controls="rsAccountMenu" title="Konto"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2"/></svg></button><div class="rs-account-menu" id="rsAccountMenu"><span data-rs-account hidden></span>${item("admin","/verwaltung/","Verwaltung"," data-rs-admin hidden")}<a href="/logout" data-rs-logout hidden>Abmelden</a></div></div></div></nav>`;
};
const disclaimer="Die Inhalte dieser Plattform dienen ausschließlich der Aus- und Fortbildung sowie der Simulation. Sie ersetzen oder ergänzen weder die geltende Lehrmeinung noch lokale SOPs, Dienstanweisungen oder sonstige lokale Vorgaben. Maßgeblich sind die jeweils freigegebenen Vorgaben der zuständigen Organisation.";
function withNav(file,current,change=x=>x){
 let s=readFileSync(file,"utf8");s=change(s);s=s.replace(/<\/head>/i,'<link rel="stylesheet" href="/rs-nav.css"><script src="/rs-dialog.js"></script><script defer src="/rs-nav.js"></script></head>');s=s.replace(/<body\b[^>]*>/i,x=>x.replace(/>$/, current==="home"?" data-rs-shell data-rs-portal>":" data-rs-shell>")+nav(current,basename(file)));
 if(current==="home")s=s.replace(/<\/body>/i,'<footer class="rs-content-disclaimer" aria-label="Nutzungshinweis"><p>'+disclaimer+'</p></footer></body>');
 writeFileSync(file,s);
}
withNav(join(out,"index.html"),"home");
withNav(join(out,"verwaltung/index.html"),"admin");
const vs=join(apps,"vitasim/cloud/public");
for(const name of ["index.html","app.js","style.css","training-panel.js"])copy(join(vs,name),join(out,"vitasim",name));
copy(join(vs,"training"),join(out,"training"));
// Preserve the diagnostic/archiving pilot underneath the original Pi entry menu.
copy(join(out,"vitasim/index.html"),join(out,"vitasim/tools.html"));
withNav(join(out,"vitasim/tools.html"),"vitasim",s=>s.replace('href="/style.css"','href="/vitasim/style.css"').replace('src="/app.js"','src="/vitasim/app.js"').replace('<label>Rolle<select id="role">','<label hidden>Rolle<select id="role">').replace('<label>Zugangscode<input id="code" type="password" required autocomplete="off"></label>','<label>Zahlencode<input id="code" type="password" inputmode="numeric" pattern="[0-9]{6,8}" maxlength="8" required autocomplete="off"></label>').replace('Diese Vorschau ist ausschließlich für fiktive Simulationsfälle.','Wähle einen Trainingsraum und gib den Zahlencode ein.').replace("VitaSim Cloud – Pilot","Szenarientrainings | RS-Ausbildung").replaceAll(">VitaSim<",">Szenarientrainings<").replace("RS Digital · Cloud-Pilot","RS-Ausbildung · Cloud-Pilot").replace("Original VitaSim-Fernbedienung öffnen","Fernbedienung öffnen").replace("VitaSim Cloud-Pilot · Kernfunktionen","Szenarientrainings · Kernfunktionen"));
for(const name of ["monitor.html","monitor.css","monitor.js"])copy(join(apps,"vitasim/cloud/training",name),join(out,"vitasim",name));
copy(join(apps,"vitasim/cloud/training/entry.html"),join(out,"vitasim/index.html"));
copy(join(apps,"vitasim/cloud/training/entry.css"),join(out,"vitasim/entry.css"));
copy(join(vs,"training/home.js"),join(out,"vitasim/home.js"));
withNav(join(out,"vitasim/index.html"),"vitasim");
for(const name of readdirSync(join(out,"training")).filter(x=>x.endsWith(".html")))withNav(join(out,"training",name),"vitasim",s=>s.replace('href="/library.html"','href="/vitasim/"').replace(/<title>([^<]*)<\/title>/i,(_,t)=>'<title>'+t.replace(/VitaSim/g,'Szenarientrainings')+'</title>'));
// The Pi originals remain unchanged. Adapt their browser dialogs only in the
// integrated cloud output; the event handlers must await the in-page result.
const cloudDialogFiles={
 "editor.html":[["function deleteEvent(){","async function deleteEvent(){"],["function newCase(){","async function newCase(){"]],
 "free-simulation.html":[],
 "js/optional-notes.js":[["function clearNotes(){","async function clearNotes(){"]],
 "js/free-observation.js":[["$('freeObservationClear')?.addEventListener('click',()=>","$('freeObservationClear')?.addEventListener('click',async()=>"]],
 "js/free-guided-review.js":[],
 "js/remote/guided-assessment.js":[["guidedEl('trainingRoundSkip').onclick=()=>","guidedEl('trainingRoundSkip').onclick=async()=>"]],
 "js/remote/debriefing.js":[],
 "js/pages/remote.js":[["function copyAlgorithmScores(","async function copyAlgorithmScores("]]
};
for(const [name,edits] of Object.entries(cloudDialogFiles)){
 const p=join(out,"training",name);let s=readFileSync(p,"utf8");
 for(const [before,after] of edits){if(!s.includes(before))throw Error("Dialog-Anpassung fehlt: "+name+" "+before);s=s.replace(before,after);}
 s=s.replace(/\b(?:window\.)?confirm\(/g,"await window.RSDialog.choice(").replace(/\b(?:window\.)?alert\(/g,"window.RSDialog.notice(");
 writeFileSync(p,s);
}
const w=join(apps,"wissen");
for(const name of readdirSync(w))if(/\.(html|css|js|mjs)$/.test(name)||["assets","data"].includes(name))copy(join(w,name),join(out,"wissen",name));
writeFileSync(join(out,"wissen/config.js"),'window.WISSEN_API_URL = "/api/wissen";\nwindow.WISSEN_PLATFORM_AUTH = true;\n');
copy(join(out,"wissen/praxisanleiter.html"),join(out,"praxisanleiter/index.html"));
rmSync(join(out,"wissen/praxisanleiter.html"));
const pa=join(out,"praxisanleiter/index.html");
writeFileSync(pa,readFileSync(pa,"utf8").replace(/<main[^>]*>/i,x=>x+'<p data-rs-editor hidden><a href="/praxisanleiter/nachweis.html">Digitaler Ausbildungsnachweis →</a></p>'));
withNav(join(out,"praxisanleiter/index.html"),"praxis",s=>s.replace(/<head>/i,'<head><base href="/wissen/">').replace(/<title>[^<]*<\/title>/i,'<title>Ausbildung | RS-Ausbildung</title>').replace(/<\/head>/i,'<link rel="stylesheet" href="/wissen/platform-theme.css"></head>').replace(/<body\b/i,'<body data-rs-knowledge data-rs-practice'));
for(const name of readdirSync(join(out,"wissen")).filter(x=>x.endsWith(".html")))withNav(join(out,"wissen",name),"wissen",s=>s.replace(/<\/head>/i,'<link rel="stylesheet" href="/wissen/platform-theme.css"></head>').replace(/<body\b/i,'<body data-rs-knowledge'));
// Planning lives in the training room.
const trainingLibrary=join(out,"training/library.html");
writeFileSync(trainingLibrary,readFileSync(trainingLibrary,"utf8")
 .replace(/(id="scenarioTab"[^\n]*?<span>)[^<]+/,"$1Übungsbeispiele")
 .replace(/(id="eveningTab"[^\n]*?<span>)[^<]+/,"$1Geplante Übungen"));
const exam=join(apps,"pruefung/public");
for(const name of ["index.html","app.js","style.css","platform-theme.css","questions-media"])copy(join(exam,name),join(out,"pruefung",name));
const examBundle=join(out,"pruefung/app.js");
writeFileSync(examBundle,readFileSync(examBundle,"utf8").replace(String.raw`\u2190 Archiv\xFCbersicht`,`<svg class="rs-back-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5m7-7-7 7 7 7"/></svg> Archivübersicht`));
withNav(join(out,"pruefung/index.html"),"pruefung",s=>s.replace('<body>','<body data-rs-exam-page>').replace('<header>','<header class="exam-legacy-header">').replace('href="/style.css"','href="/pruefung/style.css"><link rel="stylesheet" href="/pruefung/platform-theme.css"').replace('src="/app.js"','src="/pruefung/app.js"').replace('href="/cdn-cgi/access/logout"','href="/logout"'));


for(const page of ["remote.html","free-simulation.html"]){
 const path=join(out,"training",page);
 writeFileSync(path,readFileSync(path,"utf8").replaceAll("📝 ",""));
}
// Bundle into the already allowed asset URLs, including standalone pages.
const theme=readFileSync(join(apps,"platform","design.css"),"utf8");
for(const asset of ["rs-nav.css","verwaltung/admin.css","vitasim/monitor.css"]){
 const path=join(out,asset);
 writeFileSync(path,readFileSync(path,"utf8")+"\n"+theme);
}
const academyPath=join(out,"wissen/academy.js");
writeFileSync(academyPath,readFileSync(academyPath,"utf8")
 .replace("Übungschecklisten, Skills und Ausbildungsliteratur suchen …","Dokumente, Skills, Checklisten …")
 .replace("nav('Literatursammlung','book'","nav('Literatur','book'")
 .replace("Lerninhalte, Literatur und Änderungen suchen …","Wissen durchsuchen …"));
// Platform-only views. Keep the standalone simulator's editor intact.
{
 const asset=name=>join(out,name);
 const load=name=>readFileSync(asset(name),"utf8");
 const save=(name,text)=>writeFileSync(asset(name),text);
 const html=load("training/editor.html");
 const editorJs=load("training/editor.js");
 const form=html.match(/<details id="cloudMeasureCreate"[\s\S]*?<\/details>/)?.[0];
 const editBlock=editorJs.match(/let measureEditId=null[\s\S]*?\n};(?=\s*\(async\(\)=>\{try\{)/)?.[0];
 const actionFilter=editorJs.match(/window\.rsIsAction=.*?;\s*\n/)?.[0];
 if(!form||!editBlock||!actionFilter)throw Error("Maßnahmenverwaltung konnte nicht übernommen werden");
 save("training/editor.html",html.replace(form,"").replace(/<button type="button" class="cloud-measure-edit"[^>]*>.*?<\/button>/g,""));
 save("training/editor.js",editorJs.replace(editBlock,""));
 save("verwaltung/training-tools.html",load("verwaltung/training-tools.html").replace("<!--measure-form-->",form.replace(" Die Fallauswahl wird separat gespeichert.","")));
 const central=editBlock
  .replace(",selected=readOfflineMeasureVisibility()","")
  .replace("vc.api(","api(")
  .replace(/renderOfflineMeasureVisibility\(.*?\);refreshRules\(\);/g,"")
  .replace(" und für diesen Fall ausgewählt. Jetzt den Fall speichern.",".")
  .replace(" Die Fallauswahl separat speichern.","");
 if(/readOfflineMeasureVisibility|refreshRules|renderOfflineMeasureVisibility/.test(central))throw Error("Unerwartete Fallabhängigkeit im Maßnahmenkatalog");
 save("verwaltung/training-tools.js",load("verwaltung/training-tools.js").replace("/*measure-controls*/",()=>actionFilter+central));
 const freeFile="training/free-simulation.html";
 let screen=load(freeFile);
 const processBox=screen.match(/<section class="fg-process"[\s\S]*?<\/section>/)?.[0];
 if(!processBox)throw Error("Status für freies Training fehlt");
 screen=screen.replace(processBox,"").replace('<div id="freeRoleBadge"',processBox+'<div id="freeRoleBadge"')
  .replace('<details><summary>Weitere Notizen</summary>','<label for="freeObservationText">Freie Dokumentation</label>')
  .replace('Notiz ins Cloud-Archiv übernehmen</button></details>','Speichern</button>')
  .replace('<div class="training-controls">','<div class="training-controls"><button type="button" onclick="document.getElementById(\'vitalGrid\').scrollIntoView()">Werte</button><button type="button" onclick="document.getElementById(\'documentationCard\').scrollIntoView()">Maßn.</button><button type="button" onclick="document.getElementById(\'freeObservationRail\').scrollIntoView()">Notizen</button>')
  .replace('■ Training beenden','Ende');
 save(freeFile,screen);
 const observationFile="training/js/free-observation.js";
 const obs=load(observationFile).replace("['EE','EE']","['EE','Erster Eindruck']")
  .replace("v.mark==='no'?'✗':'–'","v.mark==='no'?'✗':v.mark==='partial'?'Teilweise':'–'")
  .replace(/const row=el\('div',undefined,'free-ob-row'\).*?host.append\(row\)/,
    'host.append(window.observationTile(id,title,data[id],220,changes=>{data[id]={...(data[id]||{}),...changes};save();summary()}))');
 save(observationFile,readFileSync(join(apps,"vitasim/cloud/training/observation-tiles.js"),"utf8")+"\n;"+obs);
}
console.log("Plattform-Assets erzeugt: Portal, VitaSim, Wissen und Prüfung");
