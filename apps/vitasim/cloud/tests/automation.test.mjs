import test from "node:test";
import assert from "node:assert/strict";
import {initial,apply,settleAutomation,alarmAt,view,LIMIT_MS} from "../src/state.mjs";
import {CASES} from "../src/cases.mjs";
import {validatePackage,builtin} from "../src/catalog.mjs";
import {TrainingRoom} from "../src/index.mjs";
const step=(s,type,extra={},now=s.at)=>apply(s,{type,version:s.version,...extra},now);
const rule=(id,conditions,extra={})=>({id,name:id,enabled:true,once:true,logic:"and",delaySec:0,conditions,action:{event:"custom:0"},...extra});
const fresh=(rs,now=1000)=>initial(now,"normal",{...structuredClone(CASES.normal),autoTriggers:rs});
test("Zeit und Verzögerung folgen der aktiven Trainingszeit auch nach Pause",()=>{
 let s=step(fresh([rule("timer",[{type:"time",seconds:10}],{delaySec:5})]),"start");
 assert.equal(alarmAt(s),11000);
 s=settleAutomation(s,11000).state;assert.equal(s.automation.pending["rule:timer"],15000);assert.equal(alarmAt(s),16000);
 s=step(s,"pause",{},13000);assert.equal(alarmAt(s),1000+LIMIT_MS);
 s=settleAutomation(s,30000).state;assert.equal(s.documentation.length,0);
 s=step(s,"resume",{},30000);assert.equal(alarmAt(s),33000);
 const out=settleAutomation(s,35000);assert.equal(out.changed,true);assert.equal(out.state.documentation[0].at,33000);
 assert.equal(out.state.firedTriggers[0],"timer");assert.equal(settleAutomation(out.state,36000).changed,false);
});
test("Vitalwert-Schwelle wird ohne periodisches Polling zeitgenau geplant",()=>{
 let s=step(fresh([rule("threshold",[{type:"vital",vital:"hr",op:"gte",value:120}])]),"start");
 s=step(s,"manual",{values:{hr:158},seconds:10});assert.equal(alarmAt(s),6000);
 const out=settleAutomation(s,8000);assert.equal(out.state.firedTriggers[0],"threshold");assert.equal(out.state.documentation[0].at,6000);
 assert.equal(out.state.transitions.hr.target,98);assert.equal(view(out.state,"ble",8000).automation,undefined);
});
test("UND/ODER, Maßnahmen und Ereigniskaskade; wiederholbar nur bei neuer Erfüllung",()=>{
 const a=rule("a",[{type:"measure",measure:"blutstillung"},{type:"time",seconds:2}],{action:{event:"custom:0"}});
 const b=rule("b",[{type:"event",event:"custom:0"},{type:"time",seconds:100}],{logic:"or",action:{note:"Kaskade"}});
 let s=step(fresh([b,a]),"start");s=step(s,"measure",{id:"blutstillung"});assert.equal(s.firedTriggers.length,0);
 s=settleAutomation(s,3000).state;assert.deepEqual(s.firedTriggers,["a","b"]);
 const r=rule("repeat",[{type:"vital",vital:"hr",op:"gt",value:100}],{once:false,action:{note:"wiederholt"}});
 s=step(fresh([r]),"start");s=step(s,"set",{values:{hr:120}});assert.equal(s.automation.count,1);
 s=step(s,"set",{values:{hr:130}});assert.equal(s.automation.count,1);
 s=step(s,"set",{values:{hr:90}});s=step(s,"set",{values:{hr:120}});assert.equal(s.automation.count,2);
});
test("Original Anaphylaxie-Testtrigger ist aktiv; ungültige Verknüpfungen werden abgelehnt",()=>{
 const r=builtin("anaphylaxie");assert.doesNotThrow(()=>validatePackage(r));
 let s=step(initial(1000,"anaphylaxie"),"start");s=settleAutomation(s,12000).state;assert.ok(s.firedTriggers.includes("test-trigger"));
 r.preset.autoTriggers[0].action.event="custom:999";assert.throws(()=>validatePackage(r),/Ziel/);
});
test("Durable-Object-Alarm speichert einmalig, sendet Snapshot und stoppt am Zeitlimit",async()=>{
 const realNow=Date.now;let time=1000;Date.now=()=>time;
 try{
  const data=new Map([["snapshot",fresh([rule("alarm",[{type:"time",seconds:2}])])]]);
  let alarm=null;const messages=[];
  const storage={get:async k=>structuredClone(data.get(k)),put:async(k,v)=>{if(typeof k==="string")data.set(k,structuredClone(v));else for(const [a,b] of Object.entries(k))data.set(a,structuredClone(b));},getAlarm:async()=>alarm,setAlarm:async at=>{alarm=at;},deleteAlarm:async()=>{alarm=null;}};
  const socket={deserializeAttachment:()=>({role:"control",exp:1000+LIMIT_MS+1000}),send:m=>messages.push(JSON.parse(m)),close(){}};
  const room=new TrainingRoom({storage,getWebSockets:()=>[socket]},{});
  const r=await room.fetch(new Request("https://room.internal/action",{method:"POST",headers:{"X-VS-Role":"control","X-VS-Expiry":String(1000+LIMIT_MS)},body:JSON.stringify({type:"start",version:0})}));
  assert.equal(r.status,200);assert.equal(alarm,3000);
  time=3500;alarm=null;await room.alarm();assert.equal(data.get("snapshot").firedTriggers[0],"alarm");assert.equal(messages.at(-1).data.documentation[0].at,3000);
  const version=data.get("snapshot").version;await room.alarm();assert.equal(data.get("snapshot").version,version);
  time=1000+LIMIT_MS;alarm=null;await room.alarm();assert.equal(data.get("snapshot").phase,"stopped");assert.ok(data.has("archive:"+data.get("snapshot").runId));assert.equal(alarm,null);
 }finally{Date.now=realNow;}
});

test("Digitale Einsatzmeldung bleibt im Fallpaket und begrenzt die Eingaben",()=>{
 const record=builtin("anaphylaxie");
 record.preset.dispatch={keyword:"Fiktive Meldung",location:"Übungsort",patient:"Erwachsene Person",details:"Zusatzinformation",unit:"SEW"};
 assert.deepEqual(validatePackage(record).preset.dispatch,record.preset.dispatch);
 record.preset.dispatch.details="x".repeat(1501);
 assert.throws(()=>validatePackage(record),/Einsatzmeldung/);
 record.preset.dispatch={keyword:123};
 assert.throws(()=>validatePackage(record),/Einsatzmeldung/);
 delete record.preset.dispatch;
 assert.doesNotThrow(()=>validatePackage(record));
});

test("Schnelle Maßnahme ist eindeutig und nur zeitnah ohne Fallautomatik rückgängig",()=>{
 let s=step(fresh([]),"start");
 const entryId="01234567-89ab-cdef-0123-456789abcdef";
 s=step(s,"measure",{id:"blutstillung",entryId});
 assert.equal(s.documentation.at(-1).entryId,entryId);
 assert.throws(()=>step(s,"measure",{id:"blutstillung",entryId}),/bereits gespeichert/);
 assert.throws(()=>step(s,"undoMeasure",{entryId:"different"}),/nicht mehr/);
 assert.throws(()=>step(s,"undoMeasure",{entryId},s.at+31000),/nicht mehr/);
 const exam={...s,trainingMeta:{purpose:"RS-Prüfung"}};assert.throws(()=>step(exam,"undoMeasure",{entryId}),/nur beim Üben/);
 s=step(s,"undoMeasure",{entryId},s.at+1000);assert.equal(s.documentation.length,0);
 let auto=step(fresh([rule("trigger",[{type:"measure",measure:"blutstillung"}],{delaySec:10})]),"start");
 auto=step(auto,"measure",{id:"blutstillung",entryId});assert.throws(()=>step(auto,"undoMeasure",{entryId}),/Fallautomatik/);assert.equal(auto.documentation.length,1);
});
