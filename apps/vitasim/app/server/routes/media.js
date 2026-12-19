"use strict";
const fs=require("fs");
const path=require("path");
const {json,collectJson}=require("../http");

function safeBase(original,ext,fallback){return path.basename(original,ext).replace(/[^a-zA-Z0-9äöüÄÖÜß_-]+/g,"-").replace(/^-+|-+$/g,"").slice(0,80)||fallback;}
function uniqueFilename(dir,base,ext){let filename=base+ext,n=2;while(fs.existsSync(path.join(dir,filename)))filename=base+"-"+(n++)+ext;return filename;}

function createMediaRoutes({ADMIN_PIN,caseImagesDir,caseSoundsDir}){
  return function handleMediaRoutes(req,res){
    if(req.url==="/api/case-image/upload"&&req.method==="POST"){
      collectJson(req,12*1024*1024,(err,data)=>{
        try{
          if(err)throw err;
          if(String(data.pin||"")!==ADMIN_PIN)return json(res,403,{ok:false,error:"PIN falsch."});
          const original=path.basename(String(data.name||"bild")),ext=path.extname(original).toLowerCase();
          if(![".jpg",".jpeg",".png",".webp"].includes(ext))return json(res,400,{ok:false,error:"Erlaubt sind JPG, PNG und WEBP."});
          const buf=Buffer.from(String(data.data||"").replace(/^data:[^,]+,/,""),"base64");
          if(!buf.length||buf.length>8*1024*1024)return json(res,400,{ok:false,error:"Bild ist leer oder größer als 8 MB."});
          const filename=uniqueFilename(caseImagesDir,safeBase(original,ext,"fallbild"),ext);fs.writeFileSync(path.join(caseImagesDir,filename),buf,{mode:0o644});
          json(res,200,{ok:true,filename,url:"/case-images/"+encodeURIComponent(filename)});
        }catch(e){json(res,400,{ok:false,error:e&&e.message?e.message:"Upload fehlgeschlagen."});}
      }); return true;
    }
    if(req.url==="/api/case-sound/upload"&&req.method==="POST"){
      collectJson(req,18*1024*1024,(err,data)=>{
        try{
          if(err)throw err;
          if(String(data.pin||"")!==ADMIN_PIN)return json(res,403,{ok:false,error:"PIN falsch."});
          const original=path.basename(String(data.name||"sound")),ext=path.extname(original).toLowerCase();
          if(![".mp3",".wav",".ogg",".m4a",".aac"].includes(ext))return json(res,400,{ok:false,error:"Erlaubt sind MP3, WAV, OGG, M4A und AAC."});
          const buf=Buffer.from(String(data.data||"").replace(/^data:[^,]+,/,""),"base64");
          if(!buf.length||buf.length>12*1024*1024)return json(res,400,{ok:false,error:"Sound ist leer oder größer als 12 MB."});
          const filename=uniqueFilename(caseSoundsDir,safeBase(original,ext,"fallsound"),ext);fs.writeFileSync(path.join(caseSoundsDir,filename),buf,{mode:0o644});
          json(res,200,{ok:true,filename,url:"/case-sounds/"+encodeURIComponent(filename)});
        }catch(e){json(res,400,{ok:false,error:e&&e.message?e.message:"Upload fehlgeschlagen."});}
      }); return true;
    }
    return false;
  };
}
module.exports={createMediaRoutes};
