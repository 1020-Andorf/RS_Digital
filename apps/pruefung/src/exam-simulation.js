import {assessments,measures,algorithms} from "../../vitasim/cloud/src/catalog.mjs";
import {examCategory} from "../../vitasim/cloud/src/exam-score.mjs";
import {protocolPdf} from "./exam-pdf.js";
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
const bad=(m,status=409)=>{throw Object.assign(Error(m),{status});};
const practice=u=>["admin","examiner"].includes(u.role);
const active="status IN ('active','review')";
const query=(env,q,...args)=>env.DB.prepare(q).bind(...args);
const one=(env,q,...args)=>query(env,q,...args).first();
const all=async(env,q,...args)=>(await query(env,q,...args).all()).results;
const uuid=/^[a-f0-9-]{36}$/;
const room=(env,station)=>env.ROOMS.get(env.ROOMS.idFromName("room-"+station));
const catalog=env=>env.ROOMS.get(env.ROOMS.idFromName("shared-catalog-v1"));
function internal(stub,path,id,data){
 const headers={"X-VS-Role":"control","X-VS-Expiry":String(Date.now()+60000)};
 if(id)headers["X-VS-Exam"]=id;
 return stub.fetch(new Request("https://room.internal/"+path,{method:data===undefined?"GET":"POST",headers,body:data===undefined?undefined:JSON.stringify(data)}));
}
async function read(p){const r=await p;const d=await r.json();if(!r.ok)bad(d.error||"VitaSim nicht verfügbar",r.status);return d;}
const roomCall=(env,e,path,data)=>read(internal(room(env,e.station),path,e.id,data));
const record=(env,id)=>read(internal(catalog(env),"catalog/case?id="+encodeURIComponent(id)));
const find=(env,session,station)=>one(env,"SELECT * FROM exam_simulations WHERE session_id=? AND station=? AND "+active,session,station);
const get=(env,id)=>one(env,"SELECT * FROM exam_simulations WHERE id=?",id);
function authorized(e,u){if(!e||!practice(u)||(e.owner_id!==u.id&&u.role!=="admin"))bad("Kein Zugriff auf diese Prüfung",403);}
const returnUrl=e=>"/pruefung/?session="+encodeURIComponent(e.session_id)+"&station="+e.station;
const remoteUrl=(e,run)=>"/training/remote.html?"+new URLSearchParams({room:String(e.station),exam:e.id,session:e.session_id,...(run?{review:run}:{})});
async function cleanPrevious(env,station){
 const lock=await read(internal(room(env,station),"exam-lock","probe"));
 if(!lock.id)return;
 const e=await get(env,lock.id);
 if(!e||!["released","cancelled"].includes(e.status))bad("Raum ist noch durch eine andere Prüfung belegt.");
 await roomCall(env,e,"exam-close",{});
}
async function start(env,u,session,station,b){
 let e=await find(env,session,station);
 if(e){authorized(e,u);if(e.status!=="active")bad("Bewertung bereits übernommen.");}
 else{
  if(!b||typeof b.po!=="string"||typeof b.go!=="string"||b.po===b.go||typeof b.caseId!=="string")bad("Genau zwei unterschiedliche Prüflinge, PO/GO und ein Szenario erforderlich.",400);
  const rec=await record(env,b.caseId),p=rec.preset;
  if(!examCategory(p,station))bad("Fall nicht für diese Station freigegeben.");
  const vi=b.variantIndex??null;
  if(vi!==null&&(!Number.isInteger(vi)||!p.variants?.[vi]))bad("Ungültige Variante",400);
  await cleanPrevious(env,station);
  const pair=await all(env,"SELECT id,version,attempt_id FROM station_results WHERE station=? AND attempt_id IN (?,?)",station,b.po,b.go);
  const po=pair.find(x=>x.attempt_id===b.po),go=pair.find(x=>x.attempt_id===b.go);
  if(!po||!go)bad("Prüflinge nicht gefunden.");
  const id=crypto.randomUUID();
  try{await env.DB.batch([
   query(env,"INSERT INTO exam_simulations(id,session_id,station,owner_id,po_result,go_result,po_version,go_version,case_id,case_revision,case_name,variant_index,variant_name) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",id,session,station,u.id,po.id,go.id,po.version,go.version,rec.id,rec.revision,p.name,vi,vi===null?"Standard":p.variants[vi].name),
   query(env,"INSERT INTO audit_events(actor_id,action,entity,entity_id) VALUES(?,'simulation_reserved','exam_simulation',?)",u.id,id)
  ]);}catch{bad("Raum oder Prüfling belegt, Rolle oder Identitätskontrolle nicht gültig. Bitte neu laden.");}
  e=await get(env,id);
 }
 // Recovery: if the DO already committed the start, never re-read a changed case.
 const lock=await read(internal(room(env,station),"exam-lock",e.id));
 let started;
 if(lock.id===e.id){const state=await roomCall(env,e,"state");started={runId:state.runId};}
 else{
  if(lock.id)bad("Raum belegt.");
  const rec=await record(env,e.case_id);
  if(rec.revision!==e.case_revision||!examCategory(rec.preset,station))bad("Fall geändert. Prüfung abbrechen und neu wählen.");
  started=await roomCall(env,e,"exam-start",{station,caseId:e.case_id,variantIndex:e.variant_index,preset:rec.preset,caseRevision:rec.revision});
 }
 await query(env,"UPDATE exam_simulations SET run_id=? WHERE id=? AND status='active'",started.runId,e.id).run();
 const state=await roomCall(env,e,"state");
 return json({url:remoteUrl(e,state.phase==="stopped"?state.runId:null)});
}
async function collect(env,e,u){
 authorized(e,u);
 if(e.status==="review"||e.status==="released")return json({url:returnUrl(e)});
 if(e.status!=="active")bad("Prüfung ist nicht aktiv.");
 const snapshot=await roomCall(env,e,"exam-collect",{});
 if(snapshot.runId!==e.run_id)bad("Falscher Simulationslauf.");
 const entries=[["PO",e.po_result],["GO",e.go_result]];
 try{await env.DB.batch([
  ...entries.map(([role,id])=>query(env,"INSERT INTO exam_simulation_protocols(simulation_id,result_id,points,report_json) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM exam_simulations WHERE id=? AND status='active')",e.id,id,snapshot.scores[role].points,JSON.stringify({role,rows:snapshot.scores[role].rows,diagnosis:snapshot.scores[role].diagnosis,diagnosisComment:snapshot.scores[role].diagnosisComment,context:snapshot.contexts?.[role]}),e.id)),
  query(env,"UPDATE exam_simulations SET status='review' WHERE id=? AND status='active'",e.id),
  query(env,"INSERT INTO audit_events(actor_id,action,entity,entity_id) VALUES(?,'simulation_scores_imported','exam_simulation',?)",u.id,e.id)
 ]);}catch{if((await get(env,e.id))?.status!=="review")bad("Übernahme fehlgeschlagen. Bitte erneut versuchen.");}
 if((await get(env,e.id))?.status!=="review")bad("Prüfung nicht mehr aktiv.");
 return json({url:returnUrl(e)});
}
async function details(env,e){
 const people=await all(env,`SELECT r.id,r.attempt_id,a.exam_number,c.first_name,c.last_name,p.points
 FROM station_results r JOIN exam_attempts a ON a.id=r.attempt_id JOIN candidates c ON c.id=a.candidate_id
 LEFT JOIN exam_simulation_protocols p ON p.result_id=r.id AND p.simulation_id=?
 WHERE r.id IN (?,?)`,e.id,e.po_result,e.go_result);
 return {id:e.id,status:e.status,caseName:e.case_name,variant:e.variant_name,people:people.map(p=>({...p,role:p.id===e.po_result?"PO":"GO"}))};
}
async function release(env,e,u,b){
 authorized(e,u);
 if(e.status==="released"){await roomCall(env,e,"exam-close",{}).catch(()=>{});return json({ok:true});}
 if(e.status!=="review"||b?.acknowledge!==true)bad("Persönliche Freigabe und vollständige Bewertung erforderlich.");
 const rows=await all(env,`SELECT p.*,a.exam_number,c.first_name,c.last_name,s.title,s.exam_date
 FROM exam_simulation_protocols p JOIN station_results r ON r.id=p.result_id JOIN exam_attempts a ON a.id=r.attempt_id
 JOIN candidates c ON c.id=a.candidate_id JOIN exam_sessions s ON s.id=a.session_id WHERE p.simulation_id=?`,e.id);
 if(rows.length!==2)bad("Zwei Protokolle erforderlich.");
 const plans=rows.map(row=>{
  const role=row.result_id===e.po_result?"PO":"GO",input=b[role];
  if(typeof input?.ko!=="boolean"||typeof input.description!=="string"||input.description.length>4000||typeof input.measures!=="string"||input.measures.length>2000)bad("Ungültiges Negativprotokoll",400);
  const negative=input.ko||row.points<151,description=input.description.trim();
  if(negative&&description.length<15)bad("Negativprotokoll für "+role+" erforderlich (mindestens 15 Zeichen).",400);
  const stored=JSON.parse(row.report_json);
  const report={id:row.result_id,station:e.station,name:row.first_name+" "+row.last_name,examNumber:row.exam_number,examTitle:row.title,examDate:row.exam_date,caseName:e.case_name,variant:e.variant_name,role,examiner:u.display_name||u.id,points:row.points,rows:stored.rows,diagnosis:stored.diagnosis,diagnosisComment:stored.diagnosisComment,context:stored.context,ko:input.ko,description:negative?description:"",measures:negative?input.measures.trim():"",releasedAt:new Date().toISOString()};
  return {row,role,negative,report,pdf:protocolPdf(report)};
 });
 // D1 batch is transactional. The migration guard verifies both records before
 // unlocking either; legacy edits cannot touch reserved results.
 const commands=[
  ...plans.map(x=>query(env,"UPDATE exam_simulation_protocols SET pdf_base64=? WHERE simulation_id=? AND result_id=? AND EXISTS(SELECT 1 FROM exam_simulations WHERE id=? AND status='review')",x.pdf,e.id,x.row.result_id,e.id)),
  query(env,"UPDATE exam_simulations SET status='released' WHERE id=? AND status='review'",e.id)
 ];
 for(const x of plans){
  const id=x.row.result_id,version=id===e.po_result?e.po_version:e.go_version;
  commands.push(query(env,`UPDATE station_results SET role=?,scenario=?,variant=?,points=?,ko_criterion=?,negative=?,legacy_scale=NULL,identity_checked=1,status='confirmed',confirmed_by=?,confirmed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),version=version+1 WHERE id=? AND version=? AND status='draft' AND EXISTS(SELECT 1 FROM exam_simulations WHERE id=? AND status='released')`,x.role==="PO"?"patient":"equipment",e.case_name,e.variant_name,x.row.points,+x.report.ko,+x.negative,u.id,id,version,e.id),
   query(env,"INSERT INTO station_confirmations(result_id,examiner_id,method,result_version) SELECT id,?,'access_authenticated',version FROM station_results WHERE id=? AND status='confirmed' AND version=? AND confirmed_by=? AND EXISTS(SELECT 1 FROM exam_simulations WHERE id=? AND status='released')",u.id,id,version+1,u.id,e.id));
  if(x.negative)commands.push(query(env,"INSERT INTO negative_reports(id,result_id,description,measures,authored_by) SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM exam_simulations WHERE id=? AND status='released')",crypto.randomUUID(),id,x.report.description,x.report.measures,u.id,e.id));
 }
 commands.push(query(env,"DELETE FROM station_active_slots WHERE session_id=? AND station=? AND attempt_id IN(SELECT attempt_id FROM station_results WHERE id IN (?,?)) AND EXISTS(SELECT 1 FROM exam_simulations WHERE id=? AND status='released')",e.session_id,e.station,e.po_result,e.go_result,e.id),query(env,"INSERT INTO audit_events(actor_id,action,entity,entity_id) VALUES(?,'simulation_released','exam_simulation',?)",u.id,e.id));
 try{await env.DB.batch(commands);}catch{if((await get(env,e.id))?.status!=="released")bad("Freigabe konnte nicht gespeichert werden. Bitte neu laden.");}
 if((await get(env,e.id))?.status!=="released")bad("Prüfung wurde inzwischen geändert.");
 // If this call fails, the next start safely clears the already released room.
 await roomCall(env,e,"exam-close",{}).catch(()=>{});
 return json({ok:true});
}
export async function protocol(env,u,id){
 if(!["admin","examiner","commission"].includes(u.role))bad("Keine Protokollberechtigung",403);
 const p=await one(env,"SELECT p.pdf_base64 FROM exam_simulation_protocols p JOIN exam_simulations e ON e.id=p.simulation_id WHERE p.result_id=? AND e.status='released'",id);
 if(!p?.pdf_base64)bad("Protokoll noch nicht freigegeben",404);
 return new Response(Uint8Array.from(atob(p.pdf_base64),c=>c.charCodeAt(0)),{headers:{"Content-Type":"application/pdf","Content-Disposition":"attachment; filename=\"RS-Praxisprotokoll.pdf\"","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
}
export async function simulationApi(req,env,u,session,station,action,id,remote){
 if(!env.ROOMS)bad("VitaSim nicht verfügbar",503);
 if(!practice(u))bad("Keine Praxisberechtigung",403);
 station=Number(station);
 if(![1,2].includes(station))bad("Kein Prüfungsraum",400);
 const method=req.method,url=new URL(req.url);
 const body=async()=>{const t=await req.text();if(t.length>20000)bad("Anfrage zu groß",413);try{return JSON.parse(t);}catch{bad("Ungültiges JSON",400);}};
 if(action==="cases"&&method==="GET"){
  const list=await read(internal(catalog(env),"catalog/cases"));
  return json({cases:list.filter(p=>examCategory(p,station)).map(p=>({id:p.id,name:p.name,variants:p.variants}))});
 }
 if(action==="status"&&method==="GET"){
  const e=await find(env,session,station);if(!e)return json({simulation:null});
  authorized(e,u);return json({simulation:await details(env,e)});
 }
 if(action==="start"&&method==="POST")return start(env,u,session,station,await body());
 if(!id||!uuid.test(id))bad("Prüfung fehlt",400);
 const e=await get(env,id);
 if(!e||e.session_id!==session||e.station!==station)bad("Prüfung nicht gefunden",404);
 authorized(e,u);
 if(action==="collect"&&method==="POST")return collect(env,e,u);
 if(action==="release"&&method==="POST")return release(env,e,u,await body());
 if(action==="cancel"&&method==="POST"){
  const b=await body();if(b.confirm!==true||!["active","review"].includes(e.status))bad("Abbruch nicht möglich");
  // First win the D1 race against release; then remove the matching DO reservation.
  await env.DB.batch([
   query(env,"UPDATE exam_simulations SET status='cancelled' WHERE id=? AND "+active,e.id),
   query(env,"DELETE FROM exam_simulation_protocols WHERE simulation_id=? AND EXISTS(SELECT 1 FROM exam_simulations WHERE id=? AND status='cancelled')",e.id,e.id),
   query(env,"INSERT INTO audit_events(actor_id,action,entity,entity_id) SELECT ?,'simulation_cancelled','exam_simulation',id FROM exam_simulations WHERE id=? AND status='cancelled'",u.id,e.id)
  ]);
  if((await get(env,e.id))?.status!=="cancelled")bad("Prüfung inzwischen freigegeben.");
  await roomCall(env,e,"exam-close",{}).catch(()=>{});
  return json({ok:true});
 }
 if(action!=="remote"||e.status!=="active")bad("Prüfung nicht mehr aktiv.");
 if(remote==="report-pdf"&&method==="GET"){
  const role=url.searchParams.get("role");if(!["PO","GO"].includes(role))bad("Ungültige Rolle",400);
  const snapshot=await roomCall(env,e,"exam-preview",{});if(snapshot.runId!==e.run_id)bad("Falscher Simulationslauf.");
  const resultId=role==="PO"?e.po_result:e.go_result;
  const row=await one(env,`SELECT a.exam_number,c.first_name,c.last_name,s.title,s.exam_date FROM station_results r JOIN exam_attempts a ON a.id=r.attempt_id JOIN candidates c ON c.id=a.candidate_id JOIN exam_sessions s ON s.id=a.session_id WHERE r.id=?`,resultId);
  const score=snapshot.scores[role],pdf=protocolPdf({id:resultId,station:e.station,name:row.first_name+" "+row.last_name,examNumber:row.exam_number,examTitle:row.title,examDate:row.exam_date,caseName:e.case_name,variant:e.variant_name,role,examiner:u.display_name||u.id,...score,context:snapshot.contexts?.[role],preview:true});
  return new Response(Uint8Array.from(atob(pdf),c=>c.charCodeAt(0)),{headers:{"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="RS-Praxisprotokoll-'+role+'-Entwurf.pdf"',"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
 }
 if(remote==="training-catalog"&&method==="GET")return json({assessments,measures,algorithms});
 if(remote==="cases"&&method==="GET")return json([{id:e.case_id,name:e.case_name}]);
 if(remote==="case"&&method==="GET"&&url.searchParams.get("id")===e.case_id)return json(await record(env,e.case_id));
 if(["state","archive","room-status"].includes(remote)&&method==="GET")return internal(room(env,station),remote+url.search,e.id);
 if(["action","archive-save","presentation","presentation-pair"].includes(remote)&&method==="POST")return internal(room(env,station),remote,e.id,await body());
 bad("Nicht erlaubte Prüfungsfunktion",403);
}
