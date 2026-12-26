(()=>{
"use strict";
const remote=window.VitaRemoteCloud,cloud=window.VitaCloud,room=remote?.room||cloud?.room;
if(!["1","2","3"].includes(room))return;
const exam=!!remote?.examLinked,api=(path,body)=>remote?remote.presentationApi(path,body):cloud.api(path,body);
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const button=(text,action)=>{const b=node("button",text,"presentation-btn");b.type="button";b.onclick=async()=>{b.disabled=true;try{await action();}catch(e){report(e.message,true);}finally{b.disabled=false;}};return b;};
const dialog=node("dialog",undefined,"presentation-dialog"),head=node("header"),title=node("h2","Raummonitor"),body=node("div",undefined,"presentation-body"),info=node("p","","presentation-status");
head.append(title,button("Schließen",()=>dialog.close()));dialog.append(head,body,info);document.body.append(dialog);
const pair=node("section",undefined,"presentation-pair"),address=node("strong",location.origin+"/vitasim/monitor.html"),code=node("output","–","presentation-code"),expires=node("small","Ein Code gilt fünf Minuten und kann einmal verwendet werden.");
pair.append(node("h3","Smart-TV oder zweiter Bildschirm"),node("p","Im Internetbrowser des Fernsehers diese Adresse öffnen:"),address,node("p","Dort den Raum "+room+" auswählen und den Code eingeben."),code,button("Kopplungscode erstellen",async()=>{const r=await api("presentation-pair",{});code.textContent=r.code.slice(0,4)+" "+r.code.slice(4);expires.textContent="Gültig bis "+new Date(r.until).toLocaleTimeString("de-AT",{hour:"2-digit",minute:"2-digit"})+" · einmal verwendbar";}),expires);
const modes=node("section",undefined,"presentation-modes");modes.append(node("h3","Anzeige steuern"));
let selected="auto",queue=Promise.resolve(),questionIndex=0,questionShared=false;
function report(t,error=false){info.textContent=t;info.dataset.error=String(error);if(!dialog.open&&error){if(typeof window.vitaNotice==="function")window.vitaNotice(t,true);else alert(t);}}
function send(mode,extra={}){
 const runId=remote?.snapshot()?.runId;
 const cmd={mode,...extra,...(runId?{runId}:{})};
 selected=mode;questionShared=mode==="question";
 const job=queue.catch(()=>{}).then(()=>api("presentation",cmd)).then(r=>{report("Monitoransicht aktualisiert.");return r;});
 queue=job;return job.catch(e=>{if(selected===mode){selected="auto";questionShared=false;}throw e;});
}
function syncQuestion(i){questionIndex=i;if(questionShared)send("question",{index:i}).catch(e=>report(e.message,true));}
function question(){return send("question",{index:questionIndex});}
function reset(){questionShared=false;return send("auto").catch(()=>{});}
for(const [label,mode] of [["Automatisch / Live-Vitalwerte","auto"],["Wartebildschirm","standby"],["Schwarzer Bildschirm","black"]])modes.append(button(label,()=>send(mode)));
if(!exam)modes.append(node("p","Einsatzmeldungen, Fallbilder, Befunde und Debriefing können direkt an der jeweiligen Stelle freigegeben werden."));
body.append(pair,modes);
function open(){info.textContent="";dialog.showModal();}
const top=document.getElementById("presentationOpen");if(top)top.onclick=open;
const reviewHead=document.querySelector(".debrief-head-actions");
if(reviewHead&&!exam){
 const q=button("Frage am Monitor",question);q.id="presentationQuestion";
 reviewHead.append(q,button("Monitor",open));
 const history=button("Vitalverlauf am Monitor",()=>send("history"));reviewHead.append(history);
 const watch=new MutationObserver(()=>{q.hidden=!document.querySelector("#guidedAssessmentContent .vita-training-round");});
 const content=document.getElementById("guidedAssessmentContent");if(content)watch.observe(content,{childList:true,subtree:true});q.hidden=true;
 const vitals=document.querySelector(".vitals-window-actions");if(vitals)vitals.prepend(button("Am Monitor anzeigen",()=>send("history")),button("Ausblenden",reset));
}
window.VitaPresentation={open,send,syncQuestion,reset,question};
})();
