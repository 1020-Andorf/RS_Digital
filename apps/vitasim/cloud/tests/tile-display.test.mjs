import test from "node:test";
import assert from "node:assert/strict";
import {evaluate} from "../src/automation.mjs";
import {Catalogue} from "../src/catalog.mjs";

test("Umbenannte Standardmaßnahme löst bestehende Fallregel weiter aus",async()=>{
 const data=new Map();
 const catalog=new Catalogue({get:key=>data.get(key),put:(key,v)=>data.set(key,v)});
 const first=await catalog.measureCatalog();
 const original=first.measures.find(m=>m.id==="sauerstoffgabe");
 const measure={...original,label:"Oxygenierung",level:original.level||"all",fields:original.fields||[],displayName:"O₂",trend:"up"};
 const saved=await catalog.saveMeasure({revision:first.revision||0,measure});
 const entry=saved.measures.find(m=>m.id===original.id);
 assert.equal(entry.label,"Oxygenierung");
 assert.equal(entry.displayName,"O₂");
 assert.equal(entry.trend,undefined);
 assert.deepEqual(entry.aliases,["Sauerstoffgabe"]);
 const events=[];
 evaluate({phase:"running",elapsedMs:0,measureCatalog:saved,documentation:[{type:"measure",id:entry.id,label:entry.label}],
  caseDefinition:{autoTriggers:[{id:"old",condition:{type:"measure",measure:"Sauerstoffgabe"},action:{event:"better"}}]}},(_,name)=>events.push(name));
 assert.deepEqual(events,["better"]);
 await assert.rejects(catalog.saveMeasure({revision:saved.revision,measure:{...measure,id:"other",label:original.label}}),/vergeben/);
 for(const bad of [{displayName:"X".repeat(41)}]){
  await assert.rejects(catalog.saveMeasure({revision:saved.revision,measure:{...measure,...bad}}),/Anzeigename/);
 }
 const reset=await catalog.saveMeasure({revision:saved.revision,measure:{...measure,displayName:"",trend:""}});
 const after=reset.measures.find(m=>m.id===original.id);
 assert.equal(after.trend,undefined);
 assert.equal(after.displayName,undefined);
});
