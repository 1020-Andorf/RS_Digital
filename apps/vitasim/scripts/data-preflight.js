"use strict";
const fs=require("fs"),path=require("path");
const root=path.resolve(__dirname,"..");
const data=path.join(root,"data");
let errors=[],warnings=[];
const err=m=>errors.push(m), warn=m=>warnings.push(m);
function readJson(file){try{return JSON.parse(fs.readFileSync(file,"utf8"))}catch(e){err(`${path.relative(root,file)}: ${e.message}`);return null}}
function exists(rel){return fs.existsSync(path.join(root,rel))}
for(const rel of ["app/server.js","app/public/remote.html","app/public/library.html","app/public/debriefing.html","app/public/js/pages/remote.js","app/public/js/pages/library.js","app/public/js/pages/debriefing.js","app/public/js/core/utils.js","app/public/js/core/api.js","app/public/js/core/store.js"]){if(!exists(rel))err(`Essentielle Datei fehlt: ${rel}`)}
for(const f of ["measures.json","assessment-catalog.json","algorithms.json","abcde.json","skilltraining.json","debriefing.json","differential.json"]){if(fs.existsSync(path.join(data,f)))readJson(path.join(data,f));else err(`Daten-Datei fehlt: data/${f}`)}
const measures=readJson(path.join(data,"measures.json"));if(measures){if(!Array.isArray(measures.groups)||!Array.isArray(measures.measures))err("measures.json: groups/measures müssen Arrays sein");}
const assessment=readJson(path.join(data,"assessment-catalog.json"));if(assessment&&!Array.isArray(assessment.actions))err("assessment-catalog.json: actions fehlt");
const algorithms=readJson(path.join(data,"algorithms.json"));const algoIds=new Set((algorithms?.paths||[]).map(x=>String(x.id||"")));
const presetsDir=path.join(data,"presets");const imageDir=path.join(data,"case-images"),soundDir=path.join(data,"case-sounds");
if(fs.existsSync(presetsDir))for(const name of fs.readdirSync(presetsDir).filter(x=>x.endsWith(".json"))){const p=readJson(path.join(presetsDir,name));if(!p)continue;if(!p.name)warn(`${name}: kein name`);const vals=p.values||{};for(const k of ["hr","spo2","rr","systolic","diastolic"]){if(!(k in vals))warn(`${name}: Vitalwert ${k} fehlt (Fallback zulässig)`)}const mode=String(p.caseMode||"scenario");if(!["scenario","algorithm"].includes(mode))warn(`${name}: unbekannter caseMode ${mode}`);if(mode==="algorithm"&&p.algorithmId&&!algoIds.has(String(p.algorithmId)))err(`${name}: Algorithmus ${p.algorithmId} existiert nicht`);for(const img of [...(Array.isArray(p.images)?p.images:[]),...(Array.isArray(p.introImages)?p.introImages:[]),...(Array.isArray(p.monitorImages)?p.monitorImages:[])]){if(img&&!fs.existsSync(path.join(imageDir,path.basename(img))))warn(`${name}: Bild fehlt: ${img}`)}for(const snd of (Array.isArray(p.sounds)?p.sounds:[])){if(snd&&!fs.existsSync(path.join(soundDir,path.basename(snd))))warn(`${name}: Sound fehlt: ${snd}`)}if(p.measureVisibility!=null&&!Array.isArray(p.measureVisibility)&&typeof p.measureVisibility!=="object")warn(`${name}: ungewöhnliches measureVisibility-Format`);}
else err("data/presets fehlt");
if(errors.length){console.error("VitaSim data preflight: FAIL");for(const x of errors)console.error("ERROR:",x);for(const x of warnings)console.warn("WARN:",x);process.exit(1)}
console.log(`VitaSim data preflight: OK (${warnings.length} Warnung(en))`);for(const x of warnings)console.warn("WARN:",x);
