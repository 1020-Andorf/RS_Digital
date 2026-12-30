
function vitaNotice(message,isError=false){
 let box=document.getElementById('vitaNotice');
 if(!box){box=document.createElement('div');box.id='vitaNotice';box.setAttribute('role','status');box.setAttribute('aria-live','polite');document.body.appendChild(box)}
 box.textContent=String(message||'');box.className=isError?'vita-notice error':'vita-notice';box.hidden=false;
 clearTimeout(window.__vitaNoticeTimer);window.__vitaNoticeTimer=setTimeout(()=>{box.hidden=true},5000);
}


/* ---- extracted from remote.html ---- */

let GROUPS=[];
const VITAL_LABELS={hr:'HF',spo2:'SpO₂',rr:'AF',bp:'RR',temp:'Temp',etco2:'EtCO₂',glucose:'BZ',ecg:'EKG'};
const RHYTHM_LABELS={sinus:'Sinusrhythmus',svt:'SVT',vt:'VT',vf:'Kammerflimmern',asystole:'Asystolie',stemi:'STEMI',bigeminy:'Bigeminus',torsades:'Torsaden',av1:'AV-Block I°',av2mobitz1:'AV-Block II° Wenckebach',av2mobitz2:'AV-Block II° Mobitz II',av3:'AV-Block III°'};

let remoteInstructorRole=(new URLSearchParams(location.search).get('role')==='evaluation'?'instructor-evaluation':'instructor-combined');
function normalizeInstructorRole(roles){const r=(Array.isArray(roles)?roles:[]).find(x=>String(x).startsWith('instructor-'));return r||remoteInstructorRole}
function applyRemoteInstructorRole(role){remoteInstructorRole=role||'instructor-combined';document.body.classList.remove('role-combined','role-control','role-evaluation');const cls=remoteInstructorRole==='instructor-control'?'role-control':remoteInstructorRole==='instructor-evaluation'?'role-evaluation':'role-combined';document.body.classList.add(cls);const badge=document.getElementById('remoteRoleBadge');if(badge)badge.textContent=remoteInstructorRole==='instructor-control'?'Steuerung':remoteInstructorRole==='instructor-evaluation'?'Bewertung':'Steuerung + Bewertung';const waiting=document.getElementById('remoteRoleWaiting');if(waiting)waiting.hidden=!(remoteInstructorRole==='instructor-evaluation'&&!state.running)}
window.addEventListener('vitasim-device-state',e=>{const before=remoteInstructorRole;applyRemoteInstructorRole(normalizeInstructorRole(e.detail?.device?.roles));if(before!==remoteInstructorRole&&remoteInstructorRole!=='instructor-control')loadAssessmentSession().catch(()=>{})});
const RemoteModel=window.VitaSimRemote;
let state=RemoteModel.state.server.get(),extras=RemoteModel.state.extras.get(),draft={group:null,label:'',rating:''},openDocGroup=-1,docBusy=false,presets=[],selectedPreset=RemoteModel.state.selectedPreset.get(),caseImageIndex=0,lastCardsSignature='',lastDocSignature='',casePresentationPrepared=false,remoteWasRunning=false;
let liveDebriefSession=RemoteModel.state.assessment.get(),liveCriticalOpen=true,liveCriticalRenderSignature='',liveAssessmentCatalog={actions:[]},openCriticalDetails='';
let remoteDashboardSignature='',remoteRecordingAnalysis={events:[]},remoteDeviceSummary={browser:[],simulation:[],audio:[]},remoteDashboardLoading=false;
let remoteActiveImageIndex=-1,remoteVitalFeedbackTimer=null;
function replaceRemoteState(next){state=RemoteModel.actions.replaceServerState(next);return state}
function patchRemoteState(partial){state=RemoteModel.actions.patchServerState(partial);return state}
function replaceRemoteExtras(next){extras=RemoteModel.actions.replaceExtras(next);return extras}
function replaceRemoteAssessment(next){liveDebriefSession=RemoteModel.actions.replaceAssessment(next);return liveDebriefSession}
function replaceSelectedPreset(next){selectedPreset=RemoteModel.actions.selectPreset(next);return selectedPreset}
function patchRemoteUi(partial){return RemoteModel.actions.patchUi(partial)}
const DEBRIEF_GUIDE=[['feelings','Wie ist es euch gegangen?'],['positives','Was war gut?'],['challenges','Was war schwierig oder verbesserungswürdig?'],['clinical','Wie war euer klinisches Vorgehen und die Priorisierung?'],['crm','Wie haben Kommunikation und Teamarbeit funktioniert?'],['takeaway','Was nehmt ihr für den nächsten Einsatz / Durchlauf mit?']];
function criticalTemplateType(){return 'trauma'}
function criticalActions(){return window.VitaSimAssessment?.actionsFor('trauma',liveDebriefSession.criticalScheme,liveAssessmentCatalog)||[]}
async function loadAssessmentSession(){try{const [session,catalog]=await Promise.all([fetch('/api/debriefing/session',{cache:'no-store'}).then(r=>r.json()),fetch('/api/assessment-catalog',{cache:'no-store'}).then(r=>r.json()).catch(()=>({actions:[]}))]);replaceRemoteAssessment(session);liveAssessmentCatalog=catalog||{actions:[]};liveDebriefSession.criticalAssessments=liveDebriefSession.criticalAssessments||{};Object.values(liveDebriefSession.criticalAssessments).forEach(a=>{if(a&&a.level==='mostly')a.level='partial'});liveDebriefSession.criticalMarkers=liveDebriefSession.criticalMarkers||{};liveDebriefSession.criticalScheme=liveDebriefSession.criticalScheme||{};liveDebriefSession.criticalTemplate='trauma';liveDebriefSession.algorithmAssessments=liveDebriefSession.algorithmAssessments||{};if(!liveDebriefSession.exercisePurpose)liveDebriefSession.exercisePurpose=sessionStorage.getItem('vitasimExercisePurpose')||'';liveCriticalRenderSignature='';renderLiveCritical(true)}catch(e){console.warn('Bewertungssession',e)}}
async function saveAssessmentSession(){try{liveDebriefSession.criticalTemplate='trauma';liveDebriefSession.algorithmAssessments=liveDebriefSession.algorithmAssessments||{};if(!liveDebriefSession.exercisePurpose)liveDebriefSession.exercisePurpose=sessionStorage.getItem('vitasimExercisePurpose')||'';const payload={...liveDebriefSession,__preserveAssessments:true};const r=await fetch('/api/debriefing/session/save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});const out=await r.json().catch(()=>null);if(out?.session){replaceRemoteAssessment(out.session);liveCriticalRenderSignature='';renderLiveCritical(true)}}catch(e){console.warn('Bewertung konnte nicht gespeichert werden',e)}}
async function patchAssessmentEntry(kind,id,patch){try{const r=await fetch('/api/debriefing/assessment/patch',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind,id,patch,role:window.VitaSimRsDual?.role||'PO'})});const out=await r.json().catch(()=>({}));if(!r.ok||!out.ok)throw new Error(out.error||'Bewertung konnte nicht gespeichert werden.');if(out.session){if(kind!=='algorithm')replaceRemoteAssessment(out.session);liveCriticalRenderSignature=''}return out.session}catch(e){console.warn('Bewertung konnte nicht gespeichert werden',e);throw e}}
function toggleLiveCritical(){liveCriticalOpen=true;const b=document.getElementById('liveCriticalBody');if(b)b.hidden=false;renderLiveCritical()}
async function changeCriticalTemplate(){liveDebriefSession.criticalTemplate='trauma';await saveAssessmentSession();renderLiveCritical()}
async function cycleCriticalRating(id){
  const acts=criticalActions(),a=acts.find(x=>x.id===id);if(!a)return;
  const ass=window.VitaSimRsDual.bank(liveDebriefSession);
  const cur=ass[id]||{level:'unrated',points:0,comment:''};
  const next=cur.level==='full'?'partial':cur.level==='partial'?'none':cur.level==='none'?'unrated':'full';
  ass[id]={...cur,level:next,points:Number(cur.points)||0};
  liveCriticalRenderSignature='';renderLiveCritical(true);
  await patchAssessmentEntry('critical',id,{level:next,points:Number(cur.points)||0});renderLiveCritical(true);
}
function toggleCriticalDetails(id){openCriticalDetails=openCriticalDetails===id?'':id;liveCriticalRenderSignature='';renderLiveCritical(true)}
function criticalSubState(id,sid){return window.VitaSimRsDual.bank(liveDebriefSession)?.[id]?.subpoints?.[sid]||{level:'unrated',comment:''}}
async function cycleCriticalSubpoint(id,sid){const ass=window.VitaSimRsDual.bank(liveDebriefSession);const row=ass[id]=ass[id]||{level:'unrated',points:0,comment:'',subpoints:{}};row.subpoints=row.subpoints||{};const cur=row.subpoints[sid]||{level:'unrated',comment:''};const next=cur.level==='full'?'partial':cur.level==='partial'?'none':cur.level==='none'?'unrated':'full';row.subpoints[sid]={...cur,level:next};liveCriticalRenderSignature='';renderLiveCritical(true);await patchAssessmentEntry('critical',id,{subpoints:row.subpoints});renderLiveCritical(true)}
function setCriticalSubComment(id,sid,value){const ass=window.VitaSimRsDual.bank(liveDebriefSession);const row=ass[id]=ass[id]||{level:'unrated',points:0,comment:'',subpoints:{}};row.subpoints=row.subpoints||{};row.subpoints[sid]={...(row.subpoints[sid]||{level:'unrated'}),comment:String(value||'').slice(0,600)};clearTimeout(window.__subCritSave);window.__subCritSave=setTimeout(()=>patchAssessmentEntry('critical',id,{subpoints:row.subpoints}).then(()=>renderLiveCritical(true)).catch(()=>{}),350)}
let criticalSubModalActionId='',criticalSubModalDraft={};
function ensureCriticalSubModal(){let el=document.getElementById('criticalSubModalBackdrop');if(el)return el;el=document.createElement('div');el.id='criticalSubModalBackdrop';el.className='critical-submodal-backdrop';el.hidden=true;el.innerHTML=`<section class="critical-submodal" role="dialog" aria-modal="true"><div class="critical-submodal-head"><div><h3 id="criticalSubModalTitle">Unterpunkte</h3><p>Unterpunkte bewerten und optional kommentieren.</p></div><button type="button" class="critical-submodal-close" onclick="closeCriticalSubModal(false)">×</button></div><div id="criticalSubModalBody" class="critical-submodal-body"></div><div class="critical-submodal-foot"><button type="button" class="critical-submodal-save" onclick="closeCriticalSubModal(true)">Bewertung übernehmen</button></div></section>`;document.body.appendChild(el);el.addEventListener('click',e=>{if(e.target===el)closeCriticalSubModal(false)});return el}
function openCriticalSubModal(id){const act=criticalActions().find(a=>a.id===id);if(!act)return;criticalSubModalActionId=id;criticalSubModalDraft=JSON.parse(JSON.stringify(window.VitaSimRsDual.bank(liveDebriefSession)?.[id]?.subpoints||{}));const el=ensureCriticalSubModal(),body=document.getElementById('criticalSubModalBody'),title=document.getElementById('criticalSubModalTitle');title.textContent=act.title;const labels={unrated:'ANTIPPEN',full:'VOLLSTÄNDIG',partial:'TEILWEISE',none:'UNVOLLSTÄNDIG'};body.innerHTML=(act.subpoints||[]).map(sp=>{const x=criticalSubModalDraft[sp.id]||{level:'unrated',comment:''},level=x.level||'unrated';return `<div class="critical-submodal-row"><button type="button" class="critical-submodal-rate ${level}" data-subrate="${esc(sp.id)}"><b>${esc(sp.title)}</b><span>${labels[level]}</span></button><textarea data-subcomment="${esc(sp.id)}" placeholder="Kommentar / Beobachtung …">${esc(x.comment||'')}</textarea></div>`}).join('');body.querySelectorAll('[data-subrate]').forEach(btn=>btn.addEventListener('click',()=>{const sid=btn.dataset.subrate,cur=criticalSubModalDraft[sid]||{level:'unrated',comment:''},next=cur.level==='full'?'partial':cur.level==='partial'?'none':cur.level==='none'?'unrated':'full';criticalSubModalDraft[sid]={...cur,level:next};btn.className='critical-submodal-rate '+next;btn.querySelector('span').textContent=labels[next]}));body.querySelectorAll('[data-subcomment]').forEach(t=>t.addEventListener('input',()=>{const sid=t.dataset.subcomment,cur=criticalSubModalDraft[sid]||{level:'unrated',comment:''};criticalSubModalDraft[sid]={...cur,comment:t.value.slice(0,600)}}));el.hidden=false;document.body.style.overflow='hidden'}
async function closeCriticalSubModal(save){const el=document.getElementById('criticalSubModalBackdrop');if(!el)return;if(save&&criticalSubModalActionId){const ass=window.VitaSimRsDual.bank(liveDebriefSession),row=ass[criticalSubModalActionId]=ass[criticalSubModalActionId]||{level:'unrated',points:0,comment:'',subpoints:{}};row.subpoints=criticalSubModalDraft;await patchAssessmentEntry('critical',criticalSubModalActionId,{subpoints:criticalSubModalDraft});liveCriticalRenderSignature='';renderLiveCritical(true)}el.hidden=true;criticalSubModalActionId='';criticalSubModalDraft={};document.body.style.overflow=''}
function renderLiveCritical(force=false){
  const list=document.getElementById('liveCriticalList');if(!list)return;const sw=document.getElementById('liveRsRoleSwitch');if(sw)sw.innerHTML=window.VitaSimRsDual.toolbar(liveDebriefSession);
  const acts=criticalActions(),ass=window.VitaSimRsDual.bank(liveDebriefSession);
  const sig=JSON.stringify([acts.map(a=>[a.id,a.title,a.category,(a.subpoints||[]).map(x=>[x.id,x.title])]),acts.map(a=>[a.id,ass[a.id]?.level||'unrated',(a.subpoints||[]).map(sp=>[sp.id,ass[a.id]?.subpoints?.[sp.id]?.level||'unrated'])]),openCriticalDetails]);
  if(!force&&sig===liveCriticalRenderSignature)return;liveCriticalRenderSignature=sig;
  const n=acts.filter(a=>ass[a.id]?.level&&ass[a.id].level!=='unrated').length;
  const count=document.getElementById('liveCriticalCount'),body=document.getElementById('liveCriticalBody');if(count)count.textContent=n+' bewertet';if(body)body.hidden=false;
  const labels={full:'VOLLSTÄNDIG',partial:'TEILWEISE',none:'UNVOLLSTÄNDIG',unrated:'ANTIPPEN'};
  list.innerHTML=acts.map(a=>{const level=ass[a.id]?.level||'unrated',subs=Array.isArray(a.subpoints)?a.subpoints:[],open=openCriticalDetails===a.id;const doneCount=subs.filter(sp=>{const st=criticalSubState(a.id,sp.id);return (st.level&&st.level!=='unrated')||String(st.comment||'').trim()}).length;const subHtml=subs.length?`<button type="button" class="critical-detail-toggle" onclick="event.stopPropagation();openCriticalSubModal('${esc(a.id)}')"><span><b>Unterpunkte öffnen</b></span><i>›</i></button>`:'';return `<div class="remote-critical-wrap"><button type="button" data-critical-id="${esc(a.id)}" class="remote-critical-item ${level}"><span class="critical-live-text"><b>${esc(a.title)}</b></span><span class="marker-state">${labels[level]||'ANTIPPEN'}</span></button>${subHtml}</div>`}).join('');
}
document.addEventListener('click',e=>{const btn=e.target.closest?.('[data-critical-id]');if(!btn)return;e.preventDefault();e.stopPropagation();cycleCriticalRating(btn.dataset.criticalId)});

const fmt=t=>{t=Math.max(0,Math.round(Number(t)||0));return String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0')};
const esc=window.VitaSimCore.escapeHtml;
function vitalOn(key){const m=state.monitorModules||{};return key==='hr'?!!m.hr:key==='spo2'?!!m.spo2:key==='rr'?!!m.resp:key==='bp'?!!m.nibp:key==='temp'?!!m.temp:key==='etco2'?!!m.etco2:key==='glucose'?!!m.glucose:key==='ecg'?!!(m.ecgWave||m.ecg4Lead||m.ecg12Lead):false}
function vitalPatch(key,on){if(key==='spo2')return {spo2:on,plethWave:on};if(key==='rr')return {resp:on,respWave:on};if(key==='etco2')return {etco2:on,capnoWave:on};if(key==='bp')return {nibp:on};if(key==='ecg')return {ecgWave:on,ecg4Lead:on,ecg12Lead:false};return {[key]:on}}
async function toggleVital(key,on){patchRemoteState({monitorModules:{...(state.monitorModules||{}),...vitalPatch(key,on)}});syncVitalPickerFromState();applyVitalVisibility();try{await fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({monitorModules:vitalPatch(key,on)})})}catch(e){console.warn(e)}}
async function remoteCommitVital(key,val){let num=Number(val);if(!Number.isFinite(num))return;const limits={hr:[0,300],spo2:[0,100],rr:[0,100],systolic:[0,300],diastolic:[0,200],temp:[20,45],etco2:[0,20],glucose:[0,1000]};const lim=limits[key];if(lim)num=Math.max(lim[0],Math.min(lim[1],num));if(key==='systolic'||key==='diastolic')num=Math.round(num/5)*5;const seconds=Math.max(0,Number(document.getElementById('remoteGradientSeconds')?.value||0));try{if(seconds>0){await fetch('/api/transition',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key,target:num,seconds})});}else{patchRemoteState({[key]:num});const r=await fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({[key]:num})});if(r.ok)replaceRemoteState(await r.json())}}catch(e){console.warn(e)}render()}
function renderVitalPicker(){vitalChecks.innerHTML=Object.entries(VITAL_LABELS).map(([key])=>`<input type="checkbox" data-vital-toggle="${key}" hidden>`).join('');vitalChecks.querySelectorAll('[data-vital-toggle]').forEach(cb=>cb.addEventListener('change',()=>toggleVital(cb.dataset.vitalToggle,cb.checked)));syncVitalPickerFromState();applyVitalVisibility()}
function syncVitalPickerFromState(){vitalChecks?.querySelectorAll('[data-vital-toggle]').forEach(cb=>cb.checked=vitalOn(cb.dataset.vitalToggle))}
function applyVitalVisibility(){document.querySelectorAll('[data-vital]').forEach(el=>{const on=vitalOn(el.dataset.vital);el.hidden=false;el.classList.toggle('vital-inactive',!on);el.setAttribute('aria-pressed',on?'true':'false');const btn=el.querySelector('.vital-enable');if(btn){btn.textContent=on?'Ausblenden':'Einblenden';btn.setAttribute('aria-pressed',on?'true':'false');btn.setAttribute('aria-label',on?'Am Monitor sichtbar – antippen zum Ausblenden':'Am Monitor ausgeblendet – antippen zum Einblenden')}});syncRemoteValueEditor()}
let remoteVitalDraft={key:'hr',primary:'',secondary:'',dirty:false};
function readRemoteVitalCurrent(key){const map={hr:Math.round(state.hr||0),spo2:Math.round(state.spo2||0),rr:Math.round(state.rr||0),temp:Number(state.temp||0).toFixed(1),etco2:Number(state.etco2||0).toFixed(1),glucose:Math.round(state.glucose||0)};return key==='bp'?{primary:String(Math.round(state.systolic||0)),secondary:String(Math.round(state.diastolic||0))}:{primary:String(map[key]??''),secondary:''}}
function setRemoteVitalDraft(which,value){remoteVitalDraft.dirty=true;if(which==='primary')remoteVitalDraft.primary=String(value??'');else remoteVitalDraft.secondary=String(value??'')}
function changeRemoteVitalKey(){const key=document.getElementById('remoteValueKey')?.value||'hr';remoteVitalDraft={key,primary:'',secondary:'',dirty:false};syncRemoteValueEditor(true)}
function syncRemoteValueEditor(force=false){const keyEl=document.getElementById('remoteValueKey'),v1=document.getElementById('remoteValuePrimary'),v2=document.getElementById('remoteValueSecondary');if(!keyEl||!v1||!v2)return;const key=keyEl.value||'hr';if(remoteVitalDraft.key!==key){remoteVitalDraft={key,primary:'',secondary:'',dirty:false}}const isBp=key==='bp';v2.disabled=!isBp;v2.placeholder=isBp?'dia':'nur RR';if(force||!remoteVitalDraft.dirty){const cur=readRemoteVitalCurrent(key);remoteVitalDraft.primary=cur.primary;remoteVitalDraft.secondary=cur.secondary;if(document.activeElement!==v1)v1.value=cur.primary;if(document.activeElement!==v2)v2.value=cur.secondary}else{if(document.activeElement!==v1)v1.value=remoteVitalDraft.primary;if(document.activeElement!==v2)v2.value=isBp?remoteVitalDraft.secondary:''}vitaSliderConfig('remote',key)}
let remoteManualVitalBusy=false,remoteManualVitalSeq=0;
async function submitRemoteVitalEditor(){
 const key=document.getElementById('remoteValueKey')?.value||remoteVitalDraft.key||'hr',v1El=document.getElementById('remoteValuePrimary'),v2El=document.getElementById('remoteValueSecondary'),seconds=Math.max(0,Number(document.getElementById('remoteGradientSeconds')?.value||0)),btn=document.getElementById('remoteApplyVitalBtn'),feedback=document.getElementById('remoteValueFeedback');
 if(v1El)setRemoteVitalDraft('primary',v1El.value);if(v2El&&!v2El.disabled)setRemoteVitalDraft('secondary',v2El.value);remoteVitalDraft.key=key;
 if(remoteManualVitalBusy)return;const v1=remoteVitalDraft.primary,v2=remoteVitalDraft.secondary;if(v1===''||v1==null)return;if(key==='bp'&&(v2===''||v2==null))return;
 remoteManualVitalBusy=true;if(btn){btn.disabled=true;btn.textContent='Ändere …'}if(feedback){feedback.textContent='';feedback.classList.remove('error')}
 const requestId=`remote-${Date.now()}-${++remoteManualVitalSeq}`;
 try{
  const payload={key,primary:key==='bp'?Math.round(Number(v1)/5)*5:Number(v1),secondary:key==='bp'?Math.round(Number(v2)/5)*5:null,seconds,requestId};
  const r=await fetch('/api/manual-vital',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});const out=await r.json().catch(()=>({}));if(!r.ok||out.ok===false)throw new Error(out.error||'Wertänderung konnte nicht übernommen werden.');
  if(out.state)replaceRemoteState(out.state);remoteVitalDraft.dirty=false;render();syncRemoteValueEditor(true);await refreshRemoteDashboardData();if(feedback)feedback.textContent='';
 }catch(e){if(feedback)feedback.textContent='';vitaNotice(e.message||'Wertänderung konnte nicht übernommen werden.')}finally{remoteManualVitalBusy=false;if(btn){btn.disabled=false;btn.textContent='Ändern'}}
}
function updateRemoteTopStatus(){const top=document.getElementById('topTrainingState');if(top){top.className='top-training-state '+(state.running?(state.paused?'paused':'running'):'idle');top.textContent=!state.running?'Nicht gestartet':(state.paused?'Training pausiert':'Training läuft')}}
function renderRemoteVitalDisplays(){const set=(id,val)=>{const el=document.getElementById(id);if(el)el.textContent=val};set('display_hr',Math.round(state.hr||0));set('display_spo2',Math.round(state.spo2||0));set('display_rr',Math.round(state.rr||0));set('display_bp',`${Math.round(state.systolic||0)}/${Math.round(state.diastolic||0)}`);set('display_temp',Number(state.temp||0).toFixed(1));set('display_etco2',String(Math.round((Number(state.etco2)||0)*7.50062)));set('display_glucose',Math.round(state.glucose||0));set('display_ecg',RHYTHM_LABELS[state.rhythm]||'Sinusrhythmus')}
async function refreshRemoteActionState(){try{const s=await fetch('/api/state',{cache:'no-store'}).then(r=>r.json());replaceRemoteState(s)}catch{}try{await refreshRemoteDashboardData()}catch{}render()}
function remoteActionVisual(btn,kind){if(!btn)return;if(kind==='start'){btn.disabled=true;btn.classList.remove('action-error','action-success');btn.classList.add('active')}else if(kind==='ok'){btn.classList.remove('active');btn.classList.add('action-success');setTimeout(()=>btn.classList.remove('action-success'),650);btn.disabled=false}else if(kind==='error'){btn.classList.remove('active');btn.classList.add('action-error');setTimeout(()=>btn.classList.remove('action-error'),900);btn.disabled=false}}
async function dev(kind,btn){remoteActionVisual(btn,'start');try{const r=await fetch('/api/development/trigger',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({type:'standard',kind:String(kind||'')})});const out=await r.json().catch(async()=>({error:await r.text().catch(()=> '')}));if(!r.ok||out.ok===false)throw new Error(out.error||out.message||'Szenario konnte nicht ausgelöst werden.');await refreshRemoteActionState();remoteActionVisual(btn,'ok');return out}catch(e){remoteActionVisual(btn,'error');vitaNotice(e.message||'Szenario konnte nicht ausgelöst werden.');throw e}}
async function note(label,btn){remoteActionVisual(btn,'start');try{const text=String(label||'★ Marker');const r=await fetch('/api/documentation/event',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({label:text})});if(!r.ok)throw new Error('Marker konnte nicht gespeichert werden.');await refreshRemoteActionState();renderRemoteDocumentation();remoteActionVisual(btn,'ok');return true}catch(e){remoteActionVisual(btn,'error');vitaNotice(e.message||'Marker konnte nicht gespeichert werden.');throw e}}
async function hold(btn){remoteActionVisual(btn,'start');try{const r=await fetch('/api/transition/cancel',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({all:true,log:true})});const out=await r.json().catch(()=>({}));if(!r.ok||out.ok===false)throw new Error(out.error||'Werte konnten nicht gehalten werden.');if(out.state)replaceRemoteState(out.state);else await refreshRemoteActionState();render();renderRemoteDocumentation();remoteActionVisual(btn,'ok');return out}catch(e){remoteActionVisual(btn,'error');vitaNotice(e.message||'Werte konnten nicht gehalten werden.');throw e}}
async function card(i,btn){remoteActionVisual(btn,'start');try{const r=await fetch('/api/trainer/event-card',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({index:Number(i)})});const out=await r.json().catch(async()=>({error:await r.text().catch(()=> '')}));if(!r.ok||out.ok===false)throw new Error(out.error||'Szenario konnte nicht ausgelöst werden.');await refreshRemoteActionState();remoteActionVisual(btn,'ok');return out}catch(e){remoteActionVisual(btn,'error');vitaNotice(e.message||'Szenario konnte nicht ausgelöst werden.');throw e}}
function buildUnifiedRemoteEvents(p){
  const defs=[['worse','Verschlechterung','↓'],['better','Besserung','↑'],['critical','Kritischer Zustand','◎'],['stabilize','Stabilisierung','◇']];
  const cards=Array.isArray(p?.eventCards)?p.eventCards:[];
  const hidden=new Set(Array.isArray(p?.hiddenCoreEvents)?p.hiddenCoreEvents:[]);
  const used=new Set();
  const items=[];
  defs.forEach(([kind,label,icon])=>{
    if(!p?.developments?.[kind]||hidden.has(kind)) return;
    const idx=cards.findIndex(c=>String(c.action||'')===kind || String(c.name||'').trim().toLowerCase()===label.toLowerCase());
    const linked=idx>=0?cards[idx]:null;
    if(idx>=0) used.add(idx);
    if(linked?.hidden)return;
    items.push({type:'standard',ref:kind,icon,name:(linked?.name||label),description:(linked?.description||p.developments[kind]?.description||label),cls:kind});
  });
  cards.forEach((c,i)=>{ if(used.has(i)||c?.hidden) return; items.push({type:'card',ref:i,icon:'✦',name:(c.name||('Ereignis '+(i+1))),description:(c.description||c.category||'Ereignis'),cls:'custom'}); });
  return items;
}
function renderUnifiedRemoteEventCards(p){
  window.remoteScenarioItems=buildUnifiedRemoteEvents(p||{});
  renderRemoteMeasures(true);
}


function trainingPauseLabel(paused){
 return `<span class="pause-symbol${paused?' play':''}" aria-hidden="true"><i></i><i></i></span>${paused?'Fortsetzen':'Pause'}`;
}
let pausePending=false;
function syncTrainingPause(){
 for(const btn of document.querySelectorAll('#pauseBtn, #algoPauseBtn')){
  btn.disabled=pausePending;
  btn.classList.toggle('paused',!!state.paused);
  const label=trainingPauseLabel(state.paused);
  if(btn.innerHTML!==label)btn.innerHTML=label;
 }
}
async function toggleTrainingPause(){
 if(pausePending)return;
 pausePending=true;syncTrainingPause();
 try{
  const r=await fetch('/api/training/pause',{method:'POST'});
  const out=await r.json().catch(()=>({}));
  if(!r.ok||out.ok===false)throw new Error(out.error||'Pause konnte nicht geändert werden.');
  replaceRemoteState(out.state||{...state,paused:!!out.paused});render();
 }catch(e){vitaNotice(e.message||'Pause konnte nicht geändert werden.')}
 finally{pausePending=false;syncTrainingPause()}
}

async function endTraining(){endBtn.disabled=true;try{await flushAlgorithmCommentSaves();await saveAssessmentSession();const r=await fetch('/api/training/end',{method:'POST'});if(!r.ok)throw new Error('Training konnte nicht beendet werden.');replaceRemoteState(await fetch('/api/state',{cache:'no-store'}).then(x=>x.json()));render();try{if(window.VitaSimSendToRole&&window.VitaSimDeviceHub?.state?.canManage&&window.VitaSimDeviceHub.state.activeProfile==='simroom')await window.VitaSimSendToRole('debrief','navigate',{},'/debriefing?deviceRole=debrief')}catch{}await openDebriefOverlay()}catch(e){vitaNotice(e.message);endBtn.disabled=false}}
async function navigateRemoteAway(ev,target){
  ev?.preventDefault?.();
  if(window.__remoteNavigating)return false;
  window.__remoteNavigating=true;
  try{
    if(state.running){
      try{await saveAssessmentSession()}catch{}
      const r=await fetch('/api/training/leave',{method:'POST'});
      if(!r.ok)throw new Error('Training konnte vor dem Verlassen nicht sauber beendet werden.');
      try{replaceRemoteState(await fetch('/api/state',{cache:'no-store'}).then(x=>x.json()))}catch{}
    }
    location.href=target||'/';
  }catch(e){window.__remoteNavigating=false;vitaNotice(e.message||'Seite konnte nicht geöffnet werden.');}
  return false;
}

function toggleDocGroup(i){openDocGroup=openDocGroup===i?-1:i;draft={group:null,label:'',rating:''};renderDocs(true)}
function chooseMeasure(group,itemIndex){const label=GROUPS[group]?.items?.[itemIndex]||'';if(!label)return;openDocGroup=group;draft={group,label,rating:(state.checklistAssessments?.[label]?.rating||'')};renderDocs(true)}
function renderSteps(){const old=state.checklistAssessments?.[draft.label]||{};const anam=GROUPS[draft.group]?.key==='ANAM';return `<div class="doc-step"><div class="step-title">1. ${anam?'Information':'Maßnahme'} dokumentieren</div><div class="step-buttons anam-one"><button type="button" onclick="chooseRating('done')" class="ok ${['done','ok'].includes(draft.rating)?'on':''}">✓ ${anam?'Erhoben':'Durchgeführt'}</button></div>${draft.rating?`<div class="step-title" style="margin-top:10px">2. Durchführung zuordnen</div><div class="step-buttons"><button type="button" class="role" onclick="saveDoc('PO')" ${docBusy?'disabled':''}>PO</button><button type="button" class="role" onclick="saveDoc('GO')" ${docBusy?'disabled':''}>GO</button><button type="button" class="role" onclick="saveDoc('BOTH')" ${docBusy?'disabled':''}>PO + GO</button></div>`:''}${old.rating?`<div class="saved">Gespeichert: ${anam?'ERHOBEN':'DOKUMENTIERT'} ${old.roles?.length?'· '+old.roles.join('+'):''}</div>`:''}</div>`}
function chooseRating(r){draft.rating=r;renderDocs(true)}
async function saveDoc(role){if(docBusy||!draft.label||!draft.rating)return;docBusy=true;renderDocs(true);try{const current=state.checklistAssessments?.[draft.label]||{};const response=await fetch('/api/checklist/assessment',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({label:draft.label,rating:draft.rating,roles:role==='BOTH'?['PO','GO']:[role],comment:current.comment||''})});const out=await response.json().catch(()=>({}));if(!response.ok||!out.ok)throw new Error(out.error||'Dokumentation konnte nicht gespeichert werden.');replaceRemoteState(out.state||state);if(['done','ok'].includes(draft.rating))window.VitaSmart?.showTriggerInfo?.(out.triggered);const gi=draft.group;draft={group:null,label:'',rating:''};openDocGroup=gi}catch(e){vitaNotice(e.message||'Dokumentation konnte nicht gespeichert werden.')}finally{docBusy=false;renderDocs(true)}}
async function saveAnamDirect(label,role=''){if(docBusy||!label)return;docBusy=true;renderDocs(true);try{const current=state.checklistAssessments?.[label]||{};const response=await fetch('/api/checklist/assessment',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({label,rating:'ok',roles:role?[role]:(current.roles||[]),comment:current.comment||''})});const out=await response.json().catch(()=>({}));if(!response.ok||!out.ok)throw new Error(out.error||'Dokumentation konnte nicht gespeichert werden.');replaceRemoteState(out.state||state)}catch(e){vitaNotice(e.message||'Dokumentation konnte nicht gespeichert werden.')}finally{docBusy=false;renderDocs(true)}}
function anamAnswer(label){const m=String(label||'').match(/^(SAMPLE|OPQRST) ([A-Z])/);if(!m)return '';const src=m[1]==='SAMPLE'?extras.sample:extras.opqrst;return src?.[m[2]]||'';}
function measureDisplay(g,label){if(g.key!=='ANAM')return label;const m=String(label).match(/^(SAMPLE|OPQRST) ([A-Z])/);return m?m[2]:label}
function balancedMeasureLabel(label){const text=String(label||'');if(text.length<24)return esc(text);let parts;if(text.includes(' / '))parts=text.split(' / ');else if(text.includes(' (')){const i=text.indexOf(' (');parts=[text.slice(0,i),text.slice(i+1)]}else{const words=text.split(/\s+/),mid=text.length/2;let acc=0,cut=1,best=1e9;for(let i=1;i<words.length;i++){acc+=words[i-1].length+(i>1?1:0);const delta=Math.abs(acc-mid);if(delta<best){best=delta;cut=i}}parts=[words.slice(0,cut).join(' '),words.slice(cut).join(' ')]}return parts.filter(Boolean).map(esc).join('<br>')}
function anamSubhead(label,prev){const m=String(label||'').match(/^(SAMPLE|OPQRST) /),p=String(prev||'').match(/^(SAMPLE|OPQRST) /);return m&&(!p||m[1]!==p[1])?`<div class="anam-subhead-remote">${m[1]==='SAMPLE'?'SAMPLE(R)':'OPQRST'}</div>`:''}
function renderDocs(force=false){if(!trainingUi||trainingUi.hidden)return;const sig=JSON.stringify([state.checklistAssessments||{},openDocGroup,draft.group,draft.label,draft.rating,docBusy]);if(!force&&sig===lastDocSignature)return;lastDocSignature=sig;docgroups.innerHTML=GROUPS.filter(g=>!['DIAG','CRM'].includes(g.key)).map((g)=>{const i=GROUPS.indexOf(g);const open=openDocGroup===i;let prev='';const rows=g.items.map((label,j)=>{const sub=g.key==='ANAM'?anamSubhead(label,prev):'';prev=label;const selected=draft.group===i&&draft.label===label;return `${sub}<div class="measure-wrap"><button type="button" class="measure ${selected?'selected':''}" onclick="chooseMeasure(${i},${j})">${esc(measureDisplay(g,label))}${g.key==='ANAM'?`<small>${esc(anamAnswer(label)||'–')}</small>`:''}${state.checklistAssessments?.[label]?.rating?` · ${g.key==='ANAM'?'ERHOBEN':'DOKUMENTIERT'}`:''}</button>${selected?renderSteps():''}</div>`}).join('');return `<div class="docgroup ${g.cls} ${open?'open':''}"><button type="button" class="dochead" aria-expanded="${open?'true':'false'}" onclick="toggleDocGroup(${i})"><span>${esc(g.title)}</span><i aria-hidden="true"></i></button><div class="docbody" ${open?'':'hidden'}><div class="measure-list">${rows}</div></div></div>`}).join('')}
function renderRemoteMonitorImages(p){const host=document.getElementById('remoteMonitorImages'),wrap=document.getElementById('remoteImageStrip');if(!host||!wrap)return;const imgs=(Array.isArray(p.monitorImages)?p.monitorImages:(p.images||[])).filter(Boolean);window.remoteMonitorImageNames=imgs;if(remoteActiveImageIndex>=imgs.length)remoteActiveImageIndex=-1;wrap.hidden=!imgs.length;host.innerHTML=imgs.length?imgs.map((name,i)=>`<button type="button" data-rimg="${i}" class="${remoteActiveImageIndex===i?'active':''}" onclick="remoteShowImage(${i})">${esc(p.imageTitles?.[name]||('Bild '+(i+1)))}</button>`).join('')+'<button type="button" class="hide-image" onclick="remoteHideImage()">× Ausblenden</button>':'';}
async function remoteShowImage(i){const name=(window.remoteMonitorImageNames||[])[i];if(!name)return;try{const title=selectedPreset?.imageTitles?.[name]||('Fallbild '+(i+1));let routed=false;if(window.VitaSimSendToRole&&window.VitaSimDeviceHub?.state?.canManage&&window.VitaSimDeviceHub.state.activeProfile==='simroom'){const out=await window.VitaSimSendToRole('images','show-image',{src:'/case-images/'+encodeURIComponent(name),title});routed=!!out?.routed}if(!routed)await VitaSmart.sendMonitorContent({kind:'image',title,image:name});remoteActiveImageIndex=i;document.querySelectorAll('#remoteMonitorImages [data-rimg]').forEach(b=>b.classList.toggle('active',+b.dataset.rimg===i))}catch(e){vitaNotice(e.message)}}
async function remoteHideImage(){try{let routed=false;if(window.VitaSimSendToRole&&window.VitaSimDeviceHub?.state?.canManage&&window.VitaSimDeviceHub.state.activeProfile==='simroom'){const out=await window.VitaSimSendToRole('images','clear-output',{});routed=!!out?.routed}if(!routed)await VitaSmart.sendMonitorContent({clear:true});remoteActiveImageIndex=-1;document.querySelectorAll('#remoteMonitorImages [data-rimg]').forEach(b=>b.classList.remove('active'))}catch(e){vitaNotice(e.message)}}
async function loadExtras(){if(!state.selectedPreset)return;try{const p=await fetch('/api/preset?id='+encodeURIComponent(state.selectedPreset)+'&_='+Date.now(),{cache:'no-store'}).then(r=>r.json());replaceRemoteExtras(p);remoteCaseMode=RemoteModel.actions.setCaseMode(p.caseMode||'scenario');await loadRemoteAlgorithm(remoteCaseMode==='algorithm'?(p.algorithmId||''):'');renderAlgorithmCaseWorkspace();await loadRemoteMeasureCatalog(true);renderLiveCritical();if(!document.getElementById('remoteAnamSheet')?.hidden)renderRemoteAnamnesisSheet();await window.VitaSmart?.syncTriggers?.();renderRemoteMonitorImages(p);renderRemoteSounds(p);const sig=JSON.stringify([p.eventCards||[],p.developments||{},p.hiddenCoreEvents||[]]);if(sig!==lastCardsSignature){lastCardsSignature=sig;renderUnifiedRemoteEventCards(p)}renderRemoteMeasures(true)}catch{}}
// Dokumentation wird signaturbasiert gerendert, damit Live-Timerupdates keinen Touch/Klick abbrechen.

let remoteMeasureGroup=RemoteModel.state.ui.get().measureGroup||'';let remoteMeasureLabel=RemoteModel.state.ui.get().measureLabel||'';let remoteMeasureRenderSignature='';let remoteMeasureCatalogReady=false;
async function loadRemoteMeasureCatalog(force=false){try{const cat=await window.VitaMeasures?.getCatalog?.(force);if(!cat)return;const cls={EE:'gee',A:'ga',B:'gb',C:'gc',E:'ge',NFS:'gnfs',DIAG:'gdiag',CRM:'gcrm'};const vis=new Set(Array.isArray(extras?.measureVisibility)?extras.measureVisibility:[]),none=vis.has('__none__');const filtered=(cat.measures||[]).filter(m=>!none&&(!vis.size||vis.has(m.id)));GROUPS=(cat.groups||[]).map(g=>({...g,cls:cls[g.key]||'',items:filtered.filter(m=>m.group===g.key).map(m=>m.label)})).filter(g=>g.items.length);if(!remoteMeasureCatalogReady){remoteMeasureGroup=RemoteModel.actions.setMeasureGroup(GROUPS[0]?.key||'SCENARIO');remoteMeasureCatalogReady=true}else if(remoteMeasureGroup!=='SCENARIO'&&!GROUPS.some(g=>g.key===remoteMeasureGroup))remoteMeasureGroup=RemoteModel.actions.setMeasureGroup(GROUPS[0]?.key||'SCENARIO');renderRemoteMeasures(true)}catch(e){console.warn('Maßnahmenkatalog:',e)}}
let remoteAlgorithmPath=RemoteModel.state.ui.get().algorithmPath||null;let remoteAlgorithmDone=new Set();let remoteCaseMode=RemoteModel.state.ui.get().caseMode||'scenario';
async function loadRemoteAlgorithm(id){remoteAlgorithmPath=RemoteModel.actions.setAlgorithmPath(null);remoteAlgorithmDone=new Set();if(!id){renderAlgorithmCaseWorkspace();return}try{const cfg=await fetch('/api/algorithms',{cache:'no-store'}).then(r=>r.json());remoteAlgorithmPath=RemoteModel.actions.setAlgorithmPath((cfg.paths||[]).find(x=>x.id===id)||null);}catch(e){console.warn('Algorithmus',e)}renderAlgorithmCaseWorkspace()}
/* Reanimations-/Algorithmusbewertung: ein Raster, zwei unabhängige Punktespalten.
   Ältere PO-Bewertungen unter points/comment bleiben rückwärtskompatibel. */
function algorithmAssessments(){liveDebriefSession.algorithmAssessments=liveDebriefSession.algorithmAssessments||{};return liveDebriefSession.algorithmAssessments}
function algorithmHasV8(){return !!remoteAlgorithmPath?.rubricRows?.length}
function algorithmQcpr(){return localStorage.getItem('vitasim.algorithm.qcpr')==='1'}
function algorithmRoleLabel(i,role){return String(remoteAlgorithmPath?.rubricRows?.[i]?.[role==='PO'?'po':'go']||'')}
function algorithmRoleMax(i,role){if(!algorithmHasV8())return algorithmStepMax(i);
 const row=remoteAlgorithmPath.rubricRows[i]||{},label=algorithmRoleLabel(i,role),max=Math.max(0,Number(row[role==='PO'?'poMax':'goMax'])||0);
 if(!label||!max)return 0;
 if(/^QCPR:/.test(label))return algorithmQcpr()?max:0;
 if(/Herzdruckmassage: (?:korrekte )?Frequenz, Drucktiefe(?: und|,) Entlastung/i.test(label))return algorithmQcpr()?0:max;
 return max;
}
function toggleAlgorithmQcpr(checked){localStorage.setItem('vitasim.algorithm.qcpr',checked?'1':'0');renderAlgorithmCaseWorkspace()}
function algorithmStepMax(i){
  const a=remoteAlgorithmPath,ns=a?.nodes||[],pts=Array.isArray(a?.nodePoints)?a.nodePoints:[];
  const values=ns.map((_,j)=>Math.max(0,Math.round(Number(pts[j])||0)));
  const total=values.reduce((n,v)=>n+v,0);
  if(total>0)return values[i]||0;
  const count=Math.max(1,ns.length),base=Math.floor(200/count);
  return base+(i<200%count?1:0);
}
function algorithmStepPoints(step,role){return Math.max(0,Number(role==='PO'?(step?.poPoints??step?.points):step?.goPoints)||0)}
function algorithmIsExam(){const raw=liveDebriefSession.exercisePurpose||window.VitaSimState.session.get('vitasimExercisePurpose','')||sessionStorage.getItem('vitasimExercisePurpose')||'';try{return !!window.VitaSimCore?.isRsExam?.(raw)}catch{return /RS-Prüfung/i.test(String(raw))}}
function algorithmRoleLevel(step,role){const raw=role==='PO'?(step?.poLevel??step?.level):step?.goLevel;return ['full','partial','none'].includes(String(raw))?String(raw):'unrated'}
function algorithmLevelMeta(level){return level==='full'?['✓','Voll']:level==='partial'?['∿','Teilweise']:level==='none'?['✕','Nicht OK']:['','Offen']}
function algorithmSuggestedPoints(max,level){return level==='full'?max:level==='partial'?Math.round(max*.5):0}
// One evaluation is required only where both source columns contain the
// same criterion (and points), not whenever one column happens to be empty.
function algorithmRowHasRole(i,role){return algorithmRoleMax(i,role)>0}
function algorithmSharedKind(i){
 if(!algorithmHasV8())return '';
 const po=algorithmRoleLabel(i,'PO').trim(),go=algorithmRoleLabel(i,'GO').trim();
 const pm=algorithmRoleMax(i,'PO'),gm=algorithmRoleMax(i,'GO');
 if(pm&&gm&&pm===gm&&po&&go&&po.replace(/\s+/g,' ').toLocaleLowerCase('de')===go.replace(/\s+/g,' ').toLocaleLowerCase('de'))return 'both';
 if(pm&&!gm)return 'PO';
 if(gm&&!pm)return 'GO';
 return '';
}
function algorithmSharedLabel(i){return algorithmRoleLabel(i,'PO')||algorithmRoleLabel(i,'GO')||''}
function algorithmSharedMax(i){return Math.max(algorithmRoleMax(i,'PO'),algorithmRoleMax(i,'GO'))}
function algorithmSharedState(entry){
 const level=(entry?.poLevel&&entry.poLevel!=='unrated'?entry.poLevel:(entry?.goLevel&&entry.goLevel!=='unrated'?entry.goLevel:(entry?.level||'unrated')));
 const comment=entry?.poComment||entry?.goComment||entry?.comment||'';
 const points=Math.max(0,Number(entry?.poPoints??entry?.goPoints??entry?.points)||0);
 return {level,comment,points};
}
function syncAlgorithmRoleCard(i,role){const entry=algorithmAssessments()['step-'+i]||{},card=document.querySelector(`.algo-v8-role-card[data-step="${i}"][data-role="${role}"]`);if(!card)return;const level=algorithmRoleLevel(entry,role),meta=algorithmLevelMeta(level);card.querySelectorAll('[data-algo-level]').forEach(btn=>btn.classList.toggle('active',btn.dataset.algoLevel===level));const status=card.querySelector('.algo-v8-status-text');if(status)status.textContent=meta[1]?`${meta[0]} ${meta[1]}`:'Offen';const input=card.querySelector('.algo-point-input input, .algo-v8-points-inline input');if(input)input.value=String(algorithmStepPoints(entry,role)||0)}
function setAlgorithmSharedPoints(i,raw){
 if(algorithmSharedKind(i)!=='both')return;
 const max=algorithmSharedMax(i),number=Number(raw),pts=raw===''?0:(Number.isFinite(number)?Math.round(number):0);
 const value=Math.max(0,Math.min(max,pts)),patch={points:value,poPoints:value,goPoints:value};
 if(algorithmIsExam()){
  const level=value>=max&&max>0?'full':value>0?'partial':'none';
  Object.assign(patch,{level,poLevel:level,goLevel:level});
 }
 algorithmSaveEntry(i,patch);updateAlgorithmScoreTotals();renderAlgorithmCaseWorkspace();
}
function setAlgorithmSharedComment(i,value){
 if(algorithmSharedKind(i)!=='both')return;
 const comment=String(value||'').slice(0,800),patch={comment,poComment:comment,goComment:comment};
 algorithmAssessments()['step-'+i]={...(algorithmAssessments()['step-'+i]||{}),...patch};
 const key='__algorithmSharedCommentTimer'+i;clearTimeout(window[key]);
 window[key]=setTimeout(()=>{algorithmPendingComments.delete(key);algorithmSaveEntry(i,patch)},350);algorithmPendingComments.set(key,{i,patch,timer:window[key]});
}
function setAlgorithmSharedLevel(i,level){
 if(algorithmSharedKind(i)!=='both'||!['full','partial','none','unrated'].includes(level))return;
 const pts=algorithmSuggestedPoints(algorithmSharedMax(i),level);
 const patch={level,poLevel:level,goLevel:level};
 if(algorithmIsExam())Object.assign(patch,{points:pts,poPoints:pts,goPoints:pts});
 algorithmSaveEntry(i,patch);updateAlgorithmScoreTotals();renderAlgorithmCaseWorkspace();
}
function renderAlgorithmSharedCard(i,entry){
 const exam=algorithmIsExam(),shared=algorithmSharedState(entry),label=algorithmSharedLabel(i),max=algorithmSharedMax(i),meta=algorithmLevelMeta(shared.level);
 return `<div class="algo-v8-role-card algo-v8-role-card-shared" data-step="${i}" data-role="shared"><div class="algo-v8-role-head"><span class="algo-v8-role-kind" aria-label="Gemeinsames Kriterium für PO und GO" title="Gilt für PO und GO">Gemeinsam</span></div><div class="algo-v8-role-label"><b>${esc(label||'–')}</b></div><div class="algo-v8-role-body"><div class="algo-v8-controls ${exam?'with-points':''}"><div class="algo-v8-level-row"><button type="button" class="algo-status-btn full ${shared.level==='full'?'active':''}" data-algo-level="full" onclick="setAlgorithmSharedLevel(${i},'full')"><span class="algo-status-icon">✓</span><span>OK</span></button><button type="button" class="algo-status-btn partial ${shared.level==='partial'?'active':''}" data-algo-level="partial" onclick="setAlgorithmSharedLevel(${i},'partial')"><span class="algo-status-icon">∿</span><span>Teilweise</span></button><button type="button" class="algo-status-btn none ${shared.level==='none'?'active':''}" data-algo-level="none" onclick="setAlgorithmSharedLevel(${i},'none')"><span class="algo-status-icon">✕</span><span>Nicht OK</span></button></div>${exam?`<div class="algo-v8-points-inline" title="Punkte gelten für PO und GO"><input id="algo-shared-${i}" type="number" inputmode="numeric" min="0" max="${max}" step="1" value="${shared.points}" aria-label="Gemeinsame Punkte für ${esc(label)}" onchange="setAlgorithmSharedPoints(${i},this.value)"></div>`:''}</div><div class="algo-v8-status-text">${meta[1]?meta[0]+' '+meta[1]:'Offen'}</div><input class="algo-comment" placeholder="Gemeinsamer Kommentar …" aria-label="Gemeinsamer Kommentar zu ${esc(label)}" value="${esc(shared.comment)}" oninput="setAlgorithmSharedComment(${i},this.value)"></div></div>`;
}
function algorithmRoleTotal(role){const ass=algorithmAssessments();return (remoteAlgorithmPath?.nodes||[]).reduce((n,_,i)=>n+(algorithmRoleMax(i,role)>0?Math.min(algorithmRoleMax(i,role),algorithmStepPoints(ass['step-'+i],role)):0),0)}
function algorithmMaxTotal(role='PO'){return (remoteAlgorithmPath?.nodes||[]).reduce((n,_,i)=>n+algorithmRoleMax(i,role),0)}
function updateAlgorithmScoreTotals(){for(const role of ['PO','GO']){const el=document.getElementById('algorithmTotal'+role);if(el)el.textContent=role+' '+algorithmRoleTotal(role)+' / '+algorithmMaxTotal(role)}}
const algorithmPendingComments=new Map();
async function flushAlgorithmCommentSaves(){
 for(const [key,entry] of algorithmPendingComments){clearTimeout(entry.timer);algorithmPendingComments.delete(key);algorithmSaveEntry(entry.i,entry.patch)}
 await algorithmSaving;
}
let algorithmSaving=Promise.resolve();
function algorithmSaveEntry(i,patch){
  const key='step-'+i,ass=algorithmAssessments(),old=ass[key]||{};
  ass[key]={...old,...patch};
  // Serialize writes to prevent fast point entry from overwriting earlier changes.
  algorithmSaving=algorithmSaving.catch(()=>{}).then(async()=>{
    const result=await patchAssessmentEntry('algorithm',key,patch);
    if(result?.algorithmAssessments){
      // Preserve edits already present in the current browser while queued writes complete.
      const saved=result.algorithmAssessments[key]||{};
      const latest=algorithmAssessments();latest[key]={...saved,...latest[key]};
    }
  }).catch(e=>{if(typeof vitaNotice==='function')vitaNotice('Algorithmuspunkte konnten nicht gespeichert werden.',true);console.warn(e)});
  return algorithmSaving;
}
function setAlgorithmRolePoints(i,role,raw){
  if(!['PO','GO'].includes(role)||!remoteAlgorithmPath?.nodes?.[i])return;
  const max=algorithmRoleMax(i,role),number=Number(raw),pts=raw===''?0:(Number.isFinite(number)?Math.round(number):0);
  const value=Math.max(0,Math.min(max,pts));
  const patch=role==='PO'?{poPoints:value,points:value}:{goPoints:value};
  if(algorithmIsExam())Object.assign(patch,role==='PO'?{poLevel:value>=max&&max>0?'full':value>0?'partial':'none',level:value>=max&&max>0?'full':value>0?'partial':'none'}:{goLevel:value>=max&&max>0?'full':value>0?'partial':'none'});
  algorithmSaveEntry(i,patch);updateAlgorithmScoreTotals();syncAlgorithmRoleCard(i,role);
}
function setAlgorithmRoleComment(i,role,value){
  if(!['PO','GO'].includes(role))return;
  const comment=String(value||'').slice(0,800),key=role==='PO'?'poComment':'goComment';
  const patch=role==='PO'?{poComment:comment,comment}:{goComment:comment};
  const entry=algorithmAssessments()['step-'+i]||{};algorithmAssessments()['step-'+i]={...entry,...patch};
  clearTimeout(window['__algorithmCommentTimer'+i+role]);
  window['__algorithmCommentTimer'+i+role]=setTimeout(()=>{algorithmPendingComments.delete('role-'+i+role);algorithmSaveEntry(i,patch)},350);algorithmPendingComments.set('role-'+i+role,{i,patch,timer:window['__algorithmCommentTimer'+i+role]});
}
function setAlgorithmRoleLevel(i,role,level){
  if(!['PO','GO'].includes(role)||!['full','partial','none','unrated'].includes(level))return;
  const patch=role==='PO'?{poLevel:level,level}:{goLevel:level};
  if(algorithmIsExam()){
    const pts=algorithmSuggestedPoints(algorithmRoleMax(i,role),level);
    Object.assign(patch,role==='PO'?{poPoints:pts,points:pts}:{goPoints:pts});
  }
  algorithmSaveEntry(i,patch);updateAlgorithmScoreTotals();syncAlgorithmRoleCard(i,role);
}
function algorithmAwardFull(i,role){setAlgorithmRoleLevel(i,role,'full')}
function copyAlgorithmScores(source,target){
  if(!['PO','GO'].includes(source)||!['PO','GO'].includes(target)||source===target)return;
  if(!window.confirm(`Alle Punkte von ${source} nach ${target} übernehmen? Vorhandene ${target}-Punkte werden überschrieben, Kommentare bleiben erhalten.`))return;
  const ass=algorithmAssessments();
  (remoteAlgorithmPath?.nodes||[]).forEach((_,i)=>{
    const pts=Math.min(algorithmRoleMax(i,target),algorithmStepPoints(ass['step-'+i],source));
    algorithmSaveEntry(i,target==='PO'?{poPoints:pts,points:pts}:{goPoints:pts});
  });
  renderAlgorithmCaseWorkspace();
}
function renderAlgorithmRoleCard(i,role,row,entry){
 const label=algorithmRoleLabel(i,role),max=algorithmRoleMax(i,role),disabled=!label||!max,exam=algorithmIsExam();
 const points=disabled?'':Math.min(max,algorithmStepPoints(entry,role));
 const comment=role==='PO'?(entry.poComment??entry.comment??''):(entry.goComment??'');
 const level=algorithmRoleLevel(entry,role),meta=algorithmLevelMeta(level);
 return `<div class="algo-v8-role-card algo-v8-role-${role.toLowerCase()} ${disabled?'algo-v8-role-disabled':''}" data-step="${i}" data-role="${role}">
   <div class="algo-v8-role-head"><span class="algo-v8-role-kind" aria-label="${role==='PO'?'Patientenorientiertes':'Geräteorientiertes'} Kriterium"></span></div>
   <div class="algo-v8-role-label"><b>${esc(label||'–')}</b></div>
   ${disabled?`<div class="algo-v8-role-empty">–</div>`:`<div class="algo-v8-role-body"><div class="algo-v8-controls ${exam?'with-points':''}"><div class="algo-v8-level-row"><button type="button" class="algo-status-btn full ${level==='full'?'active':''}" data-algo-level="full" onclick="setAlgorithmRoleLevel(${i},'${role}','full')"><span class="algo-status-icon">✓</span><span>OK</span></button><button type="button" class="algo-status-btn partial ${level==='partial'?'active':''}" data-algo-level="partial" onclick="setAlgorithmRoleLevel(${i},'${role}','partial')"><span class="algo-status-icon">∿</span><span>Teilweise</span></button><button type="button" class="algo-status-btn none ${level==='none'?'active':''}" data-algo-level="none" onclick="setAlgorithmRoleLevel(${i},'${role}','none')"><span class="algo-status-icon">✕</span><span>Nicht OK</span></button></div>${exam?`<div class="algo-v8-points-inline"><input id="algo-${role}-${i}" type="number" inputmode="numeric" min="0" max="${max}" step="1" value="${points}" aria-label="${role} Punkte für ${esc(label)}" onchange="setAlgorithmRolePoints(${i},'${role}',this.value)"></div>`:''}</div><div class="algo-v8-status-text">${meta[1]?meta[0]+' '+meta[1]:'Offen'}</div><input class="algo-comment" placeholder="${role}: Kommentar …" aria-label="Kommentar ${role} zu ${esc(label)}" value="${esc(comment)}" oninput="setAlgorithmRoleComment(${i},'${role}',this.value)"></div>`}
 </div>`
}
function renderRemoteAlgorithmFlow(){const a=remoteAlgorithmPath;if(!a||!Array.isArray(a.nodes)||!a.nodes.length)return'';return ''}
async function tapRemoteAlgorithm(i){algorithmAwardFull(i,'PO');renderAlgorithmCaseWorkspace()}
function setAlgorithmComment(i,v){setAlgorithmRoleComment(i,'PO',v)}
function renderAlgorithmCaseWorkspace(){
 const host=document.getElementById('algorithmCaseWorkspace');if(!host)return;
 const active=remoteCaseMode==='algorithm';document.body.classList.toggle('algorithm-case',active);host.hidden=!active;if(!active)return;
 const actions=`<div class="algorithm-case-actions"><button type="button" id="algoPauseBtn" ${pausePending?'disabled':''} class="pause-training ${state.paused?'paused':''}" onclick="toggleTrainingPause()">${trainingPauseLabel(state.paused)}</button><button class="end" id="algoEndBtn" onclick="endTraining()">■ Training beenden</button></div>`;
 if(!remoteAlgorithmPath){host.innerHTML=`<h2>Algorithmus</h2><p>Für diesen Fall ist keine Checkliste hinterlegt.</p>${actions}`;return}
 const a=remoteAlgorithmPath,ass=algorithmAssessments(),exam=algorithmIsExam();
 const maxTotalPO=algorithmMaxTotal('PO'),maxTotalGO=algorithmMaxTotal('GO'),configured=Array.isArray(a.nodePoints)&&a.nodePoints.some(n=>Number(n)>0);
 const copyActions='';
 host.innerHTML=`<div class="algo-check-top"><div><h2>${esc(a.title)} · Checkliste</h2><p>${exam?esc(a.subtitle||'RS-Prüfung: Punkte direkt in der Checkliste vergeben.'):esc(a.subtitle||'Training: Status direkt in der Checkliste dokumentieren.')}</p><div class="cpr-role-legend" aria-label="Farblegende"><span><i class="po"></i> PO</span><span><i class="go"></i> GO</span><span><i class="shared"></i> gemeinsam</span></div></div>${copyActions}</div>
 ${algorithmHasV8()?`<div class="algo-variant"><label><input type="checkbox" ${algorithmQcpr()?'checked':''} onchange="toggleAlgorithmQcpr(this.checked)"> QCPR-Feedbacksystem verwenden</label><small>${algorithmQcpr()?'Die drei QCPR-Kriterien ersetzen pro Rolle die alternative 30-Punkte-HDM-Qualitätszeile.':'Ohne QCPR: die HDM-Qualitätszeile mit 30 Punkten zählt; QCPR-Zeilen sind nicht aktiv.'}${exam?' · Je Rolle max. 200 Punkte. Keine feste Durchgangszahl.':''}</small></div>`:''}
 <p class="algo-score-hint">${exam?(algorithmHasV8()?'RS-Prüfung: Punkte direkt in dieser Checkliste vergeben. Keine separate Punkteingabe im Abschluss.':configured?'RS-Prüfung: Punkte direkt in der Checkliste vergeben.':'RS-Prüfung: Vorläufige Richtwerte verwendet.'):'Algorithmustraining: Keine Zusatznotizen und keine separate Abschlussbewertung.'}</p>
 <div class="algo-dual-list ${algorithmHasV8()?'algo-v8-list':''}" role="group" aria-label="Bewertungscheckliste PO und GO">${algorithmHasV8()?'':`<div class="algo-dual-header"><b>Reanimations-Checkliste</b><b>PO</b><b>GO</b></div>`}
 ${algorithmHasV8()?a.rubricRows.map((row,i)=>{const x=ass['step-'+i]||{},kind=algorithmSharedKind(i);if(!kind&&!algorithmRowHasRole(i,'PO')&&!algorithmRowHasRole(i,'GO'))return '';if(kind==='both')return `<div class="algo-dual-row algo-v8-row shared"><div class="algo-v8-column algo-v8-column-shared">${renderAlgorithmSharedCard(i,x)}</div></div>`;if(kind==='PO')return `<div class="algo-dual-row algo-v8-row algo-v8-row-single algo-v8-row-single-po"><div class="algo-v8-column">${renderAlgorithmRoleCard(i,'PO',row,x)}</div><div class="algo-v8-column algo-v8-column-spacer" aria-hidden="true"></div></div>`;if(kind==='GO')return `<div class="algo-dual-row algo-v8-row algo-v8-row-single algo-v8-row-single-go"><div class="algo-v8-column algo-v8-column-spacer" aria-hidden="true"></div><div class="algo-v8-column">${renderAlgorithmRoleCard(i,'GO',row,x)}</div></div>`;return `<div class="algo-dual-row algo-v8-row"><div class="algo-v8-column">${renderAlgorithmRoleCard(i,'PO',row,x)}</div><div class="algo-v8-column">${renderAlgorithmRoleCard(i,'GO',row,x)}</div></div>`}).join('') : a.nodes.map((n,i)=>{const x=ass['step-'+i]||{},max=algorithmStepMax(i),trainingLevel=(r)=>algorithmRoleLevel(x,r),meta=(r)=>algorithmLevelMeta(trainingLevel(r));return `<div class="algo-dual-row"><div class="algo-dual-criterion"><span class="algo-step-index">${i+1}</span><div><b>${esc(n)}</b>${exam?`<small>Maximal ${max} Punkte</small>`:`<small>${meta('PO')[1]||'Offen'} / ${meta('GO')[1]||'Offen'}</small>`}</div></div>${['PO','GO'].map(r=>`<div class="algo-role-cell"><div class="algo-v8-level-row"><button type="button" class="algo-status-btn full ${trainingLevel(r)==='full'?'active':''}" data-algo-level="full" onclick="setAlgorithmRoleLevel(${i},'${r}','full')"><span class="algo-status-icon">✓</span><span>OK</span></button><button type="button" class="algo-status-btn partial ${trainingLevel(r)==='partial'?'active':''}" data-algo-level="partial" onclick="setAlgorithmRoleLevel(${i},'${r}','partial')"><span class="algo-status-icon">∿</span><span>Teilweise</span></button><button type="button" class="algo-status-btn none ${trainingLevel(r)==='none'?'active':''}" data-algo-level="none" onclick="setAlgorithmRoleLevel(${i},'${r}','none')"><span class="algo-status-icon">✕</span><span>Nicht OK</span></button></div>${exam?`<div class="algo-v8-points-row"><label>Punkte</label><div class="algo-point-input"><input id="algo-${r}-${i}" aria-label="${r} Punkte für ${esc(n)}" type="number" inputmode="numeric" min="0" max="${max}" step="1" value="${algorithmStepPoints(x,r)}" onchange="setAlgorithmRolePoints(${i},'${r}',this.value)"><span>/ ${max}</span></div></div>`:''}<input class="algo-comment" aria-label="${r} Kommentar zu ${esc(n)}" placeholder="${r}: Kommentar …" value="${esc(r==='PO'?(x.poComment??x.comment??''):(x.goComment??''))}" oninput="setAlgorithmRoleComment(${i},'${r}',this.value)"></div>`).join('')}</div>`}).join('')}
 </div>${exam?`<div class="algo-dual-totals ${algorithmHasV8()?'algo-v8-totals':''}"><strong>Gesamt</strong><strong id="algorithmTotalPO">PO ${algorithmRoleTotal('PO')} / ${maxTotalPO}</strong><strong id="algorithmTotalGO">GO ${algorithmRoleTotal('GO')} / ${maxTotalGO}</strong></div>`:''}<div class="cpr-rosc-card ${state.cprRoscActive?'cpr-rosc-active':''}"><label class="cpr-rosc-label"><input type="checkbox" id="cprRoscToggle" ${state.cprRoscActive?'checked disabled':''} onchange="activateCprRosc(this)"><span><b>ROSC</b><small>${state.cprRoscActive?'ROSC aktiviert · Kacheln freigegeben; Messwerte einzeln aktivieren · Verlauf läuft':'Ohne ROSC: CPR-Training beenden. Mit ROSC: Kacheln zur manuellen Messwertfreigabe und Dokumentation anzeigen.'}</small></span></label>${state.cprRoscActive?`<span class="cpr-rosc-status">Aktiv · ${fmt(state.cprRoscAt||0)}</span>`:''}</div>${actions}`;
}
async function activateCprRosc(input){
  if(!input?.checked)return;
  input.disabled=true;
  try{
    const r=await fetch('/api/cpr/rosc',{method:'POST',headers:{'Content-Type':'application/json'}});
    const data=await r.json();
    if(!r.ok||data.ok===false)throw Error(data.error||'ROSC konnte nicht aktiviert werden.');
    if(data.state)replaceRemoteState(data.state);
    render();renderAlgorithmCaseWorkspace();
    vitaNotice('ROSC aktiviert – Vitalparameter sind auf den Monitoren sichtbar.');
  }catch(e){input.checked=false;input.disabled=false;vitaNotice(e.message,true)}
}
async function toggleRemotePulseOximeter(){const on=!(vitalOn('hr')&&vitalOn('spo2'));const patch={hr:on,spo2:on};patchRemoteState({monitorModules:{...(state.monitorModules||{}),...patch}});syncVitalPickerFromState();applyVitalVisibility();updatePulseOximeterButton();try{const r=await fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({monitorModules:patch})});if(!r.ok)throw Error('Verbindung fehlgeschlagen');}catch(e){vitaNotice('Pulsoxymeter konnte nicht umgeschaltet werden.')}}
function updatePulseOximeterButton(){const bothOff=!vitalOn('hr')&&!vitalOn('spo2');document.querySelector('.remote-patient-controls [data-vital="hr"]')?.classList.toggle('vita-pox-off',bothOff);document.querySelector('.remote-patient-controls [data-vital="spo2"]')?.classList.toggle('vita-pox-hidden',bothOff);const label=document.getElementById('remoteHrLabel');if(label)label.textContent=bothOff?'Pulsoxymeter':'HF'}

function toggleVitalFromCard(ev,key){if(ev.target.closest('input,select,button,textarea'))return;if(key==='hr'&&!vitalOn('hr')&&!vitalOn('spo2'))toggleRemotePulseOximeter();else if(key==='ecg')toggleRemoteEcg(!vitalOn('ecg'));else toggleVital(key,!vitalOn(key))}
function remoteMeasureStatus(label){return state?.checklistAssessments?.[label]?.rating||''}
function remoteMeasureEntryCount(label){const x=state?.checklistAssessments?.[label];return x?.rating?Math.max(1,Number(x.entryCount)||1):0}
function renderRemoteMeasures(force=false){
 const scenarioItems=window.remoteScenarioItems||[];
 const displayGroups=[...GROUPS];
 const signature=JSON.stringify([state?.checklistAssessments||{},remoteMeasureGroup,GROUPS.map(g=>[g.key,g.items]),scenarioItems.map(x=>[x.type,x.ref,x.name,x.description]),remoteAlgorithmPath?.id||'', [...remoteAlgorithmDone]]);if(!force&&signature===remoteMeasureRenderSignature)return;remoteMeasureRenderSignature=signature;
 const groups=document.getElementById('remoteMeasureGroups'),sheet=document.getElementById('remoteMeasureSheet'),standalone=document.getElementById('remoteScenarioStandalone');if(!groups||!sheet)return;
 if(standalone){standalone.innerHTML=renderRemoteAlgorithmFlow()+scenarioItems.map((item,i)=>`<button type="button" class="measure-choice scenario-choice" onclick="triggerRemoteScenario(${i})"><span class="measure-choice-label">${balancedMeasureLabel(item.name)}</span>${item.description?`<small>${esc(item.description)}</small>`:''}</button>`).join('')||'<div class="helper">Keine Fallszenarien hinterlegt.</div>';}
 if(remoteMeasureGroup==='SCENARIO')remoteMeasureGroup=RemoteModel.actions.setMeasureGroup(GROUPS[0]?.key||'');
 if(!remoteMeasureGroup&&displayGroups.length)remoteMeasureGroup=RemoteModel.actions.setMeasureGroup(displayGroups[0].key);
 // V3.19.27: Alle Maßnahmen offen anzeigen; mit klareren Karten für Tablet-Bedienung.
 const q=(document.getElementById('vitaMeasureSearch')?.value||'').trim().toLocaleLowerCase('de');
 groups.innerHTML=displayGroups.map(g=>{
   const items=g.items.filter(label=>!q||label.toLocaleLowerCase('de').includes(q)||g.title.toLocaleLowerCase('de').includes(q));
   if(!items.length)return '';
   const cards=items.map(label=>{
     const rr=remoteMeasureStatus(label),n=remoteMeasureEntryCount(label);
     const hint=rr?`✓ ${n>1?n+'× ':''}dokumentiert`:'Antippen zum Dokumentieren';
     const cta=rr?'✓':'›';
     return `<button type="button" class="measure-choice ${rr==='ok'?'done':''}" onclick="selectRemoteMeasure(${JSON.stringify(label).replace(/"/g,'&quot;')})"><span class="vita-measure-copy"><span class="measure-choice-label">${balancedMeasureLabel(label)}</span><small>${hint}</small></span><span class="vita-measure-cta" aria-hidden="true">${cta}</span></button>`
   }).join('');
   const name=({A:'A – Atemweg',B:'B – Atmung',C:'C – Kreislauf',D:'D – Neurologie',E:'E – Exposure / Sonstiges'})[g.key]||g.title;
   return `<section class="vita-open-group group-${esc(g.key.toLowerCase())}"><h3 style="--vita-group:${esc(g.color||'#35546f')}">${esc(name)}</h3><div class="measure-grid">${cards}</div></section>`;
 }).join('')||'<p class="helper">Keine passenden Maßnahmen gefunden.</p>';
 sheet.hidden=true;

}
function renderRemoteSounds(p){const strip=document.getElementById('remoteSoundStrip'),host=document.getElementById('remoteSounds');if(!strip||!host)return;const sounds=(Array.isArray(p?.sounds)?p.sounds:[]).filter(Boolean),titles=p?.soundTitles||{};if(remoteCaseMode==='algorithm'){strip.hidden=true;stopRemoteSound();return;}strip.hidden=false;if(!sounds.length){host.innerHTML='<button type="button" class="hide" disabled>Keine Sounds hinterlegt</button>';stopRemoteSound();return}host.innerHTML=sounds.map((name,i)=>`<button type="button" onclick="playRemoteSound('${encodeURIComponent(name)}',this)">${esc(titles[name]||('Sound '+(i+1)))}</button>`).join('')+`<button type="button" class="hide" onclick="stopRemoteSound()">■ Stop</button>`;}
async function playRemoteSound(encoded,btn){const src='/case-sounds/'+encoded,title=btn?.textContent?.trim()||'Fallsound';let routed=false;try{if(window.VitaSimSendToRole&&window.VitaSimDeviceHub?.state?.canManage&&window.VitaSimDeviceHub.state.activeProfile==='simroom'){const out=await window.VitaSimSendToRole('audio','play-audio',{src,title});routed=!!out?.routed}}catch{}if(!routed){const audio=document.getElementById('remoteSoundPlayer');if(!audio)return;audio.pause();audio.src=src;audio.currentTime=0;audio.play().catch(()=>{});audio.onended=()=>btn?.classList.remove('active')}document.querySelectorAll('#remoteSounds button').forEach(b=>b.classList.remove('active'));btn?.classList.add('active');}
async function stopRemoteSound(){try{if(window.VitaSimSendToRole&&window.VitaSimDeviceHub?.state?.canManage&&window.VitaSimDeviceHub.state.activeProfile==='simroom')await window.VitaSimSendToRole('audio','stop-audio',{})}catch{}const audio=document.getElementById('remoteSoundPlayer');if(audio){audio.pause();audio.currentTime=0;audio.removeAttribute('src')}document.querySelectorAll('#remoteSounds button').forEach(b=>b.classList.remove('active'));}


async function triggerRemoteTool(action,btn){if(action==='marker')return note('★ Marker',btn).catch(()=>{});if(action==='hold')return hold(btn).catch(()=>{});}
function triggerRemoteScenario(i){const item=(window.remoteScenarioItems||[])[i];if(!item)return;if(item.type==='standard')dev(item.ref);else card(item.ref)}
function toggleRemoteMeasureGroup(key){remoteMeasureGroup=RemoteModel.actions.setMeasureGroup(key);remoteMeasureLabel=RemoteModel.actions.setMeasureLabel('');renderRemoteMeasures(true)}
async function selectRemoteMeasure(label){
 if(docBusy||!label)return;docBusy=true;remoteMeasureLabel=RemoteModel.actions.setMeasureLabel(label);const group=GROUPS.find(g=>g.items.includes(label));const feedbackOnly=['DIAG','CRM'].includes(group?.key);const current=state.checklistAssessments?.[label]||{};
 try{
  if(feedbackOnly&&label!=='Freier Kommentar'){await saveRemoteFeedback(group,label,'');return}
  let action='new';
  if(!feedbackOnly&&current.rating){action=await window.VitaMeasures.chooseRepeatAction(label,remoteMeasureEntryCount(label));if(!action)return}
  const details=await window.VitaMeasures.collectDetails(label,action==='edit'?(current.comment||''):'');if(details===null)return;
  if(feedbackOnly)await saveRemoteFeedback(group,label,details);else await saveRemoteMeasure(details,action==='append',action!=='edit')
 }catch(e){vitaNotice(e.message||(feedbackOnly?'Feedback konnte nicht dokumentiert werden.':'Maßnahme konnte nicht dokumentiert werden.'))}finally{docBusy=false;remoteMeasureLabel=RemoteModel.actions.setMeasureLabel('');renderRemoteMeasures(true)}
}
async function saveRemoteFeedback(group,label,comment=''){const text=`AUSBILDER · ${group?.title||'Feedback'}: ${label}${comment?' – '+comment:''}`;const r=await fetch('/api/documentation/event',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({label:text})});if(!r.ok)throw new Error('Feedback konnte nicht gespeichert werden.');renderRemoteMeasures(true)}
function closeRemoteMeasures(){if(!remoteMeasureGroup&&GROUPS.length)remoteMeasureGroup=RemoteModel.actions.setMeasureGroup(GROUPS[0].key);remoteMeasureLabel=RemoteModel.actions.setMeasureLabel('');renderRemoteMeasures(true)}
async function saveRemoteMeasure(comment='',append=false,triggerReaction=false){
 const label=remoteMeasureLabel;if(!label)return;const response=await fetch('/api/checklist/assessment',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({label,rating:'ok',roles:[],comment,append:!!append})});const out=await response.json().catch(()=>({}));if(!response.ok||!out.ok)throw new Error(out.error||'Maßnahme konnte nicht gespeichert werden.');replaceRemoteState(out.state||state);window.VitaSmart?.showTriggerInfo?.(out.triggered);renderRemoteMeasures(true)
}

async function setRemoteMonitorMode(mode){patchRemoteState({displayMode:mode});syncRemoteMonitorControls();try{await fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({displayMode:mode})})}catch(e){console.warn(e)}}
async function toggleRemoteEcg(on){const patch={ecgWave:!!on,ecg4Lead:!!on,ecg12Lead:false};patchRemoteState({monitorModules:{...(state.monitorModules||{}),...patch}});syncRemoteMonitorControls();try{await fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({monitorModules:patch})})}catch(e){console.warn(e)}}
async function setRemoteRhythm(rhythm){patchRemoteState({rhythm});try{const r=await fetch('/api/rhythm',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({rhythm})});if(r.ok)replaceRemoteState(await r.json())}catch(e){console.warn(e)}syncRemoteMonitorControls()}
function syncRemoteMonitorControls(){const mode=state.displayMode||'rs';document.getElementById('remoteRsModeBtn')?.classList.toggle('active',mode==='rs');document.getElementById('remoteNfsModeBtn')?.classList.toggle('active',mode==='nfs');document.getElementById('remoteImagesModeBtn')?.classList.toggle('active',mode==='images');const ecg=document.getElementById('remoteEcgEnabled');if(ecg&&document.activeElement!==ecg)ecg.checked=!!(state.monitorModules?.ecgWave||state.monitorModules?.ecg4Lead||state.monitorModules?.ecg12Lead);const rs=document.getElementById('remoteRhythmSelect');if(rs&&document.activeElement!==rs)rs.value=state.rhythm||'sinus'}

function formatRemoteElapsed(sec){sec=Math.max(0,Math.round(Number(sec)||0));const m=Math.floor(sec/60),s=sec%60;return String(m).padStart(2,'0')+':'+String(s).padStart(2,'0')}
function remoteStatusModeLabel(mode){return ({rs:'RS-Monitor',nfs:'NFS-Monitor',images:'Fallbilder'})[String(mode||'rs')]||'RS-Monitor'}
function remoteQuickActionsList(){
  const items=(window.remoteScenarioItems||[]).slice(0,4).map((item,i)=>({kind:'scenario',index:i,title:item.name||('Szenario '+(i+1)),subtitle:item.description||'Fallimpuls auslösen',cls:item.cls||'custom'}));


  return items.slice(0,6);
}
function remoteQuickActionButton(item){
  const clsMap={worse:'worse',better:'better',critical:'critical',stabilize:'stabilize',custom:'critical',tool:'tool'};
  const cls=clsMap[item.cls]||'tool';
  if(item.kind==='scenario') return `<button type="button" class="remote-quick-btn ${cls}" onclick="triggerRemoteScenario(${item.index},this)"><span>${esc(item.title)}</span><small>${esc(item.subtitle||'')}</small></button>`;
  if(item.action==='marker') return `<button type="button" class="remote-quick-btn tool" onclick="triggerRemoteTool('marker',this)"><span>${esc(item.title)}</span><small>${esc(item.subtitle||'')}</small></button>`;
  return `<button type="button" class="remote-quick-btn tool" onclick="triggerRemoteTool('hold',this)"><span>${esc(item.title)}</span><small>${esc(item.subtitle||'')}</small></button>`;
}
async function refreshRemoteDashboardData(){
  if(remoteDashboardLoading||!state.running)return;
  remoteDashboardLoading=true;
  try{
    const requests=[fetch('/api/recording/analysis',{cache:'no-store'}).then(r=>r.ok?r.json():{events:[]}).catch(()=>({events:[]}))];
    const canLoadDevices=!!window.VitaSimDeviceHub?.state?.canManage;
    if(canLoadDevices){
      requests.push(fetch('/api/devices',{cache:'no-store'}).then(r=>r.ok?r.json():{devices:[]}).catch(()=>({devices:[]})));
      requests.push(fetch('/api/audio-devices',{cache:'no-store'}).then(r=>r.ok?r.json():{devices:[]}).catch(()=>({devices:[]})));
    }
    const results=await Promise.all(requests);
    remoteRecordingAnalysis=results[0]||{events:[]};
    const hubState=window.VitaSimDeviceHub?.state||{};
    remoteDeviceSummary={browser:Array.isArray(hubState.devices)?hubState.devices:[],simulation:results[1]?.devices||[],audio:results[2]?.devices||[]};
  }catch(e){console.warn('dashboard refresh',e)}
  finally{remoteDashboardLoading=false;renderRemoteDashboard()}
}
function formatTransitionLabel(key){return ({hr:'HF',spo2:'SpO₂',rr:'AF',systolic:'RR syst.',diastolic:'RR diast.',temp:'Temp',etco2:'EtCO₂',glucose:'BZ'})[key]||key}
function formatRemoteCompactEvent(text){
  const raw=String(text||'').trim();
  const m=raw.match(/^(?:DOKUMENTIERT|OK|NOK|OFFEN):\s*(.*?)(?:\s+\[[^\]]+\])?(?:\s+–\s+Kommentar:\s*(.*))?$/i);
  if(!m)return raw;
  const label=(m[1]||'').trim(),comment=(m[2]||'').trim();
  if(!comment)return label;
  const parts=comment.split(/\s*·\s*/).map(x=>x.trim()).filter(Boolean).map(part=>{
    let mm=part.match(/^Flow\s*\(l\/min\)\s*:\s*(.+)$/i);if(mm)return `Flow ${mm[1]} l/min`;
    mm=part.match(/^Applikation\s*:\s*(.+)$/i);if(mm)return mm[1];
    mm=part.match(/^(?:Methode|Hilfsmittel|Modus|Gerät|Technik)\s*:\s*(.+)$/i);if(mm)return mm[1];
    mm=part.match(/^[^:]{2,40}:\s*(.+)$/);if(mm)return mm[1];
    return part;
  });
  return [label,...parts].filter(Boolean).join(', ');
}

function renderVitaChronology(){
 const host=document.getElementById('vitaChronology');if(!host)return;
 const filter=document.getElementById('vitaChronologyFilter')?.value||'all';
 const events=Array.isArray(remoteRecordingAnalysis?.events)?remoteRecordingAnalysis.events:[];
 const list=events.filter(e=>e&&e.label).filter(e=>{
   const label=String(e.label);
   if(filter==='all')return true;
   const measure=/^(?:DOKUMENTIERT|OK|NOK|OFFEN):/i.test(label);
   return filter==='measures'?measure:!measure;
 }).slice(-3).reverse();
 host.innerHTML=list.length?list.map(e=>{
   const label=String(e.label||'Ereignis'),measure=/^(?:DOKUMENTIERT|OK|NOK|OFFEN):/i.test(label);
   return `<div class="vita-chrono-row ${measure?'measure':'event'}"><time>${formatRemoteElapsed(e.t)}</time><div><b>${esc(formatRemoteCompactEvent(label))}</b><small>${measure?'Maßnahme dokumentiert':'Szenario / Ereignis'}</small></div><span aria-hidden="true">${measure?'✓':'●'}</span></div>`;
 }).join(''):'<div class="remote-doc-empty">Noch keine Ereignisse aufgezeichnet.</div>';
}
function renderRemoteDocumentation(){renderVitaChronology();const host=document.getElementById('remoteDocumentationList');if(!host)return;const rows=Object.entries(state.checklistAssessments||{}).filter(([,x])=>x&&x.rating).sort((a,b)=>Number(b[1]?.updatedAt||0)-Number(a[1]?.updatedAt||0)).slice(0,3);host.innerHTML=rows.length?rows.map(([label,x])=>`<div class="remote-doc-row"><div><b>${esc(label)}</b><small>${x.comment?esc(x.comment):'Dokumentiert'}${Number(x.entryCount)>1?' · '+Number(x.entryCount)+'×':''}</small></div><span class="remote-doc-badge">✓</span></div>`).join(''):'<div class="remote-doc-empty">Noch keine Maßnahmen dokumentiert.</div>';const last=document.getElementById('remoteLastEventInline'),events=(Array.isArray(remoteRecordingAnalysis?.events)?remoteRecordingAnalysis.events:[]).filter(row=>{const label=String(row?.label||'');return !/^Reaktion(?:\s+auf|:)/i.test(label)&&!/^Automatik:/i.test(label)}).slice(-3).reverse();if(last){last.innerHTML=events.length?events.map(row=>`<div class="remote-inline-event"><time>${formatRemoteElapsed(row.t)}</time><b>${esc(formatRemoteCompactEvent(row.label||'Ereignis'))}</b></div>`).join(''):'<div class="remote-inline-event"><time>--:--</time><b>Noch kein Ereignis</b></div>'}}

function renderRemoteDashboard(force=false){
  if(trainingUi?.hidden)return;
  const dev=state.activeDevelopment||null,transitions=state.transitions&&typeof state.transitions==='object'?state.transitions:{};
  const devElapsed=dev?Math.max(0,(Date.now()-Number(dev.startedAt||Date.now()))/1000):0,devDuration=dev?Math.max(0,Number(dev.duration)||0):0,progress=dev?Math.max(0,Math.min(100,devDuration?devElapsed/devDuration*100:0)):0;
  const recent=(Array.isArray(remoteRecordingAnalysis?.events)?remoteRecordingAnalysis.events:[]).slice(-3).reverse();
  const hubState=window.VitaSimDeviceHub?.state||{},browserOnline=(remoteDeviceSummary.browser||[]).filter(x=>x&&x.online),simOnline=(remoteDeviceSummary.simulation||[]).filter(x=>x&&x.connected),audioOnline=(remoteDeviceSummary.audio||[]).filter(x=>x&&x.connected);
  const sig=JSON.stringify([state.running,state.paused,state.elapsed,state.activeDevelopment,state.transitions,state.checklistAssessments,window.remoteScenarioItems?.map(x=>[x.name,x.description,x.cls]),recent,browserOnline.map(x=>[x.id,x.online]),simOnline.map(x=>[x.name,x.connected]),audioOnline.map(x=>[x.name,x.connected])]);
  if(!force&&sig===remoteDashboardSignature)return;remoteDashboardSignature=sig;
  renderRemoteDocumentation();
  const browserCount=Math.max(browserOnline.length,Number(hubState.onlineCount)||0),totalConnected=browserCount+simOnline.length+audioOnline.length,topDevice=document.getElementById('remoteDeviceTopPill');if(topDevice){topDevice.hidden=false;topDevice.textContent=`${totalConnected} ${totalConnected===1?'Gerät':'Geräte'} verbunden`; }
}

let vitaLastTrainerHintAt=0;
function renderTrainerHintNotice(){
  const h=state.trainerHint;
  if(!h||!h.at||h.at===vitaLastTrainerHintAt||!state.running)return;
  vitaLastTrainerHintAt=h.at;
  if(typeof vitaNotice==='function')vitaNotice('Patientendarsteller: '+h.text);
}
function renderRemoteProcessStatus(){
  renderTrainerHintNotice();
  const host=document.getElementById('remoteProcessStatus'),labelEl=document.getElementById('remoteProcessLabel'),timeEl=document.getElementById('remoteProcessTime'),fillEl=document.getElementById('remoteProcessFill');if(!host||!labelEl||!timeEl||!fillEl)return;
  host.hidden=!state.running;if(!state.running)return;
  const transitions=Object.values(state.transitions||{}).filter(t=>t&&Number(t.duration)>0);
  if(!transitions.length){const origin=document.getElementById('remoteProcessOrigin');if(origin)origin.textContent='';labelEl.textContent='Keine aktive Änderung';timeEl.textContent='';fillEl.style.width='0%';host.classList.add('idle');return;}
  host.classList.remove('idle');
  const duration=Math.max(...transitions.map(t=>Number(t.duration)||0));
  const elapsed=Math.max(...transitions.map(t=>Math.min(Number(t.duration)||0,Number(t.elapsed)||0)));
  const pct=duration>0?Math.max(0,Math.min(100,(elapsed/duration)*100)):0;
  const remaining=Math.max(0,Math.ceil(duration-elapsed));
  const active=state.activeDevelopment;let label=active?.label||'';
  if(!label){const ev=String(state.event||'');label=/^Wertänderung:/i.test(ev)?ev.replace(/^Wertänderung:\s*/i,''):'Wertänderung läuft';}
  const origin=document.getElementById('remoteProcessOrigin');if(origin){const ev=String(state.event||'');const auto=/^Automatik:|Trigger/i.test(ev);origin.textContent=(active?.key?(auto?'Automatisch ausgelöst':'Fallentwicklung läuft'):'Manuelle Wertänderung')+(active?.actorHint?' · Darsteller: '+active.actorHint:'');}labelEl.textContent=label;timeEl.textContent=remaining+' s';fillEl.style.width=pct.toFixed(1)+'%';
}
function arrangeCprWorkspace(){
  const layout=document.getElementById('algorithmCaseLayout');
  const controls=layout?.parentElement;
  const grid=document.getElementById('vitalsGrid');
  const editor=document.getElementById('remoteSliderEditor');
  const picker=controls?.querySelector('.vital-picker');
  if(!layout||!controls||!grid||!editor||!picker)return;
  // For CPR the controls belong *after* the checklist; other scenarios keep the old top position.
  if(remoteCaseMode==='algorithm'){
    layout.after(grid,editor,picker);
  }else{
    controls.prepend(grid,editor);
    layout.before(picker);
  }
}
function arrangeCprDocumentation(){
  const dock=document.getElementById('cprDocumentationDock');
  const chronology=document.querySelector('#trainingUi .vita-chronology-wrap');
  const original=document.querySelector('#trainingUi .remote-scenarios-standalone');
  if(!dock||!chronology||!original)return;
  const cpr=remoteCaseMode==='algorithm';
  dock.hidden=!cpr;
  if(cpr){
    if(chronology.parentElement!==dock)dock.append(chronology);
  }else if(chronology.parentElement!==original){
    original.append(chronology);
  }
}
function render(){
  const running=!!state.running;
  applyRemoteInstructorRole(normalizeInstructorRole(window.VitaSimDeviceHub?.state?.device?.roles));
  caseName.textContent=remoteInstructorRole==='instructor-evaluation'?(state.running?(state.caseName||'Laufendes Szenario'):'Warten auf das nächste Szenario'):(state.caseName||'VitaSim Fernbedienung');
  timer.textContent=fmt(state.elapsed);
  renderRemoteProcessStatus();
  const vals={hr:Math.round(state.hr||0),spo2:Math.round(state.spo2||0),rr:Math.round(state.rr||0),sys:Math.round(state.systolic||0),dia:Math.round(state.diastolic||0),temp:Number(state.temp||0).toFixed(1),etco2:Number(state.etco2||0).toFixed(1),glucose:Math.round(state.glucose||0)};
  Object.entries(vals).forEach(([id,v])=>{const el=document.getElementById(id);if(el&&document.activeElement!==el)el.value=v});
  renderRemoteVitalDisplays();syncRemoteValueEditor();updateRemoteTopStatus();
  const cprBeforeRosc=remoteCaseMode==='algorithm'&&!state.cprRoscActive;
  document.body.classList.toggle('cpr-before-rosc',cprBeforeRosc);
  document.body.classList.toggle('cpr-rosc-active',remoteCaseMode==='algorithm'&&!!state.cprRoscActive);
  arrangeCprWorkspace();
  arrangeCprDocumentation();
  trainingUi.hidden=!running;prepSection.hidden=true;
  const fab=document.getElementById('remoteAnamFab');if(fab)fab.hidden=!running||remoteInstructorRole==='instructor-evaluation';
  const scenarioBadge=document.getElementById('remoteActiveScenario'),scenarioLabel=document.getElementById('remoteActiveScenarioLabel');
  const activeScenario=running&&state.activeDevelopment&&String(state.activeDevelopment.label||'').trim()?String(state.activeDevelopment.label).trim():'';
  if(scenarioBadge){scenarioBadge.hidden=!activeScenario;if(scenarioLabel)scenarioLabel.textContent=activeScenario;}
  syncTrainingPause();document.querySelector('.remote-training-indicator')?.classList.toggle('paused',!!state.paused);
  remoteWasRunning=running;syncVitalPickerFromState();
  if(running){if(!GROUPS.length)loadRemoteMeasureCatalog(false);renderRemoteMeasures();renderLiveCritical();renderRemoteDashboard();}
  else{remoteDashboardSignature='';}
  applyVitalVisibility();syncRemoteMonitorControls();updatePulseOximeterButton();
  const roscToggle=document.getElementById('cprRoscToggle');
  if(roscToggle){roscToggle.checked=!!state.cprRoscActive;roscToggle.disabled=!!state.cprRoscActive}
  const roscCard=document.querySelector('.cpr-rosc-card');
  if(roscCard)roscCard.classList.toggle('cpr-rosc-active',!!state.cprRoscActive);
  const roscText=document.querySelector('.cpr-rosc-label small');
  if(roscText)roscText.textContent=state.cprRoscActive?'ROSC aktiviert · Kacheln freigegeben; Messwerte einzeln aktivieren · Verlauf läuft':'Ohne ROSC: CPR-Training beenden. Mit ROSC: Kacheln zur manuellen Messwertfreigabe und Dokumentation anzeigen.';
}
async function loadPresets(){try{presets=await fetch('/api/presets',{cache:'no-store'}).then(r=>r.json());presetSelect.innerHTML=presets.map(p=>`<option value="${esc(p.id)}">${esc(p.name||p.id)}</option>`).join('');const qp=new URLSearchParams(location.search).get('preset');const preferred=qp&&presets.some(p=>p.id===qp)?qp:(state.selectedPreset&&presets.some(p=>p.id===state.selectedPreset)?state.selectedPreset:(presets[0]?.id||''));presetSelect.value=preferred;presetSelect.addEventListener('change',()=>selectPreset(presetSelect.value));remoteVariantSelect.addEventListener('change',async()=>{casePresentationPrepared=false;startCaseBtn.hidden=false;presentCaseBtn.textContent='▣ Vorschau am Monitor';await fetch('/api/case-intro',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({visible:false})}).catch(()=>{});});await selectPreset(preferred)}catch(e){casePreview.innerHTML='<div class="prep-note">Fallvorlagen konnten nicht geladen werden.</div>';startCaseBtn.disabled=true}}
async function selectPreset(id){replaceSelectedPreset(presets.find(p=>p.id===id)||null);RemoteModel.actions.beginPreset(selectedPreset);caseImageIndex=0;casePresentationPrepared=false;patchRemoteUi({caseImageIndex:0,casePresentationPrepared:false});const variant=document.getElementById('remoteVariantSelect');if(variant)variant.innerHTML='<option value="">Standard</option>'+((selectedPreset?.variants||[]).map((v,i)=>`<option value="${i}">${esc(v.name||('Variante '+(i+1)))}</option>`).join(''));if(startCaseBtn)startCaseBtn.hidden=false;if(presentCaseBtn){presentCaseBtn.disabled=false;presentCaseBtn.classList.remove('active');presentCaseBtn.textContent='▣ Vorschau am Monitor'}if(caseStartHint)caseStartHint.textContent='Die Vorschau ist in dieser Ansicht integriert. Monitorvorschau optional; Fall starten beginnt direkt.';renderCasePreview()}
const ANAM_LABELS={sample:{S:'Symptome / Beschwerden',A:'Allergien',M:'Medikation',P:'Patientenvorgeschichte',L:'Letztes',E:'Ereignis',R:'Risikofaktoren'},opqrst:{O:'Beginn',P:'Provokation / Linderung',Q:'Charakter',R:'Region / Ausstrahlung',S:'Stärke',T:'Zeit / Verlauf'}};
function remoteAnamBlock(title,keys,obj,type){return `<details class="trainer-anam" data-anam-kind="${type}" ${type==='sample'?'open':''}><summary><span class="trainer-anam-icon">${type==='sample'?'♙':'◉'}</span><span><b>${title}</b><small>${type==='sample'?'Patientenanamnese':'Symptomanalyse'}</small></span><span class="trainer-chevron">⌄</span></summary><div class="trainer-anam-list">${keys.map(k=>`<div class="trainer-anam-row"><b>${k}</b><div><small>${ANAM_LABELS[type][k]}</small><span>${esc(obj[k]||'–')}</span></div></div>`).join('')}</div></details>`}
function caseAnamPreview(p){const sm={...(p.sample||{})},oq={...(p.opqrst||{})};return `<div class="trainer-anam-controls"><b>Patienteninformationen</b><button type="button" onclick="toggleRemoteTrainerAll(this)">Alles anzeigen</button></div><div class="trainer-anam-stack">${remoteAnamBlock('SAMPLE(R)',['S','A','M','P','L','E','R'],sm,'sample')}${remoteAnamBlock('OPQRST',['O','P','Q','R','S','T'],oq,'opqrst')}</div>`}
function toggleRemoteTrainerAll(btn){const root=btn.closest('.trainer-anam-controls')?.nextElementSibling;if(!root)return;const all=[...root.querySelectorAll('details.trainer-anam')],expand=all.some(x=>!x.open);all.forEach(x=>x.open=expand);btn.textContent=expand?'Alle einklappen':'Alles anzeigen'}
function renderRemoteAnamnesisSheet(){
  const host=document.getElementById('remoteAnamSheetBody');if(!host)return;
  const sample=extras?.sample||{};
  const markup='<dl class="remote-sample-list">'+Object.entries(ANAM_LABELS.sample).map(([key,label])=>`<div class="remote-sample-row"><dt><b>${key}</b><span>${esc(label)}</span></dt><dd>${esc(sample[key]||'–')}</dd></div>`).join('')+'</dl>';
  if(host._anamMarkup!==markup){host._anamMarkup=markup;host.innerHTML=markup;}
}
function toggleRemoteAnamnesis(force){const sheet=document.getElementById('remoteAnamSheet'),fab=document.getElementById('remoteAnamFab');if(!sheet)return;const open=typeof force==='boolean'?force:sheet.hidden;sheet.hidden=!open;if(fab){fab.textContent='A';fab.classList.toggle('open',open);fab.setAttribute('aria-expanded',open?'true':'false');fab.setAttribute('aria-label',open?'Anamnese schließen':'Anamnese öffnen');fab.title=open?'Anamnese schließen':'Anamnese';}if(open)renderRemoteAnamnesisSheet();}
function renderCasePreview(){const p=selectedPreset;if(!p){casePreview.innerHTML='<div class="prep-note">Kein Fall verfügbar.</div>';startCaseBtn.disabled=true;return}startCaseBtn.disabled=false;const images=(Array.isArray(p.introImages)?p.introImages:p.images||[]).filter(Boolean);const img=images[caseImageIndex];casePreview.innerHTML=`<h3>${esc(p.name||p.id)}</h3><div class="vitasim-info-block vita-instructor-situation trainer-situation"><span>3S – Ausgangssituation</span><p><b>Szene:</b> ${esc(p.scene||'–')}<br><b>Sicherheit:</b> ${esc(p.safety||'–')}<br><b>Situation:</b> ${esc(p.situation||p.caseText||p.description||'–')}</p></div>${caseAnamPreview(p)}${p.instructorText?`<div class="vitasim-info-block" style="margin-top:10px"><span>04 · Hinweise für Ausbilder</span><p>${esc(p.instructorText)}</p></div>`:''}${images.length?`<div class="case-images"><div class="case-image-frame"><img src="/case-images/${encodeURIComponent(img)}" alt="Fallbild"></div><div class="case-image-nav"><button type="button" onclick="casePrev()" ${caseImageIndex===0?'disabled':''}>←</button><span>Bild ${caseImageIndex+1}/${images.length}</span><button type="button" onclick="caseNext()" ${caseImageIndex===images.length-1?'disabled':''}>→</button></div></div>`:''}`}
async function syncCaseImageToMonitor(){
  if(!casePresentationPrepared)return;
  try{await fetch('/api/case-image',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({index:caseImageIndex})})}catch{}
}
async function casePrev(){if(caseImageIndex>0){caseImageIndex--;renderCasePreview();await syncCaseImageToMonitor()}}
async function caseNext(){const n=(selectedPreset?.introImages||selectedPreset?.images||[]).length;if(caseImageIndex<n-1){caseImageIndex++;renderCasePreview();await syncCaseImageToMonitor()}}
async function saveRemoteParticipants(){
 const trainees=[1,2,3].map(i=>document.getElementById('rtName'+i)?.value.trim()||'');
 const traineeRoles=[1,2,3].map(i=>document.getElementById('rtRole'+i)?.value||'PO');
 const p=selectedPreset||{};
 const r=await fetch('/api/debriefing/session/save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({caseName:p.name||'',trainees,traineeRoles,exercisePurpose:document.getElementById("remoteExercisePurpose")?.value||"",caseDescription:[p.scene&&'3S – Szene: '+p.scene,p.safety&&'3S – Sicherheit: '+p.safety,(p.situation||p.caseText)&&'3S – Situation: '+(p.situation||p.caseText)].filter(Boolean).join('\n\n')||p.description||'',caseInstructorText:p.instructorText||'',sample:p.sample||{},opqrst:p.opqrst||{},attributions:{},reflections:[],learningPoints:[],summary:''})});
 if(!r.ok)throw Error('Teilnehmende konnten nicht gespeichert werden.');
}
async function ensureRemotePresetApplied(){
 if(!selectedPreset||state.running)return;
 let r=await fetch('/api/preset/apply',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:selectedPreset.id,variantIndex:remoteVariantSelect.value===''?null:Number(remoteVariantSelect.value)})});
 if(!r.ok)throw new Error('Fall konnte nicht geladen werden.');replaceRemoteState(await r.json());await saveRemoteParticipants();
}
async function presentSelectedCase(){
 if(!selectedPreset||state.running)return;presentCaseBtn.disabled=true;
 try{
  if(!casePresentationPrepared){await ensureRemotePresetApplied();caseImageIndex=0;const images=(Array.isArray(selectedPreset.introImages)?selectedPreset.introImages:selectedPreset.images||[]).filter(Boolean);if(images.length){await fetch('/api/case-image',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({index:0})});await fetch('/api/case-intro',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({visible:true})});}casePresentationPrepared=true;presentCaseBtn.classList.add('active');presentCaseBtn.textContent='× Vorschau ausblenden';caseStartHint.textContent='Monitorvorschau aktiv. Fall starten kann jederzeit direkt erfolgen.';}
  else{await fetch('/api/case-intro',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({visible:false})});casePresentationPrepared=false;presentCaseBtn.classList.remove('active');presentCaseBtn.textContent='▣ Vorschau am Monitor';caseStartHint.textContent='Monitorvorschau ausgeblendet. Die Fallvorschau bleibt hier sichtbar.';}
 }catch(e){vitaNotice(e.message||'Fallvorschau konnte nicht vorbereitet werden.')}finally{presentCaseBtn.disabled=false}
}
function checkRemoteCaseBeforeStart(p){
 const notes=[];if(!p)return ['Kein Fall ausgewählt.'];
 if(!String(p.name||'').trim())notes.push('Falltitel fehlt.');
 if(!String(p.scene||p.situation||p.caseText||'').trim())notes.push('3S-/Situationsbeschreibung fehlt.');
 const valid={hr:[20,260],spo2:[30,100],rr:[0,70],systolic:[30,280],diastolic:[20,190],temp:[25,43],etco2:[0,100],glucose:[10,700]};
 Object.entries(valid).forEach(([k,[min,max]])=>{const v=p.values?.[k];
  const cpr=p.caseMode==='algorithm'||/^(cpr|reanimation)(?:\b|[-_])/i.test(p.algorithmId||'')||/\b(CPR|Reanimation)\b/i.test(p.name||'');
  if(cpr&&['hr','systolic','diastolic'].includes(k)&&(v===0||v==='0'))return;
  if(v===undefined||v===null||v==='')notes.push('Wert '+k+' fehlt.');else if(!Number.isFinite(Number(v))||Number(v)<min||Number(v)>max)notes.push('Wert '+k+' auffällig: '+v);});
 const possible=new Set(['worse','better','critical','stabilize',...(p.customDevelopments||[]).map((_,i)=>'custom:'+i)]);
 (p.autoTriggers||[]).filter(t=>t.enabled!==false).forEach((t,i)=>{const name=t.name||'Trigger '+(i+1);if(!t.action?.event||!possible.has(t.action.event))notes.push(name+': Zielereignis prüfen.');if(!(t.conditions||[]).length&&!t.condition)notes.push(name+': keine Bedingung.');});
 return notes;
}
async function startSelectedCase(){
 if(!selectedPreset||state.running)return;
 const issues=checkRemoteCaseBeforeStart(selectedPreset),box=document.getElementById('remoteCasePreflight');
 if(box){box.hidden=!issues.length;box.textContent=issues.length?'Fallprüfung: '+issues.join(' · '):'';}
 if(issues.length&&!window.confirm('Fallprüfung: '+issues.join('\n')+'\n\nTrotzdem starten?'))return;startCaseBtn.disabled=true;startCaseBtn.textContent='Fall wird gestartet …';
 try{
  if(!casePresentationPrepared)await ensureRemotePresetApplied();
  await saveRemoteParticipants().catch(()=>{});
  await fetch('/api/case-intro',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({visible:false})}).catch(()=>{});
  const r=await fetch('/api/recording/start',{method:'POST'});if(!r.ok)throw new Error('Training konnte nicht gestartet werden.');await saveRemoteParticipants();replaceRemoteState(await fetch('/api/state',{cache:'no-store'}).then(x=>x.json()));casePresentationPrepared=false;presentCaseBtn.classList.remove('active');presentCaseBtn.textContent='▣ Vorschau am Monitor';await loadExtras();await loadAssessmentSession();await refreshRemoteDashboardData();render();
 }catch(e){vitaNotice(e.message||'Training konnte nicht gestartet werden.')}finally{startCaseBtn.disabled=false;startCaseBtn.textContent='▶ Fall starten'}
}

// Debriefing-/Print-Logik: siehe /js/remote/debriefing.js

applyRemoteInstructorRole(remoteInstructorRole);renderVitalPicker();syncRemoteValueEditor();updateRemoteTopStatus();
const es=new EventSource('/events');es.onmessage=e=>{try{const m=JSON.parse(e.data),s=m.state||m,changedPreset=s.selectedPreset!==state.selectedPreset;replaceRemoteState(s);if(changedPreset)loadExtras();render();conn.textContent='Verbunden'}catch{}};es.onerror=()=>conn.textContent='Verbindung …';
fetch('/api/state',{cache:'no-store'}).then(r=>r.json()).then(async s=>{replaceRemoteState(s);render();await loadPresets();if(state.running){await loadExtras();await loadRemoteMeasureCatalog(true);await refreshRemoteDashboardData();await loadAssessmentSession();renderRemoteMonitorImages(extras||{});renderRemoteSounds(extras||{});renderRemoteMeasures(true);renderRemoteDocumentation();renderLiveCritical();renderRemoteDashboard();render();}else{await loadAssessmentSession();}});setInterval(()=>{if(state.running)loadExtras()},1800);setInterval(()=>{if(state.running)refreshRemoteDashboardData()},2500);

setTimeout(()=>loadRemoteMeasureCatalog(false),60);
  renderRemoteDocumentation();
