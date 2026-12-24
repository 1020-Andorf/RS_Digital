import test from "node:test";
import assert from "node:assert/strict";
import {createContext,runInContext} from "node:vm";
import {readFileSync} from "node:fs";

test("Zwei montierte Stationen: Rollenwahl, Szenario und Start bleiben je Raum getrennt",async()=>{
 const source=readFileSync(new URL("../../pruefung/client/app.js",import.meta.url),"utf8");
 const fn=source.slice(source.indexOf("async function showStation(n)"),source.indexOf("\nconst roleText="));
 const people=[{id:"a",first_name:"Mia",last_name:"Test",birth_date:"2000-01-01",status:"active",results:[]},{id:"b",first_name:"Laura",last_name:"Test",birth_date:"2000-01-02",status:"active",results:[]}];
 const slots=(station)=>people.map((p,i)=>({...p,attempt_id:p.id,slot:i+1,verified_at:new Date().toISOString(),previous_role:station===1?null:i===0?"patient":"equipment"}));
 const make=()=>({value:"",innerHTML:"",textContent:"",disabled:false,checked:false});
 const panel=()=>{const controls=new Map();return {controls,set innerHTML(value){controls.clear();for(const m of value.matchAll(/data-sim="([^"]+)"/g))controls.set(m[1],make());},querySelector(selector){return controls.get(/^\[data-sim="([^"]+)"\]$/.exec(selector)?.[1])||null;},insertAdjacentHTML(){}};};
 const one=panel(),two=panel(),others=new Map(),starts=[],opened=[];
 const get=id=>{if(id==="stationBody1")return one;if(id==="stationBody2")return two;if(/^sim/.test(id))throw Error("Globaler Zugriff auf Stationsbedienelement: "+id);if(!others.has(id))others.set(id,make());return others.get(id);};
 const ctx={session:{id:"s"},attempts:people,$:get,esc:String,name:p=>p.first_name+" "+p.last_name,label:p=>p.first_name,resultOf:()=>null,opts:xs=>xs.map(([v,t])=>'<option value="'+v+'">'+t+'</option>').join(""),identityPicker:()=>"",bindIdentityPicker(){},notice:m=>{throw Error(m)},location:{},launchExamScenario:async(n,start)=>{opened.push({n,result:await start()});},api:async(path,method,body)=>{const st=Number(/stations\/(\d)/.exec(path)[1]);if(path.endsWith("/status"))return {simulation:null};if(path.endsWith("/slots"))return {slots:slots(st)};if(path.endsWith("/cases"))return {cases:[{id:"case"+st,name:"Fall "+st,variants:[]}]};if(path.endsWith("/start")){starts.push({st,body});return {url:"room"+st};}throw Error(path);}};
 createContext(ctx);runInContext(fn,ctx);
 await runInContext("showStation(1)",ctx);await runInContext("showStation(2)",ctx);
 const r1=id=>one.controls.get(id),r2=id=>two.controls.get(id);
 assert.equal(r2("simulationPO").value,"b");assert.equal(r2("simulationGO").textContent,"GO: Mia Test");
 assert.match(r2("simulationRoleHint").textContent,/automatisch/);
 assert.equal(r1("simulationPO").value,"");
 assert.equal(r2("simulationStart").disabled,true);
 r2("simulationCase").value="case2";r2("simulationCase").onchange();assert.equal(r2("simulationStart").disabled,false);
 assert.equal(r1("simulationStart").disabled,true);
 await r2("simulationStart").onclick();
 assert.deepEqual(JSON.parse(JSON.stringify(starts)),[{st:2,body:{po:"b",go:"a",caseId:"case2",variantIndex:null}}]);
 assert.deepEqual(JSON.parse(JSON.stringify(opened)),[{n:2,result:{url:"room2"}}]);
 assert.equal(ctx.location.href,undefined);
 // Invalid role must not enable start, even if set programmatically.
 r2("simulationPO").value="a";r2("simulationPO").onchange();assert.equal(r2("simulationStart").disabled,true);
});
