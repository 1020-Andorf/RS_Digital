import engine from "../../app/server/services/simulation-engine.js";
import {CASES} from "./cases.mjs";
const {curveFactor, VALUE_KEYS}=engine;
export {VALUE_KEYS};
export const LIMIT_MS=4*60*60*1000;
const clone=x=>structuredClone(x);
export const RANGES={hr:[0,300],spo2:[0,100],rr:[0,100],systolic:[0,300],diastolic:[0,200],temp:[20,45],etco2:[0,20],glucose:[0,800]};
const keys=Object.keys(RANGES), curves=["linear","smooth","fast","delayed"];
const fail=m=>{throw Object.assign(Error(m),{status:400})};
const conflicts=m=>{throw Object.assign(Error(m),{status:409})};
const check=(k,v)=>{if(!keys.includes(k)||typeof v!=="number"||!Number.isFinite(v)||v<RANGES[k][0]||v>RANGES[k][1])fail("Ungültiger Vitalparameter: "+k);return v;};
export function initial(now=Date.now(),id="normal"){
  const p=CASES[id];if(!p)fail("Unbekannter Fall");
  const values=Object.fromEntries(keys.map(k=>[k,check(k,p.values[k])]));
  return {version:0,runId:crypto.randomUUID(),caseId:id,caseName:p.name||id,phase:"idle",startedAt:null,elapsedMs:0,at:now,values,visible:Object.fromEntries(keys.map(k=>[k,false])),transitions:{},rhythm:p.rhythm||"sinus",notes:[]};
}
export function advance(s,now=Date.now()){
  const out=clone(s);
  const end=out.startedAt===null?now:Math.min(now,out.startedAt+LIMIT_MS);
  if(out.phase==="running"){
    const dt=Math.max(0,end-out.at);
    out.elapsedMs+=dt;
    for(const [k,tr] of Object.entries(out.transitions)){
      tr.elapsedMs=Math.min(tr.durationMs,tr.elapsedMs+dt);
      out.values[k]=tr.start+(tr.target-tr.start)*curveFactor(tr.elapsedMs/tr.durationMs,tr.curve);
      if(tr.elapsedMs>=tr.durationMs)delete out.transitions[k];
    }
  }
  if(out.startedAt!==null&&now>=out.startedAt+LIMIT_MS&&["running","paused"].includes(out.phase)){out.phase="stopped";out.transitions={};}
  out.at=now;
  return out;
}
export function apply(old,cmd,now=Date.now()){
  if(!cmd||typeof cmd!=="object"||typeof cmd.type!=="string")fail("Befehl fehlt");
  if(!Number.isInteger(cmd.version)||cmd.version!==old.version)conflicts("Veralteter Stand – bitte erneut laden");
  const s=advance(old,now);
  const live=["running","paused"].includes(s.phase);
  const needLive=()=>{if(!live)conflicts("Training ist nicht aktiv");};
  switch(cmd.type){
    case "load":{
      if(live)conflicts("Training zuerst beenden");
      const next=initial(now,String(cmd.caseId||""));
      next.version=s.version+1;return next;
    }
    case "start":if(s.phase!=="idle")conflicts("Fall neu laden, um ein Training zu starten");s.phase="running";s.startedAt=now;break;
    case "pause":if(s.phase!=="running")conflicts("Training läuft nicht");s.phase="paused";break;
    case "resume":if(s.phase!=="paused")conflicts("Training ist nicht pausiert");s.phase="running";break;
    case "stop":needLive();s.phase="stopped";s.transitions={};break;
    case "set":{
      needLive();if(!cmd.values||typeof cmd.values!=="object"||Array.isArray(cmd.values))fail("Werte fehlen");
      for(const [k,v] of Object.entries(cmd.values)){s.values[k]=check(k,v);delete s.transitions[k];} break;
    }
    case "visibility":{
      needLive();if(!cmd.values||typeof cmd.values!=="object"||Array.isArray(cmd.values))fail("Freigabe fehlt");
      for(const [k,v] of Object.entries(cmd.values)){if(!keys.includes(k)||typeof v!=="boolean")fail("Ungültige Freigabe");s.visible[k]=v;}break;
    }
    case "transition":{
      needLive();const k=cmd.key, target=check(k,cmd.target);
      if(typeof cmd.seconds!=="number"||!Number.isFinite(cmd.seconds)||cmd.seconds<1||cmd.seconds>3600||!curves.includes(cmd.curve||"linear"))fail("Ungültige Verlaufsdauer oder Kurve");
      s.transitions[k]={start:s.values[k],target,durationMs:cmd.seconds*1000,elapsedMs:0,curve:cmd.curve||"linear"};break;
    }
    case "note":{
      needLive();const message=typeof cmd.text==="string"?cmd.text.trim():"";
      if(!message||message.length>500||s.notes.length>=250)fail("Notiz leer, zu lang oder Limit erreicht");
      s.notes.push({at:now,elapsedMs:s.elapsedMs,text:message});break;
    }
    default:fail("Unbekannter Befehl");
  }
  s.version++;return s;
}
export function view(s,role,now=Date.now()){
  const v=advance(s,now);
  if(role==="monitor"||role==="ble"){
    delete v.caseId;delete v.caseName;delete v.notes;
    for(const k of keys)if(!v.visible[k]||!["running","paused"].includes(v.phase)){v.values[k]=null;delete v.transitions[k];}
    if(!v.visible.hr||!["running","paused"].includes(v.phase))v.rhythm=null;
  }
  return v;
}
