const enc=new TextEncoder(),dec=new TextDecoder();
export const ROOMS=["1","2","3"], ROLES=["control","monitor","ble"];
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll("+","-").replaceAll("/","_").replaceAll("=","");
const unb64=s=>Uint8Array.from(atob(s.replaceAll("-","+").replaceAll("_","/")),x=>x.charCodeAt(0));
const key=secret=>crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
export function ready(env,room){
  if(room&&room===env.dynamicRoom)return typeof env.SESSION_SECRET==="string"&&env.SESSION_SECRET.length>=32;
  const rooms=room==="3"||room===undefined?ROOMS:["1","2"];
  const values=[env.SESSION_SECRET,...rooms.flatMap(n=>ROLES.map(r=>env["ROOM"+n+"_"+r.toUpperCase()]))];
  return values.every(v=>typeof v==="string"&&v.length>=32)&&new Set(values).size===values.length;
}
export async function codeOK(env,room,role,code){
  if(!ready(env,room)||(!ROOMS.includes(room)&&room!==env.dynamicRoom)||!ROLES.includes(role)||typeof code!=="string"||code.length>256)return false;
  const k=await key(env.SESSION_SECRET),expected=await crypto.subtle.sign("HMAC",k,enc.encode(env["ROOM"+room+"_"+role.toUpperCase()]));
  return crypto.subtle.verify("HMAC",k,expected,enc.encode(code));
}
export async function issue(env,room,role,now=Date.now()){
  const msg=b64(enc.encode(JSON.stringify({room,role,sid:crypto.randomUUID(),exp:now+4*3600*1000,iat:now})));
  return msg+"."+b64(await crypto.subtle.sign("HMAC",await key(env.SESSION_SECRET),enc.encode(msg)));
}
export async function verify(env,token,room,now=Date.now()){
  try{
    if(!ready(env,room)||!token||token.length>1024)return null;
    const [msg,sig,...extra]=token.split(".");
    if(extra.length||!msg||!sig||!await crypto.subtle.verify("HMAC",await key(env.SESSION_SECRET),unb64(sig),enc.encode(msg)))return null;
    const p=JSON.parse(dec.decode(unb64(msg)));
    return p.room===room&&(ROOMS.includes(room)||room===env.dynamicRoom)&&ROLES.includes(p.role)&&Number.isFinite(p.exp)&&p.exp>now&&p.exp<=now+4*3600*1000?p:null;
  }catch{return null;}
}
export const cookieName=room=>"vs_cloud_room_"+room;
export function getToken(req,room){
  const found=(req.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith(cookieName(room)+"="));
  const bearer=req.headers.get("Authorization");
  return bearer?.startsWith("Bearer ")?bearer.slice(7):found?.slice(cookieName(room).length+1);
}
