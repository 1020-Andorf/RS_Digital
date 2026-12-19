"use strict";
const {spawn}=require("child_process");
const fs=require("fs"),os=require("os"),path=require("path"),http=require("http");
const root=path.resolve(__dirname,"..");
const tempRoot=fs.mkdtempSync(path.join(os.tmpdir(),"vitasim-beta1-"));
const tempData=path.join(tempRoot,"data");
fs.cpSync(path.join(root,"data"),tempData,{recursive:true});
// Expliziter Testfall: Standard darf nicht als Variantenindex 0 interpretiert werden.
const variantTestFile=path.join(tempData,"presets","anaphylaxie.json");
const variantTestPreset=JSON.parse(fs.readFileSync(variantTestFile,"utf8"));
variantTestPreset.variants=[{name:"Leicht",values:{hr:72,spo2:99},rhythm:"sinus"}];
fs.writeFileSync(variantTestFile,JSON.stringify(variantTestPreset));
const cprFixture={...variantTestPreset,id:'regression-cpr',name:'CPR Test',caseMode:'algorithm',algorithmId:'reanimation-erwachsene',values:{...variantTestPreset.values,hr:88,spo2:97,rr:16,systolic:117,diastolic:75,temp:36.7,etco2:4.5,glucose:105},variants:[]};
fs.writeFileSync(path.join(tempData,'presets','regression-cpr.json'),JSON.stringify(cprFixture));
const port=39201;
const child=spawn(process.execPath,[path.join(root,"app","server.js")],{cwd:root,env:{...process.env,PORT:String(port),VITASIM_DATA_DIR:tempData,VITASIM_ADMIN_PIN:"0000",SKILLTRAINING_PIN:"0000"},stdio:["ignore","pipe","pipe"]});
let stderr="";child.stderr.on("data",d=>stderr+=d);
function request(method,url,body){return new Promise((resolve,reject)=>{const payload=body===undefined?null:Buffer.from(JSON.stringify(body));const req=http.request({hostname:"127.0.0.1",port,path:url,method,timeout:3500,headers:payload?{"Content-Type":"application/json","Content-Length":payload.length}:{}},res=>{let b="";res.on("data",d=>b+=d);res.on("end",()=>{if(res.statusCode>=200&&res.statusCode<300)resolve({status:res.statusCode,body:b,headers:res.headers});else reject(new Error(`${method} ${url} -> ${res.statusCode}: ${b.slice(0,180)}`));});});req.on("error",reject);req.on("timeout",()=>req.destroy(new Error(`timeout ${method} ${url}`)));if(payload)req.write(payload);req.end();});}
const get=u=>request("GET",u), post=(u,b={})=>request("POST",u,b);
const json=r=>JSON.parse(r.body||"null");
async function wait(){for(let i=0;i<40;i++){try{return await get("/api/health")}catch{await new Promise(r=>setTimeout(r,150))}}throw new Error("Server start timeout: "+stderr)}
function assert(cond,msg){if(!cond)throw new Error(msg)}
(async()=>{try{
  const health=json(await wait());assert(health.ok,"health not ok");assert(String(health.version).includes("3.20.44"),"wrong version");
  for(const page of ["/","/library","/remote.html","/debriefing","/control","/display","/algorithms","/devices.html","/verwaltung","/notes","/connect"]){const r=await get(page);assert(/text\/html/.test(r.headers["content-type"]||""),`not html ${page}`);}
  const state=json(await get("/api/state"));assert(state.noteSessionToken,"notes session token missing");for(const k of ["hr","spo2","rr","systolic","diastolic"]){assert(k in state,`state missing ${k}`)}
  // Mastertablet + genau zwei zuweisbare Rollen: Monitor und Bewertung.
  const aStatus=json(await post("/api/device-hub/register",{id:"TEST-INSTRUCTOR-A",name:"Ausbilder A",path:"/"}));
  assert(aStatus.roomMaster===true&&aStatus.isMaster===true,"first device must become master");assert(aStatus.canManage===true,"master cannot manage room");
  await post("/api/device-hub/register",{id:"TEST-MONITOR",name:"Monitor",path:"/"});
  await post("/api/device-hub/assign",{masterId:"TEST-INSTRUCTOR-A",targetId:"TEST-MONITOR",roles:["monitor"],monitorMode:"nfs"});
  const monitorStatus=json(await post("/api/device-hub/register",{id:"TEST-MONITOR",name:"Monitor",path:"/"}));assert(monitorStatus.device.roles.includes("monitor"),"monitor role missing");assert(monitorStatus.device.monitorMode==="nfs","monitor initial mode missing");
  const routed=json(await post("/api/device-hub/send",{masterId:"TEST-INSTRUCTOR-A",role:"monitor",type:"navigate",path:"/display.html"}));assert(routed.routed===true,"monitor routing failed");
  await post("/api/device-hub/register",{id:"TEST-EVALUATOR",name:"Bewertung",path:"/"});await post("/api/device-hub/assign",{masterId:"TEST-INSTRUCTOR-A",targetId:"TEST-EVALUATOR",roles:["instructor-evaluation"]});
  const evalStatus=json(await post("/api/device-hub/register",{id:"TEST-EVALUATOR",name:"Bewertung",path:"/remote.html"}));assert(evalStatus.device.roles.includes("instructor-evaluation"),"evaluation role missing");assert(evalStatus.canManage===false,"evaluation role must not manage devices");
  await post('/api/device-hub/register',{id:'TEST-NOTES',name:'Notizgerät',path:'/'});
  await post('/api/device-hub/assign',{actorId:'TEST-INSTRUCTOR-A',targetId:'TEST-NOTES',role:'notes'});
  const noteRole=json(await post('/api/device-hub/register',{id:'TEST-NOTES',name:'Notizgerät',path:'/notes.html'}));
  assert(noteRole.device.role==='notes'&&noteRole.device.command===undefined,'notes role not assigned');
  await post('/api/debriefing/session/save',{caseName:'RS Fall',exercisePurpose:'RS-Prüfung',trainees:['Anna','Bert'],traineeRoles:['PO','GO'],criticalAssessments:{}});
  await post('/api/debriefing/assessment/patch',{kind:'critical',role:'PO',id:'tra-safety',patch:{level:'full',points:12,comment:'PO'}});
  await post('/api/debriefing/assessment/patch',{kind:'critical',role:'GO',id:'tra-safety',patch:{level:'partial',points:6,comment:'GO'}});
  const dual=json(await get('/api/debriefing/session'));
  assert(dual.criticalAssessments['tra-safety'].points===12,'PO changed by GO');
  assert(dual.roleAssessments.GO['tra-safety'].points===6,'GO assessment missing');
  assert(dual.trainees[0]==='Anna'&&dual.traineeRoles[1]==='GO','exam roles lost');
  // HLW-/DEFI: unabhängige GO/PO-Status müssen auch nach dem Server-Roundtrip bestehen bleiben.
  await post('/api/debriefing/assessment/patch',{kind:'algorithm',id:'step-0',patch:{poLevel:'full',goLevel:'partial',level:'full',poPoints:5,goPoints:2,poComment:'PO OK',goComment:'GO teilweise'}});
  const algoFirst=json(await get('/api/debriefing/session')).algorithmAssessments['step-0'];
  assert(algoFirst.poLevel==='full'&&algoFirst.goLevel==='partial','Algorithmus-PO/GO-Status nach GET verloren');
  assert(algoFirst.poPoints===5&&algoFirst.goPoints===2,'Algorithmus-PO/GO-Punkte nach GET verloren');
  await post('/api/debriefing/assessment/patch',{kind:'algorithm',id:'step-0',patch:{goLevel:'none',goComment:'GO nicht OK'}});
  const algoSecond=json(await get('/api/debriefing/session')).algorithmAssessments['step-0'];
  assert(algoSecond.poLevel==='full'&&algoSecond.goLevel==='none','Algorithmus-Teilupdate überschreibt PO/GO');
  assert(algoSecond.poPoints===5&&algoSecond.goPoints===2&&algoSecond.goComment==='GO nicht OK','Algorithmus-Bewertung nach Teilupdate verloren');
  await post('/api/debriefing/assessment/patch',{kind:'algorithm',id:'step-1',patch:{level:'partial',poLevel:'partial',goLevel:'partial',poPoints:3,goPoints:3,poComment:'Gemeinsam',goComment:'Gemeinsam'}});
  const shared=json(await get('/api/debriefing/session')).algorithmAssessments['step-1'];
  assert(shared.poLevel==='partial'&&shared.goLevel==='partial'&&shared.goPoints===3,'Gemeinsame Algorithmus-Bewertung nach GET verloren');

  const takeover=json(await post("/api/device-hub/master",{id:"TEST-EVALUATOR",pin:"0000"}));assert(takeover.isMaster===true&&takeover.canManage===true,"master takeover failed");
  const presets=json(await get("/api/presets"));assert(Array.isArray(presets)&&presets.length>0,"no presets");const pid=presets[0].id;assert(pid,"preset without id");
  const preset=json(await get("/api/preset?id="+encodeURIComponent(pid)));assert(preset.id===pid,"preset fetch mismatch");
  const measures=json(await get("/api/measure-catalog"));assert(Array.isArray(measures.groups)&&Array.isArray(measures.measures),"measure catalog invalid");
  const assess=json(await get("/api/assessment-catalog"));assert(Array.isArray(assess.actions),"assessment catalog invalid");
  const alg=json(await get("/api/algorithms"));assert(alg&&typeof alg==="object","algorithms invalid");
  const baseHr=Number(variantTestPreset.values.hr);
  const applyVariant=async variantIndex=>json(await post("/api/preset/apply",{id:"anaphylaxie",variantIndex}));
  const standard=await applyVariant(null);
  assert(standard.selectedVariant===""&&Number(standard.hr)===baseHr,"Standard faelschlich als erste Variante geladen");
  const leicht=await applyVariant(0);
  assert(leicht.selectedVariant==="Leicht"&&Number(leicht.hr)===72,"Explizite Variante Leicht wird nicht geladen");
  const back=await applyVariant(null);
  assert(back.selectedVariant===""&&Number(back.hr)===baseHr,"Rueckwechsel von Leicht auf Standard fehlerhaft");
  const missing=await post("/api/preset/apply",{id:"anaphylaxie"}).then(json);
  assert(missing.selectedVariant===""&&Number(missing.hr)===baseHr,"Fehlender Variantenindex soll Standard laden");
  await post("/api/session/reset",{presetId:pid});
  await post("/api/state",{hr:111,spo2:95});const changed=json(await get("/api/state"));assert(Number(changed.hr)===111&&Number(changed.spo2)===95,"state patch failed");
  await post("/api/transition",{key:"hr",target:99,seconds:0});
  await post("/api/recording/start",{});const rs=json(await get("/api/recording/status"));assert(rs.active===true,"recording did not start");
  await post("/api/documentation-event",{label:"Regressionstest",type:"marker"});
  // Recovery regression: keep a full running snapshot including measures when leaving.
  await post('/api/state',{running:true,hr:112,spo2:94,monitorModules:{hr:true,spo2:true}});
  await post('/api/checklist/assessment',{label:'Sauerstoffgabe',rating:'done',roles:['PO'],comment:'15 l/min'});
  const beforeLeave=json(await get('/api/state'));
  assert(beforeLeave.checklistAssessments['Sauerstoffgabe']?.rating==='done','documentation not recorded');
  await post('/api/training/leave',{});
  const saved=json(await get('/api/session/autosave/status'));
  assert(saved.available===true&&saved.running===true,'running autosave overwritten during leave');
  await post('/api/session/autosave/restore',{});
  const resumed=json(await get('/api/state'));
  assert(resumed.running===true,'restored session not running');
  assert(resumed.checklistAssessments['Sauerstoffgabe']?.comment==='15 l/min','restored measure documentation missing');
  assert(resumed.selectedPreset===beforeLeave.selectedPreset,'selected preset missing after restore');
  assert(resumed.monitorModules.hr===true&&resumed.monitorModules.spo2===true,'restored monitor modules missing');
  await post("/api/recording/stop",{});const rs2=json(await get("/api/recording/status"));assert(rs2.active===false,"recording did not stop");
  // CPR regression: monitors stay off before ROSC; ROSC unlocks manual activation,
  // but initially keeps all patient vital values hidden on connected monitors.
  const cprApplied=json(await post('/api/preset/apply',{id:'regression-cpr'}));
  assert(cprApplied.cprRoscActive===false,'CPR should start without ROSC');
  await post('/api/recording/start',{});
  const cprStart=json(await get('/api/state'));
  assert(cprStart.running===true&&cprStart.cprRoscActive===false,'CPR start state invalid');
  assert(Object.values(cprStart.monitorModules).every(v=>v===false),'CPR monitor modules must be off');
  await post('/api/state',{monitorModules:{hr:true,spo2:true}});
  const blocked=json(await get('/api/state'));
  assert(blocked.monitorModules.hr===false&&blocked.monitorModules.spo2===false,'CPR modules exposed before ROSC');
  const rosc=json(await post('/api/cpr/rosc',{}));
  assert(rosc.ok&&rosc.state.cprRoscActive&&!rosc.state.monitorModules.hr&&!rosc.state.monitorModules.spo2,'ROSC should unlock tiles without publishing patient vital values');
  assert(rosc.state.cprRoscAt>=0,'ROSC time missing');
  const roscRepeat=json(await post('/api/cpr/rosc',{}));
  assert(roscRepeat.alreadyActive===true,'ROSC must be idempotent');
  const cprAfter=json(await get('/api/state'));
  assert(cprAfter.cprRoscActive&&!cprAfter.monitorModules.nibp,'ROSC should persist without automatically enabling NIBP');
  await post('/api/state',{monitorModules:{hr:true,spo2:true}});
  const cprManuallyEnabled=json(await get('/api/state'));
  assert(cprManuallyEnabled.monitorModules.hr===true&&cprManuallyEnabled.monitorModules.spo2===true,'after ROSC the trainer must be able to enable selected vitals');
  assert(cprManuallyEnabled.monitorModules.nibp===false&&cprManuallyEnabled.monitorModules.temp===false,'enabling one vital must not reveal unrelated vitals');
  await post('/api/checklist/assessment',{label:'Sauerstoffgabe',rating:'done',roles:[],comment:'nach ROSC'});
  const cprDocumented=json(await get('/api/state'));
  assert(cprDocumented.checklistAssessments.Sauerstoffgabe?.comment==='nach ROSC','CPR post-ROSC measures were not persisted');
  await post('/api/recording/stop',{});
  await post('/api/preset/apply',{id:'regression-cpr'});
  const resetCpr=json(await get('/api/state'));
  assert(!resetCpr.cprRoscActive&&Object.values(resetCpr.monitorModules).every(v=>v===false),'new CPR must reset ROSC and monitor');
  // V3.20.5: free simulation initial values must be applied before first state broadcast.
  const free=json(await post("/api/free-simulation/start",{initialValues:{hr:103,spo2:93,rr:21,systolic:112,diastolic:74,temp:37.1,etco2:29,glucose:117,rhythm:"sinus"}}));
  assert(free.state.freeSimulationActive===true,"free simulation not started");
  assert(free.state.hr===103&&free.state.spo2===93&&free.state.systolic===112,"initial free values not applied");
  await post("/api/free-simulation/end",{});
  const auto=json(await get("/api/session/autosave/status"));assert(auto&&typeof auto==="object","autosave status invalid");
  const arch=json(await get("/api/session/archive"));assert(Array.isArray(arch),"archive list invalid");
  console.log("VitaSim RC regression test: OK");
}catch(e){console.error("VitaSim RC regression test: FAIL",e.message);if(stderr)console.error(stderr);process.exitCode=1;}finally{child.kill("SIGTERM");try{fs.rmSync(tempRoot,{recursive:true,force:true})}catch{}}})();
