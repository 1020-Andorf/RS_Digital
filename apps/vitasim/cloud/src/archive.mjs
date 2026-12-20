import {initEvaluation,criticalPatch,algorithmPatch} from "./evaluation.mjs";
const fail=(m,status=400)=>{throw Object.assign(Error(m),{status})};
export function updateArchive(old,cmd,now=Date.now()){
 if(!cmd||cmd.revision!==(old.reviewRevision??0))fail("Archiv wurde inzwischen geändert. Bitte neu laden.",409);
 const next=structuredClone(old);initEvaluation(next);
 if(cmd.type==="criticalPatch")criticalPatch(next,cmd,now);
 else if(cmd.type==="algorithmPatch")algorithmPatch(next,cmd,now);
 else if(cmd.type==="diagnosis"){
  if(!["unrated","full","partial","none"].includes(cmd.level)||typeof cmd.comment!=="string"||cmd.comment.length>600)fail("Ungültige Diagnosebewertung");
  next.guided??={};next.guided.diagnosisLevel=cmd.level;next.guided.diagnosisComment=cmd.comment;
 }else if(cmd.type==="reflection"){
  const allowed=["feelings","positives","challenges","clinical","crm","takeaway"];
  if(!allowed.includes(cmd.key)||typeof cmd.text!=="string"||cmd.text.length>2000)fail("Ungültige Reflexion");
  next.guided??={};next.guided[cmd.key]=cmd.text;
 }else fail("Unbekannte Archivänderung");
 next.reviewRevision=(old.reviewRevision??0)+1;next.reviewedAt=now;
 return next;
}
