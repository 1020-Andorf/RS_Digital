'use strict';

function createAutomaticTriggerEngine(options={}){
  const state=options.state;
  const getPreset=options.getPreset||(()=>({}));
  const normalizeTriggers=options.normalizeTriggers||(x=>Array.isArray(x)?x:[]);
  const triggerEvent=options.triggerEvent||(()=>{});
  const logDocumentationEvent=options.logDocumentationEvent||(()=>{});
  const broadcast=options.broadcast||(()=>{});
  const fired=new Set(), pending=new Set(), measuresSeen=new Set(), eventsSeen=new Set();
  let lastPreset='';

  function reset(){fired.clear();pending.clear();measuresSeen.clear();eventsSeen.clear();lastPreset=String(state?.selectedPreset||'');}
  function compare(a,op,b){a=Number(a);b=Number(b);if(!Number.isFinite(a)||!Number.isFinite(b))return false;return op==='lt'?a<b:op==='lte'?a<=b:op==='gt'?a>b:op==='gte'?a>=b:a===b;}
  function execute(t){
    if(!t||pending.has(t.id)||(t.once&&fired.has(t.id)))return;
    pending.add(t.id);if(t.once)fired.add(t.id);
    const run=()=>{try{if(t.action?.note)logDocumentationEvent('Automatik: '+t.action.note);if(t.action?.event)triggerEvent(t.action.event);broadcast();}catch(e){console.warn('Automatischer Trigger',e&&e.message||e);}finally{pending.delete(t.id)}};
    const delay=Math.max(0,Number(t.delaySec)||0)*1000;if(delay)setTimeout(run,delay);else run();
    return {id:t.id, title:t.name||t.title||t.label||"Automatischer Trigger", event:t.action?.event||"", note:t.action?.note||"", delaySec:Number(t.delaySec)||0};
  }
  function triggers(){return normalizeTriggers(getPreset()?.autoTriggers).filter(t=>t.enabled!==false);}
  function conditionsFor(t){return Array.isArray(t?.conditions)&&t.conditions.length?t.conditions:(t?.condition?[t.condition]:[]);}
  function conditionMet(c){
    if(!c)return false;
    if(c.type==='time')return Number(state.elapsed)>=Number(c.seconds||0);
    if(c.type==='vital')return compare(state[c.vital],c.op,Number(c.value));
    if(c.type==='measure')return measuresSeen.has(String(c.measure||''));
    if(c.type==='event')return eventsSeen.has(String(c.event||''));
    return false;
  }
  function triggerMet(t){
    const cs=conditionsFor(t);if(!cs.length)return false;
    const logic=String(t.logic||'and').toLowerCase()==='or'?'or':'and';
    return logic==='or'?cs.some(conditionMet):cs.every(conditionMet);
  }
  function evaluate(){
    if(!state?.running)return [];
    const preset=String(state.selectedPreset||'');if(preset!==lastPreset)reset();
    const executed=[];for(const t of triggers()){if(t.once&&fired.has(t.id))continue;if(triggerMet(t)){const result=execute(t);if(result)executed.push(result)}}return executed;
  }
  function tick(){evaluate();}
  function signal(type,payload={}){
    if(!state?.running)return [];
    if(type==='measure'&&payload.label)measuresSeen.add(String(payload.label));
    if(type==='event'&&payload.event)eventsSeen.add(String(payload.event));
    return evaluate();
  }
  return {reset,tick,signal};
}
module.exports={createAutomaticTriggerEngine};
