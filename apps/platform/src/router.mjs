import simulation from "../../vitasim/cloud/src/index.mjs";
import {dynamic,lookup} from "../../vitasim/cloud/src/rooms.mjs";
async function withRoom(env,id){
 const response=await lookup(env,{op:"resolve",id});
 if(!response.ok)fail((await response.json()).error,response.status);
 const {control,monitor,ble,session}=await response.json();
 const roomEnv={...env,dynamicRoom:id,SESSION_SECRET:session,["ROOM"+id+"_CONTROL"]:control,["ROOM"+id+"_MONITOR"]:monitor,["ROOM"+id+"_BLE"]:ble};
 return {...env,dynamicRoom:id,["ROOM"+id+"_CONTROL"]:control,VITASIM:{fetch:req=>simulation.fetch(req,roomEnv)}};
}
async function trainingTicket(req,env){
 if(await validTicket(req,env,"3"))return true;
 for(const [,id] of (req.headers.get("Cookie")||"").matchAll(/(?:^|;\s*)__Host-rs_vs([1-9]\d{0,3})=/g)){
  if(dynamic(id))try{if(await validTicket(req,await withRoom(env,id),id))return true;}catch{}
 }
 return false;
}
// Public portal; independent Access identity and VitaSim room PIN. Services are injectable.
const json=(data,status=200,headers={})=>{const h=new Headers(headers);h.set("Content-Type","application/json; charset=utf-8");h.set("Cache-Control","no-store");h.set("X-Content-Type-Options","nosniff");return new Response(JSON.stringify(data),{status,headers:h});};
const error=(message,status)=>json({error:message},status);
const fail=(message,status)=>{throw Object.assign(Error(message),{status})};
const validRoom=r=>["1","2","3"].includes(r)||dynamic(r);
const safeEmail=s=>typeof s==="string"&&s.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const ownOrigin=req=>req.headers.get("Origin")===new URL(req.url).origin;
function ensureOrigin(req){if(!["GET","HEAD","OPTIONS"].includes(req.method)&&!ownOrigin(req))fail("Ursprung nicht erlaubt",403);}
async function body(req,limit=8192){
 if(!(req.headers.get("Content-Type")||"").startsWith("application/json")||Number(req.headers.get("Content-Length")||0)>limit)fail("JSON erforderlich",400);
 const reader=req.body?.getReader();if(!reader)fail("Anfrage fehlt",400);
 const decoder=new TextDecoder();let size=0,text="";
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit){await reader.cancel();fail("Anfrage zu groß",413);}text+=decoder.decode(value,{stream:true});}return JSON.parse(text+decoder.decode());}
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
 if(["GET","HEAD"].includes(method)&&/^\/media\/[a-f0-9]{40}$/.test(p))return false;
 if(method==="GET"&&(/^\/content\/[a-zA-Z]+$/.test(p)||p==="/articles"||p==="/progress"))return false;
 if(method==="POST"&&(p==="/feedback"||/^\/events\/rsvp\/[^/]+$/.test(p)))return false;
 return true;
}
function knowledgeEnv(env){
 const out={PLATFORM_MODE:true,CONTENT_DB:env.WISSEN_DB,BACKUPS:env.BACKUPS,FEEDBACK_KV:env.FEEDBACK_KV};
 for(const k of ["ADMIN_PIN_SHA256","FEEDBACK_SALT"])out[k]=env["WISSEN_"+k];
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
const loginCookie="__Host-rs_login";
const ticketName=room=>"__Host-rs_vs"+room;
function cookie(req,name){return (req.headers.get("Cookie")||"").split(";").map(s=>s.trim()).find(s=>s.startsWith(name+"="))?.slice(name.length+1);}
const setCookie=(name,value,age)=>name+"="+value+"; Path=/; Max-Age="+age+"; Secure; HttpOnly; SameSite=Lax";
const encoder=new TextEncoder();
const hex=bytes=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,"0")).join("");
const hmacKey=secret=>crypto.subtle.importKey("raw",encoder.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
async function matchPin(secret,pin){
 const key=await hmacKey(secret);
 return crypto.subtle.verify("HMAC",key,await crypto.subtle.sign("HMAC",key,encoder.encode(secret)),encoder.encode(pin));
}
async function makeTicket(secret,room){
 const exp=Date.now()+14400000,msg="rs-vs-assets:"+room+":"+exp;
 return exp+"."+hex(await crypto.subtle.sign("HMAC",await hmacKey(secret),encoder.encode(msg)));
}
async function validTicket(req,env,room){
 const token=cookie(req,ticketName(room)),secret=env["ROOM"+room+"_CONTROL"];
 if(!token||!secret||!/^\d{13}\.[a-f0-9]{64}$/.test(token))return false;
 const [exp,sig]=token.split(".");
 if(+exp<=Date.now()||+exp>Date.now()+14400000)return false;
 return crypto.subtle.verify("HMAC",await hmacKey(secret),Uint8Array.from(sig.match(/../g),x=>parseInt(x,16)),encoder.encode("rs-vs-assets:"+room+":"+exp));
}
async function pinBudget(env,room){
 // Atomic, globally bounded per room. No personal data or unbounded IP rows.
 const window=Math.floor(Date.now()/600000);
 const r=await env.DB.prepare("INSERT INTO platform_pin_attempts(room,window,attempts) VALUES(?,?,1) ON CONFLICT(room) DO UPDATE SET attempts=CASE WHEN window=excluded.window THEN MIN(attempts+1,13) ELSE 1 END,window=excluded.window WHERE window<>excluded.window OR attempts<13 RETURNING attempts").bind(room,window).first();
 return r?.attempts<=12;
}
async function roomLogin(req,env,room){
 if(!validRoom(room))fail("Ungültiger Trainingsraum",400);
 const b=await body(req);
 // BLE continues with its original long credential, never with the browser PIN.
 if(b.role==="ble"){if(typeof b.code!=="string"||b.code.length<32||b.code.length>256)return error("BLE-Zugangscode ungültig",401);
  const u=new URL(req.url);u.pathname="/api/room/"+room+"/login";u.search="";
  return env.VITASIM.fetch(new Request(u,{method:"POST",headers:{"Content-Type":"application/json",Origin:u.origin},body:JSON.stringify({role:"ble",code:b.code})}));}
 if(b.role==="monitor"){
  if(typeof b.pairCode!=="string"||!/^\d{4}$/.test(b.pairCode))return error("Bitte vierstelligen Kopplungscode eingeben",400);
  const u=new URL(req.url);u.pathname="/api/room/"+room+"/login";u.search="";
  return env.VITASIM.fetch(new Request(u,{method:"POST",headers:{"Content-Type":"application/json",Origin:u.origin},body:JSON.stringify({role:"monitor",pairCode:b.pairCode})}));
 }
 if(room!=="3"&&!dynamic(room))return error("Prüfungsraum – Steuerung ausschließlich über Digitale RS Prüfung",403);
 const secret=env["ROOM"+room+"_CONTROL"],pin=dynamic(room)?null:env.VITASIM_PIN;
 if(typeof secret!=="string"||secret.length<32||(!dynamic(room)&&(typeof pin!=="string"||!/^\d{6,8}$/.test(pin)))||!env.VITASIM||!env.DB)fail("VitaSim-Zugang noch nicht eingerichtet",503);
 if(typeof b.code!=="string"||!/^\d{6,8}$/.test(b.code))return error("Bitte 6 bis 8 Ziffern eingeben",400);
 if(dynamic(room)){
  const check=await lookup(env,{op:"login",id:room,pin:b.code});
  if(!check.ok)return check;
 }else if(!await pinBudget(env,room))return error("Zu viele Anmeldungen. Bitte in einigen Minuten erneut versuchen.",429);
 if(!dynamic(room)&&!await matchPin(pin,b.code))return error("Zahlencode ungültig",401);
 const u=new URL(req.url);u.pathname="/api/room/"+room+"/login";u.search="";
 const r=await env.VITASIM.fetch(new Request(u,{method:"POST",headers:{"Content-Type":"application/json",Origin:u.origin},body:JSON.stringify({role:"control",code:secret})}));
 if(!r.ok)return error("VitaSim-Zugang konnte nicht hergestellt werden (Raumcode/Worker prüfen)",502);
 const roomCookie=r.headers.get("Set-Cookie");
 if(!roomCookie||!roomCookie.startsWith("vs_cloud_room_"+room+"="))return error("VitaSim-Sitzung fehlt",502);
 const headers=new Headers({"Set-Cookie":roomCookie});
 headers.append("Set-Cookie",setCookie(ticketName(room),await makeTicket(secret,room),14400));
 return json({ok:true,room,role:"control"},200,headers);
}
function sessionRequest(req){
 const h=new Headers(req.headers);
 h.delete("Cf-Access-Jwt-Assertion");
 const token=cookie(req,loginCookie);
 h.delete("Cookie");h.delete("Authorization");
 if(token)h.set("Cf-Access-Jwt-Assertion",token);
 return pathRequest(req,new URL(req.url).pathname,h);
}
async function account(req,env,identity,{login=false}={}){
 if(!env.DB)fail("Plattformdatenbank fehlt",503);
 const {email}=await identity(login?req:sessionRequest(new Request(req.url,{headers:req.headers})),env);
 if(!safeEmail(email))fail("Ungültige Access-Identität",403);
 const user=await env.DB.prepare("SELECT id,email,display_name,role,pruefung,redaktion FROM app_users WHERE email=? AND active=1 AND deleted_at IS NULL").bind(email).first();
 if(!user)fail("Dieses Konto ist nicht freigeschaltet",403);
 return {email,name:user.display_name||email,pruefung:user.role==="admin"||!!user.pruefung,redaktion:!!user.redaktion,admin:user.role==="admin"};
}
async function optionalAccount(req,env,identity){
 if(!cookie(req,loginCookie))return null;
 try{return await account(req,env,identity);}catch(e){if(e.status===401||e.status===403)return null;throw e;}
}
export function createRouter({identity,exam,knowledge}){
 return {async fetch(req,env,ctx){
  try{
   const u=new URL(req.url),p=u.pathname;
   ensureOrigin(req);
   if(p==="/api/platform/training-rooms"&&req.method==="GET")return lookup(env,{op:"public"});
   if(p==="/api/platform/manage-rooms"){
    const admin=await optionalAccount(req,env,identity);
    if(!admin?.admin)return error("Administratorberechtigung erforderlich",admin?403:401);
    if(req.method==="GET")return lookup(env,{op:"list"});
    if(req.method!=="POST")return error("Methode nicht erlaubt",405);
    const data=await body(req);
    if(data?.op==="ble"&&["1","2","3"].includes(data.id)){
     const ble=env["ROOM"+data.id+"_BLE"];
     return typeof ble==="string"&&ble.length>=32?json({ble}):error("BLE-Schlüssel nicht eingerichtet",503);
    }
    if(!["create","update","ble","delete"].includes(data?.op))return error("Ungültige Aktion",400);
    return lookup(env,data);
   }
   if(p==="/login"&&req.method==="GET"){
    await account(req,env,identity,{login:true});
    const token=req.headers.get("Cf-Access-Jwt-Assertion");
    if(!token||token.length>3800)fail("Anmeldetoken fehlt oder ist zu groß",401);
    return new Response(null,{status:302,headers:{Location:"/","Cache-Control":"no-store","Set-Cookie":setCookie(loginCookie,token,14400)}});
   }
   if(p==="/logout"&&req.method==="GET"){
    return new Response(null,{status:302,headers:{Location:"/cdn-cgi/access/logout","Cache-Control":"no-store","Set-Cookie":setCookie(loginCookie,"",0)}});
   }
   if(p==="/api/platform/evenings"&&req.method==="GET"){
    // Only the released schedule. Case data and participants stay in the room.
    if(!await optionalAccount(req,env,identity)&&!await trainingTicket(req,env))return error("Anmeldung erforderlich",401);
    const catalog=env.ROOMS.get(env.ROOMS.idFromName("shared-catalog-v1"));
    const response=await catalog.fetch(new Request("https://room.internal/catalog/plans",{headers:{"X-VS-Role":"control","X-VS-Expiry":String(Date.now()+60000)}}));
    if(!response.ok)return response;
    const plans=await response.json();
    return json(plans.filter(p=>!p.format&&p.released!==false).map(({id,title,date,startTime,courseId,course,steps})=>({
     id,title,date,startTime,courseId,course,minutes:steps.reduce((n,x)=>n+x.minutes,0)
    })));
   }
   if((p==="/account-status"||p==="/api/platform/me")&&req.method==="GET"){
    const m=await optionalAccount(req,env,identity);
    return json({loggedIn:!!m,name:m?.name||"",permissions:{pruefung:!!m?.pruefung,redaktion:!!m?.redaktion,admin:!!m?.admin},wissenLive:!!env.WISSEN_DB});
   }
   if(p.startsWith("/api/platform/workspace/")||p.startsWith("/praxisanleiter/nachweis")||p.startsWith("/verwaltung/training-tools")){
    const m=await optionalAccount(req,env,identity);
    const planning=req.method==="GET"&&["plans","templates","plan-cases"].some(k=>p==="/api/platform/workspace/"+k);
    const register=planning||p.startsWith("/praxisanleiter/nachweis")||p.startsWith("/api/platform/workspace/register")||["/api/platform/workspace/plan-save","/api/platform/workspace/plan-delete","/api/platform/workspace/template-save","/api/platform/workspace/template-delete","/api/platform/workspace/measure-add","/api/platform/workspace/measure-save"].includes(p);
    if(!m||!(register?(m.redaktion||m.admin):m.admin))return error("Keine Berechtigung",m?403:401);
    if(!p.startsWith("/api/")){
     if(!["GET","HEAD"].includes(req.method))return error("Methode nicht erlaubt",405);
     const allowed=register?["/praxisanleiter/nachweis.html","/praxisanleiter/nachweis.js","/praxisanleiter/nachweis.css"]:["/verwaltung/training-tools.html","/verwaltung/training-tools.js"];
     return allowed.includes(p)?secureAsset(await env.ASSETS.fetch(pathRequest(req,p.endsWith("/nachweis.css")?"/verwaltung/admin.css":p))):error("Nicht gefunden",404);
    }
    if(!env.ROOMS)return error("Raumspeicher fehlt",503);
    const action=p.slice("/api/platform/workspace/".length);
    const call=(name,path,method="GET",payload)=>env.ROOMS.get(env.ROOMS.idFromName(name)).fetch(new Request("https://room.internal/"+path,{method,headers:{"X-VS-Role":"control","X-VS-Expiry":String(Date.now()+60000)},body:payload===undefined?undefined:JSON.stringify(payload)}));
    if(action==="rooms"&&req.method==="GET"&&u.searchParams.has("id")){
     const id=u.searchParams.get("id");
     if(!dynamic(id))return error("Ungültige Raumnummer",400);
     const items=await (await lookup(env,{op:"public"})).json();
     if(!items.some(x=>x.id===id))return error("Raum nicht aktiv",404);
     return call("room-"+id,"room-status");
    }
    if(action==="rooms"&&req.method==="GET")return json(await Promise.all(["1","2","3"].map(async room=>({room,...await (await call("room-"+room,"room-status")).json()}))));
    if(action==="register-archives"&&req.method==="GET"){const rooms=await Promise.all(["room-3","room-3-b"].map(name=>call(name,"archives")));
     for(const response of rooms)if(!response.ok)return response;
     const results=await Promise.all(rooms.map(response=>response.json()));
     return json(results.flat().sort((a,b)=>b.archivedAt-a.archivedAt).filter(a=>!String(a.purpose).includes("RS-Prüfung")));}
    if(action==="register"&&req.method==="GET")return call("training-register-v1","register");
    if(action==="register"&&req.method==="POST"){
      const b=await body(req);
      if(b.runId&&b.kind!=="scenario")return error("Archiv nur für Szenarionachweise",400);
      if(b.kind==="scenario"&&b.runId){
       if(!/^[a-f0-9-]{36}$/.test(b.runId))return error("Archiv-ID ungültig",400);
       let r=await call("room-3","archive?id="+encodeURIComponent(b.runId));
       if(r.status===404)r=await call("room-3-b","archive?id="+encodeURIComponent(b.runId));
       if(!r.ok)return error("Training nicht verfügbar",404);
       const a=await r.json();if(a.examId||String(a.trainingMeta?.purpose).includes("RS-Prüfung"))return error("Prüfungsdaten werden nicht übernommen",400);
       b.title=a.caseName;b.date=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Vienna"}).format(new Date(a.archivedAt));
      }
      return call("training-register-v1","register","POST",b);
    }
    if(planning){
     if(action!=="plan-cases")return call("shared-catalog-v1","catalog/"+action);
     const cases=await call("shared-catalog-v1","catalog/cases");
     if(!cases.ok)return cases;
     return json((await cases.json()).map(({id,name,rsExamExample})=>({id,name,rsExamExample})));
    }
    if(["cases","history","trash","training-catalog"].includes(action)&&req.method==="GET")return call("shared-catalog-v1","catalog/"+action+u.search);
    if(["measure-save","measure-add","measure-delete","restore","plan-save","plan-delete","template-save","template-delete"].includes(action)&&req.method==="POST")return call("shared-catalog-v1","catalog/"+action,"POST",await body(req,["plan-save","template-save","measure-save","measure-add"].includes(action)?32768:8192));
    return error("Nicht gefunden",404);
   }
   if(p==="/verwaltung"||p.startsWith("/verwaltung/")){
    const m=await optionalAccount(req,env,identity);
    const page=["/verwaltung","/verwaltung/","/verwaltung/index.html"].includes(p);
    if(!m)return page?redirect("/login"):error("Anmeldung erforderlich",401);
    if(!m.admin)return error("Administratorberechtigung erforderlich",403);
    if(!["GET","HEAD"].includes(req.method))return error("Methode nicht erlaubt",405);
    if(p==="/verwaltung")return redirect("/verwaltung/");
    if(!page&&!["/verwaltung/admin.css","/verwaltung/admin.js"].includes(p))return error("Nicht gefunden",404);
    return secureAsset(await env.ASSETS.fetch(pathRequest(req,page?"/verwaltung/index.html":p)));
   }
   // The existing user APIs also serve the exam assignment picker. All remain admin-only.
   if(p==="/api/users"||p.startsWith("/api/users/")||p==="/pruefung/api/users"||p.startsWith("/pruefung/api/users/")){
    const m=await optionalAccount(req,env,identity);
    if(!m?.admin)return error("Administratorberechtigung erforderlich",m?403:401);
   }
   if(p==="/"&&u.searchParams.get("resume")==="control"&&validRoom(u.searchParams.get("room")))return redirect("/vitasim/"+u.search);
   if(p==="/vitasim")return redirect("/vitasim/");
   if(p==="/wissen")return redirect("/wissen/");
   if(p==="/praxisanleiter"||p==="/wissen/praxisanleiter.html")return redirect("/praxisanleiter/"+u.search);
   if(p==="/praxisanleiter/"||p==="/praxisanleiter/index.html")return secureAsset(await env.ASSETS.fetch(pathRequest(req,"/praxisanleiter/index.html")));
   if(p==="/pruefung")return redirect("/pruefung/");
   const secondary=/^\/api\/room\/(?:[3-9]|[1-9]\d{1,3})\/b\//.test(p);
   if(secondary&&p.endsWith("/login"))return error("Übungsraum zuerst anmelden",403);
   const r=(secondary?p.replace("/b/","/"):p).match(/^\/api\/room\/([1-9]\d{0,3})\/([a-z-]+)$/);
   if(r){
    if(!env.VITASIM)return error("VitaSim-Raumspeicher fehlt",503);
    if(dynamic(r[1]))env=await withRoom(env,r[1]);
    if(r[2]==="login"){if(req.method!=="POST")return error("Methode nicht erlaubt",405);return await roomLogin(req,env,r[1]);}
    if(["case-save","case-delete","archive-clear"].includes(r[2])){
     const editor=await optionalAccount(req,env,identity);
     if(!editor?.redaktion)return error("Persönliche Anmeldung mit Bearbeitungsrecht erforderlich",editor?403:401);
    }
    const listing=["plans","templates"].includes(r[2]);
    const guest=listing&&!await optionalAccount(req,env,identity);
    const runId=u.searchParams.get("run");
    if(guest&&(r[2]!=="plans"||!runId))return error("Persönliche Anmeldung erforderlich",401);
    // Forward only the room cookie, never the common Access credential or bearer token.
    if(r[2]==="socket"&&!ownOrigin(req))return error("Ursprung nicht erlaubt",403);
    const response=await env.VITASIM.fetch(pathRequest(req,p,roomCookieHeaders(req,r[1])));
    if(guest&&response.ok){
     // A room ticket permits execution of one released evening, never browsing the catalog.
     const rows=await response.json();
     return json(rows.filter(x=>x.id===runId&&x.released!==false&&!x.format&&!secondary));
    }
    if(r[2]==="logout"&&response.ok){const h=new Headers(response.headers);h.append("Set-Cookie",setCookie(ticketName(r[1]),"",0));return new Response(response.body,{status:response.status,headers:h});}
    return response;
   }
   if(p.startsWith("/vitasim/")||p.startsWith("/training/")){
    if(["/training/editor.html","/training/editor.js"].includes(p)){
     const editor=await optionalAccount(req,env,identity);
     if(!editor?.redaktion)return error("Persönliche Anmeldung mit Bearbeitungsrecht erforderlich",editor?403:401);
     if(!await trainingTicket(req,env))return p.endsWith(".html")?redirect("/vitasim/"):error("VitaSim-Zahlencode erforderlich",401);
    }
    const loginAssets=["/vitasim/monitor.html","/vitasim/monitor.js","/vitasim/monitor.css","/vitasim/","/vitasim/index.html","/vitasim/app.js","/vitasim/style.css","/vitasim/training-panel.js","/vitasim/home.js","/vitasim/entry.css","/vitasim/typography-unified.css"];
    if(!loginAssets.includes(p)&&!await trainingTicket(req,env)&&!(await optionalAccount(req,env,identity))?.pruefung)return p.endsWith(".html")?redirect("/vitasim/"):error("VitaSim-Zahlencode erforderlich",401);
    return secureAsset(await env.ASSETS.fetch(pathRequest(req,p==="/vitasim/"?"/vitasim/index.html":p)));
   }
   if(p.startsWith("/api/wissen/")){
    const sub=p.slice("/api/wissen".length);
    let editor;
    if(knowledgeWrite(sub,req.method)){editor=await optionalAccount(req,env,identity);if(!editor?.redaktion&&!editor?.admin)return error("Redaktionsberechtigung erforderlich",403);}
    const e=knowledgeEnv(env);e.ALLOWED_ORIGIN=u.origin;e.EDITOR_EMAIL=editor?.email;
    if(!e.CONTENT_DB)return error("Wissensdatenbank fehlt",503);
    const h=new Headers(req.headers);h.delete("Cookie");h.delete("Cf-Access-Jwt-Assertion");h.delete("Authorization");h.delete("X-Admin-Pin");
    return await knowledge.fetch(pathRequest(req,sub,h),e,ctx);
   }
   if(p.startsWith("/wissen/")){
    if(p.startsWith("/wissen/administration")){
     const user=await optionalAccount(req,env,identity);
     if(!user?.redaktion&&!user?.admin)return error("Redaktionsberechtigung erforderlich",403);
    }
    return secureAsset(await env.ASSETS.fetch(pathRequest(req,p==="/wissen/"?"/wissen/index.html":p)));
   }
   if(p.startsWith("/pruefung/")||p.startsWith("/questions-media/")||p.startsWith("/api/")&&!p.startsWith("/api/platform/")&&!p.startsWith("/api/room/")&&!p.startsWith("/api/wissen/")){
    const user=await optionalAccount(req,env,identity);
    if(!user?.pruefung)return p==="/pruefung/"?redirect("/login"):error("Prüfungsanmeldung erforderlich",user?403:401);
    // Original backend receives its original paths, including media and print routes.
    const path=p.startsWith("/pruefung/")?p.slice("/pruefung".length):p;
    const scoped={...env,ASSETS:{fetch:request=>env.ASSETS.fetch(pathRequest(request,"/pruefung"+(new URL(request.url).pathname==="/"?"/index.html":new URL(request.url).pathname)))}};
    return await exam.fetch(pathRequest(sessionRequest(req),path),scoped,ctx);
   }
   if(["/","/index.html","/style.css","/rs-nav.css","/rs-nav.js","/rs-dialog.js"].includes(p))return secureAsset(await env.ASSETS.fetch(pathRequest(req,p==="/"?"/index.html":p)));
   return error("Nicht gefunden",404);
  }catch(e){return error(e.status?e.message:"Plattform nicht verfügbar",e.status||500);}
 },async scheduled(event,env,ctx){if(env.WISSEN_DB)await knowledge.scheduled(event,knowledgeEnv(env),ctx);}};
}
