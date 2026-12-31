import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import worker from "../../wissen/worker/worker.js";
import * as store from "../../wissen/worker/content-store.mjs";
const sql=readFileSync(new URL("../../wissen/migrations/0001_knowledge.sql",import.meta.url),"utf8");
function mockD1(){
 const db=new DatabaseSync(":memory:");db.exec(sql);
 const wrap=(query,args=[])=>({bind(...x){return wrap(query,x)},first:async()=>db.prepare(query).get(...args)||null,all:async()=>({results:db.prepare(query).all(...args)}),run:async()=>db.prepare(query).run(...args)});
 return {prepare:wrap,batch:async stmts=>{db.exec("BEGIN");try{for(const s of stmts)await s.run();db.exec("COMMIT");}catch(e){db.exec("ROLLBACK");throw e;}}};
}
const root="https://test.invalid";
const pin="test-only";
const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(pin))),b=>b.toString(16).padStart(2,"0")).join("");
async function createEnv(){const env={CONTENT_DB:mockD1(),ALLOWED_ORIGIN:root,ADMIN_PIN_SHA256:hash,EDITOR_EMAIL:"editor@example.invalid"};
 for(const n of store.CONTENT_NAMES)await env.CONTENT_DB.prepare("INSERT INTO knowledge_content VALUES(?,?,?,?,?,?)").bind(n,"0".repeat(40),"[]",new Date().toISOString(),"seed","migration").run();
 return env;
}
const req=(env,p,method="GET",data,admin=false)=>worker.fetch(new Request(root+p,{method,headers:{Origin:root,...(admin?{"X-Admin-Pin":pin}:{}),...(data?{"Content-Type":"application/json"}:{})},body:data===undefined?undefined:JSON.stringify(data)}),env);
test("D1 statt GitHub: öffentliche Inhalte, PIN-geschützte Änderung, Versionshistorie und Restore",async()=>{
 const e=await createEnv();assert.deepEqual(await (await req(e,"/content/articles")).json(),[]);
 assert.equal((await req(e,"/content/articles","PUT",[{title:"Demo"}])).status,401);
 assert.equal((await req(e,"/content/articles","PUT",[{title:"Demo"}],true)).status,200);
 assert.equal((await (await req(e,"/articles")).json())[0].title,"Demo");
 const history=(await (await req(e,"/admin/history?name=articles","GET",undefined,true)).json()).items;
 assert.equal(history.length,2);assert.ok(history.some(x=>x.actor==="editor@example.invalid"));
 assert.equal((await req(e,"/admin/restore","POST",{name:"articles",sha:"0".repeat(40)},true)).status,200);
 assert.deepEqual(await (await req(e,"/articles")).json(),[]);
});
test("D1 Versionskonflikt, Backup-Export und Medienupload",async()=>{
 const e=await createEnv();const stale=await store.readContent(e,"data/articles.json",true);
 await store.saveContent(e,"data/articles.json",[{id:"one"}],stale.sha,"save");
 await assert.rejects(store.saveContent(e,"data/articles.json",[],stale.sha,"stale"),x=>x.status===409);
 const backup=await store.saveBackup(e);assert.equal((await store.downloadBackup(e,backup.key)).records.articles[0].id,"one");
 const upload=await req(e,"/media","POST",{name:"test.pdf",data:btoa("demo")},true);assert.equal(upload.status,200);
 const media=await upload.json(),res=await req(e,"/media/"+media.path);assert.equal(res.status,200);assert.equal(await res.text(),"demo");
 assert.match(res.headers.get("Content-Security-Policy"),/sandbox/);
 assert.equal((await req(e,"/media","POST",{name:"test.html",data:btoa("demo")},true)).status,400);
});
test("D1 Feedback bleibt privat",async()=>{
 const e=await createEnv();assert.equal((await req(e,"/feedback","POST",{title:"Test",message:"Ein Beispieltext."})).status,201);
 assert.equal((await req(e,"/admin/feedback")).status,401);
 const r=await req(e,"/admin/feedback","GET",undefined,true);assert.equal((await r.json()).items.length,1);
});
test("Zentrale Redaktion: geprüfte Identität ersetzt PIN; alte PIN ist kein Ersatz",async()=>{
 const e=await createEnv();e.PLATFORM_MODE=true;delete e.ADMIN_PIN_SHA256;
 assert.equal((await req(e,"/auth","POST",{})).status,200);
 assert.equal((await req(e,"/content/articles","PUT",[{title:"Plattform"}])).status,200);
 const history=await (await req(e,"/admin/history?name=articles")).json();
 assert.ok(history.items.some(x=>x.actor==="editor@example.invalid"));
 delete e.EDITOR_EMAIL;e.ADMIN_PIN_SHA256=hash;
 assert.equal((await req(e,"/auth","POST",{pin},true)).status,401);
 assert.equal((await req(e,"/content/articles","PUT",[],true)).status,401);
 assert.equal((await req(e,"/admin/history?name=articles","GET",undefined,true)).status,401);
 assert.equal((await req(e,"/content/articles")).status,200);
});

test("Ausbildungsfortschritt: öffentlich lesen, nur Redaktion schreibt, Versionskonflikt bleibt geschützt",async()=>{
 const e=await createEnv();e.PLATFORM_MODE=true;delete e.EDITOR_EMAIL;
 assert.equal((await req(e,"/progress")).status,200);
 assert.equal((await req(e,"/content/trainingProgress")).status,404);
 const initial=await req(e,"/progress");assert.match(initial.headers.get("Cache-Control"),/no-store/);
 const initialData=await initial.json();
 const items=[{id:"april",name:"Frühjahr",start:"2027-01-15",exam:"2027-04-15",points:[{id:"freistellung",title:"Freistellung erledigt",anchor:"exam",days:14,done:false}]}];
 assert.equal((await req(e,"/progress","PUT",{sha:initialData.sha,items})).status,403);
 e.EDITOR_EMAIL="editor@example.invalid";
 const saved=await req(e,"/progress","PUT",{sha:initialData.sha,items});
 assert.equal(saved.status,200);assert.deepEqual((await saved.json()).items,items);
 assert.equal((await req(e,"/progress","PUT",{sha:initialData.sha,items:[]})).status,409);
 const cur=await (await req(e,"/progress")).json();
 assert.equal((await req(e,"/progress","PUT",{sha:cur.sha,items:[{...items[0],exam:"2026-01-01"}]})).status,400);
 assert.deepEqual((await (await req(e,"/progress")).json()).items,items);
 const mixed=[{...items[0],exam:"2027-04-29",color:"purple",phases:[{id:"ost",title:"Üben für Zertifizierung an den OST",start:"2027-01-20",end:"2027-01-29"}],points:[...items[0].points,{id:"fixed",title:"Praxiseinführung",anchor:"fixed",date:"2027-03-05",done:false}]}];
 const update=await req(e,"/progress","PUT",{sha:cur.sha,items:mixed});assert.equal(update.status,200);
 assert.deepEqual((await (await req(e,"/progress")).json()).items,mixed);
 const phaseVersion=(await (await req(e,"/progress")).json()).sha;
 assert.equal((await req(e,"/progress","PUT",{sha:phaseVersion,items:[{...mixed[0],phases:[{...mixed[0].phases[0],end:"2027-01-19"}]}]})).status,400);
 delete e.EDITOR_EMAIL;
 assert.deepEqual((await (await req(e,"/progress")).json()).items,mixed);
 assert.equal((await req(e,"/progress","PUT",{sha:phaseVersion,items:[]})).status,403);
 e.EDITOR_EMAIL="editor@example.invalid";
 const backup=await store.saveBackup(e);assert.deepEqual((await store.downloadBackup(e,backup.key)).records.trainingProgress,mixed);
});
test("Ausbildungsfortschritt initialisiert auch bestehende D1-Datenbank ohne neue Migration",async()=>{
 const e=await createEnv();await e.CONTENT_DB.prepare("DELETE FROM knowledge_content WHERE name=?").bind("trainingProgress").run();
 e.PLATFORM_MODE=true;
 const r=await req(e,"/progress");assert.equal(r.status,200);assert.deepEqual((await r.json()).items,[]);
 assert.equal((await store.saveBackup(e)).collections,store.CONTENT_NAMES.length);
});

test("Fehlermeldungen über 100 Einträge, Zugriff und Abschluss",async()=>{
 const env=await createEnv();
 for(let i=0;i<105;i++){
  const id=String(i).padStart(3,"0");
  const data=JSON.stringify({id,createdAt:new Date().toISOString(),status:"offen"});
  await env.CONTENT_DB.prepare("INSERT INTO knowledge_feedback VALUES(?,?,?)").bind("feedback:"+id,data,null).run();
 }
 const path="/admin/feedback";
 const page=async p=>(await req(env,p,"GET",undefined,true)).json();
 const first=await page(path);
 assert.equal(first.list_complete,false);
 const last=await page(path+"?cursor="+encodeURIComponent(first.cursor));
 assert.equal(last.list_complete,true);
 assert.equal(new Set([...first.items,...last.items].map(x=>x.id)).size,105);
 const patch=admin=>req(env,path+"/002","PATCH",{status:"erledigt"},admin);
 assert.equal((await patch(false)).status,401);
 assert.equal((await patch(true)).status,200);
 assert.equal((await page(path)).items.find(x=>x.id==="002").status,"erledigt");
});
