import test from "node:test";
import assert from "node:assert/strict";
import {createRouter} from "../src/router.mjs";
import sim,{TrainingRoom} from "../../vitasim/cloud/src/index.mjs";
import {verify} from "../../vitasim/cloud/src/auth.mjs";
const host="https://platform.example";
const users=new Map([
 ["adminonly@example.org",{id:"adminonly",email:"adminonly@example.org",active:1,role:"admin",pruefung:0,redaktion:0}],
 ["admin@example.org",{id:"original-id",email:"admin@example.org",display_name:"Admin",active:1,role:"admin",pruefung:1,redaktion:1}],
 ["examiner@example.org",{id:"examiner-id",email:"examiner@example.org",display_name:"Prüfer",active:1,role:"examiner",pruefung:1,redaktion:0}],
 ["editor@example.org",{id:"editor-id",email:"editor@example.org",display_name:"Redaktion",active:1,role:"reader",pruefung:0,redaktion:1}],
 ["both@example.org",{id:"both-id",email:"both@example.org",display_name:"Beides",active:1,role:"examiner",pruefung:1,redaktion:1}],
 ["disabled@example.org",{id:"disabled-id",email:"disabled@example.org",active:0,role:"examiner",pruefung:1,redaktion:1}]
]);
const attempts=new Map();
const simEnv={SESSION_SECRET:"S".repeat(48),...Object.fromEntries(["1","2","3"].flatMap((n,i)=>["CONTROL","MONITOR","BLE"].map((r,j)=>["ROOM"+n+"_"+r,String(i*3+j).repeat(48)])))};
const instances=new Map();
simEnv.ROOMS={idFromName:x=>x,get:n=>{
 if(!instances.has(n)){const m=new Map();instances.set(n,new TrainingRoom({storage:{get:async k=>structuredClone(m.get(k)),put:async(k,v)=>{if(typeof k==="string")m.set(k,structuredClone(v));else for(const [a,b] of Object.entries(k))m.set(a,structuredClone(b));},delete:async keys=>keys.forEach(k=>m.delete(k)),list:async({prefix})=>new Map([...m].filter(([k])=>k.startsWith(prefix)))},getWebSockets:()=>[]},simEnv));}return instances.get(n);
}};
const env={ROOM1_BLE:simEnv.ROOM1_BLE,ROOM2_BLE:simEnv.ROOM2_BLE,ROOM3_BLE:simEnv.ROOM3_BLE,ROOMS:simEnv.ROOMS,VITASIM_PIN:"731295",ROOM1_CONTROL:simEnv.ROOM1_CONTROL,ROOM2_CONTROL:simEnv.ROOM2_CONTROL,ROOM3_CONTROL:simEnv.ROOM3_CONTROL,WISSEN_DB:{},
 ASSETS:{fetch:async r=>new Response(new URL(r.url).pathname)},
 DB:{
 prepare(sql){return {bind(...args){return {first:async()=>{
 if(sql.includes("platform_pin_attempts")){const [room,window]=args;const old=attempts.get(room);const n=old?.window===window?Math.min(old.attempts+1,13):1;attempts.set(room,{window,attempts:n});return {attempts:n};}
 if(sql.includes("app_users")){const m=users.get(args[0]);return m?.active?m:null;}
 throw Error("Unexpected SQL "+sql);
 }}}}}
 },
 VITASIM:{fetch:r=>{assert.equal(r.headers.get("Cf-Access-Jwt-Assertion"),null);return sim.fetch(r,simEnv);}}
};
const exam={fetch:async(req,e)=>{const p=new URL(req.url).pathname;return p.startsWith("/api/")?Response.json({exam:p,actor:users.get(req.headers.get("Cf-Access-Jwt-Assertion"))?.id,body:req.method==="POST"?await req.json():null}):e.ASSETS.fetch(req);}};
const knowledge={fetch:async(req,e)=>Response.json({path:new URL(req.url).pathname,origin:e.ALLOWED_ORIGIN,platform:e.PLATFORM_MODE,editor:e.EDITOR_EMAIL||null,pin:req.headers.get("X-Admin-Pin")}),scheduled:async()=>{}};
const identity=async(req)=>{const email=req.headers.get("Cf-Access-Jwt-Assertion");if(!email)throw Object.assign(Error("Anmeldung erforderlich"),{status:401});return {email};};
const router=createRouter({identity,exam,knowledge});
const request=(path,{email,body,cookie,origin=host,method=body===undefined?"GET":"POST",headers={}}={})=>router.fetch(new Request(host+path,{method,headers:{Origin:origin,...headers,...(email?{"Cf-Access-Jwt-Assertion":email}:{}),...(cookie?{Cookie:cookie}:{}),...(body===undefined?{}:{"Content-Type":"application/json"})},body:body===undefined?undefined:JSON.stringify(body)}),env,{});
const session=email=>"__Host-rs_login="+email;
const cookies=r=>r.headers.getSetCookie().map(s=>s.split(";")[0]).join("; ");
test("Öffentliche Startseite und Wissen; Prüfung verborgen und direkt geschützt",async()=>{
 for(const path of ["/","/wissen/","/wissen/data/articles.json","/api/wissen/content/articles","/vitasim/","/vitasim/app.js","/vitasim/home.js","/vitasim/entry.css","/vitasim/typography-unified.css","/rs-nav.js","/rs-dialog.js"])assert.equal((await request(path)).status,200,path);
 for(const path of ["/pruefung/app.js","/questions-media/test.png","/api/me","/api/sessions","/api/attempts/test/print-view","/api/room/1/state","/training/training.css"])assert.equal((await request(path)).status,401,path);
 assert.equal((await request("/training/remote.html")).headers.get("Location"),"/vitasim/");
 assert.equal((await request("/pruefung/")).headers.get("Location"),"/login");
 assert.equal((await (await request("/api/platform/me")).json()).permissions.pruefung,false);
 assert.equal((await (await request("/api/platform/me",{email:"admin@example.org"})).json()).loggedIn,false);
});
test("Login verwendet bestehende app_users ohne Plattform-Zweitkonto",async()=>{
 assert.equal((await request("/login")).status,401);
 for(const email of ["unknown@example.org","disabled@example.org"])assert.equal((await request("/login",{email})).status,403);
 const r=await request("/login",{email:"examiner@example.org"});assert.equal(r.status,302);assert.equal(r.headers.get("Location"),"/");assert.match(r.headers.get("Set-Cookie"),/HttpOnly/);
 const cookie=cookies(r);
 assert.equal((await (await request("/api/platform/me",{cookie})).json()).permissions.pruefung,true);
 assert.equal((await (await request("/api/me",{cookie})).json()).actor,"examiner-id");
 assert.equal((await (await request("/api/sessions",{cookie,body:{title:"test"}})).json()).actor,"examiner-id");
 assert.equal((await request("/api/sessions",{cookie,origin:"https://bad.example",body:{}})).status,403);
 assert.equal((await request("/api/me",{cookie:session("disabled@example.org")})).status,401);
 assert.equal((await request("/api/me",{cookie:session("editor@example.org")})).status,403);
 assert.equal((await (await request("/api/platform/me",{cookie:session("editor@example.org")})).json()).permissions.pruefung,false);
 const logout=await request("/logout",{cookie});assert.match(logout.headers.get("Set-Cookie"),/Max-Age=0/);
});
test("Plattformverwaltung und Benutzer-API nur für aktive dauerhafte Admins",async()=>{
 const admin=session("admin@example.org");
 assert.equal((await request("/verwaltung/")).headers.get("Location"),"/login");
 for(const p of ["/verwaltung/admin.js","/verwaltung/admin.css","/api/users","/api/users/example/active"])assert.equal((await request(p)).status,401,p);
 for(const email of ["examiner@example.org","editor@example.org"]){
  const cookie=session(email);
  const account=await (await request("/account-status",{cookie})).json();assert.equal(account.permissions.admin,false);
  for(const p of ["/verwaltung","/verwaltung/","/verwaltung/index.html","/verwaltung/admin.js","/verwaltung/admin.css","/api/users","/pruefung/api/users"])assert.equal((await request(p,{cookie})).status,403,p);
  assert.equal((await request("/api/users",{cookie,body:{email:"someone@example.org"}})).status,403);
  assert.equal((await request("/api/users/target/permanent-admin",{cookie,method:"PUT",body:{enabled:true}})).status,403);
 }
 assert.equal((await request("/account-status")).status,200);
 assert.equal((await (await request("/account-status")).json()).permissions.admin,false);
 assert.equal((await (await request("/account-status",{cookie:admin})).json()).permissions.admin,true);
 assert.equal((await request("/verwaltung",{cookie:admin})).headers.get("Location"),"/verwaltung/");
 const page=await request("/verwaltung/",{cookie:admin});assert.equal(page.status,200);assert.equal(await page.text(),"/verwaltung/index.html");assert.match(page.headers.get("Cache-Control"),/no-store/);
 for(const p of ["/verwaltung/admin.css","/verwaltung/admin.js"])assert.equal((await request(p,{cookie:admin})).status,200);
 assert.equal((await request("/verwaltung/private.json",{cookie:admin})).status,404);
 assert.equal((await request("/api/users",{cookie:admin,origin:"https://bad.example",body:{}})).status,403);
 const forwarded=await (await request("/api/users",{cookie:admin,body:{email:"new@example.org"}})).json();assert.equal(forwarded.actor,"original-id");assert.equal(forwarded.exam,"/api/users");
 assert.equal((await request("/api/sessions",{cookie:session("examiner@example.org")})).status,200);
 assert.equal((await request("/verwaltung/",{cookie:session("disabled@example.org")})).headers.get("Location"),"/login");
});
test("PIN ist serverseitig, keine stillschweigende Raumfreigabe; echte VitaSim-API",async()=>{
 assert.equal((await request("/api/platform/room",{body:{room:"1"}})).status,404);
 assert.equal((await request("/api/room/3/login",{body:{role:"control",code:"111111"}})).status,401);
 const r=await request("/api/room/3/login",{body:{role:"control",code:env.VITASIM_PIN}});assert.equal(r.status,200);
 const cookie=cookies(r);const token=r.headers.getSetCookie()[0].split(";")[0].split("=")[1];
 assert.equal((await verify(simEnv,token,"3")).role,"control");
 assert.equal((await request("/api/room/3/state",{cookie})).status,200);
 assert.equal((await request("/api/room/2/state",{cookie})).status,401);
 assert.equal((await request("/training/remote.html",{cookie})).status,200);
 assert.equal((await request("/training/training.css",{cookie:"__Host-rs_vs3=0000000000000."+"a".repeat(64)})).status,401);
 assert.equal((await request("/api/room/3/action",{cookie,origin:"https://bad.example",body:{type:"start",version:0}})).status,403);
 const leave=await request("/api/room/3/logout",{cookie,body:{}});assert.equal(leave.status,200);assert.ok(leave.headers.getSetCookie().some(c=>c.startsWith("__Host-rs_vs3=;")));
});
test("PIN-Versuche begrenzt, auch bei verteilten Anfragen",async()=>{
 attempts.clear();
 for(let i=0;i<12;i++)assert.equal((await request("/api/room/3/login",{body:{code:"111111"}})).status,401);
 assert.equal((await request("/api/room/3/login",{body:{code:env.VITASIM_PIN}})).status,429);
 assert.equal((await request("/api/room/1/login",{body:{code:env.VITASIM_PIN}})).status,403);
});
test("Wissen bleibt öffentlich, Redaktion benötigt Anmeldung und eigene Freigabe",async()=>{
 assert.equal((await request("/api/wissen/feedback",{body:{title:"test"}})).status,200);
 assert.equal((await request("/api/wissen/content/articles",{method:"PUT",body:[]})).status,403);
 assert.equal((await request("/api/wissen/admin/history",{cookie:session("examiner@example.org")})).status,403);
 assert.equal((await request("/wissen/administration.html")).status,403);
 for(const email of ["adminonly@example.org","editor@example.org"]){
  const cookie=session(email);
  assert.equal((await request("/api/wissen/auth",{cookie,body:{pin:""}})).status,200);
  assert.equal((await request("/api/wissen/content/articles",{cookie,method:"PUT",body:[]})).status,200);
 }
 assert.equal((await request("/api/wissen/auth",{cookie:session("examiner@example.org"),body:{pin:""}})).status,403);
 const edit=await request("/api/wissen/content/articles",{cookie:session("editor@example.org"),method:"PUT",body:[],headers:{"X-Admin-Pin":"untrusted"}});assert.equal(edit.status,200);
 assert.deepEqual(await edit.json(),{path:"/content/articles",origin:host,platform:true,editor:"editor@example.org",pin:null});
 assert.equal((await request("/api/wissen/auth",{body:{pin:"untrusted"}})).status,403);
 assert.equal((await request("/api/wissen/feedback",{origin:"https://bad.example",body:{}})).status,403);
});
test("Originale Prüfungsmedien und API-Pfade bleiben unverändert",async()=>{
 const cookie=session("admin@example.org");
 assert.equal(await (await request("/pruefung/",{cookie})).text(),"/pruefung/index.html");
 assert.equal(await (await request("/pruefung/style.css",{cookie})).text(),"/pruefung/style.css");
 assert.equal(await (await request("/questions-media/test.png",{cookie})).text(),"/pruefung/questions-media/test.png");
 assert.equal((await (await request("/api/me",{cookie})).json()).exam,"/api/me");
 assert.equal((await request("/?room=1&resume=control")).headers.get("Location"),"/vitasim/?room=1&resume=control");
 assert.equal((await request("/api/platform/users",{cookie})).status,404);
});

test("BLE meldet sich an der zentralen Adresse mit bestehendem langen Code an",async()=>{
 const denied=await request("/api/room/1/login",{body:{role:"ble",code:env.VITASIM_PIN}});assert.equal(denied.status,401);
 const r=await request("/api/room/1/login",{body:{role:"ble",code:simEnv.ROOM1_BLE}});assert.equal(r.status,200);assert.equal((await r.json()).role,"ble");
 const c=cookies(r);const s=await request("/api/room/1/state",{cookie:c});assert.equal(s.status,200);assert.equal((await s.json()).audience,"ble");
 assert.equal((await request("/api/room/1/cases",{cookie:c})).status,403);
 assert.equal((await request("/training/training.css",{cookie:c})).status,401);
});
test("Freies Training: Startmaske liest Zustand, nur Startbefehl erzeugt Training, Ende archiviert",async()=>{
 attempts.clear();
 const login=await request("/api/room/3/login",{body:{code:env.VITASIM_PIN}});const cookie=cookies(login);
 const state=async()=>await (await request("/api/room/3/state",{cookie})).json();
 const initial=await state();assert.ok(!["running","paused"].includes(initial.phase));
 const values={hr:80,spo2:98,rr:16,systolic:120,diastolic:80,temp:36.8,etco2:35/7.50062,glucose:100};
 assert.equal((await request("/api/room/3/action",{cookie,body:{type:"freeStart",version:initial.version,rhythm:"sinus",values:{...values,hr:undefined}}})).status,400);
 assert.equal((await state()).phase,initial.phase);
 const start=await request("/api/room/3/action",{cookie,body:{type:"freeStart",version:initial.version,rhythm:"sinus",values}});assert.equal(start.status,200);
 const s=await start.json();assert.equal(s.phase,"running");assert.equal(s.freeMode,true);
 const stop=await request("/api/room/3/action",{cookie,body:{type:"stop",version:s.version}});assert.equal(stop.status,200);
 const archived=await (await request("/api/room/3/archives",{cookie})).json();assert.ok(archived.some(a=>a.id===s.runId));
 assert.equal((await state()).phase,"stopped");
});
test("Praxisanleiter ist unabhängig öffentlich; alte Links behalten ihre Unterseite",async()=>{
 assert.equal(await (await request("/praxisanleiter/")).text(),"/praxisanleiter/index.html");
 assert.equal((await request("/wissen/praxisanleiter.html?tab=simulation")).headers.get("Location"),"/praxisanleiter/?tab=simulation");
 assert.equal((await request("/api/wissen/content/skills")).status,200);
 assert.equal((await request("/api/wissen/content/skills",{method:"PUT",body:[]})).status,403);
 assert.equal((await request("/praxisanleiter/administration.html")).status,404);
});
test("Steuergerät und Beobachter teilen Raum; zweites Gerät kann nicht steuern",async()=>{
 attempts.clear();
 const a=cookies(await request("/api/room/3/login",{body:{code:env.VITASIM_PIN}}));
 const b=cookies(await request("/api/room/3/login",{body:{code:env.VITASIM_PIN}}));
 const ble=cookies(await request("/api/room/3/login",{body:{role:"ble",code:simEnv.ROOM3_BLE}}));
 assert.equal((await request("/training/notes.html")).status,302);
 assert.equal((await request("/training/notes.html",{cookie:a})).status,200);
 assert.equal((await request("/training/notes.html",{cookie:ble})).status,302);
 const read=async cookie=>(await request("/api/room/3/state",{cookie})).json();
 await instances.get("room-3").ctx.storage.put("instructors",{owner:null,devices:[]});
 assert.deepEqual(await (await request("/api/room/3/presence",{cookie:a,body:{}})).json(),{controller:true,count:1});
 assert.deepEqual(await (await request("/api/room/3/presence",{cookie:b,body:{}})).json(),{controller:false,count:2});
 const initial=await read(a),values={hr:80,spo2:98,rr:16,systolic:120,diastolic:80,temp:36.8,etco2:35/7.50062,glucose:100};
 const call=async(cookie,body)=>request("/api/room/3/action",{cookie,body});
 const start=await (await call(a,{type:"freeStart",version:initial.version,rhythm:"sinus",values})).json();
 assert.equal((await read(b)).runId,start.runId);
 assert.equal((await call(b,{type:"note",version:start.version,text:"Nicht erlaubt"})).status,403);
 const note=await call(a,{type:"note",version:start.version,text:"Kurzdokumentation vom Steuergerät"});assert.equal(note.status,200);
 const s=await read(a);assert.equal(s.notes[0].text,"Kurzdokumentation vom Steuergerät");
 assert.equal((await read(ble)).notes,undefined);
 assert.equal((await call(a,{type:"note",version:start.version,text:"Veralteter Stand"})).status,409);
 const end=await call(a,{type:"stop",version:s.version});assert.equal(end.status,200);
 const archive=await (await request("/api/room/3/archive?id="+start.runId,{cookie:b})).json();
 assert.equal(archive.notes[0].text,"Kurzdokumentation vom Steuergerät");
});

test("Ausbildungsfortschritt ist öffentlich lesbar und verwendet die Redaktionsberechtigung zum Schreiben",async()=>{
 assert.equal((await request("/api/wissen/progress")).status,200);
 assert.equal((await request("/api/wissen/progress",{method:"PUT",body:{}})).status,403);
 const ordinary=session("examiner@example.org"),editor=session("editor@example.org");
 assert.equal((await request("/api/wissen/progress",{cookie:ordinary})).status,200);
 assert.equal((await request("/api/wissen/progress",{cookie:ordinary,method:"PUT",body:{}})).status,403);
 assert.equal((await request("/api/wissen/progress",{cookie:editor,method:"PUT",body:{}})).status,200);
 assert.equal((await request("/api/wissen/progress",{cookie:editor,method:"PUT",body:{},origin:"https://bad.example"})).status,403);
});

test("Nur OST Übungsraum ist mit Trainings-PIN steuerbar; alte Prüfungscookies bleiben gesperrt",async()=>{
 attempts.clear();
 for(const room of ["1","2"]){
  assert.equal((await request("/api/room/"+room+"/login",{body:{code:env.VITASIM_PIN}})).status,403);
  const old=await (await import("../../vitasim/cloud/src/auth.mjs")).issue(simEnv,room,"control");
  for(const endpoint of ["state","cases","archives"])assert.equal((await request("/api/room/"+room+"/"+endpoint,{cookie:"vs_cloud_room_"+room+"="+old})).status,403);
  assert.equal((await request("/api/room/"+room+"/action",{cookie:"vs_cloud_room_"+room+"="+old,body:{type:"freeStart",version:0}})).status,403);
 }
 const login=await request("/api/room/3/login",{body:{code:env.VITASIM_PIN}});assert.equal(login.status,200);
 assert.equal((await request("/api/room/3/state",{cookie:cookies(login)})).status,200);
 const ble=await request("/api/room/3/login",{body:{role:"ble",code:simEnv.ROOM3_BLE}});assert.equal(ble.status,200);
 assert.equal((await request("/api/room/1/state",{cookie:cookies(ble)})).status,401);
});

test("VitaSim: Raum-PIN allein liest und startet; nur persönliche Redaktion kann Fälle verändern oder löschen",async()=>{
 attempts.clear();
 const room=cookies(await request("/api/room/3/login",{body:{code:env.VITASIM_PIN}}));
 const edit=room+"; "+session("editor@example.org"),examOnly=room+"; "+session("examiner@example.org"),both=room+"; "+session("both@example.org");
 const base=await (await request("/api/room/3/case?id=normal",{cookie:room})).json();
 const preset={...base.preset,id:"protected-case",name:"Berechtigungstest",category:"Kreislauf"};
 const save={preset,images:base.images,sounds:base.sounds,expectedRevision:null};
 for(const [cookie,status] of [[room,401],[examOnly,403],[room+"; "+session("disabled@example.org"),401]]){
  assert.equal((await request("/api/room/3/case-save",{cookie,body:save,headers:{"X-VS-Role":"control","X-Editor":"true"}})).status,status);
  assert.equal((await request("/api/room/3/case-delete",{cookie,body:{id:"normal",expectedRevision:0}})).status,status);
  assert.equal((await request("/api/room/3/archive-clear",{cookie,body:{confirm:"LEEREN"}})).status,status);
  assert.equal((await request("/training/editor.html",{cookie})).status,status);
  assert.equal((await request("/training/editor.js",{cookie})).status,status);
  assert.equal((await request("/training/library.html",{cookie})).status,200);
 }
 assert.equal((await request("/api/room/3/case-save",{cookie:session("editor@example.org"),body:save})).status,401);
 assert.equal((await request("/training/editor.html",{cookie:session("editor@example.org")})).headers.get("Location"),"/vitasim/");
 assert.equal((await request("/training/editor.html",{cookie:edit})).status,200);
 const created=await request("/api/room/3/case-save",{cookie:edit,body:save});assert.equal(created.status,200,await created.clone().text());const rec=await created.json();
 assert.equal(rec.preset.category,"Internistisch");
 assert.equal((await request("/api/room/3/case-delete",{cookie:both,body:{id:preset.id,expectedRevision:rec.revision+1}})).status,409);
 assert.equal((await request("/api/room/3/case-delete",{cookie:both,body:{id:preset.id,expectedRevision:rec.revision}})).status,200);
 assert.equal((await request("/api/room/3/case?id="+preset.id,{cookie:room})).status,404);
 assert.ok(!(await (await request("/api/room/3/cases",{cookie:room})).json()).some(x=>x.id===preset.id));
 // The neutral default cannot be lost from the runtime; its catalogue entry can be deleted.
 assert.equal((await request("/api/room/3/case-delete",{cookie:both,body:{id:"normal",expectedRevision:base.revision}})).status,200);
 assert.equal((await request("/api/room/3/case?id=normal",{cookie:room})).status,404);
 assert.equal((await request("/api/room/3/state",{cookie:room})).status,200);
 assert.equal((await request("/api/me",{cookie:edit})).status,403);
 assert.equal((await request("/api/me",{cookie:both})).status,200);
 assert.equal((await request("/api/wissen/progress",{cookie:both,method:"PUT",body:{}})).status,200);
});

test("Trainingsverwaltung Admin-only; Ausbildungsnachweise nur Redaktion und Admin",async()=>{
 const admin=session("admin@example.org"),editor=session("editor@example.org"),examiner=session("examiner@example.org"),root="/api/platform/workspace/";
 for(const path of ["rooms","cases","training-catalog","history?id=normal","trash"]){
  assert.equal((await request(root+path)).status,401);
  assert.equal((await request(root+path,{cookie:editor})).status,403);
  assert.equal((await request(root+path,{cookie:examiner})).status,403);
  assert.equal((await request(root+path,{cookie:admin})).status,200);
 }
 assert.equal((await request(root+"register",{cookie:examiner})).status,403);
 assert.equal((await request(root+"register",{cookie:editor,body:{type:"person",course:"Testkurs",name:"Testperson"}})).status,200);
 const people=(await (await request(root+"register",{cookie:editor})).json()).people;
 const person=people.find(p=>p.name==="Testperson");assert.ok(person);
 assert.equal((await request(root+"register",{cookie:editor,body:{type:"entry",person:person.id,kind:"skill",title:"Testfertigkeit",date:"2026-12-25",note:"Test"}})).status,200);
 assert.equal((await (await request(root+"register",{cookie:admin})).json()).entries.length,1);
 assert.equal((await request(root+"register",{cookie:editor,body:{type:"entry",person:person.id,kind:"scenario",runId:"fake",title:"Fake",date:"2026-12-25"}})).status,400);
 assert.equal((await request(root+"register",{cookie:editor,origin:"https://bad.example",body:{type:"person",course:"Test",name:"Fake"}})).status,403);
 assert.equal((await request("/praxisanleiter/nachweis.html",{cookie:editor})).status,200);
 assert.equal((await request("/praxisanleiter/nachweis.html",{cookie:examiner})).status,403);
});

test("Übungsabend: Änderungen nur persönlich angemeldete Redaktion, kein Prüfer ohne Redaktionsrecht",async()=>{
 const root="/api/platform/workspace/",editor=session("editor@example.org"),examiner=session("examiner@example.org");
 const rows=await (await request(root+"cases",{cookie:session("admin@example.org")})).json();const chosen=rows.find(c=>!c.rsExamExample).id;
 const b={title:"Testplan",course:"Kurs",date:"2026-12-25",expectedRevision:null,steps:[{kind:"case",title:"Fall",minutes:25,caseId:chosen}]};
 assert.equal((await request(root+"plan-save",{body:b})).status,401);
 assert.equal((await request(root+"plan-save",{cookie:examiner,body:b})).status,403);
 assert.equal((await request(root+"plan-save",{cookie:editor,body:b,origin:"https://bad.example"})).status,403);
 const r=await request(root+"plan-save",{cookie:editor,body:b});assert.equal(r.status,200);assert.equal((await r.json()).steps[0].caseId,chosen);
});

test("Übungsabendvorlagen: Redaktionsrecht und Ursprung auch beim Speichern und Löschen",async()=>{
 const root="/api/platform/workspace/",editor=session("editor@example.org"),examiner=session("examiner@example.org");
 const b={title:"Vorlage",course:"",expectedRevision:null,steps:[{kind:"task",title:"Einführung",minutes:15}]};
 assert.equal((await request(root+"template-save",{body:b})).status,401);
 assert.equal((await request(root+"template-save",{cookie:examiner,body:b})).status,403);
 assert.equal((await request(root+"template-save",{cookie:editor,body:b,origin:"https://bad.example"})).status,403);
 const r=await request(root+"template-save",{cookie:editor,body:b});assert.equal(r.status,200);const t=await r.json();assert.equal(t.date,"");
 const remove={id:t.id,expectedRevision:t.revision};
 assert.equal((await request(root+"template-delete",{cookie:examiner,body:remove})).status,403);
 assert.equal((await request(root+"template-delete",{cookie:editor,body:remove})).status,200);
});

test("Falleditor: Redaktionsrecht darf Maßnahmen und ihre Optionen bearbeiten",async()=>{
 const root="/api/platform/workspace/",admin=session("admin@example.org"),editor=session("editor@example.org"),examiner=session("examiner@example.org");
 const catalog=await (await request(root+"training-catalog",{cookie:admin})).json();
 const measure={id:"test-editor-massnahme",label:"Test Editor Maßnahme",group:"A",level:"RS",fields:[{label:"Art",options:["Test"]}]};
 const b={revision:catalog.measures.revision||0,measure};
 assert.equal((await request(root+"measure-add",{body:b})).status,401);
 assert.equal((await request(root+"measure-add",{cookie:examiner,body:b})).status,403);
 assert.equal((await request(root+"measure-add",{cookie:editor,body:b,origin:"https://bad.example"})).status,403);
 const r=await request(root+"measure-add",{cookie:editor,body:b});assert.equal(r.status,200);const next=await r.json();assert.ok(next.measures.some(m=>m.id===measure.id));
 assert.equal((await request(root+"measure-add",{cookie:editor,body:{revision:next.revision,measure}})).status,409);
 const edit={revision:next.revision,measure:{...measure,fields:[{label:"Art",options:["Neu","Zwei"]}]}};
 assert.equal((await request(root+"measure-save",{body:edit})).status,401);
 assert.equal((await request(root+"measure-save",{cookie:examiner,body:edit})).status,403);
 assert.equal((await request(root+"measure-save",{cookie:editor,body:edit,origin:"https://bad.example"})).status,403);
 const saved=await request(root+"measure-save",{cookie:editor,body:edit});assert.equal(saved.status,200);
 assert.deepEqual((await saved.json()).measures.find(m=>m.id===measure.id).fields,edit.measure.fields);
 assert.equal((await request(root+"measure-save",{cookie:editor,body:edit})).status,409);
});

test("Smart-TV-Assets öffentlich, Kopplung ohne Ausbilder-PIN oder Plattformkonto",async()=>{
 attempts.clear();
 await simEnv.ROOMS.get("room-3").ctx.storage.delete(["instructors"]);
 for(const name of ["monitor.html","monitor.css","monitor.js"])assert.equal((await request("/vitasim/"+name)).status,200);
 const control=await request("/api/room/3/login",{body:{role:"control",code:env.VITASIM_PIN}});
 assert.equal(control.status,200);
 const pair=await request("/api/room/3/presentation-pair",{cookie:cookies(control),body:{}});
 assert.equal(pair.status,200);const {code}=await pair.json();
 const tv=await request("/api/room/3/login",{body:{role:"monitor",pairCode:code}});
 assert.equal(tv.status,200);
 assert.equal(tv.headers.getSetCookie().length,1);
 const cookie=cookies(tv);
 assert.equal((await request("/api/room/3/presentation",{cookie})).status,200);
 assert.equal((await request("/api/room/3/presentation",{cookie,body:{mode:"black"}})).status,403);
 assert.equal((await request("/training/remote.html",{cookie})).headers.get("Location"),"/vitasim/");
 assert.equal((await request("/api/room/3/login",{body:{role:"monitor",pairCode:code}})).status,401);
});

test("Ausbildung: Kurstermine und Vorlagen nur für Planung mit Redaktionsrechten",async()=>{
 const root="/api/platform/workspace/",editor=session("editor@example.org"),examiner=session("examiner@example.org");
 for(const path of ["plans","templates","plan-cases"]){
  assert.equal((await request(root+path)).status,401);
  assert.equal((await request(root+path,{cookie:examiner})).status,403);
  assert.equal((await request(root+path,{cookie:editor})).status,200);
 }
 const previews=await (await request(root+"plan-cases",{cookie:editor})).json();
 assert.ok(previews.length&&previews.every(c=>Object.keys(c).every(k=>["name","id","rsExamExample"].includes(k))));
 const body={title:"Stationen",course:"Gruppe A",courseId:"course-a",date:"2027-01-14",expectedRevision:null,steps:[{kind:"task",title:"Briefing",minutes:10}]};
 const saved=await (await request(root+"plan-save",{cookie:editor,body})).json();
 const plans=await (await request(root+"plans",{cookie:editor})).json();
 assert.equal(plans.find(x=>x.id===saved.id)?.courseId,"course-a");
});

test("Patient B nutzt den Übungsraumcode und getrennte Steuerrechte",async()=>{
 attempts.clear();
 const cookie=cookies(await request("/api/room/3/login",{body:{role:"control",code:env.VITASIM_PIN}}));
 assert.equal((await request("/api/room/3/b/state")).status,401);
 assert.equal((await request("/api/room/3/b/state",{cookie})).status,200);
 assert.equal((await request("/api/room/3/b/presentation-pair",{cookie,body:{}})).status,403);
 assert.equal((await request("/api/room/3/b/login",{body:{role:"control",code:env.VITASIM_PIN}})).status,403);
 assert.ok(instances.has("room-3-b"));
});

test("Ausbildung liefert nur freigegebene Abende ohne Fallinhalte",async()=>{
 const url="/api/platform/evenings",cookie=session("editor@example.org");
 assert.equal((await request(url)).status,401);
 const create=async data=>(await request("/api/platform/workspace/plan-save",{cookie,body:{
  title:"Test",date:"2027-01-20",course:"",expectedRevision:null,steps:[{title:"Fall",minutes:20,kind:"case",caseId:"asthma"}],...data
 }})).json();
 const draft=await create({released:false}),day=await create({format:"day"}),live=await create({});
 assert.ok(draft.id&&day.id&&live.id);
 const rows=await (await request(url,{cookie:session("examiner@example.org")})).json();
 assert.ok(rows.every(x=>!x.steps&&x.id!==draft.id&&x.id!==day.id));
 assert.equal(rows.find(x=>x.id===live.id).minutes,20);
});

test("Raumcode erlaubt nur den Einzelabruf eines freigegebenen Übungsabends",async()=>{
 const editor=session("editor@example.org");
 const cookie=cookies(await request("/api/room/3/login",{body:{code:env.VITASIM_PIN}}));
 const root="/api/room/3/";
 for(const path of ["plans","templates"]){
  assert.equal((await request(root+path,{cookie})).status,401);
  assert.equal((await request(root+path,{cookie:cookie+"; "+editor})).status,200);
 }
 const save=async released=>(await request("/api/platform/workspace/plan-save",{cookie:editor,body:{
  title:"Testabend",course:"Gruppe A",date:"2027-01-15",expectedRevision:null,released,steps:[{kind:"task",title:"Briefing",minutes:10}]
 }})).json();
 const live=await save(true),draft=await save(false);
 assert.ok(live.id&&draft.id);
 const run=async id=>(await request(root+"plans?run="+id,{cookie})).json();
 assert.deepEqual((await run(live.id)).map(x=>x.id),[live.id]);
 assert.deepEqual(await run(draft.id),[]);
 assert.equal((await request("/api/platform/workspace/plan-save",{cookie,body:{}})).status,401);
});

test("Neue Räume: Administration, isolierte Geräte, Monitor, B, Archiv und Sperre",async()=>{
 const admin=session("admin@example.org"),path="/api/platform/manage-rooms";
 const manage=async body=>request(path,{cookie:admin,body});
 assert.equal((await request(path)).status,401);
 assert.equal((await request(path,{cookie:session("editor@example.org")})).status,403);
 assert.equal((await manage({op:"resolve",id:"4"})).status,400);
 const create=async(name,pin)=>await (await manage({op:"create",name,pin,location:"Unit",active:true})).json();
 const a=await create("Nord","431234"),b=await create("Süd","543210");
 assert.equal(a.id,"4");assert.equal(b.id,"5");
 const list=async()=>await (await request("/api/platform/training-rooms")).json();
 assert.deepEqual(await list(),[{id:"4",name:"Nord"},{id:"5",name:"Süd"}]);
 const login=(id,code,role="control")=>request("/api/room/"+id+"/login",{body:{role,code}});
 const call=(id,path,cookie,body)=>request("/api/room/"+id+"/"+path,{cookie,body});
 assert.equal((await login(a.id,"543210")).status,401);
 const ca=cookies(await login(a.id,"431234")),cb=cookies(await login(b.id,"543210"));
 assert.ok(ca.includes("vs_cloud_room_4="));
 assert.equal((await request("/training/library.html?room=4",{cookie:ca})).status,200);
 assert.equal((await call(5,"state",ca)).status,401);
 assert.equal((await call(4,"cases",ca)).status,200);
 assert.equal((await call("4/b","state",ca)).status,200);
 const key=async()=> (await (await manage({op:"ble",id:a.id})).json()).ble;
 const ble=await key();
 assert.equal(ble.length,64);
 assert.equal((await login(5,ble,"ble")).status,401);
 assert.equal((await login(4,"431234","ble")).status,401);
 const device=cookies(await login(4,ble,"ble"));
 assert.equal((await call(4,"cases",device)).status,403);
 const {code}=await (await call(4,"presentation-pair",ca,{})).json();
 const tv=cookies(await call(4,"login","",{role:"monitor",pairCode:code}));
 assert.equal((await call(4,"presentation",tv)).status,200);
 const state=async(id,c)=>await (await call(id,"state",c)).json();
 const values={hr:97,spo2:98,rr:16,systolic:120,diastolic:80,temp:36.8,etco2:4.5,glucose:100};
 const run=await (await call(4,"action",ca,{type:"freeStart",version:(await state(4,ca)).version,rhythm:"sinus",values})).json();
 assert.equal(run.phase,"running");
 assert.equal((await manage({...a,op:"delete",confirm:a.id})).status,409);
 assert.equal((await state(4,device)).audience,"ble");
 assert.equal((await state(4,device)).values.hr,null);
 const shown=await (await call(4,"action",ca,{type:"visibility",version:run.version,values:{hr:true,spo2:true}})).json();
 assert.equal((await state(4,device)).values.hr,97);
 assert.equal((await state(5,cb)).phase,"idle");
 assert.equal((await state("4/b",ca)).phase,"idle");
 assert.equal((await call(4,"action",ca,{type:"stop",version:shown.version})).status,200);
 assert.equal((await (await call(4,"archives",ca)).json())[0].id,run.runId);
 assert.deepEqual(await (await call(5,"archives",cb)).json(),[]);
 const next=await (await manage({...a,op:"update",rotate:true,pin:"554433"})).json();
 assert.equal((await call(4,"state",device)).status,401);
 assert.equal((await login(4,ble,"ble")).status,401);
 assert.equal((await login(4,await key(),"ble")).status,200);
 assert.equal((await login(4,"431234")).status,401);
 assert.equal((await login(4,"554433")).status,200);
 assert.equal((await manage({...next,op:"update",active:false})).status,200);
 assert.equal((await login(4,"554433")).status,403);
 assert.deepEqual(await list(),[{id:"5",name:"Süd"}]);
 for(const id of ["1","2","3"]){
  const body={op:"ble",id};
  assert.equal((await request(path,{body})).status,401);
  assert.equal((await request(path,{body,cookie:session("editor@example.org")})).status,403);
  const r=await manage(body);
  assert.equal(r.headers.get("Cache-Control"),"no-store");
  assert.equal((await r.json()).ble,simEnv["ROOM"+id+"_BLE"]);
  assert.equal((await manage({op:"delete",id,confirm:id})).status,404);
 }
 assert.equal((await manage({...b,op:"delete",confirm:"6"})).status,409);
 assert.equal((await manage({...b,op:"delete",confirm:b.id})).status,200);
 assert.equal((await call(5,"state",cb)).status,404);
 assert.equal((await manage({op:"ble",id:"5"})).status,404);
 assert.deepEqual(await list(),[]);
 assert.equal((await create("Neu","651981")).id,"6");
});
