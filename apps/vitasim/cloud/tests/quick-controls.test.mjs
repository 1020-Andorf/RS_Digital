import test from "node:test";
import assert from "node:assert/strict";
import {createContext,runInContext} from "node:vm";
import {readFileSync} from "node:fs";
const source=name=>readFileSync(new URL("../training/"+name,import.meta.url),"utf8");
const flush=()=>new Promise(resolve=>setImmediate(resolve));
class Element{
 constructor(tag="div"){this.tag=tag;this.children=[];this.dataset={};this.attributes={};this.value="";this.hidden=false;this.open=false;this.src="";this.checked=false;this.listeners={};this.className="";this.classList={toggle:(n,on)=>{let c=new Set(this.className.split(" "));if(on)c.add(n);else c.delete(n);this.className=[...c].join(" ");}};}
 set textContent(v){this.text=String(v);this.children=[];}get textContent(){return (this.text||"")+this.children.map(n=>n.textContent).join("");}
 append(...nodes){this.children.push(...nodes);}after(){}get options(){return this.children;}replaceChildren(...nodes){this.text="";this.children=nodes;}get lastChild(){return this.children.at(-1);}get firstChild(){return this.children[0];}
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
 const cloud={room:"3",api:async endpoint=>endpoint==="plans"?[plan]:endpoint==="templates"?[]:endpoint==="cases"?[{id:"normal",name:"Fall"}]:{phase:"idle"},editorAllowed:async()=>true};
 const ctx=createContext({cloud,window:{RSDialog:{choice:async()=>true}},document:{body:root,getElementById:id=>id==="eveningPanel"?host:purpose,createElement:t=>new Element(t)},Option,sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},fetch:async()=>({json:async()=>({items:[]})}),caseStartCurrent:null,renderCaseStartPreview(){},captureCaseStartForm(){return {};},caseStartSetPurpose:v=>{purpose.value=v;},openCaseStartPreview:async id=>{ctx.caseStartCurrent=id;}});
 runInContext(source("evening.js"),ctx);await flush();
 const dialog=root.querySelector("dialog");assert.equal(dialog.open,false);
 await byText(host,"button","Ablauf öffnen →").onclick();assert.equal(dialog.open,true);
 await byText(dialog,"button","Programmpunkt erledigt →").onclick();assert.match(dialog.textContent,/1 von 2 abgeschlossen/);
 await byText(dialog,"button","Szenario vorbereiten →").onclick();assert.equal(dialog.open,false);
 assert.equal(purpose.value,"Übungsabend");assert.equal(ctx.window.VitaEvening.context("normal","Übungsabend").planStep,1);assert.equal(ctx.window.VitaEvening.context("normal","RS-Prüfung").planStep,1);
 ctx.window.VitaEvening.cancel();assert.equal(dialog.open,true);assert.equal(ctx.window.VitaEvening.context("normal","Übungsabend").planId,undefined);
 await byText(dialog,"button","×").onclick();assert.equal(dialog.open,false);
 await byText(host,"button","Ablauf fortsetzen →").onclick();assert.equal(dialog.open,true);
});
test("Schnellzugriffe: Leitstelle, Befunddialog und Sound direkt anklicken",async()=>{
 const root=new Element("body"),strip=new Element();root.append(strip);strip.after=n=>root.append(n);let tick;
 let snapshot={runId:"x",phase:"running",caseId:"normal",caseRevision:1,elapsedMs:0,documentation:[],dispatchRequests:[],revealedFindings:[],caseDefinition:{monitorImages:["train.png","pack.png"],imageTitles:{"train.png":"Trainingsbild"},findings:[{title:"Testbefund",text:"Ergebnis",image:""},{kind:"medication",title:"Medikamentenplan",text:"Fallnotiz",image:"",medications:[{name:"Testpräparat",strength:"Teststärke",schedule:"Fiktive Fallangabe",note:"",image:"pack.png"}]}],sounds:["tone"],soundTitles:{tone:"Testton"}}};
 const sent=[],remote={room:"3",ready:Promise.resolve(),connected:()=>true,snapshot:()=>snapshot,record:async()=>({revision:1,images:[{name:"pack.png",data:"data:image/png;base64,AAAA"},{name:"train.png",data:"data:image/png;base64,BBBB"}],sounds:[{name:"tone",data:"data:audio/wav;base64,AAAA"}]}),command:async payload=>{sent.push(payload);if(payload.type==="dispatchRequest")snapshot.dispatchRequests.push({...payload,id:"d",status:"pending",dueMs:300000});if(payload.type==="revealFinding")snapshot.revealedFindings.push(payload.index);}};
 const ctx=createContext({window:{VitaRemoteCloud:remote},document:{body:root,getElementById:()=>strip,createElement:t=>new Element(t)},Option,addEventListener(){},setInterval:f=>{tick=f;}});
 runInContext(source("simulation-extras.js"),ctx);await flush();
 const panel=byClass(root,"simulation-extras"),tabs=byClass(panel,"extras-tabs"),dock=byClass(root,"extras-dock");assert.equal(panel.hidden,true);assert.equal(dock.hidden,false);
 await dock.children[0].onclick();assert.equal(panel.hidden,false);assert.equal(byClass(panel,"extras-body").hidden,false);
 assert.equal(tabs,undefined);assert.equal(byClass(panel,"extras-quick-grid").children.length,3);assert.ok(!panel.querySelectorAll("button").some(b=>b.textContent==="Polizei"));
 const eta=byClass(panel,"extras-inline-eta");assert.equal(eta.hidden,true);assert.deepEqual(eta.children.map(b=>b.textContent),["5 Min.","10 Min.","20 Min."]);
 await byText(panel,"button","Notarzt nachgefordert").onclick();assert.equal(eta.hidden,false);assert.equal(sent.length,0);
 await byText(panel,"button","5 Min.").onclick();assert.equal(sent.at(-1).kind,"notarzt");assert.equal(sent.at(-1).minutes,5);assert.equal(eta.hidden,true);
 await byText(panel,"button","Lagemeldung").onclick();assert.equal(sent.at(-1).kind,"leitstelle");assert.equal(sent.at(-1).minutes,0);assert.equal(panel.querySelector("textarea"),null);
 assert.equal(byClass(panel,"extras-sound-list").children.length,1);assert.equal(byClass(panel,"extras-body").lastChild.className,"extras-sound-controls");
 await dock.children[1].onclick();await panel.querySelectorAll("button").find(b=>b.textContent.includes("Testbefund")).onclick();const dialog=root.querySelector("dialog");assert.equal(dialog.open,true);assert.match(dialog.textContent,/Ergebnis/);dialog.close();
 await panel.querySelectorAll("button").find(b=>b.textContent.includes("Medikamentenplan")).onclick();
 assert.equal(sent.at(-1).index,1);assert.match(dialog.textContent,/Testpräparat/);assert.match(dialog.textContent,/Fiktive Fallangabe/);assert.equal(dialog.querySelector("details").querySelector("img").src,"data:image/png;base64,AAAA");dialog.close();
 assert.ok(!panel.querySelectorAll("button").some(b=>b.textContent.includes("pack.png")));
 await panel.querySelectorAll("button").find(b=>b.textContent.includes("Trainingsbild")).onclick();assert.match(sent.at(-1).text,/Fallbild gezeigt: Trainingsbild/);assert.equal(dialog.querySelector("img").src,"data:image/png;base64,BBBB");dialog.close();
 await dock.children[0].onclick();assert.equal(byClass(panel,"extras-sound-list").children.length,1);await panel.querySelectorAll("button").find(b=>b.dataset.sound==="tone").onclick();assert.equal(sent.at(-1).type,"note");assert.equal(byClass(dock,"extras-stop").hidden,false);
 await dock.children[0].onclick();assert.equal(panel.hidden,true);assert.equal(byClass(dock,"extras-stop").hidden,false);
 await byClass(dock,"extras-stop").onclick();assert.equal(byClass(dock,"extras-stop").hidden,true);
 await dock.children[0].onclick();await panel.querySelectorAll("button").find(b=>b.dataset.sound==="tone").onclick();
 snapshot={...snapshot,phase:"paused"};await tick();assert.equal(byClass(dock,"extras-stop").hidden,true);
 snapshot={...snapshot,phase:"stopped"};await tick();assert.equal(panel.hidden,true);assert.equal(dock.hidden,true);
});

test("Übungsabend als Vorlage ablegen und neue unabhängige Kopie erstellen",async()=>{
 const root=new Element("body"),host=new Element();root.append(host);
 const plan={id:"p",revision:2,title:"Abend",date:"2026-12-25",course:"Kurs",steps:[{kind:"task",title:"Einführung",minutes:5}]};
 const templates=[],plans=[plan],sent=[];
 const cloud={room:"3",api:async endpoint=>endpoint==="plans"?plans:endpoint==="templates"?templates:[],editorAllowed:async()=>true};
 const ctx=createContext({cloud,window:{RSDialog:{choice:async()=>true}},document:{body:root,getElementById:()=>host,createElement:t=>new Element(t)},Option,sessionStorage:{getItem:()=>null,setItem(){}},fetch:async(url,opts)=>{if(!opts)return {json:async()=>({items:[]})};const b=JSON.parse(opts.body);sent.push([url,b]);const row={...b,id:"new"+sent.length,revision:1};(url.endsWith("template-save")?templates:plans).push(row);return {ok:true,json:async()=>row};}});
 runInContext(source("evening.js"),ctx);await flush();
 const dialog=root.querySelector("dialog");
 await byText(host,"button","Als Vorlage").onclick();
 assert.match(dialog.textContent,/Neue Vorlage/);assert.equal(dialog.querySelectorAll("input").some(i=>i.type==="date"),false);
 await dialog.querySelector("form").onsubmit({preventDefault(){}});
 assert.match(sent[0][0],/template-save$/);assert.equal(sent[0][1].id,undefined);assert.equal(sent[0][1].expectedRevision,null);
 await byText(host,"button","Übungsabend erstellen →").onclick();
 assert.match(dialog.textContent,/Neuer Übungsabend/);assert.ok(dialog.querySelectorAll("input").some(i=>i.type==="date"));
 await dialog.querySelector("form").onsubmit({preventDefault(){}});
 assert.match(sent[1][0],/plan-save$/);assert.equal(sent[1][1].id,undefined);assert.equal(sent[1][1].expectedRevision,null);assert.deepEqual(sent[1][1].steps,sent[0][1].steps);
 assert.equal(templates.length,1);assert.equal(plans.length,2);
});

test("Übungsabend-Kachel ist eine eigene Ansicht; Archiv bleibt Kopfaktion",async()=>{
 const nodes=new Map(),node=id=>{if(!nodes.has(id))nodes.set(id,new Element());return nodes.get(id);};node("archivePanel").open=false;
 const state={phase:"idle",version:1,at:1};let archives=[];const cloud={room:"3",presence:async()=>({controller:true}),api:async endpoint=>endpoint==="state"?state:endpoint==="archives"?archives:[],editorAllowed:async()=>true,go(){}};
 const ctx=createContext({fetch:async()=>({ok:true,json:async()=>({loggedIn:true})}),window:{VitaCloud:cloud,VitaUX:{read:(_k,f)=>f,write(){},icon:()=>""},addEventListener(){}},document:{body:new Element("body"),getElementById:node,querySelector:node,createElement:t=>new Element(t)},URL,URLSearchParams,location:{href:"https://test.example/training/library.html?room=3",search:"?room=3"},history:{replaceState(){}},sessionStorage:{setItem(){}},render(){},cases:[],WebSocket:class{},addEventListener(){},setTimeout,clearTimeout,setInterval(){}});
 runInContext(source("library.js"),ctx);await flush();
 assert.equal(node("eveningPanel").hidden,true);assert.equal(node("grid").hidden,false);
 runInContext('favoriteIds.add("a");libraryScope="favorites";',ctx);
 // The filter button is created by the UX layer; use its generated span in the mock.
 runInContext('filterButton.querySelector=()=>({textContent:""});',ctx);
 assert.equal(runInContext('libraryVisibleCases([{id:"a"},{id:"b"}]).length',ctx),1);
 runInContext('rememberCaseStart("a");rememberCaseStart("b");libraryScope="recent";',ctx);
 assert.equal(runInContext('libraryVisibleCases([{id:"a"},{id:"b"}])[0].id',ctx),"b");
 node("eveningTab").onclick();assert.equal(node("eveningPanel").hidden,false);assert.equal(node("grid").hidden,true);assert.equal(node("libraryHeading").hidden,true);
 await node("archiveToggle").onclick();assert.equal(node("archivePanel").open,true);assert.match(node("archiveList").textContent,/Keine abgeschlossenen/);
 node("scenarioTab").onclick();assert.equal(node("eveningPanel").hidden,true);assert.equal(node("grid").hidden,false);
 await node("archiveToggle").onclick();assert.equal(node("archivePanel").open,false);
 archives=[{id:"one",caseName:"Fiktiver Fall",purpose:"Freies Üben",archivedAt:123000,elapsedMs:30000}];
 await node("archiveToggle").onclick();assert.equal(node("archivePanel").open,true);assert.match(node("archiveList").textContent,/Fiktiver Fall/);
 node("archiveSearch").value="nicht vorhanden";node("archiveSearch").oninput();assert.match(node("archiveList").textContent,/Keine passenden/);
 node("archiveClose").onclick();assert.equal(node("archivePanel").open,false);
});

test("Raummonitor: Kopplung ohne Moduswahl und automatisches Debriefing",async()=>{
 const root=new Element("body"),top=new Element("button"),review=new Element(),overlay=new Element(),sent=[];
 review.hidden=true;overlay.hidden=true;
 const items={presentationOpen:top,debriefBackdrop:review,debriefVitalsOverlay:overlay};
 let changed;
 const remote={room:"3",snapshot:()=>({runId:"run"}),presentationApi:async(path,b)=>{sent.push([path,b]);return path==="presentation-pair"?{code:"0123",until:Date.now()+60000}:{ok:true};}};
 const ctx=createContext({window:{VitaRemoteCloud:remote},document:{body:root,createElement:t=>new Element(t),getElementById:id=>items[id]||null,querySelector:()=>review.hidden?null:new Element()},location:{origin:"https://test.example"},MutationObserver:class{constructor(f){changed=f;}observe(){}}});
 runInContext(source("presentation-controls.js"),ctx);
 top.onclick();const dialog=root.querySelector("dialog");
 await byText(dialog,"button","Kopplungscode erstellen").onclick();
 assert.match(dialog.textContent,/0123/);assert.doesNotMatch(dialog.textContent,/Schwarzer Bildschirm|Anzeige steuern/);
 review.hidden=false;ctx.window.VitaPresentation.syncQuestion(2);await flush();
 assert.equal(sent.at(-1)[1].mode,"question");assert.equal(sent.at(-1)[1].index,2);
 overlay.hidden=false;changed();await flush();assert.equal(sent.at(-1)[1].mode,"history");
 overlay.hidden=true;changed();await flush();assert.equal(sent.at(-1)[1].mode,"question");
 review.hidden=true;changed();await flush();assert.equal(sent.at(-1)[1].mode,"auto");
});

test("Lokaler Übungsabend behält Original-Planindizes und erkennt archivierten Abschluss",async()=>{
 const root=new Element("body"),host=new Element(),purpose=new Element("select"),storage=new Map();root.append(host);
 const plan={id:"p",revision:2,title:"Abend",date:"2026-12-25",steps:[{kind:"task",title:"A",minutes:5},{kind:"case",caseId:"normal",title:"B",minutes:15},{kind:"task",title:"C",minutes:10}]};
 const active={plan,index:1,order:[1,0,2],done:[],runId:"run",stepStartedAt:1,actual:{}};
 storage.set("rs-evening-room-3",JSON.stringify(active));
 const context={id:"p",revision:2,step:1};
 const cloud={room:"3",api:async endpoint=>endpoint==="plans"?[plan]:endpoint==="templates"||endpoint==="cases"?[]:endpoint==="archives"?[{id:"run",elapsedMs:120000,plan:context}]:endpoint.startsWith("archive?")?{trainingMeta:{participants:[{name:"Test",role:"PO"}]}}:{phase:"stopped"},editorAllowed:async()=>true};
 const ctx=createContext({cloud,window:{RSDialog:{choice:async()=>true}},document:{body:root,getElementById:id=>id==="eveningPanel"?host:purpose,createElement:t=>new Element(t)},Option,sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},fetch:async()=>({json:async()=>({items:[]})}),caseStartCurrent:null,caseStartSetPurpose(){},openCaseStartPreview:async()=>{}});
 runInContext(source("evening.js"),ctx);await flush();
 const saved=JSON.parse(storage.get("rs-evening-room-3"));assert.deepEqual(saved.done,[1]);assert.equal(saved.index,0);assert.equal(saved.actual[1],120000);assert.equal(saved.participants[0].name,"Test");assert.equal(saved.runId,null);
 const dialog=root.querySelector("dialog");assert.equal(dialog.open,true);assert.match(dialog.textContent,/1 von 3 abgeschlossen/);
 const arrows=dialog.querySelectorAll("button").filter(x=>x.textContent==="↓"&&!x.disabled);assert.ok(arrows.length);await arrows[0].onclick();
 const moved=JSON.parse(storage.get("rs-evening-room-3"));assert.deepEqual(moved.order,[1,2,0]);assert.equal(moved.index,2);
});
