
const http = require("http");
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const { DeviceManager } = require("./device-manager");
const { BluetoothAudioManager } = require("./bluetooth-audio");
const { createDeviceRoutes } = require("./server/routes/devices");
const { createAudioDeviceRoutes } = require("./server/routes/audio-devices");
const { createDeviceHubRoutes } = require("./server/routes/device-hub");
const { createBrowserDeviceHub } = require("./server/services/browser-device-hub");
const { createMediaRoutes } = require("./server/routes/media");
const { createSessionRoutes } = require("./server/routes/session");
const { createCatalogRoutes } = require("./server/routes/catalogs");
const { createStaticRoutes } = require("./server/routes/static");
const { createAcademyRoutes } = require("./server/routes/academy");
const { createPresetStore } = require("./server/services/preset-store");
const { createRecordingService } = require("./server/services/recording");
const { VALUE_KEYS, createSimulationEngine } = require("./server/services/simulation-engine");
const { createAutomaticTriggerEngine } = require("./server/services/automatic-trigger-engine");

const APP_VERSION="3.20.44";
const SERVER_STARTED_AT=Date.now();
let lastServerError="";
let presetIntegrityIssues=[];
let sseClientCount=0;
function noteServerError(err){lastServerError=String(err&&err.message?err.message:err||"").slice(0,500);if(lastServerError)console.error("[Vital Sim]",lastServerError);}
function clonePlain(value){return value==null?value:JSON.parse(JSON.stringify(value));}


const APP_ROOT = path.join(__dirname, "..");
const DATA_DIR = path.resolve(process.env.VITASIM_DATA_DIR || path.join(APP_ROOT, "data"));
const scenariosDir = path.join(DATA_DIR, "scenarios");
const presetsDir = path.join(DATA_DIR, "presets");
const recordingsDir = path.join(DATA_DIR, "recordings");
const caseImagesDir = path.join(DATA_DIR, "case-images");
const caseSoundsDir = path.join(DATA_DIR, "case-sounds");
const presetBackupsDir = path.join(DATA_DIR, "backups", "presets");
const skilltrainingFile = path.join(DATA_DIR, "skilltraining.json");
const skilltrainingBackupsDir = path.join(DATA_DIR, "backups", "skilltraining");
const abcdeFile = path.join(DATA_DIR, "abcde.json");
const abcdeBackupsDir = path.join(DATA_DIR, "backups", "abcde");
const academyFiles = Object.fromEntries(["debriefing","differential","algorithms"].map(k=>[k,path.join(DATA_DIR,k+".json")]));
const academyBackups = Object.fromEntries(["debriefing","differential","algorithms"].map(k=>[k,path.join(DATA_DIR,"backups",k)]));
const webUpdatesDir = path.join(DATA_DIR, "web-updates");
const sessionArchiveDir = path.join(DATA_DIR, "session-archive");
const sessionAutosaveFile = path.join(DATA_DIR, "session-autosave.json");
const webUpdateStatusFile = path.join(webUpdatesDir, "status.json");
const measuresFile = path.join(DATA_DIR, "measures.json");
const assessmentCatalogFile = path.join(DATA_DIR, "assessment-catalog.json");
const deviceHubFile = path.join(DATA_DIR, "device-hub.json");
for (const dir of [DATA_DIR, scenariosDir, presetsDir, recordingsDir, caseImagesDir, caseSoundsDir, presetBackupsDir, skilltrainingBackupsDir, abcdeBackupsDir, ...Object.values(academyBackups), webUpdatesDir, sessionArchiveDir]) fs.mkdirSync(dir,{recursive:true});


const DEFAULT_MEASURE_CATALOG={
  groups:[
    {key:"EE",title:"Erster Eindruck",short:"EE",color:"#3f83ad"},
    {key:"A",title:"Airway",short:"A",color:"#ef3340"},
    {key:"B",title:"Breathing",short:"B",color:"#278fda"},
    {key:"C",title:"Circulation",short:"C",color:"#19aa63"},
    {key:"E",title:"Trauma / Exposure",short:"E",color:"#7550d4"},
    {key:"NFS",title:"NFS Maßnahmen",short:"NFS",color:"#60748e"},
    {key:"DIAG",title:"ABCDE / Diagnostik",short:"ABCDE",color:"#b06a22"},
    {key:"CRM",title:"CRM / Maßnahmen",short:"CRM",color:"#6b50c9"}
  ],
  measures:[
    {id:"blutstillung",group:"EE",label:"Blutstillung (Druckverband / Tourniquet)",fields:[{label:"Methode",options:["Direkter Druck","Druckverband","Tourniquet","Wound Packing"]}]},
    {id:"mils",group:"EE",label:"MILS",fields:[{label:"Durchführung",options:["Manuelle Inline-Stabilisierung","Andere"]}]},
    {id:"helmabnahme",group:"A",label:"Helmabnahme",fields:[{label:"Methode",options:["2-Helfer-Methode","Andere"]}]},
    {id:"atemwege-freimachen",group:"A",label:"Atemwege freimachen",fields:[{label:"Methode",options:["Kopf überstrecken / Kinn anheben","Esmarch-Handgriff","Absaugen","Fremdkörper entfernen"]}]},
    {id:"atemwege-freihalten",group:"A",label:"Atemwege freihalten",fields:[{label:"Hilfsmittel",options:["Keine","Guedel-Tubus","Wendl-Tubus","LTS-D"]}]},
    {id:"sauerstoffgabe",group:"B",label:"Sauerstoffgabe",fields:[{label:"Flow (l/min)",options:["1","2","4","6","8","10","12","15"]},{label:"Applikation",options:["Nasenbrille","Sauerstoffmaske","Reservoirmaske"]}]},
    {id:"beutel-maskenbeatmung",group:"B",label:"Beutel-Maskenbeatmung",fields:[{label:"Technik",options:["1-Helfer-Technik","2-Helfer-Technik"]},{label:"O₂-Flow (l/min)",options:["10","12","15"]}]},
    {id:"lts-d",group:"B",label:"LTS-D",fields:[{label:"Größe",options:["3","4","5"]}]},
    {id:"herzdruckmassage",group:"C",label:"Herzdruckmassage",fields:[{label:"Modus",options:["30:2","kontinuierlich"]}]},
    {id:"defibrillation",group:"C",label:"Defibrillation",fields:[{label:"Energie",options:["150 J","200 J","360 J"]}]},
    {id:"lagerung",group:"C",label:"Lagerung",fields:[{label:"Position",options:["Rückenlage","Schocklage","Oberkörper hoch","Seitenlage","Sitzend"]}]},
    {id:"extremitaetenschienung",group:"E",label:"Schienung",fields:[{label:"Hilfsmittel",options:["HWS Schiene","Schnitzler Schiene","SAM Splint","Andere"]}]},
        {id:"ganzkoerperimmobilisation",group:"E",label:"Ganzkörperimmobilisation",fields:[{label:"Hilfsmittel",options:["Vakuummatratze","Spineboard"]}]},
    {id:"schaufeltrage",group:"E",label:"Schaufeltrage / 5 Helfer Methode",fields:[{label:"Methode",options:["Schaufeltrage","5-Helfer-Methode"]}]},
    {id:"wundversorgung",group:"E",label:"Wundversorgung",fields:[{label:"Art",options:["Sterile Abdeckung","Druckverband","Feuchte Abdeckung","Andere"]}]},
    {id:"ekg",group:"NFS",label:"EKG",fields:[{label:"Ableitung",options:["4-Kanal","12-Kanal"]}]},
    {id:"iv-zugang",group:"NFS",label:"i.v. Zugang",fields:[{label:"Lokalisation",options:["Handrücken","Unterarm","Ellenbeuge","Andere"]},{label:"Größe",options:["14G","16G","18G","20G","22G"]}]},
    {id:"aml-vorbereitung",group:"NFS",label:"AML Vorbereitung",fields:[{label:"Medikament",options:["Adrenalin","Amiodaron","Analgetikum","Antiemetikum","Andere"]}]},
    {id:"aml-applikation",group:"NFS",label:"AML Applikation",fields:[{label:"Applikation",options:["i.v.","i.o.","i.m.","s.c.","p.o.","intranasal"]}]},
    {id:"abcde-unstrukturiert",group:"DIAG",label:"ABCDE unstrukturiert",fields:[]},
    {id:"sampler-vergessen",group:"DIAG",label:"SAMPLE(R) vergessen",fields:[]},
    {id:"opqrst-unvollstaendig",group:"DIAG",label:"OPQRST unvollständig",fields:[]},
    {id:"fast-vergessen",group:"DIAG",label:"FAST vergessen",fields:[]},
    {id:"diagnostik-zu-spaet",group:"DIAG",label:"Diagnostik zu spät",fields:[]},
    {id:"massnahmen-verzoegert",group:"DIAG",label:"Maßnahmen verzögert",fields:[]},
    {id:"prioritaeten-nicht-passend",group:"DIAG",label:"Prioritäten nicht passend",fields:[]},
    {id:"abcde-diagnostik-freier-kommentar",group:"DIAG",label:"Freier Kommentar",fields:[]},
    {id:"crm-10-for-10",group:"CRM",label:"10-for-10 wäre sinnvoll gewesen",fields:[]},
    {id:"crm-closed-loop-unklar",group:"CRM",label:"Closed Loop unklar",fields:[]},
    {id:"crm-rollen-nicht-klar",group:"CRM",label:"Rollen nicht klar",fields:[]},
    {id:"crm-kommunikation-unstrukturiert",group:"CRM",label:"Kommunikation unstrukturiert",fields:[]},
    {id:"crm-reevaluation-vergessen",group:"CRM",label:"Reevaluation vergessen",fields:[]},
    {id:"crm-ressourcen-zu-spaet",group:"CRM",label:"Ressourcen zu spät genutzt",fields:[]},
    {id:"crm-freier-kommentar",group:"CRM",label:"Freier Kommentar",fields:[]}
  ]
};
function normalizeMeasureCatalog(raw){
  const src=raw&&typeof raw==='object'?raw:{};
  const groups=(Array.isArray(src.groups)?src.groups:DEFAULT_MEASURE_CATALOG.groups).slice(0,20).map((g,i)=>{
    const key=String(g&&g.key||('G'+(i+1))).trim().slice(0,12);
    let title=String(g&&g.title||'Gruppe').trim().slice(0,60);
    if(key==='EE' && (title==='Erstmaßnahmen' || title==='Erstmaßnahmen (EE)')) title='Erster Eindruck';
    return {key,title,short:String(g&&g.short||g&&g.key||'G').trim().slice(0,20),color:/^#[0-9a-fA-F]{6}$/.test(String(g&&g.color||''))?String(g.color):'#35546f'};
  }).filter(g=>g.key&&g.title&&!['D','DIAG','CRM'].includes(g.key));
  const validGroups=new Set(groups.map(g=>g.key));
  const measures=(Array.isArray(src.measures)?src.measures:DEFAULT_MEASURE_CATALOG.measures).slice(0,100).filter(m=>!['D','DIAG','CRM'].includes(String(m&&m.group||''))).map((m,i)=>({
    id:String(m&&m.id||('measure-'+(i+1))).trim().toLowerCase().replace(/[^a-z0-9_-]+/g,'-').slice(0,60),
    group:validGroups.has(String(m&&m.group||''))?String(m.group):groups[0]?.key||'EE',
    label:(String(m&&m.label||('Maßnahme '+(i+1))).trim()==='MILS'?'MILS':String(m&&m.label||('Maßnahme '+(i+1))).trim()).slice(0,180),
    fields:(Array.isArray(m&&m.fields)?m.fields:[]).slice(0,3).map(f=>({label:String(f&&f.label||'Zusatzinfo').trim().slice(0,80),options:(Array.isArray(f&&f.options)?f.options:[]).map(x=>String(x||'').trim().slice(0,80)).filter(Boolean).slice(0,20)})).filter(f=>f.label)
  })).filter(m=>m.id&&m.label);
  return {groups,measures};
}
function loadMeasureCatalog(){
  try{ if(fs.existsSync(measuresFile)) return normalizeMeasureCatalog(JSON.parse(fs.readFileSync(measuresFile,'utf8'))); }catch(err){noteServerError(err)}
  const d=normalizeMeasureCatalog(DEFAULT_MEASURE_CATALOG); try{atomicWriteJson(measuresFile,d)}catch(_){} return d;
}
let measureCatalog=loadMeasureCatalog();


const DEFAULT_ASSESSMENT_CATALOG={
  version:1,
  actions:[
    {id:"tra-safety",title:"3S / Sicherheit am Einsatzort, PSA",category:"Sicherheit",maxPoints:20,safetyCritical:true,subpoints:["Eigenschutz / PSA","Einsatzstelle / Gefahren","Patientensicherheit"]},
    {id:"tra-crm",title:"Kommunikation / Teamarbeit",category:"CRM",maxPoints:20,subpoints:["Rollenverteilung","Closed Loop","Teamkommunikation","Ressourcen / 10-for-10"]},
    {id:"tra-first",title:"Erster Eindruck – unmittelbare Maßnahmen",category:"Assessment",maxPoints:25,safetyCritical:true,subpoints:["Erster Eindruck","Lebensbedrohliche Probleme erkannt","Unmittelbare Maßnahmen"]},
    {id:"tra-abcd",title:"A–B–C–D – Beurteilung und Maßnahmen",category:"Assessment / Therapie",maxPoints:35,safetyCritical:true,subpoints:["A – Airway","B – Breathing","C – Circulation","D – Disability"]},
    {id:"tra-e",title:"E – Ganzkörperuntersuchung / SAMPLE(R)",category:"Traumaassessment",maxPoints:25,subpoints:["E – Exposure / Untersuchung","SAMPLE(R)","Verletzungsmuster / Befunde"]},
    {id:"tra-apparative",title:"E – Apparative Beurteilung und Maßnahmen",category:"Diagnostik",maxPoints:15,subpoints:["Monitoring","EKG / Rhythmus","BZ / Temperatur / weitere Diagnostik"]},
    {id:"tra-ten",title:"10-for-10 / Teamabsprache / weitere Schritte",category:"Entscheidung",maxPoints:20,subpoints:["Teamabsprache","Prioritäten","Weitere Schritte / Ressourcen"]},
    {id:"tra-equipment",title:"Gerätemanagement",category:"Handhabung",maxPoints:15,subpoints:["Monitor / Defi","Sauerstoff / Absaugung","Gerätesicherheit / Bedienung"]},
    {id:"tra-transfer",title:"Wärmeerhalt / Lagerung / spezielle Maßnahmen / Transfer",category:"Versorgung",maxPoints:15,subpoints:["Wärmeerhalt","Lagerung / Immobilisation","Transfer"]},
    {id:"tra-reeval",title:"Reevaluierung / Transport- und Bereitschaftsplanung",category:"Abschluss",maxPoints:10,safetyCritical:true,subpoints:["Reevaluation","Transportentscheidung","Bereitschaft / Übergabeplanung"]}
  ]
};
function normalizeAssessmentCatalog(raw){
  const src=raw&&typeof raw==='object'?raw:{};
  const source=Array.isArray(src.actions)&&src.actions.length?src.actions:DEFAULT_ASSESSMENT_CATALOG.actions;
  const actions=source.slice(0,30).map((a,i)=>({
    id:String(a&&a.id||('criterion-'+(i+1))).trim().toLowerCase().replace(/[^a-z0-9_-]+/g,'-').slice(0,80),
    title:String(a&&a.title||('Kriterium '+(i+1))).trim().slice(0,180),
    category:String(a&&a.category||'Allgemein').trim().slice(0,100),
    maxPoints:Math.max(0,Math.min(200,Math.round(Number(a&&a.maxPoints)||0))),
    safetyCritical:!!(a&&a.safetyCritical),
    evidence:(Array.isArray(a&&a.evidence)?a.evidence:[]).map(x=>String(x||'').trim().slice(0,120)).filter(Boolean).slice(0,20),
    subpoints:(Array.isArray(a&&a.subpoints)?a.subpoints:[]).map((x,j)=>typeof x==='string'?{id:'sub-'+(j+1),title:x}:{id:String(x&&x.id||('sub-'+(j+1))).trim().toLowerCase().replace(/[^a-z0-9_-]+/g,'-').slice(0,80),title:String(x&&x.title||'').trim().slice(0,160)}).filter(x=>x.title).slice(0,20)
  })).filter(a=>a.id&&a.title);
  return {version:1,actions};
}
function loadAssessmentCatalog(){try{if(fs.existsSync(assessmentCatalogFile))return normalizeAssessmentCatalog(JSON.parse(fs.readFileSync(assessmentCatalogFile,'utf8')))}catch(err){noteServerError(err)}const d=normalizeAssessmentCatalog(DEFAULT_ASSESSMENT_CATALOG);try{atomicWriteJson(assessmentCatalogFile,d)}catch(_){}return d}
let assessmentCatalog=loadAssessmentCatalog();

const PORT = process.env.PORT || 3000;
const SKILLTRAINING_EDITOR_PIN = String(process.env.SKILLTRAINING_PIN || "0000");
const ADMIN_PIN = String(process.env.VITASIM_ADMIN_PIN || "0000");
const WEB_UPDATE_HELPER = "/usr/local/sbin/vitasim-web-update";
const clients = new Set();
const deviceManager = new DeviceManager();
const bluetoothAudioManager = new BluetoothAudioManager({soundsDir:caseSoundsDir});

let state = {
  displayMode: "rs",
  hr: 82, spo2: 97, rr: 16,
  systolic: 125, diastolic: 78,
  temp: 36.8, etco2: 4.7, glucose: 110,
  scenario: "normal",
  selectedPreset: "normal",
  cprRoscActive: false,
  cprRoscAt: null,
  caseName: "Normal",
  caseDescription: "",
  caseImages: [],
  caseIntroVisible: false,
  caseImageIndex: 0,
  running: false,
  paused: false,
  speed: 1,
  alarmsEnabled: true,
  alarmMuted: false,
  monitorModules: {
    hr: false,
    ecgWave: false,
    ecg4Lead: false,
    ecg12Lead: false,
    spo2: false,
    plethWave: false,
    resp: false,
    respWave: false,
    nibp: false,
    temp: false,
    etco2: false,
    capnoWave: false,
    glucose: false
  },
  transitions: {},
  overrides: {},
  rhythm: "sinus",
  quickEvent: { type: "", label: "", until: 0 },
  event: "",
  elapsed: 0,
  activeDevelopment: null,
  canUndoDevelopment: false,
  selectedVariant: "",
  checklistAssessments: {},
  debriefRequestedAt: 0,
  monitorResetAt: 0,
  monitorContent: null,
  freeSimulationActive: false,
  freeDocumentationEnabled: false,
  freeDocumentationEntries: [],
  noteSessionToken: Date.now().toString(36)
};

const scenarios = {};
for (const file of fs.readdirSync(scenariosDir)) {
  if (!file.endsWith(".json")) continue;
  const key = path.basename(file, ".json");
  scenarios[key] = JSON.parse(fs.readFileSync(path.join(scenariosDir, file), "utf8"));
}


if(!fs.existsSync(presetBackupsDir))fs.mkdirSync(presetBackupsDir,{recursive:true});
function atomicWriteJson(filePath,value){
  const tempPath=filePath+".tmp-"+process.pid+"-"+Date.now();
  fs.writeFileSync(tempPath,JSON.stringify(value,null,2),"utf8");
  fs.renameSync(tempPath,filePath);
}

const DEFAULT_SKILLTRAINING = {
  version: 1,
  groups: [
    { name: "Basiskenntnisse Rettungsdienst", skills: [
      { name: "Fahrzeugcheck", items: ["Unterpunkt 1 – noch definieren", "Unterpunkt 2 – noch definieren", "Unterpunkt 3 – noch definieren"] },
      { name: "Umgang mit Tragsessel", items: ["Unterpunkt 1 – noch definieren", "Unterpunkt 2 – noch definieren", "Unterpunkt 3 – noch definieren"] },
      { name: "Umgang mit Fahrtrage", items: ["Unterpunkt 1 – noch definieren", "Unterpunkt 2 – noch definieren", "Unterpunkt 3 – noch definieren"] },
      { name: "Lagerungen (Grundlagerungen / Patientenorientiert)", items: ["Unterpunkt 1 – noch definieren", "Unterpunkt 2 – noch definieren", "Unterpunkt 3 – noch definieren"] },
      { name: "Einsatzprotokoll", items: ["Unterpunkt 1 – noch definieren", "Unterpunkt 2 – noch definieren", "Unterpunkt 3 – noch definieren"] }
    ]},
    { name: "Patientenbeurteilung", skills: [
      { name: "ABCDE / SAMPLE", items: ["Unterpunkt 1 – noch definieren", "Unterpunkt 2 – noch definieren", "Unterpunkt 3 – noch definieren"] },
      { name: "Patientenbetreuung", items: ["Unterpunkt 1 – noch definieren", "Unterpunkt 2 – noch definieren", "Unterpunkt 3 – noch definieren"] },
      { name: "Übergabe", items: ["Unterpunkt 1 – noch definieren", "Unterpunkt 2 – noch definieren", "Unterpunkt 3 – noch definieren"] }
    ]},
    { name: "Sanitätshilfe Anwendungen", skills: [
      { name: "Blutdruck / Puls / Atemfrequenz / AVPU / ZOPS", items: ["Unterpunkt 1 – noch definieren", "Unterpunkt 2 – noch definieren", "Unterpunkt 3 – noch definieren"] },
      { name: "O₂ (Anwendung, Berechnen, Flaschenwechsel), SpO₂", items: ["Unterpunkt 1 – noch definieren", "Unterpunkt 2 – noch definieren", "Unterpunkt 3 – noch definieren"] },
      { name: "Absaugen, Technik, Geräte (AkkuVac, AMBU Twin, Magillz.)", items: ["Unterpunkt 1 – noch definieren", "Unterpunkt 2 – noch definieren", "Unterpunkt 3 – noch definieren"] },
      { name: "Aufbereitung aller Geräte lt. MPG (Desinfektion, etc.)", items: ["Unterpunkt 1 – noch definieren", "Unterpunkt 2 – noch definieren", "Unterpunkt 3 – noch definieren"] },
      { name: "Extremitätenschienung u. Ruhigstellung / MDS", items: ["Unterpunkt 1 – noch definieren", "Unterpunkt 2 – noch definieren", "Unterpunkt 3 – noch definieren"] },
      { name: "Rettungstechniken (Rettungstuch, Rautengriff, Umheben, etc.)", items: ["Unterpunkt 1 – noch definieren", "Unterpunkt 2 – noch definieren", "Unterpunkt 3 – noch definieren"] },
      { name: "Sturzhelmabnahme durch 2 Helfer (inkl. MILS oder HWS)", items: ["Unterpunkt 1 – noch definieren", "Unterpunkt 2 – noch definieren", "Unterpunkt 3 – noch definieren"] },
      { name: "Traumaversorgung (MILS, Schaufeltrage, Vakuummatr., HWS)", items: ["Unterpunkt 1 – noch definieren", "Unterpunkt 2 – noch definieren", "Unterpunkt 3 – noch definieren"] },
      { name: "Patiententransfer (Bett/Rollstuhl - Trage/Tragsessel, Rollboard ...)", items: ["Unterpunkt 1 – noch definieren", "Unterpunkt 2 – noch definieren", "Unterpunkt 3 – noch definieren"] },
      { name: "Bewusstloser Patient (Esmarch, Wendl, stab. Seitenlage, BZ)", items: ["Unterpunkt 1 – noch definieren", "Unterpunkt 2 – noch definieren", "Unterpunkt 3 – noch definieren"] },
      { name: "Wiederbelebung Säugling (inkl. Defi)", items: ["Unterpunkt 1 – noch definieren", "Unterpunkt 2 – noch definieren", "Unterpunkt 3 – noch definieren"] },
      { name: "Wiederbelebung Kind (inkl. Defi)", items: ["Unterpunkt 1 – noch definieren", "Unterpunkt 2 – noch definieren", "Unterpunkt 3 – noch definieren"] }
    ]}
  ]
};

function cleanSkilltraining(value){
  if(!value || typeof value!=="object" || !Array.isArray(value.groups)) throw new Error("Ungültige Skilltraining-Daten.");
  const groups=[];
  for(const rawGroup of value.groups.slice(0,50)){
    const name=String(rawGroup && rawGroup.name || "").trim().slice(0,120);
    if(!name) continue;
    const skills=[];
    for(const rawSkill of (Array.isArray(rawGroup.skills)?rawGroup.skills:[]).slice(0,100)){
      const skillName=String(rawSkill && rawSkill.name || "").trim().slice(0,180);
      if(!skillName) continue;
      const items=(Array.isArray(rawSkill.items)?rawSkill.items:[])
        .map(x=>String(x||"").trim().slice(0,240)).filter(Boolean).slice(0,100);
      skills.push({name:skillName,items});
    }
    groups.push({name,skills});
  }
  return {version:1,groups};
}

function loadSkilltraining(){
  try{
    if(!fs.existsSync(skilltrainingFile)){
      atomicWriteJson(skilltrainingFile,DEFAULT_SKILLTRAINING);
      return clonePlain(DEFAULT_SKILLTRAINING);
    }
    return cleanSkilltraining(JSON.parse(fs.readFileSync(skilltrainingFile,"utf8")));
  }catch(err){
    noteServerError("Skilltraining konnte nicht geladen werden: "+err.message);
    return clonePlain(DEFAULT_SKILLTRAINING);
  }
}

function backupSkilltraining(){
  if(!fs.existsSync(skilltrainingFile)) return;
  const stamp=new Date().toISOString().replace(/[:.]/g,"-");
  fs.copyFileSync(skilltrainingFile,path.join(skilltrainingBackupsDir,"skilltraining-"+stamp+".json"));
  const files=fs.readdirSync(skilltrainingBackupsDir).filter(n=>n.startsWith("skilltraining-")&&n.endsWith(".json")).sort().reverse();
  for(const old of files.slice(20)){try{fs.unlinkSync(path.join(skilltrainingBackupsDir,old));}catch{}}
}

let skilltraining = loadSkilltraining();

const DEFAULT_ABCDE = {
  version: 1,
  sections: [
    { key:"A", title:"Airway", subtitle:"Atemweg beurteilen und sichern", color:"#ef3340",
      look:["Ansprechbarkeit beurteilen","Atemweg frei?","Mund-/Rachenraum beurteilen","Fremdkörper / Sekret erkennen"],
      listen:["Atemgeräusche beachten","Hinweise auf Atemwegsverlegung erkennen"],
      measure:[],
      act:["Atemweg freimachen","Absaugbereitschaft herstellen","Atemwegshilfen vorbereiten"],
      critical:["Gefährdeter oder verlegter Atemweg","Zunehmende Atemwegsproblematik","Fehlende Schutzreflexe"],
      remember:"Probleme bei A haben im strukturierten Ablauf höchste Priorität." },
    { key:"B", title:"Breathing", subtitle:"Atmung und Oxygenierung beurteilen", color:"#0874d1",
      look:["Atemarbeit beurteilen","Thoraxbewegung beobachten","Hautfarbe / Zyanose beachten"],
      listen:["Atemgeräusche beurteilen","Seitengleichheit beachten"],
      measure:["Atemfrequenz erfassen","SpO₂ erfassen","EtCO₂ erfassen, wenn verfügbar"],
      act:["Sauerstoffgabe nach Ausbildungsstandard","Geeignete Lagerung","Beatmung vorbereiten, wenn erforderlich"],
      critical:["Zunehmende Atemnot","Deutlich eingeschränkte Oxygenierung","Erschöpfungszeichen"],
      remember:"Beurteilung und Maßnahmen laufend wiederholen und Wirkung kontrollieren." },
    { key:"C", title:"Circulation", subtitle:"Kreislauf und Perfusion beurteilen", color:"#18a566",
      look:["Hautkolorit und Hautzustand beurteilen","Blutungen suchen"],
      listen:[],
      measure:["Puls beurteilen","Blutdruck erfassen","Kapillarfüllung beurteilen"],
      act:["Blutungen kontrollieren","Kreislaufgerechte Lagerung erwägen","Weitere Maßnahmen nach Ausbildungsstandard vorbereiten"],
      critical:["Hinweise auf Schock","Starke Blutung","Zunehmende Kreislaufinstabilität"],
      remember:"Ursachen erkennen, behandeln und die Wirkung der Maßnahmen kontrollieren." },
    { key:"D", title:"Disability", subtitle:"Neurologischen Status beurteilen", color:"#f2b632",
      look:["Bewusstseinslage beurteilen","Pupillen beurteilen","Neurologische Auffälligkeiten beachten"],
      listen:["Orientierung / Sprache beurteilen"],
      measure:["Blutzucker erfassen, wenn angezeigt"],
      act:["Ursachen nach Ausbildungsstandard behandeln","Engmaschige Verlaufskontrolle"],
      critical:["Bewusstseinsverschlechterung","Krampfanfall","Neue fokale Auffälligkeiten"],
      remember:"Neurologische Veränderungen im Verlauf dokumentieren und erneut beurteilen." },
    { key:"E", title:"Exposure", subtitle:"Ganzkörperbeurteilung und Umfeld", color:"#6942d6",
      look:["Ganzkörpercheck durchführen","Verletzungen / Auffälligkeiten suchen","Umgebung und Anamnese berücksichtigen"],
      listen:[],
      measure:["Körpertemperatur erfassen, wenn relevant"],
      act:["Patient schützen und Wärmeerhalt beachten","Verletzungen nach Ausbildungsstandard versorgen","Privatsphäre und Umgebungssicherheit beachten"],
      critical:["Übersehene Verletzungen","Ausgeprägte Temperaturproblematik","Gefahren im Umfeld"],
      remember:"Nach E beginnt die strukturierte Reevaluation wieder bei A." }
  ]
};
function cleanAbcde(value){
  if(!value || typeof value!=="object" || !Array.isArray(value.sections)) throw new Error("Ungültige ABCDE-Daten.");
  const allowed=["A","B","C","D","E"], out=[];
  const map=new Map((value.sections||[]).map(x=>[String(x&&x.key||"").toUpperCase(),x]));
  for(const key of allowed){
    const raw=map.get(key)||{};
    const cleanList=name=>(Array.isArray(raw[name])?raw[name]:[]).map(x=>String(x||"").trim().slice(0,240)).filter(Boolean).slice(0,60);
    out.push({key,title:String(raw.title||DEFAULT_ABCDE.sections.find(x=>x.key===key).title).trim().slice(0,80),subtitle:String(raw.subtitle||"").trim().slice(0,180),color:String(raw.color||DEFAULT_ABCDE.sections.find(x=>x.key===key).color).trim().slice(0,20),look:cleanList("look"),listen:cleanList("listen"),measure:cleanList("measure"),act:cleanList("act"),critical:cleanList("critical"),remember:String(raw.remember||"").trim().slice(0,500)});
  }
  return {version:1,sections:out};
}
function loadAbcde(){
  try{
    if(!fs.existsSync(abcdeFile)){ atomicWriteJson(abcdeFile,DEFAULT_ABCDE); return clonePlain(DEFAULT_ABCDE); }
    return cleanAbcde(JSON.parse(fs.readFileSync(abcdeFile,"utf8")));
  }catch(err){ noteServerError("ABCDE-Schema konnte nicht geladen werden: "+err.message); return clonePlain(DEFAULT_ABCDE); }
}
function backupAbcde(){
  if(!fs.existsSync(abcdeFile)) return;
  const stamp=new Date().toISOString().replace(/[:.]/g,"-");
  fs.copyFileSync(abcdeFile,path.join(abcdeBackupsDir,"abcde-"+stamp+".json"));
  const files=fs.readdirSync(abcdeBackupsDir).filter(n=>n.startsWith("abcde-")&&n.endsWith(".json")).sort().reverse();
  for(const old of files.slice(20)){try{fs.unlinkSync(path.join(abcdeBackupsDir,old));}catch{}}
}
let abcde = loadAbcde();


const DEFAULT_ACADEMY = {
  debriefing: {
    version:2,
    checklist:[
      "Was ist aus eurer Sicht gut gelungen?",
      "Wo gab es Unsicherheit, Verzögerung oder Schwierigkeiten?",
      "Was nehmt ihr als wichtigsten Lernpunkt für den nächsten Durchlauf mit?"
    ],
    summaryHint:"Standardisierte Debriefing-Checkliste für den Ausbilder. Inhalte sind editierbar."
  },
  differential: {
    version:1,
    symptoms:[
      {id:"thoraxschmerz",title:"Thoraxschmerz",icon:"♥",subtitle:"Mögliche Ursachen, gezielte Anamnese, Diagnostik und Red Flags.",causes:["Akutes Koronarsyndrom (ACS)","Lungenembolie","Aortensyndrom","Pneumothorax","Perikarditis","Reflux / ösophageale Ursache","muskuloskelettale Ursache"],questions:["OPQRST","Begleitsymptome","Risikofaktoren","Vorerkrankungen","Medikamente","situativer Zusammenhang"],measures:["ABCDE","Vitalparameter erfassen","EKG nach Ausbildungsstandard","gezielte körperliche Untersuchung"],redFlags:["starke oder anhaltende Beschwerden","neu aufgetretene Dyspnoe","hämodynamische Instabilität","neurologische Auffälligkeiten"],remember:"Lebensbedrohliche Ursachen im strukturierten Vorgehen früh berücksichtigen."},
      {id:"dyspnoe",title:"Dyspnoe",icon:"◉",subtitle:"Atemnot strukturiert einordnen.",causes:["Obstruktive Atemwegserkrankung","Lungenödem","Pneumonie","Pneumothorax","Lungenembolie","Anaphylaxie"],questions:["Beginn und Verlauf","Auslöser","Vorerkrankungen","Medikamente","Thoraxschmerz / Fieber / Allergiehinweise"],measures:["ABCDE","Atemfrequenz","SpO₂","Auskultation nach Ausbildungsstandard","EtCO₂, wenn verfügbar"],redFlags:["Erschöpfungszeichen","Zyanose","Bewusstseinsveränderung","fehlende oder stark eingeschränkte Atmung"],remember:"Atemarbeit, Oxygenierung und Verlauf gemeinsam beurteilen."},
      {id:"bewusstsein",title:"Bewusstseinsstörung",icon:"◆",subtitle:"Neurologische und metabolische Ursachen mitdenken.",causes:["Hypoglykämie","Krampfanfall / postiktal","Schlaganfall","Intoxikation","Hypoxie","Kreislaufstörung"],questions:["Zeitpunkt / Verlauf","Zeugenbericht","Vorerkrankungen","Medikamente / Substanzen","Trauma"],measures:["ABCDE","AVPU/GCS nach Ausbildungsstandard","BZ","Pupillen","neurologische Auffälligkeiten"],redFlags:["fehlende Schutzreflexe","Krampfanfall","fokale Ausfälle","rasch zunehmende Bewusstseinsminderung"],remember:"Reversible Ursachen strukturiert suchen und den Verlauf wiederholt beurteilen."},
      {id:"schock",title:"Schockzeichen",icon:"!",subtitle:"Perfusionsstörung früh erkennen.",causes:["Hypovolämie / Blutung","Anaphylaxie","Sepsis","kardiogene Ursache","obstruktive Ursache"],questions:["Beginn und Auslöser","Blutung / Flüssigkeitsverlust","Allergiehinweise","Infektzeichen","kardiale Beschwerden"],measures:["ABCDE","HF und Blutdruck","Haut / Rekapillarisierung","SpO₂","Verlaufskontrollen"],redFlags:["Hypotonie","Bewusstseinsminderung","kaltschweißige oder marmorierte Haut","rasch progredienter Verlauf"],remember:"Schock ist ein dynamischer Zustand – Verlauf und Ursache gemeinsam beurteilen."}
    ]
  },
  algorithms: {
    version:1,
    paths:[
      {id:"reanimation-erwachsene",title:"Reanimation (Erwachsene)",subtitle:"Beispielhafter Trainingspfad – an aktuellen Ausbildungsstandard anpassen.",nodes:["Keine Reaktion? / keine normale Atmung?","Notruf / Reanimationsteam / Defibrillator","30 Thoraxkompressionen : 2 Beatmungen (30:2)","Rhythmusanalyse / Defibrillator nach Ausbildungsstandard","CPR fortführen und regelmäßig reevaluieren"],hints:["Hochwertige Thoraxkompressionen","Unterbrechungen minimieren","Atemweg und Beatmung nach Ausbildungsstandard","Reversible Ursachen berücksichtigen"],critical:["Der Inhalt ist ein editierbarer Trainingspfad und ersetzt keine aktuelle Leitlinie oder SOP."]},
      {id:"atemweg",title:"Atemwegsmanagement",subtitle:"Schrittweises Vorgehen bei gefährdetem Atemweg.",nodes:["Atemweg beurteilen","Einfache Maßnahmen zur Freihaltung","Absaugung / Hilfsmittel vorbereiten","Ventilation und Oxygenierung prüfen","Eskalation nach Ausbildungsstandard"],hints:["Wirkung jeder Maßnahme kontrollieren","Ausrüstung früh vorbereiten"],critical:["Bei jeder Verschlechterung erneut bei A beginnen."]},
      {id:"anaphylaxie",title:"Anaphylaxie",subtitle:"Strukturierter Trainingspfad.",nodes:["ABCDE und Auslöser erkennen","Hilfe / Ressourcen organisieren","Prioritäre Maßnahmen nach lokalem Ausbildungsstandard","Engmaschige Reevaluation","Transport- und Übergabeplanung"],hints:["Atemweg und Kreislauf besonders beachten","Zeitpunkte dokumentieren"],critical:["Medikamentöse Maßnahmen ausschließlich nach gültigem lokalen Standard hinterlegen."]},
      {id:"trauma",title:"Trauma",subtitle:"Strukturierter Maßnahmenpfad.",nodes:["3S / Eigenschutz / Kinematik","ABCDE mit Blutungskontrolle","Gezielte Ganzkörperuntersuchung","Immobilisation / Lagerung nach Ausbildungsstandard","Transportentscheidung und Übergabe"],hints:["Lebensbedrohliche Probleme zuerst behandeln","Wärmeerhalt und Verlaufskontrolle"],critical:["Lokale Trauma-Algorithmen und Kompetenzen sind verbindlich."]}
    ]
  },
  handover: {
    version:1,
    formats:[
      {id:"atmist",title:"ATMIST",subtitle:"Strukturierte präklinische Übergabe",steps:["A – Age / Alter","T – Time / Zeitpunkt","M – Mechanism / Medical complaint","I – Injuries / Information","S – Signs / Vitalparameter","T – Treatment / Maßnahmen"],tips:["Kurz und priorisiert berichten","Relevante Zeitpunkte nennen","Wirkung von Maßnahmen erwähnen"]},
      {id:"sbar",title:"SBAR",subtitle:"Struktur für klinische Kommunikation",steps:["S – Situation","B – Background","A – Assessment","R – Recommendation"],tips:["Mit der aktuellen Situation beginnen","Hintergrund nur relevant und knapp","Klare Empfehlung bzw. nächster Schritt"]},
      {id:"isbar",title:"ISBAR",subtitle:"Erweiterte Übergabestruktur",steps:["I – Identification","S – Situation","B – Background","A – Assessment","R – Recommendation"],tips:["Patient eindeutig identifizieren","Struktur konsequent einhalten"]}
    ],
    sampleSolutions:{
      atmist:"Beispielstruktur: Alter – Zeitpunkt – Leitsymptom/Ereignis – wesentliche Befunde – aktuelle Vitalparameter – durchgeführte Maßnahmen und Wirkung.",
      sbar:"Beispielstruktur: aktuelle Situation – relevanter Hintergrund – eigene Einschätzung – gewünschter nächster Schritt.",
      isbar:"Beispielstruktur: Identifikation – Situation – Hintergrund – Einschätzung – Empfehlung."
    }
  }
};

function cleanString(v,max=300){return String(v??"").trim().slice(0,max)}
function cleanStringList(v,maxItems=80,maxLen=300){return (Array.isArray(v)?v:[]).map(x=>cleanString(x,maxLen)).filter(Boolean).slice(0,maxItems)}
function cleanAcademy(module,value){
  if(!value||typeof value!=="object")throw new Error("Ungültige Moduldaten.");
  if(module==="debriefing") {
    const checklist=cleanStringList(value.checklist,40,500);
    return {version:2,checklist:checklist.length?checklist:clonePlain(DEFAULT_ACADEMY.debriefing.checklist),summaryHint:cleanString(value.summaryHint||DEFAULT_ACADEMY.debriefing.summaryHint,600)};
  }
  if(module==="differential") return {version:1,symptoms:(Array.isArray(value.symptoms)?value.symptoms:[]).slice(0,80).map((x,i)=>({id:cleanString(x.id||("symptom-"+(i+1)),80).replace(/[^a-zA-Z0-9_-]/g,"-").toLowerCase(),title:cleanString(x.title,100),icon:cleanString(x.icon,8),subtitle:cleanString(x.subtitle,240),causes:cleanStringList(x.causes),questions:cleanStringList(x.questions),measures:cleanStringList(x.measures),redFlags:cleanStringList(x.redFlags),remember:cleanString(x.remember,600)})).filter(x=>x.title)};
  if(module==="algorithms") return {version:3,paths:(Array.isArray(value.paths)?value.paths:[]).slice(0,80).map((x,i)=>{const nodes=cleanStringList(x.nodes,80,400);const rawPoints=Array.isArray(x.nodePoints)?x.nodePoints:[];const rubricRows=(Array.isArray(x.rubricRows)?x.rubricRows:[]).slice(0,80).map(r=>({po:cleanString(r.po,500),poMax:Math.max(0,Math.min(200,Math.round(Number(r.poMax)||0))),go:cleanString(r.go,500),goMax:Math.max(0,Math.min(200,Math.round(Number(r.goMax)||0))),section:cleanString(r.section,90)}));return {id:cleanString(x.id||("path-"+(i+1)),80).replace(/[^a-zA-Z0-9_-]/g,"-").toLowerCase(),title:cleanString(x.title,120),icon:cleanString(x.icon,8),subtitle:cleanString(x.subtitle,260),nodes,nodePoints:nodes.map((_,j)=>Math.max(0,Math.min(200,Math.round(Number(rawPoints[j])||0)))),rubricRows,hints:cleanStringList(x.hints,60,400),critical:cleanStringList(x.critical,30,500)}}).filter(x=>x.title)};
  if(module==="handover"){
    const formats=(Array.isArray(value.formats)?value.formats:[]).slice(0,30).map((x,i)=>({id:cleanString(x.id||("format-"+(i+1)),80).replace(/[^a-zA-Z0-9_-]/g,"-").toLowerCase(),title:cleanString(x.title,80),subtitle:cleanString(x.subtitle,220),steps:cleanStringList(x.steps,30,260),tips:cleanStringList(x.tips,30,300)})).filter(x=>x.title);
    const sampleSolutions={};for(const f of formats)sampleSolutions[f.id]=cleanString(value.sampleSolutions&&value.sampleSolutions[f.id],1200);
    return {version:1,formats,sampleSolutions};
  }
  throw new Error("Unbekanntes Modul.");
}
function loadAcademy(module){try{const file=academyFiles[module];if(!fs.existsSync(file)){atomicWriteJson(file,DEFAULT_ACADEMY[module]);}const loaded=cleanAcademy(module,JSON.parse(fs.readFileSync(file,"utf8")));
  if(module==="algorithms"){
    const builtins=JSON.parse(fs.readFileSync(path.join(__dirname,"hlw-v8-rubrics.json"),"utf8"));
    const existing=new Map(loaded.paths.map((p,i)=>[p.id,i]));
    for(const template of builtins.paths){const index=existing.get(template.id);
      if(index===undefined){loaded.paths.push(template);continue;}
      const current=loaded.paths[index];
      // Only replace the old five-step demonstration, never user-customized checklists.
      if(template.id==="reanimation-erwachsene"&&!current.rubricRows?.length&&current.nodes.length===5&&/Beispielhafter Trainingspfad/.test(current.subtitle||""))loaded.paths[index]=template;
    }
  }
  return loaded;
}catch(err){noteServerError(module+" konnte nicht geladen werden: "+err.message);return clonePlain(DEFAULT_ACADEMY[module]);}}
function backupAcademy(module){const file=academyFiles[module],dir=academyBackups[module];if(!fs.existsSync(file))return;const stamp=new Date().toISOString().replace(/[:.]/g,"-");fs.copyFileSync(file,path.join(dir,module+"-"+stamp+".json"));const files=fs.readdirSync(dir).filter(n=>n.startsWith(module+"-")&&n.endsWith(".json")).sort().reverse();for(const old of files.slice(20)){try{fs.unlinkSync(path.join(dir,old));}catch{}}}
const academyData=Object.fromEntries(Object.keys(academyFiles).map(k=>[k,loadAcademy(k)]));
const debriefingSessionFile=path.join(DATA_DIR,"debriefing-session.json");
const EXERCISE_PURPOSES=["Übungsabend","RS-Prüfung","NFS-Prüfung","freies Üben"];
let sessionAutosaveActive=false;
let lastAutosaveWrite=0;
function cleanRoleAssessments(raw){
 const obj={};for(const [id,a] of Object.entries(raw&&typeof raw==='object'?raw:{})){
  const key=cleanString(id,80);if(!key)continue;
  const level=['full','mostly','partial','none','unrated'].includes(String(a?.level))?String(a.level):'unrated';
  const subpoints={};for(const [sid,sv] of Object.entries(a?.subpoints&&typeof a.subpoints==='object'?a.subpoints:{})){
   const sk=cleanString(sid,80);if(sk)subpoints[sk]={level:['full','partial','none','unrated'].includes(String(sv?.level))?String(sv.level):'unrated',comment:cleanString(sv?.comment,600)};
  }
  obj[key]={level,points:Math.max(0,Math.min(200,Math.round(Number(a?.points)||0))),comment:cleanString(a?.comment,600),subpoints};
 }return obj;
}
function cleanDebriefingSession(v){
  const purpose=EXERCISE_PURPOSES.includes(v&&v.exercisePurpose)?v.exercisePurpose:"";
  const trainees=(Array.isArray(v&&v.trainees)?v.trainees:[]).map(x=>cleanString(x,120)).slice(0,3);
  const traineeRoles=(Array.isArray(v&&v.traineeRoles)?v.traineeRoles:[]).map(x=>String(x)==="GO"?"GO":"PO").slice(0,3);
  while(traineeRoles.length<trainees.length)traineeRoles.push("PO");
  const attributions={};for(const [k,val] of Object.entries(v&&v.attributions&&typeof v.attributions==="object"?v.attributions:{})){const key=cleanString(k,180);if(!key)continue;const arr=(Array.isArray(val)?val:[]).map(x=>String(x)==="GO"?"GO":String(x)==="PO"?"PO":"").filter(Boolean);attributions[key]=[...new Set(arr)].slice(0,2)}
  const guidedSrc=v&&v.guided&&typeof v.guided==="object"?v.guided:{};
  const guided={feelings:cleanString(guidedSrc.feelings,2500),positives:cleanString(guidedSrc.positives,2500),challenges:cleanString(guidedSrc.challenges,2500),clinical:cleanString(guidedSrc.clinical,2500),diagnosisComment:cleanString(guidedSrc.diagnosisComment,600),diagnosisLevel:["full","partial","none","unrated"].includes(String(guidedSrc.diagnosisLevel))?String(guidedSrc.diagnosisLevel):"unrated",crm:cleanString(guidedSrc.crm,2500),takeaway:cleanString(guidedSrc.takeaway,2500),trainingRound:(Array.isArray(guidedSrc.trainingRound)?guidedSrc.trainingRound:[]).slice(0,7).map(note=>cleanString(note,1200))};
  const criticalAssessments={}; for(const [id,a] of Object.entries(v&&v.roleAssessments&&v.roleAssessments.PO&&typeof v.roleAssessments.PO==="object"?v.roleAssessments.PO:(v&&v.criticalAssessments&&typeof v.criticalAssessments==="object"?v.criticalAssessments:{}))){const key=cleanString(id,80);if(!key)continue;const level=["full","mostly","partial","none","unrated"].includes(String(a&&a.level))?String(a.level):"unrated";const subpoints={};for(const [sid,sv] of Object.entries(a&&a.subpoints&&typeof a.subpoints==='object'?a.subpoints:{})){const sk=cleanString(sid,80);if(!sk)continue;const sl=["full","partial","none","unrated"].includes(String(sv&&sv.level))?String(sv.level):"unrated";subpoints[sk]={level:sl,comment:cleanString(sv&&sv.comment,600)}}criticalAssessments[key]={level,points:Math.max(0,Math.min(200,Math.round(Number(a&&a.points)||0))),comment:cleanString(a&&a.comment,600),subpoints};}
  const criticalMarkers={};for(const [id,val] of Object.entries(v&&v.criticalMarkers&&typeof v.criticalMarkers==="object"?v.criticalMarkers:{})){const key=cleanString(id,80),mark=["focus","critical"].includes(String(val))?String(val):"";if(key&&mark)criticalMarkers[key]=mark;}
  const criticalScheme={};for(const [id,val] of Object.entries(v&&v.criticalScheme&&typeof v.criticalScheme==="object"?v.criticalScheme:{})){const key=cleanString(id,80),n=Math.max(0,Math.min(200,Math.round(Number(val)||0)));if(key)criticalScheme[key]=n;}
  const criticalTemplate=String(v&&v.criticalTemplate)==="trauma"?"trauma":String(v&&v.criticalTemplate)==="internal"?"internal":"";
  const algorithmAssessments={};for(const [id,a] of Object.entries(v&&v.algorithmAssessments&&typeof v.algorithmAssessments==='object'?v.algorithmAssessments:{})){const key=cleanString(id,80);if(!key)continue;const level=['full','partial','none','unrated'].includes(String(a&&a.level))?String(a.level):'unrated';algorithmAssessments[key]={level,points:Math.max(0,Math.min(200,Math.round(Number(a&&a.points)||0))),comment:cleanString(a&&a.comment,800),poPoints:Math.max(0,Math.min(200,Math.round(Number(a?.poPoints??a?.points)||0))),goPoints:Math.max(0,Math.min(200,Math.round(Number(a?.goPoints)||0))),poComment:cleanString(a?.poComment??a?.comment,800),goComment:cleanString(a?.goComment,800),poLevel:["full","partial","none","unrated"].includes(String(a?.poLevel))?String(a.poLevel):level,goLevel:["full","partial","none","unrated"].includes(String(a?.goLevel))?String(a.goLevel):"unrated"};}
  return {caseName:cleanString(v&&v.caseName,160),exercisePurpose:purpose,updatedAt:Date.now(),trainees,traineeRoles,caseDescription:cleanString(v&&v.caseDescription,2000),caseInstructorText:cleanString(v&&v.caseInstructorText,4000),sample:normalizeSample(v&&v.sample),opqrst:normalizeOpqrst(v&&v.opqrst),attributions,reflections:cleanStringList(v&&v.reflections,40,1500),learningPoints:cleanStringList(v&&v.learningPoints,40,1000),summary:cleanString(v&&v.summary,3000),guided,criticalAssessments,roleAssessments:{PO:criticalAssessments,GO:cleanRoleAssessments(v&&v.roleAssessments&&v.roleAssessments.GO)},criticalMarkers,criticalScheme,criticalTemplate,algorithmAssessments}
}


function readDebriefingSessionSafe(){
  try{if(fs.existsSync(debriefingSessionFile))return cleanDebriefingSession(JSON.parse(fs.readFileSync(debriefingSessionFile,"utf8")));}catch{}
  return cleanDebriefingSession({caseName:state.caseName||"",caseDescription:state.caseDescription||""});
}
function buildSessionAutosave(){
  return {version:1,savedAt:new Date().toISOString(),appVersion:APP_VERSION,state:clonePlain(state),recording:recordingService.serialize(),debriefing:readDebriefingSessionSafe()};
}
function persistSessionAutosave(force=false){
  if(!sessionAutosaveActive&&!force)return;
  const now=Date.now();if(!force&&now-lastAutosaveWrite<2500)return;
  try{atomicWriteJson(sessionAutosaveFile,buildSessionAutosave());lastAutosaveWrite=now;}catch(e){noteServerError("Autosave fehlgeschlagen: "+e.message);}
}
function clearSessionAutosave(){sessionAutosaveActive=false;lastAutosaveWrite=0;try{if(fs.existsSync(sessionAutosaveFile))fs.unlinkSync(sessionAutosaveFile);}catch(e){noteServerError("Autosave konnte nicht gelöscht werden: "+e.message);}}
function sessionAutosaveStatus(){
  try{if(!fs.existsSync(sessionAutosaveFile))return {available:false};const a=JSON.parse(fs.readFileSync(sessionAutosaveFile,"utf8"));return {available:true,savedAt:a.savedAt||"",caseName:a.debriefing?.caseName||a.state?.caseName||"",exercisePurpose:a.debriefing?.exercisePurpose||"",elapsed:Number(a.state?.elapsed)||0,running:!!a.state?.running};}catch{return {available:false};}
}
function restoreSessionAutosave(){
  if(!fs.existsSync(sessionAutosaveFile))throw new Error("Keine Autosave-Sitzung vorhanden.");
  const a=JSON.parse(fs.readFileSync(sessionAutosaveFile,"utf8"));
  if(a.state&&typeof a.state==='object'){for(const [k,v] of Object.entries(a.state))state[k]=v;}
  if(a.recording&&typeof a.recording==='object'){recording.active=!!a.recording.active;recording.startedAt=Number(a.recording.startedAt)||Date.now();recording.rows=Array.isArray(a.recording.rows)?a.recording.rows:[];recording.lastSnapshotElapsed=Number(a.recording.lastSnapshotElapsed)||0;recording.latestFile=String(a.recording.latestFile||"");recording.modulesUsed=a.recording.modulesUsed&&typeof a.recording.modulesUsed==='object'?a.recording.modulesUsed:{};recording.intervalSeconds=Number(a.recording.intervalSeconds)||recording.intervalSeconds;}
  // V3.19.17: eine laufende Autosave-Aufzeichnung muss nach Restore auch die komplette Trainings-UI aktivieren.
  if(!state.running&&a.state?.running)state.running=true;
  if(recording.active&&!state.running)state.running=true;
  if(state.running){state.paused=!!state.paused;state.monitorModules=state.monitorModules&&typeof state.monitorModules==='object'?state.monitorModules:{};}
  if(a.debriefing)atomicWriteJson(debriefingSessionFile,cleanDebriefingSession(a.debriefing));
  sessionAutosaveActive=true;lastAutosaveWrite=Date.now();broadcast();return sessionAutosaveStatus();
}
function archiveScore(session,role='PO'){return Object.values(session?.criticalAssessments||{}).reduce((n,x)=>n+(Number(x?.points)||0),0)+Object.values(session?.algorithmAssessments||{}).reduce((n,x)=>n+(Number(role==='GO'?x?.goPoints:(x?.poPoints??x?.points))||0),0);}
function createSessionArchive(){
  const session=readDebriefingSessionSafe(),analysis=buildRecordingAnalysis(),endedAt=new Date().toISOString();
  const stamp=endedAt.replace(/[:.]/g,'-');const safeCase=(session.caseName||state.caseName||'Fall').replace(/[^a-zA-Z0-9_-]+/g,'-').replace(/^-|-$/g,'').slice(0,60)||'Fall';
  const id=stamp+'-'+safeCase;const payload={version:1,id,appVersion:APP_VERSION,archivedAt:endedAt,caseName:session.caseName||state.caseName||'Fall',exercisePurpose:session.exercisePurpose||'',trainees:session.trainees||[],traineeRoles:session.traineeRoles||[],duration:Number(analysis.duration)||0,score:archiveScore(session),scores:session.exercisePurpose==='RS-Prüfung'?{PO:archiveScore({...session,criticalAssessments:session.roleAssessments?.PO||session.criticalAssessments}),GO:archiveScore({...session,criticalAssessments:session.roleAssessments?.GO||{}},'GO')}:null,session,analysis,recordingFile:recording.latestFile||''};
  atomicWriteJson(path.join(sessionArchiveDir,id+'.json'),payload);clearSessionAutosave();return payload;
}
function listSessionArchives(){
  return fs.readdirSync(sessionArchiveDir).filter(x=>x.endsWith('.json')).sort().reverse().map(file=>{try{const a=JSON.parse(fs.readFileSync(path.join(sessionArchiveDir,file),'utf8'));return {id:a.id||path.basename(file,'.json'),archivedAt:a.archivedAt||'',caseName:a.caseName||'Fall',exercisePurpose:a.exercisePurpose||'',trainees:a.trainees||[],duration:Number(a.duration)||0,score:Number(a.score)||0,scores:a.scores||null};}catch{return null}}).filter(Boolean);
}
const presetStore=createPresetStore({
  presetsDir,
  backupsDir:presetBackupsDir,
  atomicWriteJson,
  upgradePreset:upgradePresetCompatibility,
  upgradeBundled:upgradeBundledDummyPreset,
  validatePreset:validatePresetShape,
  noteError:noteServerError
});
const presets=presetStore.presets;
function reloadPresets(){presetStore.reload();presetIntegrityIssues=presetStore.getIntegrityIssues();}
function backupPresetFile(id){presetStore.backup(id);}
function validatePresetShape(id,preset){
  const issues=[];
  if(!preset||typeof preset!=="object")return[id+": kein gültiges Objekt"];
  if(!String(preset.name||"").trim())issues.push("Name fehlt");
  const values=preset.values||{};
  for(const key of ["hr","spo2","rr","systolic","diastolic","temp","etco2","glucose"])if(!Number.isFinite(Number(values[key])))issues.push("Vitalwert "+key+" fehlt/ungültig");
  return issues.map(x=>id+": "+x);
}
reloadPresets();


function upgradeBundledDummyPreset(id,raw){
  const p=clonePlain(raw&&typeof raw==="object"?raw:{});
  const custom=Array.isArray(p.customDevelopments)?p.customDevelopments:[];
  const cards=Array.isArray(p.eventCards)?p.eventCards:[];
  if(custom.length||cards.length)return {preset:p,changed:false};
  const map={
    anaphylaxie:[['worse','Atemwegsödem nimmt zu','Patient entwickelt zunehmende Atemwegsobstruktion und Kreislaufinstabilität.'],['better','Adrenalin zeigt Wirkung','Kreislauf und Oxygenierung bessern sich nach wirksamer Therapie.']],
    asthma:[['critical','Erschöpfung / Silent Chest','Die Atemarbeit nimmt ab, die Ventilation verschlechtert sich deutlich.'],['better','Bronchodilatation greift','Dyspnoe und Ventilation bessern sich unter wirksamer Therapie.']],
    hypovolaemie:[['worse','Blutung nimmt zu','Der Volumenverlust setzt sich fort und der Kreislauf dekompensiert.'],['better','Kreislauf reagiert auf Therapie','Perfusion und Blutdruck bessern sich nach Blutstillung und Volumentherapie.']],
    normal:[['worse','Belastungsreaktion','Kurzzeitige physiologische Reaktion auf Belastung.'],['better','Ruhephase','Vitalwerte normalisieren sich wieder.']],
    sepsis:[['worse','Kreislauf dekompensiert','Die Sepsis führt zu zunehmender Hypotonie und Tachykardie.'],['better','Therapie zeigt Wirkung','Kreislauf und Atemarbeit bessern sich schrittweise.']],
    stemi:[['worse','Kreislaufinstabilität','Der Patient wird blass und hypotensiv, die Beschwerden nehmen zu.'],['critical','Ventrikuläre Tachykardie','Es entwickelt sich eine hämodynamisch relevante ventrikuläre Tachykardie.'],['better','Beschwerden lassen nach','Schmerz und Kreislaufbelastung gehen unter wirksamer Behandlung zurück.']]
  };
  const defs=map[String(id||'').toLowerCase()];
  if(!defs)return {preset:p,changed:false};
  const core=p.developments&&typeof p.developments==='object'?p.developments:{};
  const next=[];
  for(const [source,name,description] of defs){
    const src=core[source];if(!src||!src.values)continue;
    const cfg=clonePlain(src);cfg.name=name;cfg.description=description;cfg.category='Patient';cfg.docOnly=false;
    if(id==='stemi'&&name==='Ventrikuläre Tachykardie')cfg.rhythm='vt';
    next.push(cfg);
  }
  if(!next.length)return {preset:p,changed:false};
  p.developments={};p.customDevelopments=next;p.eventCards=next.map((e,i)=>({name:e.name,category:'Patient',description:e.description,action:'custom:'+i}));
  p.hiddenCoreEvents=['worse','better','critical','stabilize'];delete p.checklistTriggers;
  if(!p.measureReactions)p.measureReactions={};
  return {preset:p,changed:true};
}

function normalizeLearningGoals(raw){
  return (Array.isArray(raw)?raw:[]).map(x=>String(x||"").trim().slice(0,220)).filter(Boolean).slice(0,12);
}
function normalizeCrmCriteria(raw){
  return (Array.isArray(raw)?raw:[]).map(x=>String(x||"").trim().slice(0,220)).filter(Boolean).slice(0,16);
}
function normalizeEventCards(raw){
  return (Array.isArray(raw)?raw:[]).slice(0,24).map((x,i)=>({
    name:String(x&&x.name||("Ereignis "+(i+1))).trim().slice(0,80),
    category:String(x&&x.category||"Patient").trim().slice(0,40),
    description:String(x&&x.description||"").trim().slice(0,220),
    action:(()=>{const a=String(x&&x.action||"none");return (["none","worse","better","critical","stabilize"].includes(a)||/^custom:\d+$/.test(a))?a:"none"})(),
    hidden:!!(x&&x.hidden)
  })).filter(x=>x.name);
}

function cleanEventRef(v){
  const a=String(v||'').trim();
  return (["worse","better","critical","stabilize"].includes(a)||/^custom:\d+$/.test(a))?a:'';
}
function normalizeMeasureReactions(raw){
  const allowed=['better','same','worse'];
  const src=raw&&typeof raw==='object'?raw:{};
  const out={};
  for(const [label,val] of Object.entries(src)){
    const key=String(label||'').trim().slice(0,180); if(!key)continue;
    const row={};
    if(Array.isArray(val)){ for(const k of val) if(allowed.includes(String(k))) row[String(k)]={enabled:true,event:''}; }
    else if(val&&typeof val==='object'){
      for(const k of allowed){
        const v=val[k];
        if(v===true) row[k]={enabled:true,event:''};
        else if(typeof v==='string'&&v) row[k]={enabled:true,event:cleanEventRef(v)};
        else if(v&&typeof v==='object'&&v.enabled!==false) row[k]={enabled:true,event:cleanEventRef(v.event||v.action||'')};
      }
    }
    if(Object.keys(row).length)out[key]=row;
  }
  return out;
}


function normalizeMeasureVisibility(raw){
  return (Array.isArray(raw)?raw:[]).map(x=>String(x||'').trim().slice(0,100)).filter(Boolean).slice(0,120);
}
function normalizeAlgorithmId(raw){ return String(raw||'').trim().replace(/[^a-zA-Z0-9_-]/g,'').slice(0,100); }
function normalizeCaseMode(raw){ return String(raw||'').trim()==='algorithm'?'algorithm':'scenario'; }
function normalizeAutoTriggers(raw){
  const allowedVitals=new Set(VALUE_KEYS), allowedOps=new Set(['lt','lte','gt','gte','eq']);
  function normalizeCondition(input={}){
    const x=input&&typeof input==='object'?input:{};
    const type=['time','measure','vital','event'].includes(String(x.type||''))?String(x.type):'time';
    const condition={type};
    if(type==='time') condition.seconds=Math.max(0,Math.min(7200,Number(x.seconds)||0));
    if(type==='measure') condition.measure=cleanString(x.measure,180);
    if(type==='event') condition.event=cleanEventRef(x.event||'');
    if(type==='vital'){
      const vital=String(x.vital||'hr');condition.vital=allowedVitals.has(vital)?vital:'hr';
      const op=String(x.op||'lt');condition.op=allowedOps.has(op)?op:'lt';
      condition.value=Number(x.value)||0;
    }
    return condition;
  }
  return (Array.isArray(raw)?raw:[]).slice(0,50).map((row,i)=>{
    const x=row&&typeof row==='object'?row:{};
    let sourceConditions=Array.isArray(x.conditions)?x.conditions.slice(0,3):[];
    if(!sourceConditions.length){
      const legacy=x.condition&&typeof x.condition==='object'?x.condition:{type:x.type,seconds:x.seconds,measure:x.measure,event:x.event,vital:x.vital,op:x.op,value:x.value};
      sourceConditions=[legacy];
    }
    const conditions=sourceConditions.map(normalizeCondition);
    const logic=String(x.logic||x.join||'and').toLowerCase()==='or'?'or':'and';
    const actionEvent=cleanEventRef(x.action?.event||x.actionEvent||'');
    return {
      id:cleanString(x.id||('trigger-'+(i+1)),80).replace(/[^a-zA-Z0-9_-]/g,'-').toLowerCase(),
      name:cleanString(x.name||('Automatik '+(i+1)),120)||('Automatik '+(i+1)),
      enabled:x.enabled!==false,
      once:x.once!==false,
      delaySec:Math.max(0,Math.min(600,Number(x.delaySec)||0)),
      logic,
      conditions,
      condition:conditions[0],
      action:{event:actionEvent,note:cleanString(x.action?.note||x.note||'',220)}
    };
  }).filter(x=>x.name&&x.action.event&&x.conditions.length);
}

function normalizeCriticalActions(raw){
  const rows=(Array.isArray(raw)?raw:[]).slice(0,20);
  const out=[];
  for(let i=0;i<rows.length;i++){
    const x=rows[i]&&typeof rows[i]==="object"?rows[i]:{};
    const title=cleanString(x.title,140); if(!title)continue;
    const maxPoints=Math.max(1,Math.min(200,Math.round(Number(x.maxPoints)||0)));
    const category=cleanString(x.category||"Allgemein",60)||"Allgemein";
    const id=cleanString(x.id||(`ca-${i+1}`),80).replace(/[^a-zA-Z0-9_-]/g,"-").toLowerCase();
    const full=cleanString(x.full||x.levels?.[0]?.description||"vollständig erfüllt",300);
    const mostly=cleanString(x.mostly||x.levels?.[1]?.description||"überwiegend erfüllt",300);
    const partial=cleanString(x.partial||x.levels?.[2]?.description||"teilweise erfüllt",300);
    const evidence=cleanStringList(x.evidence,20,180);
    out.push({id,title,category,maxPoints,full,mostly,partial,evidence,safetyCritical:!!x.safetyCritical});
  }
  return out;
}

function normalizeVariants(raw){
  return (Array.isArray(raw)?raw:[]).slice(0,10).map((x,i)=>{
    const values={};
    for(const key of VALUE_KEYS){ const n=Number(x&&x.values&&x.values[key]); if(Number.isFinite(n)) values[key]=n; }
    const rhythm=["","sinus","svt","vt","vf","asystole","stemi","bigeminy","torsades","av1","av2mobitz1","av2mobitz2","av3"].includes(String(x&&x.rhythm||""))?String(x.rhythm||""):"";
    return {name:String(x&&x.name||("Variante "+(i+1))).trim().slice(0,80),description:String(x&&x.description||"").trim().slice(0,220),rhythm,values};
  }).filter(x=>x.name);
}


// V3.3.15 – Kompatibilitätsmigration für importierte Fallpakete.
// Ältere/extern erzeugte Pakete speichern die vier Kernentwicklungen teilweise
// nur unter customDevelopments. Beim Laden werden diese ohne erneutes Speichern
// in die aktuelle developments-Struktur gespiegelt. Vorhandene Daten bleiben erhalten.
function coreDevelopmentKindFromName(name){
  const n=String(name||"").trim().toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g,"");
  if(/verschlechter|schlechter|deterior/.test(n))return "worse";
  if(/besserung|verbesser|better/.test(n))return "better";
  if(/kritisch|critical/.test(n))return "critical";
  if(/stabilis|stabilisierung|stabilize/.test(n))return "stabilize";
  return "";
}

function upgradePresetCompatibility(raw){
  const p=clonePlain(raw&&typeof raw==="object"?raw:{});
  let changed=false;
  if(!String(p.libraryText||'').trim()){p.libraryText=String(p.description||'').trim();changed=true;}
  if(!String(p.caseText||'').trim()){const parts=[p.description,p.instructorText].map(x=>String(x||'').trim()).filter(Boolean);p.caseText=[...new Set(parts)].join('\n\n');changed=true;}
  if(!p.developments||typeof p.developments!=="object"){p.developments={};changed=true;}
  if(!Array.isArray(p.autoTriggers)){p.autoTriggers=[];changed=true;}else{const at=normalizeAutoTriggers(p.autoTriggers);if(JSON.stringify(at)!==JSON.stringify(p.autoTriggers)){p.autoTriggers=at;changed=true;}}
  const custom=Array.isArray(p.customDevelopments)?p.customDevelopments:[];
  const cards=normalizeEventCards(p.eventCards);
  if(cards.length!==((Array.isArray(p.eventCards)?p.eventCards:[]).length))changed=true;
  if(!cards.length&&custom.length){
    p.eventCards=custom.map((c,i)=>({
      name:String(c&&c.name||("Ereignis "+(i+1))).trim().slice(0,80),
      category:String(c&&c.category||"Patient").trim().slice(0,40),
      description:String(c&&c.description||"").trim().slice(0,220),
      action:coreDevelopmentKindFromName(c&&c.name)||("custom:"+i)
    }));
    changed=true;
  }else{
    p.eventCards=cards;
  }
  if(!p.measureReactions&&p.checklistTriggers&&typeof p.checklistTriggers==='object'){
    const migrated={};
    for(const [label,cfg] of Object.entries(p.checklistTriggers)){
      const source=(cfg&&typeof cfg==='object'&&cfg.reactions)?cfg.reactions:cfg;
      const vals=[];
      if(Array.isArray(source)){for(const x of source){const k=String(x);if(['better','same','worse'].includes(k))vals.push(k)}}
      else if(source&&typeof source==='object')for(const k of ['better','same','worse'])if(source[k])vals.push(k);
      if(vals.length)migrated[label]=[...new Set(vals)];
    }
    p.measureReactions=normalizeMeasureReactions(migrated);changed=true;
  }
  if(!p.measureReactions||typeof p.measureReactions!=='object'){p.measureReactions={};changed=true;}else{const mr=normalizeMeasureReactions(p.measureReactions);if(JSON.stringify(mr)!==JSON.stringify(p.measureReactions)){p.measureReactions=mr;changed=true;}}
  if(!Array.isArray(p.hiddenCoreEvents)){p.hiddenCoreEvents=[];changed=true;}
  const ca=normalizeCriticalActions(p.criticalActions); if(JSON.stringify(ca)!==JSON.stringify(p.criticalActions||[])){p.criticalActions=ca;changed=true;}
  const mv=normalizeMeasureVisibility(p.measureVisibility); if(JSON.stringify(mv)!==JSON.stringify(p.measureVisibility||[])){p.measureVisibility=mv;changed=true;}
  const aid=normalizeAlgorithmId(p.algorithmId); if(aid!==String(p.algorithmId||'')){p.algorithmId=aid;changed=true;}
  return {preset:p,changed};
}

function normalizeAnamnesis(raw, keys){
  const src=raw&&typeof raw==="object"?raw:{}; const out={};
  for(const key of keys) out[key]=String(src[key]||"").trim().slice(0,600);
  return out;
}
function normalizeSample(raw){return normalizeAnamnesis(raw,["S","A","M","P","L","E","R"]);}
function presetSample(p){const out=normalizeSample(p&&p.sample);if(!out.M&&p&&p.medication)out.M=cleanString(p.medication,1200);if(!out.P&&p&&p.preExistingConditions)out.P=cleanString(p.preExistingConditions,1200);if(!out.R&&p&&p.riskFactors)out.R=cleanString(p.riskFactors,1200);return out;}
function normalizeOpqrst(raw){return normalizeAnamnesis(raw,["O","P","Q","R","S","T"]);}
function initTrainingToolsForPreset(preset){
  state.crmNote="";
  state.checklistAssessments={};
}

function applyPreset(id, variantIndex = null) {
  const preset = presets[id];
  if (!preset) return false;
  state.freeSimulationActive=false;

  const values = preset.values || {};
  state.transitions = {};
  state.overrides = {};

  for (const key of VALUE_KEYS) {
    const num = Number(values[key]);
    if (Number.isFinite(num)) {
      state[key] = num;
      state.overrides[key] = num;
    }
  }

  const allowedRhythms = [
    "sinus","svt","vt","vf","asystole","stemi","bigeminy","torsades",
    "av1","av2mobitz1","av2mobitz2","av3"
  ];
  if (allowedRhythms.includes(preset.rhythm)) {
    state.rhythm = preset.rhythm;
  }

  state.selectedPreset = id;
  state.cprRoscActive = false;
  state.cprRoscAt = null;
  state.selectedVariant = "";
  const variants=normalizeVariants(preset.variants);
  // null/leer bedeutet Standard; Number(null) === 0 wuerde sonst Variante 1 aktivieren.
  const vi=(variantIndex === null || variantIndex === undefined || variantIndex === "") ? null : Number(variantIndex);
  if(vi !== null && Number.isInteger(vi) && vi>=0 && vi<variants.length){
    const variant=variants[vi];
    for(const key of VALUE_KEYS){ if(Number.isFinite(Number(variant.values[key]))){ state[key]=Number(variant.values[key]); state.overrides[key]=Number(variant.values[key]); } }
    if(variant.rhythm) state.rhythm=variant.rhythm;
    state.selectedVariant=variant.name;
  }
  initTrainingToolsForPreset(preset);
  if(automaticTriggerEngine)automaticTriggerEngine.reset();
  state.monitorModules = {
    hr:false, ecgWave:false, ecg4Lead:false, ecg12Lead:false, spo2:false, plethWave:false,
    resp:false, respWave:false, nibp:false, temp:false,
    etco2:false, capnoWave:false, glucose:false
  };
  state.caseName = (preset.name || id) + (state.selectedVariant ? " · "+state.selectedVariant : "");
  state.caseDescription = [preset.scene&&"3S – Szene: "+preset.scene,preset.safety&&"3S – Sicherheit: "+preset.safety,(preset.situation||preset.caseText)&&"3S – Situation: "+(preset.situation||preset.caseText)].filter(Boolean).join("\n\n") || preset.description || "";
  state.caseImages = Array.isArray(preset.introImages)?preset.introImages.map(x=>String(x).trim()).filter(Boolean):Array.isArray(preset.images)
    ? preset.images.map(x => String(x).trim()).filter(Boolean)
    : [];
  state.caseIntroVisible = false;
  state.caseImageIndex = 0;

  if (id === "normal") {
    state.elapsed = 0;
    startedAt = null;
  }

  state.event = "";
  state.quickEvent = { type: "", label: "", until: 0 };
  state.activeDevelopment = null;
  state.canUndoDevelopment = false;
  if(simulationEngine) simulationEngine.clearDevelopmentSnapshot();

  broadcast();
  return true;
}


function broadcast() {
  deviceManager.syncFromState(state);
  const payload = `data: ${JSON.stringify({ type: "state", state: { ...state, recordingActive: !!recording.active } })}\n\n`;
  for (const res of clients) res.write(payload);
}

let simulationEngine;
function targetFor(name, elapsed){ return simulationEngine.targetFor(name, elapsed); }
function resetScenario(name){ return simulationEngine.resetScenario(name); }
const remoteActionDedup=new Map();
function seenRemoteAction(id){id=String(id||'').slice(0,120);if(!id)return false;const now=Date.now();for(const [k,t] of remoteActionDedup)if(now-t>15000)remoteActionDedup.delete(k);if(remoteActionDedup.has(id))return true;remoteActionDedup.set(id,now);return false;}

function restoreLastDevelopmentSnapshot(){ return simulationEngine.restoreLastDevelopmentSnapshot(); }
function startTransition(key,target,seconds){ return simulationEngine.startTransition(key,target,seconds); }
function cancelTransition(key){ return simulationEngine.cancelTransition(key); }

const recordingService=createRecordingService({
  recordingsDir,
  getState:()=>state,
  broadcast:()=>broadcast(),
  persistAutosave:(force)=>persistSessionAutosave(force),
  noteError:noteServerError
});
const recording=recordingService.recording;
const RECORDING_RETENTION_DAYS=recordingService.RETENTION_DAYS;
const cleanupOldRecordings=()=>recordingService.cleanupOldRecordings();
const trackVisibleModules=()=>recordingService.trackVisibleModules();
const makeRecordingRow=(type,eventText)=>recordingService.makeRow(type,eventText);
const addRecordingRow=(type,eventText)=>recordingService.addRow(type,eventText);
function startRecording(){sessionAutosaveActive=true;recordingService.start();}
const buildRecordingAnalysis=()=>recordingService.buildAnalysis();
const stopRecording=()=>recordingService.stop();

simulationEngine=createSimulationEngine({
  state,
  getScenarios:()=>scenarios,
  getPresets:()=>presets,
  broadcast:()=>broadcast(),
  logDocumentationEvent:(label)=>logDocumentationEvent(label),
  isRecordingActive:()=>!!recording.active,
  addRecordingRow:(type,text)=>addRecordingRow(type,text)
});

function resetTrainingSession(presetId) {
  state.noteSessionToken=Date.now().toString(36);
  const id = (presetId && presets[presetId]) ? presetId : (presets[state.selectedPreset] ? state.selectedPreset : "normal");

  recordingService.reset({deleteLatest:true});
  clearSessionAutosave();

  if (!applyPreset(id)) throw new Error("Ausgewählte Fallvorlage nicht gefunden.");
  state.elapsed = 0;
  startedAt = null;
  state.cprRoscActive = false;
  state.cprRoscAt = null;
  state.running = false;
  state.paused = false;
  state.transitions = {};
  state.overrides = {};
  state.monitorModules = {
    hr:false, ecgWave:false, ecg4Lead:false, ecg12Lead:false, spo2:false, plethWave:false,
    resp:false, respWave:false, nibp:false, temp:false,
    etco2:false, capnoWave:false, glucose:false
  };
  state.caseIntroVisible = false;
  state.monitorContent = null;
  state.debriefRequestedAt = 0;
  broadcast();
  return id;
}

function logDocumentationEvent(label) {
  const text = String(label || "").trim();
  if (!text) return;
  state.event = text;
  addRecordingRow("EVENT", text);
  broadcast();
}

function triggerQuickEvent(type){ return simulationEngine.triggerQuickEvent(type); }
function setRhythm(rhythm){ return simulationEngine.setRhythm(rhythm); }
function applyDevelopmentConfig(config,label,developmentKey){ return simulationEngine.applyDevelopmentConfig(config,label,developmentKey); }
let automaticTriggerEngine=null;
function triggerPresetDevelopment(type,kind,index){ const result=simulationEngine.triggerPresetDevelopment(type,kind,index); if(automaticTriggerEngine)automaticTriggerEngine.signal('event',{event:type==='custom'?('custom:'+Number(index)):String(kind||'')}); return result; }
automaticTriggerEngine=createAutomaticTriggerEngine({
  state,
  getPreset:()=>presets[state.selectedPreset]||{},
  normalizeTriggers:normalizeAutoTriggers,
  triggerEvent:ref=>{if(/^custom:\d+$/.test(ref))return triggerPresetDevelopment('custom',null,Number(ref.split(':')[1]));return triggerPresetDevelopment('standard',ref);},
  logDocumentationEvent,
  broadcast
});

let controllerOfflineSince=0;
function resetAbandonedSimulation(){
  if(recording.active)stopRecording();
  state.running=false; state.freeSimulationActive=false; state.freeDocumentationEnabled=false; state.paused=false;
  state.transitions={}; state.activeDevelopment=null; state.canUndoDevelopment=false; state.debriefRequestedAt=0;
  state.monitorContent=null; state.caseIntroVisible=false; state.monitorResetAt=Math.max(Date.now(),Number(state.monitorResetAt||0)+1);
  applyPreset("normal");
  state.running=false; state.freeSimulationActive=false; state.freeDocumentationEnabled=false; state.paused=false; state.monitorContent=null; state.caseIntroVisible=false; state.event="";
  broadcast();
}

let last = Date.now();
setInterval(() => {
  const now=Date.now();
  const dt=Math.min(0.5,(now-last)/1000);
  last=now;

  const wasRunning=state.running;
  let changed=simulationEngine.tick(dt);
  if(state.freeSimulationActive&&!state.paused){state.elapsed+=dt;changed=true;}
  if(automaticTriggerEngine)automaticTriggerEngine.tick();

  if(wasRunning&&recording.active){
    trackVisibleModules();
    if(state.elapsed-recording.lastSnapshotElapsed>=recording.intervalSeconds){
      addRecordingRow("VITALS","");
      recording.lastSnapshotElapsed=state.elapsed;
    }
  }

  // Fail-safe: wenn das einzige Steuergerät länger weg ist, darf ein Monitor nicht auf alten Trainingswerten hängen bleiben.
  if(state.running||state.freeSimulationActive){
    let controllerOnline=true;
    try{const all=browserDeviceHub.all();const cid=all.controllerDeviceId;controllerOnline=!!cid&&!!browserDeviceHub.status(cid).controllerOnline;}catch{}
    if(controllerOnline)controllerOfflineSince=0;
    else if(!controllerOfflineSince)controllerOfflineSince=now;
    else if(now-controllerOfflineSince>20000){controllerOfflineSince=0;resetAbandonedSimulation();changed=false;}
  }else controllerOfflineSince=0;

  if(changed)broadcast();
  if(sessionAutosaveActive)persistSessionAutosave(false);
}, 100);

function serve(res, filename) {
  let cleanName = String(filename || "").replace(/^\/+/, "");
  try { cleanName = decodeURIComponent(cleanName); } catch {}
  const filePath = cleanName.startsWith("case-images/")
    ? path.join(caseImagesDir, path.basename(cleanName))
    : cleanName.startsWith("case-sounds/")
      ? path.join(caseSoundsDir, path.basename(cleanName))
      : path.join(__dirname, "public", cleanName);
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      return res.end("Not found");
    }
    const ext = path.extname(filename);
    const types = {
      ".html": "text/html; charset=utf-8",
      ".js": "text/javascript; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".svg": "image/svg+xml",
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".webp": "image/webp",
      ".gif": "image/gif",
      ".mp3": "audio/mpeg",
      ".wav": "audio/wav",
      ".ogg": "audio/ogg",
      ".m4a": "audio/mp4",
      ".aac": "audio/aac"
    };
    res.writeHead(200, {
      "Content-Type": types[ext] || "text/plain",
      "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
      "Pragma": "no-cache",
      "Expires": "0"
    });
    res.end(data);
  });
}

deviceManager.syncFromState(state);

// Captive-portal probes used by common operating systems.
// The Pi redirects HTTP port 80 to this app; returning a redirect instead of
// the platform-specific "internet OK" response makes the OS offer the VitaSim portal.
const CAPTIVE_PORTAL_URL = process.env.VITASIM_CAPTIVE_URL || "http://10.42.0.1/";
const CAPTIVE_REDIRECT_PATHS = new Set([
  "/generate_204",                 // Android / Chrome
  "/gen_204",                      // Android variants
  "/connecttest.txt",              // Windows
  "/ncsi.txt",                     // Windows NCSI
  "/redirect",                     // Windows captive flow
  "/canonical.html",               // Firefox
  "/success.txt",
  "/fwlink",
  "/kindle-wifi/wifistub.html"
]);
const CAPTIVE_APPLE_PATHS = new Set([
  "/hotspot-detect.html",
  "/library/test/success.html"
]);
function captiveRedirect(res){
  res.writeHead(302,{
    "Location":CAPTIVE_PORTAL_URL,
    "Cache-Control":"no-store, no-cache, must-revalidate, max-age=0",
    "Pragma":"no-cache",
    "Expires":"0",
    "Content-Type":"text/html; charset=utf-8"
  });
  res.end(`<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${CAPTIVE_PORTAL_URL}"><title>Trainingsapp OST Andorf</title><a href="${CAPTIVE_PORTAL_URL}">Trainingsapp OST Andorf öffnen</a>`);
}
function captiveApplePage(res){
  res.writeHead(200,{
    "Cache-Control":"no-store, no-cache, must-revalidate, max-age=0",
    "Pragma":"no-cache",
    "Expires":"0",
    "Content-Type":"text/html; charset=utf-8"
  });
  res.end(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="0;url=${CAPTIVE_PORTAL_URL}"><title>Trainingsapp OST Andorf</title></head><body><p><a href="${CAPTIVE_PORTAL_URL}">Trainingsapp OST Andorf öffnen</a></p><script>location.replace(${JSON.stringify(CAPTIVE_PORTAL_URL)})<\/script></body></html>`);
}

const browserDeviceHub=createBrowserDeviceHub({filePath:deviceHubFile});
const handleDeviceHubRoutes=createDeviceHubRoutes({hub:browserDeviceHub,ADMIN_PIN,audioManager:bluetoothAudioManager});
const handleDeviceRoutes=createDeviceRoutes({deviceManager,deviceHub:browserDeviceHub});
const handleAudioDeviceRoutes=createAudioDeviceRoutes({audioManager:bluetoothAudioManager,deviceHub:browserDeviceHub});
const handleMediaRoutes=createMediaRoutes({ADMIN_PIN,caseImagesDir,caseSoundsDir});
const handleSessionRoutes=createSessionRoutes({
  sessionArchiveDir,sessionAutosaveStatus,restoreSessionAutosave,clearSessionAutosave,createSessionArchive,listSessionArchives
});
const handleCatalogRoutes=createCatalogRoutes({
  ADMIN_PIN,
  getAssessmentCatalog:()=>assessmentCatalog,
  setAssessmentCatalog:value=>{assessmentCatalog=value;},
  normalizeAssessmentCatalog,
  saveAssessmentCatalog:value=>atomicWriteJson(assessmentCatalogFile,value),
  getMeasureCatalog:()=>measureCatalog,
  setMeasureCatalog:value=>{measureCatalog=value;},
  normalizeMeasureCatalog,
  saveMeasureCatalog:value=>atomicWriteJson(measuresFile,value)
});
const handleAcademyRoutes=createAcademyRoutes({
  editorPin:SKILLTRAINING_EDITOR_PIN,
  getSkilltraining:()=>skilltraining,setSkilltraining:v=>{skilltraining=v},cleanSkilltraining,backupSkilltraining,skilltrainingFile,
  getAbcde:()=>abcde,setAbcde:v=>{abcde=v},cleanAbcde,backupAbcde,abcdeFile,
  academyModules:["debriefing","differential","algorithms"],getAcademy:module=>academyData[module],setAcademy:(module,v)=>{academyData[module]=v},cleanAcademy,backupAcademy,academyFiles,
  atomicWriteJson,
  debriefingSessionFile,cleanDebriefingSession,
  defaultDebriefingSession:()=>({caseName:state.caseName||"",exercisePurpose:"",updatedAt:0,trainees:["",""],traineeRoles:["PO","GO"],caseDescription:state.caseDescription||"",caseInstructorText:"",sample:normalizeSample({}),opqrst:normalizeOpqrst({}),attributions:{},reflections:[],learningPoints:[],summary:"",criticalAssessments:{}}),
  onDebriefingSaved:()=>{sessionAutosaveActive=true;persistSessionAutosave(true)}
});
const handleStaticRoutes=createStaticRoutes({serve});

http.createServer(async (req, res) => {
  if (deviceManager.ble.handle?.(req,res)) return;
  if(process.env.VITASIM_CLOUD_PREVIEW==="1" && req.url.startsWith("/api/system/update")) {res.writeHead(403);return res.end("Updates nur per Deployment");}
  let requestPath=req.url || "/";
  try{ requestPath=new URL(req.url || "/", "http://localhost").pathname; }catch{}
  if((req.method==="GET"||req.method==="HEAD") && requestPath==="/captive-portal/api") {
    res.writeHead(200,{"Content-Type":"application/captive+json; charset=utf-8","Cache-Control":"no-store"});
    return res.end(JSON.stringify({captive:true,"user-portal-url":CAPTIVE_PORTAL_URL}));
  }
  if((req.method==="GET"||req.method==="HEAD") && CAPTIVE_APPLE_PATHS.has(requestPath)) return captiveApplePage(res);
  if((req.method==="GET"||req.method==="HEAD") && CAPTIVE_REDIRECT_PATHS.has(requestPath)) return captiveRedirect(res);
  if (req.url === "/events") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive",
      "Access-Control-Allow-Origin": "*"
    });
    res.write("\n");
    clients.add(res);
    sseClientCount++;
    req.on("close", () => clients.delete(res));
    return;
  }

  if(req.url==="/api/health"&&req.method==="GET"){
    res.writeHead(200,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
    res.end(JSON.stringify({ok:true,version:APP_VERSION,uptimeSeconds:Math.floor((Date.now()-SERVER_STARTED_AT)/1000),sseClients:sseClientCount,recordingActive:!!recording.active,selectedPreset:state.selectedPreset||"",presetCount:Object.keys(presets).length,recordingRetentionDays:RECORDING_RETENTION_DAYS,presetIntegrityIssues,lastServerError,deviceTransport:deviceManager.transport,connectedSimulationDevices:deviceManager.list().devices.filter(d=>d.connected).length,dataDir:DATA_DIR}));
    return;
  }

  if (handleDeviceHubRoutes(req,res)) return;

  if (handleDeviceRoutes(req,res)) return;

  if (handleAudioDeviceRoutes(req,res)) return;

  if (handleMediaRoutes(req,res)) return;

  if (req.url === "/api/system/update/status" && req.method === "GET") {
    res.writeHead(200,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
    try{ return res.end(fs.readFileSync(webUpdateStatusFile,"utf8")); }
    catch{ return res.end(JSON.stringify({state:"idle",message:"Noch kein Web-Update ausgeführt."})); }
  }

  if (req.url === "/api/system/update" && req.method === "POST") {
    let body="";
    req.on("data",chunk=>{ body+=chunk; if(body.length>36*1024*1024) req.destroy(); });
    req.on("end",()=>{
      try{
        const data=JSON.parse(body||"{}");
        if(state.running || recording.active){ res.writeHead(409,{"Content-Type":"application/json; charset=utf-8"}); return res.end(JSON.stringify({ok:false,error:"Update während eines laufenden Trainings nicht möglich."})); }
        if(!fs.existsSync(WEB_UPDATE_HELPER)){ res.writeHead(503,{"Content-Type":"application/json; charset=utf-8"}); return res.end(JSON.stringify({ok:false,error:"Web-Update-Helfer ist noch nicht installiert. Diese Version einmal mit dem PC-Updater und -RunCaptivePortalSetup installieren."})); }
        const raw=String(data.data||"").replace(/^data:[^,]+,/,"");
        const buf=Buffer.from(raw,"base64");
        if(buf.length<4 || buf.length>25*1024*1024 || buf[0]!==0x50 || buf[1]!==0x4b){ res.writeHead(400,{"Content-Type":"application/json; charset=utf-8"}); return res.end(JSON.stringify({ok:false,error:"Ungültige oder zu große ZIP-Datei (max. 25 MB)."})); }
        const stamp=new Date().toISOString().replace(/[:.]/g,"-");
        const zipPath=path.join(webUpdatesDir,"update-"+stamp+".zip");
        fs.writeFileSync(zipPath,buf,{mode:0o600});
        atomicWriteJson(webUpdateStatusFile,{state:"queued",message:"Update wurde angenommen und wird gestartet.",time:Math.floor(Date.now()/1000)});
        const sudoBin=fs.existsSync("/usr/bin/sudo")?"/usr/bin/sudo":"sudo";
        const child=spawn(sudoBin,["-n",WEB_UPDATE_HELPER,zipPath],{detached:true,stdio:"ignore"});
        child.unref();
        res.writeHead(202,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
        res.end(JSON.stringify({ok:true,message:"Update wurde angenommen. Die Trainingsapp startet in Kürze neu."}));
      }catch(err){
        noteServerError(err);
        res.writeHead(500,{"Content-Type":"application/json; charset=utf-8"});
        res.end(JSON.stringify({ok:false,error:err&&err.message?err.message:"Update konnte nicht gestartet werden."}));
      }
    });
    return;
  }

  if (req.url === "/api/access/unlock" && req.method === "POST") {
    let body="";
    req.on("data",chunk=>{ body+=chunk; if(body.length>4096) req.destroy(); });
    req.on("end",()=>{
      try{
        const data=JSON.parse(body||"{}");
        const area=String(data.area||"");
        if(!["scenario","admin"].includes(area)){
          res.writeHead(400,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
          return res.end(JSON.stringify({ok:false,error:"Unbekannter Bereich."}));
        }
        const ok=String(data.pin||"")===ADMIN_PIN;
        res.writeHead(ok?200:403,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
        return res.end(JSON.stringify(ok?{ok:true,area}:{ok:false,error:"PIN falsch."}));
      }catch{
        res.writeHead(400,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
        return res.end(JSON.stringify({ok:false,error:"Ungültige Anfrage."}));
      }
    });
    return;
  }

  if (req.url === "/api/connect/address" && req.method === "GET") {
    const os=require('os'); const ips=Object.values(os.networkInterfaces()).flat().filter(x=>x&&x.family==='IPv4'&&!x.internal).map(x=>x.address);
    const suggested=ips.find(x=>x.startsWith('10.42.0.'))||ips.find(x=>x.startsWith('192.168.'))||ips[0]||'10.42.0.1';
    res.writeHead(200,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});return res.end(JSON.stringify({host:suggested+':'+PORT,addresses:ips}));
  }
  if (req.url && req.url.startsWith("/api/connect/qr?") && req.method === "GET") {
    const {spawnSync}=require("child_process");
    const u=new URL(req.url,"http://localhost");
    const role=u.searchParams.get("role");
    const roles={control:"/control",monitor:"/display",notes:"/notes"};
    if(!Object.hasOwn(roles,role)){res.writeHead(400);res.end("Unbekannte Ansicht");return;}
    // Server generated link uses the host the visitor actually reached; no external QR service.
    const os=require('os');const ips=Object.values(os.networkInterfaces()).flat().filter(x=>x&&x.family==='IPv4'&&!x.internal).map(x=>x.address);
    const advertised=ips.find(x=>x.startsWith('10.42.0.'))||ips.find(x=>x.startsWith('192.168.'))||ips[0]||'10.42.0.1';
    const requested=String(u.searchParams.get('host')||req.headers.host||'');
    const host=ips.some(ip=>requested===ip+':'+PORT)?requested:(/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(requested)||!requested?advertised+':'+PORT:requested);
    if(!/^[a-zA-Z0-9.\[\]:-]{1,128}$/.test(host)){res.writeHead(400);res.end("Ungültiger Host");return;}
    const url="http://"+host+roles[role];
    const result=spawnSync("qrencode",["-t","SVG","-l","M","-m","2","-s","5","-o","-",url],{encoding:"utf8",timeout:3000,maxBuffer:100000});
    if(result.status!==0||!result.stdout){res.writeHead(503,{"Content-Type":"text/plain; charset=utf-8"});res.end("qrencode nicht installiert");return;}
    res.writeHead(200,{"Content-Type":"image/svg+xml; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});
    return res.end(result.stdout);
  }

  // CPR: release configured vital signs only after ROSC. The initial CPR phase
  // has no visible monitor modules; the change is broadcast to all connected monitors.
  if (req.url === "/api/cpr/rosc" && req.method === "POST") {
    const preset = presets[state.selectedPreset] || {};
    if (normalizeCaseMode(preset.caseMode)!=="algorithm" || !state.running) {
      res.writeHead(409,{"Content-Type":"application/json"});
      return res.end(JSON.stringify({ok:false,error:"ROSC ist nur während eines laufenden CPR-Trainings verfügbar."}));
    }
    if (state.cprRoscActive) {
      res.writeHead(200,{"Content-Type":"application/json"});
      return res.end(JSON.stringify({ok:true,alreadyActive:true,state:{...state}}));
    }
    state.cprRoscActive = true;
    state.cprRoscAt = Math.max(0,Number(state.elapsed)||0);
    // ROSC only unlocks post-resuscitation care. The trainer reveals each
    // module individually, exactly as in a normal scenario. No vital values
    // become visible automatically on connected monitor devices.
    state.monitorModules=Object.fromEntries(Object.keys(state.monitorModules||{}).map(key=>[key,false]));
    logDocumentationEvent('ROSC – Spontankreislauf wiederhergestellt; Messwerte noch ausgeblendet');
    if(recording.active)addRecordingRow('EVENT','ROSC – Nachversorgung beginnt');
    trackVisibleModules();
    persistSessionAutosave(true);
    broadcast();
    res.writeHead(200,{"Content-Type":"application/json"});
    return res.end(JSON.stringify({ok:true,state:{...state}}));
  }

  if (req.url === "/api/state" && req.method === "GET") {
    res.writeHead(200, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0"
    });
    return res.end(JSON.stringify({ ...state, recordingActive: !!recording.active }));
  }

  if (handleAcademyRoutes(req,res)) return;


  if (handleSessionRoutes(req,res)) return;

  if (req.url === "/api/scenarios" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(
      Object.entries(scenarios).map(([id, s]) => ({
        id,
        name: s.name,
        description: s.description || ""
      }))
    ));
  }



  if (handleCatalogRoutes(req,res)) return;

  if (req.url === "/api/presets" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    return res.end(JSON.stringify(Object.entries(presets).map(([id,p]) => ({
      id, name:p.name||id, category:String(p.category||""), libraryText:p.libraryText||p.description||"", caseText:p.caseText||[p.description,p.instructorText].filter(Boolean).join('\n\n'),scene:p.scene||"",safety:p.safety||"",situation:p.situation||p.caseText||"", keywordsText:p.keywordsText||'', keywords:Array.isArray(p.keywords)?p.keywords:[], trainingGoal:p.trainingGoal||'', description:p.description||"", instructorText:p.instructorText||"", rhythm:p.rhythm||"sinus",
      values:p.values||{}, images:Array.isArray(p.images)?p.images:[], developments:p.developments||{},
      customDevelopments:Array.isArray(p.customDevelopments)?p.customDevelopments:[],
      eventCards:normalizeEventCards(p.eventCards), hiddenCoreEvents:Array.isArray(p.hiddenCoreEvents)?p.hiddenCoreEvents:[], measureReactions:normalizeMeasureReactions(p.measureReactions), measureVisibility:normalizeMeasureVisibility(p.measureVisibility), algorithmId:normalizeAlgorithmId(p.algorithmId), caseMode:normalizeCaseMode(p.caseMode), variants:normalizeVariants(p.variants), criticalActions:normalizeCriticalActions(p.criticalActions), sample:presetSample(p), opqrst:normalizeOpqrst(p.opqrst), introImages:Array.isArray(p.introImages)?p.introImages:p.images||[], monitorImages:Array.isArray(p.monitorImages)?p.monitorImages:p.images||[], imageTitles:p.imageTitles||{}, sounds:Array.isArray(p.sounds)?p.sounds:[], soundTitles:p.soundTitles||{}, autoTriggers:normalizeAutoTriggers(p.autoTriggers)
    }))));
  }

  if (req.url.startsWith("/api/preset?") && req.method === "GET") {
    try {
      const u = new URL(req.url, "http://localhost");
      const id = u.searchParams.get("id");
      if (!id || !presets[id]) { res.writeHead(404); res.end("Preset not found"); return; }
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      const {learningGoals,crmCriteria,preExistingConditions,medication,riskFactors,...presetForClient}=presets[id];
      res.end(JSON.stringify({ id, ...presetForClient, measureVisibility:normalizeMeasureVisibility(presets[id].measureVisibility), algorithmId:normalizeAlgorithmId(presets[id].algorithmId), caseMode:normalizeCaseMode(presets[id].caseMode), sample:presetSample(presets[id]), opqrst:normalizeOpqrst(presets[id].opqrst), autoTriggers:normalizeAutoTriggers(presets[id].autoTriggers) }));
    } catch { res.writeHead(400); res.end("Bad request"); }
    return;
  }


  if (req.url === "/api/case-intro" && req.method === "POST") {
    let body="";
    req.on("data",c=>body+=c);
    req.on("end",()=>{
      try{
        const data=JSON.parse(body||"{}");
        const hasImages=Array.isArray(state.caseImages)&&state.caseImages.length>0;
        state.caseIntroVisible=!!data.visible && hasImages;
        broadcast();
        res.writeHead(200,{"Content-Type":"application/json; charset=utf-8"});
        res.end(JSON.stringify(state));
      }catch{ res.writeHead(400); res.end("Bad JSON"); }
    });
    return;
  }

  if (req.url === "/api/case-image" && req.method === "POST") {
    let body="";
    req.on("data",c=>body+=c);
    req.on("end",()=>{
      try{
        const data=JSON.parse(body||"{}");
        const count=Array.isArray(state.caseImages)?state.caseImages.length:0;
        let index=Math.floor(Number(data.index));
        if(!Number.isFinite(index)) index=0;
        if(count<=0) index=0;
        if(index<0) index=0;
        if(count>0 && index>=count) index=count-1;
        state.caseImageIndex=index;
        broadcast();
        res.writeHead(200,{"Content-Type":"application/json; charset=utf-8"});
        res.end(JSON.stringify(state));
      }catch{
        res.writeHead(400);
        res.end("Bad JSON");
      }
    });
    return;
  }

  if (req.url === "/api/preset/apply" && req.method === "POST") {
    let body="";
    req.on("data",c=>body+=c);
    req.on("end",()=>{
      try {
        const data=JSON.parse(body||"{}");
        if (!data.id || !applyPreset(data.id, data.variantIndex)) { res.writeHead(404); res.end("Preset not found"); return; }
        res.writeHead(200,{"Content-Type":"application/json; charset=utf-8"});
        res.end(JSON.stringify(state));
      } catch { res.writeHead(400); res.end("Bad JSON"); }
    });
    return;
  }

  if (req.url === "/api/preset/duplicate" && req.method === "POST") {
    let body="";
    req.on("data",c=>body+=c);
    req.on("end",()=>{
      try{
        const data=JSON.parse(body||"{}");
        const sourceId=String(data.sourceId||"").trim();
        const source=presets[sourceId];
        if(!source){ res.writeHead(404); res.end("Ausgangsvorlage nicht gefunden."); return; }
        const id=String(data.id||"").trim().toLowerCase().replace(/[^a-z0-9_-]/g,"-");
        const name=String(data.name||"").trim().slice(0,80);
        if(!id||!name){ res.writeHead(400); res.end("Bitte neue ID und neuen Namen angeben."); return; }
        if(presets[id]){ res.writeHead(409); res.end("Eine Fallvorlage mit dieser ID existiert bereits."); return; }
        const copy=clonePlain(source);
        copy.name=name;
        presetStore.write(id,copy);
        presetIntegrityIssues=presetStore.getIntegrityIssues();
        res.writeHead(200,{"Content-Type":"application/json; charset=utf-8"});
        res.end(JSON.stringify({ok:true,id,preset:copy}));
      }catch(err){
        res.writeHead(400,{"Content-Type":"text/plain; charset=utf-8"});
        res.end(err && err.message ? err.message : "Fallvorlage konnte nicht dupliziert werden.");
      }
    });
    return;
  }

  if (req.url === "/api/preset/delete" && req.method === "POST") {
    let body="";
    req.on("data",c=>{ body+=c; if(body.length>8192) req.destroy(); });
    req.on("end",()=>{
      try{
        const data=JSON.parse(body||"{}");
        if(String(data.pin||"")!==ADMIN_PIN){
          res.writeHead(403,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
          return res.end(JSON.stringify({ok:false,error:"PIN falsch."}));
        }
        const id=String(data.id||"").trim().toLowerCase().replace(/[^a-z0-9_-]/g,"-");
        if(!id || !presets[id]){
          res.writeHead(404,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
          return res.end(JSON.stringify({ok:false,error:"Fall nicht gefunden."}));
        }
        const removed=clonePlain(presets[id]);
        presetStore.remove(id,{createBackup:true});

        // Nur Bilddateien entfernen, die von keiner anderen Vorlage mehr verwendet werden.
        const candidateImages=new Set((Array.isArray(removed.images)?removed.images:[]).map(x=>path.basename(String(x))).filter(Boolean));
        const stillUsed=new Set();
        for(const p of Object.values(presets)){
          for(const img of (Array.isArray(p.images)?p.images:[])) stillUsed.add(path.basename(String(img)));
        }
        const deletedImages=[];
        for(const img of candidateImages){
          if(stillUsed.has(img)) continue;
          const fp=path.join(caseImagesDir,img);
          if(fs.existsSync(fp)){
            try{ fs.unlinkSync(fp); deletedImages.push(img); }catch{}
          }
        }
        presetIntegrityIssues=presetStore.getIntegrityIssues();
        if(state.selectedPreset===id){
          state.selectedPreset=null;
          state.caseImages=[];
          state.caseImageIndex=0;
          state.caseIntroVisible=false;
          state.monitorContent=null;
          broadcast();
        }
        res.writeHead(200,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
        res.end(JSON.stringify({ok:true,id,deletedImages}));
      }catch(err){
        res.writeHead(400,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
        res.end(JSON.stringify({ok:false,error:err&&err.message?err.message:"Fall konnte nicht gelöscht werden."}));
      }
    });
    return;
  }

  if (req.url === "/api/preset/save" && req.method === "POST") {
    let body="";
    req.on("data",c=>body+=c);
    req.on("end",()=>{
      try {
        const data=JSON.parse(body||"{}");
        const id=String(data.id||"").trim().toLowerCase().replace(/[^a-z0-9_-]/g,"-");
        if (!id || !data.name || !data.values) { res.writeHead(400); res.end("Invalid preset"); return; }
        const cleanValues={};
        for (const key of VALUE_KEYS) {
          const num=Number(data.values[key]);
          if (!Number.isFinite(num)) { res.writeHead(400); res.end("Invalid value: "+key); return; }
          cleanValues[key]=num;
        }
        const allowedRhythms=["sinus","svt","vt","vf","asystole","stemi","bigeminy","torsades","av1","av2mobitz1","av2mobitz2","av3"];
        const cleanImages=Array.isArray(data.images)
          ? data.images.map(x=>path.basename(String(x).trim())).filter(Boolean).slice(0,12)
          : [];
        const cleanSounds=Array.isArray(data.sounds)
          ? data.sounds.map(x=>path.basename(String(x).trim())).filter(Boolean).slice(0,16)
          : [];
        const cleanDevelopments={};
        const developmentKinds=["worse","better","critical","stabilize"];
        for (const kind of developmentKinds) {
          const src=data.developments && data.developments[kind];
          if (!src) continue;
          const duration=Number(src.duration);
          if (!Number.isFinite(duration) || duration<=0 || duration>3600) {
            res.writeHead(400); res.end("Invalid development duration: "+kind); return;
          }
          const devValues={};
          for (const key of VALUE_KEYS) {
            const num=Number(src.values && src.values[key]);
            if (!Number.isFinite(num)) {
              res.writeHead(400); res.end("Invalid development value: "+kind+"/"+key); return;
            }
            devValues[key]=num;
          }
          const devRhythm=["","sinus","svt","vt","vf","asystole","stemi","bigeminy","torsades","av1","av2mobitz1","av2mobitz2","av3"].includes(String(src.rhythm||""))?String(src.rhythm||""):"";
          cleanDevelopments[kind]={duration,description:String(src.description||"").trim().slice(0,240),rhythm:devRhythm,curve:["linear","smooth","fast","delayed"].includes(src.curve)?src.curve:"linear",actorHint:String(src.actorHint||"").trim().slice(0,700),values:devValues};
        }
        const cleanCustomDevelopments=[];
        if (Array.isArray(data.customDevelopments)) {
          for (const src of data.customDevelopments.slice(0,20)) {
            const name=String(src && src.name || "").trim().slice(0,80), duration=Number(src && src.duration);
            if (!name || !Number.isFinite(duration) || duration<=0 || duration>3600) { res.writeHead(400); res.end("Invalid custom development"); return; }
            const devValues={};
            for (const key of VALUE_KEYS) {
              const num=Number(src.values && src.values[key]);
              if (!Number.isFinite(num)) { res.writeHead(400); res.end("Invalid custom development value: "+name+"/"+key); return; }
              devValues[key]=num;
            }
            const devRhythm=["","sinus","svt","vt","vf","asystole","stemi","bigeminy","torsades","av1","av2mobitz1","av2mobitz2","av3"].includes(String(src.rhythm||""))?String(src.rhythm||""):"";
            cleanCustomDevelopments.push({name,description:String(src && src.description||"").trim().slice(0,240),duration,rhythm:devRhythm,curve:["linear","smooth","fast","delayed"].includes(src.curve)?src.curve:"linear",actorHint:String(src.actorHint||"").trim().slice(0,700),docOnly:!!(src&&src.docOnly),values:devValues});
          }
        }
        const allowedCaseCategories=["Internistisch","Trauma","Pädiatrisch","Neurologie","Atemweg","Kreislauf","Reanimation","Gynäkologie","Toxikologie","Sonstiges"];
        const clean={
          name:String(data.name).slice(0,80),
          category:allowedCaseCategories.includes(String(data.category||""))?String(data.category):"Sonstiges",
          libraryText:String(data.libraryText||data.description||"").slice(0,600),
          caseText:String(data.caseText||data.situation||[data.description,data.instructorText].filter(Boolean).join('\n\n')||"").slice(0,5000),scene:String(data.scene||"").slice(0,5000),safety:String(data.safety||"").slice(0,5000),situation:String(data.situation||data.caseText||"").slice(0,5000),
          keywordsText:(Array.isArray(data.keywords)?data.keywords.join(', '):String(data.keywordsText||data.keywords||'')).slice(0,320),
          keywords:(Array.isArray(data.keywords)?data.keywords:String(data.keywordsText||data.keywords||'').split(/[;,\n]/)).map(x=>String(x).trim().slice(0,80)).filter(Boolean).slice(0,8),
          trainingGoal:String(data.trainingGoal||'').trim().slice(0,2400),
          description:String(data.description||"").slice(0,600),
          instructorText:String(data.instructorText||"").slice(0,4000),
          values:cleanValues,
          rhythm:allowedRhythms.includes(data.rhythm)?data.rhythm:"sinus",
          images:cleanImages,
          introImages:Array.isArray(data.introImages)?data.introImages.map(x=>path.basename(String(x))).filter(x=>cleanImages.includes(x)):cleanImages,
          monitorImages:Array.isArray(data.monitorImages)?data.monitorImages.map(x=>path.basename(String(x))).filter(x=>cleanImages.includes(x)):cleanImages,
          imageTitles:Object.fromEntries(Object.entries(data.imageTitles||{}).filter(([k])=>cleanImages.includes(path.basename(k))).map(([k,v])=>[path.basename(k),String(v).trim().slice(0,90)])),
          sounds:cleanSounds,
          soundTitles:Object.fromEntries(Object.entries(data.soundTitles||{}).filter(([k])=>cleanSounds.includes(path.basename(k))).map(([k,v])=>[path.basename(k),String(v).trim().slice(0,90)])),
          measureReactions:{},
          measureVisibility:normalizeMeasureVisibility(data.measureVisibility),
          autoTriggers:normalizeAutoTriggers(data.autoTriggers),
          algorithmId:normalizeAlgorithmId(data.algorithmId),
          caseMode:normalizeCaseMode(data.caseMode),
          developments:cleanDevelopments,
          customDevelopments:cleanCustomDevelopments,
          eventCards:normalizeEventCards(data.eventCards),
          hiddenCoreEvents:Array.isArray(data.hiddenCoreEvents)?data.hiddenCoreEvents.filter(k=>['worse','better','critical','stabilize'].includes(k)):[],
          variants:normalizeVariants(data.variants),
          criticalActions:normalizeCriticalActions(data.criticalActions),
          sample:presetSample(data),
          opqrst:normalizeOpqrst(data.opqrst)
        };
        const upgraded=upgradePresetCompatibility(clean).preset;
        presetStore.write(id,upgraded,{createBackup:true});
        presetIntegrityIssues=presetStore.getIntegrityIssues();
        res.writeHead(200,{"Content-Type":"application/json; charset=utf-8"});
        res.end(JSON.stringify({ok:true,id,preset:upgraded}));
      } catch (err) { console.error("Preset save failed:",err); res.writeHead(400); res.end(err instanceof SyntaxError?"Bad JSON":"Fallvorlage konnte nicht gespeichert werden."); }
    });
    return;
  }





  if (req.url === "/api/trainer/quick-action" && req.method === "POST") {
    let body="";req.on("data",c=>{body+=c;if(body.length>12000)req.destroy();});req.on("end",()=>{try{
      const data=JSON.parse(body||"{}"),action=String(data.action||"");let label="";
      if(action==='marker'){label='★ Marker';logDocumentationEvent(label);state.event=label;broadcast();}
      else if(action==='hold'){cancelTransition();label='Werte halten';logDocumentationEvent(label);state.event=label;broadcast();}
      else if(action==='scenario'){
        const type=String(data.type||'standard'),ref=data.ref;
        if(type==='standard'){const result=triggerPresetDevelopment('standard',String(ref||''));label=result.label||String(ref||'Szenario');}
        else {
          const preset=presets[state.selectedPreset],cards=normalizeEventCards(preset&&preset.eventCards),idx=Number(ref);
          if(!Number.isInteger(idx)||idx<0||idx>=cards.length)throw new Error('Szenario nicht gefunden.');
          const card=cards[idx];label=card.name;
          if(/^custom:\d+$/.test(card.action))triggerPresetDevelopment('custom',null,Number(card.action.split(':')[1]));
          else if(card.action!=='none')triggerPresetDevelopment('standard',card.action);
          else {logDocumentationEvent('Ereigniskarte: '+card.name);state.event=card.name;broadcast();}
        }
      } else throw new Error('Unbekannte Aktion.');
      res.writeHead(200,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});res.end(JSON.stringify({ok:true,label,state}));
    }catch(err){res.writeHead(400,{"Content-Type":"application/json; charset=utf-8"});res.end(JSON.stringify({ok:false,error:err&&err.message?err.message:'Aktion konnte nicht ausgeführt werden.'}));}});return;
  }

  if (req.url === "/api/trainer/event-card" && req.method === "POST") {
    let body=""; req.on("data",c=>body+=c); req.on("end",()=>{try{
      const data=JSON.parse(body||"{}"); const preset=presets[state.selectedPreset];
      const cards=normalizeEventCards(preset&&preset.eventCards); const idx=Number(data.index);
      if(!Number.isInteger(idx)||idx<0||idx>=cards.length){res.writeHead(404);return res.end("Event card not found");}
      const card=cards[idx];
      if(/^custom:\d+$/.test(card.action)){triggerPresetDevelopment("custom",null,Number(card.action.split(":")[1]));}
      else if(card.action!=="none") triggerPresetDevelopment("standard",card.action);
      else { logDocumentationEvent("Ereigniskarte: "+card.name); state.event=card.name; broadcast(); }
      res.writeHead(200,{"Content-Type":"application/json; charset=utf-8"});res.end(JSON.stringify({ok:true,card}));
    }catch(err){res.writeHead(400);res.end(err&&err.message?err.message:"Bad request");}}); return;
  }
  if (req.url === "/api/checklist/triggers" && req.method === "GET") {
    const preset=presets[state.selectedPreset]||{};
    const links=normalizeMeasureReactions(preset.measureReactions);
    const outcomes=Object.fromEntries(Object.entries(links).map(([label,row])=>[label,Object.keys(row)]));
    res.writeHead(200,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
    return res.end(JSON.stringify({presetId:state.selectedPreset,labels:Object.keys(outcomes),outcomes,links}));
  }
  if (req.url === "/api/checklist/reaction" && req.method === "POST") {
    res.writeHead(410,{"Content-Type":"application/json; charset=utf-8"});
    return res.end(JSON.stringify({ok:false,error:"Maßnahmenreaktionen wurden entfernt. Automatische Trigger nutzen die Maßnahmendokumentation."}));
  }
  if (req.url === "/api/monitor/content" && req.method === "POST") {
    let body=""; req.on("data",c=>{body+=c;if(body.length>50000)req.destroy();}); req.on("end",()=>{try{
      const data=JSON.parse(body||"{}");
      if(data.clear){state.monitorContent=null;broadcast();res.writeHead(200,{"Content-Type":"application/json"});return res.end(JSON.stringify({ok:true}));}
      const kind=['image','diagnostic','info','debrief'].includes(String(data.kind||''))?String(data.kind):'info';
      const title=String(data.title||'Information').slice(0,100), bodyText=String(data.body||'').slice(0,1200), image=path.basename(String(data.image||''));
      if(kind==='image'&&(!image||!fs.existsSync(path.join(caseImagesDir,image))))throw new Error('Fallbild nicht vorhanden.');
      const selectedEvent=Math.max(0,Math.min(500,Math.trunc(Number(data.selectedEvent)||0)));
      state.monitorContent={kind,title,body:bodyText,image:kind==='image'?image:'',selectedEvent:kind==='debrief'?selectedEvent:0,updatedAt:Date.now()}; if(!['debrief','image'].includes(kind))logDocumentationEvent(`Monitor: ${title}`); broadcast();
      res.writeHead(200,{"Content-Type":"application/json; charset=utf-8"});res.end(JSON.stringify({ok:true,content:state.monitorContent}));
    }catch(err){res.writeHead(400,{"Content-Type":"application/json; charset=utf-8"});res.end(JSON.stringify({ok:false,error:'Monitorinhalt konnte nicht angezeigt werden.'}));}});return;
  }
  if (req.url === "/api/checklist/assessment" && req.method === "POST") {
    let body=""; req.on("data",c=>{body+=c;if(body.length>20000)req.destroy();}); req.on("end",()=>{try{
      const data=JSON.parse(body||"{}");
      const label=String(data.label||"").trim().slice(0,180);
      const rating=["done","ok","nok",""] .includes(String(data.rating||""))?String(data.rating||""):"";
      const roles=Array.isArray(data.roles)?[...new Set(data.roles.map(x=>String(x).toUpperCase()).filter(x=>x==="PO"||x==="GO"))]:[];
      const comment=String(data.comment||"").trim().slice(0,180);
      const append=!!data.append;
      if(!label){res.writeHead(400,{"Content-Type":"application/json; charset=utf-8"});return res.end(JSON.stringify({ok:false,error:"Checklistenpunkt fehlt."}));}
      if(!state.checklistAssessments||typeof state.checklistAssessments!=="object")state.checklistAssessments={};
      const previous=state.checklistAssessments[label]||{};
      // A measure may be documented repeatedly (e.g. O2 15 l/min, later 8 l/min).
      // Normal saves edit the latest entry. append=true creates a new timestamped timeline entry.
      const oldIndex=Number.isInteger(previous.eventRowIndex)?previous.eventRowIndex:-1;
      const validIndex=recording.active&&oldIndex>=0&&recording.rows[oldIndex]?.type==="EVENT";
      const previousCount=previous.rating?Math.max(1,Number(previous.entryCount)||1):0;
      if(!rating&&!roles.length&&!comment){
        if(validIndex){
          recording.rows.splice(oldIndex,1);
          for(const v of Object.values(state.checklistAssessments)){
            if(Number.isInteger(v.eventRowIndex)&&v.eventRowIndex>oldIndex)v.eventRowIndex--;
          }
        }
        delete state.checklistAssessments[label];
      } else {
        const assessment={rating,roles,comment,updatedAt:Date.now(),entryCount:previousCount};
        const status=rating==="done"?"DOKUMENTIERT":rating?rating.toUpperCase():"OFFEN";
        const roleText=roles.length?` [${roles.join("+")}]`:"";
        const eventLabel=`${status}: ${label}${roleText}${comment?" – Kommentar: "+comment:""}`;
        if(rating&&append&&recording.active){
          assessment.eventRowIndex=recording.rows.length;
          assessment.entryCount=previousCount+1;
          addRecordingRow("EVENT",eventLabel);
          state.event=eventLabel;
        } else if(rating&&validIndex){
          recording.rows[oldIndex].event=eventLabel; // edit latest entry, keep original timestamp
          assessment.eventRowIndex=oldIndex;
          assessment.entryCount=Math.max(1,previousCount);
        } else if(rating&&recording.active){
          assessment.eventRowIndex=recording.rows.length;
          assessment.entryCount=Math.max(1,previousCount||1);
          addRecordingRow("EVENT",eventLabel);
          state.event=eventLabel;
        } else if(validIndex){
          // Rating removed: do not leave an OFFEN timestamp in the event timeline.
          recording.rows.splice(oldIndex,1);
          for(const v of Object.values(state.checklistAssessments)){
            if(Number.isInteger(v.eventRowIndex)&&v.eventRowIndex>oldIndex)v.eventRowIndex--;
          }
        }
        state.checklistAssessments[label]=assessment;
        if(state.freeSimulationActive && (rating==='done'||rating==='ok')){
          if(!Array.isArray(state.freeDocumentationEntries))state.freeDocumentationEntries=[];
          const isMeasure=(measureCatalog.measures||[]).some(m=>String(m&&m.label||'')===label);
          if(isMeasure){
            if(append || !previous.rating){
              state.freeDocumentationEntries.push({label,comment,elapsed:Number(state.elapsed)||0,createdAt:Date.now()});
            } else {
              for(let i=state.freeDocumentationEntries.length-1;i>=0;i--){
                if(state.freeDocumentationEntries[i]&&state.freeDocumentationEntries[i].label===label){
                  state.freeDocumentationEntries[i]={...state.freeDocumentationEntries[i],comment};
                  break;
                }
              }
            }
            if(state.freeDocumentationEntries.length>300)state.freeDocumentationEntries=state.freeDocumentationEntries.slice(-300);
          }
        }
        var newlyTriggered=(rating==='done'||rating==='ok')&&automaticTriggerEngine?automaticTriggerEngine.signal('measure',{label}):[];
      }
      broadcast();
      res.writeHead(200,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
      res.end(JSON.stringify({ok:true,label,assessment:state.checklistAssessments[label]||{rating:"",roles:[],comment:""},triggered:newlyTriggered||[],state}));
    }catch(err){res.writeHead(400,{"Content-Type":"application/json; charset=utf-8"});res.end(JSON.stringify({ok:false,error:"Checkliste konnte nicht gespeichert werden."}));}}); return;
  }

  if (req.url === "/api/documentation/event" && req.method === "POST") {
    let body="";req.on("data",c=>body+=c);req.on("end",()=>{try{const data=JSON.parse(body||"{}");const label=String(data.label||"Notiz").slice(0,240);logDocumentationEvent(label);state.event=label;broadcast();res.writeHead(200,{"Content-Type":"application/json"});res.end(JSON.stringify({ok:true}));}catch{res.writeHead(400);res.end("Bad JSON");}});return;
  }

  if (req.url === "/api/override/release" && req.method === "POST") {
    let body = "";
    req.on("data", c => body += c);
    req.on("end", () => {
      try {
        const data = JSON.parse(body || "{}");
        if (data.key && VALUE_KEYS.includes(data.key)) delete state.overrides[data.key];
        if (data.all) state.overrides = {};
        broadcast();
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(state));
      } catch {
        res.writeHead(400);
        res.end("Bad JSON");
      }
    });
    return;
  }


  function markMonitorReset(){
    state.monitorContent=null;
    state.caseIntroVisible=false;
    state.monitorResetAt=Math.max(Date.now(),Number(state.monitorResetAt||0)+1);
  }

  if (req.url === "/api/free-simulation/start" && req.method === "POST") {
    if(state.freeSimulationActive){
      res.writeHead(200,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
      return res.end(JSON.stringify({ok:true,state,resumed:true}));
    }
    if(state.running || recording.active){
      res.writeHead(409,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
      return res.end(JSON.stringify({ok:false,error:"Während eines laufenden Szenarios kann die freie Simulation nicht gestartet werden."}));
    }
    state.noteSessionToken=Date.now().toString(36);
    // Optional initial values from the start overlay: validate before activating session.
    let initialFreeValues={};
    try{
      const body=await new Promise((resolve,reject)=>{let raw='';req.on('data',chunk=>{raw+=chunk;if(raw.length>12000){reject(new Error('Startdaten zu groß'));req.destroy();}});req.on('end',()=>{try{resolve(JSON.parse(raw||'{}'))}catch{reject(new Error('Ungültige Startdaten'))}});req.on('error',reject)});
      const incoming=body?.initialValues||{};
      const limits={hr:[20,260],spo2:[30,100],rr:[0,70],systolic:[30,280],diastolic:[20,190],temp:[25,43],etco2:[0,100],glucose:[10,700]};
      for(const [key,range] of Object.entries(limits))if(Object.hasOwn(incoming,key)){
        const n=Number(incoming[key]);
        if(!Number.isFinite(n)||n<range[0]||n>range[1])throw new Error('Ungültiger Startwert: '+key);
        initialFreeValues[key]=n;
      }
      if(initialFreeValues.diastolic!==undefined&&initialFreeValues.systolic!==undefined&&initialFreeValues.diastolic>=initialFreeValues.systolic)throw new Error('Ungültiger Startblutdruck.');
      if(incoming.rhythm!==undefined){
        const allowed=['sinus','svt','vt','vf','asystole','stemi','bigeminy','torsades','av1','av2mobitz1','av2mobitz2','av3'];
        if(!allowed.includes(incoming.rhythm))throw new Error('Ungültiger EKG-Rhythmus.');
        initialFreeValues.rhythm=incoming.rhythm;
      }
    }catch(err){res.writeHead(400,{'Content-Type':'application/json; charset=utf-8'});return res.end(JSON.stringify({ok:false,error:err.message||'Startwerte ungültig'}));}
    Object.assign(state,initialFreeValues);
    state.freeSimulationActive=true;
    state.freeDocumentationEnabled=false;
    state.freeDocumentationEntries=[];
    state.checklistAssessments={};
    state.elapsed=0;
    state.paused=false;
    state.selectedPreset=""; state.selectedVariant=""; state.caseName="Freie Simulation"; state.caseDescription="";
    state.caseImages=[]; state.caseIntroVisible=false; state.caseImageIndex=0; state.monitorContent=null;
    state.event="Freie Simulation"; state.activeDevelopment=null; state.transitions={}; state.quickEvent={type:"",label:"",until:0};
    state.displayMode="rs";
    state.monitorModules={hr:false,ecgWave:false,ecg4Lead:false,ecg12Lead:false,spo2:false,plethWave:false,resp:false,respWave:false,nibp:false,temp:false,etco2:false,capnoWave:false,glucose:false};
    try{
      const fresh=cleanDebriefingSession({caseName:"Freie Simulation",caseDescription:"",criticalAssessments:{},criticalMarkers:{},criticalScheme:{},criticalTemplate:"trauma",algorithmAssessments:{}});
      atomicWriteJson(debriefingSessionFile,fresh);
    }catch{}
    broadcast();
    res.writeHead(200,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
    return res.end(JSON.stringify({ok:true,state}));
  }

  if (req.url === "/api/free-simulation/pause" && req.method === "POST") {
    if(!state.freeSimulationActive){
      res.writeHead(409,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
      return res.end(JSON.stringify({ok:false,error:"Keine freie Simulation aktiv."}));
    }
    state.paused=!state.paused;
    state.event=state.paused?"Freie Simulation pausiert":"Freie Simulation fortgesetzt";
    broadcast();
    res.writeHead(200,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
    return res.end(JSON.stringify({ok:true,paused:!!state.paused,state}));
  }

  if (req.url === "/api/free-simulation/documentation" && req.method === "POST") {
    let body=""; req.on("data",c=>{body+=c;if(body.length>5000)req.destroy();}); req.on("end",()=>{try{
      const data=JSON.parse(body||"{}");
      if(!state.freeSimulationActive)throw new Error("Freie Simulation ist nicht aktiv.");
      state.freeDocumentationEnabled=!!data.enabled;
      broadcast();
      res.writeHead(200,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
      res.end(JSON.stringify({ok:true,enabled:state.freeDocumentationEnabled,state}));
    }catch(err){res.writeHead(400,{"Content-Type":"application/json; charset=utf-8"});res.end(JSON.stringify({ok:false,error:err.message||"Dokumentation konnte nicht umgeschaltet werden."}));}}); return;
  }

  if (req.url === "/api/free-simulation/end" && req.method === "POST") {
    state.freeSimulationActive=false; state.freeDocumentationEnabled=false; state.freeDocumentationEntries=[]; state.paused=false; state.transitions={}; state.activeDevelopment=null;
    markMonitorReset();
    applyPreset("normal");
    state.freeSimulationActive=false; state.freeDocumentationEnabled=false; state.running=false; state.paused=false; state.debriefRequestedAt=0; state.monitorContent=null; state.caseIntroVisible=false; state.event="";
    broadcast();
    res.writeHead(200,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
    return res.end(JSON.stringify({ok:true,state}));
  }

  if (req.url === "/api/manual-vital" && req.method === "POST") {
    let body=""; req.on("data",c=>{body+=c;if(body.length>12000)req.destroy();}); req.on("end",()=>{try{
      const data=JSON.parse(body||"{}"), key=String(data.key||""), seconds=Math.max(0,Math.min(3600,Number(data.seconds)||0));
      if(data.requestId&&seenRemoteAction(data.requestId)){res.writeHead(200,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});return res.end(JSON.stringify({ok:true,state,label:'Wertänderung bereits übernommen.'}));}
      const limits={hr:[0,300],spo2:[0,100],rr:[0,100],systolic:[0,300],diastolic:[0,200],temp:[20,45],etco2:[0,20],glucose:[0,1000]};
      const names={hr:'HF',spo2:'SpO₂',rr:'AF',bp:'RR',temp:'Temp',etco2:'EtCO₂',glucose:'BZ'};
      function clean(k,v){v=Number(v);if(!Number.isFinite(v))throw new Error('Ungültiger Wert.');const lim=limits[k];return lim?(k==='systolic'||k==='diastolic'?Math.round(Math.max(lim[0],Math.min(lim[1],v))/5)*5:Math.max(lim[0],Math.min(lim[1],v))):v;}
      const updates=[];
      if(key==='bp'){updates.push(['systolic',clean('systolic',data.primary)]);updates.push(['diastolic',clean('diastolic',data.secondary)]);} else if(['hr','spo2','rr','temp','etco2','glucose'].includes(key)){updates.push([key,clean(key,data.primary)]);} else throw new Error('Unbekannter Vitalparameter.');
      for(const [k,v] of updates){if(seconds>0)startTransition(k,v,seconds,{broadcastNow:false});else{if(state.transitions[k])delete state.transitions[k];state[k]=v;state.overrides[k]=v;}}
      const valueText=key==='bp'?`${Math.round(updates[0][1])}/${Math.round(updates[1][1])}`:String(updates[0][1]);
      const label=`Wertänderung: ${names[key]||key} → ${valueText}${seconds>0?' über '+seconds+' s':' direkt'}`;
      logDocumentationEvent(label); state.event=label; broadcast();
      res.writeHead(200,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});res.end(JSON.stringify({ok:true,state,label}));
    }catch(err){res.writeHead(400,{"Content-Type":"application/json; charset=utf-8"});res.end(JSON.stringify({ok:false,error:err&&err.message?err.message:'Wertänderung konnte nicht übernommen werden.'}));}});return;
  }

  if (req.url === "/api/transition" && req.method === "POST") {
    let body = "";
    req.on("data", c => body += c);
    req.on("end", () => {
      try {
        const data = JSON.parse(body);
        startTransition(data.key, data.target, data.seconds);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(state));
      } catch {
        res.writeHead(400);
        res.end("Bad JSON");
      }
    });
    return;
  }

  if (req.url === "/api/transition/cancel" && req.method === "POST") {
    let body = "";
    req.on("data", c => body += c);
    req.on("end", () => {
      try {
        const data = body ? JSON.parse(body) : {};
        cancelTransition(data.key);
        if(data.log){logDocumentationEvent("Werte halten");state.event="Werte halten";broadcast();}
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ok:true,state}));
      } catch {
        res.writeHead(400);
        res.end("Bad JSON");
      }
    });
    return;
  }



  if (req.url === "/api/session/reset" && req.method === "POST") {
    let body = "";
    req.on("data", c => body += c);
    req.on("end", () => {
      try {
        const data = body ? JSON.parse(body) : {};
        const presetId = resetTrainingSession(String(data.presetId || state.selectedPreset || "normal"));
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok:true, presetId, state:{...state}, recordingActive:false }));
      } catch (e) {
        res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
        res.end(e.message || "Reset failed");
      }
    });
    return;
  }


  if (req.url === "/api/training/pause" && req.method === "POST") {
    if(!state.running){ res.writeHead(409,{"Content-Type":"application/json; charset=utf-8"}); res.end(JSON.stringify({ok:false,error:"Kein Training aktiv."})); return; }
    state.paused = !state.paused;
    logDocumentationEvent(state.paused ? "Simulation pausiert" : "Simulation fortgesetzt");
    broadcast();
    res.writeHead(200,{"Content-Type":"application/json; charset=utf-8"});
    res.end(JSON.stringify({ok:true,paused:!!state.paused,state:{...state}}));
    return;
  }

  if (req.url === "/api/training/leave" && req.method === "POST") {
    // Navigation away is not a debriefing action. Preserve the last complete running session BEFORE reset,
    // so "Sitzung wiederherstellen" can rebuild the entire remote UI (images, documentation, measures, etc.).
    if(state.running&&sessionAutosaveActive){persistSessionAutosave(true);sessionAutosaveActive=false;}
    state.running = false;
    state.paused = false;
    state.transitions = {};
    state.activeDevelopment = null;
    state.canUndoDevelopment = false;
    state.debriefRequestedAt = 0;
    state.caseIntroVisible = false;
    state.monitorContent = null;
    const filename = stopRecording();
    // Beim Verlassen von Fallbibliothek/Startseite den Patientenmonitor in einen neutralen Standardzustand setzen.
    // Reset-Signal VOR applyPreset setzen: dadurch enthält bereits der erste Normalzustand-Broadcast den neuen Token.
    // Debriefing wird ausschließlich über /api/training/end ausgelöst.
    markMonitorReset();
    applyPreset("normal");
    state.running = false;
    state.paused = false;
    state.debriefRequestedAt = 0;
    state.caseIntroVisible = false;
    state.monitorContent = null;
    // Zweiter Broadcast sichert den neutralen Zustand auch für Clients, die während des Preset-Wechsels reconnecten.
    broadcast();
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ok:true,running:false,active:false,filename,debrief:false}));
    return;
  }

  if (req.url === "/api/training/end" && req.method === "POST") {
    state.running = false;
    state.paused = false;
    state.transitions = {};
    state.activeDevelopment = null;
    state.canUndoDevelopment = false;
    state.debriefRequestedAt = Date.now();
    state.caseIntroVisible = false;
    state.monitorContent = null; // Monitor erst auf Wunsch im Debriefing aktivieren.
    const filename = stopRecording();
    persistSessionAutosave(true);
    broadcast();
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({
      ok: true,
      running: false,
      active: false,
      filename,
      redirect: "/debriefing?from=remote"
    }));
    return;
  }

  if (req.url === "/api/recording/start" && req.method === "POST") {
    try {
      const prior=readDebriefingSessionSafe();
      const sameCase=!prior.caseName||!state.caseName||prior.caseName===state.caseName;
      const fresh=sameCase?{...prior,attributions:{},reflections:[],learningPoints:[],summary:'',guided:{},criticalAssessments:{},criticalMarkers:{},criticalScheme:{},criticalTemplate:'',algorithmAssessments:{}}:{caseName:state.caseName||'',caseDescription:state.caseDescription||''};
      atomicWriteJson(debriefingSessionFile,cleanDebriefingSession(fresh));
    } catch {}
    state.debriefRequestedAt = 0;
    state.monitorContent = null;
    state.paused = false;
    state.cprRoscActive = false;
    state.cprRoscAt = null;
    if(normalizeCaseMode(presets[state.selectedPreset]?.caseMode)==="algorithm"){
      state.monitorModules=Object.fromEntries(Object.keys(state.monitorModules).map(k=>[k,false]));
    }
    startRecording();
    broadcast();
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ ok: true, active: true, intervalSeconds: recording.intervalSeconds }));
    return;
  }

  if (req.url === "/api/recording/stop" && req.method === "POST") {
    state.running = false;
    state.paused = false;
    state.debriefRequestedAt = Date.now();
    state.caseIntroVisible = false;
    state.monitorContent = null; // Monitor erst auf Wunsch im Debriefing aktivieren.
    const filename = stopRecording();
    persistSessionAutosave(true);
    broadcast();
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({
      ok: true,
      active: false,
      filename,
      downloadUrl: filename
        ? "/api/recording/download?file=" + encodeURIComponent(filename)
        : ""
    }));
    return;
  }


  if (req.url === "/api/recording/analysis" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(buildRecordingAnalysis()));
    return;
  }

  if (req.url === "/api/recording/status" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({
      active: recording.active,
      intervalSeconds: recording.intervalSeconds,
      latestFile: recording.latestFile,
      downloadUrl: recording.latestFile
        ? "/api/recording/download?file=" + encodeURIComponent(recording.latestFile)
        : ""
    }));
    return;
  }

  if (req.url.startsWith("/api/recording/download?") && req.method === "GET") {
    try {
      const u = new URL(req.url, "http://localhost");
      const filename = path.basename(u.searchParams.get("file") || "");
      const fullPath = path.join(recordingsDir, filename);

      if (!filename || !fs.existsSync(fullPath)) {
        res.writeHead(404);
        res.end("Recording not found");
        return;
      }

      res.writeHead(200, {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="' + filename + '"',
        "Cache-Control": "no-store"
      });
      fs.createReadStream(fullPath).pipe(res);
    } catch {
      res.writeHead(400);
      res.end("Bad request");
    }
    return;
  }

  if (req.url === "/api/documentation-event" && req.method === "POST") {
    let body = "";
    req.on("data", chunk => body += chunk);
    req.on("end", () => {
      try {
        const data = JSON.parse(body || "{}");
        logDocumentationEvent(data.label);
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: true }));
      } catch {
        res.writeHead(400);
        res.end("Bad JSON");
      }
    });
    return;
  }

  if (req.url === "/api/quick-event" && req.method === "POST") {
    let body = "";
    req.on("data", c => body += c);
    req.on("end", () => {
      try {
        const data = JSON.parse(body || "{}");
        triggerQuickEvent(data.type);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(state));
      } catch {
        res.writeHead(400);
        res.end("Bad JSON");
      }
    });
    return;
  }

  if (req.url === "/api/development/apply" && req.method === "POST") {
    let body = "";
    req.on("data", c => body += c);
    req.on("end", () => {
      try {
        const data = JSON.parse(body || "{}");
        applyDevelopmentConfig(data.config, data.label, "");
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok:true }));
      } catch (err) {
        noteServerError(err);
        res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
        res.end(err && err.message ? err.message : "Fallentwicklung konnte nicht ausgelöst werden.");
      }
    });
    return;
  }

  if (req.url === "/api/development/undo" && req.method === "POST") {
    try {
      const result = restoreLastDevelopmentSnapshot();
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(result));
    } catch (err) {
      res.writeHead(409, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(err && err.message ? err.message : "Keine Änderung zum Rückgängigmachen vorhanden.");
    }
    return;
  }

  if (req.url === "/api/development/trigger" && req.method === "POST") {
    let body = "";
    req.on("data", c => body += c);
    req.on("end", () => {
      try {
        const data = JSON.parse(body || "{}");
        const result = triggerPresetDevelopment(
          String(data.type || "standard"),
          String(data.kind || ""),
          data.index
        );
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify(result));
      } catch (err) {
        res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
        res.end(err && err.message ? err.message : "Fallentwicklung konnte nicht ausgelöst werden.");
      }
    });
    return;
  }

  if (req.url === "/api/rhythm" && req.method === "POST") {
    let body = "";
    req.on("data", c => body += c);
    req.on("end", () => {
      try {
        const data = JSON.parse(body || "{}");
        setRhythm(data.rhythm);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(state));
      } catch {
        res.writeHead(400);
        res.end("Bad JSON");
      }
    });
    return;
  }


  if (req.url.startsWith("/api/scenario?") && req.method === "GET") {
    try {
      const u = new URL(req.url, "http://localhost");
      const id = u.searchParams.get("id");
      if (!id || !scenarios[id]) {
        res.writeHead(404);
        res.end("Scenario not found");
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ id, ...scenarios[id] }));
    } catch {
      res.writeHead(400);
      res.end("Bad request");
    }
    return;
  }

  if (req.url === "/api/scenario/save" && req.method === "POST") {
    let body = "";
    req.on("data", c => body += c);
    req.on("end", () => {
      try {
        const data = JSON.parse(body || "{}");
        const id = String(data.id || "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "-");
        if (!id || !data.name || !Array.isArray(data.timeline) || !data.timeline.length) {
          res.writeHead(400);
          res.end("Invalid scenario");
          return;
        }

        const allowedKeys = ["t","hr","spo2","rr","systolic","diastolic","temp","etco2","glucose"];
        const timeline = data.timeline.map(row => {
          const out = {};
          for (const key of allowedKeys) {
            const num = Number(row[key]);
            if (!Number.isFinite(num)) throw new Error("Invalid number");
            out[key] = num;
          }
          return out;
        }).sort((a,b) => a.t-b.t);

        const clean = {
          name: String(data.name).slice(0,80),
          description: String(data.description || "").slice(0,240),
          timeline,
          events: Array.isArray(data.events) ? data.events : []
        };

        scenarios[id] = clean;
        fs.writeFileSync(
          path.join(scenariosDir, id + ".json"),
          JSON.stringify(clean, null, 2),
          "utf8"
        );

        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: true, id }));
      } catch (e) {
        res.writeHead(400);
        res.end("Scenario could not be saved");
      }
    });
    return;
  }

  if (req.url === "/api/state" && req.method === "POST") {
    let body = "";
    req.on("data", c => body += c);
    req.on("end", () => {
      try {
        const patch = JSON.parse(body);

        if (patch.scenario) {
          resetScenario(patch.scenario);
        } else {
          const allowed = [
            "hr","spo2","rr","systolic","diastolic","temp","etco2","glucose",
            "running","speed","alarmsEnabled","alarmMuted","event","displayMode"
          ];
          for (const key of allowed) {
            if (key in patch) {
              state[key] = patch[key];
              if (VALUE_KEYS.includes(key)) {
                if (state.transitions[key]) delete state.transitions[key];
                state.overrides[key] = Number(patch[key]);
              }
            }
          }

          if (patch.monitorModules && typeof patch.monitorModules === "object") {
            const cprPreset=presets[state.selectedPreset];
            const locked=normalizeCaseMode(cprPreset?.caseMode)==="algorithm" && state.running && !state.cprRoscActive;
            state.monitorModules = locked ? Object.fromEntries(Object.keys(state.monitorModules).map(k=>[k,false])) : {
              ...state.monitorModules,
              ...patch.monitorModules
            };
          }

          broadcast();
        }

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(state));
      } catch {
        res.writeHead(400);
        res.end("Bad JSON");
      }
    });
    return;
  }

  if (handleStaticRoutes(req,res)) return;
  serve(res, (req.url.split("?")[0].slice(1)) || "index.html");
}).listen(PORT, process.env.VITASIM_BIND_HOST || "0.0.0.0", () => {
  console.log(`Vital Sim Advanced läuft auf http://localhost:${PORT}`);
});
