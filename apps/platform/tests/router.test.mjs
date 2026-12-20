import test from "node:test";
import assert from "node:assert/strict";
import {createRouter} from "../src/router.mjs";
import sim,{TrainingRoom} from "../../vitasim/cloud/src/index.mjs";
import {verify} from "../../vitasim/cloud/src/auth.mjs";
const host="https://platform.example";
const members=new Map([
 ["admin@example.org",{email:"admin@example.org",display_name:"Admin",active:1,admin:1,wissen:1,redaktion:1,vitasim:1,pruefung:1}],
 ["trainer@example.org",{email:"trainer@example.org",display_name:"Trainer",active:1,admin:0,wissen:1,redaktion:0,vitasim:1,pruefung:0}],
 ["reader@example.org",{email:"reader@example.org",display_name:"Reader",active:1,admin:0,wissen:1,redaktion:0,vitasim:0,pruefung:0}],
 ["disabled@example.org",{email:"disabled@example.org",active:0,wissen:1}]
]);
const simEnv={SESSION_SECRET:"S".repeat(48),...Object.fromEntries(["1","2"].flatMap((n,i)=>["CONTROL","MONITOR","BLE"].map((r,j)=>["ROOM"+n+"_"+r,String(i*3+j).repeat(48)])))};
const instances=new Map();
simEnv.ROOMS={idFromName:x=>x,get:n=>{
 if(!instances.has(n)){const m=new Map();instances.set(n,new TrainingRoom({storage:{get:async k=>structuredClone(m.get(k)),put:async(k,v)=>{if(typeof k==="string")m.set(k,structuredClone(v));else for(const [a,b] of Object.entries(k))m.set(a,structuredClone(b));},list:async({prefix})=>new Map([...m].filter(([k])=>k.startsWith(prefix)))},getWebSockets:()=>[]},simEnv));}return instances.get(n);
}};
const env={ROOM1_CONTROL:simEnv.ROOM1_CONTROL,ROOM2_CONTROL:simEnv.ROOM2_CONTROL,WISSEN_GITHUB_TOKEN:"test-only",WISSEN_GITHUB_OWNER:"test",WISSEN_GITHUB_REPO:"repo",
 ASSETS:{fetch:async r=>new Response(new URL(r.url).pathname)},
 DB:{
 prepare(sql){return {bind(...args){return {args,sql,first:async()=>{const m=members.get(args[0]);return m?.active?m:null;}};},all:async()=>({results:[...members.values()]})}},
 batch:async entries=>{const [email,display_name,active,wissen,redaktion,vitasim,pruefung,admin]=entries[0].args;members.set(email,{email,display_name,active,wissen,redaktion,vitasim,pruefung,admin});}
 },
 VITASIM:{fetch:r=>{assert.equal(r.headers.get("Cf-Access-Jwt-Assertion"),null);return sim.fetch(r,simEnv);}}
};
const exam={fetch:async(req,e)=>{const p=new URL(req.url).pathname;return p.startsWith("/api/")?Response.json({exam:p}):e.ASSETS.fetch(req);}};
const knowledge={fetch:async(req,e)=>Response.json({path:new URL(req.url).pathname,origin:e.ALLOWED_ORIGIN}),scheduled:async()=>{}};
const identity=async(req)=>{const email=req.headers.get("Cf-Access-Jwt-Assertion");if(!email)throw Object.assign(Error("Anmeldung erforderlich"),{status:401});return {email};};
const router=createRouter({identity,exam,knowledge});
const request=(path,{email,body,cookie,origin=host,method=body===undefined?"GET":"POST",headers={}}={})=>router.fetch(new Request(host+path,{method,headers:{Origin:origin,...headers,...(email?{"Cf-Access-Jwt-Assertion":email}:{}),...(cookie?{Cookie:cookie}:{}),...(body===undefined?{}:{"Content-Type":"application/json"})},body:body===undefined?undefined:JSON.stringify(body)}),env,{});
test("Alle Module und statische Inhalte benötigen aktive Plattformmitgliedschaft",async()=>{
 for(const path of ["/","/wissen/data/articles.json","/pruefung/app.js","/questions-media/test.png","/training/remote.html","/api/room/1/state","/api/me","/api/platform/me"])assert.equal((await request(path)).status,401,path);
 assert.equal((await request("/",{email:"unknown@example.org"})).status,403);
 assert.equal((await request("/",{email:"disabled@example.org"})).status,403);
 const r=await request("/api/platform/me",{email:"reader@example.org"});assert.equal(r.status,200);assert.equal((await r.json()).permissions.vitasim,false);
 for(const path of ["/api/me","/pruefung/","/pruefung/questions-media/test.png","/training/remote.html","/vitasim/","/api/room/1/state"])assert.equal((await request(path,{email:"reader@example.org"})).status,403,path);
});
test("Gemeinsamer Zugang nutzt echte VitaSim-Loginroute und raumgebundene Cookies",async()=>{
 const denied=await request("/api/platform/room",{email:"reader@example.org",body:{room:"1"}});assert.equal(denied.status,403);
 const r=await request("/api/platform/room",{email:"trainer@example.org",body:{room:"1"}});assert.equal(r.status,200);
 const cookie=r.headers.get("Set-Cookie").split(";")[0];assert.match(cookie,/^vs_cloud_room_1=/);
 assert.equal((await verify(simEnv,cookie.split("=")[1],"1")).role,"control");
 assert.equal((await request("/api/room/1/state",{email:"trainer@example.org",cookie:cookie+"; CF_Authorization=private"})).status,200);
 assert.equal((await request("/api/room/2/state",{email:"trainer@example.org",cookie})).status,401);
 assert.equal((await request("/api/room/1/state",{email:"reader@example.org",cookie})).status,403);
 assert.equal((await request("/api/room/1/action",{email:"trainer@example.org",cookie,origin:"https://bad.example",body:{type:"start",version:0}})).status,403);
 assert.equal((await request("/api/room/1/logout",{email:"trainer@example.org",cookie,body:{}})).status,200);
 const logout=await request("/logout",{email:"trainer@example.org"});assert.equal(logout.headers.get("Location"),"/cdn-cgi/access/logout");assert.match(logout.headers.get("Set-Cookie"),/vs_cloud_room_1=/);assert.match(logout.headers.get("Set-Cookie"),/vs_cloud_room_2=/);
});
test("Wissen: Leserechte, Feedback und Redaktion getrennt; direkte API-Umgehung gesperrt",async()=>{
 const email="reader@example.org";
 assert.equal((await request("/wissen/",{email})).status,200);
 assert.equal((await request("/api/wissen/content/articles",{email})).status,200);
 assert.equal((await request("/api/wissen/feedback",{email,body:{title:"test"}})).status,200);
 assert.equal((await request("/api/wissen/content/articles",{email,method:"PUT",body:[]})).status,403);
 assert.equal((await request("/api/wissen/admin/history",{email})).status,403);
 assert.equal((await request("/wissen/administration.html",{email})).status,403);
 const admin="admin@example.org";
 assert.equal((await request("/api/wissen/content/articles",{email:admin,method:"PUT",body:[]})).status,200);
 assert.equal((await request("/api/wissen/feedback",{email,origin:"https://bad.example",body:{}})).status,403);
});
test("Prüfungsrouter behält Originalpfade, Medien und API getrennt",async()=>{
 const email="admin@example.org";
 assert.equal(await (await request("/pruefung/",{email})).text(),"/pruefung/index.html");
 assert.equal(await (await request("/pruefung/style.css",{email})).text(),"/pruefung/style.css");
 assert.equal(await (await request("/questions-media/test.png",{email})).text(),"/pruefung/questions-media/test.png");
 assert.equal((await (await request("/api/me",{email})).json()).exam,"/api/me");
 assert.equal((await request("/api/me",{email:"trainer@example.org"})).status,403);
 assert.equal((await request("/?room=1&resume=control",{email})).headers.get("Location"),"/vitasim/?room=1&resume=control");
});
test("Benutzerverwaltung: nur Admin, keine Selbstsperre, explizite Freigaben",async()=>{
 const b={email:"new@example.org",display_name:"Neu",active:true,wissen:true,redaktion:false,vitasim:false,pruefung:false,admin:false};
 assert.equal((await request("/api/platform/users",{email:"trainer@example.org"})).status,403);
 assert.equal((await request("/api/platform/users",{email:"trainer@example.org",body:b})).status,403);
 assert.equal((await request("/api/platform/users",{email:"admin@example.org",body:{...b,email:"admin@example.org"}})).status,400);
 assert.equal((await request("/api/platform/users",{email:"admin@example.org",body:b})).status,200);
 assert.equal((await request("/wissen/",{email:"new@example.org"})).status,200);
 assert.equal((await request("/pruefung/",{email:"new@example.org"})).status,403);
});
