"use strict";
const {json,collectJson}=require("../http");
const {spawnSync}=require("child_process");
function createDeviceHubRoutes({hub,ADMIN_PIN,audioManager}){
  const body=(req,res,cb)=>collectJson(req,12000,(err,data)=>{if(err)return json(res,400,{ok:false,error:"Ungültige Anfrage."});try{cb(data||{})}catch(e){json(res,400,{ok:false,error:e.message||"Geräteaktion fehlgeschlagen."})}});
  return function(req,res){
    const u=new URL(req.url,"http://localhost");
    if(u.pathname==="/api/device-hub/register"&&req.method==="POST"){body(req,res,d=>json(res,200,hub.register(d)));return true;}
    if(u.pathname==="/api/device-hub/qr"&&req.method==="GET"){
      const id=String(u.searchParams.get("id")||"");const st=hub.status(id);
      if(!st.canManage||!st.pairingCode){json(res,403,{ok:false,error:"Nur für verbundene Ausbildergeräte verfügbar."});return true;}
      const host=String(req.headers.host||"10.42.0.1:3000").replace(/[^a-zA-Z0-9.:-]/g,"");
      const target=`http://${host}/?pair=${encodeURIComponent(st.pairingCode)}`;
      const q=spawnSync("qrencode",["-t","SVG","-l","M","-m","1","-s","5","-o","-",target],{encoding:"utf8",timeout:3000});
      if(q.status===0&&q.stdout){res.writeHead(200,{"Content-Type":"image/svg+xml; charset=utf-8","Cache-Control":"no-store"});res.end(q.stdout);return true;}
      res.writeHead(503,{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store"});res.end("QR-Code auf diesem System nicht verfügbar");return true;
    }
    if(u.pathname==="/api/device-hub/status"&&req.method==="GET"){json(res,200,hub.status(String(u.searchParams.get("id")||"")));return true;}
    if(u.pathname==="/api/device-hub/pair"&&req.method==="POST"){body(req,res,d=>json(res,200,hub.pair(String(d.id||""),String(d.code||""))));return true;}
    if(u.pathname==="/api/device-hub/self-role"&&req.method==="POST"){body(req,res,d=>json(res,400,{ok:false,error:"Geräte werden ausschließlich am Steuergerät zugewiesen."}));return true;}
    if(u.pathname==="/api/device-hub/master"&&req.method==="POST"){body(req,res,d=>json(res,200,hub.takeover(String(d.id||""),{pinOk:String(d.pin||"")===ADMIN_PIN})));return true;}
    if(u.pathname==="/api/device-hub/master/decision"&&req.method==="POST"){json(res,200,{ok:false,roomMaster:true});return true;}
    if(u.pathname==="/api/device-hub/assign"&&req.method==="POST"){body(req,res,d=>json(res,200,{ok:true,device:hub.assign(String(d.masterId||d.actorId||""),String(d.targetId||""),{roles:d.roles,role:d.role,name:d.name,monitorMode:d.monitorMode})}));return true;}
    if(u.pathname==="/api/device-hub/dismiss-pending"&&req.method==="POST"){body(req,res,d=>json(res,200,{ok:true,device:hub.dismissPending(String(d.masterId||d.actorId||""),String(d.targetId||""))}));return true;}
    if(u.pathname==="/api/device-hub/rename"&&req.method==="POST"){body(req,res,d=>json(res,200,{ok:true,device:hub.rename(String(d.masterId||d.actorId||""),String(d.targetId||""),String(d.name||""))}));return true;}
    if(u.pathname==="/api/device-hub/disconnect"&&req.method==="POST"){body(req,res,d=>json(res,200,hub.disconnect(String(d.masterId||d.actorId||""),String(d.targetId||""))));return true;}
    if(u.pathname==="/api/device-hub/reconnect"&&req.method==="POST"){body(req,res,d=>json(res,200,hub.reconnect(String(d.id||""))));return true;}
    if(u.pathname==="/api/device-hub/profile"&&req.method==="POST"){body(req,res,d=>json(res,200,{ok:true,profile:hub.setProfile(String(d.masterId||d.actorId||""),String(d.profile||""))}));return true;}
    if(u.pathname==="/api/device-hub/code"&&req.method==="POST"){body(req,res,d=>json(res,200,{ok:true,code:hub.regenerateCode(String(d.masterId||d.actorId||""))}));return true;}
    if(u.pathname==="/api/device-hub/reset"&&req.method==="POST"){body(req,res,d=>json(res,200,{ok:true,state:hub.resetConnections(String(d.masterId||d.actorId||""),{keepActor:d.keepActor!==false})}));return true;}
    if(u.pathname==="/api/device-hub/send"&&req.method==="POST"){body(req,res,d=>{const out=hub.send(String(d.masterId||d.actorId||""),d);if(String(d.role||"")==="audio"&&audioManager){try{if(d.type==="play-audio")audioManager.playUrl(d.payload?.src||"");else if(d.type==="stop-audio")audioManager.stop();out.routed=true;out.piAudio=true;}catch(e){out.audioError=e.message||String(e)}}json(res,200,out)});return true;}
    if(u.pathname==="/api/device-hub/ack"&&req.method==="POST"){body(req,res,d=>{hub.acknowledge(String(d.id||""),Number(d.seq)||0);json(res,200,{ok:true})});return true;}
    if(u.pathname==="/api/device-hub/all"&&req.method==="GET"){json(res,200,hub.all());return true;}
    return false;
  };
}
module.exports={createDeviceHubRoutes};
