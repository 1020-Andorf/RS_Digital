"use strict";
const fs=require("fs");
const path=require("path");
function now(){return Date.now()}
const ASSIGNABLE=new Set(["monitor","evaluation","notes"]);
function createBrowserDeviceHub({filePath,offlineMs=8500}){
  let data={version:5,activeProfile:"simroom",controllerDeviceId:"",devices:{}};
  const commands=new Map();
  function save(){fs.mkdirSync(path.dirname(filePath),{recursive:true});const tmp=filePath+".tmp";fs.writeFileSync(tmp,JSON.stringify(data,null,2));fs.renameSync(tmp,filePath)}
  function normalizeRole(d){
    let role=String(d.role||"");
    const roles=Array.isArray(d.roles)?d.roles:[];
    if(!ASSIGNABLE.has(role)){
      if(roles.includes("monitor"))role="monitor";
      else if(roles.includes("instructor-evaluation"))role="evaluation";
      else role="";
    }
    return role;
  }
  function load(){
    try{
      const raw=JSON.parse(fs.readFileSync(filePath,"utf8"));
      data={...data,...raw,version:5,devices:raw&&typeof raw.devices==="object"?raw.devices:{}};
      data.controllerDeviceId=String(raw?.controllerDeviceId||raw?.masterDeviceId||"");
      for(const [id,d] of Object.entries(data.devices)){
        d.role=normalizeRole(d);
        d.monitorMode=["rs","nfs","images"].includes(d.monitorMode)?d.monitorMode:"rs";
        d.approved=!!d.role;
        d.assignmentPrompted=!!d.assignmentPrompted;
        d.detached=!!d.detached;
        if((Array.isArray(d.roles)?d.roles:[]).some(r=>r==="instructor-combined"||r==="instructor-control")&&!data.controllerDeviceId)data.controllerDeviceId=id;
        delete d.roles;
      }
      if(!data.devices[data.controllerDeviceId])data.controllerDeviceId="";
    }catch{}
    save();
  }
  load();
  function isOnline(d){return !!d&&!d.detached&&now()-Number(d.lastSeen||0)<offlineMs}
  function evaluatorOnline(exclude=""){return Object.entries(data.devices).some(([id,d])=>id!==exclude&&d.role==="evaluation"&&isOnline(d))}
  function monitorModeOwner(mode,exclude=""){return Object.entries(data.devices).find(([id,d])=>id!==exclude&&!d.detached&&d.role==="monitor"&&d.monitorMode===mode)?.[0]||""}
  function monitorModes(exclude=""){const all=["rs","nfs","images"];const used=all.filter(m=>!!monitorModeOwner(m,exclude));return {used,available:all.filter(m=>!used.includes(m))}}
  function publicDevice(id,d){
    const isController=id===data.controllerDeviceId;
    const roles=isController?[evaluatorOnline()?"instructor-control":"instructor-combined"]:d.role==="evaluation"?["instructor-evaluation"]:d.role==="monitor"?["monitor"]:[];
    return {id,name:d.name||("Gerät "+id.slice(-4)),role:isController?"controller":d.role||"",roles,monitorMode:d.monitorMode||"rs",approved:isController||!!d.role,online:isOnline(d),lastSeen:Number(d.lastSeen||0),path:d.path||"",userAgent:d.userAgent||"",isMaster:isController,isController,assignmentPrompted:!!d.assignmentPrompted,detached:!!d.detached};
  }
  function canManageId(id){return !!id&&id===data.controllerDeviceId&&!!data.devices[id]&&!data.devices[id].detached}
  function setController(id){
    const d=data.devices[id];if(!d||d.detached)throw new Error("Gerät nicht verfügbar.");
    const oldId=data.controllerDeviceId;
    if(oldId&&oldId!==id&&data.devices[oldId]){
      const old=data.devices[oldId];old.role="";old.approved=false;old.assignmentPrompted=true;
      commands.set(oldId,{seq:now(),type:"navigate",role:"",path:"/",payload:{reason:"controller-changed"}});
    }
    // A controller cannot simultaneously be evaluator/monitor.
    d.role="";d.approved=true;d.assignmentPrompted=true;d.detached=false;d.lastSeen=now();
    data.controllerDeviceId=id;commands.delete(id);save();
  }
  function register(input={}){
    const id=String(input.id||"").slice(0,80);if(!id)throw new Error("Geräte-ID fehlt.");
    const old=data.devices[id];
    if(!old){
      data.devices[id]={id,name:String(input.name||("Gerät "+id.slice(-4))).slice(0,80),userAgent:String(input.userAgent||"").slice(0,220),path:String(input.path||"/").slice(0,160),lastSeen:now(),role:"",monitorMode:"rs",approved:false,assignmentPrompted:false,detached:false};
      if(!data.controllerDeviceId)setController(id);else save();
    }else{
      // Name is server-owned after first registration, so a stale browser name cannot overwrite a rename.
      old.userAgent=String(input.userAgent||old.userAgent||"").slice(0,220);old.path=String(input.path||old.path||"/").slice(0,160);old.lastSeen=now();
      save();
    }
    return status(id);
  }
  function status(id){
    const d=data.devices[id]||null;
    const visible=Object.entries(data.devices).filter(([,x])=>!x.detached).map(([k,x])=>publicDevice(k,x));
    const manager=canManageId(id);
    const pending=manager?visible.filter(x=>x.id!==id&&!x.approved&&!x.assignmentPrompted&&x.online):[];
    const mm=monitorModes("");
    return {ok:true,device:d?publicDevice(id,d):null,roomMaster:true,roomMasterName:"Raspberry Pi",controllerDeviceId:data.controllerDeviceId,masterDeviceId:data.controllerDeviceId,controllerOnline:!!data.devices[data.controllerDeviceId]&&isOnline(data.devices[data.controllerDeviceId]),masterOnline:!!data.devices[data.controllerDeviceId]&&isOnline(data.devices[data.controllerDeviceId]),isMaster:manager,isController:manager,canManage:manager,activeProfile:"simroom",onlineCount:visible.filter(x=>x.online).length,monitorConnected:visible.some(x=>x.role==="monitor"&&x.online),evaluatorConnected:visible.some(x=>x.role==="evaluation"&&x.online),usedMonitorModes:mm.used,availableMonitorModes:mm.available,devices:manager?visible:undefined,pending,command:commands.get(id)||null};
  }
  function pair(id){const d=data.devices[id];if(!d)throw new Error("Gerät zuerst öffnen.");d.detached=false;d.assignmentPrompted=false;d.lastSeen=now();save();return status(id)}
  function selfRole(){throw new Error("Geräte werden am Steuergerät zugewiesen.")}
  function requireManager(id){if(!canManageId(id))throw new Error("Nur das aktuelle Steuergerät darf diese Aktion ausführen.")}
  function clearSameRole(role,targetId){
    if(role!=="evaluation")return;
    for(const [id,d] of Object.entries(data.devices))if(id!==targetId&&d.role==="evaluation"){d.role="";d.approved=false;d.assignmentPrompted=true;commands.set(id,{seq:now(),type:"navigate",role:"",path:"/",payload:{reason:"role-changed"}})}
  }
  function assign(actorId,targetId,{roles,role,name,monitorMode}={}){
    requireManager(actorId);if(targetId===actorId)throw new Error("Das Steuergerät wird separat verwaltet.");
    const d=data.devices[targetId];if(!d||d.detached)throw new Error("Gerät nicht gefunden.");
    if(name!==undefined&&String(name).trim())d.name=String(name).trim().slice(0,80);
    let next=String(role||"");if(!next){const rs=Array.isArray(roles)?roles:[];next=rs.includes("monitor")?"monitor":rs.includes("instructor-evaluation")?"evaluation":""}
    if(!ASSIGNABLE.has(next))next="";
    clearSameRole(next,targetId);
    const requestedMode=["rs","nfs","images"].includes(monitorMode)?monitorMode:(d.monitorMode||"rs");
    if(next==="monitor"){
      const owner=monitorModeOwner(requestedMode,targetId);
      if(owner)throw new Error("Diese Monitorart ist bereits einem anderen Gerät zugewiesen.");
    }
    d.role=next;d.approved=!!next;d.assignmentPrompted=true;d.monitorMode=requestedMode;d.lastSeen=now();
    if(next==="monitor")commands.set(targetId,{seq:now(),type:"navigate",role:"monitor",path:`/display.html?initialMode=${encodeURIComponent(d.monitorMode)}`,payload:{monitorMode:d.monitorMode}});
    else if(next==="notes")commands.set(targetId,{seq:now(),type:"navigate",role:"notes",path:"/notes.html",payload:{}});
    else if(next==="evaluation")commands.set(targetId,{seq:now(),type:"navigate",role:"evaluation",path:"/remote.html?role=evaluation",payload:{}});
    else commands.set(targetId,{seq:now(),type:"navigate",role:"",path:"/",payload:{}});
    save();return publicDevice(targetId,d);
  }
  function dismissPending(actorId,targetId){requireManager(actorId);const d=data.devices[targetId];if(!d)throw new Error("Gerät nicht gefunden.");d.assignmentPrompted=true;save();return publicDevice(targetId,d)}
  function rename(actorId,targetId,name){requireManager(actorId);const d=data.devices[targetId];if(!d||d.detached)throw new Error("Gerät nicht gefunden.");const n=String(name||"").trim();if(!n)throw new Error("Name fehlt.");d.name=n.slice(0,80);save();return publicDevice(targetId,d)}
  function disconnect(actorId,targetId){requireManager(actorId);if(targetId===actorId)throw new Error("Das aktuelle Steuergerät kann nicht getrennt werden.");const d=data.devices[targetId];if(!d)throw new Error("Gerät nicht gefunden.");d.role="";d.approved=false;d.detached=true;d.assignmentPrompted=true;commands.set(targetId,{seq:now(),type:"disconnect",role:"",path:"",payload:{}});save();return {ok:true}}
  function reconnect(id){const d=data.devices[id];if(!d)throw new Error("Gerät nicht gefunden.");d.detached=false;d.assignmentPrompted=false;d.lastSeen=now();save();return status(id)}
  function takeover(id,{pinOk=false}={}){if(!pinOk)throw new Error("Ausbilder-PIN falsch oder fehlt.");if(!data.devices[id])throw new Error("Gerät zuerst öffnen.");data.devices[id].detached=false;setController(id);return status(id)}
  function setProfile(actorId){requireManager(actorId);data.activeProfile="simroom";save();return data.activeProfile}
  function regenerateCode(actorId){requireManager(actorId);return ""}
  function resetConnections(actorId,{keepActor=true}={}){requireManager(actorId);for(const [id,d] of Object.entries(data.devices)){if(id===actorId&&keepActor)continue;d.role="";d.approved=false;d.detached=true;d.assignmentPrompted=true;commands.set(id,{seq:now(),type:"disconnect",payload:{}})}save();return status(actorId)}
  function send(actorId,{role,path:targetPath,type="navigate",payload={}}={}){
    requireManager(actorId);role=String(role||"");
    const matches=(d)=>role==="debrief"?d.role==="monitor":role==="instructor-evaluation"?d.role==="evaluation":d.role===role;
    const candidates=Object.entries(data.devices).filter(([id,d])=>id!==actorId&&isOnline(d)&&matches(d));
    if(!candidates.length)return {ok:true,routed:false,reason:"target-offline"};const seq=now();for(const [id] of candidates)commands.set(id,{seq,type,role,path:String(targetPath||""),payload});return {ok:true,routed:true,count:candidates.length};
  }
  function acknowledge(id,seq){const c=commands.get(id);if(c&&Number(c.seq)===Number(seq))commands.delete(id)}
  function all(){const mm=monitorModes("");return {version:data.version,roomMaster:true,roomMasterName:"Raspberry Pi",controllerDeviceId:data.controllerDeviceId,masterDeviceId:data.controllerDeviceId,activeProfile:"simroom",usedMonitorModes:mm.used,availableMonitorModes:mm.available,devices:Object.entries(data.devices).map(([id,d])=>publicDevice(id,d))}}
  return {register,status,pair,selfRole,assign,dismissPending,rename,disconnect,reconnect,takeover,setProfile,regenerateCode,resetConnections,send,acknowledge,all,canManageId,requireManager};
}
module.exports={createBrowserDeviceHub};
