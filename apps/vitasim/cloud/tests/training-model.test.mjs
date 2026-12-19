import test from "node:test";
import assert from "node:assert/strict";
import {initial,apply,view} from "../src/state.mjs";
import {CASES} from "../src/cases.mjs";
import {algorithms} from "../src/catalog.mjs";
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {createContext,runInContext} from "node:vm";
import {fileURLToPath} from "node:url";
const step=(s,type,extra={},now=s.at)=>apply(s,{type,version:s.version,...extra},now);
test("Originale Maßnahmenfilter und einmalige unmittelbare Automatik",()=>{
 const preset={...structuredClone(CASES.normal),measureVisibility:["blutstillung"],autoTriggers:[{id:"a",enabled:true,once:true,delaySec:0,conditions:[{type:"measure",measure:"blutstillung"}],action:{event:"custom:0",note:"Hinweis"}}]};
 let s=step(initial(100,"normal",preset),"start");assert.throws(()=>step(s,"measure",{id:"mils"}),/nicht freigegeben/);
 s=step(s,"measure",{id:"blutstillung"});assert.equal(s.transitions.hr.target,98);assert.equal(s.firedTriggers[0],"a");
 s=step(s,"measure",{id:"blutstillung"});assert.equal(s.documentation.filter(x=>x.label==="Automatik").length,1);
});
test("Originale CPR-Bewertung validiert Punkte pro Rolle",()=>{
 const preset={...CASES.normal,algorithmId:algorithms.paths[0].id};
 let s=step(initial(100,"normal",preset),"start");const max=algorithms.paths[0].rubricRows[0].poMax;
 s=step(s,"algorithmScore",{row:0,role:"PO",points:max});assert.equal(s.algorithmScores["0:PO"].points,max);
 assert.throws(()=>step(s,"algorithmScore",{row:0,role:"PO",points:max+1}),/Ungültige Punkte/);
 assert.equal(view(s,"ble",100).algorithmScores,undefined);
});
test("Original-CSS und Original-Falleditor werden beim Build übernommen, kein Pi-PIN",()=>{
 execFileSync(process.execPath,[fileURLToPath(new URL("../prepare-training.mjs",import.meta.url))]);
 for(const file of ["academy.css","style.css","pin-unified.css","typography-unified.css"])assert.deepEqual(readFileSync(new URL("../public/training/"+file,import.meta.url)),readFileSync(new URL("../../app/public/"+file,import.meta.url)));
 const editor=readFileSync(new URL("../public/training/editor.html",import.meta.url),"utf8");
 assert.match(editor,/function collectPreset/);assert.match(editor,/saveCloudCase/);assert.doesNotMatch(editor,/pin==='0000'|navigator.serviceWorker.register|src="\/js\/core\/device-client/);
 const cards=readFileSync(new URL("../public/training/library-cards.js",import.meta.url),"utf8");assert.match(cards,/case-tile/);assert.match(cards,/VitaCloud.go/);
});

test("Originaleditor und Cloud-Adapter initialisieren, Trigger bleiben beim Speichern erhalten",async()=>{
 const html=readFileSync(new URL("../public/training/editor.html",import.meta.url),"utf8");
 const els=new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(([,id])=>[id,{value:"",style:{},options:[],addEventListener(){},removeEventListener(){},replaceChildren(){},closest(){return null},querySelectorAll(){return[]},querySelector(){return null}}]));
 // VM smoke test: execute the real inline startup script with minimal DOM stubs.
 // This detects initialization errors; it does not replace a real browser test.
 const preset={id:"testfall",name:"Testfall",values:CASES.normal.values,developments:{},customDevelopments:[{name:"Testereignis",docOnly:true,values:CASES.normal.values}],eventCards:[{name:"Testereignis",action:"custom:0",hidden:true}],autoTriggers:[{id:"timer",name:"Testtrigger",enabled:true,once:true,conditions:[{type:"time",seconds:10}],action:{event:"custom:0"}}]};
 const context=createContext({location:{search:"?room=1&id=testfall"},URLSearchParams,Option:class{},CSS:{escape:x=>x},window:{VitaCloud:{authorize:async()=>true,api:async endpoint=>endpoint==="training-catalog"?{measures:{measures:[]},algorithms:{paths:[]}}:{preset,images:[],sounds:[],revision:3}}},document:{getElementById:id=>els.get(id)||null,querySelector:()=>null,querySelectorAll:()=>[]},structuredClone,console});
 const inline=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
 assert.equal(inline.length,1);
 runInContext(inline[0][1],context);
 assert.equal(els.get("status").textContent,"Neuer Fall angelegt.");
 assert.equal(runInContext("typeof MEASURE_REACTION_LABELS",context),"object");
 const adapter=readFileSync(new URL("../public/training/editor.js",import.meta.url),"utf8");
 runInContext(adapter,context);await new Promise(r=>setImmediate(r));
 assert.equal(els.get("offlinePinGate").style.display,"none",els.get("offlinePinStatus").textContent);
 assert.match(els.get("autoTriggerRows").innerHTML,/Testtrigger/);
 const collected=runInContext("collectPreset()",context);
 assert.equal(collected.autoTriggers[0].action.event,"custom:0");
 assert.equal(collected.eventCards[0].hidden,true);

});

test("Original-Remote wird aus VitaSim erzeugt und alle lokalen Skripte und Styles sind vorhanden",async()=>{
 const {Script}=await import("node:vm");
 execFileSync(process.execPath,[fileURLToPath(new URL("../prepare-training.mjs",import.meta.url))]);
 const root=new URL("../public/training/",import.meta.url),h=readFileSync(new URL("remote.html",root),"utf8");
 assert.match(h,/id="vitalsGrid"/);assert.match(h,/id="trainerWorkspace"/);assert.match(h,/id="remoteGradientSeconds"/);assert.doesNotMatch(h,/src="[^"]*device-client\.js"/);
 for(const [,url] of h.matchAll(/(?:src|href)="\/training\/([^"]+)"/g)){const path=url.split("?")[0];const file=readFileSync(new URL(path,root),"utf8");if(path.endsWith(".js"))new Script(file,{filename:path});}
 for(const [,script] of h.matchAll(/<script>([\s\S]*?)<\/script>/g))new Script(script);
});
