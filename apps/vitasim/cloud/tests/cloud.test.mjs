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
const env={SESSION_SECRET:"S".repeat(48),...Object.fromEntries(["1","2","3"].flatMap((n,i)=>["CONTROL","MONITOR","BLE"].map((r,j)=>["ROOM"+n+"_"+r,String(i*3+j).repeat(48)])))};
const instances=new Map();
env.ROOMS={idFromName:name=>name,get:name=>{if(!instances.has(name)){const m=new Map();instances.set(name,new TrainingRoom({storage:{get:async k=>structuredClone(m.get(k)),put:async(k,v)=>{if(typeof k==="string")m.set(k,structuredClone(v));else for(const [a,b] of Object.entries(k))m.set(a,structuredClone(b));},delete:async keys=>keys.forEach(k=>m.delete(k)),list:async({prefix,limit=Infinity})=>new Map([...m].filter(([k])=>k.startsWith(prefix)).slice(0,limit).map(([k,v])=>[k,structuredClone(v)]))},getWebSockets:()=>[]},env));}return instances.get(name);}};
test.beforeEach(async()=>{const r=instances.get("room-3");if(r)await r.ctx.storage.delete(["instructors"]);});
const host="https://pilot.example";
const req=(room,path,{method="GET",token,body,origin=host,headers={}}={})=>worker.fetch(new Request(host+"/api/room/"+room+"/"+path,{method,headers:{Origin:origin,...headers,...(token?{Cookie:"vs_cloud_room_"+room+"="+token}:{}),...(body?{"Content-Type":"application/json"}:{})},body:body?JSON.stringify(body):undefined}),env);
test("Signatur, Ablauf und Raumgrenze",async()=>{
 const token=await issue(env,"1","control",1000);assert.equal((await verify(env,token,"1",1001)).role,"control");
 assert.equal(await verify(env,token,"2",1001),null);assert.equal(await verify(env,token,"1",1000+LIMIT_MS),null);assert.equal(await verify(env,"a.b","1",1001),null);
});
test("HTTP-Routing, Rollen, getrennte Räume und Persistenz",async()=>{
 assert.equal((await req("3","state")).status,401);
 const login=await req("3","login",{method:"POST",body:{role:"control",code:env.ROOM3_CONTROL}});
 assert.equal(login.status,200);assert.match(login.headers.get("Set-Cookie"),/Secure; HttpOnly; SameSite=Strict/);
 const admin=login.headers.get("Set-Cookie").split(";")[0].split("=")[1];
 const monitor=await issue(env,"3","monitor"), other=await issue(env,"2","monitor");
 assert.equal((await req("3","login",{method:"POST",body:{role:"monitor",code:env.ROOM3_CONTROL}})).status,401);
 assert.equal((await req("3","action",{method:"POST",token:admin,origin:"https://other.invalid",body:{type:"start",version:0}})).status,403);
 assert.equal((await req("3","action",{method:"POST",token:monitor,headers:{"X-VS-Role":"control"},body:{type:"start",version:0}})).status,403);
 assert.equal((await req("3","cases",{token:monitor})).status,403);
 assert.equal((await req("4","state",{token:admin})).status,404);
 assert.equal((await req("2","state",{token:admin})).status,401);
 let s=await (await req("3","state",{token:admin})).json();
 assert.equal((await req("3","action",{method:"POST",token:admin,body:{type:"start",version:s.version}})).status,200);
 s=await (await req("3","state",{token:admin})).json();
 assert.equal(s.phase,"running");
 assert.equal((await (await req("2","state",{token:other})).json()).phase,"idle");
 assert.equal((await (await req("3","state",{token:monitor})).json()).values.hr,null);
 assert.equal((await req("3","action",{method:"POST",token:admin,body:{type:"start",version:0}})).status,409);
 assert.equal((await req("3","action",{method:"POST",token:admin,body:{type:"stop",version:s.version}})).status,200);
});
test("Gemeinsame Bibliothek: CRUD, Revision, Zugriffsschutz, Variante und aktive Kopie",async()=>{
 const c1=await issue(env,"3","control"),c2=await issue(env,"3","control"),monitor=await issue(env,"3","monitor");
 const get=(room,path,token)=>req(room,path,{token});
 const post=(room,path,token,body)=>req(room,path,{token,method:"POST",body});
 const base=await (await get("3","case?id=normal",c1)).json();
 assert.equal(base.revision,0);assert.equal(base.preset.name,"Normal");
 const p={...base.preset,id:"cloud-test",name:"Cloud Test",variants:[{name:"Variante",values:{...base.preset.values,hr:130}}],autoTriggers:[],customDevelopments:base.preset.customDevelopments};
 const save={preset:p,images:[],sounds:[],expectedRevision:null};
 assert.equal((await post("3","case-save",monitor,save)).status,403);
 assert.equal((await post("3","case-save",c1,save)).status,200);
 assert.equal((await post("3","case-save",c1,save)).status,409);
 const shared=await (await get("3","case?id=cloud-test",c2)).json();
 assert.equal(shared.preset.name,"Cloud Test");
 const list=await (await get("3","cases",c2)).json();assert.ok(list.some(x=>x.id==="cloud-test"));
 let s=await (await get("3","state",c2)).json();
 const loaded=await post("3","action",c2,{type:"load",version:s.version,caseId:"cloud-test",variantIndex:0,preset:{name:"forged"}});
 assert.equal(loaded.status,200);s=await loaded.json();assert.equal(s.values.hr,130);assert.match(s.caseName,/Cloud Test/);
 assert.equal((await post("3","case-save",c1,{...save,preset:{...p,name:"Changed"},expectedRevision:shared.revision})).status,200);
 assert.match((await (await get("3","state",c2)).json()).caseName,/Cloud Test/);
 assert.equal((await post("3","case-delete",c1,{id:"cloud-test",expectedRevision:0})).status,409);
 assert.equal((await post("3","case-delete",c1,{id:"cloud-test",expectedRevision:1})).status,200);
 assert.equal((await get("3","case?id=cloud-test",c2)).status,404);
 assert.equal((await get("3","case?id=normal",monitor)).status,403);
});
test("Originale Ereignisse, Doku, Bewertung und Archiv nur für Ausbilder",async()=>{
 const c=await issue(env,"3","control"),ble=await issue(env,"3","ble");
 const act=async(type,extra={})=>{
  const s=await (await req("3","state",{token:c})).json();
  const r=await req("3","action",{method:"POST",token:c,body:{type,version:s.version,...extra}});
  assert.equal(r.status,200,JSON.stringify(await r.clone().json()));return r.json();
 };
 await act("start");let s=await act("event",{index:0});
 assert.equal(s.transitions.hr.target,98);assert.equal(s.documentation[0].type,"event");
 s=await act("measure",{id:"blutstillung",details:["Direkter Druck"],roles:["PO"]});
 assert.equal(s.documentation[1].type,"measure");s=await act("assessment",{id:"tra-safety",level:"full",subpoints:["sub-1"]});assert.equal(s.assessments["tra-safety"].level,"full");
 let filtered=await (await req("3","state",{token:ble})).json();assert.equal(filtered.documentation,undefined);assert.equal(filtered.caseDefinition,undefined);assert.equal(filtered.assessments,undefined);
 s=await act("stop");const archive=await (await req("3","archives",{token:c})).json();assert.ok(archive.some(a=>a.id===s.runId));
 assert.equal((await req("3","archives",{token:ble})).status,403);
 const saved=await (await req("3","archive?id="+s.runId,{token:c})).json();
 assert.equal(saved.documentation.length,2);assert.equal(saved.criticalAssessments["tra-safety"].subpoints["sub-1"].level,"full");
 await act("load",{caseId:"cpr-rosc-test"});await act("setup",{purpose:"RS-Prüfung"});await act("start");
 await act("algorithmPatch",{id:"step-0",patch:{poPoints:5,goPoints:3,goComment:"Test"}});
 await act("rosc");s=await act("stop");
 const cpr=await (await req("3","archive?id="+s.runId,{token:c})).json();
 assert.equal(cpr.algorithmAssessments["step-0"].goComment,"Test");assert.equal(cpr.cprRoscActive,true);
 const patch={id:s.runId,revision:0,type:"algorithmPatch",criterion:"step-0",patch:{goComment:"Nachbesprechung"}};
 assert.equal((await req("3","archive-save",{token:ble,method:"POST",body:patch})).status,403);
 assert.equal((await req("1","archive-save",{token:await issue(env,"1","control"),method:"POST",body:patch})).status,403);
 let updated=await req("3","archive-save",{token:c,method:"POST",body:patch});assert.equal(updated.status,200);updated=await updated.json();assert.equal(updated.algorithmAssessments["step-0"].goComment,"Nachbesprechung");
 assert.equal((await req("3","archive-save",{token:c,method:"POST",body:patch})).status,409);
 const review=await req("3","archive-save",{token:c,method:"POST",body:{id:s.runId,revision:1,type:"reflection",key:"takeaway",text:"Testreflexion"}});assert.equal(review.status,200);assert.equal((await review.json()).guided.takeaway,"Testreflexion");


});
test("Importierte Medien und versteckte Metadaten bleiben im Fall erhalten",async()=>{
 const c=await issue(env,"3","control");
 const builtin=await (await req("3","case?id=anaphylaxie",{token:c})).json();assert.ok(builtin.images.length);
 const p={...builtin.preset,id:"medientest",trainingGoal:"Test",extraField:{keep:true}};
 const save={preset:p,images:builtin.images,sounds:builtin.sounds,expectedRevision:null};
 assert.equal((await req("3","case-save",{token:c,method:"POST",body:save})).status,200);
 const rec=await (await req("3","case?id=medientest",{token:c})).json();
 assert.deepEqual(rec.images,builtin.images);assert.equal(rec.preset.extraField.keep,true);
 assert.equal((await req("3","case-save",{token:c,method:"POST",body:{...save,expectedRevision:0,images:[]}})).status,400);
});


test("Start aus Fallvorschau ist atomar, nutzt den Katalog und bewahrt das Archiv",async()=>{
 const token=await issue(env,"3","control");
 const call=async(cmd)=>req("3","action",{token,method:"POST",body:cmd});
 let s=await (await req("3","state",{token})).json();
 if(["running","paused"].includes(s.phase))s=await (await call({type:"stop",version:s.version})).json();
 const old=s;
 const cmd={type:"startCase",version:s.version,caseId:"anaphylaxie",variantIndex:null,purpose:"RS-Prüfung",participants:[{name:"Test PO",role:"PO"},{name:"Test GO",role:"GO"}]};
 assert.equal((await call({...cmd,variantIndex:999})).status,400);
 assert.equal((await (await req("3","state",{token})).json()).runId,old.runId);
 const r=await call(cmd);assert.equal(r.status,200);s=await r.json();assert.equal(s.phase,"running");assert.equal(s.caseId,"anaphylaxie");assert.equal(s.trainingMeta.purpose,"RS-Prüfung");assert.equal(s.trainingMeta.participants[1].role,"GO");assert.notEqual(s.runId,old.runId);
 assert.equal((await call({...cmd,version:s.version})).status,409);
 if(old.phase==="stopped")assert.equal((await req("3","archive?id="+old.runId,{token})).status,200);
});


test("RS-Prüfungsbeispiele: explizite Freigabe, alte Bezeichnung und Widerruf",async()=>{
 const token=await issue(env,"3","control");
 const list=async()=>await (await req("3","cases",{token})).json();
 const initial=await list();
 assert.equal(initial.find(x=>x.id==="anaphylaxie").rsExamExample,true);
 assert.equal(initial.find(x=>x.id==="asthma").rsExamExample,false);
 const rec=await (await req("3","case?id=asthma",{token})).json();
 const p={...rec.preset,id:"exam-flag-test",name:"Neues Szenario",rsExamExample:true};
 const save=async(preset,expectedRevision)=>req("3","case-save",{token,method:"POST",body:{preset,images:rec.images,sounds:rec.sounds,expectedRevision}});
 const created=await save(p,null);assert.equal(created.status,200);const row=await created.json();
 assert.equal((await list()).find(x=>x.id===p.id).rsExamExample,true);
 assert.equal((await save({...p,rsExamExample:"true"},row.revision)).status,400);
 const saved=await save({...p,name:"Fall – Prüfungsbeispiel",rsExamExample:false},row.revision);assert.equal(saved.status,200);
 assert.equal((await list()).find(x=>x.id===p.id).rsExamExample,false);
});

test("Schwierigkeitsstufen werden gespeichert, gelistet und für Altfälle neutral vorbelegt",async()=>{
 const token=await issue(env,"3","control");
 const rec=await (await req("3","case?id=asthma",{token})).json();
 assert.equal(rec.preset.difficulty,"unrated");
 const list=async()=>await (await req("3","cases",{token})).json();
 assert.equal((await list()).find(x=>x.id==="asthma").difficulty,"unrated");
 const p={...rec.preset,id:"difficulty-test",name:"Schwierigkeitsstufen-Test"};
 const save=async(preset,expectedRevision)=>req("3","case-save",{token,method:"POST",body:{preset,images:rec.images,sounds:rec.sounds,expectedRevision}});
 delete p.difficulty;
 let res=await save(p,null);assert.equal(res.status,200);let row=await res.json();assert.equal(row.preset.difficulty,"unrated");
 for(const difficulty of ["easy","medium","hard","unrated"]){
  res=await save({...p,difficulty},row.revision);assert.equal(res.status,200);row=await res.json();
  assert.equal(row.preset.difficulty,difficulty);
  assert.equal((await list()).find(x=>x.id===p.id).difficulty,difficulty);
 }
 for(const difficulty of ["constructor","invalid",null,["easy"]])assert.equal((await save({...p,difficulty},row.revision)).status,400);
});

test("Fallpaket über 2 MiB: Speichern, raumübergreifend lesen und zu große Pakete ablehnen",async()=>{
 const token=await issue(env,"3","control"),other=await issue(env,"3","control"),monitor=await issue(env,"3","monitor");
 const base=await (await req("3","case?id=normal",{token})).json();
 // Synthetische WAV-Datei: 1.5 MiB PCM plus Header, Base64 ergibt etwas mehr als 2 MiB.
 const pcm=1536*1024, wav=Buffer.alloc(44+pcm);
 wav.write("RIFF",0);wav.writeUInt32LE(wav.length-8,4);wav.write("WAVEfmt ",8);wav.writeUInt32LE(16,16);
 wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(16000,24);wav.writeUInt32LE(32000,28);
 wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write("data",36);wav.writeUInt32LE(pcm,40);
 const sound={name:"test.wav",data:"data:audio/wav;base64,"+wav.toString("base64")};
 const preset={...base.preset,id:"large-import-test",name:"Großes Importpaket",images:[],sounds:[sound.name]};
 const pack={preset,images:[],sounds:[sound],expectedRevision:null};
 const post=(body,who=token)=>req("3","case-save",{token:who,method:"POST",body});
 assert.ok(Buffer.byteLength(JSON.stringify(pack))>2*1024*1024);
 assert.equal((await post(pack,monitor)).status,403);
 const saved=await post(pack);assert.equal(saved.status,200);const rec=await saved.json();
 const shared=await (await req("3","case?id="+preset.id,{token:other})).json();
 assert.equal(shared.sounds[0].data,sound.data);assert.equal(shared.revision,rec.revision);
 const second={...sound,name:"second.wav"};
 const tooLarge={...pack,preset:{...preset,sounds:[sound.name,second.name]},sounds:[sound,second],expectedRevision:rec.revision};
 assert.ok(Buffer.byteLength(JSON.stringify(tooLarge))>3*1024*1024);
 assert.equal((await post(tooLarge)).status,413);
 assert.equal((await (await req("3","case?id="+preset.id,{token})).json()).revision,rec.revision);
});

test("CPR-Import: vorhandene Checklisten werden korrekt zugeordnet, unbekannte IDs abgewiesen",async()=>{
 const token=await issue(env,"3","control");
 const base=await (await req("3","case?id=cpr-rosc-test",{token})).json();
 const preset={...base.preset,id:"cpr_import_test",name:"CPR Import Kind",algorithmId:"reanimation-kind"};
 const save=p=>req("3","case-save",{token,method:"POST",body:{preset:p,images:[],sounds:[],expectedRevision:null}});
 assert.equal((await save({...preset,algorithmId:"private-checklist"})).status,400);
 assert.equal((await save({...preset,algorithmId:""})).status,400);
 assert.equal((await save(preset)).status,200);
 const rec=await (await req("3","case?id="+preset.id,{token})).json();
 assert.equal(rec.preset.algorithmId,"reanimation-kind");assert.equal(rec.preset.caseMode,"algorithm");
 assert.equal(initial(100,preset.id,rec.preset).caseDefinition.algorithmId,"reanimation-kind");
 assert.throws(()=>initial(100,preset.id,{...rec.preset,algorithmId:"unknown"}),/CPR-Checkliste/);
});
test("Archiv leeren: explizite Bestätigung, Rollen- und Raumgrenze, aktive Trainings geschützt",async()=>{
 const token=await issue(env,"3","control"),other=await issue(env,"1","control"),monitor=await issue(env,"3","monitor");
 const clear=(who,body={confirm:"LEEREN"},origin=host)=>req("3","archive-clear",{token:who,method:"POST",body,origin});
 assert.equal((await clear(monitor)).status,403);
 assert.equal((await clear(other)).status,401);
 assert.equal((await clear(token,{})).status,400);
 assert.equal((await clear(token,{confirm:"LEEREN"},"https://other.invalid")).status,403);
 const action=async(type)=>{const s=await (await req("3","state",{token})).json();const r=await req("3","action",{token,method:"POST",body:{type,version:s.version,...(type==="load"?{caseId:"normal"}:{})}});assert.equal(r.status,200);return r.json();};
 let state=await (await req("3","state",{token})).json();
 if(["running","paused"].includes(state.phase))await action("stop");
 await action("load");state=await action("start");
 assert.equal((await clear(token)).status,409);
 await action("stop");
 const otherBefore=await req("1","archives",{token:other});assert.equal(otherBefore.status,403);
 const before=await (await req("3","archives",{token})).json();assert.ok(before.length>0);
 const result=await clear(token);assert.equal(result.status,200);assert.equal((await result.json()).deleted,before.length);
 assert.deepEqual(await (await req("3","archives",{token})).json(),[]);
 assert.equal((await req("1","archives",{token:other})).status,403);
 assert.equal((await req("3","archive?id="+before[0].id,{token})).status,404);
 assert.equal((await (await req("3","state",{token})).json()).phase,"idle");
});

test("Prüfungsräume sperren PIN-Steuerung und alte Control-Tokens, BLE bleibt getrennt",async()=>{
 for(const room of ["1","2"]){
  assert.equal((await req(room,"login",{method:"POST",body:{role:"control",code:env["ROOM"+room+"_CONTROL"]}})).status,403);
  const old=await issue(env,room,"control");
  assert.equal((await req(room,"state",{token:old})).status,403);
  assert.equal((await req(room,"action",{token:old,method:"POST",body:{type:"freeStart",version:0}})).status,403);
  const ble=await issue(env,room,"ble");assert.equal((await req(room,"state",{token:ble})).status,200);
  assert.equal((await req("3","state",{token:ble})).status,401);
 }
 const token=await issue(env,"3","control");
 assert.equal((await req("3","cases",{token})).status,200);
});

test("Ein Steuergerät, weitere Ausbilder beobachten; Raumwechsel und Lease",async()=>{
 const a=await issue(env,"3","control"),b=await issue(env,"3","control"),monitor=await issue(env,"3","monitor");
 const presence=(token,body={})=>req("3","presence",{token,method:"POST",body});
 assert.deepEqual(await (await presence(a)).json(),{controller:true,count:1});
 assert.deepEqual(await (await presence(b)).json(),{controller:false,count:2});
 assert.equal((await presence(monitor)).status,403);
 const s=await (await req("3","state",{token:b})).json();
 assert.equal((await req("3","action",{token:b,method:"POST",body:{type:"stop",version:s.version}})).status,403);
 assert.deepEqual(await (await presence(a)).json(),{controller:true,count:2});
 await presence(a,{leave:true});
 assert.deepEqual(await (await presence(b)).json(),{controller:true,count:1});
 const room=instances.get("room-3");
 assert.deepEqual(await room.presence("test-lease",false,Date.now()+36000),{controller:true,count:1});
});

test("Katalogverwaltung: Maßnahme, feste Version, Papierkorb und Wiederherstellung",async()=>{
 const store=env.ROOMS.get("expanded-catalog-test"),call=(path,body)=>store.fetch(new Request("https://room.internal/catalog/"+path,{method:body?"POST":"GET",headers:{"X-VS-Role":"control","X-VS-Expiry":String(Date.now()+60000)},body:body?JSON.stringify(body):undefined}));
 const c=await (await call("training-catalog")).json();
 const m={id:"test-massnahme",label:"Testmaßnahme",group:"A",level:"RS",fields:[{label:"Art",options:["A"]}]};
 assert.equal((await call("measure-save",{revision:c.measures.revision||0,measure:m})).status,200);
 assert.equal((await call("measure-save",{revision:0,measure:m})).status,409);
 const b=await (await call("case?id=normal")).json();
 const pack={...b,preset:{...b.preset,id:"new-history-test",name:"Version 1"},expectedRevision:null};
 const saved=await (await call("case-save",pack)).json();
 const second=await (await call("case-save",{...pack,preset:{...pack.preset,name:"Version 2"},expectedRevision:saved.revision})).json();
 assert.equal((await call("case-delete",{id:pack.preset.id,expectedRevision:second.revision})).status,200);
 const hist=await (await call("history?id="+pack.preset.id)).json();assert.equal(hist.deleted,true);assert.equal(hist.versions.length,2);
 assert.equal((await call("restore",{id:pack.preset.id,expectedRevision:hist.revision,revision:saved.revision})).status,200);
 assert.equal((await (await call("case?id="+pack.preset.id)).json()).preset.name,"Version 1");
 const catalog=(await (await call("training-catalog")).json()).measures;
 let state=apply(initial(100),{type:"load",version:0,caseId:"normal",measureCatalog:catalog},100,b.preset);
 state=step(state,"start");state=step(state,"measure",{id:m.id,details:["A"]});
 assert.equal(state.documentation.at(-1).id,m.id);assert.equal(view(state,"monitor").measureCatalog,undefined);
 const standard=catalog.measures.find(x=>x.id==="sauerstoffgabe");
 const revised={...standard,level:standard.level||"all",fields:[{label:"Testgruppe",options:["Test A","Test B"]}]};
 const update=await call("measure-save",{revision:catalog.revision,measure:revised});assert.equal(update.status,200);
 const newCatalog=await update.json();
 assert.deepEqual(newCatalog.measures.find(x=>x.id===standard.id).fields,revised.fields);
 assert.deepEqual(state.measureCatalog.measures.find(x=>x.id===standard.id).fields,standard.fields);
 let following=apply(initial(200),{type:"load",version:0,caseId:"normal",measureCatalog:newCatalog},200,b.preset);
 following=step(following,"start");following=step(following,"measure",{id:standard.id,details:["Test B"]});
 assert.deepEqual(following.documentation.at(-1).details,["Test B"]);

});
test("Beobachter synchronisiert unabhängig vom Steuergerät und kann keine anderen Beobachtungen überschreiben",async()=>{
 const owner=await issue(env,"3","control"),observer=await issue(env,"3","control"),monitor=await issue(env,"3","monitor");
 const post=(path,token,body)=>req("3",path,{method:"POST",token,body});
 let s=await (await req("3","state",{token:owner})).json();
 if(["running","paused"].includes(s.phase)){await post("action",owner,{type:"stop",version:s.version});s=await (await req("3","state",{token:owner})).json();}
 const started=await post("action",owner,{type:"startCase",caseId:"normal",version:s.version,participants:[],purpose:"Übungsabend"});assert.equal(started.status,200);s=await started.json();
 const id=s.runId,b={runId:id,revision:1,rows:{A:{mark:"yes",comment:"Test",time:"00:01"}},text:"Notiz"};
 assert.equal((await post("observation",monitor,b)).status,403);
 assert.equal((await post("observation",observer,b)).status,200);
 assert.equal((await post("observation",owner,{...b,text:"Steuergerät"})).status,200);
 assert.equal((await post("action",owner,{type:"stop",version:s.version})).status,200);
 assert.equal((await post("observation",observer,{...b,revision:2,text:"Nachtrag"})).status,200);
 assert.equal((await post("observation",observer,{...b,text:"Veraltet"})).status,200);
 const a=await (await req("3","archive?id="+id,{token:owner})).json();
 assert.equal(a.observers.length,2);assert.equal(a.observers[0].text,"Nachtrag");assert.equal(a.observers[0].device,undefined);
});

test("Übungsabend: Plan-Revision, Prüfungsbeispiel als Training und serverseitiger Startbezug",async()=>{
 const room=env.ROOMS.get("shared-catalog-v1"),call=(path,body)=>room.fetch(new Request("https://room.internal/catalog/"+path,{method:body?"POST":"GET",headers:{"X-VS-Role":"control","X-VS-Expiry":String(Date.now()+60000)},body:body?JSON.stringify(body):undefined}));
 const b={title:"Testabend",course:"Kurs",date:"2026-12-25",expectedRevision:null,steps:[{kind:"task",title:"Einführung",minutes:15},{kind:"case",title:"Fall",minutes:30,caseId:"anaphylaxie"}]};
 const saved=await call("plan-save",b);assert.equal(saved.status,200);const plan=await saved.json();
 assert.equal((await call("plan-save",{...b,id:plan.id})).status,409);
 assert.equal((await call("plan-save",{...b,date:"2026-02-31"})).status,400);
 const token=await issue(env,"3","control");let s=await (await req("3","state",{token})).json();
 if(["running","paused"].includes(s.phase)){await req("3","action",{token,method:"POST",body:{type:"stop",version:s.version}});s=await (await req("3","state",{token})).json();}
 const cmd={type:"startCase",version:s.version,caseId:"anaphylaxie",purpose:"Übungsabend",participants:[],planId:plan.id,planRevision:plan.revision,planStep:1};
 assert.equal((await req("3","action",{token,method:"POST",body:{...cmd,planStep:0}})).status,409);
 const started=await req("3","action",{token,method:"POST",body:cmd});assert.equal(started.status,200);s=await started.json();assert.equal(s.trainingMeta.plan.id,plan.id);assert.equal(s.caseDefinition.rsExamExample,true);assert.ok(!s.examId);assert.equal(s.trainingMeta.purpose,"Übungsabend");
 const stopped=await req("3","action",{token,method:"POST",body:{type:"stop",version:s.version}});assert.equal(stopped.status,200);
 const archives=await (await req("3","archives",{token})).json();assert.ok(archives.some(x=>x.id===s.runId&&x.plan.id===plan.id));
 const ended=await stopped.json();
 const practiceExam=await req("3","action",{token,method:"POST",body:{...cmd,version:ended.version,purpose:"RS-Prüfung"}});assert.equal(practiceExam.status,200);
 const examRun=await practiceExam.json();assert.equal(examRun.trainingMeta.plan.id,plan.id);assert.equal(examRun.trainingMeta.purpose,"RS-Prüfung");assert.ok(!examRun.examId);
 assert.equal((await req("3","action",{token,method:"POST",body:{type:"stop",version:examRun.version}})).status,200);

 assert.equal((await call("plan-delete",{id:plan.id,expectedRevision:plan.revision})).status,200);
});
test("Leitstellenanforderung: Ankunft an Simulationszeit gebunden, Pause und Archiv; Befundfreigabe bleibt privat",async()=>{
 const {settleAutomation,alarmAt}=await import("../src/state.mjs");
 const p={...CASES.normal,findings:[{title:"Testbefund",text:"Simulationsbefund",image:""}]};
 let s=step(initial(100,"normal",p),"start");
 s=step(s,"dispatchRequest",{kind:"notarzt",minutes:2,message:"Testantwort"});
 assert.equal(alarmAt(s),120100);
 s=step(s,"revealFinding",{index:0});
 assert.deepEqual(s.revealedFindings,[0]);assert.equal(view(s,"monitor").revealedFindings,undefined);assert.equal(view(s,"ble").dispatchRequests,undefined);
 s=step(s,"pause",{},60100);assert.equal(settleAutomation(s,180100).state.dispatchRequests[0].status,"pending");
 s=step(s,"resume",{},180100);assert.equal(alarmAt(s),240100);
 const settled=settleAutomation(s,240100);assert.equal(settled.changed,true);assert.equal(settled.state.dispatchRequests[0].status,"arrived");assert.ok(settled.state.documentation.some(x=>x.label.includes("Eingetroffen")));
 const exam={...s,examId:"test"};assert.throws(()=>step(exam,"dispatchRequest",{kind:"notarzt",minutes:2,message:""}),/Übungsbetrieb/);
});

test("Vorlagen ohne Datum bleiben von laufbaren Übungsabenden getrennt",async()=>{
 const room=env.ROOMS.get("shared-catalog-v1"),call=(path,body)=>room.fetch(new Request("https://room.internal/catalog/"+path,{method:body?"POST":"GET",headers:{"X-VS-Role":"control","X-VS-Expiry":String(Date.now()+60000)},body:body?JSON.stringify(body):undefined}));
 const b={title:"Vorlage",course:"Kurs",expectedRevision:null,steps:[{kind:"case",title:"Fall",minutes:25,caseId:"anaphylaxie"}]};
 const r=await call("template-save",b);assert.equal(r.status,200);const t=await r.json();assert.equal(t.date,"");
 const token=await issue(env,"3","control");assert.ok((await (await req("3","templates",{token})).json()).some(x=>x.id===t.id));
 assert.ok(!(await (await call("plans")).json()).some(x=>x.id===t.id));
 assert.equal((await call("template-save",{...b,id:t.id})).status,409);
 assert.equal((await req("3","template-save",{method:"POST",token,body:b})).status,404);
 assert.equal((await req("3","templates",{token:await issue(env,"3","monitor")})).status,403);
 const copy=await (await call("plan-save",{...b,date:"2027-01-10"})).json();assert.notEqual(copy.id,t.id);assert.deepEqual(copy.steps,t.steps);
 assert.equal((await call("template-delete",{id:t.id,expectedRevision:t.revision})).status,200);
 assert.ok((await (await call("plans")).json()).some(x=>x.id===copy.id));
 await call("plan-delete",{id:copy.id,expectedRevision:copy.revision});
});
test("Medikamentenbefund: strukturierte Daten, exklusive Bilder und dokumentierte Freigabe",async()=>{
 const {validatePackage}=await import("../src/catalog.mjs");
 const image={name:"pack.png",data:"data:image/png;base64,AAAA"};
 const medication={kind:"medication",title:"Medikamentenliste",text:"Fiktive Fallinformation",image:"",medications:[{name:"Testpräparat",strength:"",schedule:"",note:"",image:"pack.png"}]};
 const preset={...structuredClone(CASES.normal),id:"medtest",images:["pack.png"],sounds:[],introImages:["pack.png"],monitorImages:["pack.png"],findings:[medication]};
 const pack=validatePackage({preset,images:[image],sounds:[]});assert.deepEqual(pack.preset.introImages,[]);assert.deepEqual(pack.preset.monitorImages,[]);assert.equal(pack.preset.findings[0].medications[0].name,"Testpräparat");
 assert.throws(()=>validatePackage({preset:{...preset,findings:[{...medication,medications:[{...medication.medications[0],name:""}]}]},images:[image]}),/Medikamentenliste/);
 assert.throws(()=>validatePackage({preset:{...preset,findings:[{...medication,medications:[{...medication.medications[0],image:"fehlend.png"}]}]},images:[image]}),/Medikamentenliste/);
 let s=step(initial(100,"medtest",pack.preset),"start");s=step(s,"revealFinding",{index:0});s=step(s,"revealFinding",{index:0});assert.equal(s.documentation.filter(x=>x.label.includes("Medikamentenliste")).length,1);assert.equal(view(s,"monitor").caseDefinition,undefined);assert.throws(()=>step({...s,examId:"exam"},"revealFinding",{index:0}),/Übungsbetrieb/);
});

test("Gerätestatus nur für berechtigte Raumsteuerung, abgelaufene/geschlossene Sockets zählen nicht",async()=>{
 const token=await issue(env,"3","control"),monitor=await issue(env,"3","monitor");
 assert.equal((await req("3","room-status")).status,401);
 assert.equal((await req("3","room-status",{token:monitor})).status,403);
 assert.equal((await req("2","room-status",{token})).status,401);
 const r=env.ROOMS.get("room-3"),original=r.ctx.getWebSockets,at=Date.now();
 r.ctx.getWebSockets=()=>[
  {readyState:1,deserializeAttachment:()=>({role:"monitor",exp:at+60000})},
  {readyState:1,deserializeAttachment:()=>({role:"ble",exp:at+60000})},
  {readyState:3,deserializeAttachment:()=>({role:"monitor",exp:at+60000})},
  {readyState:1,deserializeAttachment:()=>({role:"ble",exp:at-1})}
 ];
 try{await req("3","presence",{token,method:"POST",body:{}});const result=await req("3","room-status",{token});assert.equal(result.status,200);const status=await result.json();assert.equal(status.controller,true);assert.equal(status.monitors,1);assert.equal(status.ble,1);assert.ok(status.checkedAt>=at);}
 finally{r.ctx.getWebSockets=original;}
});

test("Smart-TV: Einmalcode, Raumgrenze, Bildschirmfreigabe und Gerätezahl",async()=>{
 const owner=await issue(env,"3","control"),observer=await issue(env,"3","control");
 const post=(path,token,body,room="3")=>req(room,path,{method:"POST",token,body});
 assert.equal((await post("presence",owner,{})).status,200);
 const pair=await (await post("presentation-pair",owner,{})).json();
 assert.match(pair.code,/^\d{4}$/);
 assert.equal((await post("presentation-pair",observer,{})).status,403);
 assert.equal((await post("login",null,{role:"monitor",pairCode:pair.code},"2")).status,401);
 const login=await post("login",null,{role:"monitor",pairCode:pair.code});
 assert.equal(login.status,200);
 const tv=login.headers.get("Set-Cookie").split(";")[0].split("=")[1];
 assert.equal((await verify(env,tv,"3")).role,"monitor");
 assert.equal((await post("login",null,{role:"monitor",pairCode:pair.code})).status,401);
 assert.equal((await post("presentation",tv,{mode:"black"})).status,403);
 assert.equal((await req("3","cases",{token:tv})).status,403);
 assert.equal((await post("presentation",observer,{mode:"black"})).status,403);
 assert.equal((await post("presentation",owner,{mode:"black"})).status,200);
 let display=await (await req("3","presentation",{token:tv})).json();
 assert.equal(display.mode,"black");assert.equal(display.notes,undefined);assert.equal(display.caseName,undefined);
 assert.ok((await (await req("3","room-status",{token:owner})).json()).monitors>=1);
 assert.equal((await req("3","presentation-media?id=wrong",{token:tv})).status,404);
 assert.equal((await req("2","presentation",{token:tv})).status,401);
 assert.equal((await post("presentation",owner,{mode:"auto"})).status,200);
 display=await (await req("3","presentation",{token:tv})).json();
 assert.ok(["vitals","standby"].includes(display.mode));
 const guarded=await (await post("presentation-pair",owner,{})).json();
 const wrong=guarded.code==="0000"?"0001":"0000";
 for(let i=0;i<3;i++)assert.equal((await post("login",null,{role:"monitor",pairCode:wrong})).status,401);
 assert.equal((await post("login",null,{role:"monitor",pairCode:guarded.code})).status,401);
 const expired=await (await post("presentation-pair",owner,{})).json();
 const instance=instances.get("room-3"),stored=await instance.ctx.storage.get("presentation-pair");
 await instance.ctx.storage.put("presentation-pair",{...stored,until:Date.now()-1});
 assert.equal((await post("login",null,{role:"monitor",pairCode:expired.code})).status,401);
});

test("Smart-TV: sichere Projektionsdaten, Bilder, Debriefing und Neustart",async()=>{
 const {makeDisplay,publicDisplay,QUESTIONS}=await import("../src/presentation.mjs");
 const now=Date.now(),s=initial(now),record={id:"test",revision:1,preset:{dispatch:{keyword:"Fiktive Meldung",instructorText:"Lösung"},instructorText:"Lösung",introImages:["one.png","med.png"],findings:[{image:"med.png"}]},images:[{name:"one.png",data:"data:image/png;base64,AAAA"},{name:"med.png",data:"data:image/png;base64,BBBB"}]};
 assert.equal(publicDisplay(s,null,now).mode,"standby");
 const dispatch=await makeDisplay(s,{mode:"dispatch"},record,now);
 assert.deepEqual(publicDisplay(s,dispatch,now).content.fields,[["keyword","Fiktive Meldung"]]);
 assert.doesNotMatch(JSON.stringify(publicDisplay(s,dispatch,now)),/Lösung|caseId|notes/);
 const picture=await makeDisplay(s,{mode:"intro-image",name:"one.png"},record,now);
 assert.equal(publicDisplay(s,picture,now).media,true);
 assert.equal(publicDisplay(s,picture,now).data,undefined);
 await assert.rejects(makeDisplay(s,{mode:"intro-image",name:"med.png"},record,now),/nicht freigegeben/);
 let live=step(s,"start",{},now);live=step(live,"visibility",{values:{hr:true}},now);
 assert.equal(publicDisplay(live,picture,now).mode,"vitals");
 const vitals=publicDisplay(live,null,now);assert.equal(vitals.values.hr,82);assert.equal(vitals.values.spo2,null);
 live=step(live,"measure",{id:"blutstillung"},now+1000);
 const stopped=step(live,"stop",{},now+2000);
 assert.equal(publicDisplay(stopped,null,now).mode,"standby");
 const review=await makeDisplay(stopped,{mode:"question",index:3},null,now);
 assert.equal(publicDisplay(stopped,review,now).content.text,QUESTIONS[3]);
 assert.equal(publicDisplay(initial(now),review,now).mode,"standby");
 const history=await makeDisplay(stopped,{mode:"history"},null,now);
 assert.ok(publicDisplay(stopped,history,now).content.rows.length>0);assert.deepEqual(history.content.markers,[{t:1000}]);
 assert.doesNotMatch(JSON.stringify(publicDisplay(stopped,history,now)),/notes|trainingMeta|caseName|documentation/);
 await assert.rejects(makeDisplay({...stopped,examId:"secret"},{mode:"question",index:0},null,now),/Prüfungsinhalte/);
});

test("Übungstag mit zwei getrennten Patienten und Fallprüfung je Fernbedienung",async()=>{
 const catalog=env.ROOMS.get("shared-catalog-v1");
 const save=caseB=>catalog.fetch(new Request("https://room.internal/catalog/plan-save",{method:"POST",headers:{"X-VS-Role":"control","X-VS-Expiry":String(Date.now()+60000)},body:JSON.stringify({title:"Übungstag",format:"day",startTime:"08:30",course:"",date:"2027-01-16",expectedRevision:null,steps:[{title:"Zwei Teams",kind:"case",minutes:40,caseId:"normal",caseB}]})}));
 assert.equal((await save("fehlt")).status,400);
 const plan=await (await save("anaphylaxie")).json();
 assert.equal(plan.format,"day");assert.equal(plan.startTime,"08:30");
 const a=await issue(env,"3","control"),b=await issue(env,"3","control");
 assert.equal((await req("3","b/state",{token:await issue(env,"3","monitor")})).status,403);
 assert.equal((await req("3","b/state")).status,401);
 const read=async path=>(await req("3",path+"state",{token:path?b:a})).json();
 const send=async(path,body)=>req("3",path+"action",{token:path?b:a,method:"POST",body:{...body,version:(await read(path)).version}});
 const cmd={type:"startCase",caseId:"normal",purpose:"Übungsabend",participants:[],planId:plan.id,planRevision:plan.revision,planStep:0};
 assert.equal((await send("b/",cmd)).status,409);
 assert.equal((await send("",cmd)).status,200);
 assert.equal((await send("b/",{...cmd,caseId:"anaphylaxie"})).status,200);
 assert.equal((await read("")).trainingMeta.plan.patient,"A");
 assert.equal((await read("b/")).trainingMeta.plan.patient,"B");
 assert.equal((await send("",{type:"pause"})).status,200);
 assert.equal((await read("b/")).phase,"running");
 for(const path of ["","b/"])assert.equal((await send(path,{type:"stop"})).status,200);

 const joint={...cmd,together:true},ready={...joint,caseId:"anaphylaxie",participants:[{name:"Team B",role:"PO"}]};
 assert.equal((await send("",joint)).status,409);
 const pending=await (await send("b/",ready)).json();
 assert.ok(pending.waiting);
 assert.equal((await read("b/")).phase,"stopped");
 await send("b/",{type:"pairCancel",token:pending.token});
 assert.equal((await send("",joint)).status,409);
 const again=await (await send("b/",ready)).json();
 assert.equal((await send("",joint)).status,200);
 const left=await read(""),right=await read("b/");
 assert.ok(left.startedAt&&left.phase==="running"&&right.phase==="running");
 assert.equal(left.startedAt,right.startedAt);
 assert.equal(right.trainingMeta.participants[0].name,"Team B");
 assert.equal((await (await send("b/",{type:"pairPoll",token:again.token})).json()).started,right.runId);
 for(const path of ["","b/"])assert.equal((await send(path,{type:"stop"})).status,200);
});
