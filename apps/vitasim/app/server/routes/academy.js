"use strict";
const fs=require("fs");
const {json,collectJson}=require("../http");

function createAcademyRoutes(ctx){
  const modules=new Set(ctx.academyModules||[]);
  const pinOk=req=>String(req.headers["x-skilltraining-pin"]||req.headers["x-abcde-pin"]||"")===ctx.editorPin;
  const modulePinOk=(req,module)=>String(req.headers["x-"+module+"-pin"]||"")===ctx.editorPin;
  const unlock=(req,res)=>collectJson(req,4096,(err,data)=>{
    if(err)return json(res,400,{ok:false,error:"Ungültige Anfrage."});
    const ok=String(data.pin||"")===ctx.editorPin;
    return json(res,ok?200:403,ok?{ok:true}:{ok:false,error:"PIN falsch."});
  });
  return function handleAcademyRoutes(req,res){
    const url=req.url||"";
    if(url==="/api/skilltraining"&&req.method==="GET") {json(res,200,ctx.getSkilltraining());return true;}
    if(url==="/api/skilltraining/editor/unlock"&&req.method==="POST") {unlock(req,res);return true;}
    if(url==="/api/skilltraining/save"&&req.method==="POST"){
      collectJson(req,1000000,(err,data)=>{
        if(err)return json(res,400,{ok:false,error:"Speichern fehlgeschlagen."});
        if(!pinOk(req))return json(res,403,{ok:false,error:"Editor gesperrt: PIN falsch oder fehlt."});
        try{const clean=ctx.cleanSkilltraining(data);ctx.backupSkilltraining();ctx.atomicWriteJson(ctx.skilltrainingFile,clean);ctx.setSkilltraining(clean);json(res,200,{ok:true,skilltraining:clean});}
        catch(e){json(res,400,{ok:false,error:e&&e.message?e.message:"Speichern fehlgeschlagen."});}
      });return true;
    }
    if(url==="/api/abcde"&&req.method==="GET") {json(res,200,ctx.getAbcde());return true;}
    if(url==="/api/abcde/editor/unlock"&&req.method==="POST") {unlock(req,res);return true;}
    if(url==="/api/abcde/save"&&req.method==="POST"){
      collectJson(req,1000000,(err,data)=>{
        if(err)return json(res,400,{ok:false,error:"Speichern fehlgeschlagen."});
        if(!pinOk(req))return json(res,403,{ok:false,error:"Editor gesperrt: PIN falsch oder fehlt."});
        try{const clean=ctx.cleanAbcde(data);ctx.backupAbcde();ctx.atomicWriteJson(ctx.abcdeFile,clean);ctx.setAbcde(clean);json(res,200,{ok:true,abcde:clean});}
        catch(e){json(res,400,{ok:false,error:e&&e.message?e.message:"Speichern fehlgeschlagen."});}
      });return true;
    }
    for(const module of modules){
      if(url==="/api/"+module&&req.method==="GET"){json(res,200,ctx.getAcademy(module));return true;}
      if(url==="/api/"+module+"/editor/unlock"&&req.method==="POST"){unlock(req,res);return true;}
      if(url==="/api/"+module+"/save"&&req.method==="POST"){
        collectJson(req,1500000,(err,data)=>{
          if(err)return json(res,400,{ok:false,error:"Speichern fehlgeschlagen."});
          if(!modulePinOk(req,module))return json(res,403,{ok:false,error:"Editor gesperrt: PIN falsch oder fehlt."});
          try{const clean=ctx.cleanAcademy(module,data);ctx.backupAcademy(module);ctx.atomicWriteJson(ctx.academyFiles[module],clean);ctx.setAcademy(module,clean);json(res,200,{ok:true,[module]:clean});}
          catch(e){json(res,400,{ok:false,error:e&&e.message?e.message:"Speichern fehlgeschlagen."});}
        });return true;
      }
    }
    if(url==="/api/debriefing/session"&&req.method==="GET"){
      let session=ctx.defaultDebriefingSession();
      try{if(fs.existsSync(ctx.debriefingSessionFile))session=ctx.cleanDebriefingSession(JSON.parse(fs.readFileSync(ctx.debriefingSessionFile,"utf8")));}catch{}
      json(res,200,session);return true;
    }
    if(url==="/api/debriefing/assessment/patch"&&req.method==="POST"){
      collectJson(req,120000,(err,data)=>{
        if(err)return json(res,400,{ok:false,error:"Bewertung konnte nicht gespeichert werden."});
        try{
          let current=ctx.defaultDebriefingSession();
          try{if(fs.existsSync(ctx.debriefingSessionFile))current=ctx.cleanDebriefingSession(JSON.parse(fs.readFileSync(ctx.debriefingSessionFile,"utf8")));}catch{}
          const role=String(data.role||"PO")==="GO"?"GO":"PO";
          const kind=String(data.kind||""),id=String(data.id||"").slice(0,80),patch=data.patch&&typeof data.patch==="object"?data.patch:{};
          if(!id||!(kind==="critical"||kind==="algorithm"))throw new Error("Ungültige Bewertung.");
          if(kind==="critical"){
            const target=role==="GO"?(current.roleAssessments.GO=current.roleAssessments.GO||{}):current.criticalAssessments;
            const old=(target||{})[id]||{level:"unrated",points:0,comment:"",subpoints:{}};
            current.criticalAssessments=current.criticalAssessments||{};
            target[id]={...old,...patch,subpoints:patch.subpoints!==undefined?patch.subpoints:(old.subpoints||{})};
          }else{
            const old=(current.algorithmAssessments||{})[id]||{level:"unrated",points:0,comment:""};
            current.algorithmAssessments=current.algorithmAssessments||{};
            current.algorithmAssessments[id]={...old,...patch};
          }
          const clean=ctx.cleanDebriefingSession(current);ctx.atomicWriteJson(ctx.debriefingSessionFile,clean);ctx.onDebriefingSaved?.();json(res,200,{ok:true,session:clean});
        }catch(e){json(res,400,{ok:false,error:e&&e.message?e.message:"Bewertung konnte nicht gespeichert werden."});}
      });return true;
    }
    if(url==="/api/debriefing/session/save"&&req.method==="POST"){
      collectJson(req,250000,(err,data)=>{
        if(err)return json(res,400,{ok:false,error:"Speichern fehlgeschlagen."});
        try{
          let input=data||{};
          if(input.__preserveAssessments===true){
            let current=ctx.defaultDebriefingSession();
            try{if(fs.existsSync(ctx.debriefingSessionFile))current=ctx.cleanDebriefingSession(JSON.parse(fs.readFileSync(ctx.debriefingSessionFile,"utf8")));}catch{}
            input={...input,criticalAssessments:current.criticalAssessments||{},roleAssessments:current.roleAssessments||{},algorithmAssessments:current.algorithmAssessments||{}};
          }
          const clean=ctx.cleanDebriefingSession(input);ctx.atomicWriteJson(ctx.debriefingSessionFile,clean);ctx.onDebriefingSaved?.();json(res,200,{ok:true,session:clean});
        }
        catch{json(res,400,{ok:false,error:"Speichern fehlgeschlagen."});}
      });return true;
    }
    return false;
  };
}
module.exports={createAcademyRoutes};
