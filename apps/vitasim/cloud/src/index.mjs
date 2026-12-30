import {directory} from "./rooms.mjs";
import {publicDisplay,makeDisplay} from "./presentation.mjs";
import {examCategory,examScores,examReportContext} from "./exam-score.mjs";
import {updateArchive} from "./archive.mjs";
import {ROOMS,ROLES,ready,codeOK,issue,verify,cookieName,getToken} from "./auth.mjs";
import {initial,apply,view,advance,settleAutomation,alarmAt} from "./state.mjs";
import {Catalogue, MAX_CASE_BODY, measures, assessments, algorithms} from "./catalog.mjs";
const json=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff",...headers}});
const err=(message,status)=>json({ok:false,error:message},status);
const sameOrigin=(req,url)=>req.headers.get("Origin")===url.origin;
const parse=async (req,limit=8192)=>{
  if(Number(req.headers.get("Content-Length")||0)>limit||!req.body)throw Error("Zu groß oder leer");
  const reader=req.body.getReader(),decoder=new TextDecoder();let size=0,s="";
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();throw Error("Zu groß");}s+=decoder.decode(value,{stream:true});}return JSON.parse(s+decoder.decode());}
  finally{reader.releaseLock();}
};
export default {
  async fetch(req,env){
    const u=new URL(req.url);
    if(!u.pathname.startsWith("/api/"))return env.ASSETS.fetch(req);
    if(req.method!=="GET"&&req.method!=="POST")return err("Methode nicht erlaubt",405);
    if(req.method==="POST"&&!sameOrigin(req,u))return err("Origin nicht erlaubt",403);
    const secondary=u.pathname.startsWith("/api/room/"+(env.dynamicRoom||"3")+"/b/");
    if(secondary)u.pathname=u.pathname.replace("/b/","/");
    const match=u.pathname.match(/^\/api\/room\/([1-9]\d{0,3})\/(login|logout|state|room-status|action|socket|cases|case|case-save|case-delete|training-catalog|archives|archive|archive-save|archive-clear|presence|observation|plans|templates|presentation|presentation-pair|presentation-media)$/);
    if(!match)return err("Nicht gefunden",404);
    const [,room,action]=match;
    if(!ROOMS.includes(room)&&room!==env.dynamicRoom)return err("Raum nicht gefunden",404);
    const training=room==="3"||room===env.dynamicRoom;
    if(secondary&&(action==="login"||action.startsWith("presentation")))return err("Nur im Hauptraum verfügbar",403);
    if(!ready(env,room))return err("Raum noch nicht eingerichtet",503);
    if(action==="login"&&req.method==="POST"){
      let b;try{b=await parse(req);}catch{return err("Ungültige Anfrage",400);}
      if(b?.role==="monitor"&&typeof b.pairCode==="string"){
        if(!/^\d{4}$/.test(b.pairCode))return err("Kopplungscode ungültig",401);
        const stub=env.ROOMS.get(env.ROOMS.idFromName("room-"+room));
        const r=await stub.fetch(new Request("https://room.internal/presentation-redeem",{method:"POST",headers:{"X-VS-Role":"monitor","X-VS-Expiry":String(Date.now()+60000)},body:JSON.stringify({code:b.pairCode})}));
        if(!r.ok)return r;
      }else if(!await codeOK(env,room,b?.role,b?.code))return err("Anmeldung fehlgeschlagen",401);
      if(!training&&b.role==="control")return err("Prüfungsraum – Steuerung ausschließlich über Digitale RS Prüfung",403);
      const token=await issue(env,room,b.role);
      return json({ok:true,role:b.role},200,{"Set-Cookie":cookieName(room)+"="+token+"; Path=/api/room/"+room+"/; Max-Age=14400; Secure; HttpOnly; SameSite=Strict"});
    }
    if(action==="logout"&&req.method==="POST")return json({ok:true},200,{"Set-Cookie":cookieName(room)+"=; Path=/api/room/"+room+"/; Max-Age=0; Secure; HttpOnly; SameSite=Strict"});
    const p=await verify(env,getToken(req,room),room);
    if(!p)return err("Anmeldung erforderlich",401);
    if(secondary&&p.role!=="control")return err("Ausbilderzugang erforderlich",403);
    // Also reject already issued ordinary control cookies for reserved exam rooms.
    if(!training&&p.role==="control")return err("Prüfungsraum – Steuerung ausschließlich über Digitale RS Prüfung",403);
    const catalogActions=["cases","case","case-save","case-delete","training-catalog","plans","templates"];
    if(catalogActions.includes(action)){
      if(p.role!=="control")return err("Keine Berechtigung",403);
      const isWrite=["case-save","case-delete"].includes(action);
      if(req.method!==(isWrite?"POST":"GET"))return err("Methode nicht erlaubt",405);

      let body;if(isWrite){try{body=JSON.stringify(await parse(req,action==="case-save"?MAX_CASE_BODY:8192));}catch{return err("Ungültige Anfrage oder Fallpaket zu groß (maximal 3 MiB)",413);}}
      const stub=env.ROOMS.get(env.ROOMS.idFromName("shared-catalog-v1"));
      const response=await stub.fetch(new Request("https://room.internal/catalog/"+action+u.search,{method:req.method,headers:{"X-VS-Role":p.role,"X-VS-Expiry":String(p.exp)},body}));
      if(action==="plans"&&response.ok)return json((await response.json()).filter(plan=>plan.released!==false));
      return response;
    }
    if(["archives","archive","room-status"].includes(action)&&(p.role!=="control"||req.method!=="GET"))return err("Keine Berechtigung",403);
    if(["archive-save","archive-clear"].includes(action)&&(p.role!=="control"||req.method!=="POST"))return err("Keine Berechtigung",403);
    if(["action","presence","observation"].includes(action)&&(p.role!=="control"||req.method!=="POST"))return err("Keine Berechtigung",403);
    if(action==="socket"&&(req.method!=="GET"||!sameOrigin(req,u)))return err("Origin nicht erlaubt",403);
    if(action==="presentation"&&!((p.role==="control"&&req.method==="POST")||(p.role==="monitor"&&req.method==="GET")))return err("Keine Berechtigung",403);
    if(action==="presentation-pair"&&(p.role!=="control"||req.method!=="POST"))return err("Keine Berechtigung",403);
    if(action==="presentation-media"&&(p.role!=="monitor"||req.method!=="GET"))return err("Keine Berechtigung",403);
    if(!["state","room-status","socket","action","archives","archive","archive-save","archive-clear","presence","observation","presentation","presentation-pair","presentation-media"].includes(action))return err("Nicht gefunden",404);
    if(action==="state"&&req.method!=="GET")return err("Methode nicht erlaubt",405);
    const h=new Headers(req.headers);
    h.delete("Authorization");h.delete("Cookie");h.delete("X-VS-Exam");h.delete("X-VS-Device");h.set("X-VS-Room",room);if(training&&p.role==="control")h.set("X-VS-Device",p.sid||getToken(req,room).split(".")[1]);if(p.role==="monitor")h.set("X-VS-Device",p.sid||getToken(req,room).split(".")[1]);h.set("X-VS-Role",p.role);h.set("X-VS-Expiry",String(p.exp));
    let body; if(req.method==="POST"){try{
      const data=await parse(req);
      // Fall-Definition comes only from the authorized shared catalogue.
      delete data.preset;delete data.measureCatalog;delete data.caseRevision;delete data.planContext;delete data.pair;
      if(["pairPoll","pairCancel"].includes(data.type)&&!secondary)return err("Nur für Patient B",403);
      if(action==="action"&&["load","startCase"].includes(data.type)){
        const c=env.ROOMS.get(env.ROOMS.idFromName("shared-catalog-v1"));
        const result=await c.fetch(new Request("https://room.internal/catalog/case?id="+encodeURIComponent(data.caseId),{headers:{"X-VS-Role":"control","X-VS-Expiry":String(p.exp)}}));
        if(!result.ok)return result;
        const rec=await result.json();data.preset=rec.preset;data.caseRevision=rec.revision;
        if(data.type==="startCase"&&data.planId){
          const plans=await c.fetch(new Request("https://room.internal/catalog/plans",{headers:{"X-VS-Role":"control","X-VS-Expiry":String(p.exp)}}));if(!plans.ok)return plans;
          const plan=(await plans.json()).find(x=>x.id===data.planId&&x.revision===data.planRevision);
          const step=Number.isInteger(data.planStep)&&plan?.steps[data.planStep];
          if(plan?.released===false||!step||step.kind!=="case"||(secondary?step.caseB:step.caseId)!==rec.id||!["Übungsabend","RS-Prüfung"].includes(data.purpose))return err("Übungsabend geändert – bitte aktualisieren",409);
          if(data.together===true&&step.caseB&&plan.format&&training){
            data.pair=secondary?"wait":"start";
          }
          data.planContext={id:plan.id,revision:plan.revision,title:plan.title,course:plan.course,step:data.planStep,...(step.caseB?{patient:secondary?"B":"A"}:{})};
        }
      }
      if(action==="action"&&["load","startCase","freeStart"].includes(data.type)){
        const c=env.ROOMS.get(env.ROOMS.idFromName("shared-catalog-v1"));
        const r=await c.fetch(new Request("https://room.internal/catalog/training-catalog",{headers:{"X-VS-Role":"control","X-VS-Expiry":String(p.exp)}}));if(!r.ok)return r;data.measureCatalog=(await r.json()).measures;
      }
      body=JSON.stringify(data);
    }catch{return err("Ungültige Anfrage",400);}}
    h.delete("Content-Length");
    const stub=env.ROOMS.get(env.ROOMS.idFromName(secondary?"room-"+room+"-b":"room-"+room));
    return stub.fetch(new Request("https://room.internal/"+action+u.search,{method:req.method,headers:h,body}));
  }
};
export class TrainingRoom {
  constructor(ctx,env){this.ctx=ctx;this.env=env;this.tail=Promise.resolve();}
  async stored(){let state=await this.ctx.storage.get("snapshot");if(!state){state=initial();await this.ctx.storage.put("snapshot",state);}return state;}
  serial(fn){const run=this.tail.then(fn);this.tail=run.catch(()=>{});return run;}
  // Session identities are signed by the worker, never provided by the browser.
  // A short lease survives page navigation and expires when a device disappears.
  async presence(device,leave=false,now=Date.now()){
    const current=(await this.ctx.storage.get("instructors"))||{owner:null,devices:[]};
    const devices=current.devices.filter(d=>d.until>now&&(!leave||d.id!==device));
    if(!leave){
      const existing=devices.find(d=>d.id===device);
      if(existing)existing.until=now+35000;
      else {if(devices.length>=16)throw Object.assign(Error("Zu viele Ausbilder im Raum"),{status:429});devices.push({id:device,until:now+35000});}
    }
    const owner=devices.some(d=>d.id===current.owner)?current.owner:devices[0]?.id||null;
    await this.ctx.storage.put("instructors",{owner,devices});
    return {controller:owner===device,count:devices.length};
  }
  async fetch(req){
    const role=req.headers.get("X-VS-Role"),exp=Number(req.headers.get("X-VS-Expiry")),path=new URL(req.url).pathname;
    if(!ROLES.includes(role)||!Number.isFinite(exp)||exp<=Date.now())return err("Keine Berechtigung",403);
    return this.serial(async()=>{
      if(path==="/directory"&&role==="control")return directory(this.ctx.storage,this.env,await parse(req));
      if(path==="/revoke"&&role==="control"){
        for(const ws of this.ctx.getWebSockets())try{ws.close(1008,"Raumzugang geändert");}catch{}
        this.pendingPair=null;
        await this.ctx.storage.delete(["instructors","presentation-pair"]);
        return json({ok:true});
      }
      if(path.startsWith("/catalog/")){
        if(role!=="control")return err("Keine Berechtigung",403);
        const catalog=new Catalogue(this.ctx.storage);
        try{
          if(path==="/catalog/plans"&&req.method==="GET")return json(await catalog.plans());
          if(path==="/catalog/templates"&&req.method==="GET")return json(await catalog.plans(true));
          if(path==="/catalog/template-save"&&req.method==="POST")return json(await catalog.savePlan(await parse(req,32768),true));
          if(path==="/catalog/template-delete"&&req.method==="POST")return json(await catalog.deletePlan(await parse(req),true));
          if(path==="/catalog/plan-save"&&req.method==="POST")return json(await catalog.savePlan(await parse(req,32768)));
          if(path==="/catalog/plan-delete"&&req.method==="POST")return json(await catalog.deletePlan(await parse(req)));
          if(path==="/catalog/training-catalog"&&req.method==="GET")return json({measures:await catalog.measureCatalog(),assessments,algorithms});
          if(path==="/catalog/measure-add"&&req.method==="POST")return json(await catalog.saveMeasure(await parse(req,32768),true));
          if(path==="/catalog/measure-delete"&&req.method==="POST")return json(await catalog.deleteMeasure(await parse(req,8192)));
          if(path==="/catalog/measure-save"&&req.method==="POST")return json(await catalog.saveMeasure(await parse(req,32768)));
          if(path==="/catalog/history"&&req.method==="GET")return json(await catalog.history(new URL(req.url).searchParams.get("id")));
          if(path==="/catalog/trash"&&req.method==="GET")return json(await catalog.trash());
          if(path==="/catalog/restore"&&req.method==="POST"){const r=await catalog.restore(await parse(req));return json({id:r.id,revision:r.revision});}
          if(path==="/catalog/cases"&&req.method==="GET")return json(await catalog.list());
          if(path==="/catalog/case"&&req.method==="GET"){const rec=await catalog.record(new URL(req.url).searchParams.get("id"));return rec?json(rec):err("Fall nicht gefunden",404);}
          if(path==="/catalog/case-save"&&req.method==="POST")return json(await catalog.save(await parse(req,MAX_CASE_BODY)));
          if(path==="/catalog/case-delete"&&req.method==="POST")return json(await catalog.remove(await parse(req)));
          return err("Nicht gefunden",404);
        }catch(e){return err(e.status?e.message:"Fall konnte nicht verarbeitet werden",e.status||500);}
      }
      if(path==="/register"&&role==="control"){
        try{
          const people=await this.ctx.storage.list({prefix:"person:"}),entries=await this.ctx.storage.list({prefix:"entry:"});
          if(req.method==="GET")return json({people:[...people.values()],entries:[...entries.values()]});
          if(req.method!=="POST")return err("Methode nicht erlaubt",405);
          const b=await parse(req),str=(v,n)=>typeof v==="string"?v.trim().slice(0,n):"";
          if(b.type==="person"){
            const course=str(b.course,150),name=str(b.name,100);if(!course||!name||people.size>=500)return err("Kurs, Name oder Teilnehmerlimit prüfen",400);
            const id=crypto.randomUUID();await this.ctx.storage.put("person:"+id,{id,course,name});
          }else if(b.type==="entry"){
            const person=people.get("person:"+b.person),title=str(b.title,150),note=str(b.note,1000),date=str(b.date,10);
            if(!person||!title||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!["skill","scenario","goal"].includes(b.kind)||entries.size>=3000)return err("Eintrag oder Limit prüfen",400);
            const runId=str(b.runId,36);if(runId&&[...entries.values()].some(e=>e.person===person.id&&e.runId===runId))return err("Training bereits zugeordnet",409);
            const id=crypto.randomUUID();await this.ctx.storage.put("entry:"+id,{id,person:person.id,title,note,date,kind:b.kind,runId,...(b.kind==="goal"?{goalStatus:"open"}:{})});
          }else if(b.type==="goal-status"){
            const e=entries.get("entry:"+b.id);if(!e||e.kind!=="goal"||!["open","working","done"].includes(b.status))return err("Ungültiges Lernziel",400);
            await this.ctx.storage.put("entry:"+e.id,{...e,goalStatus:b.status});
          }else if(b.type==="remove"){
            if(b.confirm!=="LÖSCHEN")return err("Löschbestätigung fehlt",400);
            await this.ctx.storage.delete(["person:"+b.person]);
            const keys=[...entries].filter(([,e])=>e.person===b.person).map(([k])=>k);for(let i=0;i<keys.length;i+=100)await this.ctx.storage.delete(keys.slice(i,i+100));
          }else return err("Unbekannter Eintrag",400);
          return json({ok:true});
        }catch(e){return err("Ausbildungsnachweis konnte nicht gespeichert werden",400);}
      }
      if(path==="/room-status"&&role==="control"&&req.method==="GET"){
        const s=await this.settle(await this.stored()),leases=await this.ctx.storage.get("instructors"),devices=(leases?.devices||[]).filter(d=>d.until>Date.now());
        const exam=req.headers.get("X-VS-Exam");if(exam&&s.examId!==exam)return err("Prüfungsraum nicht zugeordnet",409);
        const sockets=this.ctx.getWebSockets().filter(ws=>ws.readyState==null||ws.readyState===1).map(ws=>ws.deserializeAttachment()).filter(a=>a?.exp>Date.now());
        const ready=this.pendingPair,info=ready?.cmd.planContext;
        const pairReady=ready&&ready.until>Date.now()&&ready.exp>Date.now()&&ready.cmd.version===s.version&&leases?.owner===ready.device
          ?{id:info.id,revision:info.revision,step:info.step}:undefined;
        return json({pairReady,checkedAt:Date.now(),phase:s.phase,reserved:!!s.examId,controller:devices.some(d=>d.id===leases?.owner),observers:Math.max(0,devices.length-1),monitors:sockets.filter(a=>a.role==="monitor").length+((await this.ctx.storage.get("presentation-leases"))||[]).filter(d=>d.until>Date.now()).length,ble:sockets.filter(a=>a.role==="ble").length});
      }
      const examId=req.headers.get("X-VS-Exam");
      let reserved=await this.stored();
      if(path==="/presentation-redeem"&&role==="monitor"&&req.method==="POST"){
        const b=await parse(req),pair=await this.ctx.storage.get("presentation-pair");
        if(!pair||pair.until<=Date.now()||pair.attempts>=3)return err("Kopplungscode abgelaufen. Neuen Code erstellen.",401);
        if(b.code!==pair.code){pair.attempts++;await this.ctx.storage.put("presentation-pair",pair);return err("Kopplungscode falsch",401);}
        await this.ctx.storage.delete(["presentation-pair"]);return json({ok:true});
      }
      if(path==="/exam-lock"&&role==="control"&&examId)return json({id:reserved.examId||null});
      if(path==="/exam-start"&&role==="control"&&examId&&req.method==="POST"){
        try{
          if(await this.ctx.storage.get("exam-closed:"+examId))return err("Prüfung bereits beendet",409);
          if(reserved.examId===examId)return json({runId:reserved.runId});
          if(reserved.examId||["running","paused"].includes(reserved.phase))return err("Raum belegt",409);
          const cmd=await parse(req,1024*1024);
          if(!examCategory(cmd.preset,cmd.station))return err("Fall nicht für diese Prüfungsstation freigegeben",409);
          const next=apply(reserved,{type:"startCase",version:reserved.version,caseId:cmd.caseId,variantIndex:cmd.variantIndex,caseRevision:cmd.caseRevision,purpose:"RS-Prüfung",participants:[{name:"Prüfling PO",role:"PO"},{name:"Prüfling GO",role:"GO"}]},Date.now(),cmd.preset);
          next.examId=examId;
          await this.ctx.storage.put("snapshot",next);
          for(const ws of this.ctx.getWebSockets()){try{if(ws.deserializeAttachment()?.role==="control")ws.close(1008,"Prüfungsraum reserviert");}catch{}}
          await this.schedule(next);this.broadcast(next);return json({runId:next.runId});
        }catch(e){return err(e.status?e.message:"Prüfungsstart fehlgeschlagen",e.status||400);}
      }
      if(path==="/exam-close"&&role==="control"&&examId&&req.method==="POST"){
        await this.ctx.storage.put("exam-closed:"+examId,true);
        if(reserved.examId===examId){
          const next={...initial(),version:reserved.version+1};
          await this.ctx.storage.put("snapshot",next);await this.ctx.storage.delete("exam-archive:"+examId);
          await this.schedule(next);this.broadcast(next);
        }
        return json({ok:true});
      }
      if(examId&&reserved.examId!==examId)return err("Prüfungsraum nicht mehr verfügbar",409);
      if(reserved.examId&&role==="control"&&examId!==reserved.examId)return err("Raum für digitale Prüfung reserviert",403);
      if(["/exam-collect","/exam-preview"].includes(path)&&examId&&role==="control"&&req.method==="POST"){
        try{
          reserved=await this.settle(reserved);
          const archive=await this.ctx.storage.get("exam-archive:"+examId);
          if(!archive||archive.runId!==reserved.runId)return err("Prüfung noch nicht beendet",409);
          const scores=examScores(archive);
          if(path==="/exam-collect"&&!archive.examFrozen){archive.examFrozen=true;await this.ctx.storage.put("exam-archive:"+examId,archive);}
          return json({runId:archive.runId,scores,contexts:Object.fromEntries(["PO","GO"].map(r=>[r,examReportContext(archive,r)]))});
        }catch(e){return err(e.status?e.message:"Bewertung nicht verfügbar",e.status||400);}
      }
      const device=req.headers.get("X-VS-Device");
      if(path==="/observation"&&role==="control"&&device&&!examId&&req.method==="POST"){
        try{
          const b=await parse(req,24576),id=b.runId;
          if(!/^[a-f0-9-]{36}$/.test(id||"")||!(reserved.runId===id&&reserved.startedAt!==null)&&!await this.ctx.storage.get("archive-meta:"+id))return err("Training nicht mehr verfügbar",404);
          const key="observers:"+id,rows=(await this.ctx.storage.get(key))||[],own=rows.find(x=>x.device===device);
          if(!own&&rows.length>=16)return err("Beobachterlimit erreicht",409);
          if(!Number.isSafeInteger(b.revision)||b.revision<0)return err("Ungültige Revision",400);
          if(own&&b.revision<=own.revision)return json({ok:true});
          const groups=["3S","EE","A","B","C","D","E","APP","MASS","KOM","RE"],entries=Object.fromEntries(groups.filter(k=>b.rows?.[k]).map(k=>{const r=b.rows[k];return [k,{mark:["yes","partial","no"].includes(r.mark)?r.mark:"",comment:String(r.comment||"").slice(0,500),time:/^\d{2,3}:\d{2}$/.test(r.time)?r.time:""}];}));
          const record={device,revision:b.revision,label:own?.label||"Beobachter "+(rows.length+1),rows:entries,text:String(b.text||"").slice(0,4000)};
          await this.ctx.storage.put(key,own?rows.map(r=>r.device===device?record:r):[...rows,record]);return json({ok:true});
        }catch{return err("Beobachtung konnte nicht gespeichert werden",400);}
      }
      if(path==="/presence"&&role==="control"&&device&&req.method==="POST"){
        try{const cmd=await parse(req);return json(await this.presence(device,cmd.leave===true));}
        catch(e){return err(e.message,e.status||400);}
      }
      if(device&&["/action","/archive-save","/archive-clear","/presentation","/presentation-pair"].includes(path)&&req.method==="POST"){
        try{if(!(await this.presence(device)).controller)return err("Dieser Raum wird bereits von einem anderen Ausbilder gesteuert.",403);}
        catch(e){return err(e.message,e.status||400);}
      }
      if(path==="/archives"&&role==="control"){
        const rows=await this.ctx.storage.list({prefix:"archive-meta:"});
        return json([...rows.values()].sort((a,b)=>b.archivedAt-a.archivedAt));
      }
      if(path==="/archive"&&role==="control"){
        const id=new URL(req.url).searchParams.get("id");if(!/^[a-f0-9-]{36}$/.test(id||""))return err("Ungültige Archiv-ID",400);
        const row=await this.ctx.storage.get(examId?"exam-archive:"+examId:"archive:"+id);return row&&row.runId===id?json(examId?row:{...row,observers:((await this.ctx.storage.get("observers:"+id))||[]).map(({device,revision,...r})=>r)}):err("Nicht gefunden",404);
      }
      if(path==="/archive-clear"&&role==="control"&&req.method==="POST"){
        try{
          const cmd=await parse(req);
          if(cmd.confirm!=="LEEREN")return err("Löschbestätigung fehlt",400);
          const old=await this.settle(await this.stored());
          if(["running","paused"].includes(old.phase))return err("Laufendes Training zuerst beenden.",409);
          // Reset only the ended room snapshot so a deleted session cannot be re-archived.
          if(old.phase==="stopped"){
            const next={...initial(),version:old.version+1};
            await this.ctx.storage.put("snapshot",next);await this.schedule(next);this.broadcast(next);
          }
          let count=0;
          // Read the small index entries only; delete record and index together
          // in bounded batches (128 storage keys maximum per delete).
          for(;;){
            const rows=await this.ctx.storage.list({prefix:"archive-meta:",limit:40}),keys=[...rows.keys()];
            if(!keys.length)break;
            await this.ctx.storage.delete(keys.flatMap(k=>[k,"archive:"+k.slice("archive-meta:".length),"observers:"+k.slice("archive-meta:".length)]));
            count+=keys.length;
          }
          return json({ok:true,deleted:count});
        }catch(e){return err(e.status?e.message:"Archiv konnte nicht vollständig geleert werden. Bitte erneut versuchen.",e.status||500);}
      }
      if(path==="/archive-save"&&role==="control"&&req.method==="POST"){
        try{
          const cmd=await parse(req);
          if(!/^[a-f0-9-]{36}$/.test(cmd.id||""))return err("Ungültige Archiv-ID",400);
          const key=examId?"exam-archive:"+examId:"archive:"+cmd.id,old=await this.ctx.storage.get(key);
          if(!old||old.runId!==cmd.id)return err("Nicht gefunden",404);
          if(old.examFrozen)return err("Bewertung bereits übernommen",409);
          const next=updateArchive(old,{...cmd, id:cmd.criterion},Date.now());
          await this.ctx.storage.put(key,next);return json(examId?next:{...next,observers:((await this.ctx.storage.get("observers:"+cmd.id))||[]).map(({device,revision,...r})=>r)});
        }catch(e){return err(e.status?e.message:"Archivänderung fehlgeschlagen",e.status||400);}
      }
      let state=await this.stored();
      const settled=await this.settle(state);
      state=settled;
      if(path==="/presentation-pair"&&role==="control"&&req.method==="POST"){
        const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%10000).padStart(4,"0"),until=Date.now()+3*60000;
        await this.ctx.storage.put("presentation-pair",{code,until,attempts:0});return json({code,until});
      }
      if(path==="/presentation"&&role==="control"&&req.method==="POST"){
        try{
          const b=await parse(req),needsRecord=["dispatch","intro-image","training-image","finding"].includes(b.mode);
          let rec=null;
          if(needsRecord&&!state.examId){
            const id=["dispatch","intro-image"].includes(b.mode)?b.caseId:state.caseId;
            const r=await this.env.ROOMS.get(this.env.ROOMS.idFromName("shared-catalog-v1")).fetch(new Request("https://room.internal/catalog/case?id="+encodeURIComponent(id),{headers:{"X-VS-Role":"control","X-VS-Expiry":String(exp)}}));
            if(!r.ok)return err("Fallmedien nicht verfügbar",404);rec=await r.json();
          }
          if(b.runId!==undefined&&b.runId!==state.runId)return err("Szenario gewechselt",409);
          const p=await makeDisplay(state,b,rec);await this.ctx.storage.put("presentation",p);return json({ok:true,mode:p.mode});
        }catch(e){return err(e.message||"Monitoransicht konnte nicht geändert werden",400);}
      }
      if((path==="/presentation"||path==="/presentation-media")&&role==="monitor"&&req.method==="GET"){
        const p=await this.ctx.storage.get("presentation"),d=publicDisplay(state,p);
        if(path==="/presentation"){
          if(device){const now=Date.now(),leases=((await this.ctx.storage.get("presentation-leases"))||[]).filter(x=>x.until>now),own=leases.find(x=>x.id===device);if(own&&own.until-now<10000){own.until=now+15000;await this.ctx.storage.put("presentation-leases",leases);}else if(!own&&leases.length<32){leases.push({id:device,until:now+15000});await this.ctx.storage.put("presentation-leases",leases);}}
          return json(d);
        }
        if(!d.media||d.id!==new URL(req.url).searchParams.get("id"))return err("Bild nicht mehr freigegeben",404);
        const r=await this.env.ROOMS.get(this.env.ROOMS.idFromName("shared-catalog-v1")).fetch(new Request("https://room.internal/catalog/case?id="+encodeURIComponent(p.media.caseId),{headers:{"X-VS-Role":"control","X-VS-Expiry":String(exp)}}));
        if(!r.ok)return err("Bild nicht verfügbar",404);
        const rec=await r.json(),img=rec.revision===p.media.revision&&rec.images.find(x=>x.name===p.media.name);
        return img?json({data:img.data}):err("Bild nicht verfügbar",404);
      }
      if(path==="/state"&&req.method==="GET"){
        if(examId&&new URL(req.url).searchParams.get("version")===String(state.version))return json({unchanged:true});
        return json(view(state,role));
      }
      // Only the primary room can reach the internal commit path. Never exposed by the router.
      if((path==="/action"||path==="/paired-start")&&req.method==="POST"&&role==="control"){
        try{
          let cmd=await parse(req,1024*1024);
          const old=advance(state),now=Date.now();
          let startAt=now,committed=null;
          const pending=this.pendingPair;
          if(path==="/paired-start"){
            const info=pending?.cmd.planContext,lease=await this.ctx.storage.get("instructors");
            if(!pending||pending.until<now||pending.exp<=now||lease?.owner!==pending.device||
               !lease.devices.some(x=>x.id===pending.device&&x.until>now)||
               info.id!==cmd.id||info.revision!==cmd.revision||info.step!==cmd.step||
               !Number.isSafeInteger(cmd.startAt)||Math.abs(now-cmd.startAt)>8000)
              return err("Patient B muss für diesen Programmpunkt bereit sein.",409);
            startAt=cmd.startAt;committed=pending;cmd=pending.cmd;
          }else if(cmd.type==="pairPoll"||cmd.type==="pairCancel"){
            if(this.pairResult?.device===device&&this.pairResult.token===cmd.token&&this.pairResult.runId===state.runId)
              return json({started:state.runId});
            if(!pending||pending.token!==cmd.token||pending.device!==device)return json({waiting:false});
            if(cmd.type==="pairCancel"||pending.until<now||pending.cmd.version!==state.version){
              this.pendingPair=null;return json({waiting:false});
            }
            pending.until=now+10000;return json({waiting:true});
          }
          if(examId&&(["load","startCase","freeStart","setup","start"].includes(cmd.type)||state.phase==="stopped"))return err("Prüfungsszenario ist fest zugeordnet",409);
          state=apply(state,cmd,startAt,["load","startCase"].includes(cmd.type)?cmd.preset:undefined);
          if(!committed&&cmd.pair==="wait"){
            if(!device||cmd.planContext?.patient!=="B")return err("Ungültige Zuordnung",403);
            const token=crypto.randomUUID();
            this.pendingPair={cmd,device,token,exp,until:now+10000};
            return json({waiting:true,token});
          }
          if(cmd.pair==="start"){
            if(!device||cmd.planContext?.patient!=="A")return err("Ungültige Zuordnung",403);
            const other=this.env.ROOMS.get(this.env.ROOMS.idFromName("room-"+(req.headers.get("X-VS-Room")||"3")+"-b"));
            const result=await other.fetch(new Request("https://room.internal/paired-start",{method:"POST",
              headers:{"X-VS-Role":"control","X-VS-Expiry":String(exp)},
              body:JSON.stringify({...cmd.planContext,startAt})}));
            if(!result.ok)return result;
          }
          const completed=cmd.type==="stop"?state:["load","startCase"].includes(cmd.type)&&old.phase==="stopped"?old:null;
          if(completed&&completed.startedAt!==null){
            const key=completed.examId?"exam-archive:"+completed.examId:"archive:"+completed.runId;
            const existing=await this.ctx.storage.get(key);
            if(!existing){
              const archive={...completed,archivedAt:Date.now()};
              const meta={id:completed.runId,caseName:completed.caseName,elapsedMs:completed.elapsedMs,archivedAt:archive.archivedAt,purpose:completed.trainingMeta?.purpose||"",plan:completed.trainingMeta?.plan||null};
              await this.ctx.storage.put(completed.examId?{"snapshot":state,[key]:archive}:{"snapshot":state,[key]:archive,["archive-meta:"+completed.runId]:meta});
            }else await this.ctx.storage.put("snapshot",state);
          }else await this.ctx.storage.put("snapshot",state);
          if(committed){this.pairResult={device:committed.device,token:committed.token,runId:state.runId};this.pendingPair=null;}
          await this.schedule(state);this.broadcast(state);return committed?json({ok:true}):json(view(state,role));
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
  async schedule(state){
    // No periodic wakeups: next deadline, delayed action, or threshold crossing only.
    if(typeof this.ctx.storage.setAlarm!=="function")return;
    const at=alarmAt(state),old=await this.ctx.storage.getAlarm();
    if(at===null){if(old!==null)await this.ctx.storage.deleteAlarm();}
    else if(old!==at)await this.ctx.storage.setAlarm(at);
  }
  async settle(old){
    const {state,changed}=settleAutomation(old);
    if(!changed)return old;
    if(state.phase==="stopped"&&old.phase!=="stopped"&&state.startedAt!==null){
      const archive={...state,archivedAt:Date.now()};
      const meta={id:state.runId,caseName:state.caseName,elapsedMs:state.elapsedMs,archivedAt:archive.archivedAt,purpose:state.trainingMeta?.purpose||"",plan:state.trainingMeta?.plan||null};
      await this.ctx.storage.put(state.examId?{snapshot:state,["exam-archive:"+state.examId]:archive}:{snapshot:state,["archive:"+state.runId]:archive,["archive-meta:"+state.runId]:meta});
    }else await this.ctx.storage.put("snapshot",state);
    await this.schedule(state);this.broadcast(state);return state;
  }
  async alarm(){return this.serial(async()=>{
    const old=await this.stored(),s=await this.settle(old);
    // If a threshold was crossed without firing a rule, advance the scheduling cursor
    // without saving every intermediate value. Persist only when another boundary is needed.
    if(s===old){const advanced=advance(old);await this.schedule(advanced);}
  });}
  broadcast(state){
    for(const ws of this.ctx.getWebSockets()){
      try{
        const {role,exp}=ws.deserializeAttachment()||{};
        if(!ROLES.includes(role)||exp<=Date.now()||(state.examId&&role==="control")){ws.close(1008,"Anmeldung abgelaufen");continue;}
        ws.send(JSON.stringify({type:"state",data:view(state,role)}));
      }catch{try{ws.close(1011,"Verbindung verloren")}catch{}}
    }
  }
  webSocketMessage(ws){ws.close(1008,"Nur lesender Live-Kanal");}
  webSocketClose(){}
  webSocketError(ws){try{ws.close(1011,"Fehler")}catch{}}
}
