import {BrowserQRCodeReader} from '@zxing/browser';
import {zipSync} from 'fflate';
import {QRCode,parseCsv,parseXlsx,normalizeRoster} from './extras.js';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const opts=xs=>xs.map(x=>`<option value="${esc(x[0])}">${esc(x[1])}</option>`).join('');
const normalizedQr=v=>{let x=String(v||'').trim().replace(/[\u200B-\u200D\uFEFF]/g,'').replace(/\s+/g,'');try{if(/^https?:\/\//i.test(x)){const u=new URL(x);x=u.searchParams.get('qr')||u.searchParams.get('token')||x}}catch{}const m=/^RS1:?([0-9a-f]{48})$/i.exec(x);return m?'RS1:'+m[1].toLowerCase():x};
let me,baseMe,sessions=[],session=null,attempts=[],adminCandidates=[],tab='',importRows=[],qrStream=null,scanRunning=false,drawCandidate=null,drawToken='',drawManualVerified=false,observerCandidates=[];const selectedIdentities=new Map();const stationDraftInputs=new Map();
const isAdmin=()=>me?.role==='admin',canPractice=()=>['admin','examiner'].includes(me?.role),canCommission=()=>['admin','commission'].includes(me?.role),canObserve=()=>isAdmin()||me?.permissions?.includes('question_observer');
const name=a=>`${a.first_name} ${a.last_name}`;
const label=a=>`${name(a)} · ${a.birth_date}`;
let toastTimer=null;
function notice(message){
 const el=$('alert');if(!el)return;
 clearTimeout(toastTimer);el.textContent=String(message||'');
 if(!message){el.classList.remove('visible','toast-error');return;}
 const isError=/fehl|ungültig|nicht|gesperrt|ausständig|abgelehnt|problem|konnte|erforderlich|HTTP|Error/i.test(String(message));
 el.classList.toggle('toast-error',isError);el.classList.add('visible');
 toastTimer=setTimeout(()=>{el.classList.remove('visible');el.textContent='';},isError?5500:3000);
}

function dialogBox(message,{input=false,danger=false}={}){
 return new Promise(resolve=>{
  const overlay=document.createElement('div');overlay.className='rs-modal-overlay';overlay.setAttribute('role','presentation');
  const pane=document.createElement('section');pane.className='rs-modal';pane.setAttribute('role','dialog');pane.setAttribute('aria-modal','true');
  const title=document.createElement('h2');title.textContent=danger?'Bitte bestätigen':'Bestätigung';pane.append(title);
  const text=document.createElement('p');text.className='rs-modal-text';text.textContent=message;pane.append(text);
  let field;
  if(input){field=document.createElement('textarea');field.rows=3;field.className='rs-modal-input';field.setAttribute('aria-label','Eingabe');pane.append(field)}
  const buttons=document.createElement('div');buttons.className='rs-modal-actions';
  const cancel=document.createElement('button');cancel.type='button';cancel.className='secondary-button';cancel.textContent='Abbrechen';
  const accept=document.createElement('button');accept.type='button';accept.textContent='Bestätigen';
  if(danger)accept.className='danger-button';buttons.append(cancel,accept);pane.append(buttons);overlay.append(pane);document.body.append(overlay);
  const done=v=>{document.removeEventListener('keydown',onKey);overlay.remove();resolve(v)};
  const onKey=e=>{if(e.key==='Escape')done(input?null:false)};
  document.addEventListener('keydown',onKey);cancel.onclick=()=>done(input?null:false);accept.onclick=()=>done(input?field.value:true);
  overlay.onclick=e=>{if(e.target===overlay)done(input?null:false)};
  (field||accept).focus();
 });
}
const askConfirm=(message,opts={})=>dialogBox(message,opts);
const askPrompt=message=>dialogBox(message,{input:true});

async function api(path,method='GET',data){const headers={'accept':'application/json'};if(data!==undefined)headers['content-type']='application/json';const r=await fetch(path,{method,headers,credentials:'same-origin',body:data===undefined?undefined:JSON.stringify(data)});let j;try{j=await r.json()}catch{throw Error(`HTTP ${r.status} – keine gültige JSON-Antwort`)}if(!r.ok)throw Error(j.error||`HTTP ${r.status}`);return j}
const attemptOptions=()=>opts((attempts.length?attempts:observerCandidates).map(a=>[a.id,label(a)]));
async function loadSessions(){
 sessions=(await api('/api/sessions')).sessions;
 const years=[...new Set(sessions.map(s=>s.exam_date.slice(0,4)))].sort().reverse();
 const filter=$('yearFilter'),old=filter.value;
 filter.innerHTML='<option value="all">Alle Jahre</option>'+opts(years.map(x=>[x,x]));
 filter.value=years.includes(old)?old:'all';
 showSessions();$('manageSessions').hidden=!isAdmin();$('manageCatalog').hidden=!isAdmin();document.querySelectorAll('[data-home-tab]').forEach(b=>{b.hidden=!isAdmin()&&b.dataset.homeTab!=='appointments';});
}
function showSessions(){
 const y=$('yearFilter').value,q=$('sessionSearch').value.toLocaleLowerCase('de-AT').trim();
 const filtered=sessions.filter(s=>(y==='all'||s.exam_date.startsWith(y))&&(`${s.title} ${s.venue}`.toLocaleLowerCase('de-AT').includes(q)));
 $('sessionCards').innerHTML=filtered.map(s=>`<div class="session-entry"><button class="session-card" data-sid="${esc(s.id)}"><strong>${esc(s.title)}</strong><span>${esc(s.exam_date)} · ${esc(s.venue)}</span><span class="pill">${esc(s.status)}</span><span aria-hidden="true">›</span></button>${isAdmin()?`<div class="session-actions"><button type="button" class="close-session" data-close-sid="${esc(s.id)}" ${s.status==='closed'?'disabled':''}>${s.status==='closed'?'Abgeschlossen':'Termin abschließen'}</button><button type="button" class="archive-session" data-archive-sid="${esc(s.id)}">Archivieren</button></div>`:''}</div>`).join('')||'<p>Keine Termine für diesen Filter.</p>';
 $('sessionCards').querySelectorAll('[data-sid]').forEach(b=>b.onclick=()=>openSession(b.dataset.sid));
 $('sessionCards').querySelectorAll('[data-archive-sid]').forEach(b=>b.onclick=()=>archiveSession(b.dataset.archiveSid));
 $('sessionCards').querySelectorAll('[data-close-sid]').forEach(b=>b.onclick=()=>closeSession(b.dataset.closeSid));
}

async function closeSession(id){
 const current=sessions.find(x=>x.id===id);if(!current)return;
 if(!await askConfirm(`Prüfungstermin ${current.title} abschließen?\n\nAlle aktiven Teilnehmer müssen ein abgeschlossenes Kommissionsprotokoll besitzen. Danach sind neue Bewertungen gesperrt.`,{danger:true}))return;
 try{const result=await api(`/api/sessions/${id}/close`,'POST',{confirm:'ABSCHLIESSEN'});await loadSessions();notice(`Prüfungstermin abgeschlossen (${result.completed} Protokolle).`)}catch(e){notice(e.message)}
}

async function archiveSession(id){
 const s=sessions.find(x=>x.id===id);if(!s)return;
 if(!await askConfirm(`Prüfungstermin „${s.title}“ aus der aktiven Terminliste entfernen?\n\nAlle zugehörigen Prüfungsdaten werden archiviert und bleiben für die spätere Datenbereinigung erhalten.`))return;
 const answer=await askPrompt(`Zur Bestätigung den Text ARCHIVIEREN eingeben:`);
 if(answer!=='ARCHIVIEREN')return;
 try{await api(`/api/sessions/${id}/archive`,'POST',{confirm:'ARCHIVIEREN'});await loadSessions();notice('Termin archiviert. Daten bleiben für die Nachvollziehbarkeit gespeichert.')}catch(e){notice(e.message)}
}
function changeHomeTab(which){
 for(const [tabId,panelId] of [['appointments','homeAppointments'],['sessions','homeSessions'],['catalog','homeCatalog'],['users','homeUsers'],['archive','homeArchive']]){
  $(panelId).hidden=which!==tabId;
  document.querySelector(`[data-home-tab="${tabId}"]`)?.classList.toggle('active',which===tabId);
 }
 if(which==='archive')loadArchive().catch(e=>notice(e.message));
 if(which==='users')showUsers().catch(e=>notice(e.message));
}
async function loadArchive(){if(!isAdmin())return;const data=await api('/api/sessions/archived');
 $('archivedSessions').innerHTML=data.sessions.map(x=>`<div class="report-entry"><div><strong>${esc(x.title)}</strong><span class="meta">${esc(x.exam_date)} · ${esc(x.venue)} · archiviert</span></div><button data-archived="${esc(x.id)}" type="button">Protokolle anzeigen</button></div>`).join('')||'<p>Keine archivierten Termine.</p>';
 $('archivedSessions').querySelectorAll('[data-archived]').forEach(b=>b.onclick=()=>openArchivedReports(b.dataset.archived));
}
async function openArchivedReports(id){
 const results=await api(`/api/sessions/${id}/archived-reports`);
 $('archivedSessions').innerHTML=`<button id="archiveBack" type="button" class="secondary-button">← Archivübersicht</button><h3>Abgeschlossene Protokolle</h3>`+results.reports.map(a=>`<div class="report-entry"><div><strong>${esc(a.first_name)} ${esc(a.last_name)}</strong><span class="meta">${esc(a.exam_number)}</span></div><button type="button" data-print-archive="${esc(a.id)}">Drucken / PDF</button></div>`).join('');
 $('archiveBack').onclick=()=>loadArchive().catch(e=>notice(e.message));$('archivedSessions').querySelectorAll('[data-print-archive]').forEach(b=>b.onclick=()=>printReport(b.dataset.printArchive).catch(e=>notice(e.message)));
}
async function showArchivedCandidates(){
 if(!isAdmin()||!session)return;
 const data=await api(`/api/sessions/${session.id}/archived-candidates`);
 const holder=$('archivedCandidatesList');
 holder.innerHTML=data.candidates.length?data.candidates.map(a=>`<div class="report-entry"><div><strong>${esc(a.first_name)} ${esc(a.last_name)}</strong><span class="meta">Geb. ${esc(a.birth_date)} · ${esc(a.exam_number)} · archiviert ${esc(a.archived_at)}</span></div><button type="button" class="secondary-button" data-restore="${esc(a.id)}">Wiederherstellen</button></div>`).join(''):'<p class="meta">Keine archivierten Teilnehmer in diesem Prüfungstermin.</p>';
 holder.querySelectorAll('[data-restore]').forEach(b=>b.onclick=async()=>{const id=b.dataset.restore;if(!await askConfirm('Diesen Prüfling wieder in den aktiven Prüfungstermin aufnehmen?'))return;try{await api(`/api/sessions/${session.id}/attempts/${id}/restore`,'POST',{confirm:true});await reload();notice('Prüfling wiederhergestellt.')}catch(e){notice(e.message)}});
}
async function openSession(id){
 session=sessions.find(s=>s.id===id);if(!session)return;
 me=(await api(`/api/sessions/${id}/my-role`)).user; $('who').textContent=`${me.display_name} · ${me.function||me.role}`;
 $('home').hidden=true;$('workspace').hidden=false;$('context').textContent=`${session.title} · ${session.exam_date}`;
 const available=(session.status==='closed')?(isAdmin()?['overview','reports','archivedCandidates']:['reports']):isAdmin()?['overview','station1','station2','drawing','commission','reports','admin','archivedCandidates']:me.role==='examiner'?['station1','station2']:canObserve()?['drawing']:me.role==='commission'?['commission','reports']:['overview'];
 const titles={overview:'Laufzettel',station1:'Interne Station',station2:'Trauma Station',commission:'Prüfungskommission',reports:'Prüfungsprotokolle',admin:'Verwaltung',archivedCandidates:'Archivierte Teilnehmer',drawing:'Vorbereitung Kommission'};
 $('tabs').innerHTML=available.map(t=>`<button data-tab="${t}">${titles[t]}</button>`).join('');
 $('tabs').querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>changeTab(b.dataset.tab));
 drawCandidate=null;drawToken='';drawManualVerified=false;commissionVerifiedId='';
 tab=available[0];setupSharedIdentityPickers();
 await reload();await changeTab(available[0]);
}
function refreshIdentityOptions(){
 for(const prefix of ['drawPick','commissionPick']){
  const eligible=(attempts.length?attempts:observerCandidates).filter(a=>{
   const done=a.results?([1,2].every(n=>a.results.some(r=>r.station===n&&r.status==='confirmed'&&r.legacy_scale!==20))):true;
   if(prefix==='drawPick')return done&&a.preparation_status!=='ready'&&!a.commission_closed;
   return done&&a.preparation_status==='ready'&&(!a.commission_closed||a.commission_recheck);
  });
  const select=$(`${prefix}Candidate`);if(!select)continue;
  const chosen=select.value;
  select.innerHTML='<option value="">Prüfling wählen …</option>'+opts(eligible.map(a=>[a.id,label(a)]));
  if([...select.options].some(o=>o.value===chosen))select.value=chosen;
 }
}
async function reload(){
 if(!session)return;
 attempts=(canObserve()&&!isAdmin()&&me.role==='reader')?[]:(await api(`/api/sessions/${session.id}/attempts`)).attempts;
 if(isAdmin())adminCandidates=(await api(`/api/sessions/${session.id}/candidates`)).candidates;
 if(canObserve()&&!isAdmin()&&me.role==='reader'){
  const minimal=await api(`/api/sessions/${session.id}/observer-candidates`);
  observerCandidates=minimal.candidates;
 } else observerCandidates=[];
 const cid=$('commissionCandidate').value,aid=$('adminCandidate').value;
 $('commissionCandidate').innerHTML='<option value="">Bitte auswählen</option>'+attemptOptions();
 $('adminCandidate').innerHTML='<option value="">Prüfling zur Bearbeitung wählen …</option>'+opts(adminCandidates.map(a=>[a.attempt_id,label(a)]));
 if($('correctionCandidate'))$('correctionCandidate').innerHTML='<option value="">Prüfling wählen …</option>'+attemptOptions();
 if(attempts.some(a=>a.id===cid))$('commissionCandidate').value=cid;
 if(adminCandidates.some(a=>a.attempt_id===aid))$('adminCandidate').value=aid;
 refreshIdentityOptions();
 await showTab();
}
async function changeTab(t){tab=t;document.querySelectorAll('#workspace .panel').forEach(e=>e.classList.toggle('active',e.id===t));document.querySelectorAll('[data-tab]').forEach(e=>e.classList.toggle('active',e.dataset.tab===t));await showTab()}
async function showTab(){if(!session)return;try{if(tab==='overview')showOverview();if(tab==='reports')showReports();if(tab==='station1')await showStation(1);if(tab==='station2')await showStation(2);if(tab==='commission')await showCommission();if(tab==='drawing'){if(drawCandidate)await showDrawing();else $('drawBody').innerHTML='<p class="meta">Bitte Prüfling oben per QR oder Liste auswählen und die Identität bestätigen.</p>';}if(tab==='admin'){fillPerson();await loadAssignments();}if(tab==='archivedCandidates')await showArchivedCandidates();}catch(e){notice(e.message)}}
function resultOf(a,n){return a.results?.find(x=>x.station===n)}
const negativeReason=r=>!r?.negative?'':r.ko_criterion?'K.-o.-Kriterium':r.legacy_scale===20?'Negative Altbewertung':r.points<=150?`${r.points}/200 Punkte (unter 151)`:'Negativbewertung';
const flag=r=>!r?'Offen':r.legacy_scale===20?('Alte 20-Punkte-Bewertung (nicht umgerechnet)'+(r.negative?' · negativ markiert':'')):r.negative?`⚠ ${r.status==='confirmed'?'NEGATIV BESTÄTIGT':'Negativ vorgemerkt'}`:r.status==='confirmed'?'Positiv bestätigt':'In Bearbeitung';
function showOverview(){
 let term=$('search').value.toLowerCase().trim(),only=$('negativeOnly').checked;
 const total=attempts.length,p1=attempts.filter(a=>resultOf(a,1)?.status==='confirmed'&&resultOf(a,1)?.legacy_scale!==20).length,p2=attempts.filter(a=>resultOf(a,2)?.status==='confirmed'&&resultOf(a,2)?.legacy_scale!==20).length,finished=attempts.filter(a=>a.commission_closed).length;
 $('overviewStats').innerHTML=[[total,'Teilnehmer'],[p1,'Interne Station'],[p2,'Trauma Station'],[finished,'Kommission abgeschlossen']].map(([v,k])=>`<div class="stat"><strong>${k==='Teilnehmer'?v:v+'/'+total}</strong><span>${k}</span></div>`).join('');
 $('overviewList').innerHTML=attempts.filter(a=>name(a).toLowerCase().includes(term)||a.exam_number.toLowerCase().includes(term)).filter(a=>!only||a.results.some(r=>r.negative)).map(a=>{
 const r1=resultOf(a,1),r2=resultOf(a,2),done=[r1,r2].filter(r=>r?.status==='confirmed'&&r.legacy_scale!==20).length;
 const status=a.commission_closed?'Abgeschlossen (Test)':a.preparation_status==='ready'?'Wartet auf Kommission':a.preparation_status==='in_preparation'?'In Vorbereitung':a.preparation_status==='assigned'?'Fragen gezogen':`Praxis ${done}/2`;
 const red=a.results.some(r=>r.negative)||a.commission_negative;
 const point=r=>r?.legacy_scale===20?'Altdaten':r?.points===null||r?.points===undefined?'–':`${r.points}/200`;
 return `<article class="person overview-card ${red?'negative':''}"><div class="flex-between"><div><strong>${esc(name(a))}</strong><p class="meta">Geb. ${esc(a.birth_date)}</p></div><span class="pill ${a.commission_closed&&red?'bad':a.commission_closed?'good':red?'bad':''}">${esc(status)}</span></div><div class="score-columns"><div>Interne Station <strong>${esc(point(r1))}</strong><small>${esc(flag(r1))}</small></div><div>Trauma Station <strong>${esc(point(r2))}</strong><small>${esc(flag(r2))}</small></div><div>Kommission <strong>${a.commission_closed?'Abgeschlossen':a.preparation_status==='ready'?'Wartet':'Offen'}</strong><small>${a.preparation_status==='in_preparation'?'In Vorbereitung':a.preparation_status==='assigned'?'Fragen gezogen':a.commission_closed?(red?'Negativ abgeschlossen – Wiederholung':'Noten bestätigt'):'Noch nicht abgeschlossen'}</small></div></div>${red?`<p class="danger">⚠ ${a.commission_negative?'Kommission negativ abgeschlossen · Wiederholung erforderlich':''} ${a.results.some(r=>r.negative)?'Negative Praxis: '+esc(a.results.filter(r=>r.negative).map(r=>`${r.station===1?'Interne Station':'Trauma Station'}: ${negativeReason(r)}`).join(' · ')):''}</p>`:''}</article>`;
 }).join('')||'<p>Keine Treffer.</p>';
}
// A single, reusable identify/load step for all station roles. No modal or window.confirm.
function showReports(){
 const search=$('reportSearch').value.trim().toLocaleLowerCase('de-AT');
 const list=attempts.filter(a=>a.commission_closed&&(`${name(a)} ${a.exam_number}`).toLocaleLowerCase('de-AT').includes(search));
 $('reportsList').innerHTML=list.map(a=>{
  const negatives=a.results.filter(r=>r.negative&&r.status==='confirmed');
  return `<article class="report-entry"><div><strong>${esc(name(a))}</strong><span class="meta">${esc(a.exam_number)} · ${esc(a.birth_date)}</span></div><div class="report-actions"><span class="pill ${a.commission_negative||negatives.length?'bad':'good'}">${a.commission_negative||negatives.length?'Negativ – Wiederholung':'Abgeschlossen'}</span><button type="button" class="secondary-button" data-check-report="${esc(a.id)}">Abschlusskontrolle</button><button type="button" data-report="${esc(a.id)}">Laufzettel / PDF</button><button class="secondary-button" type="button" data-document-history="${esc(a.id)}">Versionen</button>${negatives.map(r=>`<button type="button" class="negative-report-button" data-negative-print="${esc(r.id)}">Negativprotokoll ${r.station===1?'Interne Station':'Trauma Station'} / PDF</button>`).join('')}</div><div class="history-list" hidden></div></article>`;
 }).join('')||'<p class="meta">Keine abgeschlossenen Prüfungen gefunden.</p>';
 $('reportsList').querySelectorAll('[data-document-history]').forEach(b=>b.onclick=async()=>{
  const id=b.dataset.documentHistory;
  try{
   const data=await api(`/api/attempts/${id}/document-versions`);
   const holder=b.closest('article').querySelector('.history-list');
   holder.innerHTML=data.versions.map(v=>`<a target="_blank" rel="noopener" href="/api/attempts/${encodeURIComponent(id)}/document-versions/${v.version}/print">Version ${v.version} · ${esc(v.status==='current'?'Aktuell':'Überholt')} · ${esc(v.created_at)}</a>`).join('')||'<p class="meta">Noch keine freigegebene Version.</p>';
   holder.hidden=false;
  }catch(e){notice(e.message)}
 });
 $('reportsList').querySelectorAll('[data-report]').forEach(b=>b.onclick=()=>printReport(b.dataset.report).catch(e=>notice(e.message)));
 $('reportsList').querySelectorAll('[data-negative-print]').forEach(b=>b.onclick=()=>{const win=window.open(`/api/results/${encodeURIComponent(b.dataset.negativePrint)}/negative-print`,'_blank','noopener');if(!win)notice('Bitte Pop-ups für den PDF-Ausdruck erlauben.');});
 $('reportsList').querySelectorAll('[data-check-report]').forEach(b=>b.onclick=async()=>{try{const d=await api(`/api/attempts/${b.dataset.checkReport}/completion-check`);notice(d.ready?'Abschlusskontrolle: vollständig und freigabefähig.':'Ausständig: '+d.missing.join('; '))}catch(e){notice(e.message)}});
}
function identityPicker(prefix,title){
 return `<div class="identity-box compact-ident" id="${prefix}Box"><div class="ident-top"><strong>${esc(title)}</strong></div><div class="ident-choice"><label>Prüfling<select id="${prefix}Candidate"><option value="">Prüfling wählen …</option>${attemptOptions()}</select></label><button type="button" class="secondary-button" id="${prefix}Scan">▣ QR scannen</button></div><div class="ident-verify"><div class="dob-preview"><span>Geburtsdatum zur Kontrolle</span><strong id="${prefix}DobDisplay">–</strong></div><label class="check-row"><input type="checkbox" id="${prefix}Check"> Identität persönlich kontrolliert</label><button type="button" id="${prefix}Open">Person laden</button></div><p class="identity-feedback" id="${prefix}Feedback" role="status"></p></div>`;
}
function bindIdentityPicker(prefix,callback){
 const select=$(`${prefix}Candidate`),check=$(`${prefix}Check`),feedback=$(`${prefix}Feedback`),dob=$(`${prefix}DobDisplay`);
 const box=$(`${prefix}Box`);let payload='';
 const choose=a=>{select.value=a?.id||'';dob.textContent=a?.birth_date||'–';check.checked=false;feedback.textContent='';};
 select.onchange=()=>{payload='';choose([...attempts,...observerCandidates].find(a=>a.id===select.value))};
 $(`${prefix}Scan`).onclick=()=>scanQr(async code=>{
  try{const x=await api(`/api/sessions/${session.id}/qr/resolve`,'POST',{payload:code});payload=code;choose(x.candidate);feedback.textContent='QR-Code erkannt. Geburtsdatum mit dem Prüfling abgleichen.';}
  catch(e){payload='';notice(e.message);feedback.textContent=e.message}
 });
 $(`${prefix}Open`).onclick=async()=>{const button=$(`${prefix}Open`);try{
  button.disabled=true;feedback.textContent='';const a=[...attempts,...observerCandidates].find(x=>x.id===select.value);
  if(!a)throw Error('Bitte Prüfling auswählen oder QR-Code scannen.');
  if(!check.checked)throw Error('Bitte persönliche Identitätskontrolle anhaken.');
  await callback(a,payload);
  feedback.textContent=`✓ ${name(a)} – Identität kontrolliert`;
 }catch(e){feedback.textContent=e.message;notice(e.message)}finally{button.disabled=false}};
 return {reset:()=>{payload='';choose(null)}};
}
function cacheStationDrafts(n){
 for(const slot of [1,2]){
  const card=document.querySelector(`#st${n}${slot}Card .person`);
  if(!card||card.querySelector('[data-finish]')?.disabled)continue;
  const read=k=>card.querySelector(`[name="${k}"]`);
  stationDraftInputs.set(`station${n}:${slot}`,{attempt:card.dataset.attempt,role:read('role').value,scenario:read('scenario').value,variant:read('variant').value,points:read('points').value,ko:read('ko').checked});
 }
}
async function showStation(n){
 cacheStationDrafts(n);
 const existing=await api(`/api/sessions/${session.id}/stations/${n}/slots`);
 const holder=$(`stationBody${n}`);
 holder.innerHTML=`<p class="meta">Zwei unabhängige Arbeitsplätze. Jede Person wird separat geladen, bewertet und abgeschlossen. Die andere Karte bleibt unverändert.</p><div class="pair">${[1,2].map(slot=>`<section class="station-workplace"><h3>Person ${slot}</h3>${identityPicker(`st${n}${slot}`,'Prüfling erfassen')}<div id="st${n}${slot}Card"></div></section>`).join('')}</div>`;
 for(const slot of [1,2]){
  const pref=`st${n}${slot}`;
  // Nur Prüflinge, deren konkrete Praxisstation noch offen ist.
  const filtered=attempts.filter(a=>!a.results?.some(r=>r.station===n&&r.status==='confirmed'));
  $(`${pref}Candidate`).innerHTML='<option value="">Prüfling wählen …</option>'+opts(filtered.map(a=>[a.id,label(a)]));
  bindIdentityPicker(pref,async(a,payload)=>{
   if(a.results?.some(r=>r.station===n&&r.status==='confirmed'))throw Error('Diese Praxisstation ist bereits abgeschlossen.');
   await api(`/api/sessions/${session.id}/stations/${n}/slot/${slot}`,'PUT',{attempt_id:a.id});
   if(payload)await api(`/api/sessions/${session.id}/stations/${n}/identify`,'POST',{payload,attempt_id:a.id,person_checked:true});
   else await api('/api/identity/manual','POST',{mode:'station'+n,attempt_id:a.id,birth_date:a.birth_date,person_checked:true});
   selectedIdentities.set(`station${n}:${slot}`,a.id);await showStation(n);
  });
  const m=existing.slots.find(x=>x.slot===slot);
  if(m){$(`${pref}Card`).innerHTML=stationCard(n,m);const card=$(`${pref}Card`).querySelector('.person');card.querySelector('[name=role]').value=m.role||(attempts.find(a=>a.id===m.attempt_id)?.results?.find(r=>r.station!==n&&r.role&&r.legacy_scale!==20)?.role==='patient'?'equipment':attempts.find(a=>a.id===m.attempt_id)?.results?.find(r=>r.station!==n&&r.role&&r.legacy_scale!==20)?.role==='equipment'?'patient':'');
   const cached=stationDraftInputs.get(`station${n}:${slot}`);
   if(cached?.attempt===m.attempt_id){for(const k of ['role','scenario','variant','points']){const el=card.querySelector(`[name="${k}"]`);if(el&&[...el.options||[]].length&&![...el.options].some(o=>o.value===cached[k]))continue;if(el)el.value=cached[k];}card.querySelector('[name=ko]').checked=cached.ko;}
   card.querySelector('[data-finish]').onclick=()=>finish(n,m,card);$(`${pref}Box`).querySelector('strong').textContent='Andere Person für diesen Platz erfassen';}
 }
}
const roleText=r=>r==='patient'?'PO – Patientenorientiert':r==='equipment'?'GO – Geräteorientiert':'Noch nicht eingetragen';
const scenarioOptions=['Reanimation','Internistischer Notfall','Traumatologischer Notfall','Atemwegsnotfall','Verkehrsunfall','Sonstiges (Test)'];
const variantOptions=['Erwachsene Person','Pädiatrischer Patient','Bewusstlosigkeit','Atemnot','Kreislaufstillstand','Besondere Einsatzlage'];
function stationCard(n,m){
 const locked=m.status==='confirmed',dis=locked?'disabled':'';
 const other=attempts.find(a=>a.id===m.attempt_id)?.results?.find(r=>r.station!==Number(n));
 const otherRole=other?.role&&other?.legacy_scale!==20?other.role:null;
 const allowed=otherRole==='patient'?'equipment':otherRole==='equipment'?'patient':null;
 const roleOptions=[['','Rolle wählen'],['patient','PO – Patientenorientiert'],['equipment','GO – Geräteorientiert']].filter(([v])=>!allowed||v===''||v===allowed);
 const selectOf=(field,values,current)=>`<select name="${field}" ${dis}><option value="">Bitte wählen</option>${[...new Set([...values,...(current?[current]:[])])].map(v=>`<option value="${esc(v)}" ${v===current?'selected':''}>${esc(v)}</option>`).join('')}</select>`;
 return `<article class="person ${m.negative?'negative':''}" data-result-id="${esc(m.id)}" data-attempt="${esc(m.attempt_id)}"><div class="flex-between"><h3>${esc(name(m))}</h3><span class="pill">${locked?'Abgeschlossen':'Offen'}</span></div><p class="meta">Geb. ${esc(m.birth_date)} · ${esc(m.exam_number)}</p>
 ${otherRole?`<p class="role-hint">Andere Praxisstation: ${esc(roleText(otherRole))} → hier ${esc(roleText(allowed))}</p>`:''}
 <label>Rolle<select name="role" ${dis}>${roleOptions.map(([v,t])=>`<option value="${v}">${t}</option>`).join('')}</select></label>
 <div class="two-fields"><label>Szenario ${selectOf('scenario',scenarioOptions,m.scenario||'')}</label><label>Ausprägung ${selectOf('variant',variantOptions,m.variant||'')}</label></div>
 <div class="two-fields"><label>Punkte (0–200)<input name="points" type="number" min="0" max="200" step="1" value="${m.points??''}" ${dis}></label><label class="ko-field"><input type="checkbox" name="ko" ${m.ko_criterion?'checked':''} ${dis}> K.-o.-Kriterium</label></div>
 <p class="meta">Negativ bei 0–150 Punkten oder K.-o.-Kriterium.</p><label class="negative-protocol-input" ${m.negative?'':'hidden'}>Negativprotokoll (bei negativer Beurteilung verpflichtend)<textarea name="negative_description" maxlength="4000" rows="4" placeholder="Konkreter Prüfungsablauf, beobachtete Fehler und Begründung, mindestens 15 Zeichen"></textarea><span class="meta">Ergänzende Maßnahmen / Hinweise</span><textarea name="negative_measures" maxlength="2000" rows="2" placeholder="Optional: dokumentierte Maßnahmen"></textarea></label><button data-finish ${dis}>${locked?'Bewertung abgeschlossen':'Bewertung abschließen'}</button></article>`;
}
function draft(card,m){const points=card.querySelector('[name=points]').value.trim();if(!/^\d+$/.test(points))throw Error('Bitte ganze Punktzahl von 0 bis 200 eingeben');return {role:card.querySelector('[name=role]').value,scenario:card.querySelector('[name=scenario]').value,variant:card.querySelector('[name=variant]').value,points:Number(points),ko_criterion:card.querySelector('[name=ko]').checked,version:m.version}}
async function finish(n,m,card){
 const button=card.querySelector('[data-finish]');
 if(button?.disabled)return;
 const slot=[1,2].find(sl=>document.querySelector(`#st${n}${sl}Card .person`)?.dataset.resultId===m.id);
 try{
  const d=draft(card,m);if(d.points>200)throw Error('Maximal 200 Punkte erlaubt');
  const negativeDescription=card.querySelector('[name=negative_description]')?.value.trim()||'';
  const negativeMeasures=card.querySelector('[name=negative_measures]')?.value.trim()||'';
  if((d.points<=150||d.ko_criterion)&&negativeDescription.length<15)throw Error('Bitte das digitale Negativprotokoll mit mindestens 15 Zeichen ausfüllen.');
  if((d.points<=150||d.ko_criterion)&&!await askConfirm(`ACHTUNG: NEGATIVE PRAXISBEURTEILUNG!\n\n${d.ko_criterion?'K.-o.-Kriterium angekreuzt':d.points+'/200 Punkte (unter 151)'}\n\nBitte ein schriftliches Negativprotokoll ausfüllen. Bewertung wirklich negativ abschließen?`))return;
  if(button)button.disabled=true;
  const saved=await api(`/api/v06/results/${m.id}/draft`,'PUT',d);
  await api(`/api/v06/results/${m.id}/finish`,'POST',{version:saved.result.version,acknowledge:true});
  if(d.points<=150||d.ko_criterion){try{await api(`/api/results/${m.id}/negative-report`,'POST',{description:negativeDescription,measures:negativeMeasures});}catch(err){notice('Bewertung abgeschlossen, aber Negativprotokoll fehlt: '+err.message+' – bitte in Verwaltung nachtragen.');}}
  // Erst nach erfolgreichem Abschluss nur diesen Arbeitsplatz freigeben.
  if(slot){
   stationDraftInputs.delete(`station${n}:${slot}`);
   selectedIdentities.delete(`station${n}:${slot}`);
   try{await api(`/api/sessions/${session.id}/stations/${n}/slot/${slot}`,'DELETE',{})}
   catch(e){notice('Bewertung gespeichert, Arbeitsplatz konnte nicht automatisch geleert werden: '+e.message)}
  }
  await reload();
  notice('Bewertung abgeschlossen. Arbeitsplatz bereit für den nächsten Prüfling.');
 }catch(e){if(button)button.disabled=false;notice(e.message)}
}
let commissionToken='',commissionVerifiedId='';
const gradeLabels=['Interne Station','Trauma Station','Gerätelehre und Sanitätstechnik','Sanitätshilfe','Rettungswesen'];
const gradeKeys=['practice1','practice2','oral1','oral2','oral3'];
async function showCommission(){
 const id=$('commissionCandidate').value;if(!id){$('commissionBody').innerHTML='<p>Bitte Prüfling per QR erfassen.</p>';return}
 const a=attempts.find(x=>x.id===id);if(!a)return;
 const [q,pr,g]=(await Promise.all([api(`/api/attempts/${id}/questions`),api(`/api/attempts/${id}/preparation`),api(`/api/attempts/${id}/grades`)]));
 const verified=commissionVerifiedId===id;
 const recheck=a.commission_recheck;
 const rows=a.results||[],grade=g.grades;
 let details=[];if(pr.preparation)try{details=(await api(`/api/attempts/${id}/question-detail`)).questions}catch{}
 $('commissionBody').innerHTML=`<div class="person commission-form"><h3>${esc(name(a))}</h3><p class="meta">Geb. ${esc(a.birth_date)} · ${esc(a.exam_number)}</p><div class="${verified?'ok':'warning'}">${verified?'✓ Identität in dieser Sitzung überprüft':'Bitte Identität per QR oder Geburtsdatum prüfen, bevor du benotest.'}</div>

 <div class="commission-practice-summary">${rows.map(r=>`<div class="commission-station-status ${r.negative?'negative':''}"><strong>${r.station===1?'Interne Station':'Trauma Station'} · ${r.points??'–'}/200</strong><span>${r.negative?'NEGATIV: '+negativeReason(r):'Positiv bestätigt'}</span><small>${esc(roleText(r.role))} · ${esc(r.scenario||'–')} · ${esc(r.variant||'–')}</small></div>`).join('')}</div>
 <h3>Gezogene Fragen <span class="subtle">(zum Öffnen antippen)</span></h3>${q.questions.map((x,i)=>{const d=details[i]||{};const blocks=d.content||[];return `<details class="question-set question-color-${i<2?1:i<4?2:3}"><summary><span><span class="question-number">${i+1}</span><span class="question-title">Frage ${esc(x.question_number||'Offen')}</span><span class="question-category"> · ${esc(x.category)}</span></span></summary><div class="question-body">${d.question?`<p class="question-text">${esc(d.question)}</p>`:'<p class="question-missing">Kein Fragentext verfügbar.</p>'}${d.short_answer?`<details class="answer-preview"><summary>Kurzantwort</summary><p>${esc(d.short_answer)}</p></details>`:''}${blocks.some(b=>b.type==='text')?`<details class="answer-preview"><summary>Antwortbausteine</summary>${blocks.filter(b=>b.type==='text').map(b=>`<p>${esc(b.content)}</p>`).join('')}</details>`:''}${blocks.filter(b=>b.type==='image'&&/^\/questions-media\/q\d{3}-\d{2}\.png$/.test(b.path)).map(b=>`<img loading="lazy" alt="Fragenabbildung" src="${esc(b.path)}">`).join('')}</div></details>`}).join('')}
 <details class="question-set question-color-3"><summary><span><span class="question-number">6</span><span class="question-title">Lagebild</span><span class="question-category"> · Rettungswesen</span></span></summary><div class="question-body"><p class="lagebild-body-text">${esc(pr.preparation?.lagebild_text||'Noch kein Lagebild zugeteilt')}</p></div></details>

 ${grade?`${recheck?`<div class="warning"><strong>⚠ Neue Beurteilung erforderlich</strong><p>Eine Praxisbewertung wurde korrigiert. Die bisherigen Noten müssen von der Kommission überprüft und erneut bestätigt werden.</p><div class="grade-grid grade-practice">${gradeLabels.map((title,i)=>`<label>${esc(title)}<select data-regrade="${gradeKeys[i]}">${[1,2,3,4,5].map(n=>`<option value="${n}" ${grade[gradeKeys[i]]===n?'selected':''}>Note ${n}</option>`).join('')}</select></label>`).join('')}</div><label>Grund der erneuten Beurteilung<textarea id="regradeReason" rows="2" maxlength="1000" placeholder="Mindestens 10 Zeichen"></textarea></label><button id="confirmRegrade" ${!verified?'disabled':''}>Erneute Beurteilung bestätigen</button></div>`:''}<div class="${[grade.practice1,grade.practice2,grade.oral1,grade.oral2,grade.oral3].some(n=>n===5)||rows.some(r=>r.negative)?'warning':'ok'}"><strong>${[grade.practice1,grade.practice2,grade.oral1,grade.oral2,grade.oral3].some(n=>n===5)||rows.some(r=>r.negative)?'NEGATIV BESTÄTIGT – Wiederholung erforderlich':'Fünf Noten abgeschlossen'}</strong><p>${[grade.practice1,grade.practice2,grade.oral1,grade.oral2,grade.oral3].some(n=>n===5)||rows.some(r=>r.negative)?'Kein Notendurchschnitt bei negativer Einzelnote.':'Rechnerischer Notenschnitt: '+grade.average.toFixed(2).replace('.',',')+' (Testwert)'}</p></div><button id="printReport">Laufzettel als PDF drucken</button>`:
 `<h2 class="commission-grades-heading">Noten der Prüfungskommission</h2><div class="grade-section-title">Praxisnoten <small>durch Kommission vergeben</small></div><div class="grade-grid grade-practice">${gradeLabels.slice(0,2).map((l,i)=>`<label class="practice-grade-card ${rows.find(r=>r.station===i+1)?.negative?'practice-grade-negative':''}">${esc(l)}<span class="grade-points ${rows.find(r=>r.station===i+1)?.negative?'badge-negative':''}">${esc(rows.find(r=>r.station===i+1)?.points??'–')}/${rows.find(r=>r.station===i+1)?.legacy_scale===20?20:200} Punkte · ${esc(flag(rows.find(r=>r.station===i+1)))} ${esc(negativeReason(rows.find(r=>r.station===i+1)))}</span><span class="grade-metadata">${esc(roleText(rows.find(r=>r.station===i+1)?.role))}<br>${esc(rows.find(r=>r.station===i+1)?.scenario||'–')} · ${esc(rows.find(r=>r.station===i+1)?.variant||'–')}</span><select data-grade="${gradeKeys[i]}"><option value="">Note wählen</option>${[1,2,3,4,5].map(n=>`<option value="${n}">${n}</option>`).join('')}</select></label>`).join('')}</div><div class="grade-section-title">Mündliche Prüfung <small>drei Sachgebiete</small></div><div class="grade-grid grade-oral">${gradeLabels.slice(2).map((l,i)=>`<label>${esc(l)}<select data-grade="${gradeKeys[i+2]}"><option value="">Note wählen</option>${[1,2,3,4,5].map(n=>`<option value="${n}">${n}</option>`).join('')}</select></label>`).join('')}</div><div id="gradePreview" class="grade-preview">Bitte alle fünf Noten auswählen.</div><p class="report-note">Nur bei ausschließlich positiven Einzelnoten wird ein rechnerischer Durchschnitt angezeigt. Bei einer negativen Einzelnote: Wiederholungsprüfung erforderlich. Negative Praxisstationen erfordern Note 5.</p><button id="saveGrades" ${!verified?'disabled':''}>Noten verbindlich abschließen</button>`}</div>`;
 document.querySelectorAll('[data-grade]').forEach(s=>s.onchange=()=>{const values=[...document.querySelectorAll('[data-grade]')].map(x=>Number(x.value));$('gradePreview').textContent=values.every(n=>n>=1&&n<=5)?(values.includes(5)||rows.some(r=>r.negative)?'NEGATIV – Wiederholung erforderlich. Kein Notendurchschnitt.':'Rechnerischer Notenschnitt: '+(values.reduce((a,b)=>a+b,0)/5).toFixed(2).replace('.',',')):'Bitte alle fünf Noten auswählen.'});
 if($('saveGrades'))$('saveGrades').onclick=async()=>{try{const body={};for(const k of gradeKeys){const v=document.querySelector(`[data-grade="${k}"]`).value;body[k]=v===''?null:Number(v)}if(gradeKeys.some(k=>!Number.isInteger(body[k])))throw Error('Alle fünf Noten auswählen');body.acknowledge=true;await api(`/api/attempts/${id}/grades`,'POST',body);await api(`/api/attempts/${id}/seal-document`,'POST',{});commissionVerifiedId='';$('commissionCandidate').value='';$('commissionPickCandidate').value='';$('commissionPickDobDisplay').textContent='–';$('commissionPickCheck').checked=false;$('commissionPickFeedback').textContent='';$('commissionBody').innerHTML='<p class="meta">Nächsten Prüfling auswählen.</p>';notice('Noten abgeschlossen. Der Laufzettel ist im Reiter Prüfungsprotokolle verfügbar.');await reload()}catch(e){notice(e.message)}};
 if($('confirmRegrade'))$('confirmRegrade').onclick=async()=>{
   try{const values={};for(const k of gradeKeys)values[k]=Number(document.querySelector(`[data-regrade="${k}"]`).value);
    values.reason=$('regradeReason').value;values.acknowledge=true;
    if(!await askConfirm('Erneute Kommissionsbeurteilung verbindlich bestätigen?'))return;
    await api(`/api/attempts/${id}/regrade`,'POST',values);await api(`/api/attempts/${id}/seal-document`,'POST',{});commissionVerifiedId='';$('commissionCandidate').value='';await reload();notice('Erneute Beurteilung gespeichert und aktualisiertes Protokoll erstellt.');
   }catch(e){notice(e.message)}
 };
 if($('printReport'))$('printReport').onclick=()=>printReport(id).catch(e=>notice(e.message));
}
async function printReport(id){
 try{await api(`/api/attempts/${id}/seal-document`,'POST',{});}catch(e){if(!e.message.includes('archiviert'))throw e;}
 const w=window.open(`/api/attempts/${encodeURIComponent(id)}/print-view`,'_blank','noopener');
 if(!w)throw Error('Bitte Pop-ups zulassen, damit das Druckprotokoll geöffnet werden kann');
}
async function verifyCommissionQr(){try{if(!$('commissionCheck').checked)throw Error('Bitte Identitätskontrolle ankreuzen.');const payload=normalizedQr($('commissionQr').value),out=await api(`/api/sessions/${session.id}/qr/resolve`,'POST',{payload});const c=out.candidate;if(!await askConfirm(`Prüfling ${c.first_name} ${c.last_name}\nGeburtsdatum ${c.birth_date} persönlich geprüft?`))return;await api(`/api/attempts/${c.id}/commission-identity`,'POST',{payload,person_checked:true});commissionToken=payload;commissionVerifiedId=c.id;$('commissionCandidate').value=c.id;await showCommission();notice('Kommissionsidentität bestätigt.')}catch(e){notice(e.message)}}
async function resolveDrawing(){try{
 if(!$('drawQrCheck').checked)throw Error('Bitte Identitätskontrolle ankreuzen.');drawToken=normalizedQr($('drawQr').value);const out=await api(`/api/sessions/${session.id}/qr/resolve`,'POST',{payload:drawToken});
 drawCandidate=out.candidate;drawManualVerified=false;
 if(!await askConfirm(`Identität persönlich abgeglichen?\n${drawCandidate.first_name} ${drawCandidate.last_name}\nGeb. ${drawCandidate.birth_date}`)){drawCandidate=null;return}
 await showDrawing();notice('QR-Code zugeordnet. Fünf gezogene Fragennummern erfassen.');
 }catch(e){notice(e.message)}}
async function showDrawing(){if(!drawCandidate)return;
 const id=drawCandidate.id;
 const p=(await api(`/api/attempts/${id}/preparation`)).preparation;
 const qs=(await api(`/api/attempts/${id}/questions`)).questions;
 $('drawBody').innerHTML=`<div class="person"><h3>${esc(drawCandidate.first_name)} ${esc(drawCandidate.last_name)}</h3><p class="meta">Geb. ${esc(drawCandidate.birth_date)}</p>
 ${p?`<p class="ok">Fragen bereits zugewiesen · ${esc(p.status)}</p>`:''}
 ${qs.map(q=>`<label>${q.slot}. ${esc(q.category)}<small class="meta">Zulässig: ${q.slot<=2?'1–5, 10–56, 62–93, 283–300':q.slot<=4?'6–9, 57–61, 94–189':'190–282'}</small><input data-draw-slot="${q.slot}" maxlength="32" value="${esc(q.question_number)}" ${p?'disabled':''}></label>`).join('')}
 
 <label class="lagebild-plain-label">6. Lagebild <small class="meta">· Rettungswesen</small><textarea id="lagebildText" rows="3" maxlength="1000" placeholder="Lagebild für den Prüfling eingeben …" ${p?'disabled':''}>${esc(p?.lagebild_text||'')}</textarea></label>
 ${!p?'<button id="assignDraw">Fragen bestätigen und zur Kommission freigeben</button>':''}</div>`;

 const assign=$('assignDraw');if(assign)assign.onclick=async()=>{try{
 if(!drawToken&&!drawManualVerified)throw Error('Identität bitte zuerst oben bestätigen');
 const numbers=[...document.querySelectorAll('[data-draw-slot]')].map(e=>e.value.trim());
 const lagebildText=$('lagebildText')?.value.trim();if(!lagebildText||lagebildText.length<2)throw Error('Bitte einen Lagebild-Text eingeben.');
 if(!await askConfirm(`Fragenzuweisung für ${name(drawCandidate)} überprüfen:\n\n${numbers.map((v,i)=>`${i+1}. Frage ${v||'FEHLT'}`).join('\n')}\n6. Lagebild: ${lagebildText}\n\nDiese Auswahl verbindlich freigeben?`))return;
 
 await api(`/api/attempts/${id}/preparation`,'POST',{numbers,lagebild_text:lagebildText,payload:drawToken,manual_fallback:drawManualVerified,person_checked:true});await api(`/api/attempts/${id}/preparation/ready`,'POST',{status:'ready'});notice('Fragen bestätigt – Prüfling ist zur Kommission freigegeben.');drawCandidate=null;drawToken='';drawManualVerified=false;$('drawPickCandidate').value='';$('drawPickDobDisplay').textContent='–';$('drawPickCheck').checked=false;$('drawPickFeedback').textContent='';$('drawBody').innerHTML='<p class="meta">Fragen freigegeben. Nächsten Prüfling auswählen.</p>';await reload();
 }catch(e){notice(e.message)}};
 const ready=$('markReady');if(ready)ready.onclick=async()=>{try{await api(`/api/attempts/${id}/preparation/ready`,'POST',{status:'ready'});notice('Prüfling für Kommission freigegeben.');await reload();await showDrawing()}catch(e){notice(e.message)}};
}
async function showUsers(){
 if(!isAdmin())return;
 try{
  const users=(await api('/api/users')).users;
  $('usersList').innerHTML=users.map(u=>`<div class="rowitem"><div><strong>${esc(u.display_name)}</strong><p class="meta">${esc(u.email)} · <strong>${u.role==='admin'?'Dauerhafter Administrator':'Standardbenutzer'}</strong> · Kürzel: ${esc(u.initials)}</p></div><div class="user-actions"><button type="button" data-edit-initials="${esc(u.id)}" class="secondary-button">Kürzel ändern</button><button data-user-id="${esc(u.id)}" data-enabled="${u.active?1:0}" ${u.id===me.id?'disabled':''}>${u.active?'Sperren':'Aktivieren'}</button>${u.id!==me.id&&u.active?`<button type="button" data-permanent-admin="${esc(u.id)}" data-admin-enabled="${u.role==='admin'?'1':'0'}" class="${u.role==='admin'?'secondary-button':''}">${u.role==='admin'?'Adminrechte entziehen':'Dauerhaft als Admin freigeben'}</button>`:''}${u.id!==me.id?`<button type="button" data-delete-user="${esc(u.id)}" class="danger-button">Löschen</button>`:''}</div></div>`).join('');
  $('usersList').querySelectorAll('[data-user-id]').forEach(b=>b.onclick=async()=>{try{await api(`/api/users/${b.dataset.userId}/active`,'PUT',{active:b.dataset.enabled!=='1'});await showUsers()}catch(e){notice(e.message)}});
  $('usersList').querySelectorAll('[data-edit-initials]').forEach(b=>b.onclick=async()=>{
   const subject=users.find(x=>x.id===b.dataset.editInitials);if(!subject)return;
   const initials=await askPrompt(`Neues Kürzel für ${subject.display_name} (${subject.email}) eingeben.\nBisheriges Kürzel: ${subject.initials}\n\n1–12 Zeichen:`);
   if(initials===null)return;
   try{await api(`/api/users/${subject.id}/initials`,'PUT',{initials:initials.trim()});notice('Kürzel geändert.');await showUsers()}catch(e){notice(e.message)}
  });
  $('usersList').querySelectorAll('[data-delete-user]').forEach(b=>b.onclick=async()=>{
   const subject=users.find(x=>x.id===b.dataset.deleteUser);if(!subject)return;
   if(!await askConfirm(`Benutzer ${subject.display_name} (${subject.email}) wirklich entfernen?\n\nDer Login wird dauerhaft gesperrt, die Person verschwindet aus der Benutzerliste. Historische Prüfungs- und Audit-Daten bleiben aus Nachweisgründen bestehen.\n\nDie Freigabe in Cloudflare Access sollte gegebenenfalls ebenfalls entfernt werden.`,{danger:true}))return;
   b.disabled=true;
   try{await api(`/api/users/${subject.id}/delete`,'DELETE',{confirm:'BENUTZER LÖSCHEN'});notice('Benutzer entfernt.');await showUsers()}catch(e){notice(e.message);b.disabled=false}
  });
  $('usersList').querySelectorAll('[data-permanent-admin]').forEach(b=>b.onclick=async()=>{
   const enabling=b.dataset.adminEnabled!=='1';const subject=users.find(x=>x.id===b.dataset.permanentAdmin);
   const message=enabling?`Soll ${subject?.display_name} (${subject?.email}) DAUERHAFT Administrator werden? Die Person erhält nach ihrer E-Mail-Einmalcode-Anmeldung globalen Verwaltungszugriff auf alle Termine und Benutzer. Nur fortfahren, wenn du die E-Mail-Adresse geprüft hast.`:`Administratorrechte von ${subject?.display_name} dauerhaft entziehen?`;
   if(!await askConfirm(message,{danger:true}))return;
   b.disabled=true;
   try{await api(`/api/users/${b.dataset.permanentAdmin}/permanent-admin`,'PUT',{enabled:enabling,confirm:enabling?'ADMIN FREIGEBEN':'ADMIN ENTZIEHEN'});notice(enabling?'Dauerhafte Administratorrechte freigegeben.':'Administratorrechte entzogen.');await showUsers()}catch(e){notice(e.message);b.disabled=false}
  });
 }catch(e){notice(e.message)}
}
async function createUser(){
 const button=$('addUser'), feedback=$('userCreateStatus');
 const report=(message,isError=false)=>{if(feedback){feedback.textContent=message;feedback.style.color=isError?'#b42318':'#176b47';}else notice(message);};
 const data={email:$('userEmail')?.value.trim().toLowerCase()||'',display_name:$('userName')?.value.trim()||'',initials:$('userInitials')?.value.trim()||''};
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)){report('Bitte eine gültige E-Mail-Adresse eintragen.',true);return;}
 if(data.display_name.length<2||data.display_name.length>100){report('Bitte den Namen (2–100 Zeichen) eintragen.',true);return;}
 if(!data.initials||data.initials.length>12){report('Bitte ein Kürzel mit 1–12 Zeichen eintragen.',true);return;}
 button.disabled=true;report('Benutzer wird angelegt …');
 try{
  await api('/api/users','POST',data);
  await showUsers();
  report('Benutzer erfolgreich angelegt. Zusätzlich die E-Mail in der Cloudflare-Access-Allow-Regel freigeben.');
  $('userEmail').value='';$('userName').value='';$('userInitials').value='';
 }catch(e){report('Benutzer konnte nicht angelegt werden: '+e.message,true)}
 finally{button.disabled=false}
}
const fields=[['first_name','Vorname'],['last_name','Nachname'],['birth_date','Geburtsdatum (JJJJ-MM-TT)'],['personnel_no','Personalnummer'],['street_address','Adresse'],['postal_code','PLZ'],['city','Ort'],['social_insurance_no','SVNr'],['email','E-Mail-Adresse']];
function fillPerson(){const a=adminCandidates.find(x=>x.attempt_id===$('adminCandidate').value);$('personFields').innerHTML=fields.map(([key,title])=>`<label>${title}<input data-person="${key}" value="${esc(a?.[key]||'')}" ${key==='birth_date'?'placeholder="JJJJ-MM-TT"':''}></label>`).join('')}
function personData(){return Object.fromEntries(fields.map(([key])=>[key,document.querySelector(`[data-person="${key}"]`).value.trim()]))}
async function savePerson(){try{if(!$('adminCandidate').value)throw Error('Bitte zuerst einen Prüfling zur Bearbeitung auswählen.');await api(`/api/candidates/${$('adminCandidate').value}`,'PUT',personData());notice('Person aktualisiert.');await reload()}catch(e){notice(e.message)}}
async function removePerson(){
 const id=$('adminCandidate').value,a=adminCandidates.find(x=>x.attempt_id===id);if(!a){notice('Prüfling auswählen');return}
 if(!await askConfirm(`${name(a)} aus diesem Prüfungstermin entfernen? Der Datensatz wird archiviert, nicht unwiderruflich gelöscht.`))return;
 try{await api(`/api/sessions/${session.id}/attempts/${id}/archive`,'POST',{confirm:true});$('adminCandidate').value='';await reload();notice('Teilnehmer aus dem Prüfungstermin archiviert.')}catch(e){notice(e.message)}
}
async function addPerson(){try{const p=personData();const a=await api('/api/import','POST',{session_id:session.id,rows:[p]});notice('Nachnennung angelegt. '+a.created[0]?.exam_number);await reload()}catch(e){notice(e.message)}}
async function fileSelected(){try{const f=$('file').files[0];if(!f)return;if(f.size>2e6)throw Error('Maximal 2 MB');const matrix=f.name.toLowerCase().endsWith('.xlsx')?parseXlsx(new Uint8Array(await f.arrayBuffer())):parseCsv(await f.text());importRows=normalizeRoster(matrix);$('preview').textContent=`${importRows.length} Person(en) erkannt. Vorschau: ${importRows.slice(0,3).map(x=>name(x)).join(', ')}`;$('doImport').disabled=false}catch(e){$('doImport').disabled=true;notice(e.message)}}
async function doImport(){try{const out=await api('/api/import','POST',{session_id:session.id,rows:importRows});notice(`${out.count} Personen importiert.`);importRows=[];$('preview').textContent='Import erfolgreich';$('doImport').disabled=true;await reload()}catch(e){notice(e.message)}}
async function qrTiles(codes){$('qrOutput').innerHTML='';const zipFiles={};for(const c of codes){const url=await QRCode.toDataURL(c.payload,{width:300,margin:2,errorCorrectionLevel:'M'});const wrap=document.createElement('article');wrap.className='qr-tile';const h=document.createElement('strong');h.textContent=c.name+' · '+c.exam_number;const img=document.createElement('img');img.src=url;img.alt='QR-Code zu '+c.name;const canvas=document.createElement('canvas');canvas.width=460;canvas.height=430;const ctx=canvas.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,460,430);ctx.fillStyle='#102b48';ctx.font='bold 23px sans-serif';ctx.textAlign='center';ctx.fillText('RS Digital · Prüfungs-QR',230,36);ctx.font='bold 20px sans-serif';ctx.fillText(c.name.slice(0,36),230,72);ctx.font='16px sans-serif';ctx.fillText(c.exam_number.slice(0,42),230,102);await new Promise((ok,err)=>{img.onload=ok;img.onerror=err;img.src=url});ctx.drawImage(img,80,120,300,300);const a=document.createElement('a');a.href=canvas.toDataURL('image/png');a.download=`RS-${c.exam_number.replace(/[^a-zA-Z0-9-]/g,'')}-${c.name.replace(/[^a-zA-Z0-9-_ ]/g,'').replaceAll(' ','_')}.png`;a.textContent='Beschrifteten PNG herunterladen';const encoded=canvas.toDataURL('image/png').split(',')[1];const data=atob(encoded);const bytes=Uint8Array.from(data,ch=>ch.charCodeAt(0));zipFiles[a.download]=bytes;wrap.append(h,img,a);$('qrOutput').append(wrap)}if(codes.length>1){const zip=zipSync(zipFiles,{level:0});const url=URL.createObjectURL(new Blob([zip],{type:'application/zip'}));const down=document.createElement('a');down.href=url;down.download=`RS-Digital-QR-${session.exam_date}.zip`;down.textContent=`Alle ${codes.length} QR-Codes als ZIP herunterladen`;down.className='button-link';$('qrOutput').prepend(down);setTimeout(()=>URL.revokeObjectURL(url),600000)}}
async function oneQr(){try{const id=$('adminCandidate').value;if(!id)throw Error('Prüfling auswählen');if(!await askConfirm('Neuen QR-Code erstellen? Der alte wird ungültig.'))return;await qrTiles([await api(`/api/attempts/${id}/qr/issue`,'POST',{})]);notice('QR-Code erstellt. PNG bitte jetzt herunterladen.')}catch(e){notice(e.message)}}
async function allQr(){try{if(!await askConfirm('Neue QR-Codes für ALLE Teilnehmer erstellen? Alle bisher gedruckten Codes werden dadurch ungültig.'))return;const out=await api(`/api/sessions/${session.id}/qr/issue-all`,'POST',{});await qrTiles(out.codes);notice(`${out.codes.length} QR-Codes erstellt. PNG-Dateien einzeln herunterladen.`)}catch(e){notice(e.message)}}
// Camera scanner: support Browser BarcodeDetector; manual token entry remains available.
async function camera(card){if(!('BarcodeDetector' in window)||!navigator.mediaDevices?.getUserMedia){notice('Kamera-Scanner hier nicht unterstützt. Bitte QR-Token mit Scanner oder Tastatur eingeben.');return}try{const detector=new BarcodeDetector({formats:['qr_code']});const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}});const video=document.createElement('video');video.autoplay=true;video.playsInline=true;video.muted=true;video.style.width='100%';video.style.maxHeight='200px';card.append(video);video.srcObject=stream;await video.play();let active=true;const stop=()=>{active=false;stream.getTracks().forEach(t=>t.stop());video.remove()};const stopButton=document.createElement('button');stopButton.textContent='Kamera schließen';card.append(stopButton);stopButton.onclick=()=>{stop();stopButton.remove()};const tick=async()=>{if(!active)return;try{for(const code of await detector.detect(video)){if(code.rawValue&&code.rawValue.trim()){card.querySelector('[data-qr]').value=normalizedQr(code.rawValue);stop();stopButton.remove();return}}}catch{}if(active)setTimeout(tick,350)};tick()}catch(e){notice('Kamera: '+e.message)}}
// Start the camera immediately when QR is pressed; no manual expansion required.
let activeScanStop=null;
async function scanQr(onCode){
 if(!navigator.mediaDevices?.getUserMedia){notice('Kamera nicht verfügbar. Prüfling bitte in der Liste auswählen.');return;}
 if(activeScanStop)activeScanStop();
 const overlay=document.createElement('div');overlay.className='scan-overlay';overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');overlay.setAttribute('aria-label','QR-Code scannen');
 overlay.innerHTML='<div class="scan-dialog"><div class="scan-head"><strong>QR-Code scannen</strong><button type="button" class="secondary-button">Schließen</button></div><p>QR-Code vor die Kamera halten.</p><video autoplay playsinline muted></video><p id="scanStatus" role="status">Kamera wird gestartet …</p></div>';
 document.body.append(overlay);
 const video=overlay.querySelector('video'),close=overlay.querySelector('button'),status=overlay.querySelector('#scanStatus');
 const reader=new BrowserQRCodeReader();let controls=null,closed=false;
 const stop=()=>{if(closed)return;closed=true;try{controls?.stop()}catch{}video.srcObject?.getTracks?.().forEach(t=>t.stop());overlay.remove();if(activeScanStop===stop)activeScanStop=null};
 activeScanStop=stop;close.onclick=stop;
 overlay.addEventListener('click',e=>{if(e.target===overlay)stop()});
 const escape=e=>{if(e.key==='Escape'){stop();document.removeEventListener('keydown',escape)}};
 document.addEventListener('keydown',escape);
 try{
  controls=await reader.decodeFromVideoDevice(undefined,video,(result)=>{
   if(closed||!result)return;
   const value=normalizedQr(result.getText?.()||result.text||'');if(!value)return;
   stop();document.removeEventListener('keydown',escape);
   Promise.resolve(onCode(value)).catch(e=>notice(e.message));
  });
  if(closed)controls?.stop();else status.textContent='Kamera aktiv. QR-Code mittig platzieren.';
 }catch(e){stop();document.removeEventListener('keydown',escape);notice('Kamera konnte nicht gestartet werden: '+e.message)}
}
function setupSharedIdentityPickers(){
// Identische Identifikationsboxen in Vorbereitung und Kommission.
$('drawIdentityHolder').innerHTML=identityPicker('drawPick','Prüfling für Vorbereitung erfassen');
$('commissionIdentityHolder').innerHTML=identityPicker('commissionPick','Prüfling für Kommission erfassen');
bindIdentityPicker('drawPick',async(a,payload)=>{
 drawCandidate=a;drawToken=payload;drawManualVerified=!payload;
 if(!payload)await api('/api/identity/manual','POST',{mode:'preparation',attempt_id:a.id,birth_date:a.birth_date,person_checked:true});
 await showDrawing();
});
bindIdentityPicker('commissionPick',async(a,payload)=>{
 if(payload)await api(`/api/attempts/${a.id}/commission-identity`,'POST',{payload,person_checked:true});
 else await api('/api/identity/manual','POST',{mode:'commission',attempt_id:a.id,birth_date:a.birth_date,person_checked:true});
 commissionVerifiedId=a.id;$('commissionCandidate').value=a.id;await showCommission();
});
}

// V1.8: Global users and per-exam role grants.
async function loadAssignments(){
 if(!isAdmin()||!session)return;
 const [users,assign]=await Promise.all([api('/api/users'),api(`/api/sessions/${session.id}/assignments`)]);
 const select=$('assignUser');select.innerHTML='<option value="">Benutzer auswählen</option>'+opts(users.users.filter(x=>x.active&&x.role!=='admin').map(x=>[x.id,`${x.display_name} · ${x.email}`]));
 $('assignmentsList').innerHTML=assign.assignments.map(a=>`<div class="report-entry"><span>${esc(a.display_name)} · ${esc(a.function)}</span><button class="secondary-button" data-remove-assignment="${esc(a.user_id)}">Entfernen</button></div>`).join('')||'<p class="meta">Noch keine zugewiesenen Prüfer.</p>';
 $('assignmentsList').querySelectorAll('[data-remove-assignment]').forEach(button=>button.onclick=async()=>{if(!await askConfirm('Zuweisung für diesen Termin entfernen?'))return;try{await api(`/api/sessions/${session.id}/assignments/${button.dataset.removeAssignment}`,'DELETE',{});await loadAssignments()}catch(e){notice(e.message)}});
}
async function saveAssignment(){try{if(!$('assignUser').value)throw Error('Benutzer auswählen');await api(`/api/sessions/${session.id}/assignments`,'POST',{user_id:$('assignUser').value,function:$('assignFunction').value});await loadAssignments();notice('Zuweisung gespeichert.')}catch(e){notice(e.message)}}
async function loadNegativeAdmin(){
 if(!isAdmin()||!session)return;
 const issues=attempts.flatMap(a=>(a.results||[]).filter(r=>r.status==='confirmed'&&r.negative).map(r=>({a,r})));
 const holder=$('negativeAdminList');holder.innerHTML=issues.map(({a,r})=>`<div class="report-entry"><div><strong>${esc(name(a))} · Praxis ${r.station}</strong><p class="meta">${esc(negativeReason(r))}</p></div><button data-negative-report="${esc(r.id)}" data-candidate="${esc(a.id)}">Negativprotokoll prüfen / nachtragen</button></div>`).join('')||'<p class="meta">Keine negativen Bewertungen.</p>';
 holder.querySelectorAll('[data-negative-report]').forEach(b=>b.onclick=async()=>{
  try{const out=await api(`/api/attempts/${b.dataset.candidate}/negative-reports`);const r=out.stations.find(x=>x.result_id===b.dataset.negativeReport);if(r?.description){if(await askConfirm('Negativprotokoll vorhanden. Als PDF drucken?'))window.open(`/api/results/${r.result_id}/negative-print`,'_blank','noopener');return}
   const reason=await askPrompt('Beobachtete Fehler / Negativgrund (mindestens 15 Zeichen)');if(!reason)return;
   await api(`/api/results/${b.dataset.negativeReport}/negative-report`,'POST',{description:reason,measures:''});notice('Negativprotokoll dokumentiert.');
  }catch(e){notice(e.message)}
 });
}
async function reopenGradeRevision(){
 try{const id=$('correctionCandidate').value;if(!id)throw Error('Prüfling auswählen');
 const reason=await askPrompt('Warum sollen die bereits bestätigten Kommissionsnoten erneut beurteilt werden? (mindestens 10 Zeichen)');
 if(!reason)return;if(!await askConfirm('Altes Prüfungsprotokoll als überholt markieren und erneute Kommissionsbeurteilung anfordern?'))return;
 await api(`/api/attempts/${id}/reopen-grades`,'POST',{reason});await reload();notice('Erneute Kommissionsbeurteilung veranlasst. Die Kommission kann die Noten nach Identitätsprüfung neu bestätigen.');
 }catch(e){notice(e.message)}
}
async function loadCorrection(){
 try{const id=$('correctionCandidate').value,st=Number($('correctionStation').value);if(!id)throw Error('Prüfling auswählen');
 const a=attempts.find(x=>x.id===id),r=a?.results?.find(x=>x.station===st&&x.status==='confirmed');if(!r)throw Error('Diese Station ist noch nicht bestätigt');
 $('correctionForm').innerHTML=`<div class="person"><p><strong>Aktueller Stand · Praxis ${st}</strong></p><div class="two-fields"><label>Rolle<select id="revRole"><option value="patient" ${r.role==='patient'?'selected':''}>PO</option><option value="equipment" ${r.role==='equipment'?'selected':''}>GO</option></select></label><label>Punkte<input id="revPoints" type="number" min="0" max="200" value="${esc(r.points)}"></label><label>Szenario<input id="revScenario" maxlength="120" value="${esc(r.scenario)}"></label><label>Ausprägung<input id="revVariant" maxlength="120" value="${esc(r.variant)}"></label></div><label><input type="checkbox" id="revKo" ${r.ko_criterion?'checked':''}> K.-o.-Kriterium</label><label>Verpflichtende Korrekturbegründung<textarea id="revReason" rows="3" maxlength="1000" placeholder="Warum wird der bestätigte Wert korrigiert?"></textarea></label><p class="warning">Die ursprüngliche Bewertung bleibt unverändert gespeichert. Die Kommission muss eine Änderung nach ihrem Abschluss erneut beurteilen.</p><button id="commitRevision" class="danger-button">Korrektur verbindlich protokollieren</button></div>`;
 $('commitRevision').onclick=async()=>{const data={role:$('revRole').value,points:Number($('revPoints').value),scenario:$('revScenario').value,variant:$('revVariant').value,ko_criterion:$('revKo').checked,reason:$('revReason').value};if(!await askConfirm('Verbindliche Korrektur mit Audit-Eintrag durchführen?'))return;try{await api(`/api/results/${r.id}/corrections`,'POST',data);await reload();notice('Korrektur protokolliert. Bei Kommissionsabschluss ist eine Neubeurteilung erforderlich.')}catch(e){notice(e.message)}};
 }catch(e){notice(e.message)}
}
async function sendOneQrMail(a){
 const code=await api(`/api/attempts/${a.id}/qr/issue`,'POST',{});
 const img=await QRCode.toDataURL(code.payload,{width:320,margin:2,errorCorrectionLevel:'M'});
 const canvas=document.createElement('canvas');canvas.width=480;canvas.height=450;
 const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,480,450);
 ctx.fillStyle='#153957';ctx.textAlign='center';ctx.font='bold 23px sans-serif';ctx.fillText('RS Digital · Prüfungs-QR',240,38);ctx.font='bold 20px sans-serif';ctx.fillText((code.name||'').slice(0,40),240,75);ctx.font='16px sans-serif';ctx.fillText(code.exam_number,240,105);
 const image=new Image();await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=reject;image.src=img});ctx.drawImage(image,80,120,320,320);
 const png=canvas.toDataURL('image/png').split(',')[1];
 return api(`/api/attempts/${a.id}/email-qr`,'POST',{payload:code.payload,png_base64:png,approved:true});
}
async function loadMailRecipients(){
 try{
 const config=await api('/api/email-config');
 const out=await api(`/api/sessions/${session.id}/qr-email-preview`),holder=$('mailRecipients');
 if(!config.configured){holder.innerHTML='<p class="warning">Versanddienst noch nicht eingerichtet. RESEND_API_KEY und MAIL_FROM konfigurieren; siehe README.</p>';return}
 holder.innerHTML=`<div class="actions"><button id="bulkMail" type="button">Ausgewählte QR-Ausweise senden (max. 20)</button><span class="meta">Jeder Versand ersetzt den bisherigen QR-Code. Vorher Empfänger kontrollieren!</span></div>`+out.recipients.map(a=>`<div class="report-entry"><label class="check-row"><input type="checkbox" data-mail-select="${esc(a.id)}" ${!a.email?'disabled':''}> <span><strong>${esc(a.first_name)} ${esc(a.last_name)}</strong><span class="meta">${esc(a.exam_number)} · ${esc(a.email||'Keine E-Mail')} · ${esc(a.last_status||'Noch nicht versendet')}</span></span></label><button ${!a.email?'disabled':''} data-email-attempt="${esc(a.id)}">Einzeln senden</button></div>`).join('');
 holder.querySelectorAll('[data-email-attempt]').forEach(button=>button.onclick=async()=>{
  const a=out.recipients.find(x=>x.id===button.dataset.emailAttempt);
  if(!await askConfirm(`QR-Ausweis an ${a.email} senden?\n\nEin neuer QR-Code wird erzeugt; der alte wird ungültig.`))return;
  button.disabled=true;try{const result=await sendOneQrMail(a);notice('Versand durch E-Mail-Dienst bestätigt an '+result.to);await loadMailRecipients();}
  catch(e){notice('Versand nicht bestätigt: '+e.message+' (QR-Code eventuell bereits ersetzt)')}finally{button.disabled=false}
 });
 $('bulkMail').onclick=async()=>{
  const ids=[...holder.querySelectorAll('[data-mail-select]:checked')].map(x=>x.dataset.mailSelect);
  if(!ids.length)return notice('Bitte Empfänger auswählen');if(ids.length>20)return notice('Maximal 20 Empfänger pro Sammelversand');
  const recipients=out.recipients.filter(x=>ids.includes(x.id));
  const preview=recipients.map(x=>`${x.first_name} ${x.last_name} – ${x.email}`).join('\n');
  if(!await askConfirm(`Diese ${recipients.length} QR-Ausweise wirklich versenden?\nAlte QR-Codes werden ungültig.\n\n${preview}`))return;
  $('bulkMail').disabled=true;let okay=0;const failed=[];
  for(const recipient of recipients){try{await sendOneQrMail(recipient);okay++}catch(e){failed.push(`${recipient.email}: ${e.message}`)}}
  notice(`${okay}/${recipients.length} Versendungen bestätigt.${failed.length?' Fehler: '+failed.join('; '):''}`);await loadMailRecipients();
 };
 }catch(e){notice(e.message)}
}
async function init(){try{baseMe=me=(await api('/api/me')).user;$('who').textContent=`${me.display_name} · ${me.role}`;await loadSessions()}catch(e){notice('Anmeldung fehlgeschlagen: '+e.message);return}
document.querySelectorAll('[data-home-tab]').forEach(b=>b.onclick=()=>changeHomeTab(b.dataset.homeTab));$('manageSessions').onclick=()=>changeHomeTab('sessions');$('manageCatalog').onclick=()=>changeHomeTab('catalog');$('yearFilter').onchange=showSessions;$('sessionSearch').oninput=showSessions;
 
 $('addSession').onclick=async()=>{try{await api('/api/sessions','POST',{title:$('newTitle').value,exam_date:$('newDate').value,venue:$('newVenue').value});await loadSessions();notice('Prüfungstermin angelegt')}catch(e){notice(e.message)}};
$('back').onclick=()=>{changeHomeTab('appointments');session=null;me=baseMe;$('who').textContent=`${me.display_name} · ${me.role}`;$('workspace').hidden=true;$('home').hidden=false;$('context').textContent='Prüfungstermine';loadSessions()};$('search').oninput=showOverview;$('reportSearch').oninput=showReports;$('negativeOnly').onchange=showOverview;
$('commissionCandidate').onchange=()=>{commissionVerifiedId='';showCommission().catch(e=>notice(e.message))};$('adminCandidate').onchange=fillPerson;
document.querySelectorAll('#stationBody1,#stationBody2').forEach(root=>{
 root.addEventListener('input',e=>{const card=e.target.closest('article[data-result-id]');if(!card)return;
 const points=Number(card.querySelector('[name=points]')?.value),raw=card.querySelector('[name=points]')?.value.trim();
 const ko=card.querySelector('[name=ko]')?.checked;const note=card.querySelector('.negative-protocol-input');
 if(note)note.hidden=!(ko||(raw!==''&&Number.isFinite(points)&&points<=150));
 });
 root.addEventListener('change',e=>{if(e.target.matches('[name=ko]'))e.target.dispatchEvent(new Event('input',{bubbles:true}))});
});
$('addUser').onclick=createUser;
 $('saveAssignment').onclick=saveAssignment; $('loadCorrection').onclick=loadCorrection; $('openGradeRevision').onclick=reopenGradeRevision; $('refreshMail').onclick=loadMailRecipients;$('savePerson').onclick=savePerson;$('addPerson').onclick=addPerson;$('removePerson').onclick=removePerson;$('file').onchange=fileSelected;$('doImport').onclick=doImport;
$('catalogStatus').textContent='Zentraler Fragenkatalog; unabhängig vom Prüfungstermin (SQL-Import aus V1.4).';$('catalogImport').onclick=async()=>{try{const f=$('catalogFile').files[0];if(!f)throw Error('JSON-Export auswählen');if(f.size>800000)throw Error('Maximal 800 KB JSON');const j=JSON.parse(await f.text());const out=await api('/api/question-catalog/import','POST',j);$('catalogStatus').textContent=`${out.count} Fragen importiert`;notice('Katalog übernommen. Fachbereiche werden anhand der Originalnummern geprüft.')}catch(e){notice(e.message)}};$('oneQr').onclick=oneQr;$('allQr').onclick=allQr;

}init();
setInterval(async()=>{if(document.hidden)return;try{if(!session){if(!$('homeAppointments').hidden){sessions=(await api('/api/sessions')).sessions;showSessions();}}else if(!(canObserve()&&!isAdmin()&&me.role==='reader')){const currentSession=session.id;const updated=await api(`/api/sessions/${currentSession}/attempts`);if(session?.id!==currentSession)return;attempts=updated.attempts;if(tab==='overview')showOverview();if(tab==='reports')showReports();}const e=$('lastSync');if(e)e.textContent='Zuletzt aktualisiert '+new Date().toLocaleTimeString('de-AT');}catch{const e=$('lastSync');if(e)e.textContent='Verbindung prüfen';}},15000);
