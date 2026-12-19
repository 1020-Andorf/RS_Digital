(function(global){
  'use strict';
  const State=global.VitaSimState;
  if(!State||typeof State.createStore!=='function')throw new Error('VitaSimState.createStore fehlt');
  const Remote=global.VitaSimRemote=global.VitaSimRemote||{};
  const stores=Remote.state=Remote.state||{};
  stores.server=stores.server||State.createStore({});
  stores.extras=stores.extras||State.createStore({eventCards:[]});
  stores.selectedPreset=stores.selectedPreset||State.createStore(null);
  stores.assessment=stores.assessment||State.createStore({criticalAssessments:{},criticalMarkers:{},criticalScheme:{},criticalTemplate:'trauma',algorithmAssessments:{}});
  stores.ui=stores.ui||State.createStore({measureGroup:'',measureLabel:'',docGroup:-1,caseImageIndex:0,casePresentationPrepared:false,caseMode:'scenario',algorithmPath:null});
  Remote.snapshot=function(){return {server:stores.server.get(),extras:stores.extras.get(),selectedPreset:stores.selectedPreset.get(),assessment:stores.assessment.get(),ui:stores.ui.get()}};
})(window);
