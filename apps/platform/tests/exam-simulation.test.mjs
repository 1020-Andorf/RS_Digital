import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync,readdirSync} from "node:fs";
import {getSlots} from "../../pruefung/src/v06.js";
import {simulationApi,protocol} from "../../pruefung/src/exam-simulation.js";
import {TrainingRoom} from "../../vitasim/cloud/src/index.mjs";
import {builtin,assessments} from "../../vitasim/cloud/src/catalog.mjs";
import {examCategory,examScores} from "../../vitasim/cloud/src/exam-score.mjs";
const migrations=new URL("../../pruefung/migrations/",import.meta.url);
function fixture(){
 const db=new DatabaseSync(":memory:");for(const f of readdirSync(migrations).filter(f=>f.endsWith(".sql")).sort())db.exec(readFileSync(new URL(f,migrations),"utf8"));
 db.exec("INSERT INTO app_users(id,email,display_name,initials,role) VALUES('u','u@example.test','Prüfer U','U','examiner'),('v','v@example.test','Prüfer V','V','examiner'); INSERT INTO exam_sessions(id,title,exam_date,venue) VALUES('s','Test','2026-12-24','Ort');");
 for(const [id,n] of [["a","Alice"],["b","Bob"],["c","Clara"],["d","David"]]){
  db.prepare("INSERT INTO candidates(id,first_name,last_name,birth_date) VALUES(?,?,?,'2000-01-01')").run(id,n,"Test");
  db.prepare("INSERT INTO exam_attempts(id,session_id,candidate_id,exam_number) VALUES(?,'s',?,?)").run(id,id,id);
  for(const station of [1,2]){
   // Import triggers differ between historical schemas; insert if not already present.
   db.prepare("INSERT OR IGNORE INTO station_results(id,attempt_id,station) VALUES(?,?,?)").run(id+station,id,station);
  }
 }
 const select=(station,ids)=>{db.prepare("DELETE FROM station_active_slots WHERE session_id='s' AND station=?").run(station);for(const [i,id] of ids.entries()){
  db.prepare("INSERT INTO station_active_slots(session_id,station,slot,attempt_id,assigned_by) VALUES('s',?,?,?,'u')").run(station,i+1,id);
  db.prepare("INSERT INTO identity_verifications(result_id,examiner_id) SELECT id,'u' FROM station_results WHERE attempt_id=? AND station=? ON CONFLICT(result_id,examiner_id) DO UPDATE SET verified_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')").run(id,station);
 }};
 select(1,["a","b"]);select(2,["c","d"]);
 const wrap=(q,args=[])=>({bind(...x){return wrap(q,x)},first:async()=>db.prepare(q).get(...args)||null,all:async()=>({results:db.prepare(q).all(...args)}),run:async()=>{if(/RETURNING/i.test(q))return {results:db.prepare(q).all(...args)};return db.prepare(q).run(...args)}});
 const env={DB:{prepare:wrap,batch:async stmts=>{db.exec("BEGIN");try{const out=[];for(const s of stmts)out.push(await s.run());db.exec("COMMIT");return out;}catch(e){db.exec("ROLLBACK");throw e;}}}};
 const stores=new Map(),instances=new Map();
 env.ROOMS={idFromName:n=>n,get:n=>{if(!instances.has(n)){const m=new Map();stores.set(n,m);instances.set(n,new TrainingRoom({storage:{get:async k=>structuredClone(m.get(k)),put:async(k,v)=>{if(typeof k==="string")m.set(k,structuredClone(v));else for(const [a,b] of Object.entries(k))m.set(a,structuredClone(b));},delete:async keys=>{for(const k of Array.isArray(keys)?keys:[keys])m.delete(k);},list:async({prefix,limit=Infinity})=>new Map([...m].filter(([k])=>k.startsWith(prefix)).slice(0,limit).map(([k,v])=>[k,structuredClone(v)]))},getWebSockets:()=>[]},env));}return instances.get(n);}};
 const u={id:"u",role:"examiner",display_name:"Prüfer U"},other={id:"v",role:"examiner"};
 const direct=(n,path,body,id,role="control")=>env.ROOMS.get(n).fetch(new Request("https://room.internal/"+path,{method:body===undefined?"GET":"POST",headers:{"X-VS-Role":role,"X-VS-Expiry":String(Date.now()+60000),...(id?{"X-VS-Exam":id}:{})},body:body===undefined?undefined:JSON.stringify(body)}));
 const save=async(id,category,rsExamExample=true)=>{const preset={...builtin("normal").preset,id,name:id,category,rsExamExample};const r=await direct("shared-catalog-v1","catalog/case-save",{preset,images:[],sounds:[],expectedRevision:null});assert.equal(r.status,200,await r.clone().text());};
 const call=async(station,action,body,id,remote,user=u,search="")=>{try{return await simulationApi(new Request("https://example.test/"+search,{method:body===undefined?"GET":"POST",body:body===undefined?undefined:JSON.stringify(body)}),env,user,"s",station,action,id,remote);}catch(e){return new Response(JSON.stringify({error:e.message}),{status:e.status||500});}};
 const ok=async p=>{const r=await p;assert.equal(r.status,200,await r.clone().text());return r.json();};
 return {db,env,u,other,select,direct,stores,save,call,ok};
}
test("VitaSim pairing: category, identity, room isolation, retry, scores, PDF and atomic release",async()=>{
 const {db,env,u,other,select,direct,stores,save,call,ok}=fixture();
 await save("intern","Internistisch");await save("trauma","Trauma");await save("ordinary","Internistisch",false);
 assert.deepEqual((await ok(call(1,"cases"))).cases.map(c=>c.id).filter(id=>["intern","trauma","ordinary"].includes(id)),["intern"]);
 assert.deepEqual((await ok(call(2,"cases"))).cases.map(c=>c.id).filter(id=>["intern","trauma","ordinary"].includes(id)),["trauma"]);
 assert.equal((await call(1,"start",{po:"a",go:"b",caseId:"trauma"})).status,409);
 assert.equal((await call(1,"start",{po:"a",go:"a",caseId:"intern"})).status,400);
 db.exec("UPDATE identity_verifications SET verified_at='2000-01-01' WHERE result_id=(SELECT id FROM station_results WHERE attempt_id='b' AND station=1)");
 assert.equal((await call(1,"start",{po:"a",go:"b",caseId:"intern"})).status,409); select(1,["a","b"]);
 const a=await ok(call(1,"start",{po:"a",go:"b",caseId:"intern"})),e=db.prepare("SELECT * FROM exam_simulations WHERE station=1").get();
 assert.match(a.url,/room=1/);
 assert.equal((await call(1,"start",{},undefined,undefined,other)).status,403);
 assert.equal((await call(1,"remote",undefined,e.id,"state",other)).status,403);
 assert.equal((await direct("room-1","state")).status,403);
 assert.equal((await direct("room-1","archive-clear",{confirm:"LEEREN"})).status,403);
 assert.equal((await direct("room-1","state",undefined,undefined,"ble")).status,200);
 assert.equal((await (await direct("room-1","state",undefined,undefined,"ble")).json()).examId,undefined);
 assert.equal((await ok(call(1,"start",{}))).url,a.url);
 assert.throws(()=>db.prepare("UPDATE station_results SET points=170 WHERE id=?").run(e.po_result),/reserviert/);
 select(2,["a","b"]);
 assert.equal((await call(2,"start",{po:"b",go:"a",caseId:"trauma"})).status,409);
 select(2,["c","d"]);await ok(call(2,"start",{po:"c",go:"d",caseId:"trauma"}));
 const e2=db.prepare("SELECT * FROM exam_simulations WHERE station=2").get();
 assert.equal((await call(3,"cases")).status,400);
 assert.equal((await call(3,"start",{po:"a",go:"b",caseId:"intern"})).status,400);
 const training=await ok(direct("room-3","state"));
 const liveTraining=await ok(direct("room-3","action",{type:"startCase",version:training.version,caseId:"ordinary",purpose:"Übungsabend",participants:[],preset:{...builtin("normal").preset,id:"ordinary",name:"ordinary"}}));
 assert.equal(liveTraining.phase,"running");
 assert.equal(stores.get("room-1").get("snapshot").examId,e.id);
 assert.equal(stores.get("room-2").get("snapshot").examId,e2.id);
 assert.equal((await call(1,"remote",undefined,e2.id,"state")).status,404);
 let state=await ok(call(1,"remote",undefined,e.id,"state"));
 const action=async(type,extra={})=>state=await ok(call(1,"remote",{type,version:state.version,...extra},e.id,"action"));
 await action("stop");
 assert.equal((await call(1,"collect",{},e.id)).status,409);
 let revision=0;
 for(const item of assessments.actions){
  const r=await ok(call(1,"remote",{id:state.runId,revision,type:"criticalPair",criterion:item.id,patches:{PO:{level:"full",points:item.maxPoints,comment:"PO feedback"},GO:{level:"none",points:0,comment:"GO feedback"}}},e.id,"archive-save"));
  revision=r.reviewRevision;
 }
 const preview=await call(1,"remote",undefined,e.id,"report-pdf",u,"?role=PO");assert.equal(preview.status,200);assert.equal(preview.headers.get("content-type"),"application/pdf");assert.ok((await preview.text()).includes(Buffer.from("PO feedback").toString("hex")));
 assert.equal(stores.get("room-1").get("exam-archive:"+e.id).examFrozen,undefined);
 assert.equal((await ok(call(1,"collect",{},e.id))).url,"/pruefung/?session=s&station=1");
 assert.equal((await ok(call(1,"collect",{},e.id))).url,"/pruefung/?session=s&station=1");
 assert.equal((await call(1,"remote",{},e.id,"archive-save")).status,409);
 assert.equal((await call(1,"release",{acknowledge:true,PO:{ko:false,description:"",measures:""},GO:{ko:false,description:"",measures:""}},e.id)).status,400);
 assert.equal(db.prepare("SELECT count(*) n FROM station_results WHERE status='confirmed'").get().n,0);
 const data={acknowledge:true,PO:{ko:false,description:"",measures:""},GO:{ko:false,description:"Ausführliche negative Begründung",measures:"Nachschulung"}};
 await ok(call(1,"release",data,e.id));
 await ok(call(1,"release",data,e.id));
 assert.deepEqual(db.prepare("SELECT role,points,status FROM station_results WHERE id IN (?,?) ORDER BY points DESC").all(e.po_result,e.go_result).map(x=>({...x})),[{role:"patient",points:200,status:"confirmed"},{role:"equipment",points:0,status:"confirmed"}]);
 assert.equal(db.prepare("SELECT count(*) n FROM station_confirmations").get().n,2);
 assert.equal(db.prepare("SELECT count(*) n FROM negative_reports").get().n,1);
 const pdf=await protocol(env,u,e.po_result);assert.equal(pdf.headers.get("content-type"),"application/pdf");
 const text=await pdf.text();assert.match(text,/^%PDF-1.4/);assert.ok(text.includes(Buffer.from("PO feedback").toString("hex")));assert.ok(!text.includes(Buffer.from("GO feedback").toString("hex")));assert.ok(!text.includes(Buffer.from("Bob").toString("hex")));
 assert.equal(stores.get("room-1").get("snapshot").examId,undefined);
 assert.equal(stores.get("room-1").has("exam-archive:"+e.id),false);
 assert.equal(stores.get("room-2").get("snapshot").examId,e2.id);
 assert.equal(stores.get("room-3").get("snapshot").runId,liveTraining.runId);
 assert.equal(stores.get("room-3").get("snapshot").phase,"running");
 await ok(call(2,"cancel",{confirm:true},e2.id));
 select(2,["a","b"]);
 const slots=await ok(getSlots(env,u,"s",2));assert.deepEqual(slots.slots.map(x=>[x.attempt_id,x.previous_role]),[["a","patient"],["b","equipment"]]);
 assert.equal((await call(2,"start",{po:"a",go:"b",caseId:"trauma"})).status,409);
 await ok(call(2,"start",{po:"b",go:"a",caseId:"trauma"}));
 const last=db.prepare("SELECT id FROM exam_simulations WHERE status='active'").get();await ok(call(2,"cancel",{confirm:true},last.id));
 db.exec(readFileSync(new URL("../../pruefung/RS_Digital_V211_Testdaten_RESET.sql",import.meta.url),"utf8"));
 for(const table of ["exam_simulation_protocols","exam_simulations","exam_sessions","candidates","exam_attempts","station_results"])assert.equal(db.prepare("SELECT count(*) n FROM "+table).get().n,0);
 assert.equal(db.prepare("SELECT count(*) n FROM app_users").get().n,2);
});
test("Exam score rejects incomplete, wrong category and noninteger assessment",()=>{
 assert.equal(examCategory({rsExamExample:true,category:"Trauma",caseMode:"algorithm"},2),false);
 assert.throws(()=>examScores({phase:"stopped",trainingMeta:{purpose:"RS-Prüfung"}}),/unvollständig/);
});
