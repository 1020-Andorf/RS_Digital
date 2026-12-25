import test from "node:test";
import assert from "node:assert/strict";
import {createContext,runInContext} from "node:vm";
import {readFileSync} from "node:fs";
const source=name=>readFileSync(new URL("../training/"+name,import.meta.url),"utf8");
const flush=()=>new Promise(resolve=>setImmediate(resolve));
class Element{
 constructor(tag="div"){this.tag=tag;this.children=[];this.dataset={};this.attributes={};this.value="";this.hidden=false;this.open=false;this.src="";this.checked=false;this.listeners={};this.className="";this.classList={toggle:(n,on)=>{let c=new Set(this.className.split(" "));if(on)c.add(n);else c.delete(n);this.className=[...c].join(" ");}};}
 set textContent(v){this.text=String(v);this.children=[];}get textContent(){return (this.text||"")+this.children.map(n=>n.textContent).join("");}
 append(...nodes){this.children.push(...nodes);}replaceChildren(...nodes){this.text="";this.children=nodes;}get lastChild(){return this.children.at(-1);}get firstChild(){return this.children[0];}
 setAttribute(k,v){this.attributes[k]=String(v);}removeAttribute(k){delete this.attributes[k];if(k==="src")this.src="";}
 addEventListener(k,f){this.listeners[k]=f;}showModal(){this.open=true;}close(){this.open=false;this.listeners.close?.();}
 pause(){}async play(){}
 querySelectorAll(q){const matches=n=>q.startsWith("[data-")?Object.hasOwn(n.dataset,q.slice(6,-1)):q==="[role=status]"?n.attributes.role==="status":n.tag===q;const all=[];const walk=n=>{if(matches(n))all.push(n);for(const child of n.children)walk(child);};for(const n of this.children)walk(n);return all;}
 querySelector(q){return this.querySelectorAll(q)[0]||null;}
}
function byText(root,tag,text){const b=root.querySelectorAll(tag).find(x=>x.textContent===text);assert.ok(b,"Nicht gefunden: "+text);return b;}
function byClass(root,name){const all=[];const walk=n=>{if(n.className.split(" ").includes(name))all.push(n);n.children.forEach(walk);};walk(root);return all[0];}
const Option=class extends Element{constructor(t,v){super("option");this.textContent=t;this.value=v;}};
test("Übungsabend-Dialog: Programmpunkt, Fallvorbereitung, Abbrechen und Rückkehr",async()=>{
 const root=new Element("body"),host=new Element(),purpose=new Element("select"),storage=new Map();root.append(host);
 const plan={id:"p",revision:1,title:"Abend",date:"2026-12-25",course:"Kurs",steps:[{kind:"task",title:"Einführung",minutes:5},{kind:"case",caseId:"normal",title:"Fall",minutes:15}]};
 const cloud={room:"3",api:async endpoint=>endpoint==="plans"?[plan]:endpoint==="cases"?[{id:"normal",name:"Fall"}]:{phase:"idle"},editorAllowed:async()=>true};
 const ctx=createContext({cloud,window:{RSDialog:{choice:async()=>true}},document:{body:root,getElementById:id=>id==="eveningPanel"?host:purpose,createElement:t=>new Element(t)},Option,sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},fetch:async()=>({json:async()=>({items:[]})}),caseStartCurrent:null,openCaseStartPreview:async id=>{ctx.caseStartCurrent=id;}});
 runInContext(source("evening.js"),ctx);await flush();
 const dialog=root.querySelector("dialog");assert.equal(dialog.open,false);
 await byText(host,"button","Ablauf öffnen →").onclick();assert.equal(dialog.open,true);
 await byText(dialog,"button","Programmpunkt erledigt →").onclick();assert.match(dialog.textContent,/1 von 2 abgeschlossen/);
 await byText(dialog,"button","Szenario vorbereiten →").onclick();assert.equal(dialog.open,false);
 assert.equal(purpose.value,"Übungsabend");assert.equal(ctx.window.VitaEvening.context("normal","Übungsabend").planStep,1);
 ctx.window.VitaEvening.cancel();assert.equal(dialog.open,true);assert.equal(ctx.window.VitaEvening.context("normal","Übungsabend").planId,undefined);
 await byText(dialog,"button","×").onclick();assert.equal(dialog.open,false);
 await byText(host,"button","Ablauf fortsetzen →").onclick();assert.equal(dialog.open,true);
});
test("Schnellzugriffe: Leitstelle, Befunddialog und Sound direkt anklicken",async()=>{
 const root=new Element("body"),strip=new Element();root.append(strip);strip.after=n=>root.append(n);let tick;
 let snapshot={runId:"x",phase:"running",caseId:"normal",caseRevision:1,elapsedMs:0,documentation:[],dispatchRequests:[],revealedFindings:[],caseDefinition:{findings:[{title:"Testbefund",text:"Ergebnis",image:""}],sounds:["tone"],soundTitles:{tone:"Testton"}}};
 const sent=[],remote={room:"3",ready:Promise.resolve(),connected:()=>true,snapshot:()=>snapshot,record:async()=>({revision:1,images:[],sounds:[{name:"tone",data:"data:audio/wav;base64,AAAA"}]}),command:async payload=>{sent.push(payload);if(payload.type==="dispatchRequest")snapshot.dispatchRequests.push({...payload,id:"d",status:"pending",dueMs:300000});if(payload.type==="revealFinding")snapshot.revealedFindings.push(payload.index);}};
 const ctx=createContext({window:{VitaRemoteCloud:remote},document:{body:root,getElementById:()=>strip,createElement:t=>new Element(t)},Option,addEventListener(){},setInterval:f=>{tick=f;}});
 runInContext(source("simulation-extras.js"),ctx);await flush();
 const panel=byClass(root,"simulation-extras"),tabs=byClass(panel,"extras-tabs");assert.equal(panel.hidden,false);
 await tabs.children[0].onclick();assert.equal(byClass(panel,"extras-body").hidden,false);
 await byText(panel,"button","Polizei").onclick();await byText(panel,"button","5 Min.").onclick();
 await panel.querySelector("form").onsubmit({preventDefault(){}});assert.equal(sent.at(-1).kind,"polizei");assert.equal(sent.at(-1).minutes,5);
 await tabs.children[1].onclick();await panel.querySelectorAll("button").find(b=>b.textContent.includes("Testbefund")).onclick();const dialog=root.querySelector("dialog");assert.equal(dialog.open,true);assert.match(dialog.textContent,/Ergebnis/);dialog.close();
 await tabs.children[2].onclick();await panel.querySelectorAll("button").find(b=>b.dataset.sound==="tone").onclick();assert.equal(sent.at(-1).type,"note");assert.equal(byClass(panel,"extras-stop").hidden,false);
 snapshot={...snapshot,phase:"paused"};await tick();assert.equal(byClass(panel,"extras-stop").hidden,true);
 snapshot={...snapshot,phase:"stopped"};await tick();assert.equal(panel.hidden,true);
});
