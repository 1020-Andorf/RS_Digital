import {assessments,algorithms} from "./catalog.mjs";
const fail=m=>{throw Object.assign(Error(m),{status:400})};
const levels=["unrated","full","partial","none"];
const level=v=>{if(!levels.includes(v))fail("Ungültige Bewertung");return v;};
const comment=(v,max)=>{if(typeof v!=="string"||v.length>max)fail("Ungültiger Kommentar");return v;};
const points=(v,max)=>{if(!Number.isFinite(v)||v<0||v>max)fail("Ungültige Punkte");return v;};
const object=v=>v&&typeof v==="object"&&!Array.isArray(v);
const exam=s=>String(s.trainingMeta?.purpose||"").includes("RS-Prüfung");
const path=s=>algorithms.paths.find(x=>x.id===s.caseDefinition.algorithmId);
const stamp=(s,now)=>({at:now,elapsedMs:s.elapsedMs});
export function initEvaluation(s){
 s.criticalAssessments??=Object.fromEntries(Object.entries(s.assessments||{}).map(([k,a])=>[k,{...a,subpoints:Object.fromEntries((Array.isArray(a.subpoints)?a.subpoints:[]).map(id=>[id,{level:"full",comment:""}]))}]));
 s.roleAssessments??={PO:structuredClone(s.criticalAssessments),GO:{}};
 s.algorithmAssessments??={};
 for(const [key,a] of Object.entries(s.algorithmScores||{})){
  const [i,role]=key.split(":"),row=s.algorithmAssessments["step-"+i]??={};
  row[role.toLowerCase()+"Points"]??=a.points;
 }
 s.algorithmQcpr??=false;s.cprRoscActive??=false;s.cprRoscAt??=null;
}
export function roleMax(s,i,role){
 const p=path(s);if(!p?.nodes?.[i])return 0;
 if(p.rubricRows?.length){
  const row=p.rubricRows[i],r=role.toLowerCase(),label=row[r]||"",max=Number(row[r+"Max"])||0;
  if(!label||!max)return 0;
  if(/^QCPR:/.test(label))return s.algorithmQcpr?max:0;
  if(/Herzdruckmassage: (?:korrekte )?Frequenz, Drucktiefe(?: und|,) Entlastung/i.test(label))return s.algorithmQcpr?0:max;
  return max;
 }
 const ps=p.nodes.map((_,j)=>Math.max(0,Math.round(Number(p.nodePoints?.[j])||0)));
 return ps.some(Boolean)?ps[i]:Math.floor(200/ps.length)+(i<200%ps.length?1:0);
}
export function criticalPatch(s,cmd,now){
 const a=assessments.actions.find(x=>x.id===cmd.id),p=cmd.patch;
 if(!a||!object(p)||!["PO","GO"].includes(cmd.role))fail("Unbekannter Bewertungspunkt");
 const bank=exam(s)?s.roleAssessments[cmd.role]:s.criticalAssessments;
 const row={...bank[a.id],...stamp(s,now)};
 for(const [k,v] of Object.entries(p)){
  if(k==="level")row.level=level(v);
  else if(k==="points")row.points=points(v,a.maxPoints);
  else if(k==="comment")row.comment=comment(v,800);
  else if(k==="subpoints"&&object(v)){
   row.subpoints={...row.subpoints};
   for(const [id,sp] of Object.entries(v)){
    if(!a.subpoints?.some(x=>x.id===id)||!object(sp)||Object.keys(sp).some(k=>!["level","comment"].includes(k)))fail("Unbekannter Unterpunkt");
    const n={...row.subpoints[id]};if("level" in sp)n.level=level(sp.level);if("comment" in sp)n.comment=comment(sp.comment,600);row.subpoints[id]=n;
   }
  }else fail("Unbekanntes Bewertungsfeld");
 }
 bank[a.id]=row;
 if(!exam(s)||cmd.role==="PO"){
  s.assessments[a.id]={...row,subpoints:Object.entries(row.subpoints||{}).filter(([,v])=>v.level==="full").map(([k])=>k)};
 }
}
export function algorithmPatch(s,cmd,now){
 const match=/^step-(\d+)$/.exec(cmd.id),p=cmd.patch,i=Number(match?.[1]);
 if(!match||!path(s)?.nodes?.[i]||!object(p))fail("Unbekannter Checklistenpunkt");
 const row={...s.algorithmAssessments[cmd.id],...stamp(s,now)};
 const aliases={points:"poPoints",level:"poLevel",comment:"poComment"};
 const normalized={};for(const [k,v] of Object.entries(p)){
  const field=aliases[k]||k;if(field in normalized&&normalized[field]!==v)fail("Widersprüchliche Bewertung");normalized[field]=v;
 }
 for(const [k,v] of Object.entries(normalized)){
  const m=/^(po|go)(Points|Level|Comment)$/.exec(k);if(!m)fail("Unbekanntes Bewertungsfeld");
  const role=m[1].toUpperCase(),max=roleMax(s,i,role);if(!max)fail("Checklistenpunkt nicht aktiv");
  row[k]=m[2]==="Points"?points(v,max):m[2]==="Level"?level(v):comment(v,800);
  if(m[2]==="Points")s.algorithmScores[i+":"+role]={points:row[k],...stamp(s,now)};
 }
 s.algorithmAssessments[cmd.id]=row;
}
