import {normalizeQrPayload} from './qr.js';
import {apiJson} from './v05.js';
import {resolveCandidate} from './v07.js';
import {checkCommissionReady,completionCheck} from './v18.js';
const fail=(m,s=400)=>apiJson({error:m},s);
const commission=u=>['admin','commission'].includes(u.role),admin=u=>u.role==='admin';
// Identical slot ranges from the uploaded rs_pruefungsfragen-main/public/app.js.
const ranges={1:[[1,5],[10,56],[62,93],[283,300]],2:[[6,9],[57,61],[94,189]],3:[[190,282]]};
export const topicForNumber=n=>Object.entries(ranges).find(([k,rs])=>rs.some(([a,b])=>n>=a&&n<=b))?.[0]||null;
const slotTopic=i=>i<2?1:i<4?2:3;
const validGrades=b=>['practice1','practice2','oral1','oral2','oral3'].every(k=>Number.isInteger(b?.[k])&&b[k]>=1&&b[k]<=5);
export async function importCatalog(env,u,b){
 if(!admin(u))return fail('Nur Admin',403);
 if(!Array.isArray(b?.questions)||b.questions.length<1||b.questions.length>300)return fail('1–300 Fragen als Export erwartet');
 const keys=new Set(),qs=[];
 for(const q of b.questions){const n=q?.number;if(!Number.isInteger(n)||!topicForNumber(n)||keys.has(n)||typeof q.question!=='string'||!q.question.trim()||q.question.length>10000)return fail('Ungültige oder doppelte Frage '+n);keys.add(n);
 const content=Array.isArray(q.content)?q.content:[];
 if(content.length>100||content.some(c=>!c||!['text','image'].includes(c.type)||(c.type==='text'&&(typeof c.content!=='string'||c.content.length>20000))||(c.type==='image'&&(typeof c.path!=='string'||!/^\/questions-media\/q\d{3}-\d{2}\.png$/.test(c.path)))))return fail('Ungültiger Antwortbaustein in Frage '+n);
 qs.push({n,subject:Number(topicForNumber(n)),question:q.question.trim(),short:typeof q.short_answer==='string'?q.short_answer.slice(0,30000):'',content:JSON.stringify(content)});}
 // Only allow first import into empty catalog; never silently replace questions referenced by assessments.
 const current=await env.DB.prepare('SELECT COUNT(*) AS n FROM question_catalog_import').first();if(current.n)return fail('Fragenkatalog bereits importiert. Updates benötigen kontrollierte Versionierung; kein stilles Überschreiben.',409);
 await env.DB.batch([...qs.map(q=>env.DB.prepare('INSERT INTO question_catalog_import(number,subject,question,short_answer,content_json) VALUES(?,?,?,?,?)').bind(q.n,q.subject,q.question,q.short,q.content)),env.DB.prepare(`INSERT INTO audit_events(actor_id,action,entity,entity_id,new_value) VALUES(?,'question_catalog_import','question_catalog','v08',?)`).bind(u.id,JSON.stringify({count:qs.length}))]);
 return apiJson({count:qs.length});
}
export async function catalogStatus(env,u){if(!['admin','commission','reader'].includes(u.role)&&!u.permissions?.includes('question_observer'))return fail('Nicht berechtigt',403);const result=await env.DB.prepare('SELECT COUNT(*) AS count FROM question_catalog_import').first();return apiJson(result);}
export async function getQuestions(env,u,id){
 if(!commission(u)&&!u.permissions?.includes('question_observer'))return fail('Nicht berechtigt',403);
 const p=await env.DB.prepare('SELECT status FROM question_preparations WHERE attempt_id=?').bind(id).first();if(!p)return fail('Fragen noch nicht zugeordnet',409);
 const rows=await env.DB.prepare(`SELECT cq.slot,cq.category,cq.question_number,cat.question,cat.short_answer,cat.content_json FROM commission_questions cq LEFT JOIN question_catalog_import cat ON cat.number=CAST(cq.question_number AS INTEGER) WHERE cq.attempt_id=? ORDER BY cq.slot`).bind(id).all();
 return apiJson({questions:rows.results.map(r=>({...r,content:r.content_json?JSON.parse(r.content_json):[]}))});
}
export async function verifyCommission(env,u,id,b){
 if(!commission(u))return fail('Kommissionsrecht erforderlich',403);
 if(!b||b.person_checked!==true||typeof b.payload!=='string')return fail('QR-Code und Geburtsdatumsprüfung erforderlich');
 if(!await checkCommissionReady(env,id))return fail('Kommission erst nach bestätigter Praxis und freigegebener Vorbereitung',409);
 const a=await env.DB.prepare('SELECT session_id,status FROM exam_attempts WHERE id=?').bind(id).first();if(!a||a.status!=='active')return fail('Prüfling nicht aktiv',409);
 const response=await resolveCandidate(env,u,a.session_id,{payload:b.payload});if(!response.ok)return response;
 const c=(await response.json()).candidate;if(c.id!==id)return fail('QR gehört zu anderer Person',409);
 await env.DB.batch([env.DB.prepare(`INSERT INTO commission_identity_checks(attempt_id,actor_id,verified_at) VALUES(?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now')) ON CONFLICT(attempt_id,actor_id) DO UPDATE SET verified_at=excluded.verified_at`).bind(id,u.id),env.DB.prepare(`INSERT INTO audit_events(actor_id,action,entity,entity_id) VALUES(?,'commission_identity_verified','exam_attempt',?)`).bind(u.id,id)]);
 return apiJson({ok:true,name:`${c.first_name} ${c.last_name}`,birth_date:c.birth_date});
}
export async function getGrades(env,u,id){if(!commission(u))return fail('Nicht berechtigt',403);const grades=await env.DB.prepare('SELECT * FROM effective_commission_grades WHERE attempt_id=?').bind(id).first();return apiJson({grades:grades||null});}
export async function saveGrades(env,u,id,b,checkPin){
 if(!commission(u))return fail('Nicht berechtigt',403);
 // Lagebild is part of Rettungswesen; there is no separate grading checkbox.
 if(!validGrades(b)||b.acknowledge!==true)return fail('Fünf Noten (1–5) und persönliche Bestätigung erforderlich');
 const checked=await env.DB.prepare(`SELECT verified_at FROM commission_identity_checks WHERE attempt_id=? AND actor_id=?`).bind(id,u.id).first();
 if(!checked||Date.now()-Date.parse(checked.verified_at)>30*60*1000)return fail('QR-/Identitätskontrolle erneut durchführen (30 Minuten)',409);
 const prep=await env.DB.prepare('SELECT status FROM question_preparations WHERE attempt_id=?').bind(id).first();if(prep?.status!=='ready')return fail('Fragenvorbereitung noch nicht freigegeben',409);
 const lagebild=await env.DB.prepare('SELECT lagebild_included FROM question_preparations WHERE attempt_id=?').bind(id).first();
 if(!lagebild?.lagebild_included)return fail('Frage 6 Lagebild wurde in der Vorbereitung nicht bestätigt',409);
 const results=await env.DB.prepare('SELECT station,id,points,status,negative,legacy_scale FROM effective_station_results WHERE attempt_id=? ORDER BY station').bind(id).all();
 if(results.results.length!==2||results.results.some(r=>r.status!=='confirmed'||r.legacy_scale===20))return fail('Beide Praxisstationen müssen im 200-Punkte-Schema bestätigt sein',409);
 for(const r of results.results.filter(x=>x.negative)){const n=await env.DB.prepare('SELECT result_id FROM negative_reports WHERE result_id=? AND correction_revision=COALESCE((SELECT MAX(revision) FROM station_result_corrections WHERE result_id=?),0)').bind(r.id,r.id).first();if(!n)return fail('Digitales Negativprotokoll für Praxis '+r.station+' fehlt',409)}
 // Only hard constraint: a negative practical result cannot receive a positive grade.
 if((results.results[0].negative&&b.practice1!==5)||(results.results[1].negative&&b.practice2!==5))return fail('Negative Praxisbeurteilung erfordert Note 5',409);
 const present=await env.DB.prepare('SELECT attempt_id FROM commission_grades WHERE attempt_id=?').bind(id).first();if(present)return fail('Noten bereits abgeschlossen; keine stille Änderung erlaubt',409);

 const vals=['practice1','practice2','oral1','oral2','oral3'].map(k=>b[k]);
 const hasNegative=vals.includes(5)||results.results.some(r=>r.negative);
 const avg=hasNegative?0:vals.reduce((a,b)=>a+b,0)/5;
 try{await env.DB.batch([env.DB.prepare('INSERT INTO commission_grades(attempt_id,practice1,practice2,oral1,oral2,oral3,average,recorded_by,lagebild_correct) VALUES(?,?,?,?,?,?,?,?,?)').bind(id,...vals,avg,u.id,1),env.DB.prepare(`INSERT INTO audit_events(actor_id,action,entity,entity_id,new_value) VALUES(?,'commission_grades_confirmed','exam_attempt',?,?)`).bind(u.id,id,JSON.stringify({grades:vals,mean:hasNegative?null:avg,negative:hasNegative,lagebild_text_recorded:true}))]);}catch{return fail('Datensatzkonflikt – bitte aktualisieren',409)}
 return apiJson({ok:true,average:hasNegative?null:avg,negative:hasNegative,notice:hasNegative?'Wiederholung erforderlich; kein Notendurchschnitt.':'Nur technischer Notenschnitt, keine automatisch rechtsgültige Gesamtnote.'});
}
export async function report(env,u,id,options={}){
 if(!commission(u)&&!admin(u))return fail('Nicht berechtigt',403);
 const a=await env.DB.prepare(`SELECT a.id,a.exam_number,s.title,s.exam_date,s.venue,c.first_name,c.last_name,c.birth_date,c.street_address,c.postal_code,c.city,c.personnel_no FROM exam_attempts a JOIN exam_sessions s ON s.id=a.session_id JOIN candidates c ON c.id=a.candidate_id WHERE a.id=?`).bind(id).first();if(!a)return fail('Nicht gefunden',404);
 const grades=await env.DB.prepare('SELECT * FROM effective_commission_grades WHERE attempt_id=?').bind(id).first();if(!grades)return fail('Kommission noch nicht benotet',409);
 if(!options.allowArchivedLegacy){const completed=await completionCheck(env,u,id);const result=await completed.json();if(!result.ready)return fail('PDF gesperrt: '+result.missing.join('; '),409);}
 const stations=await env.DB.prepare(`SELECT r.station,r.role,r.scenario,r.variant,r.points,r.negative,r.ko_criterion,r.confirmed_at,u.display_name AS examiner,u.initials FROM effective_station_results r LEFT JOIN app_users u ON r.confirmed_by=u.id WHERE r.attempt_id=? ORDER BY r.station`).bind(id).all();
 const questions=await env.DB.prepare('SELECT slot,category,question_number FROM commission_questions WHERE attempt_id=? ORDER BY slot').bind(id).all();
 const preparation=await env.DB.prepare('SELECT lagebild_text FROM question_preparations WHERE attempt_id=?').bind(id).first();
 const examiner=await env.DB.prepare('SELECT display_name FROM app_users WHERE id=?').bind(grades.recorded_by).first();
 return apiJson({candidate:a,stations:stations.results,questions:questions.results,lagebild_text:preparation?.lagebild_text||'',grades,recorded_by:examiner?.display_name||'',print_only:true});
}
