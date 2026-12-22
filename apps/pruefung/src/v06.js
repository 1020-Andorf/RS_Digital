import {normalizeQrPayload} from './qr.js';
import {apiJson} from './v05.js';
const bad=(s,n=400)=>apiJson({error:s},n);
const uid=()=>crypto.randomUUID();
const admin=u=>u.role==='admin';
const practice=u=>u.role==='admin'||u.role==='examiner';
const sessionOk=async(env,id)=>env.DB.prepare('SELECT * FROM exam_sessions WHERE id=?').bind(id).first();
const hash=async txt=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(txt))),b=>b.toString(16).padStart(2,'0')).join('');
const pickPublic=a=>({id:a.id,exam_number:a.exam_number,first_name:a.first_name,last_name:a.last_name,birth_date:a.birth_date,status:a.status});
export async function sessions(env,u){
 const result=u.role==='admin'?await env.DB.prepare('SELECT id,title,exam_date,venue,status FROM exam_sessions WHERE archived_at IS NULL ORDER BY exam_date DESC').all():await env.DB.prepare(`SELECT DISTINCT s.id,s.title,s.exam_date,s.venue,s.status FROM exam_sessions s JOIN exam_user_assignments x ON x.session_id=s.id AND x.user_id=? WHERE s.archived_at IS NULL ORDER BY s.exam_date DESC`).bind(u.id).all();return apiJson({sessions:result.results});
}
export async function createSession(env,u,b){
 if(!admin(u))return bad('Admin-Berechtigung erforderlich',403);
 if(!b||typeof b.title!=='string'||!b.title.trim()||b.title.length>120||!/^\d{4}-\d{2}-\d{2}$/.test(b.exam_date)||typeof b.venue!=='string'||b.venue.length>120)return bad('Titel, Datum und Ort erforderlich');
 const id=uid();await env.DB.batch([env.DB.prepare("INSERT INTO exam_sessions(id,title,exam_date,venue,status) VALUES(?,?,?,?,'active')").bind(id,b.title.trim(),b.exam_date,b.venue),env.DB.prepare("INSERT INTO audit_events(actor_id,action,entity,entity_id) VALUES(?,'session_created','exam_session',?)").bind(u.id,id)]);return apiJson({id},201);
}
export async function listAttempts(env,u,sessionId,view='public'){
 // Observer receives only eligible, minimal records, not arbitrary administrative records.
 if(u.permissions?.includes('question_observer') && u.role==='reader')return bad('Beobachter dürfen nur freigegebene Prüflinge öffnen',403);
 if(!sessionId)return bad('Prüfungstermin fehlt');
 const a=await env.DB.prepare(`SELECT a.id,a.exam_number,a.status,c.first_name,c.last_name,c.birth_date FROM exam_attempts a JOIN candidates c ON c.id=a.candidate_id WHERE a.session_id=? AND a.archived_at IS NULL ORDER BY c.last_name,c.first_name`).bind(sessionId).all();
 const r=await env.DB.prepare(`SELECT r.*, EXISTS(SELECT 1 FROM exam_simulation_protocols p JOIN exam_simulations e ON e.id=p.simulation_id WHERE p.result_id=r.id AND e.status='released' AND p.pdf_base64 IS NOT NULL) AS simulation_pdf FROM effective_station_results r JOIN exam_attempts a ON a.id=r.attempt_id WHERE a.session_id=? AND a.archived_at IS NULL`).bind(sessionId).all();
 const prep=await env.DB.prepare('SELECT p.attempt_id,p.status FROM question_preparations p JOIN exam_attempts a ON a.id=p.attempt_id WHERE a.session_id=?').bind(sessionId).all();
 const closed=await env.DB.prepare('SELECT g.attempt_id,g.practice1,g.practice2,g.oral1,g.oral2,g.oral3 FROM effective_commission_grades g JOIN exam_attempts a ON a.id=g.attempt_id WHERE a.session_id=?').bind(sessionId).all();
 const pmap=new Map(prep.results.map(x=>[x.attempt_id,x.status]));const closedMap=new Map(closed.results.map(x=>[x.attempt_id,x]));const closedSet=new Set(closedMap.keys());
 const rechecks=await env.DB.prepare('SELECT r.attempt_id FROM commission_rechecks r JOIN exam_attempts a ON a.id=r.attempt_id WHERE a.session_id=? AND r.cleared_at IS NULL').bind(sessionId).all();const recheckSet=new Set(rechecks.results.map(x=>x.attempt_id));
 const by=new Map();for(const row of r.results){const arr=by.get(row.attempt_id)||[];arr.push({...row,negative:!!row.negative,ko_criterion:!!row.ko_criterion,identity_checked:!!row.identity_checked});by.set(row.attempt_id,arr)}
 return apiJson({attempts:a.results.map(x=>({...pickPublic(x),results:by.get(x.id)||[],preparation_status:pmap.get(x.id)||null,commission_closed:closedSet.has(x.id)&&!recheckSet.has(x.id),commission_recheck:recheckSet.has(x.id),commission_negative:closedMap.has(x.id)&&['practice1','practice2','oral1','oral2','oral3'].some(k=>closedMap.get(x.id)[k]===5)}))});
}
export async function listAdminCandidates(env,u,sessionId){
 if(!admin(u))return bad('Keine Berechtigung',403);
 const rows=await env.DB.prepare(`SELECT a.id AS attempt_id,a.exam_number,c.id AS candidate_id,c.first_name,c.last_name,c.birth_date,c.personnel_no,c.street_address,c.postal_code,c.city,c.social_insurance_no,c.email FROM exam_attempts a JOIN candidates c ON c.id=a.candidate_id WHERE a.session_id=? AND a.archived_at IS NULL ORDER BY c.last_name,c.first_name`).bind(sessionId).all();return apiJson({candidates:rows.results});
}
export async function editCandidate(env,u,id,b){
 if(!admin(u))return bad('Keine Berechtigung',403);
 const fields=['first_name','last_name','birth_date','personnel_no','street_address','postal_code','city','social_insurance_no','email'];
 if(!b||fields.some(k=>typeof b[k]!=='string'||b[k].length>180)||!b.first_name.trim()||!b.last_name.trim()||!/^\d{4}-\d{2}-\d{2}$/.test(b.birth_date))return bad('Ungültige Personendaten');
 if(b.email && (b.email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email)))return bad('Ungültige E-Mail-Adresse');
 const record=await env.DB.prepare('SELECT c.id FROM candidates c JOIN exam_attempts a ON a.candidate_id=c.id WHERE a.id=?').bind(id).first();if(!record)return bad('Prüfling nicht gefunden',404);
 await env.DB.batch([env.DB.prepare(`UPDATE candidates SET first_name=?,last_name=?,birth_date=?,personnel_no=?,street_address=?,postal_code=?,city=?,social_insurance_no=?,email=? WHERE id=?`).bind(b.first_name.trim(),b.last_name.trim(),b.birth_date,b.personnel_no.trim()||null,b.street_address.trim()||null,b.postal_code.trim()||null,b.city.trim()||null,b.social_insurance_no.trim()||null,b.email.trim().toLowerCase()||null,record.id),env.DB.prepare(`INSERT INTO audit_events(actor_id,action,entity,entity_id,new_value) VALUES(?,'candidate_edited','candidate',?,?)`).bind(u.id,record.id,JSON.stringify({fields:fields.filter(k=>b[k])}))]);return apiJson({updated:true});
}
export async function getSlots(env,u,sessionId,station){
 if(!practice(u))return bad('Keine Praxisberechtigung',403);
 const s=Number(station);if(![1,2].includes(s))return bad('Ungültige Station');
 const list=await env.DB.prepare(`SELECT sl.slot,sl.attempt_id,c.first_name,c.last_name,c.birth_date,a.exam_number,r.*,iv.verified_at,
 (SELECT prior.role FROM effective_station_results prior WHERE prior.attempt_id=a.id AND prior.station<>sl.station AND prior.legacy_scale IS NULL AND prior.role IN ('patient','equipment') LIMIT 1) AS previous_role
 FROM station_active_slots sl JOIN exam_attempts a ON a.id=sl.attempt_id JOIN candidates c ON c.id=a.candidate_id
 JOIN station_results r ON r.attempt_id=a.id AND r.station=sl.station LEFT JOIN identity_verifications iv ON iv.result_id=r.id AND iv.examiner_id=? WHERE sl.session_id=? AND sl.station=? AND r.status!='confirmed' ORDER BY sl.slot`).bind(u.id,sessionId,s).all();
 return apiJson({slots:list.results.map(m=>({...m,negative:!!m.negative,ko_criterion:!!m.ko_criterion,identity_checked:!!m.identity_checked}))});
}
export async function setSlots(env,u,sessionId,station,b){
 if(!practice(u))return bad('Keine Praxisberechtigung',403);
 const s=Number(station);if(![1,2].includes(s)||!b||!Array.isArray(b.attempt_ids)||b.attempt_ids.length!==2||b.attempt_ids[0]===b.attempt_ids[1])return bad('Genau zwei unterschiedliche Prüflinge wählen');
 const stmt=await env.DB.prepare(`SELECT a.id FROM exam_attempts a JOIN exam_sessions s ON s.id=a.session_id WHERE a.session_id=? AND s.status='active' AND a.status='active' AND a.id IN (?,?)`).bind(sessionId,b.attempt_ids[0],b.attempt_ids[1]).all();if(stmt.results.length!==2)return bad('Prüflinge gehören nicht zum aktiven Prüfungstermin',409);
 await env.DB.batch([env.DB.prepare('DELETE FROM station_active_slots WHERE session_id=? AND station=?').bind(sessionId,s),...b.attempt_ids.map((id,i)=>env.DB.prepare('INSERT INTO station_active_slots(session_id,station,slot,attempt_id,assigned_by) VALUES(?,?,?,?,?)').bind(sessionId,s,i+1,id,u.id)),env.DB.prepare("INSERT INTO audit_events(actor_id,action,entity,entity_id,new_value) VALUES(?,'station_pair_selected','exam_session',?,?)").bind(u.id,sessionId,JSON.stringify({station:s,attempt_ids:b.attempt_ids}))]);return apiJson({ok:true});
}
// Change exactly one active workstation. Never replace the other slot or change confirmed results.
export async function setSingleSlot(env,u,sessionId,station,slot,b){
 if(!practice(u))return bad('Keine Praxisberechtigung',403);
 const st=Number(station),sl=Number(slot);
 if(![1,2].includes(st)||![1,2].includes(sl)||typeof b?.attempt_id!=='string')return bad('Ungültige Auswahl');
 const a=await env.DB.prepare(`SELECT a.id FROM exam_attempts a JOIN exam_sessions s ON s.id=a.session_id WHERE a.id=? AND a.session_id=? AND a.status='active' AND s.status='active'`).bind(b.attempt_id,sessionId).first();
 if(!a)return bad('Prüfling gehört nicht zu diesem aktiven Prüfungstermin',409);
 const done=await env.DB.prepare('SELECT status FROM station_results WHERE attempt_id=? AND station=?').bind(a.id,st).first();
 if(done?.status==='confirmed')return bad('Praxisstation bereits abgeschlossen; Prüfling ist nicht mehr auswählbar',409);
 const occupied=await env.DB.prepare('SELECT slot FROM station_active_slots WHERE session_id=? AND station=? AND attempt_id=?').bind(sessionId,st,a.id).first();
 if(occupied&&occupied.slot!==sl)return bad('Prüfling ist bereits am anderen Arbeitsplatz geladen',409);
 await env.DB.batch([
  env.DB.prepare('DELETE FROM station_active_slots WHERE session_id=? AND station=? AND slot=?').bind(sessionId,st,sl),
  env.DB.prepare('INSERT INTO station_active_slots(session_id,station,slot,attempt_id,assigned_by) VALUES(?,?,?,?,?)').bind(sessionId,st,sl,a.id,u.id),
  env.DB.prepare(`INSERT INTO audit_events(actor_id,action,entity,entity_id,new_value) VALUES(?,'station_single_slot_selected','exam_session',?,?)`).bind(u.id,sessionId,JSON.stringify({station:st,slot:sl,attempt_id:a.id}))
 ]);
 return apiJson({ok:true});
}
// Release only one completed slot. Keep the other active candidate untouched.
export async function releaseSingleSlot(env,u,sessionId,station,slot){
 if(!practice(u))return bad('Keine Praxisberechtigung',403);
 const st=Number(station),sl=Number(slot);
 if(![1,2].includes(st)||![1,2].includes(sl))return bad('Ungültiger Arbeitsplatz');
 const row=await env.DB.prepare(`SELECT sl.attempt_id,r.status FROM station_active_slots sl
 LEFT JOIN station_results r ON r.attempt_id=sl.attempt_id AND r.station=sl.station
 WHERE sl.session_id=? AND sl.station=? AND sl.slot=?`).bind(sessionId,st,sl).first();
 if(!row)return apiJson({ok:true,already_empty:true});
 if(row.status!=='confirmed')return bad('Arbeitsplatz darf erst nach Abschluss geleert werden',409);
 await env.DB.batch([
  env.DB.prepare('DELETE FROM station_active_slots WHERE session_id=? AND station=? AND slot=? AND attempt_id=?').bind(sessionId,st,sl,row.attempt_id),
  env.DB.prepare(`INSERT INTO audit_events(actor_id,action,entity,entity_id,new_value) VALUES(?,'station_slot_released','exam_session',?,?)`).bind(u.id,sessionId,JSON.stringify({station:st,slot:sl,attempt_id:row.attempt_id}))
 ]);
 return apiJson({ok:true});
}
export async function verifyIdentity(env,u,sessionId,station,b){
 if(!practice(u))return bad('Keine Praxisberechtigung',403);
 const token=normalizeQrPayload(b?.payload);if(!token||typeof b.attempt_id!=='string'||b.person_checked!==true)return bad('QR-Code und persönlicher Abgleich erforderlich');
 const tokenHash=await hash(token.slice(4));
 const row=await env.DB.prepare(`SELECT a.id AS attempt_id,r.id AS result_id,r.status FROM candidate_qr_tokens q JOIN exam_attempts a ON a.id=q.attempt_id JOIN station_results r ON r.attempt_id=a.id JOIN station_active_slots sl ON sl.attempt_id=a.id AND sl.station=r.station WHERE q.token_hash=? AND a.id=? AND sl.session_id=? AND sl.station=?`).bind(tokenHash,b.attempt_id,sessionId,Number(station)).first();
 if(!row)return bad('QR-Code gehört nicht zum ausgewählten Prüfling dieser Station',409);
 if(row.status==='confirmed')return bad('Bewertung bereits abgeschlossen',409);
 await env.DB.batch([env.DB.prepare(`INSERT INTO identity_verifications(result_id,examiner_id,verified_at) VALUES(?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now')) ON CONFLICT(result_id,examiner_id) DO UPDATE SET verified_at=excluded.verified_at`).bind(row.result_id,u.id),env.DB.prepare("INSERT INTO audit_events(actor_id,action,entity,entity_id) VALUES(?,'identity_verified','station_result',?)").bind(u.id,row.result_id)]);return apiJson({ok:true,result_id:row.result_id});
}
const eligible=async(env,u,resultId)=>{
 const row=await env.DB.prepare(`SELECT r.*,a.session_id,a.status AS attempt_status,s.status AS session_status,sl.slot,
 iv.verified_at FROM effective_station_results r JOIN exam_attempts a ON a.id=r.attempt_id JOIN exam_sessions s ON s.id=a.session_id
 LEFT JOIN station_active_slots sl ON sl.attempt_id=a.id AND sl.station=r.station AND sl.session_id=a.session_id
 LEFT JOIN identity_verifications iv ON iv.result_id=r.id AND iv.examiner_id=? WHERE r.id=?`).bind(u.id,resultId).first();
 if(!row)return {error:bad('Bewertung nicht gefunden',404)};
 if(row.status!=='draft'||row.attempt_status!=='active'||row.session_status!=='active'||!row.slot)return {error:bad('Prüfling nicht mehr aktiv an der Station',409)};
 if(!row.verified_at||Date.now()-Date.parse(row.verified_at)>30*60*1000)return {error:bad('Bitte QR-Identifikation erneut durchführen (gültig 30 Minuten)',409)};
 return {row};
};
export async function saveDraft(env,u,id,b){
 if(!practice(u))return bad('Keine Praxisberechtigung',403);
 const {row,error}=await eligible(env,u,id);if(error)return error;
 if(!b||!['patient','equipment'].includes(b.role)||typeof b.scenario!=='string'||!b.scenario.trim()||b.scenario.length>120||typeof b.variant!=='string'||!b.variant.trim()||b.variant.length>120||!Number.isInteger(b.points)||b.points<0||b.points>200||typeof b.ko_criterion!=='boolean'||!Number.isInteger(b.version))return bad('Rolle, Szenario, Ausprägung und 0–200 Punkte erforderlich');
 const other=await env.DB.prepare(`SELECT role,status FROM effective_station_results WHERE attempt_id=? AND station<>? AND legacy_scale IS NULL AND role IN ('patient','equipment')`).bind(row.attempt_id,row.station).first();
 if(other?.role===b.role)return bad('Rollenwechsel erforderlich: In der anderen Praxisstation wurde diese Rolle bereits vergeben.',409);
 const negative=b.points<151||b.ko_criterion;
 const r=await env.DB.prepare(`UPDATE station_results SET role=?,scenario=?,variant=?,points=?,ko_criterion=?,negative=?,legacy_scale=NULL,identity_checked=1,version=version+1 WHERE id=? AND status='draft' AND version=? AND NOT EXISTS (SELECT 1 FROM effective_station_results other WHERE other.attempt_id=station_results.attempt_id AND other.station<>station_results.station AND other.legacy_scale IS NULL AND other.role=?) RETURNING *`).bind(b.role,b.scenario.trim(),b.variant.trim(),b.points,b.ko_criterion?1:0,negative?1:0,id,b.version,b.role).first();
 if(!r)return bad('Bewertung geändert oder Rolle durch die andere Station belegt. Bitte neu laden.',409);
 await env.DB.prepare("INSERT INTO audit_events(actor_id,action,entity,entity_id) VALUES(?,'draft_saved_by','station_result',?)").bind(u.id,id).run();return apiJson({result:r});
}
export async function finish(env,u,id,b,checkPin){
 if(!practice(u))return bad('Keine Praxisberechtigung',403);
 const {row,error}=await eligible(env,u,id);if(error)return error;
 if(!b||!Number.isInteger(b.version)||b.acknowledge!==true)return bad('Version und persönliche Bestätigung erforderlich');
 if(row.version!==b.version||!row.scenario||!row.variant||!row.role||row.points===null||row.identity_checked!==1)return bad('Bitte zuerst vollständige Bewertung speichern',409);
 const other=await env.DB.prepare(`SELECT role FROM effective_station_results WHERE attempt_id=? AND station<>? AND legacy_scale IS NULL AND role IN ('patient','equipment')`).bind(row.attempt_id,row.station).first();
 if(other?.role===row.role)return bad('Rolle ist in der anderen Praxisstation bereits vergeben.',409);
 const peers=await env.DB.prepare(`SELECT sr.role FROM station_active_slots sl JOIN station_results sr ON sr.attempt_id=sl.attempt_id AND sr.station=sl.station WHERE sl.session_id=? AND sl.station=?`).bind(row.session_id,row.station).all();
 if(peers.results.length>1&&peers.results.filter(p=>p.role).length>1&&new Set(peers.results.filter(p=>p.role).map(p=>p.role)).size!==peers.results.filter(p=>p.role).length)return bad('Die beiden Prüflinge dürfen nicht dieselbe Rolle haben',409);

 const statements=[env.DB.prepare(`UPDATE station_results SET status='confirmed',confirmed_by=?,confirmed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),version=version+1 WHERE id=? AND version=? AND status='draft' AND NOT EXISTS (SELECT 1 FROM effective_station_results other WHERE other.attempt_id=station_results.attempt_id AND other.station<>station_results.station AND other.legacy_scale IS NULL AND other.role=station_results.role) RETURNING *`).bind(u.id,id,b.version),env.DB.prepare(`INSERT INTO station_confirmations(result_id,examiner_id,method,result_version) SELECT id,?,'access_authenticated',version FROM station_results WHERE id=? AND status='confirmed' AND confirmed_by=? AND version=?`).bind(u.id,id,u.id,b.version+1),env.DB.prepare(`INSERT INTO audit_events(actor_id,action,entity,entity_id,new_value) SELECT ?,'confirmed_by_account','station_result',id,json_object('points',points,'negative',negative,'ko',ko_criterion) FROM station_results WHERE id=? AND status='confirmed' AND version=?`).bind(u.id,id,b.version+1)];
 const result=await env.DB.batch(statements);if(!result[0].results.length)return bad('Datensatz inzwischen geändert',409);
 return apiJson({result:result[0].results[0]});
}
export async function batchQr(env,u,sessionId){
 if(!admin(u))return bad('Nur Admin',403);
 const entries=await env.DB.prepare(`SELECT a.id,a.exam_number,c.first_name,c.last_name FROM exam_attempts a JOIN candidates c ON c.id=a.candidate_id JOIN exam_sessions s ON a.session_id=s.id WHERE a.session_id=? AND a.status='active' AND s.status='active' ORDER BY a.exam_number`).bind(sessionId).all();
 if(entries.results.length>100)return bad('Maximal 100 QR-Codes je Vorgang');
 if(entries.results.length===0)return bad('Keine aktiven Teilnehmer vorhanden',409);
 const codes=[],commands=[];
 for(const a of entries.results){
   const token=Array.from(crypto.getRandomValues(new Uint8Array(24)),b=>b.toString(16).padStart(2,'0')).join('');
   const tokenHash=await hash(token);
   commands.push(env.DB.prepare(`INSERT INTO candidate_qr_tokens(attempt_id,token_hash,issued_by) VALUES(?,?,?) ON CONFLICT(attempt_id) DO UPDATE SET token_hash=excluded.token_hash,issued_by=excluded.issued_by,issued_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')`).bind(a.id,tokenHash,u.id));
   codes.push({attempt_id:a.id,payload:'RS1:'+token,exam_number:a.exam_number,name:`${a.first_name} ${a.last_name}`});
 }
 commands.push(env.DB.prepare(`INSERT INTO audit_events(actor_id,action,entity,entity_id,new_value) VALUES(?,'bulk_qr_reissued','exam_session',?,?)`).bind(u.id,sessionId,JSON.stringify({count:codes.length})));
 await env.DB.batch(commands);
 return apiJson({codes});
}
