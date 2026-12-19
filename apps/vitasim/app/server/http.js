"use strict";

function json(res,status,payload,headers={}){
  res.writeHead(status,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store",...headers});
  res.end(JSON.stringify(payload));
}

function text(res,status,payload,headers={}){
  res.writeHead(status,{"Content-Type":"text/plain; charset=utf-8",...headers});
  res.end(String(payload??""));
}

function collectBody(req,maxBytes,onDone){
  let body="",aborted=false;
  req.on("data",chunk=>{
    if(aborted)return;
    body+=chunk;
    if(body.length>maxBytes){aborted=true;req.destroy();}
  });
  req.on("end",()=>{if(!aborted)onDone(null,body)});
  req.on("error",err=>{if(!aborted){aborted=true;onDone(err,"")}});
}

function collectJson(req,maxBytes,onDone){
  collectBody(req,maxBytes,(err,body)=>{
    if(err)return onDone(err);
    try{onDone(null,JSON.parse(body||"{}"));}
    catch(parseErr){onDone(parseErr);}
  });
}

module.exports={json,text,collectBody,collectJson};
