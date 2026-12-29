import test from "node:test";
import assert from "node:assert/strict";
import {createContext,runInContext} from "node:vm";
import {readFileSync} from "node:fs";
import {initial,apply,view} from "../src/state.mjs";
const code=readFileSync(new URL("../training/observation-tiles.js",import.meta.url),"utf8")+readFileSync(new URL("../training/notes.js",import.meta.url),"utf8");
test("Beobachter wartet, dokumentiert getrennt, öffnet Folgefall automatisch und wartet nach Fertig",async()=>{
 const nodes=new Map(),storage=new Map(),handlers={},nav=[];
 class Node{
  constructor(tag="div"){this.tag=tag;this.children=[];this.dataset={};this.attributes={};this.textContent="";this.value="";this.hidden=false;}
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(...nodes){this.children=nodes;}
  setAttribute(k,v){this.attributes[k]=v;}
  querySelector(q){return this.children.find(x=>x.tag===q);}
  querySelectorAll(q){const group=q.match(/data-group='([^']+)'/)?.[1];const all=[];function visit(n){if(n.tag==="button"&&n.dataset.group===group)all.push(n);n.children.forEach(visit);}visit(this);return all;}
 }
 const $=id=>{if(!nodes.has(id))nodes.set(id,new Node());return nodes.get(id);};
 const step=(s,type,extra={})=>apply(s,{type,version:s.version,...extra},Date.now());
 let s=initial(),socket;
 class Socket{constructor(){socket=this;}}
 let role={controller:false,count:2};
 const cloud={room:"3",presence:async()=>role,api:async()=>view(s,"control"),go:(...a)=>nav.push(a)};
 const ctx=createContext({window:{VitaCloud:cloud,addEventListener:(k,fn)=>handlers[k]=fn,print(){}},document:{getElementById:$,createElement:t=>new Node(t)},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},location:{href:"https://test.example/training/notes.html?room=3"},URL,WebSocket:Socket,setInterval(){},setTimeout(){},clearTimeout(){},addEventListener(){}});
 runInContext(code,ctx);
 await new Promise(resolve=>setImmediate(resolve));assert.ok(socket,$("notesError").textContent);
 const push=()=>socket.onmessage({data:JSON.stringify({type:"state",data:view(s,"control")})});
 push();assert.equal($("notesWaiting").hidden,false);assert.equal($("notesControl").hidden,true);
 s=step(s,"start");push();assert.equal($("notesLive").hidden,false);assert.ok($("notesVitals").children.length>=7);
 const group=$("notesChecklist").children.find(x=>x.children[0].textContent==="Atemweg");
 for(const result of ["yes","partial","no","","yes","partial"]){
   group.children[0].onclick();assert.equal(group.dataset.result,result);
 }
 assert.equal(group.children[2].hidden,true);
 group.children[2].focus=()=>{};
 group.children[1].onclick();assert.equal(group.children[2].hidden,false);
 group.children[2].value="Beobachtung A";group.children[2].oninput();
 $("notesText").value="Freie Notiz";$("notesText").oninput();
 s=step(s,"stop");push();assert.equal($("notesSummary").hidden,false);assert.equal($("notesLive").hidden,true);
 assert.match(JSON.stringify($("notesSummaryRows")),/Beobachtung A/);
 assert.match(JSON.stringify($("notesSummaryRows")),/Teilweise/);
 const first=s.runId;
 s=step(s,"load",{caseId:"normal"});s=step(s,"start");push();assert.equal($("notesSummary").hidden,true);
 assert.equal($("notesLive").hidden,false);assert.equal($("notesText").value,"");
 assert.notEqual(s.runId,first);assert.equal(JSON.parse(storage.values().next().value).runId,s.runId);
 s=step(s,"stop");push();$("notesDone").onclick();assert.equal($("notesWaiting").hidden,false);
 role={controller:true,count:1};handlers["vitasim-presence"]({detail:role});assert.equal($("notesControl").hidden,false);
 assert.equal(nav.length,0);
});
