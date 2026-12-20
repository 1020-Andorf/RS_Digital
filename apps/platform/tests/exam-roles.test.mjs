import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync,readdirSync} from "node:fs";
import {scopedUser,assignUser,unassignUser} from "../../pruefung/src/v18.js";
import {sessions} from "../../pruefung/src/v06.js";
const migrations=new URL("../../pruefung/migrations/",import.meta.url);
test("Persönliche Prüfungsidentität: Zuordnungen je Termin, Rollenwechsel und Entzug",async()=>{
 const db=new DatabaseSync(":memory:");for(const f of readdirSync(migrations).filter(f=>f.endsWith(".sql")).sort())db.exec(readFileSync(new URL(f,migrations),"utf8"));
 db.exec("INSERT INTO app_users(id,email,display_name,initials,role) VALUES('admin','admin@example.test','Admin','A','admin'),('person','person@example.test','Person','P','reader'); INSERT INTO exam_sessions(id,title,exam_date,venue) VALUES('a','Termin A','2026-12-24','Ort'),('b','Termin B','2026-12-25','Ort');");
 const wrap=(query,args=[])=>({bind(...x){return wrap(query,x)},first:async()=>db.prepare(query).get(...args)||null,all:async()=>({results:db.prepare(query).all(...args)}),run:async()=>db.prepare(query).run(...args)});
 const env={DB:{prepare:wrap,batch:async stmts=>{for(const s of stmts)await s.run();}}};
 const admin={id:"admin",role:"admin"},user={id:"person",role:"reader"};
 assert.deepEqual((await (await sessions(env,user)).json()).sessions,[]);
 assert.equal(await scopedUser(env,user,"a"),null);
 assert.equal((await assignUser(env,user,"a",{user_id:"person",function:"examiner"})).status,403);
 for(const [role,expected,permissions] of [["examiner","examiner",[]],["commission","commission",[]],["observer","reader",["question_observer"]],["reader","reader",[]]]){
  assert.equal((await assignUser(env,admin,"a",{user_id:"person",function:role})).status,200);
  const scoped=await scopedUser(env,user,"a");assert.equal(scoped.role,expected);assert.equal(scoped.function,role);assert.deepEqual(scoped.permissions,permissions);assert.equal(scoped.id,user.id);
  assert.equal(await scopedUser(env,user,"b"),null);
  assert.deepEqual((await (await sessions(env,user)).json()).sessions.map(s=>s.id),["a"]);
 }
 assert.equal((await unassignUser(env,admin,"a","person")).status,200);assert.equal(await scopedUser(env,user,"a"),null);
 assert.equal(await scopedUser(env,admin,"b"),admin);
});
