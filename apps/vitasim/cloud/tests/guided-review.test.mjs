import test from "node:test";
import assert from "node:assert/strict";
import {createContext,runInContext} from "node:vm";
import {readFileSync} from "node:fs";
import {initial,apply} from "../src/state.mjs";
import {updateArchive} from "../src/archive.mjs";
import {assessments} from "../src/catalog.mjs";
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
