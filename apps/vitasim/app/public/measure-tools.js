(()=>{
let catalogPromise=null;
function esc(s){return String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));}
async function getCatalog(force=false){
  if(force||!catalogPromise) catalogPromise=fetch('/api/measure-catalog',{cache:'no-store'}).then(r=>{if(!r.ok)throw new Error('Maßnahmenkonfiguration nicht verfügbar.');return r.json()});
  return catalogPromise;
}
function ensureDialog(){
  let dlg=document.getElementById('vitasimMeasureDialog');if(dlg)return dlg;
  dlg=document.createElement('div');dlg.id='vitasimMeasureDialog';dlg.hidden=true;
  dlg.innerHTML='<div class="vsm-backdrop"></div><section class="vsm-card" role="dialog" aria-modal="true"><div class="vsm-head"><div><b id="vsmTitle">Maßnahme dokumentieren</b><small>Pro Überschrift eine Option antippen · danach ggf. Patientenreaktion</small></div><button type="button" id="vsmClose" aria-label="Schließen">×</button></div><div id="vsmFields" class="vsm-fields"></div><label class="vsm-comment">Kommentar (optional)<textarea id="vsmComment" maxlength="300" placeholder="Kurze Zusatznotiz"></textarea></label><div class="vsm-actions"><button type="button" id="vsmCancel">Abbrechen</button><button type="button" id="vsmSave" class="primary">Übernehmen</button></div></section>';
  document.body.appendChild(dlg);
  const style=document.createElement('style');style.textContent=`
#vitasimMeasureDialog{position:fixed;inset:0;z-index:9997;display:grid;place-items:center;padding:16px}#vitasimMeasureDialog[hidden]{display:none!important}.vsm-backdrop{position:absolute;inset:0;background:rgba(5,24,39,.58)}.vsm-card{position:relative;width:min(560px,100%);background:#fff;border:1px solid #bfd0dd;border-radius:17px;box-shadow:0 24px 70px #0005;padding:16px}.vsm-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:14px}.vsm-head b{display:block;color:#173955;font-size:19px}.vsm-head small{display:block;color:#6a8193;margin-top:3px}.vsm-head button{width:38px;height:38px;border:0;border-radius:10px;background:#edf4f8;color:#173955;font-size:22px;cursor:pointer}.vsm-fields{display:grid;gap:10px}.vsm-field{display:grid;gap:6px}.vsm-field span,.vsm-comment{font-weight:800;color:#244f70;font-size:13px}.vsm-field select{display:none}.vsm-comment textarea{width:100%;min-height:78px;border:1px solid #bdd0df;border-radius:10px;background:#fff;padding:10px 11px;font:inherit;color:#173955;resize:vertical}.vsm-comment{display:grid;gap:6px;margin-top:10px}.vsm-option-group{display:grid;gap:7px;padding:10px;border:1px solid #d1dfe8;border-radius:12px;background:#f8fbfd}.vsm-option-group>span{font-weight:900;color:#244f70;font-size:13px}.vsm-option-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.vsm-option{position:relative;display:flex;align-items:center;gap:8px;min-height:44px;padding:8px 10px;border:1px solid #bfd0dd;border-radius:10px;background:#fff;color:#173955;font-weight:800;font-size:13px;cursor:pointer}.vsm-option input{position:absolute;opacity:0;pointer-events:none}.vsm-check{width:20px;height:20px;flex:0 0 20px;border:2px solid #9fb6c6;border-radius:6px;display:grid;place-items:center;color:#fff;font-size:13px;font-weight:900;background:#fff}.vsm-option input:checked+.vsm-check{background:#167de2;border-color:#167de2}.vsm-option input:checked+.vsm-check::after{content:"✓"}.vsm-option:has(input:checked){border-color:#167de2;background:#eef7ff}.vsm-no-fields{color:#687f91;font-size:13px;padding:8px 0}@media(max-width:560px){.vsm-option-list{grid-template-columns:1fr}}.vsm-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:14px}.vsm-actions button{min-height:45px;border:1px solid #b9ccda;border-radius:10px;background:#fff;color:#173955;font-weight:850;cursor:pointer}.vsm-actions .primary{background:#167de2;border-color:#167de2;color:#fff}@media(max-width:560px){.vsm-card{align-self:end;margin-bottom:calc(10px + env(safe-area-inset-bottom,0px));border-radius:18px}.vsm-actions{grid-template-columns:1fr}.vsm-card{max-height:84vh;overflow:auto}}`;
  document.head.appendChild(style);return dlg;
}

function ensureRepeatDialog(){
  let dlg=document.getElementById('vitasimMeasureRepeatDialog');if(dlg)return dlg;
  dlg=document.createElement('div');dlg.id='vitasimMeasureRepeatDialog';dlg.hidden=true;
  dlg.innerHTML='<div class="vsm-backdrop"></div><section class="vsm-card vsm-repeat-card" role="dialog" aria-modal="true"><div class="vsm-head"><div><b id="vsmRepeatTitle">Maßnahme bereits dokumentiert</b><small id="vsmRepeatMeta"></small></div><button type="button" id="vsmRepeatClose" aria-label="Schließen">×</button></div><p class="vsm-repeat-copy">Soll ein neuer Eintrag mit neuem Zeitpunkt angelegt oder der letzte Eintrag korrigiert werden?</p><div class="vsm-repeat-actions"><button type="button" id="vsmRepeatEdit">Letzten Eintrag ändern</button><button type="button" id="vsmRepeatAppend" class="primary">Erneut dokumentieren</button></div></section>';
  document.body.appendChild(dlg);
  const style=document.createElement('style');style.textContent=`#vitasimMeasureRepeatDialog{position:fixed;inset:0;z-index:9998;display:grid;place-items:center;padding:16px}#vitasimMeasureRepeatDialog[hidden]{display:none!important}#vitasimMeasureRepeatDialog .vsm-backdrop{position:absolute;inset:0;background:rgba(5,24,39,.58)}#vitasimMeasureRepeatDialog .vsm-card{position:relative;width:min(500px,100%);background:#fff;border:1px solid #bfd0dd;border-radius:17px;box-shadow:0 24px 70px #0005;padding:16px}.vsm-repeat-copy{margin:2px 0 14px;color:#526d82;line-height:1.45}.vsm-repeat-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px}.vsm-repeat-actions button{min-height:48px;border:1px solid #b9ccda;border-radius:10px;background:#fff;color:#173955;font-weight:850;cursor:pointer}.vsm-repeat-actions .primary{background:#167de2;border-color:#167de2;color:#fff}@media(max-width:560px){.vsm-repeat-actions{grid-template-columns:1fr}#vitasimMeasureRepeatDialog .vsm-card{align-self:end;margin-bottom:calc(10px + env(safe-area-inset-bottom,0px))}}`;
  document.head.appendChild(style);return dlg;
}
async function chooseRepeatAction(label,count=1){
  const dlg=ensureRepeatDialog();dlg.querySelector('#vsmRepeatTitle').textContent=label;dlg.querySelector('#vsmRepeatMeta').textContent=(Number(count)||1)+'× dokumentiert';dlg.hidden=false;
  return await new Promise(resolve=>{
    const finish=v=>{dlg.hidden=true;cleanup();resolve(v)};
    const close=()=>finish(null),edit=()=>finish('edit'),append=()=>finish('append');
    const b0=dlg.querySelector('#vsmRepeatClose'),b1=dlg.querySelector('#vsmRepeatEdit'),b2=dlg.querySelector('#vsmRepeatAppend'),back=dlg.querySelector('.vsm-backdrop');
    function cleanup(){b0.onclick=b1.onclick=b2.onclick=back.onclick=null}
    b0.onclick=back.onclick=close;b1.onclick=edit;b2.onclick=append;
  });
}

async function collectDetails(label,existingComment=''){
  const catalog=await getCatalog();
  const measure=(catalog.measures||[]).find(m=>String(m.label)===String(label));
  const dlg=ensureDialog(),fields=dlg.querySelector('#vsmFields');
  dlg.querySelector('#vsmTitle').textContent=label;fields.innerHTML='';
  const fieldDefs=Array.isArray(measure?.fields)?measure.fields:[];
  const selectedByField={};const freeParts=[];
  String(existingComment||'').split(' · ').map(x=>x.trim()).filter(Boolean).forEach(part=>{
    let matched=false;
    fieldDefs.forEach((f,i)=>{const prefix=String(f.label||'').trim()+': ';if(prefix.trim()!==':'&&part.startsWith(prefix)){selectedByField[i]=part.slice(prefix.length);matched=true;}});
    if(!matched)freeParts.push(part);
  });
  fieldDefs.forEach((f,i)=>{
    const group=document.createElement('div');group.className='vsm-option-group';
    const opts=Array.isArray(f.options)?f.options:[];
    if(opts.length&&opts.every(o=>/^\d{1,3}([.,]\d)?$/.test(String(o))))group.classList.add('vsm-numeric');
    group.innerHTML='<span>'+esc(f.label||('Angabe '+(i+1)))+'</span><div class="vsm-option-list">'+opts.map((o,oi)=>{
      const id='vsm_'+i+'_'+oi+'_'+Math.random().toString(36).slice(2,7),checked=selectedByField[i]===String(o)?' checked':'';
      return '<label class="vsm-option" for="'+id+'"><input id="'+id+'" type="radio" name="vsm-field-'+i+'" data-field-index="'+i+'" value="'+esc(o)+'"'+checked+'><span class="vsm-check"></span><span>'+esc(o)+'</span></label>';
    }).join('')+'</div>';
    fields.appendChild(group);
  });
  if(!fieldDefs.length)fields.innerHTML='<div class="vsm-no-fields">Keine zusätzlichen Angaben für diese Maßnahme hinterlegt.</div>';
  dlg.querySelector('#vsmComment').value=freeParts.join(' · ');dlg.hidden=false;
  return await new Promise(resolve=>{
    const finish=v=>{dlg.hidden=true;cleanup();resolve(v)},close=()=>finish(null);
    const save=()=>{const parts=[];fieldDefs.forEach((f,i)=>{const input=fields.querySelector('input[data-field-index="'+i+'"]:checked');if(input?.value&&f?.label)parts.push(f.label+': '+input.value)});const comment=dlg.querySelector('#vsmComment').value.trim();if(comment)parts.push(comment);finish(parts.join(' · '));};
    const b1=dlg.querySelector('#vsmClose'),b2=dlg.querySelector('#vsmCancel'),b3=dlg.querySelector('#vsmSave'),back=dlg.querySelector('.vsm-backdrop');
    function cleanup(){b1.onclick=b2.onclick=b3.onclick=back.onclick=null}
    b1.onclick=b2.onclick=back.onclick=close;b3.onclick=save;
  });
}
window.VitaMeasures={getCatalog,collectDetails,chooseRepeatAction,refresh:()=>getCatalog(true)};
})();
