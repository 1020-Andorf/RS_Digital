"use strict";
window.VitaSimRsDual=(function(){let role='PO';
 function isExam(s){return String(s?.exercisePurpose||'').includes('RS-Prüfung')}
 function bank(s,r=role){if(!s)return {};if(!isExam(s))return s.criticalAssessments||(s.criticalAssessments={});if(r==='GO')return (s.roleAssessments||(s.roleAssessments={})).GO||((s.roleAssessments).GO={});return (s.roleAssessments||(s.roleAssessments={})).PO||((s.roleAssessments).PO=s.criticalAssessments||{});}
 function select(r){if(r!=='PO'&&r!=='GO')return;role=r;window.dispatchEvent(new Event('vitasim-rs-role'))}
 function name(s,r){const i=(s?.traineeRoles||[]).findIndex(x=>x===r);return i>=0&&s.trainees?.[i]?s.trainees[i]:(r==='PO'?'Patientenorientiert':'Geräteorientiert')}
 function toolbar(s){if(!isExam(s))return '';return `<div class="rs-role-toolbar" role="group" aria-label="Prüfling auswählen"><button type="button" aria-pressed="${role==='PO'}" class="${role==='PO'?'active':''}" onclick="VitaSimRsDual.select('PO')"><span class="rs-role-initial">PO</span><span class="rs-role-label">${escapeHtmlRole(name(s,'PO'))}</span></button><button type="button" aria-pressed="${role==='GO'}" class="${role==='GO'?'active':''}" onclick="VitaSimRsDual.select('GO')"><span class="rs-role-initial">GO</span><span class="rs-role-label">${escapeHtmlRole(name(s,'GO'))}</span></button></div>`}
 function escapeHtmlRole(x){return String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
 return {get role(){return role},select,bank,name,toolbar,isExam};})();
window.addEventListener('vitasim-rs-role',()=>{
 if(typeof renderLiveCritical==='function'){liveCriticalRenderSignature='';renderLiveCritical(true)}
 if(typeof renderCriticalActions==='function')renderCriticalActions();
 if(typeof guidedRender==='function'&&document.getElementById('guidedAssessmentPanel')&&!document.getElementById('guidedAssessmentPanel').hidden){guidedDraft=null;guidedRender()}
});
