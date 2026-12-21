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

test("Zentrale Benutzerverwaltung nutzt die vorhandenen Konten, Zuteilungen und Auditdaten",async()=>{
 const {listUsers,saveUser,updateUserInitials,setUserActive,setPermanentAdmin,deleteUser}=await import("../../pruefung/src/v07.js");
 const db=new DatabaseSync(":memory:");for(const f of readdirSync(migrations).filter(f=>f.endsWith(".sql")).sort())db.exec(readFileSync(new URL(f,migrations),"utf8"));
 db.exec("INSERT INTO app_users(id,email,display_name,initials,role) VALUES('admin','admin@example.test','Admin','A','admin'); INSERT INTO exam_sessions(id,title,exam_date,venue) VALUES('a','Termin A','2026-12-24','Ort');");
 const wrap=(query,args=[])=>({bind(...x){return wrap(query,x)},first:async()=>db.prepare(query).get(...args)||null,all:async()=>({results:db.prepare(query).all(...args)}),run:async()=>db.prepare(query).run(...args)});
 const env={DB:{prepare:wrap,batch:async stmts=>{for(const s of stmts)await s.run();}}};
 const admin={id:"admin",role:"admin"},standard={id:"other",role:"reader"};
 const data={email:"Person@Example.test",display_name:"Person",initials:"P"};
 assert.equal((await saveUser(env,standard,data)).status,403);
 assert.equal((await listUsers(env,standard)).status,403);
 assert.equal((await saveUser(env,admin,data)).status,201);
 const person=(await (await listUsers(env,admin)).json()).users.find(x=>x.email==="person@example.test");
 assert.equal(person.role,"reader");assert.equal(person.active,1);
 assert.equal((await assignUser(env,admin,"a",{user_id:person.id,function:"examiner"})).status,200);
 assert.equal((await updateUserInitials(env,admin,person.id,{initials:"PP"})).status,200);
 assert.equal((await setUserActive(env,admin,person.id,{active:false})).status,200);
 assert.equal((await setUserActive(env,admin,person.id,{active:true})).status,200);
 assert.equal((await setPermanentAdmin(env,admin,person.id,{enabled:true,confirm:"ADMIN FREIGEBEN"})).status,200);
 assert.equal((await setPermanentAdmin(env,admin,person.id,{enabled:false,confirm:"ADMIN ENTZIEHEN"})).status,200);
 assert.equal((await setUserActive(env,admin,admin.id,{active:false})).status,400);
 assert.equal((await deleteUser(env,admin,admin.id,{confirm:"BENUTZER LÖSCHEN"})).status,409);
 assert.equal(db.prepare("SELECT function FROM exam_user_assignments WHERE user_id=?").get(person.id).function,"examiner");
 assert.equal((await deleteUser(env,admin,person.id,{confirm:"BENUTZER LÖSCHEN"})).status,200);
 assert.equal(db.prepare("SELECT active FROM app_users WHERE id=?").get(person.id).active,0);
 assert.equal(db.prepare("SELECT function FROM exam_user_assignments WHERE user_id=?").get(person.id).function,"examiner");
 assert.equal((await (await listUsers(env,admin)).json()).users.length,1);
 assert.equal(db.prepare("SELECT count(*) AS n FROM audit_events WHERE actor_id='admin'").get().n,8);
});
