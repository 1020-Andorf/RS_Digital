import {apiJson} from './v05.js';
import {checkPreparationReady,checkCommissionReady} from './v18.js';
const fail=(m,s=400)=>apiJson({error:m},s);
const validDate=v=>typeof v==='string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const sha=async t=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t))),x=>x.toString(16).padStart(2,'0')).join('');
export async function fallbackIdentity(env,u,b){
 const mode=b?.mode, id=b?.attempt_id;
 if(!['station1','station2','preparation','commission'].includes(mode))return fail('Ungültiger Bereich');
 if((mode.startsWith('station')&&!['admin','examiner'].includes(u.role))||(mode==='preparation'&&u.role!=='admin'&&!u.permissions?.includes('question_observer'))||(mode==='commission'&&!['admin','commission'].includes(u.role)))return fail('Nicht berechtigt',403);
 if(typeof id!=='string'||!validDate(b.birth_date)||b.person_checked!==true )return fail('Geburtsdatum und bestätigte persönliche Identitätskontrolle erforderlich');
 const row=await env.DB.prepare(`SELECT a.id,a.status,a.session_id,s.status AS session_status,c.first_name,c.last_name,c.birth_date FROM exam_attempts a JOIN exam_sessions s ON s.id=a.session_id JOIN candidates c ON c.id=a.candidate_id WHERE a.id=?`).bind(id).first();
 if(!row||row.status!=='active'||row.session_status!=='active')return fail('Prüfling nicht aktiv',409);
 // DOB comparison happens ONLY on server and does not disclose candidate's DOB on failure.
 if(row.birth_date!==b.birth_date)return fail('Identitätsmerkmale stimmen nicht überein',409);
 if(mode==='preparation'&&!await checkPreparationReady(env,id))return fail('Praxis 2/2 erforderlich, bevor Vorbereitung möglich ist',409);
 if(mode==='preparation'){const p=await env.DB.prepare('SELECT status FROM question_preparations WHERE attempt_id=?').bind(id).first();if(p?.status==='ready')return fail('Vorbereitung bereits abgeschlossen',409);}
 if(mode==='commission'&&!await checkCommissionReady(env,id))return fail('Kommission erst nach Praxis 2/2 und Fragenfreigabe',409);
 if(mode==='commission'){const closed=await env.DB.prepare('SELECT attempt_id FROM commission_grades WHERE attempt_id=?').bind(id).first();const recheck=await env.DB.prepare('SELECT attempt_id FROM commission_rechecks WHERE attempt_id=? AND cleared_at IS NULL').bind(id).first();if(closed&&!recheck)return fail('Kommission bereits abgeschlossen; Protokoll unter Prüfungsprotokolle',409);}
 if(mode.startsWith('station')){
   const station=Number(mode.slice(-1));
   const r=await env.DB.prepare(`SELECT r.id,r.status FROM station_results r JOIN station_active_slots sl ON sl.attempt_id=r.attempt_id AND sl.station=r.station AND sl.session_id=? WHERE r.attempt_id=? AND r.station=?`).bind(row.session_id,id,station).first();
   if(!r||r.status!=='draft')return fail('Prüfling nicht an dieser offenen Station geladen',409);
 }

 const checks=[env.DB.prepare(`INSERT INTO manual_identity_checks(id,attempt_id,actor_id,mode,reason) VALUES(?,?,?,?,?)`).bind(crypto.randomUUID(),id,u.id,mode,'Manuelle Auswahl nach Geburtsdatums- und Identitätskontrolle')];
 if(mode.startsWith('station')){
   const station=Number(mode.slice(-1));
   checks.push(env.DB.prepare(`INSERT INTO identity_verifications(result_id,examiner_id,verified_at) SELECT r.id,?,strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM station_results r WHERE r.attempt_id=? AND r.station=? ON CONFLICT(result_id,examiner_id) DO UPDATE SET verified_at=excluded.verified_at`).bind(u.id,id,station));
 }
 if(mode==='commission')checks.push(env.DB.prepare(`INSERT INTO commission_identity_checks(attempt_id,actor_id,verified_at) VALUES(?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now')) ON CONFLICT(attempt_id,actor_id) DO UPDATE SET verified_at=excluded.verified_at`).bind(id,u.id));
 checks.push(env.DB.prepare(`INSERT INTO audit_events(actor_id,action,entity,entity_id,new_value) VALUES(?,'manual_identity_fallback','exam_attempt',?,?)`).bind(u.id,id,JSON.stringify({mode,method:'birth_date_plus_personal_check'})));
 await env.DB.batch(checks);
 return apiJson({ok:true,attempt_id:id,mode,name:row.first_name+' '+row.last_name});
}
