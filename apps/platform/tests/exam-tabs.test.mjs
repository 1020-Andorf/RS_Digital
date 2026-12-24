import test from "node:test";
import assert from "node:assert/strict";
import {createContext,runInContext} from "node:vm";
import {readFileSync} from "node:fs";
import {createExamTabs} from "../../pruefung/client/exam-tabs.js";
const origin="https://rs.example";
const id="a1234567-0000-4000-8000-000000000001";
const href=(session,room)=>"/training/remote.html?session="+session+"&room="+room+"&exam="+id;
function fixture(){
 const children=[],events=[],completed=[];
 const win={location:{origin},addEventListener:(name,fn)=>events.push(fn),open(){
  const child={opener:win,closed:false,focused:0,document:{title:"",body:{textContent:""}},
   location:{replace(url){child.url=url;}},focus(){this.focused++},close(){this.closed=true}};
  children.push(child);return child;
 }};
 return {win,children,completed,notify:e=>events[0](e),tabs:createExamTabs(win,d=>completed.push(d))};
}
test("Starts synchronously open a second tab before requesting the server; station tabs stay independent",async()=>{
 const {win,children,tabs,notify,completed}=fixture();
 let resolve;const first=tabs.open("session",1,()=>new Promise(r=>resolve=r));
 assert.equal(children.length,1);assert.match(children[0].document.title,/geöffnet/);
 resolve({url:href("session",1)});await first;
 assert.match(children[0].url,/room=1/);assert.match(children[0].url,/examTab=1/);
 await tabs.open("session",2,async()=>({url:href("session",2)}));
 assert.equal(children.length,2);assert.match(children[1].url,/room=2/);
 await tabs.open("session",1,()=>{throw Error("should reuse")});assert.equal(children.length,2);
 const data={type:"rs-exam-collected",sessionId:"session",station:1,examId:id};
 notify({origin:"https://other.example",source:children[0],data});
 notify({origin,source:children[1],data});assert.equal(completed.length,0);
 notify({origin,source:children[0],data});assert.equal(completed.length,1);
 await tabs.open("session",2,()=>{throw Error("should reuse")});assert.equal(children.length,2);
});
test("Blocked tabs do not reserve, failed starts close the blank tab, cross-origin URL rejected",async()=>{
 const f=fixture();f.win.open=()=>null;
 await assert.rejects(f.tabs.open("session",1,()=>{throw Error("request called")}),/Browser/);
 const g=fixture();
 await assert.rejects(g.tabs.open("session",1,async()=>{throw Error("API failed")}),/API failed/);
 assert.equal(g.children[0].closed,true);
 await assert.rejects(g.tabs.open("session",1,async()=>({url:"https://other.example"+href("session",1)})),/Ungültige Szenario-Adresse/);
 assert.equal(g.children[1].closed,true);
});
test("Exam child closes only after successful collection; direct entry or blocked close uses return URL",async()=>{
 const source=readFileSync(new URL("../../vitasim/cloud/training/remote-cloud.js",import.meta.url),"utf8");
 const fn=source.slice(source.indexOf("function mainExamTab()"),source.indexOf("\nlet snap="));
 let ok=false,closed=false,focus=0;const messages=[],timers=[];
 const location={origin,href:"original"},parent={closed:false,location:{origin},focus(){focus++},postMessage:(data,target)=>messages.push({data,target})};
 const ctx={window:{opener:parent,get closed(){return closed},close(){closed=true}},location,params:new URLSearchParams("examTab=1"),examSession:"session",room:"1",examId:id,examBase:"/exam/",reviewQueue:Promise.resolve(),err:message=>Error(message),examReturn:()=>"/pruefung/",nativeFetch:async()=>({ok,status:ok?200:409,json:async()=>ok?{url:"/pruefung/?session=session&station=1"}:{error:"Bewertung fehlt"}}),setTimeout:fn=>timers.push(fn)};
 createContext(ctx);runInContext(fn,ctx);
 await assert.rejects(runInContext("finishExam()",ctx),/Bewertung fehlt/);assert.equal(closed,false);assert.equal(messages.length,0);
 runInContext("returnToExam()",ctx);assert.equal(focus,1);assert.equal(location.href,"original");
 ok=true;await runInContext("finishExam()",ctx);assert.equal(closed,true);assert.equal(messages[0].target,origin);assert.equal(messages[0].data.station,1);assert.equal(messages[0].data.examId,id);timers.shift()();assert.equal(location.href,"original");
 closed=false;ctx.window.close=()=>{};await runInContext("finishExam()",ctx);timers.shift()();assert.match(location.href,/pruefung/);
 location.href="original";ctx.params=new URLSearchParams("");await runInContext("finishExam()",ctx);assert.match(location.href,/pruefung/);assert.equal(messages.length,2);
});
