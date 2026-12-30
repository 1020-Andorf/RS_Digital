import {CASES} from "./cases.mjs";
import {DIFFICULTIES,caseDifficulty} from "./case-difficulty.mjs";
import {caseCategory} from "./case-category.mjs";
import bundledMedia from "./bundled-media.json" with {type:"json"};
import measures from "../../data/measures.json" with {type:"json"};
import assessments from "../../data/assessment-catalog.json" with {type:"json"};
import algorithms from "../../data/algorithms.json" with {type:"json"};
export {measures,assessments,algorithms};
// Limit only case packages, not regular simulation commands. Reserve space for storage metadata.
export const MAX_CASE_BODY=3*1024*1024;
const err=(message,status=400)=>{throw Object.assign(Error(message),{status});};
const idOK=id=>typeof id==="string"&&/^[a-z0-9][a-z0-9_-]{0,69}$/.test(id)&&!["constructor","prototype","__proto__"].includes(id);
const obj=x=>x&&typeof x==="object"&&!Array.isArray(x);
const bounds={hr:[0,300],spo2:[0,100],rr:[0,100],systolic:[0,300],diastolic:[0,200],temp:[20,45],etco2:[0,20],glucose:[0,800]};
function safe(value,depth=0){
 if(depth>18)err("Fallstruktur zu tief");
 if(value===null||typeof value==="string"||typeof value==="boolean"||typeof value==="number"&&Number.isFinite(value))return;
 if(Array.isArray(value)){if(value.length>1000)err("Zu viele Einträge");for(const v of value)safe(v,depth+1);return;}
 if(!obj(value))err("Ungültige Fallstruktur");
 for(const [k,v] of Object.entries(value)){if(["__proto__","constructor","prototype"].includes(k))err("Ungültiger Schlüssel");safe(v,depth+1);}
}
const validVitals=values=>obj(values)&&Object.entries(bounds).every(([k,[min,max]])=>typeof values[k]==="number"&&Number.isFinite(values[k])&&values[k]>=min&&values[k]<=max);
function media(items,kind){
 if(!Array.isArray(items)||items.length>20)err("Ungültige Mediendateien");
 const names=new Set();
 return items.map(x=>{
  if(!obj(x)||typeof x.name!=="string"||!x.name.trim()||x.name.length>150||/[\\/\x00-\x1f]/.test(x.name)||names.has(x.name))err("Ungültiger Medienname");
  names.add(x.name);
  const known=Object.hasOwn(bundledMedia,x.name)&&bundledMedia[x.name].data===x.data;
  const pattern=kind==="image"?/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/:/^data:audio\/(?:mpeg|mp3|wav|x-wav|ogg|mp4|aac|webm);base64,[A-Za-z0-9+/]+={0,2}$/;
  if(typeof x.data!=="string"||!((kind==="image"&&known)||pattern.test(x.data)))err("Nicht unterstützte Mediendatei: "+x.name);
  return {name:x.name,type:x.data.slice(5,x.data.indexOf(";")),data:x.data};
 });
}
// Explicit opt-in; recognize only the legacy title suffix for records without the field.
export function isExamExample(p){return typeof p?.rsExamExample==="boolean"?p.rsExamExample:/(?:^|[\s–-])prüfungsbeispiel\s*$/i.test(p?.name||"");}
export function builtin(id){
 if(!Object.hasOwn(CASES,id))return null;
 const preset={...structuredClone(CASES[id]),id,rsExamExample:isExamExample(CASES[id]),difficulty:caseDifficulty(CASES[id]),category:caseCategory(CASES[id])};
 return {id,revision:0,preset,images:(preset.images||[]).map(n=>bundledMedia[n]).filter(Boolean),sounds:[]};
}
function validateRules(p,measureCatalog){
 const rows=p.autoTriggers||[],ids=new Set(),refs=new Set([...Object.keys(p.developments||{}).filter(k=>["worse","better","critical","stabilize"].includes(k)),...(p.customDevelopments||[]).map((_,i)=>"custom:"+i)]);
 if(rows.length>50)err("Maximal 50 automatische Trigger pro Fall");
 for(const t of rows){
  if(!obj(t)||typeof t.id!=="string"||!t.id.trim()||t.id.length>80||ids.has(t.id))err("Trigger-ID fehlt oder ist doppelt");
  ids.add(t.id);if(t.enabled===false)continue;
  const cs=Array.isArray(t.conditions)&&t.conditions.length?t.conditions:t.condition?[t.condition]:[];
  if(!cs.length||cs.length>3||!obj(t.action)||(!t.action.event&&!t.action.note)||t.action.event&&!refs.has(t.action.event))err("Trigger „"+(t.name||t.id)+"“: Ziel oder Bedingung ungültig");
  if(t.logic!==undefined&&!["and","or"].includes(t.logic)||!Number.isFinite(Number(t.delaySec??0))||Number(t.delaySec??0)<0||Number(t.delaySec??0)>600)err("Trigger: Verzögerung oder Verknüpfung ungültig");
  for(const c of cs){
   if(!obj(c))err("Trigger-Bedingung fehlt");
   if(c.type==="time"){if(!Number.isFinite(c.seconds)||c.seconds<0||c.seconds>7200)err("Trigger: Zeit ungültig");}
   else if(c.type==="measure"){if(!measureCatalog.measures.some(m=>m.id===c.measure||m.label===c.measure||m.aliases?.includes(c.measure)))err("Trigger: unbekannte Maßnahme "+c.measure);}
   else if(c.type==="event"){if(!refs.has(c.event))err("Trigger: unbekanntes Fallereignis");}
   else if(c.type==="vital"){if(!Object.hasOwn(bounds,c.vital)||!["lt","lte","gt","gte","eq"].includes(c.op)||!Number.isFinite(c.value)||c.value<bounds[c.vital][0]||c.value>bounds[c.vital][1])err("Trigger: ungültige Vitalwertbedingung");}
   else err("Trigger: unbekannte Bedingung");
  }
 }
}
export function validatePackage(pack,measureCatalog=measures){
 if(!obj(pack)||!obj(pack.preset))err("Fall fehlt");
 const p=pack.preset;safe(p);
 if(new TextEncoder().encode(JSON.stringify(p)).length>96*1024)err("Fallbeschreibung zu groß (96 KiB)",413);
 if(!idOK(p.id)||typeof p.name!=="string"||!p.name.trim()||p.name.length>180)err("ID oder Titel ungültig");
 for(const key of ["variants","images","sounds","eventCards","customDevelopments","autoTriggers","keywords","introImages","monitorImages"])if(p[key]!==undefined&&!Array.isArray(p[key]))err("Ungültiges Feld: "+key);
 if(p.difficulty!==undefined&&(typeof p.difficulty!=="string"||!Object.hasOwn(DIFFICULTIES,p.difficulty)))err("Ungültige Schwierigkeitsstufe");
 if(p.dispatch!==undefined){const limits={keyword:160,unit:120,location:240,patient:240,details:1500};if(!obj(p.dispatch)||Object.entries(p.dispatch).some(([k,v])=>!Object.hasOwn(limits,k)||typeof v!=="string"||v.length>limits[k]))err("Ungültige Einsatzmeldung");}
 if(p.rsExamExample!==undefined&&typeof p.rsExamExample!=="boolean")err("Ungültige Prüfungskennzeichnung");
 if(p.caseMode==="algorithm"&&!algorithms.paths.some(a=>a.id===p.algorithmId))err("CPR-Checkliste fehlt oder ist nicht im Cloud-Katalog vorhanden. Bitte im Falleditor zuordnen.");
 if(!validVitals(p.values))err("Ungültige Ausgangswerte – bitte Simulationswerte im Falleditor prüfen.");
 if(p.findings!==undefined&&(!Array.isArray(p.findings)||p.findings.length>20||p.findings.some(f=>!obj(f)||typeof f.title!=="string"||!f.title.trim()||f.title.length>100||typeof f.text!=="string"||f.text.length>1000||typeof f.image!=="string"||f.image&&!p.images?.includes(f.image))))err("Ungültige Untersuchungsbefunde");
 for(const f of p.findings||[]){
  if(f.kind!==undefined&&f.kind!=="medication"&&f.kind!=="finding")err("Ungültige Befundart");
  if(f.medications!==undefined&&(f.kind!=="medication"||!Array.isArray(f.medications)||f.medications.length>20||f.medications.some(m=>!obj(m)||typeof m.name!=="string"||!m.name.trim()||m.name.length>150||typeof m.strength!=="string"||m.strength.length>100||typeof m.schedule!=="string"||m.schedule.length>150||typeof m.note!=="string"||m.note.length>300||typeof m.image!=="string"||m.image&&!p.images?.includes(m.image))))err("Ungültige Medikamentenliste");
 }
 if(p.soundCues!==undefined&&(!obj(p.soundCues)||Object.entries(p.soundCues).some(([name,ref])=>!p.sounds?.includes(name)||typeof ref!=="string"||!["worse","better","critical","stabilize"].some(k=>k===ref&&p.developments?.[k])&&!((/^custom:\d+$/.test(ref))&&p.customDevelopments?.[Number(ref.split(":")[1])]))))err("Ungültige Sound-Ereignis-Verknüpfung");
 validateRules(p,measureCatalog);
 for(const v of p.variants||[])if(!obj(v)||!validVitals({...p.values,...v.values}))err("Ungültige Variante");
 const images=media(pack.images||[],"image"),sounds=media(pack.sounds||[],"audio");
 const imageNames=images.map(x=>x.name),soundNames=sounds.map(x=>x.name);
 // Never silently drop a referenced file or a field the editor could not understand.
 for(const n of p.images||[])if(!imageNames.includes(n))err("Fallbild fehlt: "+n+" – erst im Editor importieren");
 for(const n of p.sounds||[])if(!soundNames.includes(n))err("Fallton fehlt: "+n+" – erst im Editor importieren");
 const preset={...structuredClone(p),name:p.name.trim(),rsExamExample:isExamExample(p),difficulty:caseDifficulty(p),category:caseCategory(p),images:imageNames,sounds:soundNames};
 const medicationImages=new Set((p.findings||[]).filter(f=>f.kind==="medication").flatMap(f=>[f.image,...(f.medications||[]).map(m=>m.image)]).filter(Boolean));
 for(const k of ["introImages","monitorImages"])if(Array.isArray(preset[k])||medicationImages.size)preset[k]=(preset[k]||imageNames).filter(n=>imageNames.includes(n)&&!medicationImages.has(n));
 const result={id:p.id,preset,images,sounds};
 if(new TextEncoder().encode(JSON.stringify(result)).length>MAX_CASE_BODY-1024)err("Fallpaket zu groß (maximal 3 MiB inklusive Medien)",413);
 return result;
}
function summary(data){
 const p=data.preset;return {id:data.id,revision:data.revision,name:p.name,caseMode:p.caseMode||"scenario",rsExamExample:isExamExample(p),difficulty:caseDifficulty(p),description:String(p.description||"").slice(0,600),category:caseCategory(p),libraryText:String(p.libraryText||"").slice(0,600),caseText:String(p.caseText||"").slice(0,1800),instructorText:String(p.instructorText||"").slice(0,600),keywords:p.keywords||[],keywordsText:p.keywordsText||"",variants:(p.variants||[]).map(v=>({name:v.name})),images:p.images||[],customDevelopments:(p.customDevelopments||[]).map(d=>({name:d.name}))};
}
export class Catalogue{
 constructor(storage){this.storage=storage;}
 async record(id){if(!idOK(id))err("Ungültige Fall-ID");const stored=await this.storage.get("case:"+id);return stored?.deleted?null:stored?{...stored,preset:{...stored.preset,rsExamExample:isExamExample(stored.preset),difficulty:caseDifficulty(stored.preset),category:caseCategory(stored.preset)}}:builtin(id);}
 async list(){
  const m=await this.storage.list({prefix:"meta:"});
  const ids=new Set([...Object.keys(CASES),...Array.from(m.keys(),k=>k.slice(5))]);
  return [...ids].map(id=>m.has("meta:"+id)?m.get("meta:"+id):summary(builtin(id))).filter(x=>x&&!x.deleted).map(x=>({...x,rsExamExample:isExamExample(x),difficulty:caseDifficulty(x),category:caseCategory(x)})).sort((a,b)=>a.name.localeCompare(b.name,"de"));
 }
 async plans(template=false){const rows=await this.storage.list({prefix:template?"template:":"plan:"});return [...rows.values()].sort((a,b)=>(a.date||"").localeCompare(b.date||"")||a.title.localeCompare(b.title,"de"));}
 async savePlan(b,template=false){
  const prefix=template?"template:":"plan:";
  if(!obj(b)||typeof b.title!=="string"||!b.title.trim()||b.title.length>150||typeof b.course!=="string"||b.course.length>150||!template&&(typeof b.date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(b.date))||!Array.isArray(b.steps)||!b.steps.length||b.steps.length>24)err(template?"Vorlage: Titel und bis zu 24 Programmpunkte erforderlich":"Übungsabend: Titel, Datum und bis zu 24 Programmpunkte erforderlich");
  if(!template){const parsed=new Date(b.date+"T00:00:00Z");if(!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==b.date)err("Ungültiges Datum");}
  const id=b.id||crypto.randomUUID();if(!idOK(id))err("Ungültige Plan-ID");
  const old=await this.storage.get(prefix+id);if((old?.revision??null)!==b.expectedRevision)err("Plan wurde geändert – neu laden",409);
  if(!old&&(await this.plans(template)).length>=100)err(template?"Maximal 100 Vorlagen":"Maximal 100 Übungsabendpläne");
  const steps=[];for(const x of b.steps){
   if(!obj(x)||!["case","task"].includes(x.kind)||typeof x.title!=="string"||!x.title.trim()||x.title.length>150||!Number.isInteger(x.minutes)||x.minutes<1||x.minutes>180)err("Ungültiger Programmpunkt");
   let caseId="";if(x.kind==="case"){
    const rec=await this.record(x.caseId);if(!rec)err("Trainingsfall nicht verfügbar");caseId=rec.id;
   }
   const step={kind:x.kind,title:x.title.trim(),minutes:x.minutes,caseId};
   if(x.kind==="case"&&x.caseB){
    if(!idOK(x.caseB)||!await this.record(x.caseB))err("Fall für Patient B nicht verfügbar");
    step.caseB=x.caseB;
   }
   steps.push(step);
  }
  const plan={id,revision:(old?.revision??0)+1,title:b.title.trim(),course:b.course.trim(),date:template?"":b.date,steps};
  if(!template&&b.released===false)plan.released=false;
  if(b.format){
   if(!["day","scenario"].includes(b.format)||!steps.some(x=>x.kind==="case"))err("Mindestens ein Szenario mit Fall auswählen");
   plan.format=b.format;
  }
  if(b.startTime){
   if(typeof b.startTime!=="string"||!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(b.startTime))err("Ungültige Startzeit");
   plan.startTime=b.startTime;
  }
  if(!template&&b.courseId){
   if(typeof b.courseId!=="string"||b.courseId.length>150)err("Ungültige Kurs-ID");
   plan.courseId=b.courseId;
  }
  await this.storage.put(prefix+id,plan);return plan;
 }
 async deletePlan(b,template=false){
  const prefix=template?"template:":"plan:";
  if(!idOK(b.id))err("Ungültige Plan-ID");
  const p=await this.storage.get(prefix+b.id);if(!p)err("Plan nicht vorhanden",404);
  if(p.revision!==b.expectedRevision)err("Plan wurde geändert – neu laden",409);
  await this.storage.delete([prefix+b.id]);return {ok:true};
 }
 async measureCatalog(){return (await this.storage.get("measure-catalog"))||measures;}
 async deleteMeasure(b){
  if(!idOK(b?.id))err("Ungültige Maßnahmen-ID");
  const c=await this.measureCatalog();
  if(b.revision!==(c.revision||0))err("Katalog geändert. Bitte neu laden.",409);
  const m=c.measures.find(x=>x.id===b.id);
  if(!m)err("Maßnahme nicht gefunden",404);
  const names=new Set([m.id,m.label,...(m.aliases||[])]);
  const linked=[];
  for(const entry of await this.list()){
   const p=(await this.record(entry.id))?.preset;
   if(!p)continue;
   const trigger=(p.autoTriggers||[]).some(t=>(t.conditions?.length?t.conditions:[t.condition]).some(x=>x?.type==="measure"&&names.has(x.measure)));
   if(trigger||[p.quickMeasures,p.measureVisibility].some(ids=>Array.isArray(ids)&&ids.some(id=>names.has(id)))||Object.keys(p.measureReactions||{}).some(k=>names.has(k)))linked.push(p.name);
  }
  if(linked.length)err("Bitte zuerst die Maßnahme aus Fallauswahl, Schnellzugriff oder Triggern dieser Fälle entfernen: "+linked.join(", "),422);
  const next={...c,revision:(c.revision||0)+1,measures:c.measures.filter(x=>x.id!==m.id)};
  await this.storage.put("measure-catalog",next);
  return next;
 }
 async saveMeasure(b,createOnly=false){
  const c=structuredClone(await this.measureCatalog()),m=b.measure;
  if(!obj(m)||!idOK(m.id)||typeof m.label!=="string"||!m.label.trim()||m.label.length>120||!c.groups.some(g=>g.key===m.group)||!["RS","NFS","all"].includes(m.level)||!Array.isArray(m.fields)||m.fields.length>5||m.fields.some(f=>!obj(f)||typeof f.label!=="string"||!f.label.trim()||f.label.length>80||!Array.isArray(f.options)||f.options.length>20||f.options.some(x=>typeof x!=="string"||!x.trim()||x.length>120)))err("Ungültige Maßnahme");
  const old=c.measures.find(x=>x.id===m.id);
  if(createOnly&&old)err("Maßnahmen-ID bereits vorhanden",409);
  const label=m.label.trim(),fold=x=>x.trim().toLocaleLowerCase("de");
  if(!old&&c.measures.length>=150)err("Kataloglimit erreicht");
  // Historic labels still identify measures in saved trigger conditions.
  if(label!==old?.label&&c.measures.some(x=>x.id!==m.id&&[x.id,x.label,...(x.aliases||[])].some(n=>fold(n)===fold(label)||n===m.id)))err("Name oder ID bereits für eine Maßnahme vergeben");
  if(b.revision!==(c.revision||0))err("Katalog wurde geändert – neu laden",409);
  const next={id:m.id,label,group:m.group,level:m.level,fields:m.fields.map(f=>({label:f.label,options:f.options}))};
  const aliases=[...new Set([...(old?.aliases||[]),old?.label].filter(n=>n&&n!==label))];
  if(aliases.length)next.aliases=aliases;
  const displayName=m.displayName??old?.displayName??"";
  if(typeof displayName!=="string"||displayName.length>40)err("Anzeigename ungültig");
  if(displayName.trim())next.displayName=displayName.trim();
  c.measures=old?c.measures.map(x=>x.id===m.id?next:x):[...c.measures,next];c.revision=(c.revision||0)+1;
  if(new TextEncoder().encode(JSON.stringify(c)).length>96000)err("Maßnahmenkatalog zu groß",413);await this.storage.put("measure-catalog",c);return c;
 }
 async remember(old){
  if(!old)return;
  const suffix=old.id+":"+String(old.revision).padStart(10,"0");
  await this.storage.put({["version:"+suffix]:old,["version-meta:"+suffix]:{id:old.id,revision:old.revision,name:old.preset.name,updatedAt:old.updatedAt||null}});
  const rows=await this.storage.list({prefix:"version-meta:"+old.id+":"});
  const excess=[...rows.keys()].sort().slice(0,Math.max(0,rows.size-5));
  if(excess.length)await this.storage.delete(excess.flatMap(k=>[k,k.replace("version-meta:","version:")]));
 }
 async history(id){
  if(!idOK(id))err("Ungültige Fall-ID");
  const current=await this.storage.get("case:"+id),record=await this.record(id);
  const rows=await this.storage.list({prefix:"version-meta:"+id+":"});
  return {current:record?summary(record):null,deleted:!!current?.deleted,revision:current?.revision??record?.revision??null,versions:[...rows.values()].sort((a,b)=>b.revision-a.revision)};
 }
 async trash(){
  const rows=await this.storage.list({prefix:"meta:"});return [...rows.entries()].filter(([,v])=>v.deleted).map(([k,v])=>({id:k.slice(5),name:v.name||k.slice(5),revision:v.revision}));
 }
 async restore(b){
  const {id,revision,expectedRevision}=b;
  if(!idOK(id)||!Number.isInteger(revision)||revision<0)err("Ungültige Version");
  const current=await this.history(id);if(current.revision!==expectedRevision)err("Fall wurde geändert – neu laden",409);
  const version=await this.storage.get("version:"+id+":"+String(revision).padStart(10,"0"));
  if(!version)err("Version nicht verfügbar",404);
  return this.save({...version,expectedRevision:current.current?.revision??null});
 }
 async save(body){
  const next=validatePackage(body,await this.measureCatalog()),old=await this.record(next.id),prior=await this.storage.get("case:"+next.id);
  if(body.expectedRevision!== (old?.revision??null))err("Fall wurde zwischenzeitlich geändert – neu laden",409);
  if(!old&&(await this.storage.list({prefix:"meta:"})).size>=100&&!prior)err("Cloud-Pilot: maximal 100 geänderte Fall-IDs",409);
  // A deleted revision is never reused, even if an ID is recreated.
  const rec={...next,revision:Math.max(old?.revision??-1,prior?.revision??-1)+1,updatedAt:Date.now()};
  await this.remember(old);
  await this.storage.put({["case:"+next.id]:rec,["meta:"+next.id]:summary(rec)});
  return rec;
 }
 async remove(body){
  const old=await this.record(body.id);
  if(!old)err("Fall nicht gefunden",404);
  // The internal neutral initial state uses CASES.normal, not the catalogue. It stays available after catalogue removal.
  if(body.expectedRevision!==old.revision)err("Fall wurde zwischenzeitlich geändert – neu laden",409);
  await this.remember(old);const marker={deleted:true,revision:old.revision+1,name:old.preset.name};await this.storage.put({["case:"+body.id]:marker,["meta:"+body.id]:marker});
  return {ok:true};
 }
}
