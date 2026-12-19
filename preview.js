"use strict";
const http=require("node:http"),fs=require("node:fs"),path=require("node:path"),{spawn}=require("node:child_process");
const root=__dirname, runtime=path.join(root,".runtime","vitasim"), source=path.join(root,"apps","vitasim");
fs.mkdirSync(runtime,{recursive:true});
if(!fs.existsSync(path.join(runtime,"presets"))) fs.cpSync(path.join(source,"data"),runtime,{recursive:true});
const child=spawn(process.execPath,[path.join(source,"app","server.js")],{cwd:source,stdio:"inherit",env:{...process.env,PORT:"3000",VITASIM_BIND_HOST:"127.0.0.1",VITASIM_BLE_MODE:"local",VITASIM_BLE:"0",VITASIM_DATA_DIR:runtime,VITASIM_CLOUD_PREVIEW:"1"}});
const types={".html":"text/html; charset=utf-8",".js":"application/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".json":"application/json; charset=utf-8",".svg":"image/svg+xml",".png":"image/png",".jpg":"image/jpeg",".pdf":"application/pdf"};
const site=http.createServer((req,res)=>{
 if(req.method!=="GET"&&req.method!=="HEAD"){res.writeHead(405);res.end();return}
 try{
 const pathname=decodeURIComponent(new URL(req.url,"http://localhost").pathname);
 const knowledge=pathname==="/wissen"||pathname.startsWith("/wissen/");
 const base=path.join(root,"apps",knowledge?"wissen":"portal");
 let relative=knowledge?pathname.slice(7).replace(/^\//,""):pathname.slice(1);
 if(relative===""||relative.endsWith("/"))relative+="index.html";
 if(relative.split("/").some(p=>p===".."||p.startsWith("."))||relative.startsWith("worker/")){res.writeHead(404);res.end();return}
 const file=path.resolve(base,relative);
 const type=types[path.extname(file).toLowerCase()];
 if(!file.startsWith(base+path.sep)||!type||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return}
 res.writeHead(200,{"Content-Type":type,"X-Content-Type-Options":"nosniff","Cache-Control":"no-store"});
 if(req.method==="HEAD")res.end();else fs.createReadStream(file).pipe(res);
 }catch{res.writeHead(404);res.end()}
});
site.listen(8080,"127.0.0.1",()=>console.log("RS Digital Vorschau: http://localhost:8080"));
let stopping=false;function stop(){if(stopping)return;stopping=true;child.kill();site.close();}
for(const sig of ["SIGINT","SIGTERM"])process.on(sig,stop);
child.on("exit",()=>{if(!stopping)site.close()});
site.on("error",err=>{console.error(err.message);stop()});
