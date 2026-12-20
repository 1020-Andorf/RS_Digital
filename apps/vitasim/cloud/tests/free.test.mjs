import test from "node:test";
import assert from "node:assert/strict";
import {initial,apply,view,LIMIT_MS} from "../src/state.mjs";
import {execFileSync} from "node:child_process";
import {readFileSync,existsSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {Script} from "node:vm";
const step=(s,type,extra={},at=s.at)=>apply(s,{type,version:s.version,...extra},at);
const startValues={hr:80,spo2:98,rr:16,systolic:120,diastolic:80,temp:36.8,etco2:35/7.50062,glucose:100};
test("Freie Simulation atomar starten, Raumgrenzen, Doku, Pause und Archivdaten",()=>{
 let s=step(initial(100),"freeStart",{values:startValues});assert.equal(s.freeMode,true);assert.equal(s.caseId,"free-simulation");assert.equal(s.phase,"running");
 assert.deepEqual(s.values,startValues);assert.ok(Object.values(s.visible).every(v=>!v));assert.equal(view(s,"ble",100).values.hr,null);
 assert.throws(()=>step(s,"freeStart",{values:startValues}),/zuerst beenden/);
 assert.throws(()=>step(s,"load",{caseId:"normal"}),/zuerst beenden/);
 s=step(s,"visibility",{values:{hr:true}});assert.equal(view(s,"ble",100).values.hr,80);
 s=step(s,"freeDocumentation",{enabled:false});assert.throws(()=>step(s,"measure",{id:"blutstillung"}),/deaktiviert/);
 s=step(s,"freeDocumentation",{enabled:true});s=step(s,"measure",{id:"blutstillung"});s=step(s,"note",{text:"Test"});s=step(s,"pause",{},1100);s=step(s,"resume",{},5100);s=step(s,"stop",{},6100);
 assert.equal(s.elapsedMs,2000);assert.equal(s.documentation.length,1);assert.equal(s.notes.length,1);assert.ok(s.vitalHistory.length);
 assert.throws(()=>step(initial(100),"freeStart",{values:{...startValues,diastolic:121}}),/Startblutdruck/);
 assert.equal(view(step(initial(100),"freeStart",{values:startValues}),"control",100+LIMIT_MS).phase,"stopped");
});
test("Originale freie Oberfläche und Debriefing: Skriptsyntax und sämtliche lokalen Assets",()=>{
 const base=fileURLToPath(new URL("../public/training/",import.meta.url));
 execFileSync(process.execPath,[fileURLToPath(new URL("../prepare-training.mjs",import.meta.url))]);
 for(const file of ["free-simulation.html","debriefing.html"]){
  const html=readFileSync(base+file,"utf8");
  for(const [,path] of html.matchAll(/(?:src|href)="\/training\/([^"?]+)(?:\?[^"]*)?"/g))assert.ok(existsSync(base+path),path);
  for(const [,script] of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new Script(script);
  assert.doesNotMatch(html,/src="\/training\/js\/core\/device-client/);
 }
 const free=readFileSync(base+"free-simulation.html","utf8");
 assert.doesNotMatch(free,/id="freeStartForm"/);assert.match(free,/view=free/);assert.match(free,/if\(state.freeSimulationActive\)\{await startFree\(\);return;\}/);assert.match(free,/const o=result\|\|await post/);assert.match(free,/window.freeGuidedReview.open/);assert.match(free,/js\/free-guided-review\.js/);assert.match(free,/id="cloudFreeNote"/);
});


test("Freistart akzeptiert den Rhythmus getrennt und prüft weiter alle acht Vitalwerte",()=>{
 const base=initial(100);
 const s=step(base,"freeStart",{values:startValues,rhythm:"vf"});assert.equal(s.rhythm,"vf");assert.equal(s.caseDefinition.rhythm,"vf");
 assert.throws(()=>step(base,"freeStart",{values:startValues,rhythm:"invalid"}),/Ungültiger Rhythmus/);
 assert.throws(()=>step(base,"freeStart",{values:{...startValues,rhythm:"sinus"}}),/Alle Startwerte/);
});
