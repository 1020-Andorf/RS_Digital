export const CONTENT_NAMES=['articles','abcde','differential','skills','news','algorithms','changes','events','guide','materials','meetings','knowledgeModules','organSystems','literatureCategories','trainingProgress'];
const fail=(message,status=500)=>{throw Object.assign(Error(message),{status});};
const nameOf=file=>{const m=/^data\/([a-zA-Z]+)\.json$/.exec(file);if(!m||!CONTENT_NAMES.includes(m[1]))fail("Ungültige Sammlung",400);return m[1]};
const revision=()=>Array.from(crypto.getRandomValues(new Uint8Array(20)),b=>b.toString(16).padStart(2,'0')).join('');
// New optional collection: initialise idempotently in the existing D1 tables.
export async function ensureProgress(env){
 if(await env.CONTENT_DB.prepare("SELECT name FROM knowledge_content WHERE name=?").bind("trainingProgress").first())return;
 await env.CONTENT_DB.prepare("INSERT OR IGNORE INTO knowledge_content VALUES(?,?,?,?,?,?)").bind("trainingProgress",revision(),"[]",new Date().toISOString(),"Ausbildungsfortschritt initialisiert","system").run();
}
export async function readContent(env,file,withSha=false){
 const name=nameOf(file),r=await env.CONTENT_DB.prepare("SELECT sha,data FROM knowledge_content WHERE name=?").bind(name).first();
 if(!r)fail("Wissenssammlung noch nicht importiert: "+name,503);
 const items=JSON.parse(r.data);return withSha?{items,sha:r.sha}:items;
}
export async function saveContent(env,file,items,sha,message){
 const name=nameOf(file);if(!Array.isArray(items))fail("Sammlung muss ein Array sein",400);
 const data=JSON.stringify(items);if(new TextEncoder().encode(data).length>1500000)fail("Sammlung zu groß",413);
 const r=await env.CONTENT_DB.prepare("UPDATE knowledge_content SET sha=?,data=?,changed_at=?,message=?,actor=? WHERE name=? AND sha=? RETURNING sha").bind(revision(),data,new Date().toISOString(),String(message).slice(0,200),env.EDITOR_EMAIL||"public-rsvp",name,sha).first();
 if(!r)fail("Gleichzeitige Änderung: bitte erneut versuchen",409);return r.sha;
}
export async function listHistory(env,file){
 const rows=await env.CONTENT_DB.prepare("SELECT sha,changed_at AS date,message,actor FROM knowledge_history WHERE name=? ORDER BY changed_at DESC LIMIT 30").bind(nameOf(file)).all();return rows.results;
}
export async function readHistory(env,file,sha){
 const r=await env.CONTENT_DB.prepare("SELECT data FROM knowledge_history WHERE name=? AND sha=?").bind(nameOf(file),sha).first();if(!r)fail("Version nicht gefunden",404);return JSON.parse(r.data);
}
export async function saveBackup(env){
 await ensureProgress(env);
 const rows=(await env.CONTENT_DB.prepare("SELECT name,sha FROM knowledge_content ORDER BY name").all()).results;
 if(rows.length!==CONTENT_NAMES.length)fail("Import nicht vollständig",503);
 const createdAt=new Date().toISOString(),key="ost1020/"+createdAt.replace(/[:.]/g,'-')+"-"+revision().slice(0,8);
 await env.CONTENT_DB.prepare("INSERT INTO knowledge_backups VALUES(?,?,?)").bind(key,createdAt,JSON.stringify(rows)).run();
 return {key,createdAt,collections:rows.length};
}
export async function backupStatus(env){const rows=(await env.CONTENT_DB.prepare("SELECT key,created_at AS uploaded,length(revisions) AS size FROM knowledge_backups ORDER BY created_at DESC LIMIT 20").all()).results;return {configured:true,items:rows};}
export async function downloadBackup(env,key){
 const b=await env.CONTENT_DB.prepare("SELECT * FROM knowledge_backups WHERE key=?").bind(key).first();if(!b)fail("Backup nicht gefunden",404);
 const records={};for(const r of JSON.parse(b.revisions))records[r.name]=await readHistory(env,"data/"+r.name+".json",r.sha);
 return {format:"ost1020-backup-v1",date:b.created_at,records};
}
const mediaTypes={png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",webp:"image/webp",gif:"image/gif",svg:"image/svg+xml",pdf:"application/pdf",ppt:"application/vnd.ms-powerpoint",pptx:"application/vnd.openxmlformats-officedocument.presentationml.presentation",odp:"application/vnd.oasis.opendocument.presentation"};
export async function saveMedia(env,name,data){
 const type=mediaTypes[name.split(".").pop().toLowerCase()];
 if(!type||typeof data!=="string"||!data.length||data.length>28000000||data.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))fail("Dateiformat oder Größe ungültig",400);
 const id=revision(),parts=[],step=1000000;
 const length=data.length/4*3-(data.endsWith("==")?2:data.endsWith("=")?1:0);
 parts.push(env.CONTENT_DB.prepare("INSERT INTO knowledge_media VALUES(?,?,?,?)").bind(id,name,type,length));
 for(let pos=0;pos<data.length;pos+=step)parts.push(env.CONTENT_DB.prepare("INSERT INTO knowledge_media_parts VALUES(?,?,?)").bind(id,pos/step,data.slice(pos,pos+step)));
 await env.CONTENT_DB.batch(parts);return id;
}
export async function mediaResponse(env,id,method){
 const r=await env.CONTENT_DB.prepare("SELECT name,type,length FROM knowledge_media WHERE id=?").bind(id).first();if(!r)return new Response("Nicht gefunden",{status:404});
 const headers={"Content-Type":r.type,"Content-Length":String(r.length),"Cache-Control":"public, max-age=86400","X-Content-Type-Options":"nosniff","Content-Security-Policy":"sandbox; default-src 'none'","Referrer-Policy":"no-referrer","Content-Disposition":(r.type.startsWith("image/")||r.type==="application/pdf"?"inline":"attachment")+'; filename="'+r.name.replace(/[^a-zA-Z0-9._-]/g,"-")+'"'};
 if(method==="HEAD")return new Response(null,{headers});
 const count=(await env.CONTENT_DB.prepare("SELECT COUNT(*) AS n FROM knowledge_media_parts WHERE id=?").bind(id).first()).n;
 // Retrieve one bounded chunk per pull, keeping memory low.
 let i=0;
 const stream=new ReadableStream({async pull(controller){if(i>=count){controller.close();return;}const p=await env.CONTENT_DB.prepare("SELECT data FROM knowledge_media_parts WHERE id=? AND part=?").bind(id,i++).first();if(!p){controller.error(Error("Medienteil fehlt"));return;}controller.enqueue(Uint8Array.from(atob(p.data),x=>x.charCodeAt(0)));}});
 return new Response(stream,{headers});
}
