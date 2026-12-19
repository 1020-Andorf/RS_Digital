'use strict';
const assert=require('assert');
const {createAutomaticTriggerEngine}=require('./automatic-trigger-engine');

function run(){
  const state={running:true,selectedPreset:'case1',elapsed:0,spo2:95,hr:80};
  const fired=[];
  const preset={autoTriggers:[{
    id:'o2-low-spo2',name:'O2 + Hypoxie',enabled:true,once:true,logic:'and',delaySec:0,
    conditions:[{type:'measure',measure:'Sauerstoffgabe'},{type:'vital',vital:'spo2',op:'lt',value:90}],
    action:{event:'custom:0',note:''}
  }]};
  const engine=createAutomaticTriggerEngine({
    state,getPreset:()=>preset,normalizeTriggers:x=>x,
    triggerEvent:e=>fired.push(e),broadcast:()=>{},logDocumentationEvent:()=>{}
  });
  engine.reset();
  engine.signal('measure',{label:'Sauerstoffgabe'});
  assert.deepStrictEqual(fired,[],'Trigger darf bei SpO2 95 noch nicht feuern');
  state.spo2=88;
  engine.tick();
  assert.deepStrictEqual(fired,['custom:0'],'UND-Trigger muss feuern, sobald beide Bedingungen erfüllt sind');
  engine.tick();
  assert.deepStrictEqual(fired,['custom:0'],'once-Trigger darf nur einmal feuern');

  const state2={running:true,selectedPreset:'case2',elapsed:0,spo2:85,hr:80};
  const fired2=[];
  const engine2=createAutomaticTriggerEngine({
    state:state2,getPreset:()=>preset,normalizeTriggers:x=>x,
    triggerEvent:e=>fired2.push(e),broadcast:()=>{},logDocumentationEvent:()=>{}
  });
  engine2.reset();
  engine2.signal('measure',{label:'Sauerstoffgabe'});
  assert.deepStrictEqual(fired2,['custom:0'],'Trigger muss auch feuern, wenn Vitalbedingung schon vor der Maßnahme erfüllt war');
  console.log('automatic-trigger-engine: OK');
}
if(require.main===module)run();
module.exports={run};
