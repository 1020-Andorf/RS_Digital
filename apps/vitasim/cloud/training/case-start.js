/* Cloud-only preparation: internal information is never included in the shared briefing. */
let caseStartCurrent=null,caseStartFull=null,caseStartRecord=null,caseStartImageIndex=-1,caseStartViewedImages=new Set(),caseStartPageY=0,caseStartBusy=false,caseStartRequest=0,caseStartFocus,caseStartStep=0,caseStartZoom=false;
const caseStartPreview=document.getElementById("caseStartPreview"),caseStartBody=document.getElementById("caseStartBody"),caseStartTitle=document.getElementById("caseStartTitle");
const startButton=document.getElementById("caseStartRemote"),startStatus=document.getElementById("caseStartStatus");
const dispatchKeys=[["keyword","Einsatzstichwort"],["location","Einsatzort"],["patient","Patienteninformation"],["details","Meldung"],["unit","Einsatzmittel"]];
function caseStartIntroImages(){const available=(caseStartRecord?.images||[]).map(x=>x.name);return (caseStartFull?.introImages??caseStartFull?.images??available).filter(x=>available.includes(x));}
function caseStartDispatchImages(){return caseStartIntroImages().filter(n=>/einsatz[\s_-]*meldung|alarmierung|terminalmeldung/i.test([n,caseStartFull?.imageTitles?.[n]].join(" ")));}
function caseStartDispatch(){const d=caseStartFull?.dispatch||{};return dispatchKeys.map(([k,label])=>[k,label,String(d[k]||"").trim()]).filter(([, ,v])=>v);}
function caseStartImages(){const old=caseStartDispatchImages();return caseStartIntroImages().filter(n=>!old.includes(n));}
function caseStartMedia(name){return caseStartRecord?.images?.find(x=>x.name===name)?.data||"";}
function caseStartExtra(p){return p.instructorText?'<div class="brief-info-card brief-trainer-note"><h4>Ausbilderhinweis</h4><p>'+esc(p.instructorText)+'</p></div>':"";}
let caseStartPracticePurpose="Freies Üben",caseStartReached=0;
function caseStartSetPurpose(purpose){
 if(purpose==="Übungsabend")caseStartPracticePurpose=purpose;
 const value=purpose==="RS-Prüfung"?"RS-Prüfung":caseStartPracticePurpose;
 document.getElementById("caseStartPurpose").value=value;
 document.getElementById("caseStartPractice").checked=value!=="RS-Prüfung";
 document.getElementById("caseStartExam").checked=value==="RS-Prüfung";
}

async function openCaseStartPreview(id){
 if(caseStartBusy)return;
 const request=++caseStartRequest;
 try{
  status("Fall wird geladen …");
  const rec=await cloud.api("case?id="+encodeURIComponent(id));
  if(request!==caseStartRequest)return;
  caseStartPracticePurpose="Freies Üben";caseStartStep=0;caseStartReached=0;caseStartCurrent=id;caseStartRecord=rec;caseStartFull=rec.preset;caseStartImageIndex=-1;caseStartZoom=false;caseStartViewedImages=new Set();
  caseStartFocus=document.activeElement;caseStartPageY=window.scrollY||0;
  startStatus.textContent="";
  renderCaseStartPreview(typeof libraryMode!=="undefined"&&libraryMode==="exam"?{purpose:"RS-Prüfung"}:null);status("");
  document.documentElement.classList.add("case-start-locked");document.body.style.top=`-${caseStartPageY}px`;
  caseStartPreview.classList.add("open");caseStartPreview.setAttribute("aria-hidden","false");document.body.classList.add("case-start-lock");
  document.getElementById("caseStartX").focus();
 }catch(e){if(request===caseStartRequest)status(e.message);}
}
function caseStartSelectImage(index){
 if(caseStartBusy||caseStartStep!==3||index<0||index>=caseStartImages().length)return;
 const f=captureCaseStartForm();caseStartImageIndex=index;caseStartZoom=false;renderCaseStartPreview(f);
}
function caseStartPrev(){if(caseStartImageIndex>0)caseStartSelectImage(caseStartImageIndex-1);}
function caseStartNext(){if(caseStartImageIndex<caseStartImages().length-1)caseStartSelectImage(caseStartImageIndex+1);}
function caseStartToggleZoom(){const f=captureCaseStartForm();caseStartZoom=!caseStartZoom;renderCaseStartPreview(f);}
function closeCaseStartPreview(){if(caseStartBusy)return;window.VitaPresentation?.reset();++caseStartRequest;caseStartPreview.classList.remove("open");caseStartPreview.setAttribute("aria-hidden","true");document.body.classList.remove("case-start-lock");document.documentElement.classList.remove("case-start-locked");document.body.style.top="";window.scrollTo(0,caseStartPageY);caseStartCurrent=caseStartFull=caseStartRecord=null;caseStartFocus?.focus();window.VitaEvening?.cancel();}
function caseStartSetup(p){
 return `<div class="case-start-setup" ${caseStartStep!==0?"hidden":""}><label>Fallvariante<select id="caseStartVariant">${caseStartVariantOptions(p)}</select></label><fieldset class="case-start-purpose"><legend>Übungszweck</legend><select id="caseStartPurpose" hidden aria-hidden="true" tabindex="-1"><option>Freies Üben</option><option>Übungsabend</option><option>RS-Prüfung</option></select><div class="case-start-purpose-options"><label><input id="caseStartPractice" type="radio" name="caseStartPurposeChoice" value="practice" checked><span>Üben</span></label><label><input id="caseStartExam" type="radio" name="caseStartPurposeChoice" value="exam"><span>Prüfung</span></label></div></fieldset><div class="full"><div class="case-start-trainees">${[1,2,3].map(i=>`<label>Name ${i}${i===3?" (optional)":""}<input id="caseStartName${i}" placeholder="Vorname"><select aria-label="Rolle Person ${i}" id="caseStartRole${i}"><option value="${i===2?"GO":"PO"}">${i===2?"GO · Gerät":"PO · Patient"}</option><option value="${i===2?"PO":"GO"}">${i===2?"PO · Patient":"GO · Gerät"}</option></select></label>`).join("")}</div></div></div>`;
}
function caseStartAnamTable(title,type,values){
 return `<section class="brief-info-card brief-anam-card"><h4>${title}</h4><dl class="brief-anam-list">${Object.entries(CASE_ANAM_LABELS[type]).map(([letter,label])=>`<div><dt><b>${letter}</b><span>${esc(label)}</span></dt><dd>${esc(values?.[letter]||"–")}</dd></div>`).join("")}</dl></section>`;
}
function caseStartInstructor(p){
 const entries=[["Szene",p.scene,"scene"],["Sicherheit",p.safety,"safety"],["Situation",p.situation||p.caseText||p.description,"situation"]].filter(([,v])=>String(v||"").trim());
 const twoShort=entries.filter(([, ,kind])=>kind!=="situation").length===2;
 return `<section class="brief-info-card brief-situation"><h4>3S</h4><div class="brief-situation-grid ${twoShort?"two-short":""}">${(entries.length?entries:[["Szene / Sicherheit / Situation","–","situation"]]).map(([title,value,kind])=>`<div data-kind="${kind}"><b>${esc(title)}</b><p>${esc(value)}</p></div>`).join("")}</div></section><div class="brief-anam-grid">${caseStartAnamTable("SAMPLE(R)","sample",p.sample)}${caseStartAnamTable("OPQRST","opqrst",p.opqrst)}</div>${caseStartExtra(p)}`;
}
function caseStartTerminal(){
 const fields=caseStartDispatch(),legacy=caseStartDispatchImages();
 if(!fields.length&&legacy.length)return `<section class="brief-terminal brief-legacy"><div class="brief-terminal-head"><span>SIMULATION · EINSATZMELDUNG</span></div>${legacy.map(n=>`<img src="${esc(caseStartMedia(n))}" alt="Hinterlegte Einsatzmeldung" class="brief-legacy-image">`).join("")}</section>`;
 const keyword=fields.find(([k])=>k==="keyword")?.[2];
 return `<section class="brief-terminal"><div class="brief-terminal-head"><span>LEITSTELLE · SIMULATION</span><span class="brief-terminal-indicator">EINSATZAUFTRAG</span></div><div class="brief-terminal-content">${keyword?`<h3>${esc(keyword)}</h3>`:"<h3>Einsatzmeldung</h3>"}${fields.length?`<dl>${fields.filter(([k])=>k!=="keyword").map(([k,label,value])=>`<div class="brief-terminal-field-${k}"><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join("")}</dl>`:"<p>Für diesen Fall ist keine digitale Einsatzmeldung hinterlegt.</p>"}</div><div class="brief-terminal-foot">Fiktive Einsatzdaten</div></section>`;
}
function caseStartGallery(p){
 const imgs=caseStartImages(),img=imgs[caseStartImageIndex];
 const title=n=>p.imageTitles?.[n]||n.replace(/\.[^.]+$/,"").replace(/[_-]/g," ");
 return `<section class="brief-gallery"><div class="brief-gallery-top"><span>Bild ${caseStartImageIndex+1} / ${imgs.length}</span><button type="button" onclick="caseStartToggleZoom()" aria-pressed="${caseStartZoom}">${caseStartZoom?"Verkleinern":"Vergrößern"}</button></div><div class="brief-gallery-image ${caseStartZoom?"zoom":""}" id="caseStartGalleryImage"><img src="${esc(caseStartMedia(img))}" alt="${esc(title(img))}"></div><div class="brief-gallery-nav"><button type="button" onclick="caseStartPrev()" aria-label="Vorheriges Bild" ${caseStartImageIndex===0?"disabled":""}><svg class="rs-back-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5m7-7-7 7 7 7"/></svg></button><b>${esc(title(img))}</b><button type="button" onclick="caseStartNext()" aria-label="Nächstes Bild" ${caseStartImageIndex===imgs.length-1?"disabled":""}>→</button></div><div class="brief-thumbnails" aria-label="Szenenbilder">${imgs.map((n,i)=>`<button type="button" onclick="caseStartSelectImage(${i})" aria-label="${esc(title(n))}" aria-pressed="${i===caseStartImageIndex}"><img src="${esc(caseStartMedia(n))}" alt=""><span>${i+1}${caseStartViewedImages.has(i)?" ✓":""}</span></button>`).join("")}</div></section>`;
}
function renderCaseStartPreview(saved=null){
 const p=caseStartFull||{},headings=["Teilnehmer","Ausbilderinfo","Einsatzmeldung"];
 if(caseStartImages().length)headings.push("Fallbilder");
 if(caseStartStep===3&&caseStartImageIndex>=0)caseStartViewedImages.add(caseStartImageIndex);
 const progress=`<div class="case-start-steps" data-count="${headings.length}">${headings.map((name,i)=>`<button type="button" class="ux-start-step" aria-label="${name}" ${i===caseStartStep?'aria-current="step"':""} ${i>caseStartReached?"disabled":""} onclick="changeCaseStartStep(${i},true)"><span class="ux-step-number">${i<caseStartStep?"✓":i+1}</span><span>${name}</span></button>`).join("")}</div>`;
 caseStartBody.innerHTML=progress+caseStartSetup(p)+(caseStartStep===1?caseStartInstructor(p):caseStartStep===2?caseStartTerminal():caseStartStep===3?caseStartGallery(p):"");
 restoreCaseStartForm(saved);
 caseStartSetPurpose(saved?.purpose||caseStartPracticePurpose);
 if(caseStartStep===0&&window.VitaEvening?.participants?.()?.length){const reuse=document.createElement("button");reuse.type="button";reuse.className="ux-reuse-participants";reuse.textContent="Teilnehmer vom letzten Szenario übernehmen";reuse.onclick=()=>{const f=captureCaseStartForm(),participants=window.VitaEvening.participants();restoreCaseStartForm({...f,names:[0,1,2].map(i=>participants[i]?.name||""),roles:[0,1,2].map(i=>participants[i]?.role||(["PO","GO","PO"][i]))});};caseStartBody.querySelector(".case-start-setup").append(reuse);}
 document.getElementById("caseStartPractice").onchange=()=>caseStartSetPurpose(caseStartPracticePurpose);
 document.getElementById("caseStartExam").onchange=()=>caseStartSetPurpose("RS-Prüfung");
 document.getElementById("caseStartVariant").onchange=()=>{caseStartImageIndex=-1;caseStartViewedImages=new Set();caseStartReached=0;renderCaseStartPreview(captureCaseStartForm());};
 // The case name may reveal a diagnosis; do not show it during the shared briefing.
 caseStartTitle.textContent=caseStartStep>=2?"Einsatzvorbereitung":p.name||"Fall";
 document.getElementById("caseStartBack").textContent=caseStartStep===0?"Abbrechen":"Zurück";
 const gallery=document.getElementById("caseStartGalleryImage");
 if(gallery){let x=null;gallery.ontouchstart=e=>{if(!caseStartZoom)x=e.changedTouches[0].clientX;};gallery.ontouchend=e=>{if(x===null||caseStartZoom)return;const delta=e.changedTouches[0].clientX-x;x=null;if(delta>50)caseStartPrev();if(delta< -50)caseStartNext();};}
 updateCaseStartGate();
}
let pairWatcher=0;
function watchSecondInstructor(){
 const ticket=++pairWatcher,id=caseStartCurrent;
 if(window.VitaEvening?.pairRole?.(id)!=="A"||caseStartStep<2||caseStartBusy)return;
 const expected=window.VitaEvening.context(id,"Übungsabend");
 const check=async()=>{
  if(ticket!==pairWatcher||caseStartCurrent!==id||caseStartBusy)return;
  let label="Patient B · wartet auf Bereitschaft";
  try{
   const {pairReady:p}=await cloud.api("b/room-status");
   if(p&&p.id===expected.planId&&p.revision===expected.planRevision&&p.step===expected.planStep)label="Patient B · bereit";
  }catch{label="Bereitschaft von B nicht abrufbar";}
  if(ticket!==pairWatcher||caseStartCurrent!==id||caseStartBusy)return;
  if(!startStatus.textContent||startStatus.dataset.pair===startStatus.textContent){
   startStatus.textContent=label;startStatus.dataset.pair=label;
  }
  setTimeout(check,2000);
 };
 check();
}
function updateCaseStartGate(){
 watchSecondInstructor();
 const images=caseStartImages(),done=caseStartViewedImages.size>=images.length;
 startButton.textContent=caseStartStep<2?"Weiter":caseStartStep===2&&images.length?"Fallbilder":done?({A:"Beide Fälle starten",B:"Bereit für gemeinsamen Start"}[window.VitaEvening?.pairRole?.(caseStartCurrent)]||"▶ Szenario starten"):"Weiteres Bild";
 startButton.disabled=caseStartBusy;
}
function changeCaseStartStep(step,visitedOnly=false){if(caseStartBusy||step<0||step>3||visitedOnly&&step>caseStartReached)return;if(step===3&&!caseStartImages().length)return;const f=captureCaseStartForm();caseStartStep=step;caseStartReached=Math.max(caseStartReached,step);if(step===3)caseStartImageIndex=Math.max(0,caseStartImageIndex);caseStartZoom=false;renderCaseStartPreview(f);caseStartBody.scrollTop=0;}
async function launchCaseStart(){
 if(!caseStartCurrent||caseStartBusy)return;
 if(caseStartStep<2){changeCaseStartStep(caseStartStep+1);return;}
 const imgs=caseStartImages();
 if(caseStartStep===2&&imgs.length){changeCaseStartStep(3);return;}
 if(caseStartViewedImages.size<imgs.length){caseStartSelectImage(imgs.findIndex((_,i)=>!caseStartViewedImages.has(i)));return;}
 const form=captureCaseStartForm(),id=caseStartCurrent;
 const issues=checkRemoteCaseBeforeStart(caseStartFull);
 if(issues.length&&!await window.RSDialog.choice("Fallprüfung: "+issues.join("\n")+"\n\nTrotzdem starten?"))return;
 let started=false;++pairWatcher;caseStartBusy=true;startButton.disabled=true;startButton.textContent="Wird gestartet …";startStatus.textContent="";
 try{
  const s=await cloud.api("state");
  if(["running","paused"].includes(s.phase))throw Error("Das laufende Training zuerst beenden.");
  const pair=window.VitaEvening?.pairRole?.(id);
  let run=await cloud.api("action",{...window.VitaEvening?.context(id,form.purpose),...(pair?{together:true}:{}),type:"startCase",version:s.version,caseId:id,variantIndex:form.variant===""?null:Number(form.variant),purpose:form.purpose,participants:form.names.map((name,i)=>({name,role:form.roles[i]}))});
  if(run.waiting){
   const cancel=document.createElement("button");cancel.type="button";cancel.textContent="Bereitschaft zurücknehmen";
   let withdraw=false;cancel.onclick=()=>{withdraw=true;cancel.disabled=true;};
   startStatus.textContent="Bereit · Warte auf Start durch A. ";startStatus.append(cancel);
   const token=run.token;
   try{
    while(true){
     await new Promise(resolve=>setTimeout(resolve,1200));
     const status=await cloud.api("action",{type:withdraw?"pairCancel":"pairPoll",token});
     if(status.started){run=await cloud.api("state");if(run.runId!==status.started)throw Error("Fall geändert. Bitte neu öffnen.");break;}
     if(!status.waiting)throw Error("Bereitschaft beendet. Bei Bedarf erneut bereit melden.");
    }
   }finally{cancel.remove();}
  }
  window.VitaEvening?.started(id,run);window.rememberCaseStart?.(id);started=true;cloud.go("remote.html",{preset:id,started:"1"});
 }catch(e){startStatus.textContent=e.message;if(e.message.includes("Patient B muss"))startStatus.dataset.pair=e.message;}finally{if(!started){caseStartBusy=false;updateCaseStartGate();}}
}
document.getElementById("caseStartBack").onclick=()=>{if(caseStartBusy)return;if(caseStartStep>0)changeCaseStartStep(caseStartStep-1);else closeCaseStartPreview();};
document.getElementById("caseStartX").onclick=closeCaseStartPreview;
startButton.onclick=launchCaseStart;
caseStartPreview.addEventListener("click",e=>{if(e.target===caseStartPreview)closeCaseStartPreview();});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&caseStartCurrent)closeCaseStartPreview();if(caseStartCurrent&&caseStartStep===3&&caseStartImageIndex>=0&&!caseStartZoom&&e.key==="ArrowLeft")caseStartPrev();if(caseStartCurrent&&caseStartStep===3&&caseStartImageIndex>=0&&!caseStartZoom&&e.key==="ArrowRight")caseStartNext();});
