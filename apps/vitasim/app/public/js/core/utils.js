(function(global){
  'use strict';
  const Core=global.VitaSimCore=global.VitaSimCore||{};
  Core.escapeHtml=function(value){
    return String(value??'').replace(/[&<>"']/g,function(ch){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]});
  };
  Core.formatDuration=function(seconds){
    const t=Math.max(0,Math.round(Number(seconds)||0));
    return String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0');
  };
  Core.formatDateTime=function(value,locale){
    const d=value?new Date(value):new Date();
    return Number.isFinite(d.getTime())?d.toLocaleString(locale||'de-AT',{dateStyle:'short',timeStyle:'short'}):'–';
  };
  Core.normalizeText=function(value){
    return String(value??'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[‐‑‒–—]/g,'-');
  };
  Core.isRsExam=function(value){
    const s=Core.normalizeText(value);
    return /(^|[^a-z])rs([^a-z]|$)/.test(s)&&s.includes('prufung');
  };
  Core.safeJson=function(text,fallback){
    try{return JSON.parse(text)}catch{return fallback}
  };
  Core.deepClone=function(value){
    if(value===undefined)return undefined;
    if(typeof structuredClone==='function')return structuredClone(value);
    return JSON.parse(JSON.stringify(value));
  };
})(window);
