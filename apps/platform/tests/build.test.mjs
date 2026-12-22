import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFileSync,existsSync,readdirSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {join} from "node:path";
const base=fileURLToPath(new URL("../dist/",import.meta.url));
test("Plattform-Build integriert Originalmodule und nur freigegebene Assets",()=>{
 execFileSync(process.execPath,[fileURLToPath(new URL("../prepare.mjs",import.meta.url))]);
 for(const file of ["index.html","verwaltung/index.html","vitasim/index.html","vitasim/tools.html","training/library.html","training/editor.html","training/remote.html","training/free-simulation.html","training/debriefing.html","training/notes.html","wissen/index.html","praxisanleiter/index.html","pruefung/index.html"]){
  const html=readFileSync(join(base,file),"utf8");
  assert.match(html,/rs-platform-nav/);
  assert.match(html,/src="\/rs-dialog.js"/);
  for(const [,path] of html.matchAll(/(?:src|href)="\/([^"?]+)(?:\?[^"]*)?"/g)){
   if(path.startsWith("cdn-cgi/")||["vitasim/","wissen/","pruefung/","praxisanleiter/","verwaltung/","logout","login"].includes(path))continue;
   assert.ok(existsSync(join(base,path)),file+": "+path);
  }
 }
 const home=readFileSync(join(base,"vitasim/index.html"),"utf8");
 assert.match(home,/inputmode="numeric"/);
 assert.match(home,/Trainingsraum betreten/);
 assert.doesNotMatch(home,/masterMenu|scenarioLink|freeLink/);
 const library=readFileSync(join(base,"training/library.html"),"utf8");
 for(const id of ["scenarioTab","examTab","freeSimulation","newCase","archiveToggle","resumeTraining","openNotes","cloudLogout"])assert.match(library,new RegExp('id="'+id+'"'));
 assert.match(readFileSync(join(base,"training/editor.html"),"utf8"),/id="cloudExamExample"/);
 assert.match(readFileSync(join(base,"vitasim/home.js"),"utf8"),/location.replace\("\/training\/library.html\?"/);
 const remote=readFileSync(join(base,"training/remote.html"),"utf8");
 assert.match(remote,/id="cloudReopenReview"/);
 assert.doesNotMatch(remote,/class="cloud-remote-links"|>Startseite<|rs-nav-mark/);
 const portal=readFileSync(join(base,"index.html"),"utf8");
 assert.doesNotMatch(portal,/Dein Ausbildungsportal|Zugang mit Zahlencode|rs-nav-mark|<h2>VitaSim<\/h2><p>/);assert.match(portal,/RS-Ausbildung/);assert.match(portal,/<h2>Szenarientrainings<\/h2>/);assert.doesNotMatch(portal,/class="arrow"/);assert.match(portal,/rs-nav-links/);assert.match(portal,/aria-current="page">Übersicht/);
 assert.match(portal,/id="pruefung"[^>]+data-rs-exam hidden/);

 assert.doesNotMatch(home,/class="card monitor"|id="bleQuickOverlay"/);assert.match(home,/href="\/verwaltung\/" data-rs-admin hidden/);
 assert.match(readFileSync(join(base,"training/remote.html"),"utf8"),/id="debriefBackdrop"/);
 assert.match(readFileSync(join(base,"training/js/pages/remote.js"),"utf8"),/await VitaRemoteCloud.beginReview\(VitaRemoteCloud.lastStoppedRun\(\)\);await openDebriefOverlay/);
 assert.match(readFileSync(join(base,"index.html"),"utf8"),/id="pruefung"[^>]+hidden/);
 assert.match(readFileSync(join(base,"wissen/config.js"),"utf8"),/\/api\/wissen/);
 assert.match(readFileSync(join(base,"wissen/config.js"),"utf8"),/WISSEN_PLATFORM_AUTH = true/);
 const exam=readFileSync(join(base,"pruefung/index.html"),"utf8");assert.match(exam,/data-rs-exam-page/);assert.match(exam,/exam-legacy-header/);
 assert.doesNotMatch(exam,/data-home-tab="users"|id="homeUsers"|id="addUser"/);
 assert.match(exam,/id="assignUser"/);assert.match(exam,/id="saveAssignment"/);
 const admin=readFileSync(join(base,"verwaltung/index.html"),"utf8");
 assert.match(admin,/id="createUser"/);assert.match(admin,/id="users"/);assert.match(admin,/data-rs-admin hidden aria-current="page"/);
 assert.match(readFileSync(join(base,"index.html"),"utf8"),/href="\/verwaltung\/" data-rs-admin hidden/);
 assert.match(readFileSync(join(base,"verwaltung/admin.js"),"utf8"),/api\("\/api\/users"/);
 const examBundle=readFileSync(join(base,"pruefung/app.js"),"utf8");
 assert.doesNotMatch(examBundle,/homeUsers|C\("addUser"\)/);
 assert.match(exam,/<dialog id="sessionDialog"/);assert.match(exam,/<dialog id="catalogDialog"/);
 assert.doesNotMatch(exam,/data-home-tab="(?:sessions|catalog)"/);
 assert.match(exam,/Fragenkatalog aktualisieren/);assert.match(exam,/Neuer Termin/);
 assert.match(examBundle,/sessionDialog/);assert.match(examBundle,/catalogDialog/);assert.match(examBundle,/showModal\(/);
 assert.match(examBundle,/\/api\/users/);assert.match(exam,/pruefung\/platform-theme.css/);
 assert.match(library,/id="freeSetup"/);for(const field of ["hr","spo2","rr","systolic","diastolic","temp","etco2","glucose","rhythm"])assert.match(library,new RegExp('name="'+field+'"'));
 assert.match(readFileSync(join(base,"training/free-simulation.html"),"utf8"),/view=free/);
 for(const name of ["index.html","wissen.html","lehrmeinung.html","administration.html"]){
  const html=readFileSync(join(base,"wissen",name),"utf8");
  assert.doesNotMatch(html,/class="rs-knowledge-subnav"/);assert.match(html,/href="\/wissen\/platform-theme.css"/);
  assert.match(html,/href="\/wissen\/" aria-current="page"/);
 }
 assert.match(readFileSync(join(base,"wissen/academy.js"),"utf8"),/if\(!\$\('\.rs-platform-nav'\)\)root.before/);
 const practice=readFileSync(join(base,"praxisanleiter/index.html"),"utf8");
 assert.match(practice,/data-rs-practice/);assert.match(practice,/<base href="\/wissen\/">/);
 assert.match(practice,/href="\/praxisanleiter\/" aria-current="page"/);assert.doesNotMatch(practice,/class="rs-knowledge-subnav"/);
 assert.match(portal,/id="praxisanleiter" href="\/praxisanleiter\/"/);
 assert.equal(existsSync(join(base,"wissen/praxisanleiter.html")),false);
 const academy=readFileSync(join(base,"wissen/academy.js"),"utf8");assert.doesNotMatch(academy,/OST 1020 - Wissenssammlung/);
 assert.match(academy,/row\.append\(back,title\)/);
 assert.match(academy,/ac-recent-section/);
 const knowledgeTheme=readFileSync(join(base,"wissen/platform-theme.css"),"utf8");
 assert.match(knowledgeTheme,/\.ac-practice-tiles\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
 assert.match(knowledgeTheme,/\.ac-title-row\{display:flex/);
 assert.doesNotMatch(knowledgeTheme,/\.ac-skill-item:nth-child\(even\) summary/);
 const portalTheme=readFileSync(join(base,"style.css"),"utf8");
 assert.match(portalTheme,/\.module h2\{max-width:100%;font-size:clamp\(16px,8cqi,34px\)/);
 assert.doesNotMatch(portalTheme,/\.module(?:\.sim|#praxisanleiter) h2/);
 assert.match(academy,/ac-landing-grid/);assert.match(academy,/ac-practice-tiles/);assert.match(academy,/Ausbildungsfortschritt/);assert.match(academy,/ac-course-manager/);assert.match(academy,/Fixes Datum/);assert.doesNotMatch(academy,/Simulationssoftware/);assert.ok(existsSync(join(base,"wissen/training-progress.mjs")));assert.match(academy,/Skilltraining/);assert.match(academy,/practiceArticle/);assert.doesNotMatch(academy,/href="administration.html"/);assert.match(portal,/Digitale RS Prüfung/);assert.match(exam,/Digitale RS Prüfung/);
 const editor=readFileSync(join(base,"training/editor.html"),"utf8");for(const id of ["backToLibrary","packageOpen","jsonOpen","saveCloudCase"])assert.equal((editor.match(new RegExp('id="'+id+'"',"g"))||[]).length,1);assert.match(editor,/class="editor-file-menu"/);
 assert.match(remote,/training\/notes.html/);
 assert.match(readFileSync(join(base,"training/free-simulation.html"),"utf8"),/training\/notes.html/);
 assert.match(readFileSync(join(base,"training/notes.html"),"utf8"),/Gemeinsamer Verlauf/);

 assert.match(readFileSync(join(base,"training/training.css"),"utf8"),/case-tile-grid\{grid-template-columns:repeat\(auto-fill/);

 assert.doesNotMatch(readdirSync(base).join(" "),/\.dev.vars|pilot-secrets|wrangler/);
 assert.equal(existsSync(join(base,"wissen/worker")),false);
});

test("Cloud-Oberflächen enthalten keine nativen Bestätigungs- oder Eingabedialoge",()=>{
 const visit=dir=>readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?visit(join(dir,e.name)):[join(dir,e.name)]);
 for(const path of visit(base).filter(p=>/\.(js|html)$/.test(p)&&!/pruefung\/app\.js$/.test(p))){
  const s=readFileSync(path,"utf8");
  assert.doesNotMatch(s,/(?<![\w.])(?:window\.)?(?:confirm|prompt)\(/,path);
 }
});
