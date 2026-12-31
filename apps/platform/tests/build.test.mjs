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
  assert.equal(html.includes('id="rs-report-open"'),file==="index.html",file);
  if(file==="pruefung/index.html")assert.doesNotMatch(html,/Testumgebung/);
  assert.equal((html.match(/<footer class="rs-content-disclaimer"/g)||[]).length,file==="index.html"?1:0,file);
  if(file==="index.html")assert.match(html,/<footer class="rs-content-disclaimer" aria-label="Nutzungshinweis"><p>[^<]*ersetzen oder ergänzen weder die geltende Lehrmeinung noch lokale SOPs[^<]*<\/p><\/footer><\/body>/i,file);
  assert.doesNotMatch(html,/<details class="rs-content-disclaimer"/,file);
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
 assert.match(readFileSync(join(base,"vitasim/home.js"),"utf8"),/access.controller\?"library.html":"notes.html"/);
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
 assert.doesNotMatch(academy,/ac-recent-section|Zuletzt geöffnet/);
 const knowledgeTheme=readFileSync(join(base,"wissen/platform-theme.css"),"utf8");
 assert.match(knowledgeTheme,/\.ac-practice-tiles\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
 assert.match(knowledgeTheme,/\.ac-title-row\{display:flex/);
 assert.doesNotMatch(knowledgeTheme,/\.ac-skill-item:nth-child\(even\) summary/);
 const portalTheme=readFileSync(join(base,"style.css"),"utf8");
 assert.match(portalTheme,/\.module h2\{max-width:100%;font-size:clamp\(16px,8cqi,34px\)/);
 assert.doesNotMatch(portalTheme,/\.module(?:\.sim|#praxisanleiter) h2/);
 assert.doesNotMatch(academy,/Zur Detailseite|Literatur verwalten|Literatursammlung|renderLiterature|ac-practice-literature/);
 assert.match(academy,/literatureShelf\(true\)/);
 assert.match(academy,/rsTrainingLiterature/);
 assert.match(academy,/Vitalparameter & Schema/);assert.match(academy,/literatureShelf/);assert.match(academy,/rs-equal/);assert.match(academy,/rsStationChapter/);assert.match(academy,/Ausbildungsfortschritt/);assert.match(academy,/ac-course-manager/);assert.match(academy,/Fixes Datum/);assert.doesNotMatch(academy,/Simulationssoftware/);assert.ok(existsSync(join(base,"wissen/training-progress.mjs")));assert.match(academy,/Skilltraining/);assert.match(academy,/trainingLiterature/);assert.doesNotMatch(academy,/href="administration.html"/);assert.match(portal,/Digitale RS Prüfung/);assert.match(exam,/Digitale RS Prüfung/);
 const editor=readFileSync(join(base,"training/editor.html"),"utf8");for(const id of ["backToLibrary","packageOpen","jsonOpen","saveCloudCase"])assert.equal((editor.match(new RegExp('id="'+id+'"',"g"))||[]).length,1);assert.match(editor,/class="editor-file-menu"/);
 assert.match(remote,/VitaRemoteCloud.goNotes/);
 assert.match(readFileSync(join(base,"training/free-simulation.html"),"utf8"),/VitaRemoteCloud.goNotes/);
 assert.match(readFileSync(join(base,"training/notes.html"),"utf8"),/Beobachtungsraster/);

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

// Exercise the generated review with the real markup's IDs rather than assuming
// the removed Pi assessment panel exists. Missing elements return null just as
// in the browser. The backend is stubbed so no exam data is changed.
test("Cloud-Debriefing rendert RS, CPR und Training ohne alte Bewertungs-Elemente",async()=>{
 const {createContext,runInContext}=await import("node:vm");
 const {assessments,algorithms,measures}=await import("../../vitasim/cloud/src/catalog.mjs");
 const html=readFileSync(join(base,"training/remote.html"),"utf8");
 assert.doesNotMatch(html,/<[^>]*class="[^"]*\bassessment-panel\b[^"]*"/);
 assert.match(html,/<h3 id="guidedPanelTitle"/);
 const nodes=new Map();
 function markup(s){for(const m of s.matchAll(/<[a-z][^>]*\bid="([^"]+)"[^>]*>/gi))if(!nodes.has(m[1]))nodes.set(m[1],element(m[0].includes(" hidden")));}
 function element(hidden=false){
  let contents="";const children=new Map();
  return {hidden,textContent:"",style:{},setAttribute(){},get innerHTML(){return contents;},set innerHTML(s){contents=s;children.clear();markup(s);for(const m of s.matchAll(/data-row="(\d+)"/g))children.set('[data-row="'+m[1]+'"]',element());},querySelector(q){return children.get(q)||null;},querySelectorAll(){return[];}};
 }
 markup(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"").replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,""));
 const get=id=>nodes.get(id)||null,notices=[];
 let session={caseName:"Test",exercisePurpose:"RS-Prüfung",criticalAssessments:{},roleAssessments:{PO:{},GO:{}},guided:{}},preset={caseMode:"scenario"},ended=false,failed=false,finished=false;
 const saves=[];
 const ctx={document:{getElementById:get,querySelector:()=>null,addEventListener(){},body:{style:{}}},addEventListener(){},console:{error(){}},fmt:String,esc:String,state:{},liveDebriefSession:{},vitaNotice:m=>notices.push(m),fetch:async path=>({ok:!failed,json:async()=>structuredClone(path==="/api/recording/analysis"?{duration:30,vitals:[],events:[]}:path==="/api/debriefing/session"?session:path==="/api/measure-catalog"?measures:path==="/api/preset"?preset:path==="/api/assessment-catalog"?assessments:path==="/api/algorithms"?algorithms:{ok:true,session})}),VitaRemoteCloud:{examLinked:false,review:()=>({trainingMeta:{purpose:session.exercisePurpose},documentation:[{type:"measure",elapsedMs:8000,label:"Testmaßnahme",details:["Testoption"],comment:"Notiz"}]}),endReview(){ended=true},goLibrary(){finished=true},async savePair(id,PO,GO){saves.push({id,PO,GO});session.roleAssessments.PO[id]=PO;session.roleAssessments.GO[id]=GO;return {session}}}};
 for(const id of ["debriefBackdrop","debriefMeta","debriefStatus","debriefMonitorBtn"])ctx[id]=get(id);
 ctx.window=ctx;createContext(ctx);
 const scripts=["js/core/utils.js","assessment-templates.js","js/rs-dual.js","js/training-round-shared.js","js/remote/guided-assessment.js","js/remote/debriefing.js","review-model.js","rs-review.js"];
 for(const path of scripts)runInContext(readFileSync(join(base,"training",path),"utf8"),ctx);
 const open=()=>runInContext("openDebriefOverlay()",ctx);
 await open();
 assert.equal(get("debriefBackdrop").hidden,false);
 assert.equal(get("guidedAssessmentPanel").hidden,false);
 assert.equal(get("guidedPanelTitle").textContent,"RS-Prüfung · Gemeinsame Bewertung");assert.equal(get("practiceMeasures").hidden,true);
 assert.equal([...get("guidedAssessmentContent").innerHTML.matchAll(/data-row="/g)].length,assessments.actions.length);
 assert.match(get("guidedAssessmentContent").querySelector('[data-row="0"]').innerHTML,/Unterschiedlich bewerten/);
 assert.equal(runInContext("guidedRsCanFinish()",ctx),false);
 assert.doesNotMatch(get("guidedAssessmentContent").innerHTML,/rsTotal/);
 assert.match(get("debriefTitle").innerHTML,/PO: 0 \/ 200/);
 assert.match(get("debriefTitle").innerHTML,/GO: 0 \/ 200/);
 assert.match(get("debriefTitle").innerHTML,/Offen/);
 const oldMarkup=get("guidedAssessmentContent").innerHTML;
 runInContext("guidedNavigate(1)",ctx);assert.equal(get("guidedAssessmentContent").innerHTML,oldMarkup);
 // The entire main/subpoint row is a cycle button; both roles share the
 // score until the split checkbox explicitly enables separate values.
 const main=get("guidedAssessmentContent").querySelector('[data-row="0"]');
 assert.match(main.innerHTML,/<button[^>]*data-cycle[^>]*data-level="unrated"/);
 assert.doesNotMatch(main.innerHTML,/<select/);
 const points={value:0},row={dataset:{row:"0"}},bank={dataset:{role:"PO"},querySelector:()=>points},badge={textContent:""};
 const button=(field,sub,role="PO")=>{
  const b={dataset:{level:"unrated",label:"Kriterium",field,sub},querySelector:()=>badge,setAttribute(){},closest(q){return q==="[data-cycle]"?b:q==="[data-row]"?row:q==="[data-role]"?{...bank,dataset:{role}}:null;}};return b;
 };
 const goClick=b=>get("guidedAssessmentContent").onclick({target:b});
 const mainButton=button("level");
 for(const [level,score] of [["full",assessments.actions[0].maxPoints],["partial",Math.round(assessments.actions[0].maxPoints/2)],["none",0],["unrated",0],["full",assessments.actions[0].maxPoints]]){
  goClick(mainButton);assert.equal(mainButton.dataset.level,level);assert.equal(points.value,score);
  assert.ok(get("debriefTitle").innerHTML.includes("PO: "+score+" / 200"));
  assert.ok(get("debriefTitle").innerHTML.includes("GO: "+score+" / 200"));
 }
 const subId=assessments.actions[0].subpoints[0].id,subButton=button(undefined,subId);
 goClick(subButton);assert.equal(subButton.dataset.level,"full");
 await get("rsSave").onclick();assert.equal(saves.length,1);assert.equal(saves[0].PO.points,saves[0].GO.points);assert.equal(saves[0].GO.subpoints[subId].level,"full");
 const split={checked:true,matches:q=>q==="[data-split]",closest:()=>row};
 get("guidedAssessmentContent").onchange({target:split});
 const goButton=button("level",undefined,"GO");goButton.dataset.level="full";goClick(goButton);
 assert.ok(get("debriefTitle").innerHTML.includes("GO: "+Math.round(assessments.actions[0].maxPoints/2)+" / 200"));
 assert.match(get("debriefTitle").innerHTML,/Vorl. negativ/);
 await get("rsSave").onclick();assert.equal(saves.length,2);assert.equal(saves[1].PO.points,assessments.actions[0].maxPoints);assert.equal(saves[1].GO.points,Math.round(assessments.actions[0].maxPoints/2));
 // The points-based status uses the same 151/200 threshold as RS Digital.
 const partial=structuredClone(session.roleAssessments);
 const remaining={PO:151,GO:150};
 for(const a of assessments.actions)for(const role of ["PO","GO"]){
  const points=Math.min(remaining[role],a.maxPoints);remaining[role]-=points;
  session.roleAssessments[role][a.id]={level:"full",points};
 }
 await open();assert.match(get("debriefTitle").innerHTML,/PO: 151 \/ 200/);assert.match(get("debriefTitle").innerHTML,/GO: 150 \/ 200/);
 assert.match(get("debriefTitle").innerHTML,/Punkte: positiv/);assert.match(get("debriefTitle").innerHTML,/Punkte: negativ/);
 session.roleAssessments=partial;
 // Older cached markup lacks the heading too; opening still succeeds.
 nodes.delete("guidedPanelTitle");await open();assert.equal(get("guidedAssessmentPanel").hidden,false);
 session.exercisePurpose="Übungsabend";await open();assert.equal(get("practiceMeasures").hidden,false);assert.match(get("practiceMeasuresBody").innerHTML,/Testmaßnahme.*Testoption.*Notiz/);
 assert.equal(get("debriefTitle").textContent,"Debriefing");
 const questions=ctx.VitaSimTrainingRound.questions;
 assert.equal(questions.length,7);
 assert.match(get("guidedAssessmentContent").innerHTML,/Verdachtsdiagnose/);
 assert.match(get("guidedFixedNav").innerHTML,/Feedback überspringen/);
 await get("trainingRoundNext").onclick();assert.match(get("guidedAssessmentContent").innerHTML,/PSA/);
 get("trainingRoundBack").onclick();assert.match(get("guidedAssessmentContent").innerHTML,/Verdachtsdiagnose/);
 runInContext("guidedNavigate(1)",ctx);assert.match(get("guidedAssessmentContent").innerHTML,/PSA/);
 runInContext("guidedNavigate(-1)",ctx);
 for(const q of questions){
  const markup=get("guidedAssessmentContent").innerHTML;
  assert.ok(markup.includes(ctx.VitaSimTrainingRound.escape(q)));
  assert.doesNotMatch(markup,/data-row|data-cpr|data-cycle|type="number"|Punkte/);
  await get("trainingRoundNext").onclick();
 }
 assert.equal(finished,true);
 assert.equal(saves.length,2); // No scoring writes from the ordinary closing round.
 // The same discussion questions must appear after regular CPR training.
 preset={caseMode:"algorithm",algorithmId:algorithms.paths[0].id};
 await open();assert.match(get("guidedAssessmentContent").innerHTML,/Verdachtsdiagnose/);
 assert.doesNotMatch(get("guidedAssessmentContent").innerHTML,/data-cpr/);
 let confirmSkip=false;ctx.RSDialog={choice:async()=>confirmSkip};finished=false;
 await get("trainingRoundSkip").onclick();assert.equal(finished,false);
 confirmSkip=true;await get("trainingRoundSkip").onclick();
 // The in-page confirmation uses the existing async save/finish path.
 await new Promise(resolve=>setImmediate(resolve));assert.equal(finished,true);
 session.exercisePurpose="RS-Prüfung";
 await open();assert.equal(get("practiceMeasures").hidden,true);assert.match(get("guidedAssessmentContent").innerHTML,/data-cpr=/);
 assert.match(get("debriefTitle").innerHTML,/PO: 0 \/ /);assert.match(get("debriefTitle").innerHTML,/GO: 0 \/ /);assert.doesNotMatch(get("guidedAssessmentContent").innerHTML,/rsTotal/);
 assert.deepEqual(notices,[]);
 failed=true;await open();assert.equal(get("debriefBackdrop").hidden,true);assert.equal(get("cloudReopenReview").hidden,false);assert.equal(ended,true);assert.match(notices.at(-1),/erneut öffnen/);
});

test("Kompakte Anamnese behält bei identischer Aktualisierung die Scrollposition",async()=>{
 const {createContext,runInContext}=await import("node:vm");
 const src=readFileSync(join(base,"training/js/pages/remote.js"),"utf8");
 const fn=src.slice(src.indexOf("function renderRemoteAnamnesisSheet()"),src.indexOf("function toggleRemoteAnamnesis("));
 const css=readFileSync(join(base,"training/rs-review.css"),"utf8");
 assert.match(css,/#remoteAnamSheetBody\{[^}]*overflow-y:auto!important/);
 assert.match(css,/#remoteAnamSheet:not\(\[hidden\]\)\{[^}]*flex-direction:column!important/);
 const html=readFileSync(join(base,"training/remote.html"),"utf8");assert.match(html,/id="remoteAnamSheetBody" tabindex="0"/);
 let writes=0,content="";const node={scrollTop:0,set innerHTML(t){content=t;writes++;this.scrollTop=0;}};
 const ctx={document:{getElementById:()=>node},extras:{sample:{S:"Test"}},ANAM_LABELS:{sample:{S:"Symptome"}},esc:String};
 createContext(ctx);runInContext(fn,ctx);runInContext("renderRemoteAnamnesisSheet()",ctx);assert.equal(writes,1);
 node.scrollTop=100;runInContext("renderRemoteAnamnesisSheet()",ctx);assert.equal(writes,1);assert.equal(node.scrollTop,100);
 ctx.extras={sample:{S:"Neuer Fall"}};runInContext("renderRemoteAnamnesisSheet()",ctx);assert.equal(writes,2);assert.match(content,/Neuer Fall/);
});

test("Fixierte Hauptnavigation, kompaktes Kontomenü, Editor und Monitor-Kopplung",()=>{
 const editor=readFileSync(join(base,"training/editor.html"),"utf8");
 const navCss=readFileSync(join(base,"rs-nav.css"),"utf8");
 assert.match(editor,/<body[^>]*data-rs-shell/);
 assert.equal((editor.match(/data-rs-account-toggle/g)||[]).length,1);
 assert.match(editor,/aria-controls="rsAccountMenu"/);
 assert.match(editor,/<div class="rs-account-menu" id="rsAccountMenu">.*data-rs-admin.*data-rs-logout/);
 assert.match(navCss,/body \.rs-platform-nav\{position:sticky!important;top:0/);
 assert.match(navCss,/body \.rs-platform-nav \[hidden\]\{display:none!important\}/);
 const uxCss=readFileSync(join(base,"training/ux.css"),"utf8");
 assert.match(uxCss,/background:transparent!important;box-shadow:none!important;border:0!important/);
 assert.match(uxCss,/top:var\(--rs-nav-height,0px\)!important/);
 for(const name of ["library","remote"]){
  const html=readFileSync(join(base,"training",name+".html"),"utf8");
  assert.match(html,/<button id="presentationOpen"[^>]*aria-label="Raummonitor oder Smart-TV koppeln"[^>]*><svg.*?<span>Monitor koppeln<\/span><\/button>/);
 }
 const academy=readFileSync(join(base,"wissen/academy.js"),"utf8");
 assert.match(academy,/sharedFooter\.append\(foot\)/);
});

test("Heller Raummonitor und Kopplungsdialog, Kontrast der Vitalwerte und expliziter Schwarzbildmodus",()=>{
 const css=readFileSync(join(base,"vitasim/monitor.css"),"utf8");
 const js=readFileSync(join(base,"vitasim/monitor.js"),"utf8");
 const dialog=readFileSync(join(base,"training/presentation-controls.css"),"utf8");
 assert.match(css,/html,body\{[^}]*background:#ffffff;color:#16384d/);
 assert.match(css,/#pairing\{[^}]*background:#ffffff/);
 assert.match(css,/body\.black,body\.black #stage\{background:#000\}/);
 assert.match(dialog,/\.presentation-dialog\{[^}]*background:#fff;color:#173b50/);
 assert.match(dialog,/\.presentation-dialog header\{[^}]*background:#fff;color:#173b50/);
 const luminance=hex=>{const rgb=hex.match(/../g).map(x=>parseInt(x,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];};
 const palette=JSON.parse(js.match(/var colors=(\[[^\]]+\])/)[1]);
 for(const color of [...palette,"#486576","#986514"]){
  const ratio=(luminance("f7fafb")+.05)/(luminance(color.slice(1))+.05);
  assert.ok(ratio>=4.5,color+" Kontrast: "+ratio);
 }
});
