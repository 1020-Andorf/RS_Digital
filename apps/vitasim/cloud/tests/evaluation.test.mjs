import test from "node:test";
import assert from "node:assert/strict";
import {initial,apply,view} from "../src/state.mjs";
import {algorithms,assessments} from "../src/catalog.mjs";
import {roleMax} from "../src/evaluation.mjs";
const step=(s,type,extra={},now=s.at)=>apply(s,{type,version:s.version,...extra},now);
const cpr=()=>step(step(initial(100,"cpr-rosc-test"),"setup",{purpose:"RS-Prüfung",participants:[{name:"A",role:"PO"},{name:"B",role:"GO"}]}),"start");
test("Livebewertung erhält getrennte PO-/GO-Rollen, Unterpunkte und Kommentare",()=>{
 let s=step(step(initial(100),"setup",{purpose:"RS-Prüfung"}),"start");
 const a=assessments.actions[0],id=a.id,sub=a.subpoints[0].id;
 s=step(s,"criticalPatch",{role:"PO",id,patch:{level:"full",points:a.maxPoints,subpoints:{[sub]:{level:"partial",comment:"PO"}}}});
 s=step(s,"criticalPatch",{role:"GO",id,patch:{level:"none",subpoints:{[sub]:{level:"none",comment:"GO"}}}});
 s=step(s,"criticalPatch",{role:"PO",id,patch:{subpoints:{[sub]:{comment:"neu"}}}});
 assert.equal(s.roleAssessments.PO[id].subpoints[sub].level,"partial");assert.equal(s.roleAssessments.GO[id].subpoints[sub].comment,"GO");
 assert.equal(s.roleAssessments.PO[id].subpoints[sub].comment,"neu");
 assert.throws(()=>step(s,"criticalPatch",{role:"GO",id,patch:{points:a.maxPoints+1}}),/Ungültige Punkte/);
 assert.throws(()=>step(s,"criticalPatch",{role:"GO",id,patch:{subpoints:{fake:{level:"full"}}}}),/Unbekannter Unterpunkt/);
 for(const role of ["monitor","ble"])assert.equal(view(s,role,100).roleAssessments,undefined);
 s=step(s,"stop");assert.equal(s.roleAssessments.GO[id].level,"none");
});
test("Original-CPR: separate Status, Punkte, Kommentare und gemeinsame Kriterien",()=>{
 let s=cpr();const max=roleMax(s,0,"PO");
 s=step(s,"algorithmPatch",{id:"step-0",patch:{poPoints:max,points:max,goPoints:max,poLevel:"full",goLevel:"full",level:"full",poComment:"gemeinsam",goComment:"gemeinsam",comment:"gemeinsam"}});
 s=step(s,"algorithmPatch",{id:"step-0",patch:{goLevel:"partial",goPoints:1,goComment:"GO"}});
 assert.equal(s.algorithmAssessments["step-0"].poPoints,max);
 assert.equal(s.algorithmAssessments["step-0"].goPoints,1);
 assert.equal(s.algorithmAssessments["step-0"].poComment,"gemeinsam");
 assert.throws(()=>step(s,"algorithmPatch",{id:"step-0",patch:{poPoints:max+1}}),/Ungültige Punkte/);
 assert.equal(view(s,"ble",100).algorithmAssessments,undefined);
 s=step(s,"stop");assert.equal(s.algorithmAssessments["step-0"].goComment,"GO");
});
test("QCPR ist raumweit und inaktive Alternativkriterien können nicht bewertet werden",()=>{
 let s=cpr();const path=algorithms.paths[0];const i=path.rubricRows.findIndex(r=>/^QCPR:/.test(r.po));
 assert.ok(i>=0);assert.equal(roleMax(s,i,"PO"),0);
 assert.throws(()=>step(s,"algorithmPatch",{id:"step-"+i,patch:{poLevel:"full"}}),/nicht aktiv/);
 s=step(s,"algorithmQcpr",{enabled:true});assert.ok(roleMax(s,i,"PO")>0);
 s=step(s,"algorithmPatch",{id:"step-"+i,patch:{poLevel:"full",poPoints:roleMax(s,i,"PO")}});
 assert.equal(s.algorithmQcpr,true);
 assert.equal(view(s,"control",s.at).algorithmQcpr,true);
 assert.equal(view(s,"monitor",s.at).algorithmQcpr,undefined);
});
test("ROSC ist einmalig dokumentiert und schaltet BLE-Werte nicht automatisch frei",()=>{
 let s=cpr();assert.throws(()=>step(s,"visibility",{values:{hr:true}}),/erst nach ROSC/);
 s=step(s,"rosc",{},1100);assert.equal(s.cprRoscAt,1000);
 assert.equal(view(s,"ble",1100).values.hr,null);
 s=step(s,"visibility",{values:{hr:true}});assert.ok(view(s,"ble",1100).values.hr!==null);
 s=step(s,"rosc",{},1200);assert.equal(s.documentation.filter(d=>d.action==="rosc").length,1);assert.equal(s.visible.hr,true);
 assert.throws(()=>step(step(initial(100),"start"),"rosc"),/nur im CPR/);
});
