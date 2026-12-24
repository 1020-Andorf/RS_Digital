import {normalizeQrPayload} from './qr.js';
import { apiJson } from './v05.js';
import {topicForNumber} from './v08.js';
import {checkPreparationReady,checkCommissionReady} from './v18.js';
const fail=(msg,status=400)=>apiJson({error:msg},status);
const admin=u=>u.role==='admin';
const observe=u=>admin(u)||u.permissions?.includes('question_observer');
const commission=u=>admin(u)||u.role==='commission';
const digest=async token=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),b=>b.toString(16).padStart(2,'0')).join('');
export async function resolveCandidate(env,u,sessionId,body){
 if(!['admin','examiner','commission'].includes(u.role)&&!observe(u))return fail('Nicht berechtigt',403);
 const token=normalizeQrPayload(body?.payload);if(!token)return fail('Ungültiger QR-Code. Bitte QR neu scannen oder manuell auswählen.');
 const h=await digest(token.slice(4));
 const a=await env.DB.prepare(`SELECT a.id,a.exam_number,a.session_id,c.first_name,c.last_name,c.birth_date
 FROM candidate_qr_tokens q JOIN exam_attempts a ON a.id=q.attempt_id JOIN candidates c ON c.id=a.candidate_id
 WHERE q.token_hash=? AND a.session_id=? AND a.status='active'`).bind(h,sessionId).first();
 if(!a)return fail('QR-Code gehört nicht zu einem aktiven Prüfling dieses Termins',404);
 return apiJson({candidate:a,identity_must_be_checked:true});
}
export async function getPreparation(env,u,id){
 if(!observe(u)&&!commission(u))return fail('Nicht berechtigt',403);
 if(!await checkPreparationReady(env,id))return fail('Erst Praxis 2/2 abschließen',409);
 const row=await env.DB.prepare('SELECT * FROM question_preparations WHERE attempt_id=?').bind(id).first();
 return apiJson({preparation:row||null});
}
export async function assignQuestions(env,u,id,body,checkPin){
 if(!observe(u))return fail('Nur freigeschaltete Beobachter',403);
 if(typeof body?.lagebild_text!=='string'||body.lagebild_text.trim().length<2||body.lagebild_text.trim().length>1000)return fail('Lagebild (Frage 6): Bitte einen Text mit 2–1000 Zeichen eingeben');
 if(!body||body.person_checked!==true||(typeof body.payload!=='string'&&!body.manual_fallback)||!Array.isArray(body.numbers)||body.numbers.length!==5||body.numbers.some(n=>typeof n!=='string'||!/^.{1,32}$/.test(n.trim()))||new Set(body.numbers.map(n=>n.trim())).size!==5 )return fail('Identitätskontrolle und fünf unterschiedliche Fragen erforderlich');
 const invalid=body.numbers.find((n,i)=>!/^\d{1,3}$/.test(n.trim())||Number(topicForNumber(Number(n)))!==(i<2?1:i<4?2:3));
 if(invalid!==undefined)return fail('Fragennummer nicht im zulässigen Sachgebiet (Quellkatalog-Regeln)',400);
 const attempt=await env.DB.prepare(`SELECT a.session_id,a.status,s.status AS session_status FROM exam_attempts a JOIN exam_sessions s ON s.id=a.session_id WHERE a.id=?`).bind(id).first();
 if(!attempt||attempt.status!=='active'||attempt.session_status!=='active')return fail('Prüfungsantritt nicht aktiv',409);
 if(!await checkPreparationReady(env,id))return fail('Erst beide Praxisstationen abschließen (Praxis 2/2)',409);
 if(body.manual_fallback){
   const check=await env.DB.prepare(`SELECT verified_at FROM manual_identity_checks WHERE attempt_id=? AND actor_id=? AND mode='preparation' ORDER BY verified_at DESC LIMIT 1`).bind(id,u.id).first();
   if(!check||Date.now()-Date.parse(check.verified_at)>15*60*1000)return fail('Manuelle Identitätsprüfung erneut durchführen (15 Minuten)',409);
 }else{
   const qr=await resolveCandidate(env,u,attempt.session_id,{payload:body.payload});
   if(!qr.ok)return qr;
   const matched=(await qr.clone().json()).candidate;if(matched.id!==id)return fail('QR gehört zu einer anderen Person',409);
 }
 const already=await env.DB.prepare('SELECT attempt_id FROM question_preparations WHERE attempt_id=?').bind(id).first();
 if(already)return fail('Fragen bereits verbindlich zugeteilt; Änderung nur über späteren Korrekturprozess',409);
 const cat=await env.DB.prepare('SELECT COUNT(*) AS n FROM question_catalog_import').first();
 if(cat.n){const rows=await env.DB.prepare(`SELECT number FROM question_catalog_import WHERE number IN (?,?,?,?,?)`).bind(...body.numbers.map(Number)).all();if(rows.results.length!==5)return fail('Frage nicht im importierten Katalog vorhanden',409);}

 const questions=await env.DB.prepare('SELECT slot FROM commission_questions WHERE attempt_id=?').bind(id).all();
 if(questions.results.length!==5)return fail('Fünf Fragenslots fehlen',409);
 const cmds=body.numbers.map((n,i)=>env.DB.prepare(`UPDATE commission_questions SET question_number=?,updated_by=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE attempt_id=? AND slot=?`).bind(n.trim(),u.id,id,i+1));
 cmds.push(env.DB.prepare(`INSERT INTO question_preparations(attempt_id,observer_id,identity_verified_at,status,lagebild_included,lagebild_text) VALUES(?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now'),'in_preparation',1,?)`).bind(id,u.id,body.lagebild_text.trim()));
 cmds.push(env.DB.prepare(`INSERT INTO audit_events(actor_id,action,entity,entity_id,new_value) VALUES(?,'questions_assigned','exam_attempt',?,?)`).bind(u.id,id,JSON.stringify({slots:[1,2,3,4,5,6],lagebild_text:body.lagebild_text.trim()})));
 await env.DB.batch(cmds);
 return apiJson({ok:true,status:'in_preparation'});
}
export async function markReady(env,u,id,body){
 if(!observe(u))return fail('Nicht berechtigt',403);
 if(body?.status!=='ready')return fail('Status nicht gültig');
 if(!await checkPreparationReady(env,id))return fail('Beide Praxisstationen müssen bestätigt sein',409);
 const changed=await env.DB.prepare(`UPDATE question_preparations SET status='ready',version=version+1 WHERE attempt_id=? AND status='in_preparation' RETURNING attempt_id`).bind(id).first();
 if(!changed)return fail('Fragen noch nicht zugeteilt oder bereits freigegeben',409);
 await env.DB.prepare(`INSERT INTO audit_events(actor_id,action,entity,entity_id) VALUES(?,'questions_ready','exam_attempt',?)`).bind(u.id,id).run();return apiJson({ok:true});
}
export async function closure(env,u,id,body,checkPin){
 if(!commission(u))return fail('Kommissionsberechtigung erforderlich',403);
 if(typeof body?.pin!=='string'||body.acknowledge!==true)return fail('Bestätigung und PIN erforderlich');
 const rows=await env.DB.prepare(`SELECT r.station,r.status,r.legacy_scale FROM station_results r WHERE r.attempt_id=?`).bind(id).all();
 if(rows.results.length!==2||rows.results.some(r=>r.status!=='confirmed'||r.legacy_scale===20))return fail('Beide Stationen müssen im aktuellen 200-Punkte-Schema bestätigt sein',409);
 const q=await env.DB.prepare("SELECT COUNT(*) AS n FROM commission_questions WHERE attempt_id=? AND question_number<>''").bind(id).first();
 const prep=await env.DB.prepare('SELECT status FROM question_preparations WHERE attempt_id=?').bind(id).first();
 if(q.n!==5||prep?.status!=='ready')return fail('Fragenziehung/Vorbereitung nicht abgeschlossen',409);

 try{await env.DB.batch([env.DB.prepare('INSERT INTO commission_closures(attempt_id,closed_by) VALUES(?,?)').bind(id,u.id),env.DB.prepare(`INSERT INTO audit_events(actor_id,action,entity,entity_id) VALUES(?,'commission_closed_demo','exam_attempt',?)`).bind(u.id,id)]);}catch{return fail('Abschluss bereits vorhanden oder Datenkonflikt',409)}
 return apiJson({ok:true,disclaimer:'Technischer Testabschluss; kein offizieller Rechtsnachweis'});
}
export async function listUsers(env,u){if(!admin(u))return fail('Nur Admin',403);const rows=await env.DB.prepare(`SELECT a.id,a.email,a.display_name,a.initials,a.role,a.active,a.pruefung,a.redaktion,CASE WHEN g.permission IS NULL THEN 0 ELSE 1 END AS observer FROM app_users a LEFT JOIN user_grants g ON g.user_id=a.id AND g.permission='question_observer' WHERE a.deleted_at IS NULL ORDER BY a.display_name`).all();return apiJson({users:rows.results});}
export async function saveUser(env,u,b){
 if(!admin(u))return fail('Nur Administration',403);
 if(!b||typeof b.email!=='string'||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email)||typeof b.display_name!=='string'||b.display_name.trim().length<2||b.display_name.length>100||typeof b.initials!=='string'||b.initials.trim().length<1||b.initials.length>12)return fail('Ungültige Benutzerdaten');
 // Global users have no examiner function until they are assigned to a session.
 // Keep legacy DB CHECK-compatible 'reader' value; this grants no session access.
 if((b.pruefung!==undefined&&typeof b.pruefung!=="boolean")||(b.redaktion!==undefined&&typeof b.redaktion!=="boolean"))return fail("Ungültige Plattformberechtigungen");
 const pruefung=b.pruefung!==false,redaktion=b.redaktion===true;
 const id=crypto.randomUUID(),email=b.email.trim().toLowerCase();
 const cmds=[env.DB.prepare(`INSERT INTO app_users(id,email,display_name,initials,role,active,pruefung,redaktion) VALUES(?,?,?,?, 'reader',1,?,?)`).bind(id,email,b.display_name.trim(),b.initials.trim(),+pruefung,+redaktion)];
 cmds.push(env.DB.prepare(`INSERT INTO audit_events(actor_id,action,entity,entity_id,new_value) VALUES(?,'user_created','app_user',?,?)`).bind(u.id,id,JSON.stringify({email,account_type:'standard',pruefung,redaktion})));
 try{await env.DB.batch(cmds)}catch{return fail('Benutzer existiert bereits oder Daten ungültig',409)}
 return apiJson({ok:true,notice:'Benutzer angelegt. E-Mail zusätzlich in Cloudflare Access zulassen; Prüferfunktion je Termin zuweisen.'},201);
}
/** Global exam access and content editing are independent of session functions. */
export async function setUserPermissions(env,u,id,b){
 if(!admin(u))return fail("Nur Administratoren",403);
 if(typeof b?.pruefung!=="boolean"||typeof b?.redaktion!=="boolean")return fail("Ungültige Plattformberechtigungen");
 const target=await env.DB.prepare("SELECT role,pruefung,redaktion FROM app_users WHERE id=? AND deleted_at IS NULL").bind(id).first();
 if(!target)return fail("Benutzer nicht gefunden",404);
 if(target.role==="admin"&&!b.pruefung)return fail("Administratoren benötigen Prüfungszugriff",409);
 await env.DB.batch([
  env.DB.prepare("UPDATE app_users SET pruefung=?,redaktion=? WHERE id=? AND deleted_at IS NULL AND (role<>'admin' OR ?=1)").bind(+b.pruefung,+b.redaktion,id,+b.pruefung),
  env.DB.prepare("INSERT INTO audit_events(actor_id,action,entity,entity_id,old_value,new_value) VALUES(?,'platform_permissions_changed','app_user',?,?,?)").bind(u.id,id,JSON.stringify({pruefung:!!target.pruefung,redaktion:!!target.redaktion}),JSON.stringify({pruefung:b.pruefung,redaktion:b.redaktion}))
 ]);
 return apiJson({ok:true});
}
/** Permanent administrators are global. Only an active admin may grant or revoke. */
export async function setPermanentAdmin(env,u,id,b){
 if(!admin(u))return fail('Nur Administratoren dürfen Administratorrechte verwalten',403);
 if(!b||typeof b.enabled!=='boolean'||b.confirm!==(b.enabled?'ADMIN FREIGEBEN':'ADMIN ENTZIEHEN'))return fail('Ausdrückliche Bestätigung erforderlich');
 if(id===u.id)return fail('Eigene Administratorberechtigung kann nicht geändert werden',409);
 const target=await env.DB.prepare('SELECT id,email,active,role FROM app_users WHERE id=? AND deleted_at IS NULL').bind(id).first();
 if(!target)return fail('Benutzer nicht gefunden',404);
 if(!target.active)return fail('Nur aktive Konten können Administratorrechte erhalten oder verlieren',409);
 if(b.enabled && target.role==='admin')return fail('Bereits Administrator',409);
 if(!b.enabled && target.role!=='admin')return fail('Kein Administrator',409);
 const newRole=b.enabled?'admin':'reader';
 const changed=await env.DB.prepare('UPDATE app_users SET role=?,pruefung=CASE WHEN ?=1 THEN 1 ELSE pruefung END WHERE id=? AND active=1 AND role=? RETURNING id').bind(newRole,+b.enabled,id,target.role).first();
 if(!changed)return fail('Berechtigung wurde zwischenzeitlich geändert. Bitte neu laden.',409);
 await env.DB.prepare(`INSERT INTO audit_events(actor_id,action,entity,entity_id,old_value,new_value) VALUES(?,?,?,?,?,?)`)
   .bind(u.id,b.enabled?'permanent_admin_granted':'permanent_admin_revoked','app_user',id,JSON.stringify({role:target.role}),JSON.stringify({role:newRole,email:target.email})).run();
 return apiJson({ok:true,permanent_admin:b.enabled});
}
export async function setUserActive(env,u,id,b){
 if(!admin(u))return fail('Nur Admin',403);
 if(!b||typeof b.active!=='boolean'||id===u.id)return fail('Ungültig; eigenes Administratorkonto kann nicht deaktiviert werden');
 const result=await env.DB.prepare('UPDATE app_users SET active=? WHERE id=? AND deleted_at IS NULL RETURNING id').bind(b.active?1:0,id).first();
 if(!result)return fail('Benutzer nicht gefunden',404);
 await env.DB.prepare(`INSERT INTO audit_events(actor_id,action,entity,entity_id,new_value) VALUES(?,'user_status_changed','app_user',?,?)`).bind(u.id,id,JSON.stringify({active:b.active})).run();
 return apiJson({ok:true});
}

/** Edit the displayed abbreviation without touching account type or exam assignments. */
export async function updateUserInitials(env,u,id,b){
 if(!admin(u))return fail('Nur Administratoren',403);
 const initials=typeof b?.initials==='string'?b.initials.trim():'';
 if(!initials||initials.length>12||/[\x00-\x1f]/.test(initials))return fail('Kürzel muss 1–12 gültige Zeichen enthalten',400);
 const original=await env.DB.prepare('SELECT initials FROM app_users WHERE id=? AND deleted_at IS NULL').bind(id).first();
 if(!original)return fail('Benutzer nicht gefunden',404);
 const updated=await env.DB.prepare('UPDATE app_users SET initials=? WHERE id=? AND deleted_at IS NULL RETURNING id').bind(initials,id).first();
 if(!updated)return fail('Benutzer inzwischen entfernt',409);
 await env.DB.prepare(`INSERT INTO audit_events(actor_id,action,entity,entity_id,old_value,new_value) VALUES(?,'user_initials_updated','app_user',?,?,?)`).bind(u.id,id,JSON.stringify({initials:original.initials}),JSON.stringify({initials})).run();
 return apiJson({ok:true});
}
/** Remove login and anonymize account fields while keeping FK audit/exam history valid. */
export async function deleteUser(env,u,id,b){
 if(!admin(u))return fail('Nur Administratoren',403);
 if(id===u.id)return fail('Das eigene Konto kann nicht gelöscht werden',409);
 if(b?.confirm!=='BENUTZER LÖSCHEN')return fail('Bestätigung BENUTZER LÖSCHEN erforderlich',400);
 const changed=await env.DB.prepare(`UPDATE app_users SET active=0,pruefung=0,redaktion=0,role='reader',email='deleted-' || id || '@deleted.invalid',display_name='Gelöschter Benutzer',initials='–',deleted_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
 WHERE id=? AND deleted_at IS NULL AND id<>? AND (role<>'admin' OR (SELECT COUNT(*) FROM app_users WHERE role='admin' AND active=1 AND deleted_at IS NULL)>1) RETURNING id`).bind(id,u.id).first();
 if(!changed)return fail('Benutzer nicht gefunden, bereits gelöscht oder letzter aktiver Administrator',409);
 await env.DB.prepare(`INSERT INTO audit_events(actor_id,action,entity,entity_id,new_value) VALUES(?,'user_account_deleted','app_user',?,?)`).bind(u.id,id,JSON.stringify({login_revoked:true,account_anonymized:true})).run();
 return apiJson({ok:true,notice:'Benutzerzugang entfernt; historische Prüfungszuordnungen und Auditeinträge bleiben nachvollziehbar.'});
}
