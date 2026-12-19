// V0.5 extension: strict identity checks, import, team assignment and per-person PIN step-up.
export const apiJson = (data, status=200) => new Response(JSON.stringify(data), {status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer'}});
const fail=(message,status=400)=>apiJson({error:message},status);
const uid=()=>crypto.randomUUID();
const isAdmin=u=>u.role==='admin';
const encode=u=>Array.from(u,b=>b.toString(16).padStart(2,'0')).join('');
const decode=s=>new Uint8Array(s.match(/.{2}/g).map(v=>parseInt(v,16)));
const hash=async s=>encode(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))));
const randomToken=()=>{const u=crypto.getRandomValues(new Uint8Array(24));return encode(u)};
const cleanString=(v,max=120)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=max&& !/[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(v);
const dateOk=v=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const badReq=()=>fail('Ungültige Eingaben',400);
function validatePerson(r){return r&&cleanString(r.first_name,70)&&cleanString(r.last_name,70)&&dateOk(r.birth_date)&& (r.personnel_no===null||r.personnel_no===undefined||r.personnel_no===''||(cleanString(r.personnel_no,40)&&/^[\p{L}\p{N} _.-]+$/u.test(r.personnel_no)));}
function validateSession(s){return s&&s.status==='active';}
function norm(s){return s.trim().toLocaleLowerCase('de-AT')}
async function session(env,sessionId){return env.DB.prepare('SELECT * FROM exam_sessions WHERE id=?').bind(sessionId).first()}
export async function importPeople(env,user,data){
 if(!isAdmin(user))return fail('Keine Administratorberechtigung',403);
 if(!data||!Array.isArray(data.rows)||!data.session_id||data.rows.length<1||data.rows.length>100)return fail('1–100 Datensätze je Import erlaubt',400);
 const s=await session(env,data.session_id);if(!validateSession(s))return fail('Kein aktiver Prüfungstermin',409);
 const rows=data.rows.map(r=>({first_name:String(r.first_name??'').trim(),last_name:String(r.last_name??'').trim(),birth_date:String(r.birth_date??'').trim(),personnel_no:r.personnel_no==null?'':String(r.personnel_no).trim(),street_address:String(r.street_address??'').trim(),postal_code:String(r.postal_code??'').trim(),city:String(r.city??'').trim(),social_insurance_no:String(r.social_insurance_no??'').trim(),email:String(r.email??'').trim().toLowerCase()}));
 if(rows.some(r=>[r.street_address,r.postal_code,r.city,r.social_insurance_no].some((x,i)=>x.length>[160,20,80,30][i]) || (r.social_insurance_no && !/^[0-9 -]{4,30}$/.test(r.social_insurance_no))))return fail('Ungültige oder zu lange Adress- / SVNr-Angabe',400);
 if(rows.some(r=>r.email && (r.email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email))))return fail('Ungültige E-Mail-Adresse in der Anmeldeliste',400);
 if(rows.some(r=>!validatePerson(r)))return fail('Ungültiger Name, Geburtsdatum (JJJJ-MM-TT) oder Personalnummer',400);
 const keys=rows.map(r=>r.personnel_no?'p:'+norm(r.personnel_no)+':'+r.birth_date:'n:'+norm(r.first_name)+':'+norm(r.last_name)+':'+r.birth_date);
 if(new Set(keys).size!==keys.length)return fail('Doppelte Teilnehmer innerhalb der Datei – bitte bereinigen',409);
 const commands=[],created=[];
 for(const r of rows){
  const matches=r.personnel_no?await env.DB.prepare('SELECT * FROM candidates WHERE personnel_no=?').bind(r.personnel_no).all():await env.DB.prepare('SELECT * FROM candidates WHERE first_name=? COLLATE NOCASE AND last_name=? COLLATE NOCASE AND birth_date=? AND (personnel_no IS NULL OR personnel_no=\'\')').bind(r.first_name,r.last_name,r.birth_date).all();
  if(matches.results.length>1)return fail('Mehrdeutiger bestehender Prüfling – Import abgebrochen',409);
  let candidateId;
  if(matches.results.length){const p=matches.results[0];if(p.birth_date!==r.birth_date||norm(p.first_name)!==norm(r.first_name)||norm(p.last_name)!==norm(r.last_name))return fail('Personalnummer oder Name passt nicht zu vorhandenem Prüfling – manuelle Klärung nötig',409);candidateId=p.id;if(r.email && r.email!==p.email)commands.push(env.DB.prepare('UPDATE candidates SET email=? WHERE id=?').bind(r.email,candidateId));}
  else {candidateId=uid();commands.push(env.DB.prepare('INSERT INTO candidates(id,first_name,last_name,birth_date,personnel_no,street_address,postal_code,city,social_insurance_no,email) VALUES(?,?,?,?,?,?,?,?,?,?)').bind(candidateId,r.first_name,r.last_name,r.birth_date,r.personnel_no||null,r.street_address||null,r.postal_code||null,r.city||null,r.social_insurance_no||null,r.email||null));}
  const existing=await env.DB.prepare('SELECT id FROM exam_attempts WHERE session_id=? AND candidate_id=?').bind(data.session_id,candidateId).first();
  if(existing)return fail('Teilnehmer hat bereits einen Prüfungsantritt in diesem Termin – Import abgebrochen',409);
  const attemptId=uid(),examNo=`RS-${s.exam_date.slice(0,4)}-${uid().slice(0,8).toUpperCase()}`;
  commands.push(env.DB.prepare('INSERT INTO exam_attempts(id,session_id,candidate_id,exam_number,status) VALUES(?,?,?, ?,\'active\')').bind(attemptId,data.session_id,candidateId,examNo));
  for(const station of [1,2])commands.push(env.DB.prepare('INSERT INTO station_results(id,attempt_id,station) VALUES(?,?,?)').bind(uid(),attemptId,station));
  const categories=['Gerätelehre und Sanitätstechnik','Gerätelehre und Sanitätstechnik','Sanitätshilfe','Sanitätshilfe','Rettungswesen'];
  for(let i=0;i<5;i++)commands.push(env.DB.prepare('INSERT INTO commission_questions(attempt_id,slot,category) VALUES(?,?,?)').bind(attemptId,i+1,categories[i]));
  created.push({attempt_id:attemptId,exam_number:examNo,name:`${r.first_name} ${r.last_name}`});
 }
 commands.push(env.DB.prepare('INSERT INTO audit_events(actor_id,action,entity,entity_id,new_value) VALUES(?,?,?,?,?)').bind(user.id,'candidate_bulk_import','exam_session',data.session_id,JSON.stringify({count:created.length,attempt_ids:created.map(x=>x.attempt_id)})));
 // D1 batch executes as an atomic transaction; a failure rolls back all statements.
 await env.DB.batch(commands);return apiJson({created,count:created.length},201);
}
export async function issueQr(env,user,attemptId){
 if(!isAdmin(user))return fail('Keine Administratorberechtigung',403);
 const a=await env.DB.prepare('SELECT a.id,a.exam_number,a.status,c.first_name,c.last_name FROM exam_attempts a JOIN candidates c ON c.id=a.candidate_id WHERE a.id=?').bind(attemptId).first();
 if(!a)return fail('Prüfling nicht gefunden',404);if(a.status!=='active')return fail('Prüfungsantritt geschlossen',409);
 const token=randomToken(),tokenHash=await hash(token);
 const commands=[env.DB.prepare(`INSERT INTO candidate_qr_tokens(attempt_id,token_hash,issued_by) VALUES(?,?,?) ON CONFLICT(attempt_id) DO UPDATE SET token_hash=excluded.token_hash,issued_by=excluded.issued_by,issued_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')`).bind(attemptId,tokenHash,user.id),env.DB.prepare(`INSERT INTO audit_events(actor_id,action,entity,entity_id,new_value) VALUES(?,'qr_reissued','exam_attempt',?,?)`).bind(user.id,attemptId,JSON.stringify({exam_number:a.exam_number}))];
 await env.DB.batch(commands);
 // Return plaintext only once for printing; store only the SHA-256 fingerprint server-side.
 return apiJson({payload:`RS1:${token}`,exam_number:a.exam_number,name:`${a.first_name} ${a.last_name}`,warning:'Alter QR-Code wurde ungültig. QR-Code nur autorisierten Personen aushändigen.'});
}
export async function resolveQr(env,user,data){
 if(!data||typeof data.payload!=='string'||!/^RS1:[0-9a-f]{48}$/.test(data.payload))return fail('QR-Code ungültig',400);
 const digest=await hash(data.payload.slice(4));
 const a=await env.DB.prepare(`SELECT a.id AS attempt_id,a.exam_number,a.status AS attempt_status,s.title,s.exam_date,c.first_name,c.last_name,c.birth_date,c.personnel_no
  FROM candidate_qr_tokens q JOIN exam_attempts a ON a.id=q.attempt_id JOIN candidates c ON a.candidate_id=c.id JOIN exam_sessions s ON s.id=a.session_id WHERE q.token_hash=?`).bind(digest).first();
 if(!a)return fail('Unbekannter oder abgelaufener QR-Code',404);
 if(a.attempt_status!=='active')return fail('Prüfungsantritt nicht aktiv',409);
 return apiJson({candidate:a,identity_must_be_checked:true});
}
// A PIN is NOT equivalent to a qualified electronic signature. Require Access authentication first.
const ITER=240000;
const pinValid=p=>typeof p==='string'&&/^\d{6,10}$/.test(p);
async function pinDigest(pin,salt,pepper,iterations=ITER){
 const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(`${pin}:${pepper}`),'PBKDF2',false,['deriveBits']);
 return encode(new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt:decode(salt),iterations,hash:'SHA-256'},material,256)));
}
function fixedTimeHexEqual(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let diff=0;const aa=decode(a),bb=decode(b);for(let i=0;i<aa.length;i++)diff|=aa[i]^bb[i];return diff===0;}
export async function pinStatus(env,user){const r=await env.DB.prepare('SELECT user_id,locked_until FROM examiner_pins WHERE user_id=?').bind(user.id).first();return apiJson({configured:!!r,locked_until:r?.locked_until||null})}
export async function setupPin(env,user,body){
 if(!['admin','examiner','commission'].includes(user.role)&&!user.permissions?.includes('question_observer'))return fail('Keine Berechtigung für persönliche PIN',403);
 if(!env.PIN_PEPPER||env.PIN_PEPPER.length<32)return fail('Servergeheimnis PIN_PEPPER fehlt',503);
 if(!body||!pinValid(body.pin))return fail('PIN muss aus 6–10 Ziffern bestehen',400);
 if(await env.DB.prepare('SELECT user_id FROM examiner_pins WHERE user_id=?').bind(user.id).first())return fail('PIN bereits gesetzt; Änderung nur über gesonderten Verwaltungsprozess',409);
 const salt=encode(crypto.getRandomValues(new Uint8Array(16)));const digest=await pinDigest(body.pin,salt,env.PIN_PEPPER);
 await env.DB.batch([env.DB.prepare('INSERT INTO examiner_pins(user_id,salt,digest,iterations) VALUES(?,?,?,?)').bind(user.id,salt,digest,ITER),env.DB.prepare(`INSERT INTO audit_events(actor_id,action,entity,entity_id) VALUES(?,'pin_enrolled','app_user',?)`).bind(user.id,user.id)]);
 return apiJson({configured:true});
}
export async function checkPin(env,user,pin){
 if(!pinValid(pin))return false;
 if(!env.PIN_PEPPER||env.PIN_PEPPER.length<32)throw Object.assign(new Error('Servergeheimnis PIN_PEPPER fehlt'),{status:503});
 const p=await env.DB.prepare('SELECT * FROM examiner_pins WHERE user_id=?').bind(user.id).first();
 if(!p)throw Object.assign(new Error('Bitte zuerst persönliche Prüfer-PIN einrichten'),{status:409});
 if(p.locked_until&&Date.parse(p.locked_until)>Date.now())throw Object.assign(new Error('PIN vorübergehend gesperrt. Bitte später erneut versuchen.'),{status:429});
 const attempt=await pinDigest(pin,p.salt,env.PIN_PEPPER,p.iterations),ok=fixedTimeHexEqual(attempt,p.digest);
 if(!ok){
   // Atomic increment: concurrent invalid attempts cannot reset a lockout.
   await env.DB.prepare(`UPDATE examiner_pins SET failed_attempts=CASE WHEN locked_until IS NOT NULL AND locked_until<=strftime('%Y-%m-%dT%H:%M:%fZ','now') THEN 1 ELSE failed_attempts+1 END,
     locked_until=CASE WHEN (CASE WHEN locked_until IS NOT NULL AND locked_until<=strftime('%Y-%m-%dT%H:%M:%fZ','now') THEN 1 ELSE failed_attempts+1 END)>=5 THEN strftime('%Y-%m-%dT%H:%M:%fZ','now','+15 minutes') ELSE NULL END WHERE user_id=?`).bind(user.id).run();
   return false;
 }
 await env.DB.prepare('UPDATE examiner_pins SET failed_attempts=0,locked_until=NULL WHERE user_id=?').bind(user.id).run();return true;
}
export async function createTeam(env,user,body){
 if(!isAdmin(user))return fail('Keine Administratorberechtigung',403);
 if(!body||![1,2].includes(body.station)||!cleanString(body.label,80)||!Array.isArray(body.attempt_ids)||body.attempt_ids.length!==2||new Set(body.attempt_ids).size!==2)return badReq();
 const two=await Promise.all(body.attempt_ids.map(id=>env.DB.prepare(`SELECT a.id,a.session_id,a.status,s.status AS session_status FROM exam_attempts a JOIN exam_sessions s ON a.session_id=s.id WHERE a.id=?`).bind(id).first()));
 if(two.some(x=>!x||x.status!=='active'||x.session_status!=='active')||two[0].session_id!==two[1].session_id)return fail('Beide Personen müssen aktiv und im selben Termin sein',409);
 const taken=await env.DB.prepare(`SELECT COUNT(*) AS count FROM team_members tm JOIN practice_teams t ON t.id=tm.team_id WHERE t.station=? AND tm.attempt_id IN (?,?)`).bind(body.station,...body.attempt_ids).first();
 if(taken.count)return fail('Mindestens eine Person ist dieser Station bereits einem Team zugeordnet',409);
 const id=uid();await env.DB.batch([env.DB.prepare('INSERT INTO practice_teams(id,session_id,station,label) VALUES(?,?,?,?)').bind(id,two[0].session_id,body.station,body.label.trim()),...body.attempt_ids.map(a=>env.DB.prepare('INSERT INTO team_members(team_id,attempt_id) VALUES(?,?)').bind(id,a)),env.DB.prepare(`INSERT INTO audit_events(actor_id,action,entity,entity_id,new_value) VALUES(?,'team_created','practice_team',?,?)`).bind(user.id,id,JSON.stringify({station:body.station,attempt_ids:body.attempt_ids}))]);return apiJson({id},201);
}
