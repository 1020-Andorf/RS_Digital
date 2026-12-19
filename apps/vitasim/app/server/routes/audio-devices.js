"use strict";
const {json,collectJson}=require("../http");
function createAudioDeviceRoutes({audioManager,deviceHub}){
  const body=(req,res,cb)=>collectJson(req,4096,async(err,d)=>{if(err)return json(res,400,{ok:false,error:"Ungültige Anfrage."});try{const id=String(d?.masterId||"");if(!id||!deviceHub.status(id)?.canManage)throw new Error("Nur ein verbundenes Ausbildergerät darf Bluetooth-Audio verwalten.");await cb(d||{});}catch(e){json(res,400,{ok:false,error:e.message||"Bluetooth-Aktion fehlgeschlagen."})}});
  return function(req,res){const u=new URL(req.url,"http://localhost");
    if(u.pathname==="/api/audio-devices"&&req.method==="GET"){audioManager.list().then(x=>json(res,200,x)).catch(e=>json(res,503,{ok:false,error:e.message}));return true;}
    if(u.pathname==="/api/audio-devices/scan"&&req.method==="POST"){body(req,res,async d=>json(res,200,await audioManager.scan(Number(d.seconds)||8)));return true;}
    if(u.pathname==="/api/audio-devices/connect"&&req.method==="POST"){body(req,res,async d=>json(res,200,{ok:true,device:await audioManager.connect(d.address)}));return true;}
    if(u.pathname==="/api/audio-devices/disconnect"&&req.method==="POST"){body(req,res,async d=>json(res,200,{ok:true,device:await audioManager.disconnect(d.address)}));return true;}
    return false;};
}
module.exports={createAudioDeviceRoutes};
