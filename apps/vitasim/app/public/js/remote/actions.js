(function(global){
  'use strict';
  const Remote=global.VitaSimRemote=global.VitaSimRemote||{};
  const s=Remote.state;
  if(!s)throw new Error('VitaSimRemote.state fehlt');
  const actions=Remote.actions=Remote.actions||{};
  const obj=v=>(v&&typeof v==='object')?v:{};
  actions.replaceServerState=next=>s.server.set(obj(next));
  actions.patchServerState=partial=>s.server.patch(obj(partial));
  actions.replaceExtras=next=>s.extras.set(obj(next));
  actions.selectPreset=preset=>s.selectedPreset.set(preset||null);
  actions.replaceAssessment=next=>s.assessment.set(obj(next));
  actions.patchUi=partial=>s.ui.patch(obj(partial));
  actions.setMeasureGroup=function(key){actions.patchUi({measureGroup:key||'',measureLabel:''});return key||''};
  actions.setMeasureLabel=function(label){actions.patchUi({measureLabel:label||''});return label||''};
  actions.beginPreset=function(preset){actions.selectPreset(preset);return actions.patchUi({caseImageIndex:0,casePresentationPrepared:false,measureLabel:''})};
  actions.setCaseMode=function(mode){const value=mode==='algorithm'?'algorithm':'scenario';actions.patchUi({caseMode:value});return value};
  actions.setAlgorithmPath=function(path){actions.patchUi({algorithmPath:path||null});return path||null};
})(window);
