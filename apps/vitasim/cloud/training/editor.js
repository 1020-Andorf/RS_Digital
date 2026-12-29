"use strict";
const vc=window.VitaCloud,params=new URLSearchParams(location.search);
const metaFields={cloudCategory:"category",cloudKeywords:"keywordsText",cloudScene:"scene",cloudSafety:"safety",cloudSituation:"situation",cloudGoal:"trainingGoal",cloudInstructor:"instructorText"};
const dispatchFields={cloudDispatchKeyword:"keyword",cloudDispatchUnit:"unit",cloudDispatchLocation:"location",cloudDispatchPatient:"patient",cloudDispatchDetails:"details"};
// A missing selection keeps the usage-based shortcuts. An empty selection hides them.
const visibilityBox=$("caseMeasureVisibility");
let autoQuick,quickOptions,quickPicker,quickIds=[];
function installQuickPicker(){
 quickPicker=document.createElement("details");
 quickPicker.className="rs-quick-picker";
 quickPicker.innerHTML='<summary></summary><label><input type="checkbox" checked> Automatisch nach Häufigkeit</label><p></p><div class="rs-quick-options"></div>';
 visibilityBox.after(quickPicker);
 autoQuick=quickPicker.querySelector("input");quickOptions=quickPicker.querySelector(".rs-quick-options");

 autoQuick.onchange=syncQuickMeasures;
 quickOptions.onchange=({target})=>{
  quickIds=quickIds.filter(id=>id!==target.value);
  if(target.checked)quickIds.push(target.value);
  updateQuickSummary();
 };
 visibilityBox.addEventListener("change",syncQuickMeasures);
 loadQuickMeasures(cloudSource||{});
}
function readQuickMeasures(){
 if(!autoQuick)return cloudSource?.quickMeasures;
 return autoQuick.checked?undefined:[...quickIds];
}
function updateQuickSummary(){
 const mode=autoQuick.checked?"Automatisch":quickIds.length?quickIds.length+" ausgewählt":"Aus";
 quickPicker.querySelector("summary").textContent="Schnellzugriff · "+mode;
 for(const box of quickOptions.querySelectorAll("input")){
  const rank=quickIds.indexOf(box.value)+1;
  box.nextElementSibling.textContent=rank?rank+". ":"";
 }
}
function syncQuickMeasures(){
 if(!quickPicker)return;
 const enabled=[...visibilityBox.querySelectorAll("input:checked")];
 const allowed=new Set(enabled.map(input=>input.value));
 quickIds=quickIds.filter(id=>allowed.has(id));
 quickPicker.querySelector("p").textContent=autoQuick.checked?"Bis zu vier häufig verwendete Maßnahmen. Für eine eigene Auswahl die Automatik ausschalten.":!enabled.length?"Aktiviere zuerst Maßnahmen in der Liste oben.":"Die Reihenfolge beim Auswählen bestimmt die Reihenfolge der Kacheln. Ohne Auswahl bleibt der Schnellzugriff ausgeblendet.";
 quickOptions.hidden=autoQuick.checked;
 quickOptions.replaceChildren();
 for(const source of autoQuick.checked?[]:enabled){
  const label=document.createElement("label"),box=document.createElement("input");
  box.type="checkbox";box.value=source.value;box.checked=quickIds.includes(box.value);
  label.append(box,document.createElement("b"),source.closest("label").textContent.trim());quickOptions.append(label);
 }
 updateQuickSummary();
}
const originalVisibility=renderOfflineMeasureVisibility,originalBulk=setCaseMeasureVisibility;
renderOfflineMeasureVisibility=selected=>{originalVisibility(selected);syncQuickMeasures();};
setCaseMeasureVisibility=on=>{originalBulk(on);syncQuickMeasures();};
function loadQuickMeasures(p){
 if(!quickPicker)return;
 autoQuick.checked=!Array.isArray(p.quickMeasures);
 quickIds=autoQuick.checked?[]:[...new Set(p.quickMeasures)];
 syncQuickMeasures();
}
function fillMeta(p){loadQuickMeasures(p);for(const [id,key] of Object.entries(dispatchFields))document.getElementById(id).value=p.dispatch?.[key]||"";for(const [id,key] of Object.entries(metaFields))document.getElementById(id).value=key==="keywordsText"?(p.keywordsText||(p.keywords||[]).join(", ")):key==="category"?(p.category==="Trauma"||!p.category&&/fraktur|trauma|sturz|schnitt|vu |verätzung|wunde/i.test([p.name,p.description,p.instructorText].join(" "))?"Trauma":"Internistisch"):p[key]||"";document.getElementById("cloudExamExample").checked=p.rsExamExample===true;document.getElementById("cloudDifficulty").value=["easy","medium","hard"].includes(p.difficulty)?p.difficulty:"unrated";}
function currentMeta(){const meta=Object.fromEntries(Object.entries(metaFields).map(([id,key])=>[key,document.getElementById(id).value.trim()]));meta.dispatch=Object.fromEntries(Object.entries(dispatchFields).map(([id,key])=>[key,document.getElementById(id).value.trim()]));meta.keywords=meta.keywordsText.split(/[,;\n]/).map(s=>s.trim()).filter(Boolean);meta.rsExamExample=document.getElementById("cloudExamExample").checked===true;meta.difficulty=document.getElementById("cloudDifficulty").value||"unrated";meta.quickMeasures=readQuickMeasures();return meta;}
let cloudSource=null,cloudRevision=null,cloudId=null,loadingCloud=false;
let soundCues={},findings=[];
let legacyReactions={},mediaMeta={imageTitles:{},soundTitles:{},introImages:[],monitorImages:[]};
function medicationImageNames(){return new Set(findings.filter(f=>f.kind==="medication").flatMap(f=>[f.image,...(f.medications||[]).map(m=>m.image)]).filter(Boolean));}
function readMediaMeta(){const privateImages=medicationImageNames();return {
 imageTitles:Object.fromEntries(images.map(x=>[x.name,mediaMeta.imageTitles[x.name]||''])),
 soundTitles:Object.fromEntries(sounds.map(x=>[x.name,mediaMeta.soundTitles[x.name]||''])),
 soundCues:Object.fromEntries(sounds.filter(x=>soundCues[x.name]).map(x=>[x.name,soundCues[x.name]])),findings:findings.map(f=>({...f,image:images.some(x=>x.name===f.image)?f.image:"",...(f.kind==="medication"?{medications:(f.medications||[]).map(m=>({...m,image:images.some(x=>x.name===m.image)?m.image:""}))}:{})})),
 introImages:images.filter(x=>mediaMeta.introImages.includes(x.name)&&!privateImages.has(x.name)).map(x=>x.name),
 monitorImages:images.filter(x=>mediaMeta.monitorImages.includes(x.name)&&!privateImages.has(x.name)).map(x=>x.name)
};}
function mediaTitle(name,kind){
 const input=document.createElement('input');input.type='text';input.maxLength=120;input.placeholder='Anzeigetitel';input.value=mediaMeta[kind][name]||'';input.setAttribute('aria-label','Anzeigetitel '+name);
 input.oninput=()=>{mediaMeta[kind][name]=input.value;};return input;
}
function phaseCheck(name,key,title){const l=document.createElement('label'),c=document.createElement('input');c.type='checkbox';c.checked=mediaMeta[key].includes(name);c.dataset.mediaName=name;c.dataset.mediaPhase=key;c.onchange=()=>{mediaMeta[key]=mediaMeta[key].filter(x=>x!==name);if(c.checked)mediaMeta[key].push(name);};l.append(c,' '+title);return l;}
const baseRenderImages=renderImages;renderImages=function(){
 // New uploads default to visible in preview; explicit deselection is retained.
 for(const x of images)if(!Object.hasOwn(mediaMeta.imageTitles,x.name)){mediaMeta.imageTitles[x.name]='';mediaMeta.introImages.push(x.name);}
 baseRenderImages();
 const rows=$('images').querySelectorAll('.thumb');rows.forEach((row,i)=>{const x=images[i],box=document.createElement('div');box.className='image-phase-row';box.append(mediaTitle(x.name,'imageTitles'),phaseCheck(x.name,'introImages','Vor Beginn'),phaseCheck(x.name,'monitorImages','Im Training'));row.append(box);});renderFindings();syncPrivateImages();
};
function syncPrivateImages(){
 const locked=medicationImageNames();
 for(const checkbox of $('images').querySelectorAll('[data-media-phase]')){
  checkbox.disabled=locked.has(checkbox.dataset.mediaName);
  checkbox.checked=!checkbox.disabled&&mediaMeta[checkbox.dataset.mediaPhase].includes(checkbox.dataset.mediaName);
  checkbox.title=checkbox.disabled?"Nur über den Medikamentenbefund verfügbar":"";
 }
}
const baseAddImages=addImages;
addImages=async function(files,phase="introImages"){
 const names=new Set([...files].filter(f=>f.size<=2*1024*1024).map(f=>f.name)),previous=new Set(images.map(x=>x.name));
 await baseAddImages(files);
 for(const x of images)if(names.has(x.name)){
  if(!previous.has(x.name)||!phase){for(const key of ["introImages","monitorImages"])mediaMeta[key]=mediaMeta[key].filter(n=>n!==x.name);}
  if(phase&&!mediaMeta[phase].includes(x.name))mediaMeta[phase].push(x.name);
 }
 renderImages();
};
for(const [id,phase] of [["presetTrainingImageUpload","monitorImages"],["presetFindingImageUpload",""]]){
 const picker=$(id);if(picker)picker.addEventListener("change",async()=>{try{await addImages(picker.files,phase);}catch(e){setStatus(e.message);}finally{picker.value="";}});
}
let previewAudio=null,previewButton=null;
function stopEditorSound(){if(previewAudio){previewAudio.pause();previewAudio=null;}if(previewButton){previewButton.textContent="▶ Anhören";previewButton=null;}}
const baseRenderSounds=renderSounds;renderSounds=function(){
 stopEditorSound();baseRenderSounds();
 $('sounds').querySelectorAll('.sound-offline-row').forEach((row,i)=>{
  const name=sounds[i].name,select=document.createElement("select"),label=document.createElement("label"),title=document.createElement("label"),options=document.createElement("div");
  select.setAttribute("aria-label","Automatische Wiedergabe bei Ereignis "+name);select.innerHTML='<option value="">Nur manuell</option>'+cloudEventOptions(soundCues[name]||"");select.value=soundCues[name]||"";select.onchange=()=>soundCues[name]=select.value;
  label.textContent="Auslösung";label.append(select);title.textContent="Anzeigetitel";title.append(mediaTitle(name,'soundTitles'));options.className="editor-sound-options";options.append(title,label);row.append(options);
  const play=row.querySelector('[data-play-sound]');if(play)play.onclick=async()=>{if(previewButton===play){stopEditorSound();return;}stopEditorSound();const a=new Audio(sounds[i].data);previewAudio=a;previewButton=play;play.textContent="■ Stop";a.onended=()=>{if(previewAudio===a)stopEditorSound();};try{await a.play();}catch(e){if(previewAudio===a)stopEditorSound();setStatus("Sound konnte nicht abgespielt werden: "+e.message);}};
 });
};
window.addEventListener?.("pagehide",stopEditorSound);
function renderFindings(){
 const host=$("cloudFindings");if(!host)return;host.replaceChildren();
 const element=(tag,cls)=>{const n=document.createElement(tag);if(cls)n.className=cls;return n;};
 const label=(title,n)=>{const l=element("label");l.textContent=title;l.append(n);return l;};
 const field=(record,key,max,tag="input")=>{const n=element(tag);n.maxLength=max;n.value=record[key]||"";n.oninput=()=>record[key]=n.value;return n;};
 const imageField=(record)=>{const n=element("select");n.append(new Option("Kein Bild",""),...images.map(x=>new Option(mediaMeta.imageTitles[x.name]||x.name,x.name)));n.value=record.image||"";n.onchange=()=>{record.image=n.value;syncPrivateImages();};return n;};
 const button=(title,fn,cls)=>{const b=element("button",cls);b.type="button";b.textContent=title;b.onclick=fn;return b;};
 findings.forEach((f,i)=>{
  const medication=f.kind==="medication",row=element("section","finding-editor-card"),head=element("div","finding-editor-head"),heading=element("strong");
  heading.textContent=medication?"Medikamentenbefund":"Untersuchungsbefund";head.append(heading,button("Entfernen",()=>{findings.splice(i,1);renderFindings();syncPrivateImages();},"finding-remove"));row.append(head);
  const fields=element("div","finding-editor-fields"),title=field(f,"title",100),text=field(f,"text",1000,"textarea");title.placeholder=medication?"z. B. Medikamentenplan":"Befundtitel";text.rows=2;text.placeholder=medication?"Weitere Angaben oder vorhandene Medikationsliste":"Untersuchungsergebnis";
  fields.append(label("Titel",title),label(medication?"Foto des Medikationsplans":"Befundbild",imageField(f)),label(medication?"Zusätzliche Angaben":"Befundtext",text));row.append(fields);
  if(medication){
   f.medications??=[];const tools=element("div","finding-editor-actions");
   tools.append(button("SAMPLE(R) – Medikation übernehmen",()=>{const value=$("presetSampleM")?.value?.trim();if(!value){setStatus("Keine Medikation in SAMPLE(R) hinterlegt.");return;}const combined=[f.text,value].filter(Boolean).join("\n");if(f.text?.includes(value))return;if(combined.length>1000){setStatus("Medikation ist zu lang. Bitte im Befundtext kürzen.");return;}f.text=combined;text.value=combined;}));
   row.append(tools);
   const meds=element("div","medication-editor-list");
   for(const [j,m] of f.medications.entries()){
    const item=element("div","medication-editor-row"),fields=element("div","medication-editor-fields");
    const name=field(m,"name",150),strength=field(m,"strength",100),schedule=field(m,"schedule",150),note=field(m,"note",300);
    fields.append(label("Medikament",name),label("Wirkstärke / Packung",strength),label("Einnahme laut Fall",schedule),label("Hinweis",note),label("Packungsfoto",imageField(m)));
    item.append(fields,button("Entfernen",()=>{f.medications.splice(j,1);renderFindings();syncPrivateImages();},"finding-remove"));meds.append(item);
   }
   row.append(meds,button("+ Medikament",()=>{if(f.medications.length>=20){setStatus("Maximal 20 Medikamente je Befund.");return;}f.medications.push({name:"",strength:"",schedule:"",note:"",image:""});renderFindings();}));
  }
  host.append(row);
 });
}
function addFinding(medication=false){
 if(findings.length>=20){setStatus("Maximal 20 interaktive Befunde pro Fall.");return;}
 findings.push(medication?{kind:"medication",title:"Medikamentenliste",text:"",image:"",medications:[]}:{title:"",text:"",image:""});renderFindings();
}
if($("cloudFindingAdd"))$("cloudFindingAdd").onclick=()=>addFinding();
if($("cloudMedicationAdd"))$("cloudMedicationAdd").onclick=()=>addFinding(true);

function cloudEventOptions(selected=''){
 const list=[...coreOrder.filter(k=>developments[k]).map(k=>[k,eventCards.find(c=>c.action===k)?.name||coreLabels[k]]),...customDevelopments.map((d,i)=>['custom:'+i,d.name||'Ereignis '+(i+1)])];
 if(selected&&!list.some(([k])=>k===selected))list.push([selected,selected+' (Verknüpfung prüfen)']);
 return list.map(([k,n])=>'<option value="'+esc(k)+'" '+(k===selected?'selected':'')+'>'+esc(n)+'</option>').join('');
}
function normalizedRule(r,i){const cs=structuredClone(r.conditions?.length?r.conditions:r.condition?[r.condition]:[defaultAutoCondition()]);for(const c of cs)if(c?.type==='measure'){const m=caseMeasureCatalog.measures.find(m=>m.id===c.measure||m.aliases?.includes(c.measure));if(m)c.measure=m.label;}return {...r,id:r.id||'trigger-'+(i+1),name:r.name||'Trigger '+(i+1),logic:r.logic==='or'?'or':'and',conditions:cs,action:{event:r.action?.event||'',note:r.action?.note||''}};}
function refreshRules(){if(typeof editorAutoTriggers!=='undefined')renderAutoTriggers();}
const originalSelect=selectEventOptions;selectEventOptions=function(...args){const result=originalSelect(...args);renderSounds();refreshRules();return result;};
// The current Pi version no longer executes old better/same/worse reaction rows.
renderMeasureReactionsEditor=function(cfg={}){legacyReactions=structuredClone(cfg);};
readMeasureReactionsEditor=()=>structuredClone(legacyReactions);
function selectCloudTemplate(button){$('fallTemplateSelect').value=button.dataset.template;document.querySelectorAll('.cloud-template-tile').forEach(tile=>tile.setAttribute('aria-pressed',String(tile===button)));}
async function applyFallTemplate(){
 const x=FALL_TEMPLATES[$('fallTemplateSelect').value]||FALL_TEMPLATES.blank;
 if(($('presetName').value||$('presetId').value)&&!await window.RSDialog.choice('Aktuelle Editorwerte durch das Template ersetzen?'))return;
 fillPreset({...x,id:'',name:'',caseMode:x.mode,developments:{},customDevelopments:[],eventCards:[],variants:[],autoTriggers:[]},[],[]);
 setStatus('Template angewendet. Titel und ID ergänzen.');
}
// Prevent deletion from silently redirecting a trigger to another numbered event.
function linked(ref){return Object.values(soundCues).includes(ref)||editorAutoTriggers.some(t=>t.action?.event===ref||triggerConditions(t).some(c=>c.type==='event'&&c.event===ref))||Object.values(legacyReactions).some(row=>Object.values(row||{}).some(x=>x===ref||x?.event===ref||x?.action===ref));}
function shiftRef(ref,i){const m=/^custom:(\d+)$/.exec(ref||'');return m&&Number(m[1])>i?'custom:'+(Number(m[1])-1):ref;}
const originalDelete=deleteEvent;
$('deleteEventBtn').removeEventListener('click',originalDelete);
deleteEvent=async function(){
 if(!currentEventKey.startsWith('custom:')){await originalDelete();return;}
 const index=Number(currentEventKey.split(':')[1]),ref='custom:'+index;
 if(linked(ref)){setStatus('Ereignis ist mit einer Regel verknüpft. Verknüpfung zuerst entfernen.');return;}
 const length=customDevelopments.length;await originalDelete();if(customDevelopments.length===length)return;
 for(const t of editorAutoTriggers){t.action.event=shiftRef(t.action.event,index);for(const c of triggerConditions(t))if(c.type==='event')c.event=shiftRef(c.event,index);}
 for(const row of Object.values(legacyReactions))for(const [k,v] of Object.entries(row||{})){if(typeof v==='string')row[k]=shiftRef(v,index);else if(v&&typeof v==='object'){if(v.event)v.event=shiftRef(v.event,index);if(v.action)v.action=shiftRef(v.action,index);}}
 for(const k of Object.keys(soundCues))soundCues[k]=shiftRef(soundCues[k],index);renderSounds();refreshRules();
};
$('deleteEventBtn').addEventListener('click',deleteEvent);

let cloudAlgorithms=[];
function renderChecklistPreview(){
 const panel=document.getElementById("cloudChecklistPreview");
 if(!panel?.open)return;
 const out=panel.querySelector("div"),path=cloudAlgorithms.find(x=>x.id===$("presetAlgorithmId").value);
 out.replaceChildren();
 if(!path){out.textContent="Bitte zuerst eine Checkliste auswählen.";return;}
 const list=document.createElement("ol");
 if(path.rubricRows?.length){
  const hint=document.createElement("p");
  hint.textContent="Die Vorschau enthält beide Varianten. Im Training bestimmt die QCPR-Auswahl, welche Kriterien aktiv sind.";
  out.append(hint);
  for(const row of path.rubricRows){
   const item=document.createElement("li");
   for(const role of ["po","go"]){
    if(!row[role]||!row[role+"Max"])continue;
    const line=document.createElement("div");
    line.textContent=role.toUpperCase()+" · "+row[role];item.append(line);
   }
   if(item.childElementCount)list.append(item);
  }
 }else for(const label of path.nodes||[]){
  const item=document.createElement("li");item.textContent=label;list.append(item);
 }
 out.append(list);
}
function prepareCprPreset(p){
 if(p.caseMode!=='algorithm')return {preset:p,notice:''};
 const preset=structuredClone(p),original=p.values||{},defaults=defaultVitals();
 const allBlank=Object.keys(defaults).every(k=>original[k]==null||original[k]===''||original[k]===0);
 const values={...original};let repaired=false;
 for(const [k,v] of Object.entries(defaults))if(allBlank||values[k]==null||values[k]===''||(k==='temp'&&values[k]===0)){values[k]=v;repaired=true;}
 preset.values=values;
 const known=cloudAlgorithms.some(a=>a.id===p.algorithmId);
 const notice=[!known?(p.algorithmId?'Checkliste „'+p.algorithmId+'“ ist nicht in der Cloud vorhanden. Bitte passende Checkliste auswählen.':'Bitte eine CPR-Checkliste auswählen.'):'',repaired?'Leere Simulationswerte wurden mit Editor-Standardwerten ergänzt. Bitte vor dem Speichern kontrollieren.':''].filter(Boolean).join(' ');
 if(!known)preset.algorithmId='';
 return {preset,notice};
}
const originalFill=fillPreset;
fillPreset=function(p,img,snd){if(!loadingCloud&&editorDraftReady){persistEditorDraft();const url=new URL(location.href);url.searchParams.delete("id");history.replaceState(null,"",url);editorSaved="";}const prepared=prepareCprPreset(p);p=prepared.preset;cloudSource=structuredClone(p);soundCues={...(p.soundCues||{})};findings=structuredClone(p.findings||[]);if(!loadingCloud){cloudRevision=null;cloudId=null;}editorAutoTriggers=(p.autoTriggers||[]).map(normalizedRule);mediaMeta={imageTitles:Object.fromEntries((img||[]).map(x=>[x.name,p.imageTitles?.[x.name]||''])),soundTitles:{...(p.soundTitles||{})},introImages:[...(p.introImages||p.images||(img||[]).map(x=>x.name))],monitorImages:[...(p.monitorImages||p.images||(img||[]).map(x=>x.name))]};const out=originalFill(p,img,snd);fillMeta(p);renderFindings();refreshRules();$('cloudChecklistStatus').textContent=prepared.notice;renderChecklistPreview();return out;};
function mergeRows(oldRows,newRows){return (newRows||[]).map((v,i)=>({...((oldRows||[]).find(x=>v.name&&x.name===v.name)||{}),...v}));}
function mergeOriginal(old,p){
 if(!old)return p;
 const out={...old,...p};
 // Fields not exposed by the legacy offline-editor stay unchanged.
 if(old.instructorText&&!p.instructorText)out.instructorText=old.instructorText;
 if(old.soundTitles)out.soundTitles={...old.soundTitles,...p.soundTitles};
 out.customDevelopments=mergeRows(old.customDevelopments,p.customDevelopments);
 out.variants=mergeRows(old.variants,p.variants);
 out.developments=Object.fromEntries(Object.entries(p.developments||{}).map(([k,v])=>[k,{...old.developments?.[k],...v}]));
 return out;
}
const originalCollect=collectPreset;collectPreset=()=>{
 if($('presetCaseMode').value!=='algorithm'&&!saveEventIfPossible(false))throw Error('Fallereignis bitte vollständig speichern.');
 const p={...mergeOriginal(cloudSource,originalCollect()),...currentMeta(),...readMediaMeta(),autoTriggers:readAutoTriggers(),measureReactions:structuredClone(legacyReactions)};
 for(const t of p.autoTriggers){if(t.enabled===false)continue;const refs=new Set([...Object.keys(p.developments||{}),...(p.customDevelopments||[]).map((_,i)=>'custom:'+i)]);if(!refs.has(t.action?.event))throw Error('Trigger „'+t.name+'“: gültiges Zielereignis auswählen.');for(const c of t.conditions||[])if(c.type==='event'&&!refs.has(c.event))throw Error('Trigger „'+t.name+'“: Bedingungsereignis auswählen.');}
 // Keep genuine old reaction data, but do not execute it as the original Pi no longer does.
 return p;
};
/* Store only the local case authoring draft, with the original revision for conflict checks. */
let editorDraftReady=false,editorSaved="",editorDraftWarning=false,editorLeaving=false;
const draftKey=()=> "editor-draft:"+vc.room+":"+(new URLSearchParams(location.search).get("id")||"new");
function draftSnapshot(){
 const raw={};for(const e of document.querySelectorAll(".offline-shell input[id],.offline-shell textarea[id],.offline-shell select[id]"))if(!["file","button","submit"].includes(e.type)&&!e.id.startsWith("cloudMeasure"))raw[e.id]=e.type==="checkbox"?e.checked:e.value;
 const variantRows=[...$("variantsEditor").querySelectorAll(".variant-editor-row")].map(row=>({name:row.querySelector(".var-name").value,description:row.querySelector(".var-desc").value,values:Object.fromEntries(vitalKeys.map(k=>[k,row.querySelector('[data-v="'+k+'"]').value])),rhythm:row.querySelector(".var-rhythm").value}));
 const preset={...cloudSource,...currentMeta(),id:$("presetId").value,name:$("presetName").value,values:baseValues(),rhythm:$("presetRhythm").value,caseMode:$("presetCaseMode").value,algorithmId:$("presetAlgorithmId").value,developments,customDevelopments,eventCards,variants:variantRows,findings,soundCues,...readMediaMeta(),autoTriggers:readAutoTriggers(),measureVisibility:readOfflineMeasureVisibility(),measureReactions:structuredClone(legacyReactions)};
 return JSON.stringify({originalId:cloudId,revision:cloudRevision,preset,images,sounds,raw,variantRows,currentEventKey});
}
function dirtyEditor(){if(!editorDraftReady)return false;try{return draftSnapshot()!==editorSaved;}catch{return true;}}
function persistEditorDraft(){if(!editorDraftReady)return;try{
 const snap=draftSnapshot(),key="rs-ux:"+draftKey();
 if(snap===editorSaved)return;
 localStorage.setItem(key,snap);editorDraftWarning=false;
 }catch{if(!editorDraftWarning){editorDraftWarning=true;setStatus("Lokaler Entwurf konnte nicht gespeichert werden. Bitte Fall speichern oder exportieren.");}}
}
function restoreDraft(d){
 loadingCloud=true;try{fillPreset(d.preset,d.images,d.sounds);selectEventOptions(d.currentEventKey);
 for(const [id,value] of Object.entries(d.raw||{})){const x=$(id);if(!x||x.type==="file")continue;if(x.type==="checkbox")x.checked=!!value;else x.value=value;}
 const rows=$("variantsEditor").querySelectorAll(".variant-editor-row");(d.variantRows||[]).forEach((v,i)=>{const row=rows[i];if(!row)return;row.querySelector(".var-name").value=v.name;row.querySelector(".var-desc").value=v.description;for(const k of vitalKeys)row.querySelector('[data-v="'+k+'"]').value=v.values[k];});
 }finally{loadingCloud=false;}
}
async function initializeEditorUX(){
 installQuickPicker();
 const shell=document.querySelector(".offline-shell");shell.classList.add("ux-editor-shell");
 const nav=document.createElement("nav");nav.className="ux-editor-nav";nav.setAttribute("aria-label","Abschnitte im Falleditor");
 const list=document.createElement("div");list.className="ux-editor-nav-list";
 const mobile=document.createElement("select");mobile.setAttribute("aria-label","Zum Abschnitt springen");mobile.append(new Option("Abschnitt wählen",""));
 const targets=[document.querySelector(".cloud-template-panel"),...shell.querySelectorAll(".fall-editor-subtitle")].filter(Boolean);
 targets.forEach((h,i)=>{const id=h.id||"ux-editor-section-"+i;h.id=id;const title=h.matches(".cloud-template-panel")?"Fallvorlage":h.textContent.trim();const b=document.createElement("button");b.type="button";b.textContent=title;b.onclick=()=>h.scrollIntoView({block:"start",behavior:"smooth"});b.dataset.section=id;list.append(b);mobile.append(new Option(title,id));});
 mobile.onchange=()=>{const h=$(mobile.value);h?.scrollIntoView({block:"start",behavior:"smooth"});};
 nav.append(list,mobile);shell.prepend(nav);
 const indicateSection=()=>{
  const visible=targets.filter(h=>h.getClientRects().length);
  const current=visible.filter(h=>h.getBoundingClientRect().top<=Math.max(180,innerHeight*.28)).pop()||visible[0];
  for(const button of list.children){
   if(button.dataset.section===current?.id){
    if(button.hasAttribute("aria-current"))continue;
    button.setAttribute("aria-current","location");
    if(list.scrollHeight>list.clientHeight)list.scrollTop=button.offsetTop-list.clientHeight/2;
   }else button.removeAttribute("aria-current");
  }
  if(current&&document.activeElement!==mobile)mobile.value=current.id;
 };
 addEventListener("scroll",indicateSection,{passive:true});
 addEventListener("resize",indicateSection);
 requestAnimationFrame(indicateSection);
 const refreshNav=()=>{for(const b of list.children)b.hidden=!!$(b.dataset.section)?.closest("[hidden]");for(const o of mobile.options)if(o.value)o.disabled=!!$(o.value)?.closest("[hidden]");};
 refreshNav();new MutationObserver(refreshNav).observe(shell,{subtree:true,attributes:true,attributeFilter:["hidden"]});
 editorSaved=draftSnapshot();
 const d=window.VitaUX.read(draftKey(),null);
 if(d&&d.originalId===cloudId&&d.revision===cloudRevision&&d.preset&&d.raw){
  if(await window.RSDialog.choice("Es gibt einen lokal gespeicherten Entwurf. Wiederherstellen?")){restoreDraft(d);setStatus("Lokaler Entwurf wiederhergestellt – bitte prüfen und speichern.");}
  else try{localStorage.removeItem("rs-ux:"+draftKey());}catch{}
 }else if(d){setStatus("Lokaler Entwurf gehört zu einer anderen Fallrevision und wurde nicht automatisch übernommen.");}
 editorDraftReady=true;
 setInterval(persistEditorDraft,2500);window.addEventListener("pagehide",persistEditorDraft);
 window.addEventListener("beforeunload",e=>{if(!editorLeaving&&dirtyEditor()){persistEditorDraft();e.preventDefault();e.returnValue="";}});
}
document.getElementById("backToLibrary").onclick=async()=>{if(dirtyEditor()&&!await window.RSDialog.choice("Ungespeicherte Änderungen. Zur Fallbibliothek zurück? Ein lokaler Entwurf wird nach Möglichkeit gespeichert."))return;persistEditorDraft();editorLeaving=true;vc.go("library.html",(cloudSource?.rsExamExample===true||(!cloudSource&&params.get("view")==="exam"))?{view:"exam"}:{});};
document.getElementById("saveCloudCase").onclick=async()=>{
 const b=document.getElementById("saveCloudCase");b.disabled=true;
 try{
  const p=collectPreset(),draftBefore=draftSnapshot(),oldDraftKey=draftKey();const current=p.id===cloudId?cloudRevision:null;
  const result=await vc.api("case-save",{preset:p,images,sounds,expectedRevision:current});
  const unchanged=draftSnapshot()===draftBefore;cloudId=result.id;cloudRevision=result.revision;cloudSource=result.preset;
  const url=new URL(location.href);url.searchParams.set("id",cloudId);history.replaceState(null,"",url);try{localStorage.removeItem("rs-ux:"+oldDraftKey);}catch{}
  editorSaved=unchanged?draftSnapshot():"";if(!unchanged)persistEditorDraft();
  setStatus("Fall in Cloud gespeichert · "+(p.rsExamExample?"RS-Prüfungsbeispiele":"Szenarientrainings")+" · Revision "+result.revision);
 }catch(e){setStatus("Cloud-Speichern fehlgeschlagen: "+e.message);}finally{b.disabled=false;}
};
function useMeasureCatalog(c){
 caseMeasureCatalog=c||{measures:[]};const m=(caseMeasureCatalog.measures||[]).filter(window.rsIsAction);
 offlineMeasures.splice(0,offlineMeasures.length,...m.map(x=>[x.id,[x.displayName,x.label].filter(Boolean).join(" · ")]));
 if(typeof editorAutoTriggers!=="undefined")editorAutoTriggers=editorAutoTriggers.map(normalizedRule);
 MEASURE_REACTION_LABELS.splice(0,MEASURE_REACTION_LABELS.length,...m.map(x=>x.label));
 const group=$("cloudMeasureGroup");
 if(group){const prior=group.value;group.replaceChildren(...(caseMeasureCatalog.groups||[]).map(g=>new Option(g.title,g.key)));if((caseMeasureCatalog.groups||[]).some(g=>g.key===prior))group.value=prior;}
}
let measureEditId=null,measureFields=[],measureEditRevision=null;
const measureForm=$("cloudMeasureForm"),fieldsHost=$("cloudMeasureFields");
function renderMeasureFields(){
 if(!fieldsHost)return;
 fieldsHost.innerHTML=measureFields.map((f,i)=>`<section class="cloud-measure-field"><div class="cloud-measure-field-title"><label>Gruppenname<input data-field="${i}" data-part="label" maxlength="80" required value="${esc(f.label)}" placeholder="z. B. Methode"></label><button type="button" class="cloud-measure-remove" data-action="remove-field" data-field="${i}" title="Gruppe entfernen" aria-label="Gruppe ${i+1} entfernen">×</button></div><div class="cloud-measure-option-grid">${f.options.map((o,j)=>`<div class="cloud-measure-option"><input data-field="${i}" data-option="${j}" maxlength="120" required aria-label="Option ${j+1}" placeholder="Auswahl ${j+1}" value="${esc(o)}"><button type="button" class="cloud-measure-remove" data-action="remove-option" data-field="${i}" data-option="${j}" aria-label="Option ${j+1} entfernen">×</button></div>`).join("")}</div><button type="button" class="cloud-measure-secondary" data-action="add-option" data-field="${i}" ${f.options.length>=20?"disabled":""}>＋ Option</button></section>`).join("")||'<p class="cloud-measure-empty">Ohne Auswahlgruppen wird nur der Kommentar angeboten.</p>';
 $("cloudMeasureAddField").disabled=measureFields.length>=5;
}
function startMeasureEdit(id=null){
 const m=id?(caseMeasureCatalog.measures||[]).find(x=>x.id===id):null;if(id&&!m)return;
 measureEditId=m?.id||null;measureEditRevision=caseMeasureCatalog.revision||0;measureFields=structuredClone(m?.fields||[]);
 $("cloudDisplayName").value=m?.displayName||"";
 const names=new Set([m?.label,"O₂","BMV","LTS-D","MILS","HDM","AED","EKG",...(caseMeasureCatalog.measures||[]).map(x=>x.displayName)]);
 $("cloudNameOptions").replaceChildren(...[...names].filter(x=>x&&x.length<=40).map(x=>new Option(x,x)));
 $("cloudMeasureName").value=m?.label||"";$("cloudMeasureGroup").value=m?.group||caseMeasureCatalog.groups?.[0]?.key||"";$("cloudMeasureLevel").value=m?(m.level||"all"):"RS";
 $("cloudMeasureSummary").textContent=m?"Maßnahme bearbeiten · "+m.label:"＋ Neue Maßnahme hinzufügen";
 $("cloudMeasureSave").textContent=m?"Änderungen speichern":"Maßnahme anlegen";
 $("cloudMeasureStatus").textContent=m?"Änderungen gelten im gemeinsamen Katalog für alle Fälle. Laufende Trainings bleiben unverändert.":"Neue Maßnahmen werden im gemeinsamen Katalog gespeichert. Die Fallauswahl separat speichern.";
 renderMeasureFields();
 if(m){$("cloudMeasureCreate").open=true;$("cloudMeasureCreate").scrollIntoView?.({block:"nearest"});}
}
if(fieldsHost){
 fieldsHost.oninput=e=>{const t=e.target,d=t.dataset||{},f=measureFields[Number(d.field)];if(!f)return;if(d.part==="label")f.label=t.value;else if(d.option!==undefined)f.options[Number(d.option)]=t.value;};
 fieldsHost.onclick=e=>{const t=e.target.closest?.("button[data-action]");if(!t)return;const d=t.dataset,i=Number(d.field),f=measureFields[i];if(!f)return;if(d.action==="remove-field")measureFields.splice(i,1);else if(d.action==="remove-option")f.options.splice(Number(d.option),1);else if(d.action==="add-option"&&f.options.length<20)f.options.push("");renderMeasureFields();};
 $("cloudMeasureAddField").onclick=()=>{if(measureFields.length<5){measureFields.push({label:"",options:[""]});renderMeasureFields();}};
 $("cloudMeasureCancel").onclick=()=>{startMeasureEdit();$("cloudMeasureCreate").open=false;};
 $("caseMeasureVisibility").onclick=e=>{const b=e.target.closest?.("button[data-measure-id]");if(b&&!$("cloudMeasureSave").disabled)startMeasureEdit(b.dataset.measureId);};
 renderMeasureFields();
}
if(measureForm)measureForm.onsubmit=async e=>{
 e.preventDefault();const button=$("cloudMeasureSave"),line=$("cloudMeasureStatus");if(button.disabled)return;button.disabled=true;
 try{
  const editing=measureEditId!==null,label=$("cloudMeasureName").value.trim(),group=$("cloudMeasureGroup").value,level=$("cloudMeasureLevel").value;
  const fields=measureFields.map(f=>({label:f.label.trim(),options:f.options.map(x=>x.trim())}));
  if(fields.some(f=>!f.label||!f.options.length||f.options.some(x=>!x)))throw Error("Jede Auswahlgruppe benötigt einen Namen und mindestens eine ausgefüllte Option.");
  const id=measureEditId||"custom-"+crypto.randomUUID(),selected=readOfflineMeasureVisibility();
  const response=await fetch("/api/platform/workspace/"+(editing?"measure-save":"measure-add"),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({revision:measureEditRevision??caseMeasureCatalog.revision??0,measure:{id,label,group,level,fields,displayName:$("cloudDisplayName").value.trim()}})});
  const result=await response.json();if(!response.ok){
   if(response.status===409){const next=await vc.api("training-catalog");useMeasureCatalog(next.measures);renderOfflineMeasureVisibility(selected);refreshRules();throw Error("Katalog wurde geändert. Bitte Maßnahme erneut öffnen und Änderungen prüfen.");}
   throw Error(result.error||"Maßnahme konnte nicht gespeichert werden.");
  }
  useMeasureCatalog(result);renderOfflineMeasureVisibility(editing?selected:selected.length?[...selected.filter(x=>x!=="__none__"),id]:[]);refreshRules();
  startMeasureEdit();$("cloudMeasureCreate").open=true;line.textContent=editing?"Maßnahme gespeichert.":"Maßnahme im gemeinsamen Katalog angelegt und für diesen Fall ausgewählt. Jetzt den Fall speichern.";
 }catch(e){line.textContent=e.message;}finally{button.disabled=false;}
};

(async()=>{try{
 if(!await vc.editorAllowed())throw Error("Persönliche Anmeldung mit Bearbeitungsrecht erforderlich.");
 await vc.authorize();const trainingCatalog=await vc.api("training-catalog");
 useMeasureCatalog(trainingCatalog.measures);
 cloudAlgorithms=trainingCatalog.algorithms?.paths||[];const alg=document.getElementById("presetAlgorithmId");if(alg){alg.replaceChildren(new Option("Bitte auswählen",""),...cloudAlgorithms.map(x=>new Option(x.title,x.id)));alg.addEventListener('change',()=>{$('cloudChecklistStatus').textContent='';renderChecklistPreview();});}
 document.getElementById("cloudChecklistPreview")?.addEventListener("toggle",renderChecklistPreview);
 const id=params.get("id");
 if(!id){renderOfflineMeasureVisibility([]);renderMeasureReactionsEditor({});refreshRules();}
 if(id){const rec=await vc.api("case?id="+encodeURIComponent(id));loadingCloud=true;fillPreset(rec.preset,rec.images,rec.sounds);loadingCloud=false;cloudId=id;cloudRevision=rec.revision;}
 document.getElementById("offlinePinGate").style.display="none";await initializeEditorUX();
 if(params.get("variant")==="1")document.getElementById("offlineVariantsCard")?.scrollIntoView();
 if(params.get("import")==="1")setStatus("Wähle oben unter „Fallimport“ die Option „Fallpaket öffnen“ und speichere das importierte Paket anschließend in der Cloud.");
 }catch(e){document.getElementById("offlinePinStatus").textContent=e.message;}})();
