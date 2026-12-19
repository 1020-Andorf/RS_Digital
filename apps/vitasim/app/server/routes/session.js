"use strict";
const fs=require("fs");
const path=require("path");
const {json,text}=require("../http");

function createSessionRoutes({sessionArchiveDir,sessionAutosaveStatus,restoreSessionAutosave,clearSessionAutosave,createSessionArchive,listSessionArchives}){
  return function handleSessionRoutes(req,res){
    if(req.url==="/api/session/autosave/status"&&req.method==="GET"){json(res,200,sessionAutosaveStatus());return true;}
    if(req.url==="/api/session/autosave/restore"&&req.method==="POST"){
      try{json(res,200,{ok:true,...restoreSessionAutosave()});}catch(e){json(res,404,{ok:false,error:e.message});}return true;
    }
    if(req.url==="/api/session/autosave/discard"&&req.method==="POST"){clearSessionAutosave();json(res,200,{ok:true});return true;}
    if(req.url==="/api/session/archive"&&req.method==="POST"){
      try{json(res,200,{ok:true,archive:createSessionArchive()});}catch(e){json(res,500,{ok:false,error:e.message});}return true;
    }
    if(req.url==="/api/session/archive"&&req.method==="GET"){json(res,200,listSessionArchives());return true;}
    if(req.url.startsWith("/api/session/archive/item?")&&req.method==="GET"){
      try{const u=new URL(req.url,"http://localhost"),id=path.basename(String(u.searchParams.get("id")||"")),file=path.join(sessionArchiveDir,id+".json");if(!id||!fs.existsSync(file)){text(res,404,"Not found");return true;}res.writeHead(200,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});res.end(fs.readFileSync(file));}
      catch{text(res,400,"Bad request");}return true;
    }
    return false;
  };
}
module.exports={createSessionRoutes};
