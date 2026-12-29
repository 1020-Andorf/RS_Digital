"use strict";
/* V3.20.13: observation rail for the Steuergerät, read-only always-visible
   assessment summary. The separate /notes page is intentionally unchanged. */
window.VitaSimTrainerNotes=(function(){
 const key='vitasim.personalNotes.v1', metaKey='vitasim.personalNotes.meta.v1';
 const marksKey='vitasim.trainerObservations.v1', enabledKey='vitasim.trainerNotes.enabled.v1';
 const categories=[['3S','3S'],['EE','EE'],['A','A'],['B','B'],['C','C'],['D','D'],['E','E'],['APP','Apparative Diagnostik'],['MASS','Weitere Maßnahmen'],['KOM','Kommunikation']];
 const helpers={'3S':[['Szene','Umgebung'],['Sicherheit','Eigenschutz'],['Situation','Lage']],ABCDE:[['A','Atemweg'],['B','Atmung'],['C','Kreislauf'],['D','Neurologie'],['E','Exposure']], 'SAMPLE(R)':[ ['S','Symptome'],['A','Allergien'],['M','Medikamente'],['P','Vorgeschichte'],['L','Letzte Aufnahme'],['E','Ereignis'],['R','Risikofaktoren']],OPQRST:[['O','Beginn'],['P','Auslöser/Linderung'],['Q','Charakter'],['R','Region'],['S','Stärke'],['T','Verlauf']]};
 const $=id=>document.getElementById(id);
 let toggle,section,content,popup,body,previousFocus,clock=0,interval=null,knownToken='',helper='ABCDE';
 let currentSession='';
 const el=(tag,cls,txt)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(txt!==undefined)node.textContent=txt;return node};
 function enabled(){return !!toggle?.checked}
 function read(key,fallback){try{const v=JSON.parse(localStorage.getItem(key)||'null');return v===null?fallback:v}catch{return fallback}}
 function load(){const result=read(key,[]);return Array.isArray(result)?result:[]}
 function observations(){const result=read(marksKey,{});return result&&typeof result==='object'&&!Array.isArray(result)?result:{}}
 function write(key,data){try{localStorage.setItem(key,JSON.stringify(data));return true}catch{alert('Notizen konnten nicht gespeichert werden. Bitte Browserspeicher prüfen.');return false}}
 function fmt(n){n=Math.max(0,Math.floor(Number(n)||0));return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')}
 function renderSummary(){const aside=$('trainerAssessmentNotes'),out=$('trainerAssessmentNotesBody');if(!aside||!out)return;
  const backdrop=$('debriefBackdrop'),panel=$('guidedAssessmentPanel'),parent=aside.parentElement;
  const algorithmDebrief=document.body.classList.contains('algorithm-case');
  const shown=enabled()&&backdrop&&!backdrop.hidden&&panel&&!panel.hidden&&!algorithmDebrief;
  aside.hidden=!shown;parent?.classList.toggle('tn-assessment-layout',!!shown);if(!shown)return;
  out.replaceChildren();let count=0;
  const all=observations();for(const [id,title] of categories){const record=all[id];if(!record||(!record.mark&&!record.comment?.trim()))continue;count++;
   const row=el('div','tn-summary-row');row.append(el('b','',title),el('span',record.mark==='yes'?'yes':record.mark==='no'?'no':'unset',record.mark==='yes'?'✓':record.mark==='no'?'✗':'–'),el('span','',record.comment||''));out.append(row)}
  for(const note of load()){count++;const row=el('div','tn-summary-free');row.append(el('time','',note.time||'--:--'),el('span','',note.text||''));out.append(row)}
  if(!count)out.append(el('p','tn-summary-empty','Noch keine Beobachtungen.'));
 }
 function renderPopup(){if(!body)return;body.replaceChildren();const all=observations();let count=0;
  for(const [id,title] of categories){const r=all[id];if(!r||(!r.mark&&!r.comment?.trim()))continue;count++;const row=el('div','tn-item');row.append(el('b','tn-stamp',title),el('span','tn-text',(r.mark==='yes'?'✓ ':r.mark==='partial'?'Teilweise ':r.mark==='no'?'✗ ':'')+(r.comment||'')));body.append(row)}
  for(const n of load()){count++;addRow(body,n,false)}if(!count)body.append(el('p','tn-empty','Noch keine Notizen auf diesem Gerät.'))}
 function addRow(parent,n,canDelete){const row=el('div','tn-item');row.append(el('span','tn-stamp',n.time||'--:--'),el('span','tn-text',n.text||''));if(canDelete){const b=el('button','tn-delete','Löschen');b.type='button';b.onclick=()=>{write(key,load().filter(x=>x.id!==n.id));renderAll()};row.append(b)}parent.append(row)}
 function renderList(){const area=$('tnSaved');if(area){area.replaceChildren();const notes=load();if(!notes.length)area.append(el('div','tn-empty','Noch keine Zusatznotizen.'));else notes.forEach(n=>addRow(area,n,true))}}
 function renderAll(){renderList();renderSummary();if(popup&&!popup.hidden)renderPopup()}
 function close(){if(!popup||popup.hidden)return;popup.hidden=true;body.replaceChildren();if(previousFocus?.isConnected)previousFocus.focus()}
 function open(){if(!enabled()||!popup)return;previousFocus=document.activeElement;renderPopup();popup.hidden=false;popup.querySelector('.trainer-notes-dialog-head button')?.focus()}
 function saveNote(text){const note={id:Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7),time:fmt(clock),text};if(write(key,[...load(),note].slice(-1000)))renderAll()}
 function clearNotes(){if(!confirm('Alle Beobachtungen und Zusatznotizen auf diesem Gerät löschen?'))return;if(write(key,[])&&write(marksKey,{})){renderObservations();renderAll()}}
 function setObservation(id,changes){const all=observations();const next={...all,[id]:{...(all[id]||{}),...changes,time:fmt(clock)}};if(!write(marksKey,next))return false;renderSummary();if(popup&&!popup.hidden)renderPopup()}
 function renderObservations(){const target=$('tnObservations');if(!target)return;target.replaceChildren();const all=observations();for(const [id,title] of categories){
   if(window.observationTile){
    const labels={'3S':'3S · Sicherheit',EE:'Erster Eindruck',A:'Atemweg',B:'Atmung',C:'Kreislauf',D:'Neurologie',E:'Umgebung'};
    target.append(window.observationTile(id,labels[id]||title,all[id],220,changes=>setObservation(id,changes)));
    continue;
   }
   const entry=el('div','tn-observation-row');const head=el('div','tn-observation-top');head.append(el('span','tn-observation-title',title));const buttons=el('div','tn-mark-buttons');
   for(const [state,symbol,name] of [['yes','✓','Durchgeführt'],['no','✗','Auffällig']]){
     const button=el('button',state,symbol);button.type='button';button.title=title+': '+name;button.setAttribute('aria-label',title+': '+name);button.setAttribute('aria-pressed',String(all[id]?.mark===state));
     button.onclick=()=>{const mark=observations()[id]?.mark===state?'':state;setObservation(id,{mark});buttons.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b===button&&mark===state)))};
     buttons.append(button)}head.append(buttons);entry.append(head);
   const comment=el('input');comment.type='text';comment.maxLength=220;comment.placeholder='Kurzkommentar …';comment.setAttribute('aria-label','Kommentar zu '+title);comment.value=all[id]?.comment||'';comment.addEventListener('input',()=>setObservation(id,{comment:comment.value}));entry.append(comment);target.append(entry)
  }}
 function showHelpers(){const tabs=$('tnHelperTabs'),list=$('tnHelperItems');if(!tabs||!list)return;tabs.replaceChildren();list.replaceChildren();for(const [name,items] of Object.entries(helpers)){
  const button=el('button',name===helper?'active':'',name);button.type='button';button.onclick=()=>{helper=name;showHelpers()};tabs.append(button);
  if(name!==helper)continue;for(const [k,v] of items){const row=el('div','tn-helper-row');row.append(el('b','',k),el('span','',v));list.append(row)}}}
 function mount(){content.replaceChildren();content.append(el('div','tn-quick-head',window.observationTile?'Tippen wechselt den Status. ✎ öffnet den Kommentar.':'✓ / ✗ auswählen, bei Bedarf kurz kommentieren.'));
  const list=el('div','tn-observation-list');list.id='tnObservations';content.append(list);renderObservations();
  const extraButton=el('button','tn-secondary-toggle','＋ Zusatznotizen & Merkhilfen');extraButton.type='button';extraButton.setAttribute('aria-expanded','false');content.append(extraButton);
  const extra=el('div','tn-extra-box');extra.hidden=true;extraButton.onclick=()=>{extra.hidden=!extra.hidden;extraButton.setAttribute('aria-expanded',String(!extra.hidden))};content.append(extra);
  const meta=el('div','tn-meta');meta.append(el('span','','Nur auf diesem Gerät'),el('strong','','Fallzeit: --:--'));meta.lastChild.id='tnClock';extra.append(meta);
  const details=el('details','tn-tools');details.append(el('summary','','Merkhilfen'));const tabs=el('div','tn-helper-tabs');tabs.id='tnHelperTabs';const items=el('div','tn-helper-list');items.id='tnHelperItems';details.append(tabs,items);extra.append(details);
  const entry=el('div','tn-entry');const label=el('label','','Freie Zusatznotiz');label.htmlFor='tnInput';const input=el('textarea');input.id='tnInput';input.placeholder='Weitere Beobachtung …';const actions=el('div','tn-entry-actions');const save=el('button','','Speichern');const marker=el('button','','Zeitmarker');save.type=marker.type='button';save.onclick=()=>{const text=input.value.trim();if(!text)return;saveNote(text.slice(0,3000));input.value=''};marker.onclick=()=>saveNote('Wichtiger Moment (Marker)');actions.append(save,marker);entry.append(label,input,actions);extra.append(entry);
  const head=el('div','tn-list-head');head.append(el('strong','','Zusatznotizen'));const clear=el('button','tn-clear','Alles löschen');clear.type='button';clear.onclick=clearNotes;head.append(clear);extra.append(head);
  const saved=el('div','tn-list');saved.id='tnSaved';extra.append(saved);
  showHelpers();renderAll();poll();if(!interval)interval=setInterval(poll,1800)
 }
 function updateLayout(){const wrapper=$('trainerWorkspace');wrapper?.classList.toggle('notes-expanded',enabled());content.hidden=!enabled();const rail=$('trainerNotesRailButton');rail?.setAttribute('aria-expanded',String(enabled()));const button=$('liveNotesOpen');if(button)button.hidden=true;const debrief=$('debriefNotesOpen');if(debrief)debrief.hidden=true;renderSummary()}
 function switchNotes(value){const alwaysOn=true;try{localStorage.setItem(enabledKey,'1')}catch{}toggle.checked=alwaysOn;mount();updateLayout()}
 function pollToken(token){if(!token)return;if(!knownToken){knownToken=token;write(metaKey,{token});return}if(token===knownToken)return;knownToken=token;write(metaKey,{token});try{localStorage.removeItem(key);localStorage.removeItem(marksKey);localStorage.removeItem('vitasim.notesFreeDraft.v1')}catch{}renderObservations();renderAll();const input=$('tnInput');if(input)input.value=''}
 async function poll(){try{const res=await fetch('/api/state',{cache:'no-store'});if(!res.ok)return;const state=await res.json();clock=Number(state.elapsed)||0;pollToken(String(state.noteSessionToken||''));const label=$('tnClock');if(label)label.textContent='Fallzeit: '+fmt(clock)}catch{}}
 function init(){section=$('trainerNotesSection');toggle=$('trainerNotesToggle');content=$('trainerNotesContent');popup=$('trainerNotesPopup');body=$('trainerNotesPopupBody');if(!section||!toggle)return;
  knownToken=read(metaKey,{})?.token||'';section.hidden=false;toggle.checked=true;toggle.disabled=true;const railButton=$('trainerNotesRailButton');if(railButton){railButton.disabled=true;railButton.title='Beobachtungen dauerhaft eingeblendet';railButton.setAttribute('aria-expanded','true')}switchNotes(true);
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&popup&&!popup.hidden){e.preventDefault();close()}});
  window.addEventListener('storage',e=>{if(e.key===key||e.key===marksKey){renderObservations();renderAll()}});
  const d=$('debriefBackdrop');if(d){new MutationObserver(()=>renderSummary()).observe(d,{attributes:true,attributeFilter:['hidden']})}
  const panel=$('guidedAssessmentPanel');if(panel){new MutationObserver(()=>renderSummary()).observe(panel,{attributes:true,attributeFilter:['hidden']})}
  // Im Algorithmustraining wird mit der neuen PO/GO-Checkliste gearbeitet;
  // dort bleibt die Beobachtungsspalte bewusst ausgeblendet. In allen anderen
  // Trainingsansichten bleibt sie wie gewohnt sichtbar.
  const algorithmHost=$('trainerAlgorithmNotesHost');
  const normalHost=$('trainerWorkspace');
  function placeRail(){
    if(!normalHost)return;
    const isAlgorithm=document.body.classList.contains('algorithm-case');
    const afterRosc=isAlgorithm&&document.body.classList.contains('cpr-rosc-active');
    if(isAlgorithm&&!afterRosc){
      section.hidden=true;
      if(algorithmHost)algorithmHost.hidden=true;
      normalHost.classList.remove('notes-expanded','algorithm-notes-elsewhere');
      return;
    }
    // CPR after ROSC: structured observation rail is available next to the measures.
    section.hidden=false;
    if(section.parentElement!==normalHost)normalHost.append(section);
    if(algorithmHost)algorithmHost.hidden=true;
    normalHost.classList.remove('algorithm-notes-elsewhere');
    updateLayout();
  }
  new MutationObserver(placeRail).observe(document.body,{attributes:true,attributeFilter:['class']});placeRail();
  // Check session token even with the rail closed, so a new case clears all local entries.
  if(!interval)interval=setInterval(poll,1800);poll()
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
 return {open,close,enabled};
})();
