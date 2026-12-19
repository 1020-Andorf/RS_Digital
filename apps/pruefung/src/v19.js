import {apiJson} from './v05.js';
const bad=(msg,s=400)=>apiJson({error:msg},s);
const uuid=()=>crypto.randomUUID();
const sha=async(v)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))),b=>b.toString(16).padStart(2,'0')).join('');
const own=(u)=>u.role==='admin';
export async function listAdminRequests(env,user){
 if(!own(user))return bad('Nur Administration',403);
 const r=await env.DB.prepare(`SELECT x.id,x.status,x.requested_at,x.approved_at,x.expires_at,u.display_name,u.email,u.id AS user_id
 FROM admin_access_requests x JOIN app_users u ON u.id=x.user_id
 WHERE x.status IN ('pending','approved') ORDER BY x.requested_at DESC`).all();
 return apiJson({requests:r.results});
}
export async function requestAdmin(env,user){
 if(own(user))return bad('Bereits Administrator',409);
 const pending=await env.DB.prepare("SELECT id FROM admin_access_requests WHERE user_id=? AND status IN ('pending','approved') LIMIT 1").bind(user.id).first();
 if(pending)return bad('Antrag bereits offen',409);
 const id=uuid();
 await env.DB.batch([
  env.DB.prepare('INSERT INTO admin_access_requests(id,user_id) VALUES(?,?)').bind(id,user.id),
  env.DB.prepare("INSERT INTO audit_events(actor_id,action,entity,entity_id) VALUES(?,'admin_access_requested','app_user',?)").bind(user.id,user.id)
 ]);
 return apiJson({requested:true});
}
export async function approveAdmin(env,user,requestId,b){
 if(!own(user))return bad('Nur bestehende Administratoren',403);
 if(b?.confirm!=='ADMIN FREIGEBEN')return bad('Bestätigung ADMIN FREIGEBEN erforderlich',400);
 const pending=await env.DB.prepare(`SELECT r.user_id,u.active,u.role,u.email FROM admin_access_requests r JOIN app_users u ON u.id=r.user_id WHERE r.id=? AND r.status='pending'`).bind(requestId).first();
 if(!pending||!pending.active||pending.role==='admin'||pending.user_id===user.id)return bad('Antrag nicht freigabefähig',409);
 const code=Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('').toUpperCase();
 const hash=await sha(requestId+':'+code);
 await env.DB.batch([
  env.DB.prepare("UPDATE admin_access_requests SET status='approved',approved_by=?,approved_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),code_hash=?,expires_at=strftime('%Y-%m-%dT%H:%M:%fZ','now','+1 day') WHERE id=? AND status='pending'").bind(user.id,hash,requestId),
  env.DB.prepare("INSERT INTO audit_events(actor_id,action,entity,entity_id,new_value) VALUES(?,'admin_access_approved','app_user',?,?)").bind(user.id,pending.user_id,JSON.stringify({request_id:requestId}))
 ]);
 // This one-time code is returned only once; administrators should hand it to the approved user via a trusted channel.
 return apiJson({approved:true,email:pending.email,activation_code:code,expires_in_hours:24});
}
export async function activateAdmin(env,user,b){
 const code=typeof b?.code==='string'?b.code.replace(/[\s-]/g,'').toUpperCase():'';
 if(!/^[0-9A-F]{32}$/.test(code))return bad('Ungültiger Aktivierungscode',400);
 const record=await env.DB.prepare("SELECT id,code_hash,expires_at FROM admin_access_requests WHERE user_id=? AND status='approved' ORDER BY approved_at DESC LIMIT 1").bind(user.id).first();
 if(!record||Date.parse(record.expires_at)<Date.now())return bad('Keine gültige Freigabe vorhanden',403);
 if(await sha(record.id+':'+code)!==record.code_hash)return bad('Ungültiger Aktivierungscode',403);
 const r=await env.DB.batch([
  env.DB.prepare("UPDATE admin_access_requests SET status='activated',code_hash=NULL,activated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND status='approved' AND code_hash=? RETURNING id").bind(record.id,record.code_hash),
  env.DB.prepare("UPDATE app_users SET role='admin' WHERE id=? AND active=1 AND role<>'admin'").bind(user.id),
  env.DB.prepare("INSERT INTO audit_events(actor_id,action,entity,entity_id,new_value) VALUES(?,'admin_access_activated','app_user',?,?)").bind(user.id,user.id,JSON.stringify({request_id:record.id}))
 ]);
 if(!r[0].results?.length)return bad('Aktivierung bereits verwendet',409);
 return apiJson({activated:true,relogin_required:true});
}
export async function stationSelectAllowed(env,user,sessionId,station,id){
 const r=await env.DB.prepare(`SELECT a.id,a.status,a.archived_at,r.status AS result_status, r.legacy_scale
 FROM exam_attempts a JOIN exam_sessions s ON s.id=a.session_id JOIN station_results r ON r.attempt_id=a.id AND r.station=?
 WHERE a.id=? AND a.session_id=? AND s.status='active' AND s.archived_at IS NULL`).bind(station,id,sessionId).first();
 return !!r&&r.status==='active'&&!r.archived_at&&r.result_status!=='confirmed'&&r.legacy_scale!==20;
}
