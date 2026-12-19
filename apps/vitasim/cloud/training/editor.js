"use strict";
const vc=window.VitaCloud,params=new URLSearchParams(location.search);
const metaFields={cloudCategory:"category",cloudKeywords:"keywordsText",cloudScene:"scene",cloudSafety:"safety",cloudSituation:"situation",cloudGoal:"trainingGoal",cloudInstructor:"instructorText"};
function fillMeta(p){for(const [id,key] of Object.entries(metaFields))document.getElementById(id).value=key==="keywordsText"?(p.keywordsText||(p.keywords||[]).join(", ")):p[key]||"";}
function currentMeta(){const meta=Object.fromEntries(Object.entries(metaFields).map(([id,key])=>[key,document.getElementById(id).value.trim()]));meta.keywords=meta.keywordsText.split(/[,;\n]/).map(s=>s.trim()).filter(Boolean);return meta;}
let cloudSource=null,cloudRevision=null,cloudId=null,loadingCloud=false;
const originalFill=fillPreset;
fillPreset=function(p,img,snd){cloudSource=structuredClone(p);if(!loadingCloud){cloudRevision=null;cloudId=null;}const out=originalFill(p,img,snd);fillMeta(p);return out;};
function mergeRows(oldRows,newRows){return (newRows||[]).map((v,i)=>({...((oldRows||[]).find(x=>v.name&&x.name===v.name)||{}),...v}));}
function mergeOriginal(old,p){
 if(!old)return p;
 const out={...old,...p};
 // Fields not exposed by the legacy offline-editor stay unchanged.
 if(old.instructorText&&!p.instructorText)out.instructorText=old.instructorText;
 if(old.soundTitles)out.soundTitles={...old.soundTitles,...p.soundTitles};
 out.customDevelopments=mergeRows(old.customDevelopments,p.customDevelopments);
 out.variants=mergeRows(old.variants,p.variants);
 out.developments=Object.fromEntries(Object.entries(p.developments||{}).map(([k,v])=>[k,{...old.developments?.[k],...v}]));
 return out;
}
const originalCollect=collectPreset;collectPreset=()=>({...mergeOriginal(cloudSource,originalCollect()),...currentMeta()});
document.getElementById("backToLibrary").onclick=()=>vc.go("library.html");
document.getElementById("saveCloudCase").onclick=async()=>{
 const b=document.getElementById("saveCloudCase");b.disabled=true;
 try{
  const p={...mergeOriginal(cloudSource,collectPreset()),...currentMeta()};const current=p.id===cloudId?cloudRevision:null;
  const result=await vc.api("case-save",{preset:p,images,sounds,expectedRevision:current});
  cloudId=result.id;cloudRevision=result.revision;cloudSource=result.preset;
  setStatus("Fall in Cloud gespeichert · Revision "+result.revision);
 }catch(e){setStatus("Cloud-Speichern fehlgeschlagen: "+e.message);}finally{b.disabled=false;}
};
(async()=>{try{
 await vc.authorize();const trainingCatalog=await vc.api("training-catalog");
 const m=trainingCatalog.measures?.measures||[];offlineMeasures.splice(0,offlineMeasures.length,...m.map(x=>[x.id,x.label]));MEASURE_REACTION_LABELS.splice(0,MEASURE_REACTION_LABELS.length,...m.map(x=>x.label));
 const alg=document.getElementById("presetAlgorithmId");if(alg){alg.replaceChildren(new Option("Bitte auswählen",""),...(trainingCatalog.algorithms?.paths||[]).map(x=>new Option(x.title,x.id)));}
 const id=params.get("id");
 if(!id){renderOfflineMeasureVisibility([]);renderMeasureReactionsEditor({});}
 if(id){const rec=await vc.api("case?id="+encodeURIComponent(id));loadingCloud=true;fillPreset(rec.preset,rec.images,rec.sounds);loadingCloud=false;cloudId=id;cloudRevision=rec.revision;}
 document.getElementById("offlinePinGate").style.display="none";
 if(params.get("variant")==="1")document.getElementById("offlineVariantsCard")?.scrollIntoView();
 if(params.get("import")==="1")setStatus("Wähle oben „Fall öffnen“ und speichere das importierte Paket anschließend in der Cloud.");
 }catch(e){document.getElementById("offlinePinStatus").textContent=e.message;}})();
