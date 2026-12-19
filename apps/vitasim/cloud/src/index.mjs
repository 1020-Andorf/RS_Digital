import {ROOMS,ROLES,ready,codeOK,issue,verify,cookieName,getToken} from "./auth.mjs";
import {initial,apply,view} from "./state.mjs";
import {summaries} from "./cases.mjs";
const json=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff",...headers}});
const err=(message,status)=>json({ok:false,error:message},status);
const sameOrigin=(req,url)=>req.headers.get("Origin")===url.origin;
const parse=async req=>{
  if(Number(req.headers.get("Content-Length")||0)>8192||!req.body)throw Error("Zu groß oder leer");
  const reader=req.body.getReader(),decoder=new TextDecoder();let size=0,s="";
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8192){await reader.cancel();throw Error("Zu groß");}s+=decoder.decode(value,{stream:true});}return JSON.parse(s+decoder.decode());}
  finally{reader.releaseLock();}
};
export default {
  async fetch(req,env){
    const u=new URL(req.url);
    if(!u.pathname.startsWith("/api/"))return env.ASSETS.fetch(req);
    if(!ready(env))return err("Pilot noch nicht eingerichtet",503);
    if(req.method!=="GET"&&req.method!=="POST")return err("Methode nicht erlaubt",405);
    if(req.method==="POST"&&!sameOrigin(req,u))return err("Origin nicht erlaubt",403);
    const match=u.pathname.match(/^\/api\/room\/([12])\/(login|logout|state|action|socket|cases)$/);
    if(!match)return err("Nicht gefunden",404);
    const [,room,action]=match;
    if(action==="login"&&req.method==="POST"){
      let b;try{b=await parse(req);}catch{return err("Ungültige Anfrage",400);}
      if(!await codeOK(env,room,b?.role,b?.code))return err("Anmeldung fehlgeschlagen",401);
      const token=await issue(env,room,b.role);
      return json({ok:true,role:b.role},200,{"Set-Cookie":cookieName(room)+"="+token+"; Path=/api/room/"+room+"/; Max-Age=14400; Secure; HttpOnly; SameSite=Strict"});
    }
    if(action==="logout"&&req.method==="POST")return json({ok:true},200,{"Set-Cookie":cookieName(room)+"=; Path=/api/room/"+room+"/; Max-Age=0; Secure; HttpOnly; SameSite=Strict"});
    const p=await verify(env,getToken(req,room),room);
    if(!p)return err("Anmeldung erforderlich",401);
    if(action==="cases"&&req.method==="GET")return p.role==="control"?json(summaries()):err("Keine Berechtigung",403);
    if(action==="action"&&(p.role!=="control"||req.method!=="POST"))return err("Keine Berechtigung",403);
    if(action==="socket"&&(req.method!=="GET"||!sameOrigin(req,u)))return err("Origin nicht erlaubt",403);
    if(!["state","socket","action"].includes(action))return err("Nicht gefunden",404);
    if(action==="state"&&req.method!=="GET")return err("Methode nicht erlaubt",405);
    const h=new Headers(req.headers);
    h.delete("Authorization");h.delete("Cookie");h.set("X-VS-Role",p.role);h.set("X-VS-Expiry",String(p.exp));
    let body; if(req.method==="POST"){try{body=JSON.stringify(await parse(req));}catch{return err("Ungültige Anfrage",400);}}
    h.delete("Content-Length");
    const stub=env.ROOMS.get(env.ROOMS.idFromName("room-"+room));
    return stub.fetch(new Request("https://room.internal/"+action,{method:req.method,headers:h,body}));
  }
};
export class TrainingRoom {
  constructor(ctx,env){this.ctx=ctx;this.env=env;this.tail=Promise.resolve();}
  async stored(){let state=await this.ctx.storage.get("snapshot");if(!state){state=initial();await this.ctx.storage.put("snapshot",state);}return state;}
  serial(fn){const run=this.tail.then(fn);this.tail=run.catch(()=>{});return run;}
  async fetch(req){
    const role=req.headers.get("X-VS-Role"),exp=Number(req.headers.get("X-VS-Expiry")),path=new URL(req.url).pathname;
    if(!ROLES.includes(role)||!Number.isFinite(exp)||exp<=Date.now())return err("Keine Berechtigung",403);
    return this.serial(async()=>{
      let state=await this.stored();
      if(path==="/state"&&req.method==="GET")return json(view(state,role));
      if(path==="/action"&&req.method==="POST"&&role==="control"){
        try{
          state=apply(state,await parse(req));await this.ctx.storage.put("snapshot",state);
          this.broadcast(state);return json(view(state,role));
        }catch(e){if(e.status)return err(e.message,e.status);return err("Befehl konnte nicht gespeichert werden",400);}
      }
      if(path==="/socket"&&req.headers.get("Upgrade")?.toLowerCase()==="websocket"){
        if(this.ctx.getWebSockets().length>=16)return err("Zu viele verbundene Geräte",429);
        const pair=new WebSocketPair(),client=pair[0],server=pair[1];
        this.ctx.acceptWebSocket(server);server.serializeAttachment({role,exp});
        server.send(JSON.stringify({type:"state",data:view(state,role)}));
        return new Response(null,{status:101,webSocket:client});
      }
      return err("Nicht gefunden",404);
    });
  }
  broadcast(state){
    for(const ws of this.ctx.getWebSockets()){
      try{
        const {role,exp}=ws.deserializeAttachment()||{};
        if(!ROLES.includes(role)||exp<=Date.now()){ws.close(1008,"Anmeldung abgelaufen");continue;}
        ws.send(JSON.stringify({type:"state",data:view(state,role)}));
      }catch{try{ws.close(1011,"Verbindung verloren")}catch{}}
    }
  }
  webSocketMessage(ws){ws.close(1008,"Nur lesender Live-Kanal");}
  webSocketClose(){}
  webSocketError(ws){try{ws.close(1011,"Fehler")}catch{}}
}
