/* Pure projection of an immutable archived run to the original Pi debriefing schema. */
(()=>{
"use strict";
function sessionOf(a){
 const m=a.trainingMeta||{},p=a.caseDefinition||{};
 return {caseName:a.caseName,exercisePurpose:m.purpose||"",trainees:(m.participants||[]).map(x=>x.name),traineeRoles:(m.participants||[]).map(x=>x.role),caseDescription:[p.scene,p.safety,p.situation||p.caseText||p.description,p.instructorText].filter(Boolean).join("\n\n"),sample:p.sample||{},opqrst:p.opqrst||{},criticalAssessments:a.criticalAssessments||Object.fromEntries(Object.entries(a.assessments||{}).map(([k,v])=>[k,{...v,subpoints:Object.fromEntries((v.subpoints||[]).map(x=>[x,{level:"full"}]))}])),roleAssessments:a.roleAssessments||{PO:{},GO:{}},algorithmAssessments:a.algorithmAssessments||{},guided:a.guided||{},criticalMarkers:{},criticalScheme:{},criticalTemplate:"trauma",algorithmQcpr:!!a.algorithmQcpr,cprRoscActive:!!a.cprRoscActive,cprRoscAt:(a.cprRoscAt||0)/1000};
}
function sample(a){
 const h=a.vitalHistory||[],out=[],duration=a.elapsedMs||0;
 const curve=(f,c)=>c==="smooth"?f*f*(3-2*f):c==="fast"?1-Math.pow(1-f,2.7):c==="delayed"?Math.pow(f,2.4):f;
 const at=(e,t)=>{const v={...e.values,t:t/1000};for(const [k,tr] of Object.entries(e.transitions||{})){const f=Math.max(0,Math.min(1,(tr.elapsedMs+t-e.t)/tr.durationMs));v[k]=tr.start+(tr.target-tr.start)*curve(f,tr.curve);}return v;};
 const step=Math.max(1000,Math.ceil(duration/600/1000)*1000);
 for(let i=0;i<h.length;i++){
  const e=h[i],end=h[i+1]?.t??(a.historyTruncated?e.t:duration);
  out.push(at(e,e.t));for(let t=e.t+step;t<end;t+=step)out.push(at(e,t));if(end>e.t)out.push(at(e,end));
 }
 return out;
}
function analysisOf(a){
 const events=[...(a.documentation||[]).map(d=>({t:d.elapsedMs/1000,label:(d.type==="measure"?"DOKUMENTIERT: ":"")+d.label+(d.details?.length?" ["+d.details.join(", ")+"]":"")+(d.comment?" – Kommentar: "+d.comment:"")})),...(a.notes||[]).map(d=>({t:d.elapsedMs/1000,label:"AUSBILDER · Notiz: "+d.text})),...(a.observers||[]).flatMap(o=>[...Object.entries(o.rows||{}).filter(([,r])=>r.mark||r.comment).map(([k,r])=>{const [m,s]=(r.time||"00:00").split(":").map(Number);return {t:Math.min(a.elapsedMs/1000,m*60+s),label:o.label+" · "+k+" · "+(r.mark==="yes"?"Durchgeführt":r.mark==="partial"?"Teilweise":r.mark==="no"?"Auffällig":"")+ (r.comment?" – "+r.comment:"")};}),...(o.text?[{t:a.elapsedMs/1000,label:o.label+" · Freie Notiz: "+o.text}]:[])])].sort((a,b)=>a.t-b.t);
 return {historyTruncated:!!a.historyTruncated,duration:a.elapsedMs/1000,startedAt:a.startedAt,endedAt:a.at,vitals:sample(a),events};
}
function practiceMeasures(a){
 if(!a||a.examId||/Prüfung/i.test(String(a.trainingMeta?.purpose||"")))return [];
 return (a.documentation||[]).filter(d=>d.type==="measure").sort((x,y)=>(x.elapsedMs||0)-(y.elapsedMs||0)).map(d=>{
  const seconds=Math.max(0,Math.floor((d.elapsedMs||0)/1000));
  return {time:String(Math.floor(seconds/60)).padStart(2,"0")+":"+String(seconds%60).padStart(2,"0"),label:String(d.label||""),details:(d.details||[]).filter(Boolean).join(" · "),roles:(d.roles||[]).filter(Boolean).join(" / "),comment:String(d.comment||"")};
 });
}
// Only the CPR practice workflow gets a second, qualitative review. Keep the
// source index even when an inactive QCPR alternative is skipped.
function isCprPractice(preset,purpose){
 return preset?.caseMode==="algorithm"&&/^reanimation-/.test(preset.algorithmId)&&!/Prüfung/i.test(purpose||"");
}
function practiceCprRows(path,session){
 const result=[];
 for(const [index,row] of (path?.rubricRows||[]).entries()){
  const entry=session.algorithmAssessments?.["step-"+index]||{},roles=[];
  for(const key of ["po","go"]){
   const label=row[key];
   if(!label||!(row[key+"Max"]>0))continue;
   if(/^QCPR:/.test(label)&&!session.algorithmQcpr)continue;
   if(/Herzdruckmassage: (?:korrekte )?Frequenz, Drucktiefe(?: und|,) Entlastung/i.test(label)&&session.algorithmQcpr)continue;
   roles.push({key,label,level:entry[key+"Level"]??(key==="po"?entry.level:null)??"unrated",
    comment:entry[key+"Comment"]??(key==="po"?entry.comment:null)??""});
  }
  if(roles.length)result.push({index,roles});
 }
 return result;
}
window.VitaReviewModel={sessionOf,sample,analysisOf,practiceMeasures,isCprPractice,practiceCprRows};
})();
