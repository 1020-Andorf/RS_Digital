import test from "node:test";
import assert from "node:assert/strict";
import {createContext,runInContext} from "node:vm";
import {readFileSync} from "node:fs";
import {initial,apply} from "../src/state.mjs";
import {updateArchive} from "../src/archive.mjs";
import {assessments,algorithms} from "../src/catalog.mjs";
import {roleMax} from "../src/evaluation.mjs";
const step=(s,type,extra={})=>apply(s,{type,version:s.version,...extra},s.at);
test("Originale geführte Abschlussrunde: sieben Fragen, zurück und Abschluss",async()=>{
 const nodes=new Map();
 const get=id=>{if(!nodes.has(id))nodes.set(id,{innerHTML:"",hidden:true,disabled:false,querySelectorAll:()=>[],scrollIntoView(){}});return nodes.get(id);};
 let done=0;
 const ctx={document:{getElementById:get,querySelector:()=>null,addEventListener(){}},debriefData:{session:{exercisePurpose:"Übungsabend",guided:{}},preset:{}},isRsExam:()=>false,finishDebriefFromOverlay:async()=>{done++;},confirm:()=>true};
 ctx.window=ctx;createContext(ctx);
 for(const path of ["../../app/public/js/training-round-shared.js","../../app/public/js/remote/guided-assessment.js"]){runInContext(readFileSync(new URL(path,import.meta.url),"utf8"),ctx);}
 runInContext("guidedToggle(true)",ctx);
 const questions=ctx.VitaSimTrainingRound.questions;
 assert.equal(questions.length,7);
 assert.match(get("guidedAssessmentContent").innerHTML,/Verdachtsdiagnose/);
 await get("trainingRoundNext").onclick();assert.match(get("guidedAssessmentContent").innerHTML,/PSA/);
 get("trainingRoundBack").onclick();assert.match(get("guidedAssessmentContent").innerHTML,/Verdachtsdiagnose/);
 for(let i=0;i<questions.length;i++){assert.ok(get("guidedAssessmentContent").innerHTML.includes(ctx.VitaSimTrainingRound.escape(questions[i])));await get("trainingRoundNext").onclick();}
 assert.equal(done,1);
});
test("Archiv-Nachbewertung bewahrt PO/GO separat, Diagnose und Reflexion; CAS verhindert Überschreiben",()=>{
 let s=step(initial(100),"setup",{purpose:"RS-Prüfung",participants:[{name:"A",role:"PO"},{name:"B",role:"GO"}]});s=step(s,"start");s=step(s,"stop");
 const criterion=assessments.actions[0],id=criterion.id;
 let a=updateArchive(s,{revision:0,type:"diagnosis",level:"partial",comment:"Begründung"});
 a=updateArchive(a,{revision:1,type:"criticalPatch",id,role:"PO",patch:{level:"full",points:criterion.maxPoints}});
 a=updateArchive(a,{revision:2,type:"criticalPatch",id,role:"GO",patch:{level:"none",points:0}});
 assert.equal(a.roleAssessments.PO[id].points,criterion.maxPoints);assert.equal(a.roleAssessments.GO[id].points,0);assert.equal(a.guided.diagnosisComment,"Begründung");
 assert.throws(()=>updateArchive(a,{revision:2,type:"diagnosis",level:"full",comment:"alt"}),/inzwischen geändert/);
 assert.throws(()=>updateArchive(a,{revision:3,type:"diagnosis",level:"invalid",comment:"falsch"}),/Ungültige Diagnose/);
 assert.equal(s.guided,undefined);
});

test("Gemeinsame Bewertung speichert beide Rollen atomar und verhindert ungültige zweite Hälfte",()=>{
 let s=step(initial(100),"setup",{purpose:"RS-Prüfung",participants:[{name:"A",role:"PO"},{name:"B",role:"GO"}]});s=step(s,"start");s=step(s,"stop");
 const criterion=assessments.actions[0],id=criterion.id,PO={level:"full",points:criterion.maxPoints},GO={level:"partial",points:Math.round(criterion.maxPoints/2)};
 assert.throws(()=>updateArchive(s,{revision:0,type:"criticalPair",id,patches:{PO,GO:{...GO,points:-1}}}),/Ungültige Punkte/);
 assert.equal(s.roleAssessments.PO[id],undefined);
 const a=updateArchive(s,{revision:0,type:"criticalPair",id,patches:{PO,GO}});
 assert.equal(a.reviewRevision,1);assert.equal(a.roleAssessments.PO[id].points,PO.points);assert.equal(a.roleAssessments.GO[id].points,GO.points);
 assert.throws(()=>updateArchive(a,{revision:0,type:"criticalPair",id,patches:{PO,GO}}),/inzwischen geändert/);
});

test("Übungsdebriefing: dokumentierte Maßnahmen in zeitlicher Reihenfolge, Prüfungen unverändert",()=>{
 const ctx={};ctx.window=ctx;createContext(ctx);
 runInContext(readFileSync(new URL("../training/review-model.js",import.meta.url),"utf8"),ctx);
 const archive={trainingMeta:{purpose:"Freies Üben"},documentation:[{type:"measure",elapsedMs:65000,label:"Testmaßnahme",details:["Option 1"],roles:["PO"],comment:"Kommentar"},{type:"note",elapsedMs:10,label:"Keine Maßnahme"},{type:"measure",elapsedMs:6000,label:"Erste Maßnahme"}]};
 const rows=JSON.parse(JSON.stringify(ctx.VitaReviewModel.practiceMeasures(archive)));
 assert.deepEqual(rows.map(x=>[x.time,x.label]),[["00:06","Erste Maßnahme"],["01:05","Testmaßnahme"]]);
 assert.equal(rows[1].details,"Option 1");assert.equal(rows[1].roles,"PO");assert.equal(rows[1].comment,"Kommentar");
 assert.equal(ctx.VitaReviewModel.practiceMeasures({...archive,trainingMeta:{purpose:"RS-Prüfung"}}).length,0);
 assert.equal(ctx.VitaReviewModel.practiceMeasures({...archive,examId:"exam"}).length,0);
});

const reviewScript=file=>readFileSync(new URL("../training/"+file,import.meta.url),"utf8");
test("CPR-Übung wählt für alle Altersgruppen genau die aktiven PO/GO-Kriterien",()=>{
 const ctx={window:{}};runInContext(reviewScript("review-model.js"),createContext(ctx));
 const model=ctx.window.VitaReviewModel;
 const paths=algorithms.paths.filter(p=>p.id.startsWith("reanimation-"));
 assert.equal(paths.length,3);
 for(const path of paths){
  const preset={caseMode:"algorithm",algorithmId:path.id};
  assert.equal(model.isCprPractice(preset,"Freies Üben"),true);
  assert.equal(model.isCprPractice(preset,"RS-Prüfung"),false);
  assert.equal(model.isCprPractice({...preset,caseMode:"scenario"},"Freies Üben"),false);
  for(const algorithmQcpr of [true,false]){
   const session={algorithmQcpr,caseDefinition:preset};
   const actual=model.practiceCprRows(path,session),expected=[];
   path.nodes.forEach((_,i)=>{
    for(const role of ["po","go"])if(roleMax(session,i,role))expected.push(i+role);
   });
   assert.deepEqual(Array.from(actual.flatMap(r=>r.roles.map(v=>r.index+v.key))),expected);
  }
 }
 assert.equal(model.isCprPractice({caseMode:"algorithm",algorithmId:"trauma"},"Freies Üben"),false);
});

test("CPR-Nachbesprechung ohne Punkte übernimmt Status und Kommentare, bleibt optional und speichert getrennt",async()=>{
 const nodes=new Map(),get=id=>{
  if(!nodes.has(id))nodes.set(id,{innerHTML:"",hidden:true,textContent:""});
  return nodes.get(id);
 };
 const path=algorithms.paths.find(x=>x.id==="reanimation-kind");
 const preset={caseMode:"algorithm",algorithmId:path.id};
 let archive={caseDefinition:preset,trainingMeta:{purpose:"Freies Üben"},algorithmAssessments:{"step-0":{goLevel:"partial",poComment:"<vorher>"}}};
 const writes=[];
 const ctx={guidedToggle(){},guidedRsCanFinish:()=>true,printDebriefIntegrated(){},guidedNavigate(){},
  guidedEl:id=>id==="practiceMeasures"?null:get(id),guidedEsc:s=>String(s).replaceAll("<","&lt;"),
  document:{querySelector:()=>null},VitaRemoteCloud:{examLinked:false},isRsExam:()=>false,
  guidedIsAlgorithmCase:()=>true,cloudReviewAlgorithm:path,trainingRoundIndex:0,trainingRoundRender(){},
  fetch:async(url,opts)=>{
   assert.equal(url,"/api/debriefing/assessment/patch");
   const msg=JSON.parse(opts.body);writes.push(msg);
   archive=updateArchive(archive,{...msg,type:"algorithmPatch",revision:archive.reviewRevision??0});
   return Response.json({ok:true,session:ctx.VitaReviewModel.sessionOf(archive)});
  }
 };
 ctx.window=ctx;createContext(ctx);
 runInContext(reviewScript("review-model.js"),ctx);
 ctx.debriefData={preset,session:ctx.VitaReviewModel.sessionOf(archive)};
 runInContext(reviewScript("rs-review.js"),ctx);
 const panel=get("practiceCpr");
 ctx.guidedToggle(true);
 assert.equal(panel.hidden,false);
 assert.match(panel.innerHTML,/data-level="partial"/);
 assert.match(panel.innerHTML,/&lt;vorher>/);
 assert.doesNotMatch(panel.innerHTML,/type="number"|Punkte|data-score/);
 assert.equal(ctx.guidedRsCanFinish(),true);
 const button={dataset:{level:"unrated",label:"PO"},closest:sel=>sel==="[data-cycle]"?button:{dataset:{step:"0",key:"po"}},querySelector:()=>({}),setAttribute(){}};
 panel.onclick({target:button});
 panel.oninput({target:{value:"Rückmeldung",dataset:{field:"comment"},closest:()=>({dataset:{step:"0",key:"go"}})}});
 assert.equal(ctx.RSReview.dirty(),true);
 assert.equal(await get("practiceCprSave").onclick(),true);
 assert.deepEqual(writes,[{kind:"algorithm",id:"step-0",patch:{poLevel:"full",goComment:"Rückmeldung"}}]);
 assert.equal(ctx.RSReview.dirty(),false);
 assert.equal(archive.algorithmAssessments["step-0"].goLevel,"partial");
 ctx.guidedToggle(true);assert.match(panel.innerHTML,/Rückmeldung<\/textarea>/);
 ctx.VitaRemoteCloud.examLinked=true;ctx.guidedToggle(true);assert.equal(panel.hidden,true);
 ctx.VitaRemoteCloud.examLinked=false;ctx.debriefData.preset={};ctx.guidedToggle(true);assert.equal(panel.hidden,true);
});

test("Dokumentation für Säuglings-CPR zeigt Rückmeldungen ohne Punktespalte",async()=>{
 const archive={caseDefinition:{caseMode:"algorithm",algorithmId:"reanimation-saeugling"},
  trainingMeta:{purpose:"Freies Üben"},algorithmQcpr:false,
  algorithmAssessments:{"step-0":{goLevel:"partial",goComment:"Teamabsprache",goPoints:3}}};
 const element=tag=>({tag,children:[],textContent:"",append(...items){this.children.push(...items);},
  replaceChildren(){this.children=[];},before(){},closest(){return this;},querySelector(){return this;},setAttribute(){}});
 const report=element("section"),ctx={URLSearchParams,location:{search:"?id="+"a".repeat(36)},fetch(){},session:{},
  document:{createElement:element,getElementById:id=>id==="criticalAssessment"?report:element(id)},
  VitaCloud:{api:async route=>route==="training-catalog"?{algorithms}:archive}};
 ctx.window=ctx;createContext(ctx);
 for(const script of ["review-model.js","debrief-cloud.js"])runInContext(reviewScript(script),ctx);
 await ctx.VitaDebriefCloud.initialize();
 const text=n=>[n.textContent,...n.children.map(text)].join(" ");
 assert.equal(report.hidden,false);
 assert.match(text(report),/CPR-Checkliste · Üben/);
 assert.match(text(report),/Teilweise Teamabsprache/);
 assert.doesNotMatch(text(report),/Punkte|3 \/ 5|QCPR:/);
});

test("Falleditor wechselt die Vorschau mit der gewählten Checkliste",()=>{
 const source=reviewScript("editor.js");
 const element=()=>({children:[],textContent:"",append(el){this.children.push(el);},replaceChildren(){this.children=[];},get childElementCount(){return this.children.length;}});
 const out=element(),select={value:""},ctx={cloudAlgorithms:algorithms.paths,$:()=>select,
  document:{getElementById:()=>({open:true,querySelector:()=>out}),createElement:element}};
 runInContext(source.slice(source.indexOf("function renderChecklistPreview"),source.indexOf("function prepareCprPreset")),createContext(ctx));
 ctx.renderChecklistPreview();assert.match(out.textContent,/auswählen/);
 for(const p of algorithms.paths.filter(p=>p.rubricRows?.length)){
  select.value=p.id;ctx.renderChecklistPreview();
  const items=out.children.at(-1).children;
  assert.equal(items.length,p.rubricRows.filter(r=>r.poMax||r.goMax).length);
  assert.equal(items[0].children[0].textContent,"PO · "+p.rubricRows[0].po);
 }
});
