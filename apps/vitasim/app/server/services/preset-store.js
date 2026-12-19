"use strict";
const fs=require("fs");
const path=require("path");

function createPresetStore(options){
  const {
    presetsDir,backupsDir,atomicWriteJson,upgradePreset,upgradeBundled,
    validatePreset,noteError
  }=options;
  fs.mkdirSync(presetsDir,{recursive:true});
  fs.mkdirSync(backupsDir,{recursive:true});
  const presets={};
  let integrityIssues=[];

  function backup(id){
    const source=path.join(presetsDir,id+".json");
    if(!fs.existsSync(source))return;
    const stamp=new Date().toISOString().replace(/[:.]/g,"-");
    fs.copyFileSync(source,path.join(backupsDir,id+"-"+stamp+".json"));
    const files=fs.readdirSync(backupsDir).filter(n=>n.startsWith(id+"-")&&n.endsWith(".json")).sort().reverse();
    for(const old of files.slice(10)){try{fs.unlinkSync(path.join(backupsDir,old));}catch{}}
  }

  function reload(){
    integrityIssues=[];
    for(const key of Object.keys(presets))delete presets[key];
    for(const file of fs.readdirSync(presetsDir)){
      if(!file.endsWith(".json"))continue;
      try{
        const key=path.basename(file,".json");
        const parsed=JSON.parse(fs.readFileSync(path.join(presetsDir,file),"utf8"));
        const upgraded=upgradePreset(parsed);
        const bundled=upgradeBundled(key,upgraded.preset);
        presets[key]=bundled.preset;
        if(upgraded.changed||bundled.changed){
          try{atomicWriteJson(path.join(presetsDir,file),bundled.preset);}
          catch(err){noteError("Preset-Migration konnte nicht gespeichert werden: "+file+" – "+err.message);}
        }
        integrityIssues.push(...validatePreset(key,bundled.preset));
      }catch(err){
        const msg="Preset konnte nicht geladen werden: "+file+" – "+err.message;
        integrityIssues.push(msg);noteError(msg);
      }
    }
    return presets;
  }

  function write(id,preset,{createBackup=false}={}){
    if(createBackup)backup(id);
    presets[id]=preset;
    atomicWriteJson(path.join(presetsDir,id+".json"),preset);
    integrityIssues=integrityIssues.filter(x=>!String(x).startsWith(id+":"));
    integrityIssues.push(...validatePreset(id,preset));
    return preset;
  }

  function remove(id,{createBackup=true}={}){
    const existing=presets[id];
    if(!existing)return null;
    if(createBackup)backup(id);
    delete presets[id];
    const file=path.join(presetsDir,id+".json");
    if(fs.existsSync(file))fs.unlinkSync(file);
    integrityIssues=integrityIssues.filter(x=>!String(x).startsWith(id+":"));
    return existing;
  }

  function getIntegrityIssues(){return [...integrityIssues];}
  function setIntegrityIssues(items){integrityIssues=Array.isArray(items)?[...items]:[];}

  return {presets,reload,write,remove,backup,getIntegrityIssues,setIntegrityIssues};
}
module.exports={createPresetStore};
