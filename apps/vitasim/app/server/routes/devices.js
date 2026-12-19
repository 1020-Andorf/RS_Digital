"use strict";
const {json,collectJson}=require("../http");

function createDeviceRoutes({deviceManager,deviceHub}){
  const requireMaster=(data)=>{const id=String(data?.masterId||"");const st=deviceHub?.status?.(id);if(!id||!st?.canManage)throw new Error("Nur ein verbundenes Ausbildergerät darf BLE-Simulationsgeräte verwalten.");};
  return function handleDeviceRoutes(req,res){
    if(req.url==="/api/devices"&&req.method==="GET"){
      json(res,200,deviceManager.list()); return true;
    }
    if(req.url==="/api/devices/ble/scan"&&req.method==="POST"){
      collectJson(req,4096,async(err,data)=>{
        if(err)return json(res,400,{ok:false,error:"Ungültige Anfrage."});
        try{requireMaster(data);const devices=await deviceManager.scanBle(Number(data.seconds)||5);json(res,200,{ok:true,devices});}
        catch(e){json(res,503,{ok:false,error:e.message});}
      }); return true;
    }
    if(req.url==="/api/devices/ble/connect"&&req.method==="POST"){
      collectJson(req,4096,async(err,data)=>{
        if(err)return json(res,400,{ok:false,error:"Ungültige Anfrage."});
        try{requireMaster(data);const device=await deviceManager.connectBle(String(data.key||""),String(data.address||""));json(res,200,{ok:true,device});}
        catch(e){json(res,400,{ok:false,error:e.message});}
      }); return true;
    }
    if(req.url==="/api/devices/mock/connect"&&req.method==="POST"){
      collectJson(req,4096,(err,data)=>{
        if(err)return json(res,400,{ok:false,error:"Ungültige Anfrage."});
        try{requireMaster(data);json(res,200,{ok:true,device:deviceManager.connectMock(String(data.key||""))});}
        catch(e){json(res,400,{ok:false,error:e.message});}
      }); return true;
    }
    if(req.url==="/api/devices/disconnect"&&req.method==="POST"){
      collectJson(req,4096,async(err,data)=>{
        if(err)return json(res,400,{ok:false,error:"Ungültige Anfrage."});
        try{requireMaster(data);const device=await deviceManager.disconnect(String(data.key||""));json(res,200,{ok:true,device});}
        catch(e){json(res,400,{ok:false,error:e.message});}
      }); return true;
    }
    return false;
  };
}
module.exports={createDeviceRoutes};
