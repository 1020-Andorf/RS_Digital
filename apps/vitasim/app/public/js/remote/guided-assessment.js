"use strict";
/* VitaSim guided review V5: all debriefing questions visible, compact assessment, vitals as overlay. */
const GUIDED_QUESTIONS={
 'tra-safety':'Wurden Eigenschutz, 3S und Patientensicherheit eingehalten?',
 'tra-crm':'Waren Kommunikation und Teamarbeit angemessen?',
 'tra-first':'Wurden lebensbedrohliche Probleme rechtzeitig erkannt und behandelt?',
 'tra-abcd':'Wurde das ABCD-Schema vollständig und korrekt durchgeführt?',
 'tra-e':'Wurden E, die Anamnese und relevante Befunde erhoben?',
 'tra-apparative':'Wurden Monitoring und zusätzliche Untersuchungen sinnvoll eingesetzt?',
 'tra-ten':'Wurden Prioritäten und nächste Schritte im Team abgestimmt?',
 'tra-equipment':'Wurden Geräte sicher und richtig eingesetzt?',
 'tra-transfer':'Waren Lagerung, Wärmeerhalt und Übergabe angemessen?',
 'tra-reeval':'Wurden Verlauf, Re-Evaluation und Transportentscheidung richtig beurteilt?'
};
const GUIDED_MAIN_ANSWERS=[['full','Ja'],['partial','Teilweise'],['none','Nein'],['unrated','Offen']];
const GUIDED_SUB_ANSWERS=[['full','Vollständig'],['partial','Teilweise'],['none','Unvollständig'],['unrated','Offen']];
let guidedIndex=0,guidedDraft=null,guidedBusy=false,guidedPhase='guide';window.vitaSkipRsAssessment=false;
const guidedEl=id=>document.getElementById(id);
const guidedEsc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function guidedUsesChecklistScore(){return guidedIsAlgorithmCase()&&isRsExam()}
function guidedBypassQuestions(){return guidedIsAlgorithmCase() && !isTrainingRound()}
function guidedSteps(){if(guidedUsesChecklistScore())return [];return [{id:'diagnosis',title:'Verdachtsdiagnose',question:'War die Verdachtsdiagnose richtig und nachvollziehbar?',maxPoints:0,subpoints:[]},...debriefActions().map(a=>({...a,question:GUIDED_QUESTIONS[a.id]||`Wurde „${a.title}“ angemessen durchgeführt?`}))]}
function guidedGuideQuestions(){return Array.isArray(typeof DEBRIEF_GUIDE!=='undefined'?DEBRIEF_GUIDE:[])?DEBRIEF_GUIDE:[]}
const TRAINING_ROUND_QUESTIONS=window.VitaSimTrainingRound.questions;
let trainingRoundIndex=0;
function isTrainingRound(){return !isRsExam() && !/NFS-Prüfung/i.test(String(debriefData?.session?.exercisePurpose||''))}
function guidedIsAlgorithmCase(){return String(debriefData?.preset?.caseMode||'')==='algorithm'}
function trainingRoundNotes(){return debriefData.session.guided.trainingRound||[]}
function trainingRoundPersist(){debounceDebriefSave()}
function trainingRoundRender(){
 const idx=trainingRoundIndex,host=guidedEl('guidedAssessmentContent');
 window.VitaPresentation?.syncQuestion(idx);
 guidedEl('guidedAssessmentStepper').innerHTML=window.VitaSimTrainingRound.stepper(TRAINING_ROUND_QUESTIONS,idx);
 guidedEl('guidedAssessmentStepper').querySelectorAll('[data-round-index]').forEach(b=>b.onclick=()=>{trainingRoundIndex=Number(b.dataset.roundIndex);trainingRoundRender()});
 host.innerHTML=window.VitaSimTrainingRound.card(TRAINING_ROUND_QUESTIONS[idx],idx,TRAINING_ROUND_QUESTIONS.length);
 guidedEl('guidedFixedNav').innerHTML=window.VitaSimTrainingRound.nav(idx,TRAINING_ROUND_QUESTIONS.length,{back:'trainingRoundBack',skip:'trainingRoundSkip',next:'trainingRoundNext'});
 guidedEl('trainingRoundSkip').onclick=()=>{if(confirm('Geführte Abschlussrunde überspringen und Fall abschließen?'))finishDebriefFromOverlay()};
 guidedEl('trainingRoundBack').onclick=()=>{if(trainingRoundIndex>0){trainingRoundIndex--;trainingRoundRender()}};
 guidedEl('trainingRoundNext').onclick=async()=>{if(trainingRoundIndex<TRAINING_ROUND_QUESTIONS.length-1){trainingRoundIndex++;trainingRoundRender()}else{guidedEl('trainingRoundNext').disabled=true;await finishDebriefFromOverlay()}};
}
function guidedToggle(on){
  const panel=guidedEl('guidedAssessmentPanel'),classic=document.querySelector('.assessment-panel');
  if(panel)panel.hidden=!on;
  if(classic)classic.hidden=true;
  if(on){
    guidedDraft=null;guidedPhase='assessment';guidedIndex=0;
    if(guidedBypassQuestions()) guidedRenderChecklistNotice();
    else if(isTrainingRound()){trainingRoundIndex=0;trainingRoundRender()}
    else guidedRender();
    panel?.scrollIntoView({block:'nearest'});
  }
}
function guidedExisting(step){
  if(step.id==='diagnosis')return {level:debriefData.session.guided?.diagnosisLevel||'unrated',comment:debriefData.session.guided?.diagnosisComment||'',points:0,subpoints:{}};
  return window.VitaSimRsDual.bank(debriefData.session)?.[step.id]||{level:'unrated',points:0,comment:'',subpoints:{}};
}
function guidedDefaultPoints(max,level){return level==='full'?max:level==='partial'?Math.round(max*.5):0}
function guidedNewDraft(step){
  const e=guidedExisting(step),subpoints={};
  if(e.subpoints&&typeof e.subpoints==='object')Object.entries(e.subpoints).forEach(([id,val])=>{subpoints[id]={level:['full','partial','none'].includes(String(val?.level))?String(val.level):'unrated'}});
  return {id:step.id,level:e.level||'unrated',comment:e.comment||'',points:Number(e.points)||0,subpoints};
}
function guidedTopProgress(title,meta=''){const progress=guidedEl('guidedAssessmentProgress');if(progress)progress.innerHTML=`<div class="vitasim-guided-count"><span class="vitasim-guided-badge">${guidedEsc(title)}</span>${meta?`<span>${guidedEsc(meta)}</span>`:''}</div>`}
function guidedScrollToTop(){
 requestAnimationFrame(()=>requestAnimationFrame(()=>{
  const modal=document.querySelector('#debriefBackdrop .debrief-modal');
  if(modal)modal.scrollTop=0;
  const content=document.querySelector('#debriefBackdrop .debrief-content');
  if(content)content.scrollTop=0;
  const card=document.getElementById('guidedAssessmentPanel');
  if(card){let parent=card.parentElement;while(parent&&parent!==modal){if(parent.scrollHeight>parent.clientHeight+10)parent.scrollTop=0;parent=parent.parentElement}}
 }));
}
function guidedRenderStepper(total,current,doneSet,labelPrefix='Schritt'){
  const host=guidedEl('guidedAssessmentStepper'); if(!host)return;
  host.innerHTML=Array.from({length:total},(_,i)=>`<button type="button" title="${labelPrefix} ${i+1}" class="${i===current?'current':doneSet.has(i)?'complete':''}" data-guided-jump="${i}">${i+1}</button>`).join('');
  host.querySelectorAll('[data-guided-jump]').forEach(b=>b.addEventListener('click',()=>{guidedIndex=Number(b.dataset.guidedJump)||0;guidedDraft=null;guidedPhase='assessment';guidedRender()}));
}
function guidedLevelButtons(defs,current,attr,compact=false){return defs.map(([v,label])=>`<button type="button" class="guided-level ${v} ${current===v?'active':''} ${compact?'compact':''}" data-${attr}="${v}" aria-pressed="${current===v}">${guidedEsc(label)}</button>`).join('')}
function guidedRenderGuide(){
  guidedTopProgress('Debriefing');
  guidedEl('guidedAssessmentStepper').innerHTML='';
  const list=guidedGuideQuestions();
  guidedEl('guidedAssessmentContent').innerHTML=`<section class="vitasim-guided-card vitasim-guide-focus"><h4>Debriefing</h4><div class="guided-guide-all">${list.map(([,q],i)=>`<div class="guided-guide-card"><span>${i+1}</span><b>${guidedEsc(q)}</b></div>`).join('')}</div><div class="vitasim-guided-nav"><button type="button" class="debrief-btn" id="guidedSkip">Ohne Bewertung abschließen</button><button type="button" class="debrief-btn primary" id="guidedGuideNext">Weiter zur Bewertung</button></div></section>`;
  guidedEl('guidedSkip').onclick=guidedSkipAssessment;
  guidedEl('guidedBack').disabled=guidedIndex===0;
  const nav=guidedEl('guidedFixedNav');nav.replaceChildren(...guidedEl('guidedAssessmentContent').querySelector('.vitasim-guided-nav').querySelectorAll('button'));
  guidedEl('guidedGuideNext').onclick=()=>{guidedPhase='assessment';guidedIndex=0;guidedDraft=null;guidedRender()};
}
function bindSubpointButtons(){
  document.querySelectorAll('.vitasim-guided-sub-buttons [class*="guided-level"]').forEach(btn=>{
    const match=[...btn.attributes].find(a=>/^data-sub-level-/.test(a.name));
    if(!match)return;
    const subId=match.name.replace(/^data-sub-level-/,'');
    btn.addEventListener('click',()=>{guidedDraft.subpoints[subId]={level:match.value};guidedRender()});
  });
}
function guidedRenderAssessment(){
  const steps=guidedSteps(),step=steps[guidedIndex];if(!step)return;
  if(!guidedDraft||guidedDraft.id!==step.id)guidedDraft=guidedNewDraft(step);
  const exam=isRsExam(),max=Math.max(0,Number(step.maxPoints)||0),doneSet=new Set(steps.map((s,i)=>guidedExisting(s).level!=='unrated'?i:null).filter(v=>v!==null));
  guidedTopProgress('');
  guidedRenderStepper(steps.length,guidedIndex,doneSet,'Bewertungsfrage');
  const subs=Array.isArray(step.subpoints)?step.subpoints:[];
  const statusText={full:'Vollständig',partial:'Teilweise',none:'Unvollständig',unrated:'Offen'};
  const subHtml=subs.length?`<div class="vitasim-guided-subwrap"><div class="vitasim-guided-subs compact">${subs.map(sp=>{const current=(guidedDraft.subpoints[sp.id]||{}).level||'unrated';return `<div class="vitasim-guided-sub compact"><div class="guided-sub-title"><b>${guidedEsc(sp.title)}</b><small>${guidedEsc(statusText[current]||'Offen')}</small></div><div class="vitasim-guided-sub-buttons compact">${guidedLevelButtons(GUIDED_SUB_ANSWERS,current,`sub-level-${guidedEsc(sp.id)}`,true)}</div></div>`}).join('')}</div></div>`:'';
  guidedEl('guidedAssessmentContent').innerHTML=`
    <section class="vitasim-guided-card vitasim-guide-focus">
      <div class="guided-card-head simple"><div><h4>${guidedEsc(step.question)}</h4></div>${exam&&step.id!=='diagnosis'?`<div class="guided-points-chip vita-inline-score"><span class="score-caption">Punktevergabe</span><div class="score-controls"><input id="guidedPoints" aria-label="Punkte für diese Bewertungsfrage, maximal ${max}" type="number" min="0" max="${max}" step="1" value="${guidedEsc(guidedDraft.points)}"><span class="score-total">/ ${max}</span></div></div>`:''}</div>
      <div class="vitasim-guided-grid rating-grid colorful">${guidedLevelButtons(GUIDED_MAIN_ANSWERS,guidedDraft.level,'guided-level')}</div>
      ${subHtml}
      <label class="guided-main-comment">Kommentar<textarea id="guidedComment" rows="3" maxlength="600" placeholder="Begründung, Beobachtung, Besonderheiten …">${guidedEsc(guidedDraft.comment||'')}</textarea></label>
      
    </section>
    <div class="vitasim-guided-nav"><button type="button" class="debrief-btn" id="guidedBack">Zurück</button><button type="button" class="debrief-btn" id="guidedSkip">Ohne Bewertung abschließen</button><button type="button" class="debrief-btn primary" id="guidedConfirm">${guidedIndex===steps.length-1?'Bewertung abschließen':'Bestätigen & weiter'}</button></div>`;
  document.querySelectorAll('[data-guided-level]').forEach(btn=>btn.addEventListener('click',()=>{guidedDraft.level=btn.dataset.guidedLevel;guidedDraft.points=guidedDefaultPoints(max,guidedDraft.level);guidedRender()}));
  bindSubpointButtons();
  guidedEl('guidedComment')?.addEventListener('input',e=>guidedDraft.comment=e.target.value.slice(0,600));
  guidedEl('guidedPoints')?.addEventListener('input',e=>guidedDraft.points=e.target.value);
  guidedEl('guidedBack').onclick=()=>{if(guidedIndex>0){guidedIndex--;guidedDraft=null;guidedRender();guidedScrollToTop()}};
  guidedEl('guidedConfirm').onclick=guidedConfirm;
  guidedEl('guidedSkip').onclick=guidedSkipAssessment;
  guidedEl('guidedBack').disabled=guidedIndex===0;
  const nav=guidedEl('guidedFixedNav');nav.replaceChildren(...guidedEl('guidedAssessmentContent').querySelector('.vitasim-guided-nav').querySelectorAll('button'));
}
function guidedRenderComplete(){
  const steps=guidedSteps(),remaining=steps.filter(s=>guidedExisting(s).level==='unrated');
  guidedTopProgress('Abschluss');
  guidedEl('guidedAssessmentStepper').innerHTML='';
  guidedEl('guidedAssessmentContent').innerHTML=`<section class="vitasim-guided-card vitasim-guide-focus vitasim-guided-complete"><h4>${remaining.length?'Bewertung prüfen oder abschließen':'Bereit zum Abschließen'}</h4><p>${remaining.length?'Einige Fragen sind noch offen. Du kannst sie jetzt prüfen oder direkt abschließen.':'Die Bewertung ist gespeichert. Du kannst sie noch kontrollieren oder die Abschlussoptionen öffnen.'}</p><div class="vitasim-guided-nav"><button class="debrief-btn" id="guidedReviewAgain">Bewertungen prüfen</button><button class="debrief-btn primary" id="guidedFinish">Abschlussoptionen</button></div></section>`;
  guidedEl('guidedReviewAgain').onclick=()=>{guidedPhase='assessment';guidedIndex=0;guidedDraft=null;guidedRender()};
  guidedEl('guidedFinish').onclick=guidedShowFinish;
}
function guidedRenderChecklistNotice(){
 const sw=document.getElementById('guidedRsRoleSwitch');if(sw)sw.innerHTML='';
 const exam=isRsExam();
 guidedTopProgress('');
 guidedEl('guidedAssessmentStepper').innerHTML='';
 guidedEl('guidedAssessmentContent').innerHTML=`<section class="vitasim-guided-card vitasim-guide-focus"><div class="guided-card-head simple"><div><h4>${exam?'CPR-RS-Prüfung':'CPR-Abschluss'}</h4><p>${exam?'Die Punkte werden direkt in der CPR-Checkliste vergeben. Die separate Punktebeurteilung in der Abschlussrunde entfällt.':'Die CPR-Checkliste wurde während des Trainings dokumentiert. Die separate Prüfungsbewertung entfällt.'}</p></div></div><div class="guided-inline-actions"><button type="button" class="debrief-btn" id="guidedChecklistVitals">Vitalverlauf anzeigen</button><button type="button" class="debrief-btn primary" id="guidedChecklistFinish">Abschlussoptionen</button></div></section>`;
 guidedEl('guidedFixedNav').innerHTML='';
 const toggle=()=>guidedToggleVitals();
 guidedEl('guidedChecklistVitals').onclick=toggle;
 guidedEl('guidedChecklistFinish').onclick=guidedShowFinish;
}
function guidedRender(){const sw=document.getElementById('guidedRsRoleSwitch');if(sw)sw.innerHTML=guidedIsAlgorithmCase()?'':window.VitaSimRsDual.toolbar(debriefData.session);if(guidedBypassQuestions())return guidedRenderChecklistNotice();if(guidedPhase==='summary')return guidedRenderSummary();if(guidedPhase==='guide')return guidedRenderGuide();if(guidedPhase==='complete'){guidedPhase='assessment';guidedIndex=Math.max(0,guidedSteps().length-1);guidedDraft=null;guidedRenderAssessment();guidedShowFinish();return}return guidedRenderAssessment()}
async function guidedConfirm(){
  if(guidedBusy)return;
  const steps=guidedSteps(),step=steps[guidedIndex],lvl=guidedDraft.level,comment=String(guidedDraft.comment||'').slice(0,600);
  
  const max=Math.max(0,Number(step.maxPoints)||0);let points=0;
  if(isRsExam()&&step.id!=='diagnosis'){
    const raw=String(guidedDraft.points).trim();
    if(raw===''||!Number.isFinite(Number(raw))||!Number.isInteger(Number(raw))||Number(raw)<0||Number(raw)>max){vitaNotice(`Bitte eine ganze Punktezahl zwischen 0 und ${max} eintragen.`,true);return}
    points=Number(raw);
  }
  guidedBusy=true;
  const prior=JSON.parse(JSON.stringify(debriefData.session));
  const guided=debriefData.session.guided=debriefData.session.guided||{};
  if(step.id==='diagnosis'){
    guided.diagnosisLevel=lvl;guided.diagnosisComment=comment;
  } else {
    const cleanSub={};
    (Array.isArray(step.subpoints)?step.subpoints:[]).forEach(sp=>{cleanSub[sp.id]={level:['full','partial','none','unrated'].includes(guidedDraft.subpoints?.[sp.id]?.level)?guidedDraft.subpoints[sp.id].level:'unrated'}});
    const currentBank=window.VitaSimRsDual.bank(debriefData.session);
    currentBank[step.id]={...(currentBank[step.id]||{}),level:lvl,points,comment,subpoints:cleanSub};
  }
  try{
    const diagnosis=step.id==='diagnosis';
    const url=diagnosis?'/api/debriefing/session/save':'/api/debriefing/assessment/patch';
    const payload=diagnosis?{...debriefData.session,__preserveAssessments:true}:{kind:'critical',id:step.id,patch:window.VitaSimRsDual.bank(debriefData.session)[step.id],role:window.VitaSimRsDual.role};
    const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    const result=await response.json().catch(()=>({}));
    if(!response.ok||!result.ok)throw Error('Speichern fehlgeschlagen');
    debriefData.session={...debriefData.session,...(result.session||{}),criticalAssessments:{...(debriefData.session.criticalAssessments||{}),...((result.session||{}).criticalAssessments||{})}};
    liveDebriefSession.roleAssessments=debriefData.session.roleAssessments||{};liveDebriefSession.criticalAssessments={...(debriefData.session.criticalAssessments||{})};
    guidedEl('guidedAssessmentStatus').textContent='Bewertung gespeichert.';
    if(guidedIndex<steps.length-1){guidedIndex++;guidedDraft=null;guidedPhase='assessment';guidedRender();guidedScrollToTop()}else{guidedPhase='summary';guidedDraft=null;guidedRenderSummary();guidedScrollToTop()}
  }catch(e){debriefData.session=prior;guidedEl('guidedAssessmentStatus').textContent='⚠ Speichern fehlgeschlagen – bitte erneut versuchen.'}
  finally{guidedBusy=false}
}
function guidedSkipAssessment(){window.vitaSkipRsAssessment=true;guidedEl('guidedFinishOverlay').hidden=false}
function guidedRsPendingRoles(){
 if(!isRsExam()||guidedIsAlgorithmCase())return [];
 const session=debriefData?.session||{};
 const steps=guidedSteps().filter(s=>s.id!=='diagnosis');
 return ['PO','GO'].filter(role=>{
   const bank=window.VitaSimRsDual.bank(session,role);
   return steps.some(step=>!bank[step.id]||!['full','partial','none'].includes(bank[step.id].level));
 });
}
function guidedRsSetRole(role){window.VitaSimRsDual.select(role);guidedPhase='assessment';guidedIndex=0;guidedDraft=null;guidedRender();guidedScrollToTop()}
function guidedRsCanFinish(){const pending=guidedRsPendingRoles();if(!pending.length)return true;
  if(typeof vitaNotice==='function')vitaNotice('Zuerst beide Prüflinge vollständig bewerten: '+pending.join(' und '),true);
  if(guidedEl('guidedFinishOverlay'))guidedHideFinish();
  guidedRsSetRole(pending[0]);return false;
}
function guidedRenderSummary(){
 const steps=guidedSteps(),ass=window.VitaSimRsDual.bank(debriefData.session);const sw=document.getElementById('guidedRsRoleSwitch');if(sw)sw.innerHTML=guidedIsAlgorithmCase()?'':window.VitaSimRsDual.toolbar(debriefData.session);
 const earned=debriefActions().reduce((n,a)=>n+(Number(ass[a.id]?.points)||0),0);
 const status={full:'Ja / vollständig',partial:'Teilweise',none:'Nein',unrated:'Offen'};
 guidedEl('guidedAssessmentStepper').innerHTML='';
 guidedEl('guidedAssessmentContent').innerHTML=`<section class="vitasim-guided-card vitasim-guide-focus"><h4>Zusammenfassung der Bewertung</h4><div class="print-scorebox" style="background:#173f60;color:white;border-radius:12px;padding:18px;margin:14px 0;text-align:center"><b style="font-size:28px;color:white">${earned} / 200 Punkte</b></div><div style="display:grid;gap:9px">${steps.map(step=>{const x=guidedExisting(step);return `<div style="display:flex;justify-content:space-between;gap:14px;padding:12px;border:1px solid #d3e2ec;border-radius:10px;background:#f6fafd"><div><b>${guidedEsc(step.title)}</b><div style="font-size:12px;color:#587187;margin-top:5px">${guidedEsc(status[x.level]||'Offen')}${x.comment?` · ${guidedEsc(x.comment)}`:''}</div></div><strong style="white-space:nowrap">${step.id==='diagnosis'?'—':`${Number(x.points)||0} / ${Number(step.maxPoints)||0}`}</strong></div>`}).join('')}</div></section>`;
 const pending=guidedRsPendingRoles();
 const complete=!isRsExam()||pending.length===0;
 const other=pending.find(x=>x!==window.VitaSimRsDual.role)||pending[0];
 guidedEl('guidedFixedNav').innerHTML='<button type="button" id="guidedSummaryBack" class="debrief-btn">Zurück zur Bewertung</button>'+(complete?'<button type="button" id="guidedSummaryFinish" class="debrief-btn primary">Beide Bewertungen abschließen</button>':'<button type="button" id="guidedSummaryOther" class="debrief-btn primary">'+(other==='GO'?'GO':'PO')+' bewerten ('+pending.join(', ' )+' offen)</button>')+'<button type="button" class="debrief-btn" id="guidedSummarySkip">Ohne Bewertung abschließen</button>';guidedEl('guidedSummarySkip').onclick=guidedSkipAssessment;
 if(!complete){const info=document.createElement('p');info.className='vitasim-guided-warning';info.textContent='Ein gemeinsamer Abschluss ist erst möglich, wenn beide Prüflinge vollständig bewertet sind.';guidedEl('guidedAssessmentContent').append(info);guidedEl('guidedSummaryOther').onclick=()=>guidedRsSetRole(other)}
 guidedEl('guidedSummaryBack').onclick=()=>{guidedPhase='assessment';guidedIndex=steps.length-1;guidedDraft=null;guidedRender()};
 if(complete)guidedEl('guidedSummaryFinish').onclick=guidedShowFinish;
}
function guidedShowFinish(){window.vitaSkipRsAssessment=false;if(!guidedRsCanFinish())return;guidedEl('guidedFinishOverlay').hidden=false}
function guidedHideFinish(){guidedEl('guidedFinishOverlay').hidden=true;/* Skip-Modus bleibt bis zur bewussten Wahl erhalten. */}
function guidedToggleVitals(force){
  const overlay=guidedEl('debriefVitalsOverlay'); if(!overlay)return;
  const open=(typeof force==='boolean')?force:overlay.hidden;
  overlay.hidden=!open;
  document.querySelectorAll('#guidedVitalsToggle').forEach(b=>{b.textContent=open?'Vitalverlauf ausblenden':'Vitalverlauf anzeigen';b.setAttribute('aria-expanded',String(open))});
  if(open){renderDebriefTimeline();const btn=guidedEl('guidedVitalsToggle');setTimeout(()=>{guidedEl('debriefMonitorBtn')?.focus?.();},20);btn?.setAttribute('data-vitals-open','1')}else{guidedEl('guidedVitalsToggle')?.focus?.();guidedEl('guidedVitalsToggle')?.removeAttribute('data-vitals-open')}
}
function guidedNavigate(delta){if(guidedBypassQuestions())return;if(isTrainingRound()){const next=trainingRoundIndex+delta;if(next>=0&&next<TRAINING_ROUND_QUESTIONS.length){trainingRoundIndex=next;trainingRoundRender()}else if(next===TRAINING_ROUND_QUESTIONS.length){finishDebriefFromOverlay()}return}if(guidedUsesChecklistScore())return;if(guidedBusy||guidedEl('guidedAssessmentPanel')?.hidden||guidedPhase!=='assessment')return;if(delta>0)guidedConfirm();else if(delta<0&&guidedIndex>0){guidedIndex--;guidedDraft=null;guidedRender();guidedScrollToTop()}else if(delta<0){guidedIndex=0;guidedRender()}}
(function(){let start=null;document.addEventListener('pointerdown',e=>{if(!e.target.closest('#guidedAssessmentPanel')||e.target.closest('textarea,input,button,select'))return;start={id:e.pointerId,x:e.clientX,y:e.clientY}},{passive:true});document.addEventListener('pointerup',e=>{if(!start||start.id!==e.pointerId)return;const dx=e.clientX-start.x,dy=e.clientY-start.y;start=null;if(Math.abs(dx)>85&&Math.abs(dx)>Math.abs(dy)*1.5)guidedNavigate(dx<0?1:-1)},{passive:true});document.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key)||!guidedEl('debriefBackdrop')||guidedEl('debriefBackdrop').hidden||!e.target.closest('#guidedAssessmentPanel')||e.target.closest('textarea,input,button,select'))return;e.preventDefault();guidedNavigate(e.key==='ArrowRight'?1:-1)})})();

(function(){
  document.addEventListener('keydown',e=>{
    const overlay=guidedEl('debriefVitalsOverlay');
    if(e.key==='Escape'&&overlay&&!overlay.hidden){e.preventDefault();guidedToggleVitals(false)}
  });
})();

async function quickObserve(){return}
