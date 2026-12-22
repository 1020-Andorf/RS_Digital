/* Shared PO/GO assessment for archived standard RS scenarios. */
(()=>{
"use strict";
const originalToggle=guidedToggle, originalFinish=guidedRsCanFinish, originalPrint=printDebriefIntegrated;
const levels=[["unrated","Offen"],["full","Vollständig"],["partial","Teilweise"],["none","Unvollständig"]];
const esc=guidedEsc, copy=x=>JSON.parse(JSON.stringify(x));
let active=false,algorithmActive=false,algorithmRows=[],algorithmChanged=new Set(),rows=[],changed=new Set(),busy=false,diagnosis={},diagnosisDirty=false;
const host=()=>guidedEl("guidedAssessmentContent"),status=()=>guidedEl("guidedAssessmentStatus");
// The Pi's classic assessment section and the old heading no longer exist in
// the current remote markup. Treat them as optional, not required DOM nodes.
function showPanel(title){
 const classic=document.querySelector(".assessment-panel");if(classic)classic.hidden=true;
 const heading=guidedEl("guidedPanelTitle");if(heading)heading.textContent=title;
 guidedEl("guidedAssessmentPanel").hidden=false;
}
const normalize=(a,x={})=>({level:x.level||"unrated",points:x.points??0,comment:x.comment||"",subpoints:Object.fromEntries((a.subpoints||[]).map(s=>[s.id,{level:x.subpoints?.[s.id]?.level||"unrated",comment:x.subpoints?.[s.id]?.comment||""}]))});
const dirty=()=>active&&(changed.size>0||diagnosisDirty)||algorithmActive&&algorithmChanged.size>0;
const valid=(r,x)=>x.points!==""&&Number.isInteger(Number(x.points))&&Number(x.points)>=0&&Number(x.points)<=r.a.maxPoints;
function complete(){return rows.every(r=>["PO","GO"].every(role=>r[role].level!=="unrated"&&valid(r,r[role])));}
function select(value,attr){return '<select '+attr+'>'+levels.map(([v,l])=>'<option value="'+v+'" '+(v===value?'selected':'')+'>'+l+'</option>').join("")+'</select>'}
function bank(r,role){
 const x=r[role],attr='data-role="'+role+'"';
 return '<div class="rs-bank" '+attr+'><div class="rs-main"><label>'+ (r.split?role:"PO & GO")+' · Bewertung'+select(x.level,'data-field="level" aria-label="Bewertung '+role+'"')+'</label><label>Punkte<div class="rs-points"><input data-field="points" type="number" step="1" min="0" max="'+r.a.maxPoints+'" value="'+esc(x.points)+'"><span>/ '+r.a.maxPoints+'</span></div></label></div><div class="rs-sub">'+(r.a.subpoints||[]).map(s=>'<label><span>'+esc(s.title)+'</span>'+select(x.subpoints[s.id].level,'data-sub="'+esc(s.id)+'" aria-label="'+esc(s.title)+'"')+'</label>').join("")+'</div><label class="rs-comment">Rückmeldung<textarea rows="2" maxlength="800" data-field="comment">'+esc(x.comment)+'</textarea></label></div>';
}
function renderRow(i){
 const r=rows[i],el=host().querySelector('[data-row="'+i+'"]');
 el.innerHTML='<header><h4>'+esc(r.a.title)+'</h4><label class="rs-split"><input type="checkbox" data-split '+(r.split?'checked':'')+'> Unterschiedlich bewerten</label></header><div class="rs-banks '+(r.split?"split":"")+'">'+bank(r,"PO")+(r.split?bank(r,"GO"):"")+'</div>';
}
function totals(){
 const total=role=>rows.reduce((n,r)=>n+(Number(r[role].points)||0),0);
 guidedEl("rsTotal").textContent="PO: "+total("PO")+" / 200   ·   GO: "+total("GO")+" / 200";
}
function render(){
 guidedEl("guidedRsRoleSwitch").innerHTML="";guidedEl("guidedAssessmentStepper").innerHTML="";
 showPanel("RS-Prüfung · Gemeinsame Bewertung");
 host().innerHTML='<div class="rs-review"><div class="rs-review-total" id="rsTotal"></div><section class="rs-row"><h4>Verdachtsdiagnose (ohne Punkte)</h4><div class="rs-main"><label>Bewertung'+select(diagnosis.level,'id="rsDiagnosis"')+'</label><label>Rückmeldung<textarea id="rsDiagnosisComment" rows="2" maxlength="600">'+esc(diagnosis.comment)+'</textarea></label></div></section>'+rows.map((r,i)=>'<section class="rs-row" data-row="'+i+'"></section>').join("")+'</div>';
 rows.forEach((_,i)=>renderRow(i));totals();
 host().oninput=e=>{
  const t=e.target;if(t.id==="rsDiagnosis"||t.id==="rsDiagnosisComment"){diagnosis[t.id==="rsDiagnosis"?"level":"comment"]=t.value;diagnosisDirty=true;return;}
  const el=t.closest("[data-row]");if(!el||t.matches("[data-split]"))return;
  const i=Number(el.dataset.row),r=rows[i],role=t.closest("[data-role]")?.dataset.role;if(!role)return;
  const x=r[role];if(t.dataset.sub)x.subpoints[t.dataset.sub].level=t.value;
  else if(t.dataset.field){x[t.dataset.field]=t.value;if(t.dataset.field==="level"){x.points=guidedDefaultPoints(r.a.maxPoints,x.level);t.closest(".rs-bank").querySelector('[data-field="points"]').value=x.points;}}
  if(!r.split)r.GO=copy(r.PO);changed.add(i);totals();
 };
 host().onchange=e=>{if(!e.target.matches("[data-split]"))return;const i=Number(e.target.closest("[data-row]").dataset.row),r=rows[i];r.split=e.target.checked;if(!r.split)r.GO=copy(r.PO);changed.add(i);renderRow(i);totals();};
 guidedEl("guidedFixedNav").innerHTML='<button class="debrief-btn" id="rsSave">Zwischenspeichern</button><button class="debrief-btn primary" id="rsFinish">Bewertungen abschließen</button>';
 guidedEl("rsSave").onclick=()=>save();guidedEl("rsFinish").onclick=async()=>{if(!complete()){status().textContent="Bitte alle Hauptpunkte für beide Rollen bewerten und gültige Punkte eintragen.";return;}if(await save())guidedShowFinish();};
}
async function save(){
 if(busy)return false;if(!dirty())return true;
 if(!algorithmActive&&rows.some(r=>!valid(r,r.PO)||!valid(r,r.GO))||algorithmActive&&algorithmRows.some(r=>r.points===""||!Number.isInteger(Number(r.points))||Number(r.points)<0||Number(r.points)>r.max)){status().textContent="Bitte nur ganze Punkte innerhalb der Maximalpunkte eingeben.";return false;}
 busy=true;const wrapper=host();wrapper.inert=true;const nav=guidedEl("guidedFixedNav");nav.inert=true;status().textContent="Bewertung wird gespeichert …";
 try{
  if(algorithmActive){
    for(const i of [...algorithmChanged]){const r=algorithmRows[i],prefix=r.role.toLowerCase(),out=await fetch("/api/debriefing/assessment/patch",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({kind:"algorithm",id:"step-"+r.index,role:r.role,patch:{[prefix+"Level"]:r.level,[prefix+"Points"]:Number(r.points),[prefix+"Comment"]:r.comment}})});const result=await out.json();if(!out.ok||!result.ok)throw Error(result.error||"CPR-Bewertung konnte nicht gespeichert werden.");debriefData.session=result.session;algorithmChanged.delete(i);}
    status().textContent="CPR-Bewertung gespeichert.";return true;
  }
  if(diagnosisDirty){const out=await VitaRemoteCloud.saveDiagnosis(diagnosis.level,diagnosis.comment);debriefData.session=out.session;diagnosisDirty=false;}
  for(const i of [...changed]){const r=rows[i],p=role=>({...r[role],points:Number(r[role].points)});const out=await VitaRemoteCloud.savePair(r.a.id,p("PO"),p("GO"));debriefData.session=out.session;changed.delete(i);}
  status().textContent="Bewertungen gespeichert.";return true;
 }catch(e){status().textContent=e.message;vitaNotice(e.message,true);return false;}finally{busy=false;wrapper.inert=false;nav.inert=false;}
}
function openAlgorithm(){
 algorithmActive=true;algorithmChanged=new Set();
 const path=cloudReviewAlgorithm,session=debriefData.session,ass=session.algorithmAssessments||{},qcpr=!!session.algorithmQcpr;
 algorithmRows=[];const configured=path?.nodes?.map((_,i)=>Math.max(0,Math.round(Number(path.nodePoints?.[i])||0)))||[];
 for(const [index,n] of (path?.nodes||[]).entries())for(const role of ["PO","GO"]){
  const k=role.toLowerCase(),rubric=path.rubricRows?.[index],label=rubric?rubric[k]:n;
  let max=rubric?Number(rubric[k+"Max"]||0):configured.some(Boolean)?configured[index]:Math.floor(200/path.nodes.length)+(index<200%path.nodes.length?1:0);
  if(!label||rubric&&(/^QCPR:/.test(label)&&!qcpr||/Herzdruckmassage: (?:korrekte )?Frequenz, Drucktiefe(?: und|,) Entlastung/i.test(label)&&qcpr))max=0;
  if(max>0){const x=ass["step-"+index]||{};algorithmRows.push({index,role,label,max,level:x[k+"Level"]||"unrated",points:x[k+"Points"]??0,comment:x[k+"Comment"]||""});}
 }
 showPanel("RS-Prüfung · CPR-Checkliste");guidedEl("guidedRsRoleSwitch").innerHTML="";guidedEl("guidedAssessmentStepper").innerHTML="";
 const total=()=>guidedEl("rsTotal").textContent=["PO","GO"].map(role=>role+": "+algorithmRows.filter(r=>r.role===role).reduce((n,r)=>n+(Number(r.points)||0),0)+" / "+algorithmRows.filter(r=>r.role===role).reduce((n,r)=>n+r.max,0)).join(" · ");
 host().innerHTML='<div class="rs-review"><div class="rs-review-total" id="rsTotal"></div>'+algorithmRows.map((r,i)=>'<section class="rs-row" data-cpr="'+i+'"><h4>'+r.role+' · '+esc(r.label)+'</h4><div class="rs-main"><label>Bewertung'+select(r.level,'data-field="level"')+'</label><label>Punkte<div class="rs-points"><input data-field="points" type="number" min="0" max="'+r.max+'" step="1" value="'+esc(r.points)+'"> / '+r.max+'</div></label></div><label class="rs-comment">Rückmeldung<textarea data-field="comment" rows="2" maxlength="800">'+esc(r.comment)+'</textarea></label></section>').join("")+'</div>';
 total();host().oninput=e=>{const el=e.target.closest("[data-cpr]"),field=e.target.dataset.field;if(!el||!field)return;const i=Number(el.dataset.cpr),r=algorithmRows[i];r[field]=e.target.value;if(field==="level"){r.points=guidedDefaultPoints(r.max,r.level);el.querySelector('[data-field="points"]').value=r.points;}algorithmChanged.add(i);total();};
 guidedEl("guidedFixedNav").innerHTML='<button class="debrief-btn" id="rsSave">Zwischenspeichern</button><button class="debrief-btn primary" id="rsFinish">Bewertung abschließen</button>';
 guidedEl("rsSave").onclick=()=>save();guidedEl("rsFinish").onclick=async()=>{if(!guidedRsCanFinish())return;if(await save())guidedShowFinish();};
}
guidedToggle=function(on){
 active=false;algorithmActive=false;host().oninput=null;host().onchange=null;
 if(!on)return originalToggle(on);
 if(guidedIsAlgorithmCase()&&isRsExam())return openAlgorithm();
 if(!isRsExam()){
  originalToggle(false);showPanel("Trainingsabschluss");guidedEl("guidedRsRoleSwitch").innerHTML="";guidedEl("guidedAssessmentStepper").innerHTML="";
  host().innerHTML='<section class="rs-row"><h4>Maßnahmen und Kurznotizen</h4><p>Die Dokumentation kann im Vitalverlauf und Zeitstrahl nachgesehen werden.</p></section>';
  guidedEl("guidedFixedNav").innerHTML='<button class="debrief-btn primary" id="rsTrainingFinish">Fall abschließen</button>';
  guidedEl("rsTrainingFinish").onclick=finishDebriefFromOverlay;return;
 }
 active=true;changed=new Set();diagnosisDirty=false;diagnosis={level:debriefData.session.guided?.diagnosisLevel||"unrated",comment:debriefData.session.guided?.diagnosisComment||""};
 rows=debriefActions().map(a=>{const PO=normalize(a,debriefData.session.roleAssessments?.PO?.[a.id]),GO=normalize(a,debriefData.session.roleAssessments?.GO?.[a.id]);return {a,PO,GO,split:JSON.stringify(PO)!==JSON.stringify(GO)};});
 render();
};
guidedRsCanFinish=function(){if(algorithmActive){if(algorithmRows.length&&algorithmRows.every(r=>r.level!=="unrated"&&r.points!==""&&Number.isInteger(Number(r.points))&&Number(r.points)>=0&&Number(r.points)<=r.max))return true;status().textContent="Bitte alle aktiven CPR-Kriterien bewerten.";return false;}if(!active)return originalFinish();if(complete())return true;status().textContent="Bitte alle Hauptpunkte für beide Rollen vollständig bewerten.";return false;};
printDebriefIntegrated=async function(){
 if(!VitaRemoteCloud.examLinked)return originalPrint();
 if(!guidedRsCanFinish()||!await saveDebriefAssessment())return;
 guidedEl("guidedFinishOverlay").hidden=false;
 let links=guidedEl("rsPdfLinks");if(!links){links=document.createElement("div");links.id="rsPdfLinks";links.className="rs-pdf-links";guidedEl("guidedFinishOverlay").querySelector(".finish-options").append(links);}
 links.replaceChildren(...["PO","GO"].map(role=>{const a=document.createElement("a");a.className="debrief-btn";a.href=VitaRemoteCloud.examReportUrl(role);a.textContent=role+" · PDF herunterladen";return a;}));
};
guidedNavigate=function(){};
window.RSReview={dirty,save};
})();
