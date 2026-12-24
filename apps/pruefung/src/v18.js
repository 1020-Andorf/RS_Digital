import {apiJson} from './v05.js';
const fail=(m,s=400)=>apiJson({error:m},s);
const uuid=()=>crypto.randomUUID();
const asText=(v,n=200)=>typeof v==='string'?v.trim().slice(0,n):'';
const checksum=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,'0')).join('');
const practiceDone=async(env,id)=>{
 const r=await env.DB.prepare("SELECT station,status,legacy_scale FROM effective_station_results WHERE attempt_id=?").bind(id).all();
 return r.results.length===2&&[1,2].every(s=>r.results.some(x=>x.station===s&&x.status==='confirmed'&&x.legacy_scale!==20));
};
const activeAttempt=async(env,id)=>env.DB.prepare(`SELECT a.id,a.session_id,a.exam_number,a.status,a.archived_at,s.status AS session_status,s.archived_at AS session_archived,c.first_name,c.last_name,c.email
 FROM exam_attempts a JOIN exam_sessions s ON s.id=a.session_id JOIN candidates c ON c.id=a.candidate_id WHERE a.id=?`).bind(id).first();
export async function scopedUser(env,u,sessionId){
 if(u.role==='admin')return u;
 const row=await env.DB.prepare(`SELECT function FROM exam_user_assignments WHERE session_id=? AND user_id=? ORDER BY CASE function WHEN 'commission' THEN 1 WHEN 'examiner' THEN 2 WHEN 'observer' THEN 3 ELSE 4 END LIMIT 1`).bind(sessionId,u.id).first();
 if(!row)return null;
 return {...u,role:row.function==='observer'?'reader':row.function,permissions:row.function==='observer'?['question_observer']:[],function:row.function};
}
export async function listAssignments(env,u,sessionId){
 if(u.role!=='admin')return fail('Nur Administration',403);
 const rows=await env.DB.prepare(`SELECT a.session_id,a.user_id,a.function,u.display_name,u.email,u.initials,u.active FROM exam_user_assignments a JOIN app_users u ON u.id=a.user_id WHERE a.session_id=? ORDER BY u.display_name`).bind(sessionId).all();
 return apiJson({assignments:rows.results});
}
export async function assignUser(env,u,sessionId,b){
 if(u.role!=='admin')return fail('Nur Administration',403);
 if(!b||typeof b.user_id!=='string'||!['examiner','observer','commission','reader'].includes(b.function))return fail('Benutzer und Funktion auswählen');
 const exists=await env.DB.prepare('SELECT id,active,pruefung FROM app_users WHERE id=?').bind(b.user_id).first();
 const s=await env.DB.prepare('SELECT id FROM exam_sessions WHERE id=? AND archived_at IS NULL').bind(sessionId).first();
 if(!exists||!exists.active||!exists.pruefung||!s)return fail('Aktiver Benutzer oder Termin fehlt',409);
 await env.DB.batch([
  env.DB.prepare('DELETE FROM exam_user_assignments WHERE session_id=? AND user_id=?').bind(sessionId,b.user_id),
  env.DB.prepare('INSERT INTO exam_user_assignments(session_id,user_id,function,assigned_by) VALUES(?,?,?,?)').bind(sessionId,b.user_id,b.function,u.id),
  env.DB.prepare("INSERT INTO audit_events(actor_id,action,entity,entity_id,new_value) VALUES(?,'exam_function_assigned','exam_session',?,?)").bind(u.id,sessionId,JSON.stringify({user_id:b.user_id,function:b.function}))
 ]);
 return apiJson({ok:true});
}
export async function unassignUser(env,u,sessionId,userId){
 if(u.role!=='admin')return fail('Nur Administration',403);
 await env.DB.batch([
  env.DB.prepare('DELETE FROM exam_user_assignments WHERE session_id=? AND user_id=?').bind(sessionId,userId),
  env.DB.prepare("INSERT INTO audit_events(actor_id,action,entity,entity_id,new_value) VALUES(?,'exam_function_removed','exam_session',?,?)").bind(u.id,sessionId,JSON.stringify({user_id:userId}))
 ]);
 return apiJson({ok:true});
}
export async function eligibility(env,u,id){
 const a=await activeAttempt(env,id);if(!a)return fail('Laufzettel nicht gefunden',404);
 if(a.archived_at||a.session_archived||a.status!=='active'||a.session_status!=='active')return fail('Prüfungsantritt nicht aktiv',409);
 const done=await practiceDone(env,id);
 const prep=await env.DB.prepare('SELECT status FROM question_preparations WHERE attempt_id=?').bind(id).first();
 return apiJson({practice_done:done,preparation_ready:prep?.status==='ready',preparation_status:prep?.status||null});
}
export async function checkPreparationReady(env,id){
 const a=await activeAttempt(env,id);
 return !!a&&!a.archived_at&&!a.session_archived&&a.status==='active'&&a.session_status==='active'&&await practiceDone(env,id);
}
export async function checkCommissionReady(env,id){
 if(!await checkPreparationReady(env,id))return false;
 const prep=await env.DB.prepare('SELECT status FROM question_preparations WHERE attempt_id=?').bind(id).first();
 return prep?.status==='ready';
}
export async function negativeReports(env,u,id){
 if(!['admin','examiner','commission'].includes(u.role))return fail('Nicht berechtigt',403);
 const rows=await env.DB.prepare(`SELECT r.station,r.id AS result_id,r.points,r.ko_criterion,r.negative,r.status,n.description,n.measures,n.recorded_at,n.authored_by
 FROM effective_station_results r LEFT JOIN negative_reports n ON n.result_id=r.id AND n.correction_revision=COALESCE((SELECT MAX(revision) FROM station_result_corrections WHERE result_id=r.id),0) WHERE r.attempt_id=? ORDER BY r.station`).bind(id).all();
 return apiJson({stations:rows.results});
}
export async function saveNegativeReport(env,u,resultId,b){
 if(!['admin','examiner'].includes(u.role))return fail('Praxisberechtigung erforderlich',403);
 const r=await env.DB.prepare('SELECT * FROM effective_station_results WHERE id=?').bind(resultId).first();
 if(!r||r.status!=='confirmed'||!r.negative)return fail('Nur negativ abgeschlossene Bewertungen',409);
 const description=asText(b?.description,4000),measures=asText(b?.measures,2000);
 if(description.length<15||typeof b?.description!=='string'||b.description.length>4000)return fail('Negativgrund mit mindestens 15 Zeichen erforderlich');
 const revision=await env.DB.prepare('SELECT COALESCE(MAX(revision),0) AS rev FROM station_result_corrections WHERE result_id=?').bind(resultId).first();
 const already=await env.DB.prepare('SELECT result_id FROM negative_reports WHERE result_id=? AND correction_revision=?').bind(resultId,revision.rev).first();
 if(already)return fail('Negativprotokoll ist bereits gesperrt; Korrektur über die Prüfungsleitung',409);
 await env.DB.batch([
  env.DB.prepare('INSERT INTO negative_reports(id,result_id,correction_revision,description,measures,authored_by) VALUES(?,?,?,?,?,?)').bind(uuid(),resultId,revision.rev,description,measures,u.id),
  env.DB.prepare("INSERT INTO audit_events(actor_id,action,entity,entity_id,new_value) VALUES(?,'negative_report_confirmed','station_result',?,?)").bind(u.id,resultId,JSON.stringify({length:description.length}))
 ]);
 return apiJson({ok:true});
}
export async function stationCorrection(env,u,resultId,b){
 if(u.role!=='admin')return fail('Nur Prüfungsleitung',403);
 const prev=await env.DB.prepare('SELECT * FROM effective_station_results WHERE id=?').bind(resultId).first();
 if(!prev||prev.status!=='confirmed'||prev.legacy_scale===20)return fail('Nur bestätigte Bewertungen mit 200-Punkte-Skala korrigierbar',409);
 const a=await activeAttempt(env,prev.attempt_id);
 if(!a||a.archived_at||a.session_archived)return fail('Prüfung archiviert',409);
 const points=b?.points,role=b?.role,scenario=asText(b?.scenario,120),variant=asText(b?.variant,120),ko=b?.ko_criterion,reason=asText(b?.reason,1000);
 if(!Number.isInteger(points)||points<0||points>200||!['patient','equipment'].includes(role)||!scenario||!variant||typeof ko!=='boolean'||reason.length<10||typeof b.reason!=='string'||b.reason.length>1000)return fail('Korrektur unvollständig oder Begründung zu kurz',400);
 const other=await env.DB.prepare('SELECT role FROM effective_station_results WHERE attempt_id=? AND station<>? AND status=\'confirmed\'').bind(prev.attempt_id,prev.station).first();
 if(other?.role===role)return fail('PO/GO muss zwischen beiden Stationen wechseln',409);
 const nextRevision=await env.DB.prepare('SELECT COALESCE(MAX(revision),0)+1 AS rev FROM station_result_corrections WHERE result_id=?').bind(resultId).first();
 if(nextRevision.rev>100)return fail('Zu viele Korrekturen',409);
 const negative=points<151||ko;
 // A previous negative report no longer counts as complete if the effective result was changed; require documentation again on changed negative assessment.
 await env.DB.batch([
  env.DB.prepare('INSERT INTO station_result_corrections(id,result_id,revision,role,scenario,variant,points,ko_criterion,negative,reason,prior_json,approved_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').bind(uuid(),resultId,nextRevision.rev,role,scenario,variant,points,ko?1:0,negative?1:0,reason,JSON.stringify({role:prev.role,scenario:prev.scenario,variant:prev.variant,points:prev.points,ko_criterion:prev.ko_criterion,negative:prev.negative,correction_id:prev.correction_id}),u.id),
  env.DB.prepare("INSERT INTO commission_rechecks(attempt_id,cause) SELECT ?,'Praxisbewertung korrigiert' WHERE EXISTS(SELECT 1 FROM commission_grades WHERE attempt_id=?) ON CONFLICT(attempt_id) DO UPDATE SET required_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),cause=excluded.cause,cleared_at=NULL,cleared_by=NULL").bind(prev.attempt_id,prev.attempt_id),
  env.DB.prepare("UPDATE document_versions SET status='superseded' WHERE attempt_id=? AND status='current'").bind(prev.attempt_id),
  env.DB.prepare("INSERT INTO audit_events(actor_id,action,entity,entity_id,new_value) VALUES(?,'station_result_corrected','station_result',?,?)").bind(u.id,resultId,JSON.stringify({revision:nextRevision.rev,reason,points,ko,negative}))
 ]);
 return apiJson({ok:true,revision:nextRevision.rev,requires_recheck:true});
}
export async function reopenCommissionGrades(env,u,id,b){
 if(u.role!=='admin')return fail('Nur Prüfungsleitung',403);
 const reason=asText(b?.reason,1000);
 if(reason.length<10||typeof b.reason!=='string'||b.reason.length>1000)return fail('Begründung mit mindestens zehn Zeichen erforderlich');
 const a=await activeAttempt(env,id);
 if(!a||a.archived_at||a.session_archived)return fail('Archivierte Prüfung nicht bearbeitbar',409);
 const g=await env.DB.prepare('SELECT attempt_id FROM commission_grades WHERE attempt_id=?').bind(id).first();
 if(!g)return fail('Noch keine bestätigten Kommissionsnoten',409);
 const pending=await env.DB.prepare('SELECT attempt_id FROM commission_rechecks WHERE attempt_id=? AND cleared_at IS NULL').bind(id).first();
 if(pending)return fail('Erneute Beurteilung bereits offen',409);
 await env.DB.batch([
  env.DB.prepare("INSERT INTO commission_rechecks(attempt_id,cause) VALUES(?,?) ON CONFLICT(attempt_id) DO UPDATE SET cause=excluded.cause,required_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),cleared_at=NULL,cleared_by=NULL").bind(id,reason),
  env.DB.prepare("UPDATE document_versions SET status='superseded' WHERE attempt_id=? AND status='current'").bind(id),
  env.DB.prepare("INSERT INTO audit_events(actor_id,action,entity,entity_id,new_value) VALUES(?,'commission_regrade_requested','exam_attempt',?,?)").bind(u.id,id,JSON.stringify({reason}))
 ]);
 return apiJson({ok:true,recheck_required:true});
}
export async function commissionRegrade(env,u,id,b){
 if(!['admin','commission'].includes(u.role))return fail('Kommissionsberechtigung erforderlich',403);
 const correction=await env.DB.prepare('SELECT cause FROM commission_rechecks WHERE attempt_id=? AND cleared_at IS NULL').bind(id).first();
 if(!correction)return fail('Keine offene Wiederbeurteilung vorhanden',409);
 if(!await checkCommissionReady(env,id))return fail('Prüfung nicht freigegeben',409);
 const checked=await env.DB.prepare('SELECT verified_at FROM commission_identity_checks WHERE attempt_id=? AND actor_id=?').bind(id,u.id).first();
 if(!checked||Date.now()-Date.parse(checked.verified_at)>30*60*1000||b?.acknowledge!==true)return fail('Erneute persönliche Identitätsprüfung und Bestätigung erforderlich',409);
 const keys=['practice1','practice2','oral1','oral2','oral3'];
 if(keys.some(k=>!Number.isInteger(b?.[k])||b[k]<1||b[k]>5)||asText(b?.reason,1000).length<10)return fail('Fünf Noten und Begründung erforderlich');
 const stations=await env.DB.prepare('SELECT station,negative FROM effective_station_results WHERE attempt_id=? ORDER BY station').bind(id).all();
 if(stations.results.length!==2||stations.results.some(r=>r.negative&&b['practice'+r.station]!==5))return fail('Negative Praxisbeurteilung erfordert Note 5',409);
 const negative=keys.some(k=>b[k]===5),average=negative?null:keys.reduce((sum,k)=>sum+b[k],0)/5;
 const count=await env.DB.prepare('SELECT COALESCE(MAX(revision),0)+1 AS rev FROM commission_grade_revisions WHERE attempt_id=?').bind(id).first();
 await env.DB.batch([
  env.DB.prepare('INSERT INTO commission_grade_revisions(id,attempt_id,revision,practice1,practice2,oral1,oral2,oral3,average,reason,recorded_by) VALUES(?,?,?,?,?,?,?,?,?,?,?)').bind(uuid(),id,count.rev,...keys.map(k=>b[k]),average,asText(b.reason,1000),u.id),
  env.DB.prepare("UPDATE commission_rechecks SET cleared_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),cleared_by=? WHERE attempt_id=? AND cleared_at IS NULL").bind(u.id,id),
  env.DB.prepare("INSERT INTO audit_events(actor_id,action,entity,entity_id,new_value) VALUES(?,'commission_regraded','exam_attempt',?,?)").bind(u.id,id,JSON.stringify({revision:count.rev,grades:keys.map(k=>b[k])}))
 ]);
 return apiJson({ok:true,negative,average});
}
export async function completionCheck(env,u,id){
 if(!['admin','commission'].includes(u.role))return fail('Nur Kommission und Prüfungsleitung',403);
 const a=await activeAttempt(env,id);if(!a)return fail('Nicht gefunden',404);
 const r=await env.DB.prepare('SELECT id,station,status,negative,legacy_scale FROM effective_station_results WHERE attempt_id=?').bind(id).all();
 const p=await env.DB.prepare('SELECT status,lagebild_text FROM question_preparations WHERE attempt_id=?').bind(id).first();
 const g=await env.DB.prepare('SELECT attempt_id FROM effective_commission_grades WHERE attempt_id=?').bind(id).first();
 const recheck=await env.DB.prepare('SELECT cause FROM commission_rechecks WHERE attempt_id=? AND cleared_at IS NULL').bind(id).first();
 const negatives=r.results.filter(x=>x.negative&&x.status==='confirmed');
 let missing=[];
 if(a.archived_at||a.session_archived)missing.push('Prüfung archiviert');
 for(const st of [1,2])if(!r.results.some(x=>x.station===st&&x.status==='confirmed'&&x.legacy_scale!==20))missing.push(`Praxis ${st} nicht abgeschlossen`);
 if(p?.status!=='ready')missing.push('Fragenvorbereitung nicht freigegeben');
 if(!p?.lagebild_text?.trim())missing.push('Lagebild fehlt');
 if(!g)missing.push('Kommissionsnoten fehlen');
 if(recheck)missing.push('Erneute Kommissionsbeurteilung nach Korrektur ausständig');
 for(const neg of negatives){const n=await env.DB.prepare('SELECT result_id FROM negative_reports WHERE result_id=? AND correction_revision=COALESCE((SELECT MAX(revision) FROM station_result_corrections WHERE result_id=?),0)').bind(neg.id,neg.id).first();if(!n)missing.push(`Negativprotokoll Praxis ${neg.station} fehlt`)}
 return apiJson({ready:missing.length===0,missing,negative:negatives.length>0});
}
export async function sealDocument(env,u,id,report){
 if(!['admin','commission'].includes(u.role))return fail('Nicht berechtigt',403);
 const check=await completionCheck(env,u,id);const r=await check.json();if(!r.ready)return fail('Protokoll nicht freigabefähig: '+r.missing.join('; '),409);
 const snapshot=JSON.stringify(report),hash=await checksum(snapshot);
 const exists=await env.DB.prepare("SELECT id,version,content_sha256 FROM document_versions WHERE attempt_id=? AND status='current' ORDER BY version DESC LIMIT 1").bind(id).first();
 if(exists?.content_sha256===hash)return apiJson({ok:true,version:exists.version,unchanged:true});
 const version=await env.DB.prepare('SELECT COALESCE(MAX(version),0)+1 AS v FROM document_versions WHERE attempt_id=?').bind(id).first();
 await env.DB.batch([
  env.DB.prepare("UPDATE document_versions SET status='superseded' WHERE attempt_id=? AND status='current'").bind(id),
  env.DB.prepare('INSERT INTO document_versions(id,attempt_id,version,created_by,snapshot_json,content_sha256) VALUES(?,?,?,?,?,?)').bind(uuid(),id,version.v,u.id,snapshot,hash),
  env.DB.prepare("INSERT INTO audit_events(actor_id,action,entity,entity_id,new_value) VALUES(?,'document_version_sealed','exam_attempt',?,?)").bind(u.id,id,JSON.stringify({version:version.v,sha256:hash}))
 ]);
 return apiJson({ok:true,version:version.v});
}
export async function mailOverview(env,u,sessionId){
 if(u.role!=='admin')return fail('Nur Admin',403);
 const rows=await env.DB.prepare(`SELECT a.id,a.exam_number,c.first_name,c.last_name,c.email,
 (SELECT status FROM qr_email_deliveries d WHERE d.attempt_id=a.id ORDER BY d.created_at DESC LIMIT 1) AS last_status
 FROM exam_attempts a JOIN candidates c ON c.id=a.candidate_id WHERE a.session_id=? AND a.archived_at IS NULL AND a.status='active' ORDER BY c.last_name,c.first_name`).bind(sessionId).all();
 return apiJson({recipients:rows.results});
}
const validEmail=e=>typeof e==='string'&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
export async function sendQrMail(env,u,id,b){
 if(u.role!=='admin')return fail('Nur Admin',403);
 if(!env.RESEND_API_KEY||!env.MAIL_FROM)return fail('E-Mail-Versand noch nicht konfiguriert; RESEND_API_KEY und MAIL_FROM fehlen',503);
 if(b?.approved!==true||typeof b?.payload!=='string'||!/^RS1:[0-9a-f]{48}$/i.test(b.payload)||typeof b?.png_base64!=='string'||b.png_base64.length>500000||b.png_base64.length<100)return fail('Freigabe, gültiger QR-Code und PNG-Anhang erforderlich');
 const a=await activeAttempt(env,id);
 if(!a||!validEmail(a.email)||a.status!=='active'||a.archived_at||a.session_archived)return fail('Aktiver Prüfling mit gültiger E-Mail fehlt',409);
 const hash=await checksum(b.payload.slice(4).toLowerCase());
 const row=await env.DB.prepare('SELECT token_hash FROM candidate_qr_tokens WHERE attempt_id=?').bind(id).first();
 if(row?.token_hash!==hash)return fail('QR-Code ist nicht mehr aktuell. Bitte neu erstellen',409);
 const recentForPerson=await env.DB.prepare("SELECT COUNT(*) AS n FROM qr_email_deliveries WHERE attempt_id=? AND created_at>=strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 day')").bind(id).first();
 const recentForAdmin=await env.DB.prepare("SELECT COUNT(*) AS n FROM qr_email_deliveries WHERE sent_by=? AND created_at>=strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 day')").bind(u.id).first();
 if(recentForPerson.n>=5||recentForAdmin.n>=100)return fail('Versandlimit erreicht. Bitte morgen erneut versuchen oder die Prüfungsleitung kontaktieren.',429);
 const previous=await env.DB.prepare('SELECT id,status FROM qr_email_deliveries WHERE attempt_id=? AND token_hash=?').bind(id,hash).first();
 if(previous)return fail('Dieser QR-Code wurde bereits zum Versand eingereicht. Bitte Versandstatus kontrollieren.',409);
 let image;try{image=Uint8Array.from(atob(b.png_base64),c=>c.charCodeAt(0))}catch{return fail('PNG nicht lesbar')}
 if(image.length>370000||!image.slice(0,8).every((x,i)=>x===[137,80,78,71,13,10,26,10][i]))return fail('Ungültige PNG-Datei');
 const deliveryId=uuid();
 await env.DB.prepare('INSERT INTO qr_email_deliveries(id,attempt_id,recipient,recipient_name,sent_by,status,token_hash) VALUES(?,?,?,?,?,?,?)').bind(deliveryId,id,a.email,`${a.first_name} ${a.last_name}`,u.id,'pending',hash).run();
 const subject=`RS-Prüfung – QR-Ausweis ${a.exam_number}`;
 const message=`Guten Tag ${a.first_name} ${a.last_name},\n\nim Anhang finden Sie Ihren QR-Ausweis für die RS-Prüfung (${a.exam_number}).\n\nBitte kontrollieren Sie Ihren Namen und bringen Sie den QR-Code sowie einen geeigneten Identitätsnachweis zur Prüfung mit.\n\nMit freundlichen Grüßen\nPrüfungsorganisation`;
 let sent=false,providerId=null,errorCode=null;
 try{
  const res=await fetch('https://api.resend.com/emails',{method:'POST',headers:{'authorization':`Bearer ${env.RESEND_API_KEY}`,'content-type':'application/json','Idempotency-Key':deliveryId},body:JSON.stringify({from:env.MAIL_FROM,to:[a.email],subject,text:message,attachments:[{filename:`RS-Ausweis-${a.exam_number.replace(/[^a-zA-Z0-9-]/g,'')}.png`,content:b.png_base64,content_type:'image/png'}]})});
  const result=await res.json().catch(()=>({}));sent=res.ok&&!!result.id;providerId=sent?result.id:null;errorCode=sent?null:('HTTP '+res.status+': '+String(result.message||'Versand abgelehnt').slice(0,150));
 }catch{errorCode='Netzwerk-/Providerfehler'}
 await env.DB.batch([
  env.DB.prepare('UPDATE qr_email_deliveries SET status=?,provider_id=?,error_code=? WHERE id=?').bind(sent?'sent':'failed',providerId,errorCode,deliveryId),
  env.DB.prepare("INSERT INTO audit_events(actor_id,action,entity,entity_id,new_value) VALUES(?,'qr_email_delivery','exam_attempt',?,?)").bind(u.id,id,JSON.stringify({recipient:a.email,status:sent?'sent':'failed',deliveryId}))
 ]);
 return sent?apiJson({sent:true,to:a.email,delivery_id:deliveryId}):fail('E-Mail nicht bestätigt: '+errorCode+'. Versandstatus prüfen.',502);
}
