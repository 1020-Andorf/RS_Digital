(function(){
let triggerState={labels:[],outcomes:{}};
function ensureDialog(){
  let dlg=document.getElementById('vitasmartReactionDialog');
  if(dlg)return dlg;
  dlg=document.createElement('div');
  dlg.id='vitasmartReactionDialog';
  dlg.hidden=true;
  dlg.innerHTML='<div class="vitasmart-reaction-backdrop"></div><section class="vitasmart-reaction-card" role="dialog" aria-modal="true"><div class="vitasmart-reaction-head"><div><b>Patientenreaktion dokumentieren</b><small id="vitasmartReactionLabel"></small></div><button type="button" id="vitasmartReactionClose">×</button></div><div id="vitasmartReactionButtons" class="vitasmart-reaction-buttons"></div><p>Dokumentation – falls im Fall verknüpft, wird zusätzlich das zugehörige Fallereignis ausgelöst.</p></section>';
  const style=document.createElement('style');
  style.textContent='#vitasmartReactionDialog{position:fixed;inset:0;z-index:9998;display:grid;place-items:center;padding:16px}#vitasmartReactionDialog[hidden]{display:none!important}.vitasmart-reaction-backdrop{position:absolute;inset:0;background:rgba(5,24,39,.58)}.vitasmart-reaction-card{position:relative;width:min(520px,100%);background:#fff;border-radius:16px;padding:16px;border:1px solid #bfd0dd;box-shadow:0 20px 60px #0005}.vitasmart-reaction-head{display:flex;justify-content:space-between;gap:10px;align-items:start;margin-bottom:12px}.vitasmart-reaction-head b{display:block;font-size:18px;color:#173955}.vitasmart-reaction-head small{display:block;color:#60788d;margin-top:3px}.vitasmart-reaction-head button{width:36px;height:36px;border:0;border-radius:9px;background:#edf4f8;font-size:22px;color:#173955}.vitasmart-reaction-buttons{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.vitasmart-reaction-buttons button{min-height:50px;border-radius:10px;border:1px solid #bfd0dd;background:#fff;font-weight:850}.vitasmart-reaction-buttons .better{background:#effbf4;border-color:#92d7ae;color:#137945}.vitasmart-reaction-buttons .same{background:#eef7ff;border-color:#9ec7ef;color:#1768a9}.vitasmart-reaction-buttons .worse{background:#fff1f2;border-color:#ef9eaa;color:#b32338}.vitasmart-reaction-card p{margin:12px 0 0;color:#687f91;font-size:12px}@media(max-width:520px){.vitasmart-reaction-buttons{grid-template-columns:1fr}.vitasmart-reaction-card{align-self:end;margin-bottom:calc(12px + env(safe-area-inset-bottom,0px))}}';
  document.head.appendChild(style);document.body.appendChild(dlg);return dlg;
}
async function syncTriggers(){try{const r=await fetch('/api/checklist/triggers',{cache:'no-store'});const x=await r.json();triggerState={labels:Array.isArray(x.labels)?x.labels:[],outcomes:x.outcomes||{}};return triggerState}catch(_){triggerState={labels:[],outcomes:{}};return triggerState}}
function isTrigger(label){return Array.isArray(triggerState.outcomes?.[label])&&triggerState.outcomes[label].length>0}
async function askReaction(label){
  if(!isTrigger(label))return null;
  const dlg=ensureDialog(),buttons=dlg.querySelector('#vitasmartReactionButtons'),lab=dlg.querySelector('#vitasmartReactionLabel'),close=dlg.querySelector('#vitasmartReactionClose');
  lab.textContent=label;const allowed=triggerState.outcomes[label]||[];const names={better:'Besserung',same:'Gleichbleibend',worse:'Verschlechterung'};
  return await new Promise(resolve=>{
    const finish=v=>{dlg.hidden=true;buttons.innerHTML='';resolve(v)};
    close.onclick=()=>finish(null);dlg.querySelector('.vitasmart-reaction-backdrop').onclick=()=>finish(null);
    buttons.innerHTML=allowed.map(k=>`<button type="button" class="${k}" data-outcome="${k}">${names[k]}</button>`).join('');
    buttons.querySelectorAll('[data-outcome]').forEach(btn=>btn.onclick=async()=>{const outcome=btn.dataset.outcome;btn.disabled=true;try{const r=await fetch('/api/checklist/reaction',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({label,outcome})});const x=await r.json().catch(()=>({}));if(!r.ok||!x.ok)throw new Error(x.error||'Reaktion konnte nicht dokumentiert werden.');finish(outcome)}catch(e){alert(e.message);btn.disabled=false}});
    dlg.hidden=false;
  });
}
window.VitaSmart={isTrigger,syncTriggers,askReaction,async sendMonitorContent(payload){const r=await fetch('/api/monitor/content',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});const x=await r.json().catch(()=>({}));if(!r.ok||!x.ok)throw new Error(x.error||'Monitorinhalt fehlgeschlagen');return x;}};
})();
