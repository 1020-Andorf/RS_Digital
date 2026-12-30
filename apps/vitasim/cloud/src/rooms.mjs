// Accessed only by the platform router, through an internal Durable Object stub.
export const dynamic=id=>/^(?:[4-9]|[1-9]\d{1,3})$/.test(id);
const result=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
const bad=(message,status=400)=>result({error:message},status);
const random=()=>crypto.randomUUID().replaceAll("-","")+crypto.randomUUID().replaceAll("-","");
const publicRoom=({id,name,location})=>({id,name,location});
const summary=r=>({...publicRoom(r),active:r.active,version:r.version});
async function tag(secret,value){
 const enc=new TextEncoder();
 const key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC",key,enc.encode(value))),b=>b.toString(16).padStart(2,"0")).join("");
}
export async function directory(storage,env,data){
 const {op,id,pin}=data;
 const ids=await storage.get("ids")||[];
 if(op==="public"||op==="list"){
  const rooms=await Promise.all(ids.map(n=>storage.get("profile:"+n)));
  return result(op==="list"?rooms.map(summary):rooms.filter(r=>r.active).map(({id,name})=>({id,name})));
 }
 const create=op==="create";
 if(create&&ids.length>=128)return bad("Maximale Raumanzahl erreicht.");
 if(!create&&!ids.includes(id))return bad("Raum nicht gefunden",404);
 const next=await storage.get("nextRoom")??Math.max(3,...ids.map(Number))+1;
 if(create&&next>9999)return bad("Keine freien Raumnummern.");
 const n=create?String(next):id,key="profile:"+n;
 const old=create?null:await storage.get(key);
 if(op==="resolve"){
  if(!old.active)return bad("Raum deaktiviert",403);
  return result({session:old.session,control:old.control,monitor:old.monitor,ble:old.ble});
 }
 if(op==="login"){
  if(!old.active)return bad("Raum deaktiviert",403);
  const window=Math.floor(Date.now()/600000);
  const attempts=old.window===window?old.attempts+1:1;
  if(attempts>12)return bad("Zu viele Anmeldungen. Bitte später erneut versuchen.",429);
  await storage.put(key,{...old,window,attempts});
  if(await tag(env.SESSION_SECRET,n+":"+pin)!==old.pin)return bad("Zahlencode ungültig",401);
  return result({ok:true});
 }
 if(op==="ble")return result({ble:old.ble});
 if(op==="delete"){
  if(old.version!==data.version||data.confirm!==n)return bad("Raumnummer oder Version stimmt nicht.",409);
  for(const suffix of ["","-b"]){
   const stub=env.ROOMS.get(env.ROOMS.idFromName("room-"+n+suffix));
   const response=await stub.fetch(new Request("https://room.internal/room-status",{headers:{"X-VS-Role":"control","X-VS-Expiry":String(Date.now()+30000)}}));
   if(!response.ok||["running","paused"].includes((await response.json()).phase))return bad("Training zuerst beenden.",409);
  }
  await revoke();
  await storage.put({ids:ids.filter(x=>x!==n),nextRoom:next,[key]:{deleted:true}});
  return result({ok:true});
 }
 if(!create&&op!=="update")return bad("Ungültige Aktion");
 if(!create&&old.version!==data.version)return bad("Raum wurde inzwischen geändert. Bitte neu laden.",409);
 const name=String(data.name||"").trim(),location=String(data.location||"").trim();
 if(!name||name.length>60||location.length>80||typeof data.active!=="boolean")return bad("Raumdaten prüfen");
 if((create||pin)&&!/^\d{6,8}$/.test(pin))return bad("Bitte 6 bis 8 Ziffern eingeben.");
 if(!env.SESSION_SECRET||env.SESSION_SECRET.length<32)return bad("Sitzungsschlüssel fehlt",503);
 const reset=create||!!pin||old.active!==data.active||data.rotate===true;
 const profile={id:n,name,location,active:data.active,version:(old?.version||0)+1,
  session:reset?random():old.session,control:reset?random():old.control,monitor:reset?random():old.monitor,
  ble:create||data.rotate===true?random():old.ble,pin:pin?await tag(env.SESSION_SECRET,n+":"+pin):old.pin,
  attempts:old?.attempts||0,window:old?.window||0};
 await storage.put({[key]:profile,...(create?{ids:[...ids,n],nextRoom:next+1}:{})});
 if(reset&&!create)await revoke();
 async function revoke(){
  for(const suffix of ["","-b"]){
   const stub=env.ROOMS.get(env.ROOMS.idFromName("room-"+n+suffix));
   const response=await stub.fetch(new Request("https://room.internal/revoke",{method:"POST",headers:{"X-VS-Role":"control","X-VS-Expiry":String(Date.now()+30000)}}));
   if(!response.ok)throw Error("Raumverbindungen prüfen.");
  }
 }
 return result(summary(profile));
}
export function lookup(env,data){
 const stub=env.ROOMS.get(env.ROOMS.idFromName("training-directory-v1"));
 return stub.fetch(new Request("https://room.internal/directory",{method:"POST",headers:{"X-VS-Role":"control","X-VS-Expiry":String(Date.now()+30000)},body:JSON.stringify(data)}));
}
