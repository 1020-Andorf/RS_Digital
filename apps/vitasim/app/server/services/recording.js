"use strict";
const fs=require("fs");
const path=require("path");

function createRecordingService(options){
  const {recordingsDir,getState,broadcast,persistAutosave,noteError}=options;
  fs.mkdirSync(recordingsDir,{recursive:true});
  const RETENTION_DAYS=60;
  const recording={active:false,startedAt:0,rows:[],lastSnapshotElapsed:-999,intervalSeconds:5,latestFile:"",modulesUsed:{}};

  function cleanupOldRecordings(){
    const cutoff=Date.now()-RETENTION_DAYS*86400000;let removed=0;
    try{
      for(const name of fs.readdirSync(recordingsDir)){
        const filePath=path.join(recordingsDir,name);let stat;
        try{stat=fs.statSync(filePath);}catch{continue;}
        if(!stat.isFile()||stat.mtimeMs>=cutoff)continue;
        try{fs.unlinkSync(filePath);removed++;}catch(err){noteError("Alte Aufzeichnung konnte nicht gelöscht werden: "+name+" – "+err.message);}
      }
      if(removed)console.log("[Vital Sim] Alte Aufzeichnungen gelöscht:",removed);
    }catch(err){noteError("Bereinigung der Aufzeichnungen fehlgeschlagen: "+err.message);}
    return removed;
  }

  function trackVisibleModules(){
    const state=getState(),modules=state.monitorModules||{};
    for(const [key,visible] of Object.entries(modules))if(visible)recording.modulesUsed[key]=true;
  }
  function currentMap(state){return Math.round((Number(state.systolic)+2*Number(state.diastolic))/3);}
  function makeRow(type,eventText){
    const state=getState();
    return {elapsed_s:Number(state.elapsed||0).toFixed(1),clock_iso:new Date().toISOString(),type:type||"VITALS",event:eventText||"",scenario:state.scenario||"",rhythm:state.rhythm||"sinus",hr_bpm:Number(state.hr).toFixed(0),spo2_pct:Number(state.spo2).toFixed(0),rr_min:Number(state.rr).toFixed(0),systolic_mmhg:Number(state.systolic).toFixed(0),diastolic_mmhg:Number(state.diastolic).toFixed(0),map_mmhg:currentMap(state),temp_c:Number(state.temp).toFixed(1),etco2_kpa:Number(state.etco2).toFixed(1),glucose_mgdl:Number(state.glucose).toFixed(0)};
  }
  function addRow(type,eventText){if(recording.active)recording.rows.push(makeRow(type,eventText));}
  function csvEscape(value){const s=String(value==null?"":value);return /[",;\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;}

  function start(){
    const state=getState();
    state.elapsed=0;state.transitions={};state.event="";state.quickEvent={type:"",label:"",until:0};
    state.overrides={hr:Number(state.hr),spo2:Number(state.spo2),rr:Number(state.rr),systolic:Number(state.systolic),diastolic:Number(state.diastolic),temp:Number(state.temp),etco2:Number(state.etco2),glucose:Number(state.glucose)};
    state.caseIntroVisible=false;state.running=true;
    recording.active=true;recording.startedAt=Date.now();recording.rows=[];recording.lastSnapshotElapsed=0;recording.latestFile="";recording.modulesUsed={};
    trackVisibleModules();addRow("START","Simulation gestartet"+(state.caseName?" – "+state.caseName:""));
    if(persistAutosave)persistAutosave(true);if(broadcast)broadcast();
  }

  function buildAnalysis(){
    const state=getState();
    const vitals=recording.rows.filter(row=>row.type==="START"||row.type==="VITALS"||row.type==="END").map(row=>({t:Number(row.elapsed_s),hr:Number(row.hr_bpm),spo2:Number(row.spo2_pct),systolic:Number(row.systolic_mmhg),diastolic:Number(row.diastolic_mmhg),map:Number(row.map_mmhg),etco2:Number(row.etco2_kpa)}));
    const events=recording.rows.filter(row=>row.type==="EVENT").map(row=>({t:Number(row.elapsed_s),label:String(row.event||"")}));
    const rhythms=[];for(const row of recording.rows){if(!["START","VITALS","RHYTHM","END"].includes(row.type))continue;const rhythm=String(row.rhythm||"sinus");if(!rhythms.length||rhythms[rhythms.length-1].rhythm!==rhythm)rhythms.push({t:Number(row.elapsed_s),rhythm});}
    const used=recording.modulesUsed||{},firstClock=recording.rows.length?String(recording.rows[0].clock_iso||""):"",lastClock=recording.rows.length?String(recording.rows[recording.rows.length-1].clock_iso||""):"";
    return {duration:Number(state.elapsed||0),startedAt:firstClock,endedAt:lastClock,intervalSeconds:recording.intervalSeconds,vitals,events,rhythms,included:{hr:!!used.hr,spo2:!!used.spo2,bp:!!used.nibp,etco2:!!used.etco2||!!used.capnoWave,rhythm:!!used.ecgWave||!!used.ecg4Lead||!!used.ecg12Lead,events:true}};
  }

  function stop(){
    const state=getState();if(recording.active)addRow("END","Simulation beendet");state.running=false;
    if(!recording.active){if(broadcast)broadcast();return recording.latestFile;}
    recording.active=false;
    const columns=["elapsed_s","clock_iso","type","event","scenario","rhythm","hr_bpm","spo2_pct","rr_min","systolic_mmhg","diastolic_mmhg","map_mmhg","temp_c","etco2_kpa","glucose_mgdl"];
    const lines=[columns.join(";")];for(const row of recording.rows)lines.push(columns.map(key=>csvEscape(row[key])).join(";"));
    const stamp=new Date(recording.startedAt||Date.now()).toISOString().replace(/[:.]/g,"-");const filename="vital-sim-recording-"+stamp+".csv";
    fs.writeFileSync(path.join(recordingsDir,filename),"\uFEFF"+lines.join("\r\n"),"utf8");recording.latestFile=filename;if(broadcast)broadcast();return filename;
  }

  function reset({deleteLatest=true}={}){
    if(deleteLatest&&recording.latestFile){try{const full=path.join(recordingsDir,path.basename(recording.latestFile));if(fs.existsSync(full))fs.unlinkSync(full);}catch{}}
    recording.active=false;recording.startedAt=0;recording.rows=[];recording.lastSnapshotElapsed=0;recording.latestFile="";recording.modulesUsed={};
  }
  function serialize(){return {active:!!recording.active,startedAt:Number(recording.startedAt)||0,rows:JSON.parse(JSON.stringify(recording.rows||[])),lastSnapshotElapsed:Number(recording.lastSnapshotElapsed)||0,latestFile:String(recording.latestFile||""),modulesUsed:JSON.parse(JSON.stringify(recording.modulesUsed||{})),intervalSeconds:Number(recording.intervalSeconds)||5};}
  function restore(src){if(!src||typeof src!=="object")return;recording.active=!!src.active;recording.startedAt=Number(src.startedAt)||Date.now();recording.rows=Array.isArray(src.rows)?src.rows:[];recording.lastSnapshotElapsed=Number(src.lastSnapshotElapsed)||0;recording.latestFile=String(src.latestFile||"");recording.modulesUsed=src.modulesUsed&&typeof src.modulesUsed==="object"?src.modulesUsed:{};recording.intervalSeconds=Number(src.intervalSeconds)||recording.intervalSeconds;}

  cleanupOldRecordings();const cleanupTimer=setInterval(cleanupOldRecordings,86400000);if(cleanupTimer.unref)cleanupTimer.unref();
  return {recording,RETENTION_DAYS,cleanupOldRecordings,trackVisibleModules,makeRow,addRow,start,buildAnalysis,stop,reset,serialize,restore};
}
module.exports={createRecordingService};
