(()=>{
"use strict";
const remote=window.VitaRemoteCloud,cloud=window.VitaCloud,room=remote?.room||cloud?.room;
if(!["1","2","3"].includes(room))return;
const exam=!!remote?.examLinked,api=(path,body)=>remote?remote.presentationApi(path,body):cloud.api(path,body);
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const button=(text,action)=>{const b=node("button",text,"presentation-btn");b.type="button";b.onclick=async()=>{b.disabled=true;try{await action();}catch(e){report(e.message,true);}finally{b.disabled=false;}};return b;};
const dialog=node("dialog",undefined,"presentation-dialog"),head=node("header"),title=node("h2","Raummonitor koppeln"),body=node("div",undefined,"presentation-body"),info=node("p","","presentation-status");
const close=button("×",()=>dialog.close());close.setAttribute("aria-label","Schließen");
head.append(title,close);dialog.append(head,body,info);document.body.append(dialog);
const pair=node("section",undefined,"presentation-pair"),address=node("strong",location.origin+"/vitasim/monitor.html"),code=node("output","–","presentation-code"),expires=node("small","Ein Code gilt drei Minuten, maximal drei Fehlversuche, einmal verwendbar.");
pair.append(node("h3","Smart-TV oder zweiter Bildschirm"),node("p","Im Internetbrowser des Fernsehers diese Adresse öffnen:"),address,node("p","Dort den Raum "+room+" auswählen und den Code eingeben."),code,button("Kopplungscode erstellen",async()=>{const r=await api("presentation-pair",{});code.textContent=r.code;expires.textContent="Gültig bis "+new Date(r.until).toLocaleTimeString("de-AT",{hour:"2-digit",minute:"2-digit"})+" · einmal verwendbar";}),expires,node("p","Die Anzeige folgt dem Training automatisch."));
body.append(pair);
let queue=Promise.resolve(),questionIndex=0,lastKey="",generation=0;
function report(t,error=false){info.textContent=t;info.dataset.error=String(error);}
function send(mode,extra={}){
 const runId=remote?.snapshot()?.runId;
 const cmd={mode,...extra,...(runId?{runId}:{})};
 const key=JSON.stringify(cmd);
 if(key===lastKey)return queue;
 const serial=++generation;lastKey=key;
 const job=queue.catch(()=>{}).then(()=>api("presentation",cmd)).catch(e=>{if(generation===serial)lastKey="";report(e.message,true);throw e;});
 queue=job;return job;
}
function reset(){return send("auto").catch(()=>{});}
function syncQuestion(i){questionIndex=i;if(!exam&&!document.getElementById("debriefBackdrop")?.hidden&&document.getElementById("debriefVitalsOverlay")?.hidden!==false)send("question",{index:i}).catch(()=>{});}
function open(){info.textContent="";dialog.showModal();}
const top=document.getElementById("presentationOpen");if(top){top.onclick=open;top.setAttribute("aria-label","Raummonitor oder Smart-TV koppeln");top.title="Raummonitor oder Smart-TV koppeln";}
const overlay=document.getElementById("debriefVitalsOverlay"),review=document.getElementById("debriefBackdrop");
if(!exam&&overlay&&review){
 const watch=new MutationObserver(()=>{
  if(review.hidden){reset();return;}
  if(!overlay.hidden)send("history").catch(()=>{});
  else if(document.querySelector("#guidedAssessmentContent .vita-training-round"))syncQuestion(questionIndex);
  else reset();
 });
 watch.observe(overlay,{attributes:true,attributeFilter:["hidden"]});
 watch.observe(review,{attributes:true,attributeFilter:["hidden"]});
}
window.VitaPresentation={open,send,syncQuestion,reset};
})();
