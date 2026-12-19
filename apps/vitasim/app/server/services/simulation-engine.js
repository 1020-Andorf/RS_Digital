'use strict';

const VALUE_KEYS = ['hr','spo2','rr','systolic','diastolic','temp','etco2','glucose'];
const ALLOWED_RHYTHMS = [
  'sinus','svt','vt','vf','asystole','stemi','bigeminy','torsades',
  'av1','av2mobitz1','av2mobitz2','av3'
];
const RATE_DEFAULTS = {
  sinus:82, svt:170, vt:160, vf:180, asystole:0, stemi:82, bigeminy:80,
  torsades:180, av1:70, av2mobitz1:55, av2mobitz2:50, av3:35
};

const CURVES=['linear','smooth','fast','delayed'];
function curveFactor(f,curve){f=Math.max(0,Math.min(1,f));if(curve==='smooth')return f*f*(3-2*f);if(curve==='fast')return 1-Math.pow(1-f,2.7);if(curve==='delayed')return Math.pow(f,2.4);return f;}
function clonePlain(value){ return value == null ? value : JSON.parse(JSON.stringify(value)); }

function createSimulationEngine(options={}){
  const state=options.state;
  const getScenarios=options.getScenarios||(()=>({}));
  const getPresets=options.getPresets||(()=>({}));
  const broadcast=options.broadcast||(()=>{});
  const logDocumentationEvent=options.logDocumentationEvent||(()=>{});
  const isRecordingActive=options.isRecordingActive||(()=>false);
  const addRecordingRow=options.addRecordingRow||(()=>{});
  if(!state) throw new Error('Simulation engine requires state');

  let lastDevelopmentSnapshot=null;
  let developmentTriggerBusyUntil=0;

  function targetFor(name,elapsed){
    const timeline=getScenarios()[name]?.timeline||[];
    if(!timeline.length) return {hr:82,spo2:97,rr:16,systolic:125,diastolic:78,temp:36.8,etco2:4.7,glucose:110};
    if(elapsed<=timeline[0].t) return {...timeline[0]};
    let a=timeline[timeline.length-1],b=a;
    for(let i=0;i<timeline.length-1;i++){
      if(elapsed>=timeline[i].t&&elapsed<=timeline[i+1].t){a=timeline[i];b=timeline[i+1];break;}
    }
    const f=a===b?0:Math.max(0,Math.min(1,(elapsed-a.t)/(b.t-a.t)));
    const out={};
    for(const key of VALUE_KEYS) out[key]=a[key]+(b[key]-a[key])*f;
    return out;
  }

  function resetScenario(name){
    state.scenario=name;state.elapsed=0;state.running=true;state.event='';
    state.quickEvent={type:'',label:'',until:0};state.rhythm='sinus';
    state.transitions={};state.overrides={};Object.assign(state,targetFor(name,0));broadcast();
  }

  function clearDevelopmentSnapshot(){lastDevelopmentSnapshot=null;state.canUndoDevelopment=false;}

  function captureDevelopmentSnapshot(label){
    return {label:String(label||'Fallentwicklung'),values:Object.fromEntries(VALUE_KEYS.map(key=>[key,Number(state[key])])),overrides:clonePlain(state.overrides||{}),transitions:clonePlain(state.transitions||{}),rhythm:state.rhythm||'sinus',event:state.event||'',activeDevelopment:clonePlain(state.activeDevelopment)};
  }

  function restoreLastDevelopmentSnapshot(){
    if(!lastDevelopmentSnapshot) throw new Error('Keine Fallentwicklung zum Rückgängigmachen vorhanden.');
    const snapshot=lastDevelopmentSnapshot;
    for(const key of VALUE_KEYS) state[key]=Number(snapshot.values[key]);
    state.overrides=clonePlain(snapshot.overrides||{});state.transitions=clonePlain(snapshot.transitions||{});
    state.rhythm=snapshot.rhythm||'sinus';state.activeDevelopment=clonePlain(snapshot.activeDevelopment);
    state.canUndoDevelopment=false;lastDevelopmentSnapshot=null;
    logDocumentationEvent('Letzte Fallentwicklung rückgängig');broadcast();
    return {ok:true,message:'Letzte Fallentwicklung wurde rückgängig gemacht.'};
  }

  function startTransition(key,target,seconds,{broadcastNow=true}={}){
    if(!VALUE_KEYS.includes(key)) return false;
    target=Number(target);seconds=Number(seconds);
    if(!Number.isFinite(target)||!Number.isFinite(seconds)||seconds<=0) return false;
    delete state.overrides[key];
    state.transitions[key]={start:Number(state[key]),target,duration:seconds,elapsed:0,curve:"linear"};
    if(broadcastNow)broadcast();
    return true;
  }

  function cancelTransition(key){
    if(key&&state.transitions[key]){delete state.transitions[key];state.overrides[key]=Number(state[key]);}
    else if(!key){for(const transitionKey of Object.keys(state.transitions)){state.overrides[transitionKey]=Number(state[transitionKey]);}state.transitions={};state.activeDevelopment=null;}
    if(key&&state.activeDevelopment&&Object.keys(state.transitions).length===0)state.activeDevelopment=null;
    broadcast();
  }

  function triggerQuickEvent(type){
    const labels={artifact:'Artefakt',movement:'Patient bewegt sich',apnea:'Apnoe',electrode_off:'EKG-Elektrode ab',sensor_off:'SpO₂-Sensor ab',intervention:'Intervention',rosc:'ROSC',defib:'Defibrillation',iv_access:'i.v. Zugang',oxygen:'Sauerstoffgabe',medication:'Medikamentengabe',assessment:'Patientenbeurteilung'};
    logDocumentationEvent(labels[type]||type);
  }

  function setRhythm(rhythm,{broadcastNow=true}={}){
    if(!ALLOWED_RHYTHMS.includes(rhythm))return false;
    const changed=state.rhythm!==rhythm;state.rhythm=rhythm;
    if(changed&&isRecordingActive())addRecordingRow('RHYTHM','');
    if(RATE_DEFAULTS[rhythm]!==undefined){state.overrides.hr=RATE_DEFAULTS[rhythm];state.hr=RATE_DEFAULTS[rhythm];}
    if(broadcastNow)broadcast();
    return true;
  }

  function applyDevelopmentConfig(config,label,developmentKey){
    if(!config||typeof config!=='object')throw new Error('Invalid development config');
    const duration=Number(config.duration);if(!Number.isFinite(duration)||duration<=0||duration>3600)throw new Error('Invalid development duration');
    const values=config.values||{},targets={};
    for(const key of VALUE_KEYS){const num=Number(values[key]);if(!Number.isFinite(num))throw new Error('Invalid development value: '+key);targets[key]=num;}
    const text=String(label||'Fallentwicklung').trim()||'Fallentwicklung';
    lastDevelopmentSnapshot=captureDevelopmentSnapshot(text);state.canUndoDevelopment=true;
    const rhythm=String(config.rhythm||'');if(rhythm)setRhythm(rhythm,{broadcastNow:false});
    for(const key of VALUE_KEYS){
      startTransition(key,targets[key],duration,{broadcastNow:false});
      const selected=config.curves?.[key]||config.curve||'linear';
      state.transitions[key].curve=CURVES.includes(selected)?selected:'linear';
    }
    const actorHint=String(config.actorHint||'').trim().slice(0,700);
    state.activeDevelopment={key:String(developmentKey||''),label:text,duration,startedAt:Date.now(),actorHint};
    if(actorHint){state.trainerHint={text:actorHint,event:text,at:Date.now()};logDocumentationEvent('Darstellerhinweis ('+text+'): '+actorHint);}
    logDocumentationEvent(text);broadcast();
  }

  function triggerPresetDevelopment(type,kind,index){
    const now=Date.now();if(now<developmentTriggerBusyUntil)throw new Error('Ereignis wird bereits verarbeitet.');developmentTriggerBusyUntil=now+150;
    const preset=getPresets()[state.selectedPreset];if(!preset)throw new Error('Aktive Fallvorlage nicht gefunden.');
    let cfg,label;
    if(type==='custom'){
      const list=Array.isArray(preset.customDevelopments)?preset.customDevelopments:[],idx=Number(index);
      if(!Number.isInteger(idx)||idx<0||idx>=list.length)throw new Error('Eigenes Ereignis nicht gefunden.');
      cfg=list[idx];label=String(cfg.name||('Ereignis '+(idx+1)));
    }else{
      const labels={worse:'Verschlechterung',better:'Besserung',critical:'Kritischer Zustand',stabilize:'Stabilisierung'};
      if(!labels[kind])throw new Error('Unbekannte Fallentwicklung.');cfg=preset.developments&&preset.developments[kind];
      if(!cfg)throw new Error('Für diese Fallvorlage ist keine Entwicklung hinterlegt.');label=labels[kind];
    }
    const developmentKey=type==='custom'?('custom:'+Number(index)):String(kind||'');
    applyDevelopmentConfig(cfg,label,developmentKey);
    return {ok:true,label,duration:Number(cfg.duration)||0,rhythm:String(cfg.rhythm||''),targets:cfg.values||{},current:Object.fromEntries(VALUE_KEYS.map(key=>[key,Number(state[key])])),activeTransitions:Object.keys(state.transitions),message:label+' ausgelöst – Zielwerte werden über '+(Number(cfg.duration)||0)+' s angefahren'+(cfg.rhythm?' · EKG-Rhythmus gewechselt.':'.')};
  }

  function tick(dt){
    if(state.paused)return false;
    let changed=false;
    for(const [key,tr] of Object.entries({...state.transitions})){
      tr.elapsed+=dt;const f=Math.max(0,Math.min(1,tr.elapsed/tr.duration));state[key]=tr.start+(tr.target-tr.start)*curveFactor(f,tr.curve);changed=true;
      if(f>=1){state[key]=tr.target;state.overrides[key]=tr.target;delete state.transitions[key];}
    }
    if(state.activeDevelopment&&Object.keys(state.transitions).length===0){state.activeDevelopment=null;changed=true;}
    if(state.running){
      state.elapsed+=dt*state.speed;
      const scenarioTarget=targetFor(state.scenario,state.elapsed),alpha=Math.min(1,dt*2.2);
      for(const key of Object.keys(scenarioTarget))if(!state.transitions[key]&&!(key in state.overrides)){
        const next=state[key]+(scenarioTarget[key]-state[key])*alpha;if(Math.abs(next-state[key])>0.000001)changed=true;state[key]=next;
      }
      const events=getScenarios()[state.scenario]?.events||[],hit=events.filter(e=>state.elapsed>=e.t).at(-1);
      if(hit&&!state.event)state.event=hit.label;
      changed=true;
    }
    return changed;
  }

  return {VALUE_KEYS,targetFor,resetScenario,clearDevelopmentSnapshot,restoreLastDevelopmentSnapshot,startTransition,cancelTransition,triggerQuickEvent,setRhythm,applyDevelopmentConfig,triggerPresetDevelopment,tick};
}

module.exports={VALUE_KEYS,createSimulationEngine,curveFactor};
