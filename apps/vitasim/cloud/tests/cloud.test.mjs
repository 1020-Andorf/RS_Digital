import test from "node:test";
import assert from "node:assert/strict";
import worker,{TrainingRoom} from "../src/index.mjs";
import {initial,apply,view,LIMIT_MS} from "../src/state.mjs";
import {CASES} from "../src/cases.mjs";
import {issue,verify} from "../src/auth.mjs";
const step=(s,type,extra={},now=s.at)=>apply(s,{type,version:s.version,...extra},now);
test("Alle sieben Originalvorlagen importierbar",()=>{assert.equal(Object.keys(CASES).length,7);for(const id of Object.keys(CASES))assert.equal(initial(100,id).caseId,id);});
test("Verlauf, Pause, Fortsetzung, Vier-Stunden-Grenze",()=>{
 let s=step(initial(100),"start");s=step(s,"transition",{key:"hr",target:182,seconds:10});
 assert.equal(view(s,"control",5100).values.hr,132);
 s=step(s,"pause",{},5100);assert.equal(view(s,"control",15100).values.hr,132);
 s=step(s,"resume",{},15100);assert.equal(view(s,"control",20100).values.hr,182);
 assert.equal(view(s,"control",100+LIMIT_MS).phase,"stopped");
 assert.throws(()=>step(s,"set",{values:{hr:150}},100+LIMIT_MS),/nicht aktiv/);
});
test("Parameterfreigabe und Trennung vertraulicher Ausbilderdaten",()=>{
 let s=step(initial(100),"start");s=step(s,"visibility",{values:{hr:true}});s=step(s,"note",{text:"Testnotiz"});
 for(const role of ["monitor","ble"]){let v=view(s,role,100);assert.equal(v.values.hr,82);assert.equal(v.values.spo2,null);assert.equal(v.notes,undefined);assert.equal(v.caseName,undefined);}
 assert.equal(view(s,"control",100).notes.length,1);
 assert.throws(()=>apply(s,{type:"stop",version:0},100),/Veralteter/);
 assert.throws(()=>step(s,"set",{values:{spo2:101}}),/Ungültig/);
});
const env={SESSION_SECRET:"S".repeat(48),...Object.fromEntries(["1","2"].flatMap((n,i)=>["CONTROL","MONITOR","BLE"].map((r,j)=>["ROOM"+n+"_"+r,String(i*3+j).repeat(48)])))};
const instances=new Map();
env.ROOMS={idFromName:name=>name,get:name=>{if(!instances.has(name)){const m=new Map();instances.set(name,new TrainingRoom({storage:{get:async k=>structuredClone(m.get(k)),put:async(k,v)=>m.set(k,structuredClone(v))},getWebSockets:()=>[]},env));}return instances.get(name);}};
const host="https://pilot.example";
const req=(room,path,{method="GET",token,body,origin=host,headers={}}={})=>worker.fetch(new Request(host+"/api/room/"+room+"/"+path,{method,headers:{Origin:origin,...headers,...(token?{Cookie:"vs_cloud_room_"+room+"="+token}:{}),...(body?{"Content-Type":"application/json"}:{})},body:body?JSON.stringify(body):undefined}),env);
test("Signatur, Ablauf und Raumgrenze",async()=>{
 const token=await issue(env,"1","control",1000);assert.equal((await verify(env,token,"1",1001)).role,"control");
 assert.equal(await verify(env,token,"2",1001),null);assert.equal(await verify(env,token,"1",1000+LIMIT_MS),null);assert.equal(await verify(env,"a.b","1",1001),null);
});
test("HTTP-Routing, Rollen, getrennte Räume und Persistenz",async()=>{
 assert.equal((await req("1","state")).status,401);
 const login=await req("1","login",{method:"POST",body:{role:"control",code:env.ROOM1_CONTROL}});
 assert.equal(login.status,200);assert.match(login.headers.get("Set-Cookie"),/Secure; HttpOnly; SameSite=Strict/);
 const admin=login.headers.get("Set-Cookie").split(";")[0].split("=")[1];
 const monitor=await issue(env,"1","monitor"), other=await issue(env,"2","control");
 assert.equal((await req("1","login",{method:"POST",body:{role:"monitor",code:env.ROOM1_CONTROL}})).status,401);
 assert.equal((await req("1","action",{method:"POST",token:admin,origin:"https://other.invalid",body:{type:"start",version:0}})).status,403);
 assert.equal((await req("1","action",{method:"POST",token:monitor,headers:{"X-VS-Role":"control"},body:{type:"start",version:0}})).status,403);
 assert.equal((await req("1","cases",{token:monitor})).status,403);
 assert.equal((await req("3","state",{token:admin})).status,404);
 assert.equal((await req("2","state",{token:admin})).status,401);
 let s=await (await req("1","state",{token:admin})).json();
 assert.equal((await req("1","action",{method:"POST",token:admin,body:{type:"start",version:s.version}})).status,200);
 s=await (await req("1","state",{token:admin})).json();
 assert.equal(s.phase,"running");
 assert.equal((await (await req("2","state",{token:other})).json()).phase,"idle");
 assert.equal((await (await req("1","state",{token:monitor})).json()).values.hr,null);
 assert.equal((await req("1","action",{method:"POST",token:admin,body:{type:"start",version:0}})).status,409);
});
