/* Shared PO/GO assessment for archived standard RS scenarios. */
(()=>{
"use strict";
const originalToggle=guidedToggle, originalFinish=guidedRsCanFinish, originalPrint=printDebriefIntegrated;
const levels=[["unrated","Offen"],["full","Vollständig"],["partial","Teilweise"],["none","Unvollständig"]];
const esc=guidedEsc, copy=x=>JSON.parse(JSON.stringify(x));
let active=false,algorithmActive=false,trainingActive=false,algorithmRows=[],algorithmChanged=new Set(),rows=[],changed=new Set(),busy=false,diagnosis={},diagnosisDirty=false;
const host=()=>guidedEl("guidedAssessmentContent"),status=()=>guidedEl("practiceCpr")?.querySelector?.("#practiceCprStatus")||guidedEl("guidedAssessmentStatus");
// The Pi's classic assessment section and the old heading no longer exist in
// the current remote markup. Treat them as optional, not required DOM nodes.
function showPanel(title){
 const classic=document.querySelector(".assessment-panel");if(classic)classic.hidden=true;
 const heading=guidedEl("guidedPanelTitle");if(heading)heading.textContent=title;
 guidedEl("guidedAssessmentPanel").hidden=false;
}
const normalize=(a,x={})=>({level:x.level||"unrated",points:x.points??0,comment:x.comment||"",subpoints:Object.fromEntries((a.subpoints||[]).map(s=>[s.id,{level:x.subpoints?.[s.id]?.level||"unrated",comment:x.subpoints?.[s.id]?.comment||""}]))});
const practiceEdits=new Map();
const dirty=()=>practiceEdits.size>0||active&&(changed.size>0||diagnosisDirty)||algorithmActive&&algorithmChanged.size>0;
const valid=(r,x)=>x.points!==""&&Number.isInteger(Number(x.points))&&Number(x.points)>=0&&Number(x.points)<=r.a.maxPoints;
function complete(){return rows.every(r=>["PO","GO"].every(role=>r[role].level!=="unrated"&&valid(r,r[role])));}
const levelLabel=value=>levels.find(([v])=>v===value)?.[1]||"Offen";
const nextLevel=value=>levels[(levels.findIndex(([v])=>v===value)+1)%levels.length][0];
function rating(value,attr,label){
 const level=levels.some(([v])=>v===value)?value:"unrated";
 return '<button type="button" class="rs-cycle" data-cycle data-level="'+level+'" data-label="'+esc(label)+'" '+attr+' aria-label="'+esc(label+": "+levelLabel(level))+'" title="Antippen zum Wechseln"><span class="rs-cycle-label">'+esc(label)+'</span><span class="rs-cycle-status">'+(level==="unrated"?"Antippen":levelLabel(level))+'</span></button>';
}
function cycle(button){
 const level=nextLevel(button.dataset.level);button.dataset.level=level;button.querySelector(".rs-cycle-status").textContent=level==="unrated"?"Antippen":levelLabel(level);
 button.setAttribute("aria-label",button.dataset.label+": "+levelLabel(level));return level;
}
function bank(r,role){
 const x=r[role],attr='data-role="'+role+'"';
 return '<div class="rs-bank" '+attr+'><div class="rs-main"><div class="rs-rating-field"><span>Bewertung</span>'+rating(x.level,'data-field="level"',r.split?role+" · Hauptpunkt":"PO & GO · Hauptpunkt")+'</div><label>Punkte<div class="rs-points"><input data-field="points" type="number" step="1" min="0" max="'+r.a.maxPoints+'" value="'+esc(x.points)+'"><span>/ '+r.a.maxPoints+'</span></div></label></div><div class="rs-sub">'+(r.a.subpoints||[]).map(s=>rating(x.subpoints[s.id].level,'data-sub="'+esc(s.id)+'"',s.title)).join("")+'</div><label class="rs-comment">Rückmeldung<textarea rows="1" maxlength="800" data-field="comment">'+esc(x.comment)+'</textarea></label></div>';
}
function renderRow(i){
 const r=rows[i],el=host().querySelector('[data-row="'+i+'"]');
 el.innerHTML='<header><h4>'+esc(r.a.title)+'</h4><label class="rs-split"><input type="checkbox" data-split '+(r.split?'checked':'')+'> Unterschiedlich bewerten</label></header><div class="rs-banks '+(r.split?"split":"")+'">'+bank(r,"PO")+(r.split?bank(r,"GO"):"")+'</div>';
}
// Display the current points-based result, not a released exam verdict:
 // K.-o. criteria and final approval are handled in RS Digital.
function headerTotals(itemsForRole){
 const title=guidedEl("debriefTitle");if(!title)return;
 title.innerHTML=["PO","GO"].map(role=>{
  const items=itemsForRole(role),max=items.reduce((n,r)=>n+r.max,0);
  const validPoint=r=>r.points!==""&&Number.isInteger(Number(r.points))&&Number(r.points)>=0&&Number(r.points)<=r.max;
  const points=items.reduce((n,r)=>n+(validPoint(r)?Number(r.points):0),0);
  const invalid=items.some(r=>!validPoint(r)),rated=items.some(r=>r.level!=="unrated"||Number(r.points)>0),done=items.length>0&&items.every(r=>r.level!=="unrated"&&validPoint(r));
  const result=invalid?["open","Eingabe prüfen"]:!rated?["open","Offen"]:max!==200?["open",done?"Bewertet":"Offen"]:points>=151?["positive",done?"Punkte: positiv":"Vorl. positiv"]:["negative",done?"Punkte: negativ":"Vorl. negativ"];
  return '<span class="rs-header-score"><span>'+role+': '+points+' / '+max+'</span><span class="rs-header-state '+result[0]+'">'+result[1]+'</span></span>';
 }).join("");
}
function totals(){
 headerTotals(role=>rows.map(r=>({...r[role],max:r.a.maxPoints})));
}
function render(){
 guidedEl("guidedRsRoleSwitch").innerHTML="";guidedEl("guidedAssessmentStepper").innerHTML="";
 showPanel("RS-Prüfung · Gemeinsame Bewertung");
 host().innerHTML='<div class="rs-review"><section class="rs-row"><h4>Verdachtsdiagnose (ohne Punkte)</h4><div class="rs-main rs-diagnosis"><div class="rs-rating-field"><span>Bewertung</span>'+rating(diagnosis.level,'id="rsDiagnosis"',"Verdachtsdiagnose")+'</div><label>Rückmeldung<textarea id="rsDiagnosisComment" rows="1" maxlength="600">'+esc(diagnosis.comment)+'</textarea></label></div></section>'+rows.map((r,i)=>'<section class="rs-row" data-row="'+i+'"></section>').join("")+'</div>';
 rows.forEach((_,i)=>renderRow(i));totals();
 host().onclick=e=>{
  const t=e.target.closest("[data-cycle]");if(!t||busy)return;
  if(t.id==="rsDiagnosis"){diagnosis.level=cycle(t);diagnosisDirty=true;return;}
  const el=t.closest("[data-row]"),bankEl=t.closest("[data-role]");if(!el||!bankEl)return;
  const i=Number(el.dataset.row),r=rows[i],x=r[bankEl.dataset.role],level=cycle(t);
  if(t.dataset.sub)x.subpoints[t.dataset.sub].level=level;
  else{x.level=level;x.points=guidedDefaultPoints(r.a.maxPoints,level);bankEl.querySelector('[data-field="points"]').value=x.points;}
  if(!r.split)r.GO=copy(r.PO);changed.add(i);totals();
 };
 host().oninput=e=>{
  const t=e.target;if(t.id==="rsDiagnosisComment"){diagnosis.comment=t.value;diagnosisDirty=true;return;}
  const el=t.closest("[data-row]"),bankEl=t.closest("[data-role]");if(!el||!bankEl||!["points","comment"].includes(t.dataset.field))return;
  const i=Number(el.dataset.row),r=rows[i];r[bankEl.dataset.role][t.dataset.field]=t.value;
  if(!r.split)r.GO=copy(r.PO);changed.add(i);totals();
 };
 host().onchange=e=>{if(!e.target.matches("[data-split]"))return;const i=Number(e.target.closest("[data-row]").dataset.row),r=rows[i];r.split=e.target.checked;if(!r.split)r.GO=copy(r.PO);changed.add(i);renderRow(i);totals();};
 guidedEl("guidedFixedNav").innerHTML='<button class="debrief-btn" id="rsSave">Zwischenspeichern</button><button class="debrief-btn primary" id="rsFinish">Bewertungen abschließen</button>';
 guidedEl("rsSave").onclick=()=>save();guidedEl("rsFinish").onclick=async()=>{if(!complete()){status().textContent="Bitte alle Hauptpunkte für beide Rollen bewerten und gültige Punkte eintragen.";return;}if(await save())guidedShowFinish();};
}
async function save(){
 if(busy)return false;if(!dirty())return true;
 if(active&&rows.some(r=>!valid(r,r.PO)||!valid(r,r.GO))||algorithmActive&&algorithmRows.some(r=>r.points===""||!Number.isInteger(Number(r.points))||Number(r.points)<0||Number(r.points)>r.max)){status().textContent="Bitte nur ganze Punkte innerhalb der Maximalpunkte eingeben.";return false;}
 busy=true;const wrapper=practiceEdits.size?guidedEl("practiceCpr"):host();wrapper.inert=true;const nav=guidedEl("guidedFixedNav");nav.inert=true;status().textContent="Bewertung wird gespeichert …";
 try{
  if(practiceEdits.size){
    for(const [index,patch] of practiceEdits){
      const response=await fetch("/api/debriefing/assessment/patch",{method:"POST",headers:{"Content-Type":"application/json"},
       body:JSON.stringify({kind:"algorithm",id:"step-"+index,patch})});
      const result=await response.json();
      if(!response.ok||!result.ok)throw Error(result.error||"CPR-Rückmeldung konnte nicht gespeichert werden.");
      debriefData.session=result.session;
      practiceEdits.delete(index);
    }
    status().textContent="CPR-Rückmeldungen gespeichert.";
    return true;
  }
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
 const total=()=>headerTotals(role=>algorithmRows.filter(r=>r.role===role));
 host().innerHTML='<div class="rs-review">'+algorithmRows.map((r,i)=>'<section class="rs-row" data-cpr="'+i+'"><h4>'+r.role+' · '+esc(r.label)+'</h4><div class="rs-main"><div class="rs-rating-field"><span>Bewertung</span>'+rating(r.level,'data-field="level"',"Kriterium")+'</div><label>Punkte<div class="rs-points"><input data-field="points" type="number" min="0" max="'+r.max+'" step="1" value="'+esc(r.points)+'"> / '+r.max+'</div></label></div><label class="rs-comment">Rückmeldung<textarea data-field="comment" rows="1" maxlength="800">'+esc(r.comment)+'</textarea></label></section>').join("")+'</div>';
 total();host().onclick=e=>{const t=e.target.closest("[data-cycle]"),el=t?.closest("[data-cpr]");if(!el||busy)return;const i=Number(el.dataset.cpr),r=algorithmRows[i];r.level=cycle(t);r.points=guidedDefaultPoints(r.max,r.level);el.querySelector('[data-field="points"]').value=r.points;algorithmChanged.add(i);total();};
 host().oninput=e=>{const el=e.target.closest("[data-cpr]"),field=e.target.dataset.field;if(!el||!["points","comment"].includes(field))return;const i=Number(el.dataset.cpr);algorithmRows[i][field]=e.target.value;algorithmChanged.add(i);total();};
 guidedEl("guidedFixedNav").innerHTML='<button class="debrief-btn" id="rsSave">Zwischenspeichern</button><button class="debrief-btn primary" id="rsFinish">Bewertung abschließen</button>';
 guidedEl("rsSave").onclick=()=>save();guidedEl("rsFinish").onclick=async()=>{if(!guidedRsCanFinish())return;if(await save())guidedShowFinish();};
}
function practiceCprPanel(on){
 const panel=guidedEl("practiceCpr");
 practiceEdits.clear();
 if(!panel)return;
 panel.hidden=true;panel.innerHTML="";panel.onclick=panel.oninput=null;
 if(!on||VitaRemoteCloud.examLinked||!VitaReviewModel.isCprPractice(debriefData.preset,debriefData.session.exercisePurpose))return;
 const items=VitaReviewModel.practiceCprRows(cloudReviewAlgorithm,debriefData.session);
 panel.hidden=false;
 if(!items.length){panel.textContent="CPR-Checkliste nicht verfügbar. Bitte die Zuordnung im Falleditor prüfen.";return;}
 const card=({key,label,level,comment},index)=>{
  const role=key.toUpperCase();
  return `<div class="rs-bank" data-step="${index}" data-key="${key}">
   <h4>${role} · ${esc(label)}</h4>
   ${rating(level,'data-field="level"',role+" · Bewertung")}
   <label class="rs-comment">Rückmeldung<textarea rows="1" maxlength="800" data-field="comment">${esc(comment)}</textarea></label>
  </div>`;
 };
 panel.innerHTML=`<div class="practice-cpr-head"><h3>CPR-Checkliste · Üben</h3><span id="practiceCprStatus" role="status"></span><button type="button" class="debrief-btn" id="practiceCprSave">Zwischenspeichern</button></div>
  <p>${esc(cloudReviewAlgorithm.title)} · ${debriefData.session.algorithmQcpr?"Mit":"Ohne"} QCPR. Bewertung und Kommentar sind optional.</p>
  <div class="rs-review">${items.map(({index,roles})=>`<section class="rs-row rs-banks ${roles.length===2?"split":""}">${roles.map(r=>card(r,index)).join("")}</section>`).join("")}</div>`;
 const edit=(target,field,value)=>{
  const {step,key}=target.closest("[data-step]").dataset;
  const patch=practiceEdits.get(step)||{};
  patch[key+field]=value;practiceEdits.set(step,patch);
  status().textContent="Ungespeicherte CPR-Rückmeldungen";
 };
 guidedEl("practiceCprSave").onclick=()=>save();
 panel.onclick=e=>{
  const button=e.target.closest("[data-cycle]");
  if(button&&!busy)edit(button,"Level",cycle(button));
 };
 panel.oninput=e=>{if(!busy&&e.target.dataset.field==="comment")edit(e.target,"Comment",e.target.value);};
}
function practiceMeasurePanel(show){
 const aside=guidedEl("practiceMeasures"),out=guidedEl("practiceMeasuresBody");if(!aside||!out)return;
 const archive=show?VitaRemoteCloud.review():null;
 const allowed=show&&archive&&!VitaRemoteCloud.examLinked&&!/Prüfung/i.test(String(archive.trainingMeta?.purpose||""));
 aside.hidden=!allowed;aside.parentElement?.classList.toggle("practice-review-layout",!!allowed);
 if(!allowed){out.textContent="";return;}
 const rows=VitaReviewModel.practiceMeasures(archive);
 out.innerHTML=rows.length?rows.map(r=>`<article class="practice-measure-row"><time>${esc(r.time)}</time><div><b>${esc(r.label)}</b>${r.details?'<span>'+esc(r.details)+'</span>':""}${r.roles?'<small>'+esc(r.roles)+'</small>':""}${r.comment?'<p>'+esc(r.comment)+'</p>':""}</div></article>`).join(""):'<p class="practice-measures-empty">Keine Maßnahmen dokumentiert.</p>';
}
guidedToggle=function(on){
 const title=guidedEl("debriefTitle");if(title){title.innerHTML="";title.textContent="Debriefing";}
 practiceCprPanel(on&&!isRsExam());practiceMeasurePanel(false);active=false;algorithmActive=false;trainingActive=false;host().onclick=null;host().oninput=null;host().onchange=null;
 if(!on)return originalToggle(on);
 if(guidedIsAlgorithmCase()&&isRsExam())return openAlgorithm();
 if(!isRsExam()){
  // Keep the seven questions independent of the optional CPR feedback.
  // Never call guidedRender(), which contains the exam scoring controls.
  trainingActive=true;trainingRoundIndex=0;
  showPanel("Geführte Abschlussrunde");guidedEl("guidedRsRoleSwitch").innerHTML="";
  status().textContent="";
  trainingRoundRender();
  practiceMeasurePanel(true);
  return;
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
guidedNavigate=function(delta){
 if(!trainingActive||guidedEl("guidedAssessmentPanel")?.hidden)return;
 const next=trainingRoundIndex+delta;
 if(next>=0&&next<TRAINING_ROUND_QUESTIONS.length){trainingRoundIndex=next;trainingRoundRender();}
};
window.RSReview={dirty,save};
})();
