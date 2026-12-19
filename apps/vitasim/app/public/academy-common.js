const A={
  esc:s=>String(s??'').replace(/[&<>\"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])),
  clone:o=>JSON.parse(JSON.stringify(o)),
  status:(el,msg,type='')=>{el.textContent=msg||'';el.style.color=type==='error'?'#b42335':type==='ok'?'#19713e':''},
  list:(arr,cls='checklist')=>`<ul class="${cls}">${(arr||[]).map(x=>`<li>${A.esc(x)}</li>`).join('')}</ul>`,
  editor({module,data,getData,setData,render,renderEditor}){
    let pin='';const pinD=document.getElementById('pinDialog'),edD=document.getElementById('editorDialog'),pinI=document.getElementById('pinInput'),pinS=document.getElementById('pinStatus'),saveS=document.getElementById('saveStatus');
    document.getElementById('editBtn').onclick=()=>{pinI.value='';A.status(pinS,'');pinD.classList.add('open');setTimeout(()=>pinI.focus(),20)};
    const closePin=()=>pinD.classList.remove('open');document.getElementById('closePin').onclick=closePin;document.getElementById('cancelPin').onclick=closePin;
    document.getElementById('unlock').onclick=async()=>{try{const r=await fetch(`/api/${module}/editor/unlock`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pin:pinI.value.trim()})});const o=await r.json();if(!r.ok||!o.ok)throw new Error(o.error||'PIN falsch.');pin=pinI.value.trim();closePin();setData(A.clone(getData()));renderEditor();edD.classList.add('open')}catch(e){A.status(pinS,e.message,'error')}};pinI.onkeydown=e=>{if(e.key==='Enter')document.getElementById('unlock').click()};
    const closeEd=()=>{edD.classList.remove('open');pin=''};document.getElementById('closeEditor').onclick=closeEd;document.getElementById('cancelEditor').onclick=closeEd;
    document.getElementById('saveEditor').onclick=async()=>{A.status(saveS,'Speichere …');try{const r=await fetch(`/api/${module}/save`,{method:'POST',headers:{'Content-Type':'application/json',[`X-${module}-Pin`]:pin},body:JSON.stringify(getData())});const o=await r.json();if(!r.ok||!o.ok)throw new Error(o.error||'Speichern fehlgeschlagen.');setData(A.clone(o[module]));data.value=A.clone(o[module]);render();A.status(saveS,'Gespeichert.','ok');setTimeout(closeEd,450)}catch(e){A.status(saveS,e.message,'error')}};
  }
};
