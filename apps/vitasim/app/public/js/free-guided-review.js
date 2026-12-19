"use strict";
/* Free simulation: same post-run guided assessment catalogue and rating semantics. */
(()=>{
 const $=id=>document.getElementById(id), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const guide=window.VitaSimTrainingRound.questions;
 let session={},catalog={actions:[]},items=[],step=-1,returnTarget='/',busy=false,printReturn=false,elapsed=0,drafts={};
 let freeQuestionIndex=0;
 const answers=[['full','Ja'],['partial','Teilweise'],['none','Nein'],['unrated','Offen']], subs=[['full','Vollständig'],['partial','Teilweise'],['none','Unvollständig'],['unrated','Offen']];
 const levels={full:'Vollständig',partial:'Teilweise',none:'Unvollständig',unrated:'Offen'};
 const questionMap={'tra-safety':'Wurden Eigenschutz, 3S und Patientensicherheit eingehalten?','tra-crm':'Waren Kommunikation und Teamarbeit angemessen?','tra-first':'Wurden lebensbedrohliche Probleme rechtzeitig erkannt und behandelt?','tra-abcd':'Wurde das ABCD-Schema vollständig und korrekt durchgeführt?','tra-e':'Wurden E, die Anamnese und relevante Befunde erhoben?','tra-apparative':'Wurden Monitoring und zusätzliche Untersuchungen sinnvoll eingesetzt?','tra-ten':'Wurden Prioritäten und nächste Schritte im Team abgestimmt?','tra-equipment':'Wurden Geräte sicher und richtig eingesetzt?','tra-transfer':'Waren Lagerung, Wärmeerhalt und Übergabe angemessen?','tra-reeval':'Wurden Verlauf, Re-Evaluation und Transportentscheidung richtig beurteilt?'};
 function fields(opts,selected,attr){return opts.map(([v,label])=>`<button type="button" class="fg-choice ${v} ${selected===v?'selected':''}" ${attr}="${v}">${label}</button>`).join('')}
 function score(n,l){return l==='full'?n:l==='partial'?Math.round(n*.5):0}
 async function load(){session=await fetch('/api/debriefing/session',{cache:'no-store'}).then(r=>r.json());catalog=await fetch('/api/assessment-catalog',{cache:'no-store'}).then(r=>r.json()).catch(()=>({actions:[]}));session.criticalAssessments=session.criticalAssessments||{};session.guided=session.guided||{};items=[{id:'diagnosis',title:'Verdachtsdiagnose',question:'War die Verdachtsdiagnose richtig und nachvollziehbar?',subpoints:[],maxPoints:0},...window.VitaSimAssessment.actionsFor('trauma',session.criticalScheme,catalog).map(a=>({...a,question:questionMap[a.id]||`Wurde „${a.title}“ angemessen durchgeführt?`}))]}
 function existing(a){if(drafts[a.id])return drafts[a.id];return a.id==='diagnosis'?{level:session.guided.diagnosisLevel||'unrated',comment:session.guided.diagnosisComment||'',points:0,subpoints:{}}:(session.criticalAssessments[a.id]||{level:'unrated',points:0,comment:'',subpoints:{}})}
 function renderFreeQuestions(){
  const body=$('freeReviewBody');if(!body)return;
  const header=$('freeReviewStage');if(header)header.textContent='Geführte Abschlussrunde';
  const q=guide[freeQuestionIndex];
  body.innerHTML=`<div class="vitasim-guided-stepper" id="freeReviewStepper">${window.VitaSimTrainingRound.stepper(guide,freeQuestionIndex)}</div>${window.VitaSimTrainingRound.card(q,freeQuestionIndex,guide.length)}<div class="vitasim-guided-nav" id="freeReviewNav">${window.VitaSimTrainingRound.nav(freeQuestionIndex,guide.length,{back:'fgBack',skip:'fgSkipRound',next:'fgNext'})}</div>`;
  body.querySelectorAll('[data-round-index]').forEach(b=>b.onclick=()=>{freeQuestionIndex=Number(b.dataset.roundIndex);renderFreeQuestions()});
  $('fgSkipRound').onclick=()=>{if(confirm('Geführte Abschlussrunde überspringen und Fall abschließen?'))location.href=returnTarget};
  $('fgBack').onclick=()=>{if(freeQuestionIndex>0){freeQuestionIndex--;renderFreeQuestions()}};
  $('fgNext').onclick=()=>{if(freeQuestionIndex<guide.length-1){freeQuestionIndex++;renderFreeQuestions()}else location.href=returnTarget};
 }

 function showFreeOptions(){
  const overlay=$('freeReviewFinish');overlay.hidden=false;
  const title=$('freeFinishTitle');if(title)title.textContent='Training abschließen';
  const print=$('fgFinishPrint');if(print)print.hidden=true;
  const back=$('fgFinishBack');if(back){back.textContent='← Zur Abschlussrunde zurück';back.onclick=()=>overlay.hidden=true}
  const end=$('fgFinishEnd');if(end)end.onclick=()=>location.href=returnTarget;
 }
 function render(){const body=$('freeReviewBody');if(!body)return;const header=$('freeReviewStage');header.textContent=step<0?'Debriefing':`Bewertung ${step+1} / ${items.length}`;
 if(step<0){body.innerHTML=`<div class="fg-card"><h3>Debriefing</h3><div class="fg-guide">${guide.map((q,i)=>`<div class="fg-guide-item"><span>${i+1}</span><b>${esc(q)}</b></div>`).join('')}</div><div class="fg-nav"><button type="button" id="fgSkip">Ohne Bewertung abschließen</button><button type="button" class="fg-main" id="fgNext">Weiter zur Bewertung</button></div></div>`;$('fgSkip').onclick=showOptions;$('fgNext').onclick=()=>{step=0;render()};return}
 const a=items[step],x=drafts[a.id]=existing(a),exam=session.exercisePurpose==='RS-Prüfung',max=Number(a.maxPoints)||0;
 body.innerHTML=`<div class="fg-steps">${items.map((it,i)=>`<button class="${i===step?'here':''}" data-go="${i}">${i+1}</button>`).join('')}</div><div class="fg-card"><h3>${esc(a.question)}</h3><div class="fg-choices">${fields(answers,x.level,'data-main')}</div>${(a.subpoints||[]).length?`<div class="fg-subs">${a.subpoints.map(sp=>{const level=x.subpoints?.[sp.id]?.level||'unrated';return `<div class="fg-sub"><b>${esc(sp.title)}</b><div>${fields(subs,level,`data-sub="${esc(sp.id)}" data-level`)}</div></div>`}).join('')}</div>`:''}<label class="fg-comment">Kommentar<textarea id="fgComment" rows="3" placeholder="Begründung, Beobachtung, Besonderheiten …">${esc(x.comment||'')}</textarea></label>${exam&&a.id!=='diagnosis'?`<label class="fg-score">Punkte (max. ${max}) <input id="fgPoints" type="number" min="0" max="${max}" value="${x.points||0}"></label>`:''}<div class="fg-nav"><button type="button" id="fgBack">Zurück</button><button type="button" id="fgSkip">Ohne Bewertung abschließen</button><button type="button" class="fg-main" id="fgNext">${step===items.length-1?'Bewertung abschließen':'Bestätigen & weiter'}</button></div></div>`;
 body.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{step=Number(b.dataset.go);render()});
 body.querySelectorAll('[data-main]').forEach(b=>b.onclick=()=>{const l=b.dataset.main;x.level=l;x.points=score(max,l);render()});
 body.querySelectorAll('[data-level]').forEach(b=>b.onclick=()=>{x.subpoints=x.subpoints||{};x.subpoints[b.dataset.sub]={...(x.subpoints[b.dataset.sub]||{}),level:b.dataset.level};render()});
 $('fgComment').oninput=e=>x.comment=e.target.value.slice(0,600);
 const points=$('fgPoints');if(points)points.oninput=e=>x.points=e.target.value;
 $('fgBack').onclick=()=>{step--;render()};$('fgSkip').onclick=showOptions;$('fgNext').onclick=()=>saveNext(a,x,max);
 }
 async function saveNext(a,x,max){if(busy)return;busy=true;const btn=$('fgNext');if(btn)btn.disabled=true;try{
  if(a.id==='diagnosis'){session.guided.diagnosisLevel=x.level;session.guided.diagnosisComment=x.comment||''}
  else{const v=Number(x.points)||0;if(session.exercisePurpose==='RS-Prüfung'&&(!Number.isInteger(v)||v<0||v>max))throw Error('Ungültige Punkte.');session.criticalAssessments[a.id]={...x,points:session.exercisePurpose==='RS-Prüfung'?v:0};}
  const r=await fetch('/api/debriefing/session/save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...session,__preserveAssessments:true})});const out=await r.json();if(!r.ok||out.ok===false)throw Error(out.error||'Speichern fehlgeschlagen');session={...session,...(out.session||{})};
  if(step===items.length-1)showOptions();else{step++;render()}
 }catch(e){$('fgStatus').textContent=e.message}finally{busy=false;if(btn)btn.disabled=false}}
 function showOptions(){const overlay=$('freeReviewFinish');overlay.hidden=false;overlay.querySelector('#fgFinishBack').onclick=()=>overlay.hidden=true;overlay.querySelector('#fgFinishPrint').onclick=()=>{overlay.hidden=true;printReturn=true;printReport()};overlay.querySelector('#fgFinishEnd').onclick=()=>location.href=returnTarget}
 function printReport(){
  const exam=session.exercisePurpose==='RS-Prüfung',max=items.slice(1).reduce((a,x)=>a+(Number(x.maxPoints)||0),0),got=items.slice(1).reduce((a,x)=>a+(Number(existing(x).points)||0),0);
  const cards=items.slice(1).map((a,i)=>{const x=existing(a),subs=(a.subpoints||[]).map(sp=>`<div class="fg-print-sub"><b>${esc(sp.title)}</b><span>${levels[x.subpoints?.[sp.id]?.level]||'Offen'}</span></div>`).join('');return `<article class="fg-print-card"><div class="fg-print-title"><strong>${i+1}. ${esc(a.title)}</strong><span class="fg-print-tag ${esc(x.level||'unrated')}">${levels[x.level]||'Offen'}</span>${exam?`<b>${Number(x.points)||0} / ${Number(a.maxPoints)||0} P</b>`:''}</div>${x.comment?`<p><b>Kommentar:</b> ${esc(x.comment)}</p>`:''}<div class="fg-print-subs">${subs}</div></article>`}).join('');
  const diagnosis=existing(items[0]);$('freeReviewPrint').innerHTML=`<header class="fg-print-head"><h1>Bewertungsbericht</h1><p>VitaSim · Freie Simulation</p></header><div class="fg-print-meta"><b>Dauer: ${Math.floor(elapsed/60)}:${String(elapsed%60).padStart(2,'0')}</b>${exam?`<b>${got} / ${max||200} Punkte</b>`:''}</div><section class="fg-print-card"><h2>Verdachtsdiagnose</h2><b>${levels[diagnosis.level]||'Offen'}</b>${diagnosis.comment?`<p>${esc(diagnosis.comment)}</p>`:''}</section><section><h2>Bewertung</h2>${cards}</section><section class="fg-print-sign"><h2>Prüfungsentscheidung / Bemerkungen</h2><div class="fg-print-lines"></div><p>Datum / Unterschrift Ausbilder:in _____________________</p></section>`;window.print();}
 window.addEventListener('afterprint',()=>{if(printReturn){printReturn=false;showOptions()}});
 window.freeGuidedReview={async open(target,seconds){returnTarget=target||'/';elapsed=Math.round(Number(seconds)||0);$('freeReviewOverlay').hidden=false;$('finalDocOverlay').hidden=true;$('freeReviewFinish').hidden=true;freeQuestionIndex=0;renderFreeQuestions()}};
})();
