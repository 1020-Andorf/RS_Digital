"use strict";
const {spawn}=require("child_process");
const http=require("http");
const path=require("path");
const root=path.resolve(__dirname,"..");
const port=39169;
const child=spawn(process.execPath,[path.join(root,"app","server.js")],{cwd:root,env:{...process.env,PORT:String(port),VITASIM_DATA_DIR:path.join(root,"data")},stdio:["ignore","pipe","pipe"]});
let stderr="";child.stderr.on("data",d=>stderr+=d);
function get(url){return new Promise((resolve,reject)=>{const r=http.get({hostname:"127.0.0.1",port,path:url,timeout:2500},res=>{let b="";res.on("data",d=>b+=d);res.on("end",()=>res.statusCode>=200&&res.statusCode<300?resolve({status:res.statusCode,body:b}):reject(new Error(url+" -> "+res.statusCode)));});r.on("error",reject);r.on("timeout",()=>r.destroy(new Error("timeout "+url)));});}
async function wait(){for(let i=0;i<30;i++){try{return await get("/api/health")}catch{await new Promise(r=>setTimeout(r,150))}}throw new Error("Server start timeout: "+stderr)}
(async()=>{try{await wait();for(const url of ["/api/state","/api/presets","/api/skilltraining","/api/abcde","/api/algorithms","/api/debriefing/session"]){await get(url)}console.log("Refactoring smoke test: OK");process.exitCode=0;}catch(e){console.error("Refactoring smoke test: FAIL",e.message);if(stderr)console.error(stderr);process.exitCode=1;}finally{child.kill("SIGTERM")}})();
