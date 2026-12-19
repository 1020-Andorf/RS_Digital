(function(){
  const script=document.currentScript;
  let area=script?.dataset?.area||'';
  if(area==='auto-control'){
    const params=new URLSearchParams(location.search);
    // Der eigenständige Falleditor hat eine eigene PIN-Prüfung.
    // Er darf nicht zusätzlich durch den Verwaltungs-Gate laufen.
    if(params.get('mode')==='editor') return;
    area=(location.pathname==='/verwaltung'||params.get('mode')!=='scenario')?'admin':'scenario';
  }
  if(!area) return;
  const labels={scenario:'Szenarientraining',admin:'Verwaltung & System'};
  const key='vitasim-access-'+area;
  try{ if(sessionStorage.getItem(key)==='1') return; }catch{}
  document.documentElement.classList.add('vitasim-access-locked');
  const style=document.createElement('style');
  style.textContent=`html.vitasim-access-locked body>*:not(.vitasim-access-gate){visibility:hidden!important}.vitasim-access-gate{position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;padding:20px;background:rgba(8,27,46,.73);backdrop-filter:blur(4px);font-family:Inter,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#102033}.vitasim-access-box{width:min(440px,100%);background:#fff;border:1px solid #cedfea;border-radius:18px;padding:26px;box-shadow:0 25px 70px rgba(0,0,0,.36)}.vitasim-access-box h1{margin:0 0 7px;font-size:28px;color:#0c2035}.vitasim-access-box p{margin:0 0 20px;color:#60778c;line-height:1.5}.vitasim-access-box label{display:grid;gap:7px;font-weight:800;color:#263f57}.vitasim-access-box input{width:100%;padding:13px 14px;border:2px solid #adc6da;border-radius:10px;background:#fff;color:#102d45;font:inherit;font-size:20px;font-weight:750;letter-spacing:.15em}.vitasim-access-actions{display:grid;grid-template-columns:1fr 1fr;gap:9px;margin-top:16px}.vitasim-access-actions button,.vitasim-access-actions a{border:0;border-radius:10px;padding:12px;text-align:center;font:inherit;font-weight:800;text-decoration:none;cursor:pointer}.vitasim-access-actions button{background:#176fc3;color:#fff}.vitasim-access-actions a{background:#edf3f7;color:#25435d}.vitasim-access-status{min-height:22px;margin-top:9px;color:#bd2434;font-weight:700;font-size:14px}@media(max-width:520px){.vitasim-access-box{padding:22px 18px}.vitasim-access-actions{grid-template-columns:1fr}.vitasim-access-box h1{font-size:24px}}`;
  style.textContent += '.vitasim-access-actions a::before,.vitasim-access-actions a::after{content:none!important;display:none!important}';
  document.head.appendChild(style);
  const build=()=>{
    const gate=document.createElement('div');gate.className='vitasim-access-gate';
    gate.innerHTML=`<section class="vitasim-access-box"><h1>${labels[area]||'Geschützter Bereich'}</h1><p>Dieser Bereich ist für Ausbilder geschützt. Bitte PIN eingeben.</p><label>Ausbilder-PIN<input id="vsAccessPin" type="password" inputmode="numeric" autocomplete="off" placeholder="••••"></label><div id="vsAccessStatus" class="vitasim-access-status"></div><div class="vitasim-access-actions"><a href="/">Startauswahl</a><button id="vsAccessUnlock" type="button">Entsperren</button></div></section>`;
    document.body.appendChild(gate);
    const input=gate.querySelector('#vsAccessPin'),status=gate.querySelector('#vsAccessStatus'),btn=gate.querySelector('#vsAccessUnlock');
    const unlock=async()=>{status.textContent='Prüfe PIN …';btn.disabled=true;try{const r=await fetch('/api/access/unlock',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({area,pin:input.value})});const o=await r.json();if(!r.ok||!o.ok)throw new Error(o.error||'PIN falsch.');try{sessionStorage.setItem(key,'1')}catch{}document.documentElement.classList.remove('vitasim-access-locked');gate.remove();style.remove();}catch(e){status.textContent=e.message||'PIN falsch.';input.select()}finally{btn.disabled=false}};
    btn.onclick=unlock;input.addEventListener('keydown',e=>{if(e.key==='Enter')unlock()});setTimeout(()=>input.focus(),40);
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',build,{once:true});else build();
})();
