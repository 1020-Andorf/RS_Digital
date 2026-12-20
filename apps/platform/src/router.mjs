// Common authenticated entry point. The module services are injectable for testing.
const json=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff",...headers}});
const error=(message,status)=>json({error:message},status);
const fail=(message,status)=>{throw Object.assign(Error(message),{status})};
const flags=["active","wissen","redaktion","vitasim","pruefung","admin"];
const can=(m,k)=>m[k]===1;
const validRoom=r=>r==="1"||r==="2";
const safeEmail=s=>typeof s==="string"&&s.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const ownOrigin=req=>req.headers.get("Origin")===new URL(req.url).origin;
function ensureOrigin(req){if(!["GET","HEAD","OPTIONS"].includes(req.method)&&!ownOrigin(req))fail("Ursprung nicht erlaubt",403);}
async function body(req){
 if(!(req.headers.get("Content-Type")||"").startsWith("application/json")||Number(req.headers.get("Content-Length")||0)>8192)fail("JSON erforderlich",400);
 const reader=req.body?.getReader();if(!reader)fail("Anfrage fehlt",400);
 const decoder=new TextDecoder();let size=0,text="";
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>8192){await reader.cancel();fail("Anfrage zu groß",413);}text+=decoder.decode(value,{stream:true});}return JSON.parse(text+decoder.decode());}
 catch(e){if(e.status)throw e;fail("Ungültiges JSON",400);}finally{reader.releaseLock();}
}
const redirect=path=>new Response(null,{status:302,headers:{Location:path,"Cache-Control":"no-store"}});
function pathRequest(req,path,headers=req.headers){
 const u=new URL(req.url);u.pathname=path;
 return new Request(u,{method:req.method,headers,body:["GET","HEAD"].includes(req.method)?undefined:req.body,duplex:"half",redirect:"manual"});
}
function secureAsset(res){const h=new Headers(res.headers);h.set("Cache-Control","private, no-store");h.set("X-Content-Type-Options","nosniff");return new Response(res.body,{status:res.status,statusText:res.statusText,headers:h});}
function knowledgeWrite(p,method){
 // Two ordinary-member workflows, plus explicitly enumerated read routes.
 if(method==="GET"&&(/^\/content\/[a-zA-Z]+$/.test(p)||p==="/articles"))return false;
 if(method==="POST"&&(p==="/feedback"||/^\/events\/rsvp\/[^/]+$/.test(p)))return false;
 return true;
}
function knowledgeEnv(env){
 const out={...env,ALLOWED_ORIGIN:undefined};
 for(const k of ["GITHUB_OWNER","GITHUB_REPO","GITHUB_BRANCH","GITHUB_TOKEN","ADMIN_PIN_SHA256","FEEDBACK_SALT","PUBLIC_BASE_URL","CONTENT_PREFIX"])out[k]=env["WISSEN_"+k];
 return out;
}
function roomCookieHeaders(req,room){
 const h=new Headers();
 for(const k of ["Origin","Content-Type","Upgrade","Connection","Sec-WebSocket-Key","Sec-WebSocket-Version","Sec-WebSocket-Protocol","Sec-WebSocket-Extensions","Accept"]){const v=req.headers.get(k);if(v)h.set(k,v);}
 const prefix="vs_cloud_room_"+room+"=";
 const cookie=(req.headers.get("Cookie")||"").split(";").map(s=>s.trim()).find(s=>s.startsWith(prefix));
 if(cookie)h.set("Cookie",cookie);
 return h;
}
async function roomLogin(req,env,room){
 if(!validRoom(room))fail("Ungültiger Trainingsraum",400);
 const code=env["ROOM"+room+"_CONTROL"];
 if(typeof code!=="string"||code.length<32||!env.VITASIM)fail("VitaSim-Verbindung nicht eingerichtet",503);
 const u=new URL(req.url);u.pathname="/api/room/"+room+"/login";u.search="";
 const r=await env.VITASIM.fetch(new Request(u,{method:"POST",headers:{"Content-Type":"application/json",Origin:u.origin},body:JSON.stringify({role:"control",code})}));
 if(!r.ok)return error("VitaSim-Zugang konnte nicht hergestellt werden (Raumcode/Worker prüfen)",502);
 const cookie=r.headers.get("Set-Cookie");
 if(!cookie||!cookie.startsWith("vs_cloud_room_"+room+"="))return error("VitaSim-Sitzung fehlt",502);
 return json({ok:true,room},200,{"Set-Cookie":cookie});
}
async function memberFor(req,env,identity){
 if(!env.DB)fail("Plattformdatenbank fehlt",503);
 const {email}=await identity(req,env);
 if(!safeEmail(email))fail("Ungültige Access-Identität",403);
 const member=await env.DB.prepare("SELECT * FROM platform_members WHERE email=? COLLATE NOCASE AND active=1").bind(email).first();
 if(!member)fail("Dieses Konto ist nicht für RS Digital freigeschaltet",403);
 return member;
}
async function adminRoute(req,env,m){
 if(!can(m,"admin"))return error("Nur Plattformadministration",403);
 if(req.method==="GET")return json({members:(await env.DB.prepare("SELECT * FROM platform_members ORDER BY email").all()).results});
 if(req.method!=="POST")return error("Methode nicht erlaubt",405);
 ensureOrigin(req);const b=await body(req);
 if(!safeEmail(b.email)||typeof b.display_name!=="string"||b.display_name.length>100||flags.some(k=>typeof b[k]!=="boolean")||(b.redaktion&&!b.wissen))return error("Ungültige Kontodaten",400);
 if(b.email.toLowerCase()===m.email.toLowerCase()&&(!b.admin||!b.active))return error("Eigenes Administratorkonto darf nicht gesperrt werden",400);
 const values=[b.email.toLowerCase(),b.display_name.trim(),...flags.map(k=>+b[k])];
 const update=env.DB.prepare("INSERT INTO platform_members(email,display_name,active,wissen,redaktion,vitasim,pruefung,admin) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(email) DO UPDATE SET display_name=excluded.display_name,active=excluded.active,wissen=excluded.wissen,redaktion=excluded.redaktion,vitasim=excluded.vitasim,pruefung=excluded.pruefung,admin=excluded.admin,updated_at=CURRENT_TIMESTAMP").bind(...values);
 const audit=env.DB.prepare("INSERT INTO platform_audit(actor_email,target_email,action,details) VALUES(?,?,?,?)").bind(m.email,b.email.toLowerCase(),"membership_saved",JSON.stringify(Object.fromEntries(flags.map(k=>[k,b[k]]))));
 await env.DB.batch([update,audit]);return json({ok:true});
}
export function createRouter({identity,exam,knowledge}){
 return {async fetch(req,env,ctx){
  try{
   const u=new URL(req.url),p=u.pathname;
   if(p==="/logout"&&req.method==="GET"){
    const headers=new Headers({Location:"/cdn-cgi/access/logout","Cache-Control":"no-store"});
    for(const room of ["1","2"])headers.append("Set-Cookie","vs_cloud_room_"+room+"=; Path=/api/room/"+room+"/; Max-Age=0; Secure; HttpOnly; SameSite=Strict");
    return new Response(null,{status:302,headers});
   }
   const m=await memberFor(req,env,identity);
   ensureOrigin(req);
   if(p==="/api/platform/me"&&req.method==="GET")return json({email:m.email,name:m.display_name||m.email,permissions:Object.fromEntries(flags.slice(1).map(k=>[k,can(m,k)])),wissenLive:!!(env.WISSEN_GITHUB_TOKEN&&env.WISSEN_GITHUB_OWNER&&env.WISSEN_GITHUB_REPO)});
   if(p==="/api/platform/users")return await adminRoute(req,env,m);
   if(p==="/api/platform/room"&&req.method==="POST"){if(!can(m,"vitasim"))return error("VitaSim nicht freigeschaltet",403);return await roomLogin(req,env,String((await body(req)).room||""));}
   if(p==="/"&&u.searchParams.get("resume")==="control"&&validRoom(u.searchParams.get("room")))return redirect("/vitasim/"+u.search);
   if(p==="/vitasim")return redirect("/vitasim/");
   if(p==="/wissen")return redirect("/wissen/");
   if(p==="/pruefung")return redirect("/pruefung/");
   const r=p.match(/^\/api\/room\/([12])\/([a-z-]+)$/);
   if(r){
    if(!can(m,"vitasim"))return error("VitaSim nicht freigeschaltet",403);
    if(!env.VITASIM)return error("VitaSim-Worker fehlt",503);
    if(r[2]==="login"){if(req.method!=="POST")return error("Methode nicht erlaubt",405);return await roomLogin(req,env,r[1]);}
    // Forward only the room cookie, never the common Access credential or bearer token.
    if(r[2]==="socket"&&!ownOrigin(req))return error("Ursprung nicht erlaubt",403);
    return await env.VITASIM.fetch(pathRequest(req,p,roomCookieHeaders(req,r[1])));
   }
   if(p.startsWith("/vitasim/")||p.startsWith("/training/")){
    if(!can(m,"vitasim"))return error("VitaSim nicht freigeschaltet",403);
    return secureAsset(await env.ASSETS.fetch(pathRequest(req,p==="/vitasim/"?"/vitasim/index.html":p)));
   }
   if(p.startsWith("/api/wissen/")){
    if(!can(m,"wissen"))return error("Wissen nicht freigeschaltet",403);
    const sub=p.slice("/api/wissen".length);
    if(knowledgeWrite(sub,req.method)&&!can(m,"redaktion"))return error("Redaktionsberechtigung erforderlich",403);
    const e=knowledgeEnv(env);e.ALLOWED_ORIGIN=u.origin;
    if(!e.GITHUB_OWNER||!e.GITHUB_REPO||!e.GITHUB_TOKEN)return error("Wissens-Live-API fehlt",503);
    return await knowledge.fetch(pathRequest(req,sub),e,ctx);
   }
   if(p.startsWith("/wissen/")){
    if(!can(m,"wissen"))return error("Wissen nicht freigeschaltet",403);
    if(p.startsWith("/wissen/administration")&&!can(m,"redaktion"))return error("Redaktionsberechtigung erforderlich",403);
    return secureAsset(await env.ASSETS.fetch(pathRequest(req,p==="/wissen/"?"/wissen/index.html":p)));
   }
   if(p.startsWith("/pruefung/")||p.startsWith("/questions-media/")||p.startsWith("/api/")&&!p.startsWith("/api/platform/")&&!p.startsWith("/api/room/")&&!p.startsWith("/api/wissen/")){
    if(!can(m,"pruefung"))return error("Prüfung nicht freigeschaltet",403);
    // Original backend receives its original paths, including media and print routes.
    const path=p.startsWith("/pruefung/")?p.slice("/pruefung".length):p;
    const scoped={...env,ASSETS:{fetch:request=>env.ASSETS.fetch(pathRequest(request,"/pruefung"+(new URL(request.url).pathname==="/"?"/index.html":new URL(request.url).pathname)))}};
    return await exam.fetch(pathRequest(req,path),scoped,ctx);
   }
   if(["/","/index.html","/style.css","/app.js","/rs-nav.css"].includes(p))return secureAsset(await env.ASSETS.fetch(pathRequest(req,p==="/"?"/index.html":p)));
   return error("Nicht gefunden",404);
  }catch(e){return error(e.status?e.message:"Plattform nicht verfügbar",e.status||500);}
 },async scheduled(event,env,ctx){if(env.BACKUPS&&env.WISSEN_GITHUB_TOKEN)await knowledge.scheduled(event,knowledgeEnv(env),ctx);}};
}
