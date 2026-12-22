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

// Preserve the archived run's shared scenario history and only events attributed
// to this role (or both). Individual criterion comments remain in scores[role].
export function examReportContext(a,role){
 const h=a.vitalHistory||[],duration=(a.elapsedMs||0)/1000,keys=["hr","spo2","systolic","rr"];
 const curve=(f,c)=>c==="smooth"?f*f*(3-2*f):c==="fast"?1-Math.pow(1-f,2.7):c==="delayed"?Math.pow(f,2.4):f;
 const at=(e,t)=>{const v={t:t/1000};for(const k of keys){const tr=e.transitions?.[k];const n=tr&&tr.durationMs>0?tr.start+(tr.target-tr.start)*curve(Math.max(0,Math.min(1,(tr.elapsedMs+t-e.t)/tr.durationMs)),tr.curve):e.values?.[k];if(Number.isFinite(n))v[k]=Math.round(n*10)/10;}return v;};
 const vitals=[],step=Math.max(1000,Math.ceil(duration/400)*1000);
 for(let i=0;i<h.length;i++){const e=h[i],end=h[i+1]?.t??(a.historyTruncated?e.t:a.elapsedMs);vitals.push(at(e,e.t));for(let t=e.t+step;t<end;t+=step)vitals.push(at(e,t));if(end>e.t)vitals.push(at(e,end));}
 const events=(a.documentation||[]).filter(d=>!d.roles?.length||d.roles.includes(role)||d.roles.includes("both")).map(d=>({t:d.elapsedMs/1000,label:[d.label,...(d.details||[]),d.comment].filter(Boolean).join(" · ")}));
 // Free-form notes can contain feedback on the other candidate; keep them in the
 // original run, not the individual examination record.
 return {duration,startedAt:a.startedAt,historyTruncated:!!a.historyTruncated,vitals,events};
}
