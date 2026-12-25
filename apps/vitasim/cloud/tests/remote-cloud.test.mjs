import test from "node:test";
import assert from "node:assert/strict";
import {createContext,runInContext} from "node:vm";
import {readFileSync} from "node:fs";
import {initial,apply,view} from "../src/state.mjs";
import {updateArchive} from "../src/archive.mjs";
import {builtin,measures,assessments,algorithms} from "../src/catalog.mjs";
const code=readFileSync(new URL("../training/remote-cloud.js",import.meta.url),"utf8");
const step=(s,type,extra={},now=s.at)=>apply(s,{type,version:s.version,...extra},now);
test("Original-Fernbedienung: atomarer Blutdruckverlauf, Ereignisse und Rhythmus",()=>{
 let s=step(initial(100),"start");
 s=step(s,"manual",{values:{systolic:160,diastolic:100},seconds:10});
 assert.equal(s.transitions.systolic.target,160);assert.equal(s.transitions.diastolic.target,100);
 assert.throws(()=>step(s,"manual",{values:{systolic:160,diastolic:210},seconds:0}),/Ungültig/);
 s=step(s,"rhythm",{rhythm:"svt"});assert.equal(s.rhythm,"svt");
 assert.throws(()=>step(s,"rhythm",{rhythm:"invalid"}),/Ungültig/);
 assert.equal(view(s,"ble",100).rhythm,null);
});
test("Original-Dokumentation: Editieren statt doppelt protokollieren",()=>{
 let s=step(initial(100),"start");
 s=step(s,"measure",{id:"blutstillung",comment:"alt",roles:["PO"]});
 s=step(s,"measure",{id:"blutstillung",comment:"neu",roles:["GO"],editLatest:true});
 assert.equal(s.documentation.length,1);assert.equal(s.documentation[0].comment,"neu");
 s=step(s,"measure",{id:"blutstillung",comment:"zweite",roles:[]});
 assert.equal(s.documentation.length,2);
});
test("Cloud-Adapter: echter Zustandsautomat, Raumgrenze, kein Polling und kein Erfolg für fehlende Funktionen",async()=>{
 let s=initial(Date.now()),socket,requests=[],last,timers=[],dropResponse=false;const archives=new Map();
 const elements=new Map(),get=id=>{if(!elements.has(id))elements.set(id,{textContent:"",hidden:false,querySelector:()=>({textContent:""})});return elements.get(id);};
 const location={href:"https://pilot.example/training/remote.html?room=3",origin:"https://pilot.example",search:"?room=3",protocol:"https:"};
 class FakeSocket{constructor(u){assert.equal(u.pathname,"/api/room/3/socket");socket=this;}}
 const ctx={URL,URLSearchParams,Response,structuredClone,performance,location,document:{getElementById:get,body:{classList:{add(){},remove(){},toggle(){}}}},WebSocket:FakeSocket,EventSource:class{},setInterval(){},setTimeout(fn){timers.push(fn);return timers.length;},console,
 fetch:async(path,opts)=>{requests.push(path);assert.match(path,/^\/api\/room\/3\//);const endpoint=path.split("/").at(-1);if(dropResponse&&endpoint==="action"){dropResponse=false;s=apply(s,JSON.parse(opts.body),Date.now());throw new TypeError("Verbindung abgebrochen");}try{
 if(endpoint==="presence")return Response.json({controller:true,count:1});
 if(endpoint==="state")return Response.json(view(s,"control"));
 if(endpoint==="action"){const p=JSON.parse(opts.body);s=apply(s,p,Date.now(),p.type==="load"?builtin(p.caseId).preset:undefined);if(s.phase==="stopped")archives.set(s.runId,structuredClone(s));return Response.json(view(s,"control"));}
 if(endpoint.startsWith("archive?"))return Response.json(archives.get(new URL(path,location.href).searchParams.get("id")));
 if(endpoint==="archive-save"){const p=JSON.parse(opts.body),a=updateArchive(archives.get(p.id),{...p,id:p.criterion});archives.set(p.id,a);return Response.json(a);}
 if(endpoint==="training-catalog")return Response.json({measures,assessments,algorithms});
 if(endpoint.startsWith("case?"))return Response.json(builtin(new URL(path,location.href).searchParams.get("id")));
 throw Error(endpoint);
 }catch(e){return Response.json({error:e.message},{status:e.status||500});}}
 };
 ctx.window=ctx;createContext(ctx);runInContext(readFileSync(new URL("../training/review-model.js",import.meta.url),"utf8"),ctx);runInContext(code,ctx);
 await ctx.VitaRemoteCloud.ready;
 const es=new ctx.EventSource("/events");es.onmessage=e=>{last=JSON.parse(e.data).state;};
 await Promise.resolve();socket.onmessage({data:JSON.stringify({type:"state",data:view(s,"control")})});assert.equal(last.running,false);
 const post=async(path,p={})=>{const r=await ctx.fetch(path,{method:"POST",body:JSON.stringify(p)});assert.equal(r.status,200,JSON.stringify(await r.clone().json()));return r.json();};
 await post("/api/preset/apply",{id:"normal"});
 await post("/api/debriefing/session/save",{trainees:["Test"],traineeRoles:["PO"],exercisePurpose:"Übungsabend"});
 await post("/api/recording/start");
 await post("/api/manual-vital",{key:"bp",primary:160,secondary:100,seconds:10});
 await post("/api/state",{monitorModules:{nibp:true}});
 assert.equal(s.transitions.diastolic.target,100);assert.equal(view(s,"ble").visible.diastolic,true);
 await post("/api/checklist/assessment",{label:"Blutstillung (Druckverband / Tourniquet)",comment:"Test",roles:["PO"]});
 await post("/api/documentation/event",{label:"Marker"});
 assert.equal(s.notes.length,1);
 const count=requests.length;
 for(let i=0;i<20;i++)await ctx.fetch("/api/state");
 assert.equal(requests.length,count);
 assert.equal((await ctx.fetch("/api/monitor/content",{method:"POST",body:"{}"})).status,501);
 await post("/api/training/pause");assert.equal(s.phase,"paused");
 await post("/api/training/pause");assert.equal(s.phase,"running");
 await post("/api/training/end");assert.equal(s.phase,"stopped");
 const id=s.runId;await ctx.VitaRemoteCloud.beginReview(ctx.VitaRemoteCloud.lastStoppedRun());assert.equal(ctx.VitaRemoteCloud.review().runId,id);
 const analysis=await (await ctx.fetch("/api/recording/analysis")).json();assert.ok(analysis.vitals.length);assert.equal(analysis.events.length,2);
 const session=await (await ctx.fetch("/api/debriefing/session")).json();assert.equal(session.exercisePurpose,"Übungsabend");
 await post("/api/debriefing/session/save",{...session,guided:{diagnosisLevel:"full",diagnosisComment:"Test"}});
 assert.equal(archives.get(id).guided.diagnosisComment,"Test");
 const reviewed=await post("/api/debriefing/assessment/patch",{kind:"critical",id:"tra-safety",role:"PO",patch:{level:"full",points:0,comment:"Archivtest",at:123}});
 assert.equal(reviewed.session.criticalAssessments["tra-safety"].comment,"Archivtest");
 assert.equal(s.criticalAssessments["tra-safety"],undefined);
 const bad=await ctx.fetch("/api/recording/start",{method:"POST",body:"{}"});assert.equal(bad.status,409);
 // second instructor changes archive: stale browser cannot overwrite
 archives.set(id,{...archives.get(id),reviewRevision:archives.get(id).reviewRevision+1});
 const conflict=await ctx.fetch("/api/debriefing/assessment/patch",{method:"POST",body:JSON.stringify({kind:"critical",id:"tra-safety",role:"PO",patch:{level:"none"}})});
 assert.equal(conflict.status,409);
 ctx.VitaRemoteCloud.endReview();
 await post("/api/preset/apply",{id:"cpr-rosc-test"});
 await post("/api/debriefing/session/save",{trainees:["A","B"],traineeRoles:["PO","GO"],exercisePurpose:"RS-Prüfung"});
 await post("/api/recording/start");
 const a=await post("/api/debriefing/assessment/patch",{kind:"algorithm",id:"step-0",role:"PO",patch:{poLevel:"full",poPoints:5}});
 assert.equal(a.session.algorithmAssessments["step-0"].poPoints,5);
 await post("/api/algorithm/qcpr",{enabled:true});assert.equal(last.algorithmQcpr,true);
 await post("/api/cpr/rosc");assert.equal(last.cprRoscActive,true);
 assert.equal(last.monitorModules.hr,false);
 await post("/api/state",{monitorModules:{hr:true}});
 assert.equal(view(s,"ble").visible.hr,true);
 await post("/api/training/end");
 const formValues={hr:80,spo2:98,rr:16,systolic:120,diastolic:80,temp:36.8,etco2:35,glucose:100,rhythm:"svt"};
 const invalid=await ctx.fetch("/api/free-simulation/start",{method:"POST",body:JSON.stringify({initialValues:{...formValues,rhythm:"invalid"}})});
 assert.equal(invalid.status,400);assert.equal(s.phase,"stopped");
 const missing=await ctx.fetch("/api/free-simulation/start",{method:"POST",body:JSON.stringify({initialValues:{...formValues,hr:undefined}})});
 assert.equal(missing.status,400);assert.equal(s.phase,"stopped");
 const free=await post("/api/free-simulation/start",{initialValues:formValues});
 assert.equal(s.rhythm,"svt");assert.equal(Object.keys(s.values).length,8);assert.equal(s.values.etco2,35/7.50062);
 const runId=s.runId;await post("/api/free-simulation/start");assert.equal(s.runId,runId);
 assert.equal(free.state.freeSimulationActive,true);assert.ok(s.values.etco2>4&&s.values.etco2<5);
 await post("/api/free-simulation/documentation",{enabled:false});assert.equal(last.freeDocumentationEnabled,false);
 await post("/api/free-simulation/documentation",{enabled:true});
 await post("/api/checklist/assessment",{label:"Blutstillung (Druckverband / Tourniquet)",comment:"freier Test"});
 assert.equal(last.freeDocumentationEntries.length,1);
 await post("/api/free-simulation/pause");assert.equal(last.paused,true);
 await post("/api/free-simulation/end");assert.equal(s.phase,"stopped");
 socket.onclose();const rejected=await ctx.fetch("/api/recording/start",{method:"POST",body:"{}"});assert.equal(rejected.status,503);
 // The server has changed in the meantime. Reconnection loads fresh state before writes.
 const {rhythm,...values}=formValues;s=apply(s,{type:"freeStart",version:s.version,values:{...values,etco2:4.7},rhythm},Date.now());
 assert.equal(ctx.VitaRemoteCloud.connected(),false);
 await timers.shift()();assert.equal(ctx.VitaRemoteCloud.connected(),true);assert.equal(ctx.VitaRemoteCloud.snapshot().runId,s.runId);
 const actionCount=requests.filter(p=>p.endsWith("/action")).length;
 dropResponse=true;await assert.rejects(ctx.VitaRemoteCloud.command({type:"note",text:"Einmalig"}),/Speicherstatus unklar/);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(requests.filter(p=>p.endsWith("/action")).length,actionCount+1);
 assert.equal(s.notes.filter(n=>n.text==="Einmalig").length,1);
});
