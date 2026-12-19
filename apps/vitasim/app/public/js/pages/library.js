function vitaLibraryNotice(text){let n=document.getElementById('vitaLibraryNotice');if(!n){n=document.createElement('div');n.id='vitaLibraryNotice';n.className='vita-notice';n.setAttribute('role','status');document.body.appendChild(n)}n.textContent=String(text||'');n.hidden=false;clearTimeout(window.__vitaLibNotice);window.__vitaLibNotice=setTimeout(()=>{n.hidden=true},5000)}


/* ---- extracted from library.html ---- */

let cases=[];const esc=window.VitaSimCore.escapeHtml;
const VITASIM_EDITOR_AUTH_KEY='vitasim-editor-unlocked';
const VITASIM_EDITOR_PIN_VALUE_KEY='vitasim-editor-pin';
function caseKeywordList(p){const raw=Array.isArray(p?.keywords)?p.keywords.join(', '):String(p?.keywordsText||p?.keywords||'');return raw.split(/[;,\n]/).map(x=>x.trim()).filter(Boolean).slice(0,8)}
function keywordMarkup(p){const tags=caseKeywordList(p);return tags.length?`<div class="case-keywords">${tags.map(tag=>`<span class="case-tag">${esc(tag)}</span>`).join('')}</div>`:''}
function openEditor(id){
  if(!cases.some(p=>p.id===id))return;
  // Only the editor itself requests the PIN. Do not ask for an additional library/admin PIN.
  location.href='/control?mode=editor&preset='+encodeURIComponent(id)+'#fallEditorSection';
}
function inferredCat(p){const s=(p.name+' '+p.description+' '+p.instructorText).toLowerCase();if(/kind|pädiatr|baby|säug|5 j|6 j|7 j/.test(s))return'Pädiatrisch';if(/fraktur|trauma|sturz|schnitt|vu |verätzung|wunde/.test(s))return'Trauma';if(/insult|neurolog|sht/.test(s))return'Neurologie';if(/dyspnoe|pneum|lungen|asthma|copd/.test(s))return'Atemweg';if(/reanimation|cpr|kreislaufstill/.test(s))return'Reanimation';if(/acs|herz|brady|hyperten|schock/.test(s))return'Kreislauf';if(/intox|opioid|vergift/.test(s))return'Toxikologie';if(/extrauter|schwanger|gyn/.test(s))return'Gynäkologie';return'Internistisch'}
function catOf(p){return String(p.category||'').trim()||inferredCat(p)}
function iconOf(p){const c=catOf(p);return ({Trauma:'🚑','Pädiatrisch':'👶',Neurologie:'🧠',Atemweg:'🫁',Kreislauf:'🫀',Reanimation:'❤️',Gynäkologie:'⚕️',Toxikologie:'💊',Internistisch:'🩺',Sonstiges:'📋'})[c]||'📋'}
function render(){
  const qq=q.value.toLowerCase().trim(),cc=cat.value,dd=diff.value;
  const list=cases.filter(p=>(!qq||(p.name+' '+caseKeywordList(p).join(' ')+' '+(p.libraryText||'')+' '+(p.caseText||'')+' '+p.description+' '+p.instructorText+' '+catOf(p)).toLowerCase().includes(qq))&&(!cc||catOf(p)===cc)&&(!dd||(dd==='variants'?(p.variants||[]).length:dd==='events'?(p.customDevelopments||[]).length:(p.images||[]).length)));
  count.textContent=list.length+' von '+cases.length+' Fällen';
  grid.innerHTML=list.map(p=>`<article class="case-tile">
    <div class="case-tile-head"><span class="case-tile-icon">${iconOf(p)}</span><div><h3>${esc(p.name)}</h3><div class="case-tags"><span class="case-tag">${esc(catOf(p))}</span>${(p.variants||[]).length?`<span class="case-tag">${p.variants.length} Varianten</span>`:''}${(p.images||[]).length?`<span class="case-tag">${p.images.length} Bilder</span>`:''}</div></div></div>
    ${keywordMarkup(p)}
    <div class="case-tile-actions"><button type="button" class="case-start-btn" data-start="${esc(p.id)}">Starten</button><button type="button" class="edit" data-edit="${esc(p.id)}">Bearbeiten</button></div>
    <div class="case-tile-utilities"><button type="button" data-duplicate="${esc(p.id)}">Duplizieren</button><button type="button" data-variant="${esc(p.id)}">Variante</button><button type="button" class="danger" data-delete="${esc(p.id)}">Löschen</button></div>
  </article>`).join('')||'<div class="card">Keine passenden Fälle gefunden.</div>';
  grid.querySelectorAll('[data-duplicate]').forEach(b=>b.onclick=()=>openDuplicate(b.dataset.duplicate));
  grid.querySelectorAll('[data-variant]').forEach(b=>b.onclick=()=>openVariant(b.dataset.variant));
  grid.querySelectorAll('[data-delete]').forEach(b=>b.onclick=()=>openDelete(b.dataset.delete));
  grid.querySelectorAll('[data-start]').forEach(b=>b.onclick=()=>openCaseStartPreview(b.dataset.start));
  grid.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>openEditor(b.dataset.edit));
}
async function reloadCases(){cases=await fetch('/api/presets',{cache:'no-store'}).then(r=>r.json());render()}
reloadCases().catch(e=>grid.innerHTML='<div class="card">Laden fehlgeschlagen: '+esc(e.message)+'</div>');

let caseStartCurrent=null,caseStartImageIndex=0,caseStartFull=null,caseStartPrepared=false,caseStartViewedImages=new Set();
const caseStartPreview=document.getElementById('caseStartPreview'),caseStartBody=document.getElementById('caseStartBody'),caseStartTitle=document.getElementById('caseStartTitle');
function caseStartImages(){return ((Array.isArray(caseStartFull?.introImages)?caseStartFull.introImages:caseStartFull?.images)||[]).filter(Boolean)}
function caseStartVariantOptions(p){return '<option value="">Standard</option>'+((p.variants||[]).map((v,i)=>`<option value="${i}">${esc(v.name||('Variante '+(i+1)))}</option>`).join(''))}
function captureCaseStartForm(){return {variant:document.getElementById('caseStartVariant')?.value||'',purpose:document.getElementById('caseStartPurpose')?.value||'',names:[1,2,3].map(i=>document.getElementById('caseStartName'+i)?.value||''),roles:[1,2,3].map(i=>document.getElementById('caseStartRole'+i)?.value||'')}}
function restoreCaseStartForm(f){if(!f)return;const v=document.getElementById('caseStartVariant'),p=document.getElementById('caseStartPurpose');if(v)v.value=f.variant||'';if(p)p.value=f.purpose||'';[1,2,3].forEach((i,n)=>{const ni=document.getElementById('caseStartName'+i),ri=document.getElementById('caseStartRole'+i);if(ni)ni.value=f.names?.[n]||'';if(ri&&f.roles?.[n])ri.value=f.roles[n]})}
async function applyCaseStartPreset(){if(!caseStartFull)return;const v=document.getElementById('caseStartVariant')?.value??'';const r=await fetch('/api/preset/apply',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:caseStartCurrent,variantIndex:v===''?null:Number(v)})});if(!r.ok)throw new Error('Fall konnte nicht vorbereitet werden.');caseStartPrepared=true;const imgs=caseStartImages();if(imgs.length){await fetch('/api/case-image',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({index:caseStartImageIndex})});await fetch('/api/case-intro',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({visible:true})});}}
let caseStartPageY=0;
async function openCaseStartPreview(id){caseStartCurrent=id;caseStartImageIndex=0;caseStartPrepared=false;caseStartViewedImages=new Set();caseStartFull=await fetch('/api/preset?id='+encodeURIComponent(id),{cache:'no-store'}).then(r=>{if(!r.ok)throw new Error('Fall konnte nicht geladen werden.');return r.json()});caseStartPageY=window.scrollY||0;document.documentElement.classList.add('case-start-locked');document.body.style.top=`-${caseStartPageY}px`;caseStartTitle.textContent=caseStartFull.name||id;renderCaseStartPreview();caseStartPreview.classList.add('open');caseStartPreview.setAttribute('aria-hidden','false');document.body.classList.add('case-start-lock');try{await applyCaseStartPreset()}catch(e){console.warn(e)}}
const CASE_ANAM_LABELS={sample:{S:'Symptome / Beschwerden',A:'Allergien',M:'Medikation',P:'Patientenvorgeschichte',L:'Letztes',E:'Ereignis',R:'Risikofaktoren'},opqrst:{O:'Beginn',P:'Provokation / Linderung',Q:'Charakter',R:'Region / Ausstrahlung',S:'Stärke',T:'Zeit / Verlauf'}};
function caseStartIcon(type){
  const icons={
    situation:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 5.5h11a1.5 1.5 0 0 1 1.5 1.5v10a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 17V7a1.5 1.5 0 0 1 1.5-1.5Z" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 9h8M8 12h8M8 15h5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    sample:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4.5h6M8 7h8m-9.5 0h11A1.5 1.5 0 0 1 19 8.5v10A1.5 1.5 0 0 1 17.5 20h-11A1.5 1.5 0 0 1 5 18.5v-10A1.5 1.5 0 0 1 6.5 7Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M8.5 11.5H15.5M8.5 15H13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    opqrst:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 15.5h3l2-5 3.2 8 2.2-5h4.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><circle cx="4.5" cy="15.5" r="1" fill="currentColor"/><circle cx="19.5" cy="13.5" r="1" fill="currentColor"/></svg>'
  };
  return icons[type]||icons.situation;
}
function caseStartKeywords(p){
  const raw=Array.isArray(p?.keywords)?p.keywords.join(', '):String(p?.keywordsText||p?.keywords||'');
  return raw.split(/[;,\n]/).map(x=>x.trim()).filter(Boolean).slice(0,8);
}
function caseStartSituationCard(p){
  const entries=[['Szene',p?.scene||''],['Sicherheit',p?.safety||''],['Situation',p?.situation||p?.caseText||[p?.description,p?.instructorText].filter(Boolean).join('\n\n')||'']].filter(([,t])=>String(t).trim());
  const content=entries.map(([title,text])=>`<div class="trainer-situation-part"><h4>${esc(title)}</h4><div class="trainer-situation-text">${esc(text)}</div></div>`).join('')||'<div class="trainer-situation-text">–</div>';
  return `<details class="trainer-anam trainer-panel" data-anam-kind="situation"><summary><span class="trainer-anam-icon">${caseStartIcon('situation')}</span><span><b>3S</b><small>Szene · Sicherheit · Situation</small></span><span class="trainer-chevron"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 7.5 10 12.5 15 7.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span></summary><div class="trainer-anam-list trainer-situation-list">${content}</div></details>`;
}
function caseStartAnamCard(title,keys,obj,type){return `<details class="trainer-anam trainer-panel" data-anam-kind="${type}"><summary><span class="trainer-anam-icon">${caseStartIcon(type)}</span><span><b>${title}</b><small>${type==='sample'?'Patientenanamnese':'Symptomanalyse'}</small></span><span class="trainer-chevron"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 7.5 10 12.5 15 7.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span></summary><div class="trainer-anam-list">${keys.map(k=>`<div class="trainer-anam-row"><b>${k}</b><div><small>${CASE_ANAM_LABELS[type][k]}</small><span>${esc(obj?.[k]||'–')}</span></div></div>`).join('')}</div></details>`}
function caseStartAnam(p){const sample=p?.sample||{},opqrst=p?.opqrst||{},tags=caseStartKeywords(p),goal=String(p?.trainingGoal||p?.learningGoals||'').trim();return `<div class="trainer-anam-controls"><b>Ausbilder-Cockpit</b><button type="button" onclick="toggleTrainerAll(this)">Alles anzeigen</button></div><div class="trainer-keyword-wrap trainer-top-keywords">${tags.length?tags.map(t=>`<span class="trainer-keyword-chip">${esc(t)}</span>`).join(''):''}</div><div class="trainer-anam-stack">${caseStartSituationCard(p)}${caseStartAnamCard('SAMPLE(R)',['S','A','M','P','L','E','R'],sample,'sample')}${caseStartAnamCard('OPQRST',['O','P','Q','R','S','T'],opqrst,'opqrst')}</div><div class="trainer-goal-box trainer-bottom-goal"><small>Ausbildungsziel</small><span>${goal?esc(goal):'Kein Ausbildungsziel hinterlegt'}</span></div>`}
function toggleTrainerAll(btn){const root=btn.closest('.trainer-anam-controls')?.parentElement?.querySelector('.trainer-anam-stack')||btn.closest('.case-start-body')?.querySelector('.trainer-anam-stack');if(!root)return;const all=[...root.querySelectorAll('details.trainer-anam')],expand=all.some(x=>!x.open);all.forEach(x=>x.open=expand);btn.textContent=expand?'Alle einklappen':'Alles anzeigen'}
function updateCaseStartGate(){const imgs=caseStartImages(),btn=document.getElementById('caseStartRemote'),guide=document.getElementById('caseStartImageGuide');if(!btn)return;const done=!imgs.length||caseStartViewedImages.size>=imgs.length;btn.disabled=!done;if(guide){guide.classList.toggle('done',done);guide.innerHTML=done?(imgs.length?'✓ Alle Fallbilder wurden angesehen. Der Fall kann gestartet werden.':'Keine Fallbilder hinterlegt – der Fall kann gestartet werden.'):`Bitte vor dem Start alle Fallbilder einmal durchgehen. Angesehen: <b>${caseStartViewedImages.size}/${imgs.length}</b>. Start wird danach freigeschaltet.`}}
function renderCaseStartPreview(saved=null){const p=caseStartFull||{},imgs=caseStartImages();if(caseStartImageIndex>=imgs.length)caseStartImageIndex=Math.max(0,imgs.length-1);const img=imgs[caseStartImageIndex];if(imgs.length)caseStartViewedImages.add(caseStartImageIndex);const setup=`<div class="case-start-setup"><label>Fallvariante<select id="caseStartVariant">${caseStartVariantOptions(p)}</select></label><label>Übungszweck<select id="caseStartPurpose"><option value="">Bitte auswählen</option><option>Übungsabend</option><option>RS-Prüfung</option><option>NFS-Prüfung</option><option>freies Üben</option></select></label><div class="full"><div class="case-start-trainees">${[1,2,3].map(i=>`<label>Name ${i}${i===3?' (optional)':''}<input id="caseStartName${i}" placeholder="Auszubildende/r ${i}"><select id="caseStartRole${i}"><option value="${i===2?'GO':'PO'}">${i===2?'geräteorientiert (GO)':'patientenorientiert (PO)'}</option><option value="${i===2?'PO':'GO'}">${i===2?'patientenorientiert (PO)':'geräteorientiert (GO)'}</option></select></label>`).join('')}</div></div></div>`;caseStartBody.innerHTML=`${setup}${caseStartAnam(p)}${imgs.length?`<div id="caseStartImageGuide" class="case-start-image-guide"></div><div class="case-start-image"><div class="case-start-image-frame"><img src="/case-images/${encodeURIComponent(img)}" alt="Fallbild"></div><div class="case-start-image-nav"><button type="button" onclick="caseStartPrev()" ${caseStartImageIndex===0?'disabled':''}>←</button><span><b>${esc(p.imageTitles?.[img]||('Bild '+(caseStartImageIndex+1)))}</b><br><small>Bild ${caseStartImageIndex+1}/${imgs.length}</small></span><button type="button" onclick="caseStartNext()" ${caseStartImageIndex===imgs.length-1?'disabled':''}>→</button></div></div>`:'<div id="caseStartImageGuide" class="case-start-image-guide done">Keine Fallbilder hinterlegt – der Fall kann gestartet werden.</div>'}`;restoreCaseStartForm(saved);document.getElementById('caseStartVariant').onchange=async()=>{caseStartImageIndex=0;caseStartViewedImages=new Set();caseStartPrepared=false;try{await applyCaseStartPreset()}catch(e){vitaLibraryNotice(e.message)}renderCaseStartPreview(captureCaseStartForm())};updateCaseStartGate()}
async function syncCaseStartImage(){if(!caseStartPrepared)return;await fetch('/api/case-image',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({index:caseStartImageIndex})}).catch(()=>{})}
async function caseStartPrev(){if(caseStartImageIndex>0){const f=captureCaseStartForm();caseStartImageIndex--;renderCaseStartPreview(f);await syncCaseStartImage()}}async function caseStartNext(){const imgs=caseStartImages();if(caseStartImageIndex<imgs.length-1){const f=captureCaseStartForm();caseStartImageIndex++;renderCaseStartPreview(f);await syncCaseStartImage()}}
async function closeCaseStartPreview(){await fetch('/api/case-intro',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({visible:false})}).catch(()=>{});caseStartPreview.classList.remove('open');caseStartPreview.setAttribute('aria-hidden','true');document.body.classList.remove('case-start-lock');document.documentElement.classList.remove('case-start-locked');document.body.style.top='';window.scrollTo(0,caseStartPageY);caseStartCurrent=null;caseStartFull=null;caseStartPrepared=false;caseStartViewedImages=new Set()}
async function saveCaseStartSession(){const p=caseStartFull||{};const trainees=[1,2,3].map(i=>document.getElementById('caseStartName'+i)?.value.trim()||'');const traineeRoles=[1,2,3].map(i=>document.getElementById('caseStartRole'+i)?.value||'PO');const r=await fetch('/api/debriefing/session/save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({caseName:p.name||'',trainees,traineeRoles,exercisePurpose:document.getElementById('caseStartPurpose')?.value||'',caseDescription:p.caseText||[p.description,p.instructorText].filter(Boolean).join('\n\n')||'',caseInstructorText:'',sample:p.sample||{},opqrst:p.opqrst||{},attributions:{},reflections:[],learningPoints:[],summary:''})});if(!r.ok)throw new Error('Teilnehmende konnten nicht gespeichert werden.')}
async function launchCaseStart(){if(!caseStartCurrent||!caseStartFull)return;const btn=document.getElementById('caseStartRemote');btn.disabled=true;try{if(!caseStartPrepared)await applyCaseStartPreset();sessionStorage.setItem('vitasimExercisePurpose',document.getElementById('caseStartPurpose')?.value||'');await saveCaseStartSession();await fetch('/api/case-intro',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({visible:false})}).catch(()=>{});const r=await fetch('/api/recording/start',{method:'POST'});if(!r.ok)throw new Error('Training konnte nicht gestartet werden.');location.href='/remote.html?started=1'}catch(e){vitaLibraryNotice(e.message||'Training konnte nicht gestartet werden.');btn.disabled=false}}
document.getElementById('caseStartBack').onclick=closeCaseStartPreview;document.getElementById('caseStartX').onclick=closeCaseStartPreview;document.getElementById('caseStartRemote').onclick=launchCaseStart;caseStartPreview.addEventListener('click',e=>{if(e.target===caseStartPreview)closeCaseStartPreview()});
const modal=document.getElementById('libraryModal'),modalTitle=document.getElementById('libraryModalTitle'),modalLead=document.getElementById('libraryModalLead'),modalBody=document.getElementById('libraryModalBody'),modalStatus=document.getElementById('libraryModalStatus'),modalConfirm=document.getElementById('libraryModalConfirm'),modalCancel=document.getElementById('libraryModalCancel');
let modalAction=null;
function slugify(s){return String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ß/g,'ss').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,70)}
function openModal(title,lead,body,confirmText,action){modalTitle.textContent=title;modalLead.textContent=lead||'';modalBody.innerHTML=body;modalStatus.textContent='';modalConfirm.textContent=confirmText||'Übernehmen';modalAction=action;modal.classList.add('open');modal.setAttribute('aria-hidden','false');setTimeout(()=>modal.querySelector('input,select,button')?.focus(),40)}
function closeModal(){modal.classList.remove('open');modal.setAttribute('aria-hidden','true');modalAction=null}
modalCancel.onclick=closeModal;
modal.addEventListener('click',e=>{if(e.target===modal)closeModal()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&modal.classList.contains('open'))closeModal()});
modalConfirm.onclick=async()=>{if(!modalAction)return;modalConfirm.disabled=true;try{await modalAction()}finally{modalConfirm.disabled=false}};
async function verifyPin(pin){
  const r=await fetch('/api/access/unlock',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({area:'admin',pin})});
  if(!r.ok)throw new Error('PIN falsch.');
  return true;
}
function pinField(){return `<div class="library-modal-field full"><label>Ausbilder-PIN</label><input id="libActionPin" type="password" inputmode="numeric" autocomplete="off" placeholder="PIN eingeben"></div>`}

function openDelete(id){
  const p=cases.find(x=>x.id===id);if(!p)return;
  openModal('Fall löschen','Der Fall wird dauerhaft aus der Fallbibliothek entfernt. Nicht mehr von anderen Fällen verwendete Fallbilder werden ebenfalls gelöscht.',
    `<div class="library-modal-grid">${pinField()}<div class="library-modal-field full"><div style="padding:12px;border:1px solid #e1caca;border-radius:10px;background:#fff8f8"><b>${esc(p.name||p.id)}</b><br><span style="font-size:13px;color:#6b7f8e">${esc(p.description||'')}</span></div></div><div class="library-modal-field full"><label style="display:flex;align-items:center;gap:8px"><input id="deleteConfirm" type="checkbox" style="width:auto;min-height:0"> Ich möchte diesen Fall endgültig löschen.</label></div></div>`,
    'Fall löschen',
    async()=>{
      const pin=document.getElementById('libActionPin').value;
      if(!document.getElementById('deleteConfirm').checked)throw new Error('Bitte das Löschen bestätigen.');
      modalStatus.textContent='Fall wird gelöscht …';
      const r=await fetch('/api/preset/delete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,pin})});
      const out=await r.json().catch(()=>({}));
      if(!r.ok)throw new Error(out.error||'Fall konnte nicht gelöscht werden.');
      await reloadCases();
      modalStatus.textContent='Fall wurde gelöscht.'+(out.deletedImages?.length?` ${out.deletedImages.length} nicht mehr verwendete(s) Fallbild(er) wurde(n) entfernt.`:'');
      modalConfirm.textContent='Schließen';
      modalAction=async()=>closeModal();
    });
}

function openDuplicate(id){
  const p=cases.find(x=>x.id===id);if(!p)return;
  const suggested=p.name+' – Kopie', sid=slugify(id+'-kopie');
  openModal('Fall duplizieren','Es wird eine vollständige Kopie des Falls einschließlich Varianten, Ereignissen, Triggern und Bildzuordnungen angelegt.',
    `<div class="library-modal-grid">${pinField()}<div class="library-modal-field"><label>Neue ID / Dateiname</label><input id="dupId" value="${esc(sid)}"></div><div class="library-modal-field"><label>Neuer Falltitel</label><input id="dupName" value="${esc(suggested)}"></div></div>`,
    'Duplizieren',
    async()=>{
      const pin=document.getElementById('libActionPin').value;await verifyPin(pin);try{sessionStorage.setItem(VITASIM_EDITOR_AUTH_KEY,'1');sessionStorage.setItem(VITASIM_EDITOR_PIN_VALUE_KEY,pin.trim())}catch{}
      const newId=slugify(document.getElementById('dupId').value),newName=document.getElementById('dupName').value.trim();
      if(!newId||!newName)throw new Error('Bitte ID und Falltitel eingeben.');
      modalStatus.textContent='Fall wird dupliziert …';
      const r=await fetch('/api/preset/duplicate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sourceId:id,id:newId,name:newName})});
      const txt=await r.text();if(!r.ok)throw new Error(txt||'Duplizieren fehlgeschlagen.');
      modalStatus.textContent='Fall dupliziert. Die Kopie wird im Falleditor geöffnet.';
      await reloadCases();
      setTimeout(()=>location.href='/control?mode=editor&preset='+encodeURIComponent(newId)+'#fallEditorSection',350);
    });
}

async function openVariant(id){
  const p=cases.find(x=>x.id===id);if(!p)return;
  const sourceOptions=['<option value="base">Ausgangssituation</option>',...(p.variants||[]).map((v,i)=>`<option value="${i}">Variante: ${esc(v.name)}</option>`)].join('');
  openModal('Variante erzeugen','Die neue Variante wird innerhalb dieses Falls angelegt. Ausgangswerte und Rhythmus werden von der gewählten Quelle kopiert und können anschließend im Falleditor angepasst werden.',
    `<div class="library-modal-grid">${pinField()}<div class="library-modal-field"><label>Variantenname</label><input id="varName" value="Neue Variante"></div><div class="library-modal-field"><label>Werte übernehmen aus</label><select id="varSource">${sourceOptions}</select></div><div class="library-modal-field full"><label>Beschreibung</label><textarea id="varDesc" placeholder="z. B. schwerer Verlauf, kreislaufinstabil"></textarea></div></div>`,
    'Variante erzeugen',
    async()=>{
      const pin=document.getElementById('libActionPin').value;await verifyPin(pin);try{sessionStorage.setItem(VITASIM_EDITOR_AUTH_KEY,'1');sessionStorage.setItem(VITASIM_EDITOR_PIN_VALUE_KEY,pin.trim())}catch{}
      const name=document.getElementById('varName').value.trim(),desc=document.getElementById('varDesc').value.trim(),src=document.getElementById('varSource').value;
      if(!name)throw new Error('Bitte einen Variantennamen eingeben.');
      modalStatus.textContent='Fall wird geladen …';
      const full=await fetch('/api/preset?id='+encodeURIComponent(id),{cache:'no-store'}).then(async r=>{if(!r.ok)throw new Error(await r.text());return r.json()});
      const variants=Array.isArray(full.variants)?full.variants.slice():[];
      if(variants.length>=10)throw new Error('Maximal 10 Varianten pro Fall möglich.');
      const base=src==='base'?{values:{...(full.values||{})},rhythm:full.rhythm||''}:variants[Number(src)]||{values:{...(full.values||{})},rhythm:full.rhythm||''};
      variants.push({name,description:desc,values:{...(base.values||full.values||{})},rhythm:base.rhythm||''});
      const save={...full,id,variants};
      delete save.learningGoals;delete save.crmCriteria;delete save.preExistingConditions;delete save.medication;delete save.riskFactors;
      modalStatus.textContent='Variante wird gespeichert …';
      const r=await fetch('/api/preset/save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(save)});
      const txt=await r.text();if(!r.ok)throw new Error(txt||'Variante konnte nicht gespeichert werden.');
      modalStatus.textContent='Variante angelegt. Der Fall wird im Falleditor geöffnet.';
      await reloadCases();
      setTimeout(()=>location.href='/control?mode=editor&preset='+encodeURIComponent(id)+'#fallEditorSection',350);
    });
}

function dataUrlImageType(name,data){const m=String(data||'').match(/^data:([^;,]+)[;,]/);return m?m[1]:({'.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp'})[(String(name).match(/\.[^.]+$/)||[''])[0].toLowerCase()]||''}
async function importOnePackage(file,pin,overwrite){
  const parsed=JSON.parse(await file.text()),isPack=parsed&&parsed.format==='vitasim-case-package';
  const p=JSON.parse(JSON.stringify(isPack?parsed.preset:parsed));
  if(!p||typeof p!=='object')throw new Error('Kein gültiger Fall.');
  p.id=slugify(p.id||file.name.replace(/\.(vitasimexport|vitasim|json)$/i,''));
  if(!p.id||!p.name)throw new Error('ID oder Falltitel fehlt.');
  if(!overwrite&&cases.some(x=>x.id===p.id))return {status:'skip',id:p.id,name:p.name,reason:'bereits vorhanden'};
  const uploaded=[],renamed={};
  if(isPack&&Array.isArray(parsed.images)){
    for(const img of parsed.images.slice(0,12)){
      if(!img||!img.name||!img.data)continue;
      const ur=await fetch('/api/case-image/upload',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pin,name:img.name,type:img.type||dataUrlImageType(img.name,img.data),data:img.data})});
      const out=await ur.json().catch(()=>({}));if(!ur.ok)throw new Error(out.error||('Bildimport fehlgeschlagen: '+img.name));
      uploaded.push(out.filename);renamed[img.name]=out.filename;
    }
  }
  if(uploaded.length){
    p.images=uploaded;
    p.introImages=(Array.isArray(p.introImages)?p.introImages:uploaded).map(x=>renamed[x]||x).filter(x=>uploaded.includes(x));
    p.monitorImages=(Array.isArray(p.monitorImages)?p.monitorImages:uploaded).map(x=>renamed[x]||x).filter(x=>uploaded.includes(x));
    p.imageTitles=Object.fromEntries(Object.entries(p.imageTitles||{}).map(([k,v])=>[renamed[k]||k,v]).filter(([k])=>uploaded.includes(k)));
  }
  const r=await fetch('/api/preset/save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(p)});
  const txt=await r.text();if(!r.ok)throw new Error(txt||'Speichern fehlgeschlagen.');
  return {status:'ok',id:p.id,name:p.name,images:uploaded.length};
}

document.getElementById('bulkImportBtn').onclick=()=>{
  openModal('Import / Massenimport','Eine oder mehrere .vitasimexport-, .vitasim- oder .json-Dateien auf den Pi übernehmen. Für einen Einzelimport einfach nur eine Datei auswählen. Eingebettete Fallbilder werden automatisch mitimportiert.',
    `<div class="library-modal-grid">${pinField()}<div class="library-modal-field full"><label>Falldateien</label><input id="bulkFiles" type="file" multiple accept=".vitasimexport,.vitasim,.json,application/json"><div id="bulkFileList" class="bulk-file-list">Noch keine Dateien ausgewählt.</div></div><div class="library-modal-field full"><label style="display:flex;align-items:center;gap:8px"><input id="bulkOverwrite" type="checkbox" style="width:auto;min-height:0"> Vorhandene Fälle mit gleicher ID überschreiben</label></div></div>`,
    'Import starten',
    async()=>{
      const pin=document.getElementById('libActionPin').value;await verifyPin(pin);
      const files=[...document.getElementById('bulkFiles').files];if(!files.length)throw new Error('Bitte mindestens eine Falldatei auswählen.');
      const overwrite=document.getElementById('bulkOverwrite').checked,lines=[];let ok=0,skip=0,fail=0;
      for(let i=0;i<files.length;i++){
        const f=files[i];modalStatus.textContent=`Import ${i+1}/${files.length}: ${f.name}\n`+lines.slice(-6).join('\n');
        try{
          const out=await importOnePackage(f,pin,overwrite);
          if(out.status==='skip'){skip++;lines.push(`– ${f.name}: übersprungen (${out.reason})`)}
          else{ok++;lines.push(`✓ ${out.name}${out.images?` · ${out.images} Bild(er)`:''}`)}
        }catch(e){fail++;lines.push(`✕ ${f.name}: ${e.message}`)}
      }
      await reloadCases();
      modalStatus.textContent=`Import abgeschlossen: ${ok} importiert, ${skip} übersprungen, ${fail} fehlgeschlagen.\n`+lines.join('\n');
      modalConfirm.textContent='Fertig';
      modalAction=async()=>closeModal();
    });
  const input=document.getElementById('bulkFiles'),list=document.getElementById('bulkFileList');
  input.onchange=()=>{const fs=[...input.files];list.innerHTML=fs.length?fs.map((f,i)=>`<div>${i+1}. ${esc(f.name)}</div>`).join(''):'Noch keine Dateien ausgewählt.'};
};


let measureCatalogAdminData={groups:[],measures:[]},measureAdminPin='';
const measureAdminOverlay=document.getElementById('measureAdminOverlay'),measureAdminHost=document.getElementById('measureCatalogAdmin'),measureAdminFilter=document.getElementById('measureAdminFilter'),measureAdminSearch=document.getElementById('measureAdminSearch'),measureAdminStatus=document.getElementById('measureCatalogStatus');
function measureAdminEsc(v){return esc(v||'')}
async function openMeasureAdmin(){
  openModal('Maßnahmendoku verwalten','Dieser Bereich ist mit dem Ausbilder-PIN geschützt.',pinField(),'Öffnen',async()=>{
    const pin=document.getElementById('libActionPin').value;
    modalStatus.textContent='PIN wird geprüft …';
    await verifyPin(pin);measureAdminPin=pin;closeModal();
    measureAdminOverlay.classList.add('open');measureAdminOverlay.setAttribute('aria-hidden','false');measureAdminStatus.textContent='Lade Maßnahmen …';
    try{measureCatalogAdminData=await fetch('/api/measure-catalog',{cache:'no-store'}).then(async r=>{if(!r.ok)throw new Error(await r.text());return r.json()});renderMeasureCatalogAdmin();measureAdminStatus.textContent=''}catch(e){measureAdminStatus.textContent=e.message}
  });
}
function closeMeasureAdmin(){measureAdminOverlay.classList.remove('open');measureAdminOverlay.setAttribute('aria-hidden','true');measureAdminPin=''}
function renderMeasureCatalogAdmin(){
  const groups=measureCatalogAdminData.groups||[],previous=measureAdminFilter.value||'';
  measureAdminFilter.innerHTML='<option value="">Alle Bereiche</option>'+groups.map(g=>`<option value="${measureAdminEsc(g.key)}">${measureAdminEsc(g.short||g.key)} · ${measureAdminEsc(g.title)}</option>`).join('');
  measureAdminFilter.value=groups.some(g=>g.key===previous)?previous:'';
  const selected=measureAdminFilter.value||'',q=String(measureAdminSearch?.value||'').trim().toLowerCase();
  const indexed=(measureCatalogAdminData.measures||[]).map((m,i)=>({m,i})).filter(x=>(!selected||x.m.group===selected)&&(!q||String(x.m.label||'').toLowerCase().includes(q)));
  const rowHtml=({m,i})=>{const f1=m.fields?.[0]||{},f2=m.fields?.[1]||{},g=groups.find(x=>x.key===m.group)||groups[0]||{};return `<details class="measure-admin-row" data-mi="${i}"><summary class="measure-admin-summary"><span class="measure-admin-color" style="background:${measureAdminEsc(g.color||'#35546f')}"></span><b>${measureAdminEsc(m.label)}</b><small>${m.fields?.length||0} Zusatzfeld(er)</small></summary><div class="measure-admin-body"><div class="measure-admin-main"><label>Bereich<select data-k="group">${groups.map(x=>`<option value="${measureAdminEsc(x.key)}" ${x.key===m.group?'selected':''}>${measureAdminEsc(x.short||x.key)} · ${measureAdminEsc(x.title)}</option>`).join('')}</select></label><label>Maßnahme<input data-k="label" value="${measureAdminEsc(m.label)}"></label><button type="button" onclick="removeMeasureCatalogRow(${i})">Entfernen</button></div><div class="measure-admin-fields"><div class="measure-admin-field"><h4>Zusatzfeld 1</h4><label>Bezeichnung<input data-k="f1label" value="${measureAdminEsc(f1.label||'')}" placeholder="z. B. Methode"></label><label>Auswahlwerte<textarea data-k="f1opts" placeholder="Eine Option pro Zeile">${measureAdminEsc((f1.options||[]).join('\n'))}</textarea></label></div><div class="measure-admin-field"><h4>Zusatzfeld 2</h4><label>Bezeichnung<input data-k="f2label" value="${measureAdminEsc(f2.label||'')}" placeholder="optional"></label><label>Auswahlwerte<textarea data-k="f2opts" placeholder="Eine Option pro Zeile">${measureAdminEsc((f2.options||[]).join('\n'))}</textarea></label></div></div></div></details>`};
  const visibleGroups=groups.filter(g=>indexed.some(x=>x.m.group===g.key));
  measureAdminHost.innerHTML=visibleGroups.map(g=>{const items=indexed.filter(x=>x.m.group===g.key);return `<section class="measure-admin-group-block"><div class="measure-admin-group-head"><span class="measure-admin-group-badge" style="background:${measureAdminEsc(g.color||'#35546f')}">${measureAdminEsc(g.short||g.key)}</span><b>${measureAdminEsc(g.title)}</b><small>${items.length} Maßnahme${items.length===1?'':'n'}</small></div><div class="measure-admin-group-rows">${items.map(rowHtml).join('')}</div></section>`}).join('')||'<div class="library-status">Keine Maßnahmen in diesem Bereich.</div>';
}
function readMeasureCatalogAdmin(){const groups=measureCatalogAdminData.groups||[],current=[...(measureCatalogAdminData.measures||[])];document.querySelectorAll('#measureCatalogAdmin .measure-admin-row').forEach(row=>{const i=Number(row.dataset.mi),get=k=>row.querySelector(`[data-k="${k}"]`)?.value.trim()||'',fields=[];for(const n of [1,2]){const label=get('f'+n+'label'),opts=get('f'+n+'opts').split(/\n|,/).map(x=>x.trim()).filter(Boolean);if(label)fields.push({label,options:opts})}const label=get('label');if(label)current[i]={id:(current[i]?.id||label).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9_-]+/g,'-').replace(/^-|-$/g,''),group:get('group')||groups[0]?.key||'EE',label,fields}});return {groups,measures:current.filter(m=>m&&m.label)}}
function addMeasureCatalogRow(){measureCatalogAdminData=readMeasureCatalogAdmin();const i=measureCatalogAdminData.measures.length;measureCatalogAdminData.measures.push({id:'neu-'+Date.now(),group:measureCatalogAdminData.groups?.[0]?.key||'EE',label:'Neue Maßnahme',fields:[]});measureAdminFilter.value='';if(measureAdminSearch)measureAdminSearch.value='';renderMeasureCatalogAdmin();measureAdminHost.querySelector(`.measure-admin-row[data-mi="${i}"] input[data-k="label"]`)?.focus()}
function removeMeasureCatalogRow(i){measureCatalogAdminData=readMeasureCatalogAdmin();measureCatalogAdminData.measures.splice(i,1);renderMeasureCatalogAdmin()}
async function saveMeasureCatalogAdmin(){measureAdminStatus.textContent='Speichere …';try{const payload=readMeasureCatalogAdmin();const r=await fetch('/api/measure-catalog',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pin:measureAdminPin,catalog:payload})}),out=await r.json().catch(()=>({}));if(!r.ok||!out.ok)throw new Error(out.error||'Speichern fehlgeschlagen');measureCatalogAdminData=out.catalog;renderMeasureCatalogAdmin();measureAdminStatus.textContent='Maßnahmen gespeichert.'}catch(e){measureAdminStatus.textContent=e.message}}
document.getElementById('openMeasureAdmin').onclick=openMeasureAdmin;document.getElementById('measureAdminClose').onclick=closeMeasureAdmin;document.getElementById('measureAdminAdd').onclick=addMeasureCatalogRow;document.getElementById('measureAdminSave').onclick=saveMeasureCatalogAdmin;measureAdminFilter.onchange=()=>{measureCatalogAdminData=readMeasureCatalogAdmin();renderMeasureCatalogAdmin()};measureAdminSearch.oninput=()=>renderMeasureCatalogAdmin();measureAdminOverlay.addEventListener('click',e=>{if(e.target===measureAdminOverlay)closeMeasureAdmin()});


// Bewertungsverwaltung: siehe /js/library/assessment-admin.js



const archiveOverlay=document.getElementById('archiveOverlay'),archiveList=document.getElementById('archiveList'),archiveDetail=document.getElementById('archiveDetail');
function fmtArchiveDuration(sec){sec=Math.max(0,Math.round(Number(sec)||0));return String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0')}
function fmtArchiveDate(v){try{return new Date(v).toLocaleString('de-AT')}catch{return String(v||'')}}
async function loadAutosaveStatus(){try{const a=await fetch('/api/session/autosave/status',{cache:'no-store'}).then(r=>r.json());const b=document.getElementById('autosaveBanner');b.hidden=!a.available;if(a.available)document.getElementById('autosaveMeta').textContent=[a.caseName||'Fall',a.exercisePurpose||'',fmtArchiveDuration(a.elapsed),a.savedAt?('gesichert '+fmtArchiveDate(a.savedAt)):''].filter(Boolean).join(' · ')}catch{}}
document.getElementById('restoreAutosave').onclick=async()=>{if(!confirm('Letzte Sitzung wiederherstellen?'))return;const r=await fetch('/api/session/autosave/restore',{method:'POST'});if(r.ok)location.href='/remote.html?restored=1';else alert('Sitzung konnte nicht wiederhergestellt werden.')};
document.getElementById('discardAutosave').onclick=async()=>{if(!confirm('Autosave wirklich verwerfen?'))return;await fetch('/api/session/autosave/discard',{method:'POST'});loadAutosaveStatus()};
async function openArchive(){archiveOverlay.classList.add('open');archiveOverlay.setAttribute('aria-hidden','false');archiveDetail.hidden=true;archiveList.innerHTML='<div class="library-status">Lade Archiv …</div>';try{const rows=await fetch('/api/session/archive',{cache:'no-store'}).then(r=>r.json());archiveList.innerHTML=rows.length?rows.map(a=>`<div class="archive-row"><div><b>${esc(a.caseName||'Fall')}</b><small>${esc(fmtArchiveDate(a.archivedAt))} · ${esc(a.exercisePurpose||'Training')} · ${fmtArchiveDuration(a.duration)}${a.trainees?.filter(Boolean).length?' · '+esc(a.trainees.filter(Boolean).join(', ')):''}${a.exercisePurpose==='RS-Prüfung'?' · '+Number(a.score||0)+'/200 P':''}</small></div><button type="button" onclick="openArchiveItem('${esc(a.id)}')">Öffnen</button></div>`).join(''):'<div class="library-status">Noch keine abgeschlossenen Sitzungen vorhanden.</div>'}catch(e){archiveList.innerHTML='<div class="library-status">Archiv konnte nicht geladen werden.</div>'}}
async function openArchiveItem(id){try{const a=await fetch('/api/session/archive/item?id='+encodeURIComponent(id),{cache:'no-store'}).then(r=>r.json()),s=a.session||{},ass=s.criticalAssessments||{},alg=s.algorithmAssessments||{};const rows=[...Object.entries(ass).map(([k,x])=>({k,level:x.level,points:x.points,comment:x.comment})),...Object.entries(alg).map(([k,x])=>({k,level:x.level,points:x.points,comment:x.comment}))];archiveDetail.hidden=false;archiveDetail.innerHTML=`<h3>${esc(a.caseName||'Fall')}</h3><div class="archive-meta-grid"><div><small>Datum</small>${esc(fmtArchiveDate(a.archivedAt))}</div><div><small>Übungszweck</small>${esc(a.exercisePurpose||'Training')}</div><div><small>Dauer</small>${fmtArchiveDuration(a.duration)}</div><div><small>${a.exercisePurpose==='RS-Prüfung'?'Punkte':'Teilnehmende'}</small>${a.exercisePurpose==='RS-Prüfung'?Number(a.score||0)+'/200':esc((a.trainees||[]).filter(Boolean).join(', ')||'—')}</div></div>${rows.length?`<div class="archive-assess">${rows.map(x=>`<div class="archive-assess-row"><span>${esc(x.k)}${x.comment?' – '+esc(x.comment):''}</span><b>${esc(x.level||'unrated')}${a.exercisePurpose==='RS-Prüfung'?' · '+Number(x.points||0)+' P':''}</b></div>`).join('')}</div>`:''}`;archiveDetail.scrollIntoView({behavior:'smooth',block:'nearest'})}catch{alert('Sitzung konnte nicht geöffnet werden.')}}
document.getElementById('openArchive').onclick=openArchive;document.getElementById('archiveClose').onclick=()=>{archiveOverlay.classList.remove('open');archiveOverlay.setAttribute('aria-hidden','true')};archiveOverlay.addEventListener('click',e=>{if(e.target===archiveOverlay)document.getElementById('archiveClose').click()});loadAutosaveStatus();

q.oninput=cat.onchange=diff.onchange=render;
