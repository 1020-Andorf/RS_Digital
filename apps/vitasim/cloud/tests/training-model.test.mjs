import test from "node:test";
import assert from "node:assert/strict";
import {initial,apply,view} from "../src/state.mjs";
import {CASES} from "../src/cases.mjs";
import {roleMax} from "../src/evaluation.mjs";
import {algorithms} from "../src/catalog.mjs";
import {readFileSync,writeFileSync,mkdtempSync,cpSync,mkdirSync,readdirSync,rmSync} from "node:fs";
import {join,dirname} from "node:path";
import {execFileSync} from "node:child_process";
import {createContext,runInContext} from "node:vm";
import {fileURLToPath} from "node:url";
const step=(s,type,extra={},now=s.at)=>apply(s,{type,version:s.version,...extra},now);
test("Originale Maßnahmenfilter und einmalige unmittelbare Automatik",()=>{
 const preset={...structuredClone(CASES.normal),measureVisibility:["blutstillung"],autoTriggers:[{id:"a",enabled:true,once:true,delaySec:0,conditions:[{type:"measure",measure:"blutstillung"}],action:{event:"custom:0",note:"Hinweis"}}]};
 let s=step(initial(100,"normal",preset),"start");assert.throws(()=>step(s,"measure",{id:"mils"}),/nicht freigegeben/);
 s=step(s,"measure",{id:"blutstillung"});assert.equal(s.transitions.hr.target,98);assert.equal(s.firedTriggers[0],"a");
 s=step(s,"measure",{id:"blutstillung"});assert.equal(s.documentation.filter(x=>x.label==="Automatik").length,1);
});
test("Originale CPR-Bewertung validiert Punkte pro Rolle",()=>{
 const preset={...CASES.normal,algorithmId:algorithms.paths[0].id};
 let s=step(initial(100,"normal",preset),"start");const max=algorithms.paths[0].rubricRows[0].poMax;
 s=step(s,"algorithmScore",{row:0,role:"PO",points:max});assert.equal(s.algorithmScores["0:PO"].points,max);
 assert.throws(()=>step(s,"algorithmScore",{row:0,role:"PO",points:max+1}),/Ungültige Punkte/);
 assert.equal(view(s,"ble",100).algorithmScores,undefined);
});
test("Original-CSS und Original-Falleditor werden beim Build übernommen, kein Pi-PIN",()=>{
 execFileSync(process.execPath,[fileURLToPath(new URL("../prepare-training.mjs",import.meta.url))]);
 for(const file of ["academy.css","style.css","pin-unified.css","typography-unified.css"])assert.deepEqual(readFileSync(new URL("../public/training/"+file,import.meta.url)),readFileSync(new URL("../../app/public/"+file,import.meta.url)));
 const editor=readFileSync(new URL("../public/training/editor.html",import.meta.url),"utf8");
 assert.match(editor,/function collectPreset/);assert.match(editor,/saveCloudCase/);assert.match(editor,/id="cloudMedicationAdd"/);assert.doesNotMatch(editor,/pin==='0000'|navigator.serviceWorker.register|src="\/js\/core\/device-client/);
 assert.doesNotMatch(editor,/id="measureReactionConfigRows"/);
 assert.match(editor,/<h1 id="editorCaseTitle">Falleditor<\/h1>/);
 assert.match(editor,/id="templateToggle" aria-expanded="false" aria-controls="caseTemplates"/);
 assert.match(editor,/id="caseTemplates" hidden/);
 assert.match(editor,/class="editor-save-actions">.*id="backToLibrary".*id="saveCloudCase"/);
 assert.match(editor,/cloud-template-tile/);assert.match(editor,/cloudChecklistStatus/);assert.match(editor,/f\.size>2\*1024\*1024/);assert.doesNotMatch(editor,/700 KiB|1 MiB pro Fallpaket/);
 const library=readFileSync(new URL("../public/training/library.html",import.meta.url),"utf8");
 assert.match(library,/id="difficultyFilter"/);
 const category=library.match(/<select id="cat"[\s\S]*?<\/select>/)[0];
 assert.match(category,/Internistisch/);assert.match(category,/Trauma/);assert.doesNotMatch(category,/Pädiatrisch|Neurologie|Reanimation/);
 assert.ok(editor.indexOf('>Fallbeschreibung</div>')<editor.indexOf('>Einsatzmeldung für Teilnehmende</div>'));
 assert.ok(editor.indexOf('>Einsatzmeldung für Teilnehmende</div>')<editor.indexOf('>3S, Kategorie und Ausbildungsziel</div>'));
 assert.ok(editor.indexOf('>3S, Kategorie und Ausbildungsziel</div>')<editor.indexOf('>Anamnese · SAMPLE(R) / OPQRST</div>'));
 assert.ok(editor.indexOf('id="offlineEventsCard"')<editor.indexOf('id="offlineCaseUiCard"'));assert.ok(editor.indexOf('id="offlineCaseUiCard"')<editor.indexOf('id="offlineVariantsCard"'));assert.match(editor,/id="cloudMeasureForm"/);assert.doesNotMatch(editor,/class="cloud-template-tile"[^>]*><span/);assert.match(editor,/id="presetTrainingImageUpload"/);assert.match(editor,/id="presetFindingImageUpload"/);assert.match(editor,/<summary>Fallimport<\/summary>/);
 assert.match(library,/<dialog id="archivePanel"/);assert.match(library,/id="eveningTab"/);assert.doesNotMatch(library,/id="importCase"/);assert.match(library,/<header class="workspace-head">[\s\S]*?id="archiveToggle"[\s\S]*?<\/header>/);
 assert.match(editor,/id="cloudCategory"><option>Internistisch<\/option><option>Trauma<\/option>/);assert.match(editor,/id="cloudDifficulty"/);assert.match(library,/id="caseStartPreview"/);assert.match(library,/id="caseStartRemote"/);assert.doesNotMatch(library,/cloudPreview|Fall übernehmen/);
 const cards=readFileSync(new URL("../public/training/library-cards.js",import.meta.url),"utf8");assert.match(cards,/case-tile/);assert.match(cards,/VitaCloud.go/);
});

test("Originaleditor und Cloud-Adapter initialisieren, Trigger bleiben beim Speichern erhalten",async()=>{
 const html=readFileSync(new URL("../public/training/editor.html",import.meta.url),"utf8");
 const els=new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(([,id])=>[id,{value:"",style:{},options:[],addEventListener(){},removeEventListener(){},replaceChildren(){},closest(){return null},querySelectorAll(){return[]},querySelector(){return null}}]));
 // VM smoke test: execute the real inline startup script with minimal DOM stubs.
 // This detects initialization errors; it does not replace a real browser test.
 const preset={id:"testfall",name:"Testfall",dispatch:{keyword:"Teststichwort",location:"Fiktiver Einsatzort",details:"Testmeldung"},rsExamExample:true,difficulty:"medium",values:CASES.normal.values,developments:{},customDevelopments:[{name:"Testereignis",docOnly:true,values:CASES.normal.values}],eventCards:[{name:"Testereignis",action:"custom:0",hidden:true}],measureReactions:{EKG:{better:{enabled:true,event:"custom:0"}}},autoTriggers:[{id:"timer",name:"Testtrigger",enabled:true,once:true,conditions:[{type:"time",seconds:10}],action:{event:"custom:0"}}]};
 const context=createContext({location:{search:"?room=1&id=testfall"},URLSearchParams,Option:class{},CSS:{escape:x=>x},window:{VitaCloud:{editorAllowed:async()=>true,authorize:async()=>true,api:async endpoint=>endpoint==="training-catalog"?{measures:{measures:[]},algorithms:{paths:[]}}:{preset,images:[],sounds:[],revision:3}}},document:{getElementById:id=>els.get(id)||null,querySelector:()=>null,querySelectorAll:()=>[]},structuredClone,console});
 context.FileReader=class {readAsDataURL(f){this.result="data:image/png;base64,AAAA";this.onload();}};
 const inline=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
 assert.equal(inline.length,1);
 runInContext(inline[0][1],context);
 assert.equal(els.get("status").textContent,"Neuer Fall angelegt.");
 assert.equal(runInContext("typeof MEASURE_REACTION_LABELS",context),"object");
 const adapter=readFileSync(new URL("../public/training/editor.js",import.meta.url),"utf8");
 runInContext(adapter,context);await new Promise(r=>setImmediate(r));
 assert.equal(els.get("editorCaseTitle").textContent,"Testfall");
 assert.equal(els.get("offlinePinGate").style.display,"none",els.get("offlinePinStatus").textContent);
 // Adding a catalogue measure preserves the editor, populates selection and
 // makes the entry immediately available to trigger configuration.
 context.crypto=globalThis.crypto;
 let measureRequest;
 context.fetch=async(url,opts)=>{assert.match(url,/measure-add$/);measureRequest=JSON.parse(opts.body);const m=measureRequest.measure;return {ok:true,json:async()=>({revision:1,groups:[{key:"A",title:"Airway"}],measures:[m]})};};
 els.get("cloudMeasureName").value="Test & <Maßnahme>";els.get("cloudMeasureGroup").value="A";els.get("cloudMeasureLevel").value="RS";runInContext('measureFields=[{label:"Art",options:["Eins","Zwei"]}];renderMeasureFields()',context);
 await els.get("cloudMeasureForm").onsubmit({preventDefault(){}});
 assert.equal(measureRequest.measure.label,"Test & <Maßnahme>");assert.deepEqual(measureRequest.measure.fields,[{label:"Art",options:["Eins","Zwei"]}]);
 assert.match(els.get("caseMeasureVisibility").innerHTML,/Test &amp; &lt;Maßnahme&gt;/);assert.match(els.get("caseMeasureVisibility").innerHTML,/checked/);
 assert.equal(runInContext("caseMeasureCatalog.revision",context),1);
 assert.match(els.get("caseMeasureVisibility").innerHTML,/data-measure-id/);
 const id=measureRequest.measure.id;
 runInContext("startMeasureEdit("+JSON.stringify(id)+")",context);
 assert.ok(!els.get("cloudMeasureName").readOnly);
 els.get("cloudMeasureName").value="Neuer Titel";
 assert.match(els.get("cloudMeasureFields").innerHTML,/Eins/);
 context.fetch=async(url,opts)=>{assert.match(url,/measure-save$/);measureRequest=JSON.parse(opts.body);return {ok:true,json:async()=>({revision:2,groups:[{key:"A",title:"Airway"}],measures:[measureRequest.measure]})};};
 runInContext('measureFields[0].options=["Geändert","Neu"];renderMeasureFields()',context);
 await els.get("cloudMeasureForm").onsubmit({preventDefault(){}});
 assert.equal(measureRequest.measure.label,"Neuer Titel");assert.equal(measureRequest.measure.id,id);assert.deepEqual(measureRequest.measure.fields,[{label:"Art",options:["Geändert","Neu"]}]);
 assert.equal(runInContext("caseMeasureCatalog.revision",context),2);

 assert.match(els.get("autoTriggerRows").innerHTML,/Testtrigger/);
 runInContext('findings=[{kind:"medication",title:"Testliste",text:"",image:"",medications:[{name:"Testpräparat",strength:"",schedule:"",note:"",image:"unbekannt.png"}]}]',context);
 const collected=runInContext("collectPreset()",context);
 assert.equal(collected.findings[0].medications[0].name,"Testpräparat");
 assert.equal(collected.findings[0].medications[0].image,"");
 assert.equal(collected.autoTriggers[0].action.event,"custom:0");
 assert.equal(collected.eventCards[0].hidden,true);
 assert.equal(collected.measureReactions.EKG.better.event,"custom:0");
 assert.equal(collected.rsExamExample,true);
 assert.equal(els.get("cloudDifficulty").value,"medium");
 assert.equal(collected.difficulty,"medium");
 assert.equal(els.get("cloudDispatchKeyword").value,"Teststichwort");assert.equal(collected.dispatch.details,"Testmeldung");
 els.get("cloudDispatchLocation").value="Neuer Einsatzort";assert.equal(runInContext("collectPreset().dispatch.location",context),"Neuer Einsatzort");
 els.get("cloudDifficulty").value="hard";assert.equal(runInContext("collectPreset().difficulty",context),"hard");
 els.get("cloudExamExample").checked=false;assert.equal(runInContext("collectPreset().rsExamExample",context),false);
 runInContext('cloudAlgorithms=[{id:"reanimation-kind"}]',context);
 const repaired=runInContext('prepareCprPreset({caseMode:"algorithm",algorithmId:"reanimation-kind",values:{hr:0,temp:0}})',context);
 assert.equal(repaired.preset.algorithmId,"reanimation-kind");assert.equal(repaired.preset.values.temp,36.8);assert.match(repaired.notice,/Standardwerten/);
 const missing=runInContext('prepareCprPreset({caseMode:"algorithm",algorithmId:"unbekannt",values:{hr:80,temp:36.8}})',context);
 assert.equal(missing.preset.algorithmId,"");assert.match(missing.notice,/nicht in der Cloud/);
 runInContext("findings=[]",context);
 await runInContext('addImages([{name:"scene.png",size:5,type:"image/png"}])',context);
 await runInContext('addImages([{name:"train.png",size:5,type:"image/png"}],"monitorImages")',context);
 await runInContext('addImages([{name:"finding.png",size:5,type:"image/png"}],"")',context);
 let media=runInContext("readMediaMeta()",context);
 assert.deepEqual(Array.from(media.introImages),["scene.png"]);assert.deepEqual(Array.from(media.monitorImages),["train.png"]);
 await runInContext('addImages([{name:"scene.png",size:5,type:"image/png"}],"monitorImages")',context);
 media=runInContext("readMediaMeta()",context);assert.deepEqual(Array.from(media.introImages),["scene.png"]);assert.deepEqual(Array.from(media.monitorImages),["train.png","scene.png"]);
  const valid=runInContext('prepareCprPreset({caseMode:"algorithm",algorithmId:"reanimation-kind",values:defaultVitals()})',context);assert.equal(valid.notice,"");


});

test("Original-Remote wird aus VitaSim erzeugt und alle lokalen Skripte und Styles sind vorhanden",async()=>{
 const {Script}=await import("node:vm");
 execFileSync(process.execPath,[fileURLToPath(new URL("../prepare-training.mjs",import.meta.url))]);
 const root=new URL("../public/training/",import.meta.url),h=readFileSync(new URL("remote.html",root),"utf8");
 assert.match(h,/id="vitalsGrid"/);assert.match(h,/id="trainerWorkspace"/);assert.match(h,/id="remoteGradientSeconds"/);assert.doesNotMatch(h,/src="[^"]*device-client\.js"/);
 for(const [,url] of h.matchAll(/(?:src|href)="\/training\/([^"]+)"/g)){const path=url.split("?")[0];const file=readFileSync(new URL(path,root),"utf8");if(path.endsWith(".js"))new Script(file,{filename:path});}
 for(const [,script] of h.matchAll(/<script>([\s\S]*?)<\/script>/g))new Script(script);
});


test("Kompakte Startsequenz: interne Daten getrennt, Terminal vor Szenenbildern, genau ein Start",async()=>{
 const root=new URL("../public/training/",import.meta.url);
 const calls=[],go=[],nodes=new Map();
 const node=()=>({value:"",textContent:"",innerHTML:"",children:[],classList:{add(){},remove(){},toggle(){},contains(){return false;}},style:{},setAttribute(){},addEventListener(){},focus(){}});
 const doc={getElementById:id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);},documentElement:node(),body:node(),activeElement:node(),addEventListener(){}};
 const p={...CASES.normal,id:"normal",name:"Geheime Diagnose",scene:"Test",sample:{S:"Interne Anamnese"},opqrst:{Q:"Interner Charakter"},instructorText:"Interne Lösung",trainingGoal:"Unsichtbares Ausbildungsziel",keywords:["Schlagwort-Privat"],dispatch:{keyword:"Fiktive Meldung",location:"Fiktive Adresse"},introImages:["alarm.png","one.png","two.png"],imageTitles:{"alarm.png":"Einsatzmeldung"},variants:[{name:"Variante"}]};
 const imgs=["alarm.png","one.png","two.png"].map((name,i)=>({name,data:"data:image/png;base64,aa"+i}));
 const ctx=createContext({document:doc,window:{RSDialog:{choice:async()=>true},scrollTo(){}},esc:s=>String(s??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;"),status(){},cloud:{api:async(endpoint,cmd)=>{calls.push([endpoint,cmd]);if(endpoint.startsWith("case?"))return{preset:p,images:imgs,sounds:[{name:"test.wav",data:"data:audio/wav;base64,AAAA"}]};if(endpoint==="state")return{phase:"idle",version:7};return{phase:"running"};},go:(...a)=>go.push(a)}});
 for(const f of ["case-start-ui.js","case-start.js"])runInContext(readFileSync(new URL(f,root),"utf8"),ctx);
 await runInContext('openCaseStartPreview("normal")',ctx);
 const panel=()=>doc.getElementById("caseStartBody").innerHTML;
 assert.equal(calls.length,1);assert.match(panel(),/Fallvariante/);assert.match(panel(),/type="radio" name="caseStartPurposeChoice"/);assert.equal(doc.getElementById("caseStartPurpose").value,"Freies Üben");assert.doesNotMatch(panel(),/Interne Lösung/);runInContext("changeCaseStartStep(2,true)",ctx);assert.match(panel(),/aria-current="step"[^>]*><span class="ux-step-number">1/);
 doc.getElementById("caseStartVariant").value="0";doc.getElementById("caseStartExam").onchange();assert.equal(doc.getElementById("caseStartPurpose").value,"RS-Prüfung");doc.getElementById("caseStartName1").value="Test PO";doc.getElementById("caseStartRole1").value="PO";doc.getElementById("caseStartRole2").value="GO";
 await runInContext("launchCaseStart()",ctx);assert.equal(calls.length,1);assert.match(panel(),/Interne Anamnese/);assert.match(panel(),/Interner Charakter/);assert.match(panel(),/data-kind="situation"/);assert.doesNotMatch(panel(),/<details|Ausbilder-Cockpit|<audio|test.wav|Unsichtbares Ausbildungsziel|Schlagwort-Privat|brief-private-note/);
 await runInContext("launchCaseStart()",ctx);assert.equal(calls.length,1);assert.match(panel(),/Fiktive Meldung/);assert.match(panel(),/Fiktive Adresse/);assert.doesNotMatch(panel(),/Interne Lösung|Interne Anamnese|Geheime Diagnose/);
 assert.equal(doc.getElementById("caseStartRemote").textContent,"Fallbilder");
 assert.match(panel(),/data-count="4"/);assert.match(panel(),/aria-current="step"[^>]*><span class="ux-step-number">3<\/span><span>Einsatzmeldung/);
 assert.equal(runInContext("caseStartImages().length",ctx),2);
 await runInContext("launchCaseStart()",ctx);assert.equal(calls.length,1);assert.match(panel(),/Bild 1 \/ 2/);assert.match(panel(),/brief-thumbnails/);assert.match(panel(),/aria-current="step"[^>]*><span class="ux-step-number">4<\/span><span>Fallbilder/);assert.doesNotMatch(panel(),/Fiktive Meldung|Interne Anamnese/);
 doc.getElementById("caseStartBack").onclick();assert.match(panel(),/aria-current="step"[^>]*><span class="ux-step-number">3<\/span><span>Einsatzmeldung/);assert.match(panel(),/Fiktive Meldung/);await runInContext("launchCaseStart()",ctx);assert.match(panel(),/aria-current="step"[^>]*><span class="ux-step-number">4<\/span><span>Fallbilder/);assert.equal(calls.length,1);
 runInContext("caseStartToggleZoom()",ctx);assert.match(panel(),/brief-gallery-image zoom/);
 await runInContext("launchCaseStart()",ctx);assert.equal(calls.length,1);assert.match(panel(),/Bild 2 \/ 2/);
 await runInContext("launchCaseStart()",ctx);
 assert.equal(calls.length,3);assert.equal(calls[2][1].type,"startCase");assert.equal(calls[2][1].variantIndex,0);assert.equal(calls[2][1].purpose,"RS-Prüfung");assert.equal(calls[2][1].participants[0].name,"Test PO");assert.equal(go[0][0],"remote.html");
 // Legacy terminal screenshots still display when no structured message exists.
 p.dispatch={};runInContext("caseStartBusy=false;caseStartStep=2;caseStartImageIndex=-1;renderCaseStartPreview()",ctx);assert.match(panel(),/brief-legacy-image/);assert.match(panel(),/data:image\/png;base64,aa0/);
 p.dispatch={details:"<script>private</script>"};runInContext("renderCaseStartPreview()",ctx);assert.match(panel(),/&lt;script&gt;/);assert.doesNotMatch(panel(),/<script>private/);
 // A case without separate scene photos proceeds directly from dispatch to start.
 p.introImages=["alarm.png"];runInContext("caseStartStep=2;caseStartViewedImages=new Set();renderCaseStartPreview()",ctx);assert.match(panel(),/data-count="3"/);assert.equal(doc.getElementById("caseStartRemote").textContent,"▶ Szenario starten");
});


test("Fallbibliothek trennt Prüfungsbeispiele und Szenarien exklusiv",()=>{
 const cards=readFileSync(new URL("../public/training/library-cards.js",import.meta.url),"utf8");
 const grid={innerHTML:"",querySelectorAll:()=>[]},count={textContent:""};
 const ctx=createContext({window:{VitaSimCore:{escapeHtml:String}},q:{value:""},cat:{value:""},diff:{value:""},difficultyFilter:{value:""},grid,count,libraryVisibleCases:rows=>rows,enhanceLibraryCards(){},canEditCases:false,libraryMode:"exam"});
 runInContext(cards,ctx);runInContext('cases=[{id:"exam",name:"Freigegebener Fall",rsExamExample:true,difficulty:"hard"},{id:"test",name:"Übungsfall",rsExamExample:false,difficulty:"easy"},{id:"old",name:"Altfall",rsExamExample:false}];render()',ctx);
 assert.match(grid.innerHTML,/Freigegebener Fall/);assert.doesNotMatch(grid.innerHTML,/Übungsfall/);
 assert.match(grid.innerHTML,/Starten/);assert.doesNotMatch(grid.innerHTML,/Bearbeiten|Duplizieren|Löschen|data-variant/);
 runInContext('canEditCases=true;render()',ctx);assert.match(grid.innerHTML,/Bearbeiten/);assert.match(grid.innerHTML,/Löschen/);
 runInContext('libraryMode="scenario";render()',ctx);assert.match(grid.innerHTML,/Übungsfall/);assert.match(grid.innerHTML,/Nicht eingestuft/);assert.doesNotMatch(grid.innerHTML,/Freigegebener Fall/);
 runInContext('difficultyFilter.value="easy";render()',ctx);assert.match(grid.innerHTML,/Einfach/);assert.doesNotMatch(grid.innerHTML,/Altfall/);
 runInContext('difficultyFilter.value="unrated";render()',ctx);assert.match(grid.innerHTML,/Altfall/);assert.doesNotMatch(grid.innerHTML,/Übungsfall/);
 runInContext('difficultyFilter.value="hard";render()',ctx);assert.doesNotMatch(grid.innerHTML,/Freigegebener Fall|Übungsfall/);
 runInContext('difficultyFilter.value="";render()',ctx);runInContext('cases[0].rsExamExample=false;render()',ctx);assert.match(grid.innerHTML,/Freigegebener Fall/);runInContext('libraryMode="exam";render()',ctx);assert.doesNotMatch(grid.innerHTML,/Freigegebener Fall/);
});

test("Raumanmeldung führt zur Steuerung oder Beobachtung",async()=>{
 const src=readFileSync(new URL("../training/home.js",import.meta.url),"utf8");
 const nodes=new Map(["room","cloudLoginForm","code","loginMessage"].map(id=>[id,{value:id==="code"?"123456":""}]));
 const calls=[],go=[];let controller=true;
 const ctx=createContext({document:{getElementById:id=>nodes.get(id)},location:{search:"",replace:x=>go.push(x)},URLSearchParams,sessionStorage:{getItem:()=>null,setItem(){}},fetch:async(url)=>{calls.push(url);return{ok:true,json:async()=>({audience:"control",controller,count:controller?1:2})};}});
 runInContext(src,ctx);await nodes.get("cloudLoginForm").onsubmit({preventDefault(){},submitter:{disabled:false}});
 assert.deepEqual(calls,["/api/room/3/login","/api/room/3/state","/api/room/3/presence"]);assert.deepEqual(go,["/training/library.html?room=3"]);
 controller=false;await nodes.get("cloudLoginForm").onsubmit({preventDefault(){},submitter:{disabled:false}});assert.equal(go[1],"/training/notes.html?room=3");
});

test("Fernbedienung: kompakte SAMPLE-Liste und natives Scrollen im Seitenfenster",()=>{
 const html=readFileSync(new URL("../public/training/remote.html",import.meta.url),"utf8");
 const js=readFileSync(new URL("../public/training/js/pages/remote.js",import.meta.url),"utf8");
 const labels=js.match(/const ANAM_LABELS=.*?;\n/)[0];
 const render=js.slice(js.indexOf("function renderRemoteAnamnesisSheet()"),js.indexOf("function toggleRemoteAnamnesis("));
 const host={innerHTML:""};
 const ctx=createContext({document:{getElementById:()=>host},extras:{sample:{S:"<Test>",M:"Medikation"},opqrst:{O:"Nicht im Schnellfenster"}},esc:s=>String(s).replaceAll("<","&lt;").replaceAll(">","&gt;")});
 runInContext(labels+render+"renderRemoteAnamnesisSheet()",ctx);
 assert.equal((host.innerHTML.match(/class="remote-sample-row"/g)||[]).length,7);
 assert.match(host.innerHTML,/&lt;Test&gt;/);assert.doesNotMatch(host.innerHTML,/Nicht im Schnellfenster|<details|OPQRST/);
 assert.match(html,/aria-label="Anamnese nach SAMPLE\(R\)"/);
 assert.match(html,/id="cloudDeviceStatus"/);assert.doesNotMatch(html,/<span>Nur dieses Gerät<\/span>/);
 const summary=readFileSync(new URL("../public/training/js/optional-notes.js",import.meta.url),"utf8");assert.match(summary,/tn-review-table/);assert.match(summary,/Reevaluierung/);
 const script=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].find(m=>m[1].includes("syncVitaViewport"))[1];
 let wheel;const sc={scrollHeight:900,clientHeight:400,scrollTop:0};
 runInContext(script,createContext({window:{innerHeight:500},document:{body:{classList:{contains:()=>false},style:{}},documentElement:{style:{setProperty(){}}},scrollingElement:sc},addEventListener:(type,fn)=>{if(type==="wheel")wheel=fn;}}));
 let prevented=false;
 wheel({target:{closest:()=>({})},deltaY:50,preventDefault:()=>{prevented=true;}});
 assert.equal(prevented,false);assert.equal(sc.scrollTop,0);
 wheel({target:{closest:()=>null},deltaY:50,preventDefault:()=>{prevented=true;}});
 assert.equal(prevented,true);assert.equal(sc.scrollTop,50);
});

test("Build verarbeitet Windows-CRLF und Linux-LF identisch",()=>{
 const cloud=fileURLToPath(new URL("../",import.meta.url));
 const temp=mkdtempSync(join(cloud,".crlf-test-"));
 try{
  const c=join(temp,"cloud"),original=join(temp,"app/public"),output=join(c,"public/training");
  mkdirSync(c,{recursive:true});mkdirSync(dirname(original),{recursive:true});
  cpSync(join(cloud,"../app/public"),original,{recursive:true});
  for(const entry of ["prepare-training.mjs","src","training"])cpSync(join(cloud,entry),join(c,entry),{recursive:true});
  const build=()=>execFileSync(process.execPath,[join(c,"prepare-training.mjs")]);
  build();
  const transformed=["library.html","library-cards.js","case-start-ui.js","editor.html","remote.html","js/pages/remote.js","js/optional-notes.js","js/remote/debriefing.js","debriefing.html","js/pages/debriefing.js","free-simulation.html","js/free-observation.js"];
  const reference=new Map(transformed.map(name=>[name,readFileSync(join(output,name),"utf8")]));
  function windowsCheckout(dir){
   for(const entry of readdirSync(dir,{withFileTypes:true})){
    const path=join(dir,entry.name);
    if(entry.isDirectory())windowsCheckout(path);
    else if(/\.(?:js|html)$/.test(entry.name)){
     const lf=readFileSync(path,"utf8").replace(/\r\n/g,"\n");
     writeFileSync(path,lf.replace(/\n/g,"\r\n"));
    }
   }
  }
  windowsCheckout(original);build();
  for(const [name,expected] of reference)assert.equal(readFileSync(join(output,name),"utf8"),expected,name);
 }finally{rmSync(temp,{recursive:true,force:true});}
});

test("Mobile Fallbibliothek: kompakte Raumleiste, ausgerichtete Filter, variable Kartenhöhen und sichtbare Aktionen",()=>{
 const css=readFileSync(new URL("../public/training/training.css",import.meta.url),"utf8");
 const html=readFileSync(new URL("../public/training/library.html",import.meta.url),"utf8");
 const mobile=css.slice(css.indexOf("/* Phone workspace:"));
 assert.match(mobile,/@media\(max-width:620px\)/);
 assert.match(mobile,/@media\(max-width:460px\)/);
 assert.match(mobile,/\.workspace-tile>span:last-child\{[^}]*white-space:normal!important[^}]*overflow-wrap:anywhere/);
 assert.match(mobile,/\.case-library-tools #cat\{grid-column:1;grid-row:2\}/);
 assert.match(mobile,/\.case-library-tools #diff\{grid-column:2;grid-row:2\}/);
 assert.match(mobile,/\.case-library-tools #difficultyFilter\{grid-column:1\/-1;grid-row:3\}/);
 assert.match(mobile,/\.case-tile-grid:not\(\.can-edit-cases\) \.case-tile\{display:flex!important[^}]*height:auto!important/);
 assert.match(mobile,/\.case-tile-grid \.case-tile>\.case-keywords:empty\{display:none!important\}/);
 assert.match(mobile,/\.case-tile-grid\.can-edit-cases \.case-tile-actions\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)!important\}/);
 assert.match(mobile,/\.case-tile-grid \.case-tile-actions>button\{min-height:44px!important/);
 assert.match(html,/id="presentationOpen"/);
 for(const id of ["scenarioTab","examTab","freeSimulation","eveningTab","newCase","q","cat","difficultyFilter","diff"])assert.match(html,new RegExp('id="'+id+'"'));
});

test("CPR-Fernbedienung zeigt alle aktiven V8-Kriterien und synchronisiert beide Pausentasten",async()=>{
 const base=new URL("../public/training/",import.meta.url);
 const css=readFileSync(new URL("rs-review.css",base),"utf8");
 assert.doesNotMatch(css,/#algorithmCaseWorkspace\s+\.algo-dual-(?:list|totals)[^{]*\{[^}]*display\s*:\s*none/);
 const js=readFileSync(new URL("js/pages/remote.js",base),"utf8");
 const pause=js.slice(js.indexOf("function trainingPauseLabel("),js.indexOf("async function endTraining("));
 const workspace=js.slice(js.indexOf("function algorithmAssessments("),js.indexOf("async function activateCprRosc("));
 for(const age of ["erwachsene","kind","saeugling"]){
  const path=algorithms.paths.find(p=>p.id==="reanimation-"+age);
  const preset={...CASES["cpr-rosc-test"],algorithmId:path.id};
  let s=step(initial(100,"cpr-rosc-test",preset),"start");
  const host={},buttons=[0,1].map(()=>({classList:{toggle(){}}}));
  const ctx=createContext({
   document:{getElementById:()=>host,querySelectorAll:()=>buttons,body:{classList:{toggle(){}}}},
   remoteCaseMode:"algorithm",remoteAlgorithmPath:path,esc:String,state:{},liveDebriefSession:{exercisePurpose:"Üben"},
   window:{VitaSimCore:{isRsExam:purpose=>purpose==="RS-Prüfung"}},
   fetch:async()=>{s=step(s,s.phase==="paused"?"resume":"pause");return Response.json({state:{paused:s.phase==="paused"}});},
   replaceRemoteState:patch=>Object.assign(ctx.state,patch),render(){ctx.syncTrainingPause()}
  });
  runInContext(pause+workspace,ctx);
  for(const purpose of ["Üben","RS-Prüfung"])for(const enabled of [false,true]){
   ctx.liveDebriefSession.exercisePurpose=purpose;
   s=step(s,"algorithmQcpr",{enabled});ctx.state.algorithmQcpr=enabled;
   ctx.renderAlgorithmCaseWorkspace();
   assert.equal(host.hidden,false);assert.ok(host.innerHTML.includes(path.title));
   assert.match(host.innerHTML,/id="algoPauseBtn"[^>]*><span class="pause-symbol"/);
   assert.equal(host.innerHTML.includes('id="algorithmTotalPO"'),purpose==="RS-Prüfung");
   for(const role of ["PO","GO"]){
    assert.equal(ctx.algorithmMaxTotal(role),200);
    for(const [i,row] of path.rubricRows.entries()){
     const max=roleMax(s,i,role);
     const visible=host.innerHTML.includes('data-step="'+i+'" data-role="'+role+'"')||host.innerHTML.includes('data-step="'+i+'" data-role="shared"');
     assert.equal(visible,max>0,age+" / "+role+" / "+i);
     if(max)assert.ok(host.innerHTML.includes(row[role.toLowerCase()]));
    }
   }
  }
  await Promise.all([ctx.toggleTrainingPause(),ctx.toggleTrainingPause()]);
  assert.equal(s.phase,"paused");
  for(const b of buttons)assert.match(b.innerHTML,/pause-symbol play.*Fortsetzen/);
  await ctx.toggleTrainingPause();
  assert.equal(s.phase,"running");
  for(const b of buttons){assert.match(b.innerHTML,/class="pause-symbol".*Pause/);assert.equal(b.disabled,false);}
  s=step(s,"algorithmPatch",{id:"step-0",patch:{poLevel:"full",goLevel:"partial"}});
  s=step(s,"stop");assert.equal(s.algorithmAssessments["step-0"].goLevel,"partial");
 }
});
