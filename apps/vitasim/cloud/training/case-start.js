/* Pi preview lifecycle adapted to the Cloud room; preview never changes room state. */
let caseStartCurrent=null,caseStartFull=null,caseStartRecord=null,caseStartImageIndex=0,caseStartViewedImages=new Set(),caseStartPageY=0,caseStartBusy=false,caseStartRequest=0,caseStartFocus,caseStartStep=0;
const caseStartPreview=document.getElementById("caseStartPreview"),caseStartBody=document.getElementById("caseStartBody"),caseStartTitle=document.getElementById("caseStartTitle");
const startButton=document.getElementById("caseStartRemote"),startStatus=document.getElementById("caseStartStatus");
function caseStartImages(){const available=(caseStartRecord?.images||[]).map(x=>x.name);return (caseStartFull?.introImages??caseStartFull?.images??available).filter(x=>available.includes(x));}
function caseStartMedia(name){return caseStartRecord?.images?.find(x=>x.name===name)?.data||"";}
function caseStartExtra(p){return (p.instructorText?'<div class="trainer-goal-box"><small>Ausbilderhinweis</small><span>'+esc(p.instructorText)+'</span></div>':'')+(caseStartRecord?.sounds||[]).map(x=>'<div class="case-start-sound"><b>'+esc(p.soundTitles?.[x.name]||x.name)+'</b><audio controls preload="none" src="'+esc(x.data)+'"></audio></div>').join("");}
async function openCaseStartPreview(id){
 if(caseStartBusy)return;
 const request=++caseStartRequest;
 try{
  status("Fall wird geladen …");
  const rec=await cloud.api("case?id="+encodeURIComponent(id));
  if(request!==caseStartRequest)return;
  caseStartStep=0;caseStartCurrent=id;caseStartRecord=rec;caseStartFull=rec.preset;caseStartImageIndex=0;caseStartViewedImages=new Set();
  caseStartFocus=document.activeElement;caseStartPageY=window.scrollY||0;
  caseStartTitle.textContent=caseStartFull.name||id;startStatus.textContent="";
  renderCaseStartPreview(typeof libraryMode!=="undefined"&&libraryMode==="exam"?{purpose:"RS-Prüfung"}:null);status("");
  document.documentElement.classList.add("case-start-locked");document.body.style.top=`-${caseStartPageY}px`;
  caseStartPreview.classList.add("open");caseStartPreview.setAttribute("aria-hidden","false");document.body.classList.add("case-start-lock");
  document.getElementById("caseStartX").focus();
 }catch(e){if(request===caseStartRequest)status(e.message);}
}
function caseStartPrev(){if(!caseStartBusy&&caseStartImageIndex>0){const f=captureCaseStartForm();caseStartImageIndex--;renderCaseStartPreview(f);}}
function caseStartNext(){if(!caseStartBusy&&caseStartImageIndex<caseStartImages().length-1){const f=captureCaseStartForm();caseStartImageIndex++;renderCaseStartPreview(f);}}
function closeCaseStartPreview(){if(caseStartBusy)return;++caseStartRequest;caseStartPreview.classList.remove("open");caseStartPreview.setAttribute("aria-hidden","true");document.body.classList.remove("case-start-lock");document.documentElement.classList.remove("case-start-locked");document.body.style.top="";window.scrollTo(0,caseStartPageY);caseStartCurrent=caseStartFull=caseStartRecord=null;caseStartFocus?.focus();}
// Keep the Pi form and media renderer; divide it into three clear, separate screens.
function renderCaseStartPreview(saved=null){
 const viewed=new Set(caseStartViewedImages);
 renderCaseStartPreviewOriginal(saved);
 if(caseStartStep!==2)caseStartViewedImages=viewed;
 const steps=[document.createElement("section"),document.createElement("section"),document.createElement("section")];
 const headings=["Teilnehmer und Übungszweck","Ausbilderinformationen","Einsatzbesprechung"];
 for(let i=0;i<3;i++){steps[i].className="case-start-stage";steps[i].hidden=i!==caseStartStep;const h=document.createElement("h3");h.textContent=headings[i];steps[i].append(h);}
 for(const node of [...caseStartBody.children]){
  const i=node.classList.contains("case-start-setup")?0:node.id==="caseStartImageGuide"||node.classList.contains("case-start-image")?2:1;
  steps[i].append(node);
 }
 const privateNote=document.createElement("p");privateNote.className="case-start-stage-note";privateNote.textContent="Nur für Ausbilder – Anamnese, Ausbildungsziel und Fallhinweise nicht den Teilnehmern zeigen.";steps[1].insertBefore(privateNote,steps[1].children[1]||null);
 const sharedNote=document.createElement("p");sharedNote.className="case-start-stage-note";sharedNote.textContent="Einsatzmeldung und Szenenbilder gemeinsam am Tablet besprechen. Der Timer startet erst im nächsten Schritt mit dem Startknopf.";steps[2].insertBefore(sharedNote,steps[2].children[1]||null);
 const progress=document.createElement("div");progress.className="case-start-steps";headings.forEach((name,i)=>{const label=document.createElement("span");label.textContent=(i+1)+" · "+name;if(i===caseStartStep)label.setAttribute("aria-current","step");progress.append(label);});
 caseStartBody.replaceChildren(progress,...steps);
 caseStartTitle.textContent=caseStartStep===2?"Einsatzbesprechung":caseStartFull?.name||"Fall";
 // The old renderer can mark an image even while hidden. Only count actual briefing images.
 if(caseStartStep===2&&caseStartImages().length)caseStartViewedImages.add(caseStartImageIndex);
 document.getElementById("caseStartBack").textContent=caseStartStep===0?"Abbrechen":"Zurück";
 updateCaseStartGate();
}
function updateCaseStartGate(){
 const images=caseStartImages(),done=caseStartViewedImages.size>=images.length;
 startButton.textContent=caseStartStep===2?"▶ Szenario starten":"Weiter →";
 startButton.disabled=caseStartBusy||caseStartStep===2&&!done;
 const guide=document.getElementById("caseStartImageGuide");
 if(guide){guide.classList.toggle("done",done);guide.textContent=images.length?(done?"Alle Fallbilder angesehen.":"Fallbilder angesehen: "+caseStartViewedImages.size+"/"+images.length):"Keine Fallbilder hinterlegt.";}
}
function changeCaseStartStep(step){const f=captureCaseStartForm();caseStartStep=step;renderCaseStartPreview(f);caseStartBody.scrollTop=0;const dialog=caseStartBody.closest?.(".case-start-dialog");if(dialog)dialog.scrollTop=0;}
async function launchCaseStart(){
 if(caseStartStep<2){changeCaseStartStep(caseStartStep+1);return;}
 if(!caseStartCurrent||caseStartBusy||caseStartViewedImages.size<caseStartImages().length)return;
 const form=captureCaseStartForm(),id=caseStartCurrent;
 const issues=checkRemoteCaseBeforeStart(caseStartFull);
 if(issues.length&&!await window.RSDialog.choice("Fallprüfung: "+issues.join("\n")+"\n\nTrotzdem starten?"))return;
 let started=false;caseStartBusy=true;startButton.disabled=true;startButton.textContent="Wird gestartet …";startStatus.textContent="";
 try{
  const s=await cloud.api("state");
  if(["running","paused"].includes(s.phase))throw Error("Das laufende Training zuerst beenden.");
  await cloud.api("action",{type:"startCase",version:s.version,caseId:id,variantIndex:form.variant===""?null:Number(form.variant),purpose:form.purpose,participants:form.names.map((name,i)=>({name,role:form.roles[i]}))});
  started=true;cloud.go("remote.html",{preset:id,started:"1"});
 }catch(e){startStatus.textContent=e.message;}finally{if(!started){caseStartBusy=false;startButton.textContent="▶ Start";updateCaseStartGate();}}
}
document.getElementById("caseStartBack").onclick=()=>{if(caseStartBusy)return;if(caseStartStep>0)changeCaseStartStep(caseStartStep-1);else closeCaseStartPreview();};
document.getElementById("caseStartX").onclick=closeCaseStartPreview;
startButton.onclick=launchCaseStart;
caseStartPreview.addEventListener("click",e=>{if(e.target===caseStartPreview)closeCaseStartPreview();});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&caseStartCurrent)closeCaseStartPreview();});
