'use strict';
const assert=require('assert');
const {createSimulationEngine,curveFactor,VALUE_KEYS}=require('./simulation-engine');
for(const curve of ['linear','smooth','fast','delayed']){
  assert.equal(curveFactor(0,curve),0);assert.equal(curveFactor(1,curve),1);
  let previous=0;for(let i=1;i<=100;i++){const v=curveFactor(i/100,curve);assert(v>=previous&&v<=1);previous=v;}
}
assert(curveFactor(.25,'delayed')<.25);
assert(curveFactor(.25,'fast')>.25);
const state={running:false,paused:false,elapsed:0,scenario:'',overrides:{},transitions:{},rhythm:'sinus'};
VALUE_KEYS.forEach(k=>state[k]=10);
const logs=[];
const engine=createSimulationEngine({state,logDocumentationEvent:t=>logs.push(t)});
const config=(target,curve,actorHint)=>({duration:10,values:Object.fromEntries(VALUE_KEYS.map(k=>[k,target])),curve,actorHint});
engine.applyDevelopmentConfig(config(30,'smooth','Patient spricht wieder.'),'Besserung','better');
engine.tick(2.5);
assert(state.hr>10&&state.hr<15,'ease-in should be slower than linear');
assert.equal(state.trainerHint.text,'Patient spricht wieder.');
engine.applyDevelopmentConfig(config(5,'fast',''), 'Verschlechterung','worse');
assert.equal(state.transitions.hr.target,5,'new branch replaces ongoing curve');
assert.equal(state.transitions.hr.curve,'fast');
assert(logs.some(t=>t.includes('Darstellerhinweis')));
console.log('VitaSim 3.20.3 curves, override and actor hints: OK');
