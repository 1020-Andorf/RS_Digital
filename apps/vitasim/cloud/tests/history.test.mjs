import test from "node:test";
import assert from "node:assert/strict";
import {initial,apply,view,settleAutomation} from "../src/state.mjs";
import {readFileSync} from "node:fs";
import {createContext,runInContext} from "node:vm";
const step=(s,type,extra={},at=s.at)=>apply(s,{type,version:s.version,...extra},at);
test("Archiv-Verlauf bildet Übergang, Pause und Stopp ohne Polling ab",async()=>{
 let s=step(initial(100),"start");
 s=step(s,"manual",{values:{hr:140},seconds:10},1100);
 s=step(s,"pause",{},6100);s=step(s,"resume",{},16100);
 s=step(s,"stop",{},21100);assert.equal(s.elapsedMs,11000);
 assert.ok(s.vitalHistory.length>=3);assert.equal(view(s,"control").vitalHistory,undefined);assert.equal(view(s,"ble").vitalHistory,undefined);
 const a={...s},id=s.runId;
 const ctx={URLSearchParams,URL,Response,location:{search:"?id="+id,href:"https://test/training/debriefing.html",origin:"https://test"},fetch:async()=>{},VitaCloud:{api:async endpoint=>endpoint.startsWith("archive")?a:{} }};
 ctx.window=ctx;createContext(ctx);runInContext(readFileSync(new URL("../training/review-model.js",import.meta.url),"utf8"),ctx);runInContext(readFileSync(new URL("../training/debrief-cloud.js",import.meta.url),"utf8"),ctx);
 const rows=ctx.VitaDebriefCloud.sample(a);assert.equal(rows.at(-1).hr,140);assert.equal(rows.at(-1).t,11);
 assert.ok(rows.some(x=>x.hr>80&&x.hr<140));
 assert.equal(ctx.VitaDebriefCloud.sample({...a,vitalHistory:undefined}).length,0);
});
test("Automatische Fallereignisse werden ebenfalls erfasst",()=>{
 const s=step(initial(100,"anaphylaxie"),"start");
 const r=settleAutomation(s,12100).state;
 assert.ok(r.vitalHistory.length>1);assert.ok(r.vitalHistory.some(h=>Object.keys(h.transitions).length));
});
