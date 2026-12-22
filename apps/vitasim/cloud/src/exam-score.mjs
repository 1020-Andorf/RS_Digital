import {assessments} from "./catalog.mjs";
const fail=m=>{throw Object.assign(Error(m),{status:409});};
export function examCategory(p,station){
 return p?.rsExamExample===true && String(p.category||"").trim()===(Number(station)===1?"Internistisch":"Trauma") && p.caseMode!=="algorithm";
}
export function examScores(archive){
 if(archive?.phase!=="stopped"||archive.trainingMeta?.purpose!=="RS-Prüfung"||archive.caseDefinition?.caseMode==="algorithm")fail("Das Prüfungsszenario muss beendet sein.");
 const levels=["full","partial","none"];
 if(assessments.actions.reduce((n,a)=>n+a.maxPoints,0)!==200)fail("Bewertungskatalog hat nicht 200 Maximalpunkte.");
 return Object.fromEntries(["PO","GO"].map(role=>{
  const bank=archive.roleAssessments?.[role]||{};
  const rows=assessments.actions.map(a=>{
   const r=bank[a.id];if(!r||!levels.includes(r.level)||!Number.isInteger(r.points)||r.points<0||r.points>a.maxPoints)fail("Bewertung für "+role+" unvollständig: "+a.title);
   return {title:a.title,max:a.maxPoints,points:r.points,level:r.level,comment:r.comment||"",subpoints:(a.subpoints||[]).filter(s=>r.subpoints?.[s.id]).map(s=>({title:s.title,level:r.subpoints[s.id].level,comment:r.subpoints[s.id].comment||""}))};
  });
  return [role,{points:rows.reduce((n,r)=>n+r.points,0),rows,diagnosis:archive.guided?.diagnosisLevel||"",diagnosisComment:archive.guided?.diagnosisComment||""}];
 }));
}
