import {simulationApi,protocol as simulationProtocol} from "./exam-simulation.js";
import {printView} from './print.js';
import {negativePrint} from './negativePrint.js';
import * as v18 from './v18.js';
import * as v19 from './v19.js';
import * as v08 from './v08.js';
import * as v09 from './v09.js';
import * as v07 from './v07.js';
import * as v06 from './v06.js';
import { importPeople, issueQr, resolveQr, pinStatus, setupPin, checkPin, createTeam } from './v05.js';
import { accessIdentity } from './access.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type':'application/json; charset=utf-8', 'cache-control':'no-store', 'x-content-type-options':'nosniff', 'referrer-policy':'no-referrer' }
});
const error = (message, status = 400) => json({ error: message }, status);
const uuid = () => crypto.randomUUID();
const actorRoles = { read:['admin','examiner','commission','reader'], practice:['admin','examiner'], commission:['admin','commission'], admin:['admin'] };
const allow = (user, action) => actorRoles[action]?.includes(user.role);
async function authenticate(request, env) {
  const {email}=await accessIdentity(request,env);
  const user = await env.DB.prepare('SELECT id,email,display_name,initials,role FROM app_users WHERE email=? AND active=1 AND deleted_at IS NULL AND (pruefung=1 OR role=\'admin\')').bind(email).first();
  if (!user) throw Object.assign(new Error('Dieses Konto ist nicht als Prüfer/Benutzer freigeschaltet'),{status:403});
  const grants=await env.DB.prepare('SELECT permission FROM user_grants WHERE user_id=?').bind(user.id).all();
  user.permissions=grants.results.map(x=>x.permission);
  return user;
}
async function bodyOf(request,limit=8192) {
  if (Number(request.headers.get('content-length') || 0)>limit) throw Object.assign(new Error('Anfrage zu groß'),{status:413});
  const text=await request.text();
  if(text.length>limit) throw Object.assign(new Error('Anfrage zu groß'),{status:413});
  try {return JSON.parse(text);}catch{throw Object.assign(new Error('Ungültiges JSON'),{status:400});}
}
function checkOrigin(request) {
  if (!['POST','PUT','PATCH','DELETE'].includes(request.method)) return;
  const origin=request.headers.get('Origin');
  if (!origin || origin!==new URL(request.url).origin) throw Object.assign(new Error('Ungültiger Request-Ursprung'),{status:403});
  if (!(request.headers.get('content-type') || '').startsWith('application/json')) throw Object.assign(new Error('JSON erforderlich'),{status:415});
}
function state(r) { return {id:r.id,attempt_id:r.attempt_id,station:r.station,role:r.role||'',scenario:r.scenario,variant:r.variant,points:r.points,negative:!!r.negative,identity_checked:!!r.identity_checked,status:r.status,confirmed_by:r.confirmed_by,confirmed_at:r.confirmed_at,version:r.version}; }
async function allAttempts(env) {
  const attempts=await env.DB.prepare(`SELECT a.id,a.exam_number,a.status,c.first_name,c.last_name,c.birth_date,c.personnel_no,s.title,s.exam_date
    FROM exam_attempts a JOIN candidates c ON a.candidate_id=c.id JOIN exam_sessions s ON a.session_id=s.id ORDER BY a.exam_number`).all();
  const results=await env.DB.prepare('SELECT * FROM station_results').all();
  const map=new Map();
  for (const r of results.results) { if(!map.has(r.attempt_id))map.set(r.attempt_id,[]);map.get(r.attempt_id).push(state(r)); }
  return attempts.results.map(a=>({...a,results:map.get(a.id)||[],negative_confirmed:(map.get(a.id)||[]).some(r=>r.negative&&r.status==='confirmed'),negative_pending:(map.get(a.id)||[]).some(r=>r.negative&&r.status==='draft')}));
}
async function team(env,id) {
  const t=await env.DB.prepare('SELECT * FROM practice_teams WHERE id=?').bind(id).first();
  if(!t)return null;
  const members=await env.DB.prepare(`SELECT a.id AS attempt_id,a.exam_number,c.first_name,c.last_name,c.birth_date,c.personnel_no,r.*
  FROM team_members tm JOIN exam_attempts a ON tm.attempt_id=a.id JOIN candidates c ON a.candidate_id=c.id
  JOIN station_results r ON r.attempt_id=a.id AND r.station=? WHERE tm.team_id=? ORDER BY a.exam_number`).bind(t.station,id).all();
  return {...t,members:members.results.map(r=>({...r,negative:!!r.negative,identity_checked:!!r.identity_checked}))};
}
function validateDraft(b) {
  if(!b || !['patient','equipment',''].includes(b.role))throw Object.assign(new Error('Rolle ungültig'),{status:400});
  if(typeof b.scenario!=='string'||b.scenario.length>120||typeof b.variant!=='string'||b.variant.length>120)throw Object.assign(new Error('Szenario/Ausprägung ungültig'),{status:400});
  if(b.points!==null&&(!Number.isInteger(b.points)||b.points<0||b.points>20))throw Object.assign(new Error('Punkte müssen zwischen 0 und 20 liegen'),{status:400});
  if(typeof b.negative!=='boolean'||typeof b.identity_checked!=='boolean'||!Number.isSafeInteger(b.version)||b.version<0)throw Object.assign(new Error('Ungültige Eingabe'),{status:400});
}
async function updateDraft(env,user,id,b) {
  validateDraft(b);
  const r=await env.DB.prepare('SELECT r.*,a.status AS attempt_status,s.status AS session_status FROM station_results r JOIN exam_attempts a ON a.id=r.attempt_id JOIN exam_sessions s ON s.id=a.session_id WHERE r.id=?').bind(id).first();
  if(!r)return error('Bewertung nicht gefunden',404);
  if(r.status!=='draft'||r.attempt_status!=='active'||r.session_status!=='active')return error('Bewertung gesperrt',409);
  // If partner already confirmed, their role is fixed and cannot be duplicated.
  const conflict=b.role?await env.DB.prepare(`SELECT COUNT(*) AS n FROM team_members my JOIN practice_teams t ON t.id=my.team_id JOIN team_members other ON other.team_id=t.id AND other.attempt_id<>my.attempt_id
    JOIN station_results sr ON sr.attempt_id=other.attempt_id AND sr.station=t.station
    WHERE my.attempt_id=? AND t.station=? AND sr.role=? AND sr.status='confirmed'`).bind(r.attempt_id,r.station,b.role).first():{n:0};
  if(conflict.n)return error('Die Partnerrolle ist bereits bestätigt und darf nicht doppelt vergeben werden',409);
  const result=await env.DB.prepare(`UPDATE station_results SET role=?,scenario=?,variant=?,points=?,negative=?,identity_checked=?,version=version+1
    WHERE id=? AND version=? AND status='draft' RETURNING *`).bind(b.role||null,b.scenario.trim(),b.variant.trim(),b.points,b.negative?1:0,b.identity_checked?1:0,id,b.version).first();
  if(!result)return error('Datensatz wurde inzwischen geändert – bitte neu laden',409);
  // Admin/audit responsibility: draft change gets actor via separate event; confirmation has DB trigger.
  await env.DB.prepare(`INSERT INTO audit_events(actor_id,action,entity,entity_id,new_value) VALUES(?,'draft_edited','station_result',?,?)`).bind(user.id,id,JSON.stringify({version:result.version})).run();
  return json({result:state(result)});
}
async function confirm(env,user,id,b) {
  if(!b||!Number.isSafeInteger(b.version)||typeof b.pin!=='string')return error('Version und PIN erforderlich',400);
  const r=await env.DB.prepare(`SELECT r.*,a.status AS attempt_status,s.status AS session_status FROM station_results r JOIN exam_attempts a ON r.attempt_id=a.id JOIN exam_sessions s ON a.session_id=s.id WHERE r.id=?`).bind(id).first();
  if(!r)return error('Bewertung nicht gefunden',404);
  if(r.status!=='draft'||r.attempt_status!=='active'||r.session_status!=='active')return error('Bewertung gesperrt',409);
  if(!r.role||!r.scenario||!r.variant||r.points===null||r.identity_checked!==1)return error('Rolle, Szenario, Ausprägung, Punkte oder Identitätskontrolle fehlen',400);
  const members=await env.DB.prepare(`SELECT sr.role,sr.status FROM team_members tm JOIN practice_teams t ON t.id=tm.team_id
  JOIN team_members m2 ON m2.team_id=tm.team_id JOIN station_results sr ON sr.attempt_id=m2.attempt_id AND sr.station=t.station
  WHERE tm.attempt_id=? AND t.station=?`).bind(r.attempt_id,r.station).all();
  if(members.results.length!==2 || members.results.some(m=>!m.role) || new Set(members.results.map(m=>m.role)).size!==2)return error('Zweierteam muss zwei unterschiedliche Rollen haben',409);
  if(!await checkPin(env,user,b.pin))return error('PIN ungültig. Nach fünf Fehlversuchen erfolgt eine 15-minütige Sperre.',403);
  // Conditional SQL independently confirms one participant; roles re-checked in SQL against possible concurrent writes.
  const stmt=env.DB.prepare(`UPDATE station_results SET status='confirmed', confirmed_by=?,confirmed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'), version=version+1
  WHERE id=? AND status='draft' AND version=? AND role IS NOT NULL AND scenario<>'' AND variant<>'' AND points IS NOT NULL AND identity_checked=1
  AND EXISTS (SELECT 1 FROM team_members me JOIN practice_teams t ON t.id=me.team_id JOIN team_members partner ON partner.team_id=t.id AND partner.attempt_id<>me.attempt_id
   JOIN station_results other ON other.attempt_id=partner.attempt_id AND other.station=t.station
   WHERE me.attempt_id=station_results.attempt_id AND t.station=station_results.station AND other.role IS NOT NULL AND other.role<>station_results.role)
  RETURNING *`);
  const results=await env.DB.batch([
    stmt.bind(user.id,id,b.version),
    env.DB.prepare(`INSERT INTO station_confirmations(result_id,examiner_id,method,result_version)
      SELECT id,?,'access_plus_pin',version FROM station_results WHERE id=? AND status='confirmed' AND confirmed_by=? AND version=?`).bind(user.id,id,user.id,b.version+1),
    env.DB.prepare(`INSERT INTO audit_events(actor_id,action,entity,entity_id,new_value)
      SELECT ?,'pin_confirmed','station_result',id,json_object('result_version',version,'method','access_plus_pin')
      FROM station_results WHERE id=? AND status='confirmed' AND confirmed_by=? AND version=?`).bind(user.id,id,user.id,b.version+1)
  ]);
  const result=results[0]?.results?.[0];
  if(!result)return error('Daten wurden geändert oder Teamrollen sind nicht gültig – bitte neu laden',409);
  return json({result:state(result),confirmed_by:{id:user.id,initials:user.initials,name:user.display_name},confirmation_method:'access_plus_pin'});
}
async function updateQuestion(env,user,attempt,slot,b) {
  if(!Number.isInteger(slot)||slot<1||slot>5||!b||typeof b.question_number!=='string'||b.question_number.length>32)return error('Ungültige Frage',400);
  const session=await env.DB.prepare(`SELECT a.status AS astatus,s.status AS sstatus FROM exam_attempts a JOIN exam_sessions s ON a.session_id=s.id WHERE a.id=?`).bind(attempt).first();
  if(!session)return error('Laufzettel nicht gefunden',404);
  if(session.astatus!=='active'||session.sstatus!=='active')return error('Prüfung geschlossen',409);
  const result=await env.DB.prepare(`UPDATE commission_questions SET question_number=?,updated_by=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE attempt_id=? AND slot=? RETURNING *`).bind(b.question_number.trim(),user.id,attempt,slot).first();
  if(!result)return error('Fragenslot nicht gefunden',404);
  await env.DB.prepare(`INSERT INTO audit_events(actor_id,action,entity,entity_id,new_value) VALUES(?,'question_changed','commission_question',?,?)`).bind(user.id,`${attempt}:${slot}`,JSON.stringify({question_number:result.question_number})).run();
  return json({question:result});
}
async function api(req,env) {
  checkOrigin(req);
  let user=await authenticate(req,env);
  const url=new URL(req.url),p=url.pathname,method=req.method;
  // Enforce per-exam assignment for every session/attempt/result API call, including legacy endpoints.
  let requestSession=p.match(/^\/api\/sessions\/([a-zA-Z0-9-]+)(?:\/|$)/)?.[1];
  if(!requestSession){const attempt=p.match(/^\/api\/attempts\/([a-zA-Z0-9-]+)(?:\/|$)/)?.[1];
    if(attempt){const r=await env.DB.prepare('SELECT session_id FROM exam_attempts WHERE id=?').bind(attempt).first();requestSession=r?.session_id; if(!r)return error('Prüfling nicht gefunden',404)}
  }
  if(!requestSession){const result=p.match(/^\/api\/(?:v06\/)?results\/([a-zA-Z0-9-]+)(?:\/|$)/)?.[1];
    if(result){const r=await env.DB.prepare('SELECT a.session_id FROM station_results r JOIN exam_attempts a ON a.id=r.attempt_id WHERE r.id=?').bind(result).first();requestSession=r?.session_id;if(!r)return error('Bewertung nicht gefunden',404)}
  }
  if(!requestSession && p==='/api/import' && method==='POST'){
    // existing importer validates session; request body is parsed once and passed onward below.
    const b=await bodyOf(req.clone(),90000);requestSession=b?.session_id;
  }
  if(!requestSession && p==='/api/identity/manual' && method==='POST'){
    const b=await bodyOf(req.clone());if(b?.attempt_id){const r=await env.DB.prepare('SELECT session_id FROM exam_attempts WHERE id=?').bind(b.attempt_id).first();requestSession=r?.session_id}
  }
  if(requestSession){const scoped=await v18.scopedUser(env,user,requestSession);if(!scoped)return error('Keine Freigabe für diesen Prüfungstermin',403);user=scoped}
  const sim=p.match(/^\/api\/sessions\/([a-zA-Z0-9-]+)\/stations\/([12])\/simulation\/(cases|status|start|collect|release|cancel|remote)(?:\/([a-f0-9-]{36}))?(?:\/([a-z-]+))?$/);
  if(sim)return simulationApi(req,env,user,sim[1],sim[2],sim[3],sim[4],sim[5]);
  const protocol=p.match(/^\/api\/results\/([a-zA-Z0-9-]+)\/simulation-pdf$/);
  if(protocol&&method==="GET")return simulationProtocol(env,user,protocol[1]);
  // V1.9: global admin elevation (Cloudflare Access identity remains the login method).
  const permanentAdmin=p.match(/^\/api\/users\/([a-zA-Z0-9-]+)\/permanent-admin$/);
  if(method==='PUT'&&permanentAdmin)return v07.setPermanentAdmin(env,user,permanentAdmin[1],await bodyOf(req));



  if(method==='GET'&&p==='/api/email-config')return user.role==='admin'?json({configured:!!env.RESEND_API_KEY&&!!env.MAIL_FROM,provider:'Resend'}):error('Nur Administrator',403);

  // V1.9 version history: the current version remains the default; historical versions are watermarked.
  const history=p.match(/^\/api\/attempts\/([a-zA-Z0-9-]+)\/document-versions(?:\/([0-9]+)\/print)?$/);
  if(method==='GET'&&history){
    if(!['admin','commission'].includes(user.role))return error('Nur Kommission oder Administration',403);
    if(history[2]){
      const row=await env.DB.prepare('SELECT version,status,snapshot_json FROM document_versions WHERE attempt_id=? AND version=?').bind(history[1],Number(history[2])).first();
      if(!row)return error('Dokumentversion nicht gefunden',404);
      return printView({...JSON.parse(row.snapshot_json),document_version:row.version,historic_unverified:row.status!=='current'});
    }
    const entries=await env.DB.prepare('SELECT version,status,created_at,content_sha256 FROM document_versions WHERE attempt_id=? ORDER BY version DESC').bind(history[1]).all();
    return json({versions:entries.results});
  }
  if(method==='GET'&&p==='/api/users')return v07.listUsers(env,user);
  if(method==='POST'&&p==='/api/users')return v07.saveUser(env,user,await bodyOf(req));
  const userPermissions=p.match(/^\/api\/users\/([a-zA-Z0-9-]+)\/permissions$/);
  if(method==='PUT'&&userPermissions)return v07.setUserPermissions(env,user,userPermissions[1],await bodyOf(req));
  let v18Path=p.match(/^\/api\/sessions\/([a-zA-Z0-9-]+)\/assignments(?:\/([a-zA-Z0-9-]+))?$/);
  if(v18Path&&method==='GET')return v18.listAssignments(env,user,v18Path[1]);
  if(v18Path&&method==='POST'&&!v18Path[2])return v18.assignUser(env,user,v18Path[1],await bodyOf(req));
  if(v18Path&&method==='DELETE'&&v18Path[2])return v18.unassignUser(env,user,v18Path[1],v18Path[2]);
  
  const termClose=p.match(/^\/api\/sessions\/([a-zA-Z0-9-]+)\/close$/);
  if(termClose&&method==='POST'){
    if(user.role!=='admin')return error('Nur Administration',403);
    const data=await bodyOf(req);
    if(data?.confirm!=='ABSCHLIESSEN')return error('Explizite Bestätigung erforderlich',400);
    const term=await env.DB.prepare('SELECT id,status,archived_at FROM exam_sessions WHERE id=?').bind(termClose[1]).first();
    if(!term||term.archived_at)return error('Aktiver Prüfungstermin nicht gefunden',404);
    if(term.status!=='active')return error('Termin ist nicht aktiv',409);
    const stats=await env.DB.prepare(`SELECT COUNT(*) AS total, SUM(CASE WHEN g.attempt_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM commission_rechecks c WHERE c.attempt_id=a.id AND c.cleared_at IS NULL) AND EXISTS (SELECT 1 FROM document_versions dv WHERE dv.attempt_id=a.id AND dv.status='current') THEN 1 ELSE 0 END) AS finished
      FROM exam_attempts a LEFT JOIN effective_commission_grades g ON g.attempt_id=a.id
      WHERE a.session_id=? AND a.archived_at IS NULL AND a.status!='cancelled'`).bind(termClose[1]).first();
    const total=Number(stats?.total||0),finished=Number(stats?.finished||0);
    if(!total||finished!==total)return error(`Noch nicht abgeschlossen: ${total-finished} von ${total} aktiven Prüfungsantritten.`,409);
    const changed=await env.DB.batch([
      env.DB.prepare("UPDATE exam_sessions SET status='closed' WHERE id=? AND status='active'").bind(termClose[1]),
      env.DB.prepare("INSERT INTO audit_events(actor_id,action,entity,entity_id,new_value) VALUES(?,'exam_session_closed','exam_session',?,?)").bind(user.id,termClose[1],JSON.stringify({finished,total}))
    ]);
    return json({closed:true,completed:finished});
  }

  if(method==='GET'&&p==='/api/sessions'){return v06.sessions(env,user)}
  v18Path=p.match(/^\/api\/attempts\/([a-zA-Z0-9-]+)\/(eligibility|completion-check|negative-reports|regrade|reopen-grades|seal-document|email-qr)$/);
  if(v18Path){const [ ,id,action]=v18Path;
    if(method==='GET'&&action==='eligibility')return v18.eligibility(env,user,id);
    if(method==='GET'&&action==='completion-check')return v18.completionCheck(env,user,id);
    if(method==='GET'&&action==='negative-reports')return v18.negativeReports(env,user,id);
    if(method==='POST'&&action==='regrade')return v18.commissionRegrade(env,user,id,await bodyOf(req));
    if(method==='POST'&&action==='reopen-grades')return v18.reopenCommissionGrades(env,user,id,await bodyOf(req));
    if(method==='POST'&&action==='email-qr')return v18.sendQrMail(env,user,id,await bodyOf(req,520000));
    if(method==='POST'&&action==='seal-document'){
      const check=await v18.completionCheck(env,user,id);const status=await check.json();if(!status.ready)return error('Protokoll nicht freigabefähig: '+status.missing.join('; '),409);
      const data=await v08.report(env,user,id);if(!data.ok)return data;
      return v18.sealDocument(env,user,id,await data.json());
    }
  }
  v18Path=p.match(/^\/api\/results\/([a-zA-Z0-9-]+)\/(corrections|negative-report|negative-print)$/);
  if(v18Path&&method==='GET'&&v18Path[2]==='negative-print')return negativePrint(env,user,v18Path[1]);
  if(v18Path&&method==='POST')return v18Path[2]==='corrections'?v18.stationCorrection(env,user,v18Path[1],await bodyOf(req)):v18.saveNegativeReport(env,user,v18Path[1],await bodyOf(req,12000));
  v18Path=p.match(/^\/api\/sessions\/([a-zA-Z0-9-]+)\/qr-email-preview$/);
  if(v18Path&&method==='GET')return v18.mailOverview(env,user,v18Path[1]);
  v18Path=p.match(/^\/api\/sessions\/([a-zA-Z0-9-]+)\/my-role$/);
  if(v18Path&&method==='GET')return json({user});
  if(method==='GET'&&p==='/api/me')return json({user});
  if(method==='POST'&&p==='/api/identity/manual')return v09.fallbackIdentity(env,user,await bodyOf(req));
  let observerList=p.match(/^\/api\/sessions\/([a-zA-Z0-9-]+)\/observer-candidates$/);
  if(method==='GET'&&observerList){
    if(!user.permissions?.includes('question_observer')&&user.role!=='admin')return error('Nicht berechtigt',403);
    const rows=await env.DB.prepare(`SELECT a.id,c.first_name,c.last_name,c.birth_date FROM exam_attempts a JOIN candidates c ON c.id=a.candidate_id WHERE a.session_id=? AND a.archived_at IS NULL AND a.status='active' AND (SELECT COUNT(*) FROM effective_station_results r WHERE r.attempt_id=a.id AND r.status='confirmed' AND r.legacy_scale IS NULL)=2 ORDER BY c.last_name,c.first_name LIMIT 500`).bind(observerList[1]).all();return json({candidates:rows.results});
  }
  if(method==='GET'&&p==='/api/question-catalog/status')return v08.catalogStatus(env,user);
  if(method==='POST'&&p==='/api/question-catalog/import')return v08.importCatalog(env,user,await bodyOf(req,1000000));
  let v8=p.match(/^\/api\/attempts\/([a-zA-Z0-9-]+)\/(commission-identity|grades|print-data|print-view|question-detail)$/);
  if(v8&&method==='POST'&&v8[2]==='commission-identity')return v08.verifyCommission(env,user,v8[1],await bodyOf(req));
  if(v8&&method==='GET'&&v8[2]==='grades')return v08.getGrades(env,user,v8[1]);
  if(v8&&method==='POST'&&v8[2]==='grades')return v08.saveGrades(env,user,v8[1],await bodyOf(req),checkPin);
  if(v8&&method==='GET'&&v8[2]==='print-data')return v08.report(env,user,v8[1]);
  if(v8&&method==='GET'&&v8[2]==='print-view'){
    const attempt=await env.DB.prepare('SELECT archived_at FROM exam_attempts WHERE id=?').bind(v8[1]).first();
    if(attempt?.archived_at){const saved=await env.DB.prepare('SELECT snapshot_json,version FROM document_versions WHERE attempt_id=? ORDER BY version DESC LIMIT 1').bind(v8[1]).first();if(saved)return printView({...JSON.parse(saved.snapshot_json),document_version:saved.version});const legacy=await v08.report(env,user,v8[1],{allowArchivedLegacy:true});if(!legacy.ok)return legacy;return printView({...await legacy.json(),historic_unverified:true});}
    const sealed=await env.DB.prepare("SELECT snapshot_json,version FROM document_versions WHERE attempt_id=? AND status='current' ORDER BY version DESC LIMIT 1").bind(v8[1]).first();
    if(!sealed)return error('Protokoll zuerst über Prüfungsprotokolle freigeben; Abschlusskontrolle erforderlich',409);
    return printView({...JSON.parse(sealed.snapshot_json),document_version:sealed.version});
  }
  if(v8&&method==='GET'&&v8[2]==='question-detail')return v08.getQuestions(env,user,v8[1]);
  if(method==='GET'&&p==='/api/users')return v07.listUsers(env,user);
  if(method==='POST'&&p==='/api/users')return v07.saveUser(env,user,await bodyOf(req));

  const editUser=p.match(/^\/api\/users\/([a-zA-Z0-9-]+)\/(initials|delete)$/);
  if(editUser&&method==='PUT'&&editUser[2]==='initials')return v07.updateUserInitials(env,user,editUser[1],await bodyOf(req));
  if(editUser&&method==='DELETE'&&editUser[2]==='delete')return v07.deleteUser(env,user,editUser[1],await bodyOf(req));
  let xu=p.match(/^\/api\/users\/([a-zA-Z0-9-]+)\/active$/);
  if(xu&&method==='PUT')return v07.setUserActive(env,user,xu[1],await bodyOf(req));
  xu=p.match(/^\/api\/sessions\/([a-zA-Z0-9-]+)\/qr\/resolve$/);
  if(xu&&method==='POST')return v07.resolveCandidate(env,user,xu[1],await bodyOf(req));
  xu=p.match(/^\/api\/attempts\/([a-zA-Z0-9-]+)\/preparation$/);
  if(xu&&method==='GET')return v07.getPreparation(env,user,xu[1]);
  if(xu&&method==='POST')return v07.assignQuestions(env,user,xu[1],await bodyOf(req),checkPin);
  xu=p.match(/^\/api\/attempts\/([a-zA-Z0-9-]+)\/preparation\/ready$/);
  if(xu&&method==='POST')return v07.markReady(env,user,xu[1],await bodyOf(req));
  xu=p.match(/^\/api\/attempts\/([a-zA-Z0-9-]+)\/commission-close$/);
  if(xu&&method==='POST')return error('Alter technischer Abschluss deaktiviert; neue Notenerfassung verwenden',410);

  // Archived participants within a specific exam session (admin only).
  const archivedParticipants=p.match(/^\/api\/sessions\/([a-zA-Z0-9-]+)\/archived-candidates$/);
  if(method==='GET'&&archivedParticipants){
    if(user.role!=='admin')return error('Nur Administration',403);
    const rows=await env.DB.prepare(`SELECT a.id,a.exam_number,a.archived_at,c.first_name,c.last_name,c.birth_date FROM exam_attempts a JOIN candidates c ON c.id=a.candidate_id WHERE a.session_id=? AND a.archived_at IS NOT NULL ORDER BY a.archived_at DESC,c.last_name`).bind(archivedParticipants[1]).all();
    return json({candidates:rows.results});
  }
  const restoreParticipant=p.match(/^\/api\/sessions\/([a-zA-Z0-9-]+)\/attempts\/([a-zA-Z0-9-]+)\/restore$/);
  if(method==='POST'&&restoreParticipant){
    if(user.role!=='admin')return error('Nur Administration',403);
    const b=await bodyOf(req);if(b?.confirm!==true)return error('Bestätigung fehlt',400);
    const record=await env.DB.prepare(`SELECT a.id FROM exam_attempts a JOIN exam_sessions s ON s.id=a.session_id WHERE a.id=? AND a.session_id=? AND a.archived_at IS NOT NULL AND s.archived_at IS NULL`).bind(restoreParticipant[2],restoreParticipant[1]).first();
    if(!record)return error('Archivierter Prüfling oder aktiver Termin nicht gefunden',404);
    await env.DB.batch([
      env.DB.prepare('UPDATE exam_attempts SET archived_at=NULL WHERE id=? AND session_id=? AND archived_at IS NOT NULL').bind(restoreParticipant[2],restoreParticipant[1]),
      env.DB.prepare("INSERT INTO audit_events(actor_id,action,entity,entity_id) VALUES(?,'exam_attempt_restored','exam_attempt',?)").bind(user.id,restoreParticipant[2])
    ]);
    return json({restored:true});
  }

  // Archived sessions are visible exclusively to administrators; print-view enforces commission/admin rights.
  if(method==='GET'&&p==='/api/sessions/archived'){
    if(user.role!=='admin')return error('Nur Administration',403);
    const rows=await env.DB.prepare('SELECT id,title,exam_date,venue,archived_at FROM exam_sessions WHERE archived_at IS NOT NULL ORDER BY exam_date DESC').all();
    return json({sessions:rows.results});
  }
  const archiveReports=p.match(/^\/api\/sessions\/([a-zA-Z0-9-]+)\/archived-reports$/);
  if(method==='GET'&&archiveReports){
    if(user.role!=='admin')return error('Nur Administration',403);
    const rows=await env.DB.prepare(`SELECT a.id,a.exam_number,c.first_name,c.last_name FROM exam_attempts a JOIN candidates c ON c.id=a.candidate_id JOIN commission_grades g ON g.attempt_id=a.id WHERE a.session_id=? ORDER BY c.last_name,c.first_name`).bind(archiveReports[1]).all();
    return json({reports:rows.results});
  }

  // V1.4: reversible archiving. Administrative actions are server-side authorized and logged.
  let archive=p.match(/^\/api\/sessions\/([a-zA-Z0-9-]+)\/archive$/);
  if(method==='POST'&&archive){
    if(user.role!=='admin')return error('Nur Administration',403);
    const b=await bodyOf(req);
    if(b?.confirm!=='ARCHIVIEREN')return error('Bestätigung fehlt',400);
    const current=await env.DB.prepare('SELECT id FROM exam_sessions WHERE id=? AND archived_at IS NULL').bind(archive[1]).first();
    if(!current)return error('Aktiver Termin nicht gefunden',404);
    const out=await env.DB.batch([
      env.DB.prepare("UPDATE exam_sessions SET archived_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND archived_at IS NULL").bind(archive[1]),
      env.DB.prepare("INSERT INTO audit_events(actor_id,action,entity,entity_id) VALUES(?,'session_archived','exam_session',?)").bind(user.id,archive[1])
    ]);
    return json({archived:true});
  }
  archive=p.match(/^\/api\/sessions\/([a-zA-Z0-9-]+)\/attempts\/([a-zA-Z0-9-]+)\/archive$/);
  if(method==='POST'&&archive){
    if(user.role!=='admin')return error('Nur Administration',403);
    const b=await bodyOf(req);
    if(b?.confirm!==true)return error('Bestätigung fehlt',400);
    const existing=await env.DB.prepare('SELECT id FROM exam_attempts WHERE id=? AND session_id=? AND archived_at IS NULL').bind(archive[2],archive[1]).first();
    if(!existing)return error('Aktiver Prüfungsantritt nicht gefunden',404);
    // Prevent accidentally archiving somebody who is being graded concurrently.
    const occupied=await env.DB.prepare('SELECT COUNT(*) AS n FROM station_active_slots WHERE attempt_id=?').bind(archive[2]).first();
    if(occupied?.n)return error('Prüfling ist noch an einer Praxisstation geöffnet. Bitte zuerst freigeben.',409);
    await env.DB.batch([
      env.DB.prepare("UPDATE exam_attempts SET archived_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND session_id=? AND archived_at IS NULL").bind(archive[2],archive[1]),
      env.DB.prepare("INSERT INTO audit_events(actor_id,action,entity,entity_id) VALUES(?,'exam_attempt_archived','exam_attempt',?)").bind(user.id,archive[2])
    ]);
    return json({archived:true});
  }
  if(method==='GET'&&p==='/api/sessions')return v06.sessions(env,user);
  if(method==='POST'&&p==='/api/sessions')return v06.createSession(env,user,await bodyOf(req));
  let ss=p.match(/^\/api\/sessions\/([a-zA-Z0-9-]+)\/attempts$/);
  if(method==='GET'&&ss)return v06.listAttempts(env,user,ss[1]);
  ss=p.match(/^\/api\/sessions\/([a-zA-Z0-9-]+)\/candidates$/);
  if(method==='GET'&&ss)return v06.listAdminCandidates(env,user,ss[1]);
  ss=p.match(/^\/api\/sessions\/([a-zA-Z0-9-]+)\/qr\/issue-all$/);
  if(method==='POST'&&ss)return v06.batchQr(env,user,ss[1]);
  ss=p.match(/^\/api\/sessions\/([a-zA-Z0-9-]+)\/stations\/([12])\/slot\/([12])$/);
  if(ss&&method==='PUT')return v06.setSingleSlot(env,user,ss[1],ss[2],ss[3],await bodyOf(req));
  if(ss&&method==='DELETE')return v06.releaseSingleSlot(env,user,ss[1],ss[2],ss[3]);
  ss=p.match(/^\/api\/sessions\/([a-zA-Z0-9-]+)\/stations\/([12])\/slots$/);
  if(ss&&method==='GET')return v06.getSlots(env,user,ss[1],ss[2]);
  if(ss&&method==='PUT')return v06.setSlots(env,user,ss[1],ss[2],await bodyOf(req));
  ss=p.match(/^\/api\/sessions\/([a-zA-Z0-9-]+)\/stations\/([12])\/identify$/);
  if(ss&&method==='POST')return v06.verifyIdentity(env,user,ss[1],ss[2],await bodyOf(req));
  ss=p.match(/^\/api\/candidates\/([a-zA-Z0-9-]+)$/);
  if(ss&&method==='PUT')return v06.editCandidate(env,user,ss[1],await bodyOf(req));
  ss=p.match(/^\/api\/v06\/results\/([a-zA-Z0-9-]+)\/(draft|finish)$/);
  if(ss&&method==='PUT'&&ss[2]==='draft'&&env.ROOMS)return error('Prüfung über gemeinsames VitaSim-Szenario bewerten',410);
  if(ss&&method==='PUT'&&ss[2]==='draft')return v06.saveDraft(env,user,ss[1],await bodyOf(req));
  if(ss&&method==='POST'&&ss[2]==='finish'&&env.ROOMS)return error('Beide Bewertungen über VitaSim freigeben',410);
  if(ss&&method==='POST'&&ss[2]==='finish')return v06.finish(env,user,ss[1],await bodyOf(req),checkPin);

  if(method==='GET'&&p==='/api/pin/status')return pinStatus(env,user);
  if(method==='POST'&&p==='/api/pin/setup')return setupPin(env,user,await bodyOf(req));
  if(method==='POST'&&p==='/api/qr/resolve')return error('Bitte QR-Code direkt an der Praxisstation scannen',410);
  if(method==='GET'&&p==='/api/sessions'){const x=await env.DB.prepare('SELECT id,title,exam_date,status FROM exam_sessions ORDER BY exam_date DESC').all();return json({sessions:x.results});}
  if(method==='POST'&&p==='/api/import')return importPeople(env,user,await bodyOf(req,90000));
  if(method==='POST'&&p==='/api/teams')return error('Teams wurden in V0.6 deaktiviert',410);
  let qrMatch=p.match(/^\/api\/attempts\/([a-zA-Z0-9-]+)\/qr\/issue$/);
  if(method==='POST'&&qrMatch)return issueQr(env,user,qrMatch[1]);
  if(!allow(user,'read'))return error('Keine Berechtigung',403);
  if(method==='GET'&&p==='/api/attempts'&&user.role==='admin')return json({attempts:await allAttempts(env)});
  if(method==='GET'&&p==='/api/teams'&&user.role==='admin') {
    const result=await env.DB.prepare('SELECT id,station,label,session_id FROM practice_teams ORDER BY station,label').all();return json({teams:result.results});
  }
  let m=p.match(/^\/api\/teams\/([a-zA-Z0-9-]+)$/);
  if(method==='GET'&&m)return error('Team-Ansicht in V0.6 deaktiviert',410);
  m=p.match(/^\/api\/attempts\/([a-zA-Z0-9-]+)\/questions$/);
  if(method==='GET'&&m){if(!allow(user,'commission')&&!user.permissions?.includes('question_observer'))return error('Keine Berechtigung',403);if(!await v18.checkPreparationReady(env,m[1]))return error('Vorbereitung erst nach Praxis 2/2',409);const q=await env.DB.prepare('SELECT * FROM commission_questions WHERE attempt_id=? ORDER BY slot').bind(m[1]).all();return json({questions:q.results});}
  m=p.match(/^\/api\/results\/([a-zA-Z0-9-]+)\/(draft|confirm)$/);
  if(method==='PUT'&&m&&m[2]==='draft')return error('Alter Bewertungs-Endpunkt deaktiviert',410);
  if(method==='POST'&&m&&m[2]==='confirm')return error('Alter Bestätigungs-Endpunkt deaktiviert',410);
  m=p.match(/^\/api\/attempts\/([a-zA-Z0-9-]+)\/questions\/([1-5])$/);
  if(method==='PUT'&&m)return error('Einzelfragenänderungen in V0.7 gesperrt; verbindliche Zuweisung nur durch Beobachter mit QR und PIN',410);
  if(method==='GET'&&p==='/api/health')return json({ok:true});
  return error('Endpunkt nicht gefunden',404);
}
export default {
  async fetch(request,env) {
    try {
      const url=new URL(request.url);
      if(url.pathname.startsWith('/api/'))return await api(request,env);
      // Authenticate even static resources. No unauthenticated public UI with private cached data.
      const viewer=await authenticate(request,env);
      if(url.pathname.startsWith('/questions-media/')&&!['admin','commission'].includes(viewer.role))return error('Fragenmedien nur für Kommission und Administration',403);
      const res=await env.ASSETS.fetch(request);
      const headers=new Headers(res.headers);
      headers.set('cache-control','no-store');headers.set('x-content-type-options','nosniff');headers.set('referrer-policy','no-referrer');
      headers.set('content-security-policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'");
      return new Response(res.body,{status:res.status,statusText:res.statusText,headers});
    } catch(e) {
      if(e?.status)return error(e.message,e.status);
      console.error('Unhandled request error',e?.name||'unknown');
      return error('Interner Fehler',500);
    }
  }
};
