/* Shared plans; the execution checklist deliberately stays in this instructor tab. */
(()=>{
"use strict";
const host=document.getElementById("eveningPanel"),key="rs-evening-room-"+cloud.room;
if(!host||cloud.room!=="3")return;
let plans=[],allCases=[],mayEdit=false,active=null,edit=null,steps=[],courses=[],preparedCase=null;
try{active=JSON.parse(sessionStorage.getItem(key)||"null");}catch{}
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const btn=(text,action,cls)=>{const b=node("button",text,cls);b.type="button";b.onclick=()=>Promise.resolve(action()).catch(e=>status(e.message));return b;};
const input=(type,value,max)=>{const n=node("input");n.type=type;n.value=value||"";if(max)n.maxLength=max;return n;};
const select=(items,value)=>{const n=node("select");for(const [v,t] of items)n.append(new Option(t,v));n.value=value;return n;};
const label=(t,n)=>{const l=node("label",t);l.append(n);return l;};
const store=()=>{try{sessionStorage.setItem(key,JSON.stringify(active));}catch{}};
const status=t=>{host.querySelector("[role=status]").textContent=t;};
const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Vienna"}).format(new Date());
async function write(path,body){const r=await fetch("/api/platform/workspace/"+path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}),b=await r.json();if(!r.ok)throw Error(b.error||"Speichern fehlgeschlagen");return b;}
function editPlan(p){edit={id:p?.id,expectedRevision:p?.revision??null,title:p?.title||"",course:p?.course||"",date:p?.date||today()};steps=(p?.steps||[]).map(s=>({...s}));render();}
function render(){
 host.hidden=false;host.replaceChildren();
 const header=node("div",undefined,"evening-head");header.append(node("h2","Übungsabende"),btn("Aktualisieren",load));if(mayEdit)header.append(btn("＋ Neuer Übungsabend",()=>editPlan(null),"evening-primary"));host.append(header,node("p","","evening-status"));host.lastChild.setAttribute("role","status");
 if(edit){renderEditor();return;}
 if(active){renderActive();return;}
 if(!plans.length){host.append(node("p","Noch keine Übungsabende geplant."));return;}
 const list=node("div",undefined,"evening-list");
 for(const p of plans){const item=node("article",undefined,"evening-item"),details=node("div");details.append(node("strong",p.title),node("small",[p.date.split("-").reverse().join("."),p.course,p.steps.length+" Programmpunkte",p.steps.reduce((n,x)=>n+x.minutes,0)+" Min."].filter(Boolean).join(" · ")));const actions=node("div",undefined,"evening-actions");actions.append(btn("Ablauf öffnen",()=>{active={plan:p,index:0,done:[],runId:null};store();render();},"evening-primary"));if(mayEdit)actions.append(btn("Bearbeiten",()=>editPlan(p)),btn("Löschen",async()=>{if(!await window.RSDialog.choice("Übungsabend löschen?"))return;await write("plan-delete",{id:p.id,expectedRevision:p.revision});await load();}));item.append(details,actions);list.append(item);}
 host.append(list);
}
function renderEditor(){
 const form=node("form",undefined,"evening-form"),title=input("text",edit.title,150),course=input("text",edit.course,150),date=input("date",edit.date);title.required=true;date.required=true;course.setAttribute("list","eveningCourses");const dl=node("datalist");dl.id="eveningCourses";for(const c of courses)dl.append(new Option(c.name));form.append(label("Titel",title),label("Kurs (optional)",course),dl,label("Datum",date));
 const capture=()=>{edit.title=title.value;edit.course=course.value;edit.date=date.value;};
 const refresh=()=>{capture();render();};
 const table=node("div",undefined,"evening-steps");
 steps.forEach((s,i)=>{
  const row=node("div",undefined,"evening-step-edit"),kind=select([["task","Programmpunkt"],["case","Szenario"]],s.kind),name=input("text",s.title,150),caseSelect=select([["","Fall wählen"],...allCases.map(c=>[c.id,c.name])],s.caseId),minutes=input("number",String(s.minutes));minutes.min=1;minutes.max=180;minutes.required=true;name.required=true;
  kind.onchange=()=>{s.kind=kind.value;if(s.kind==="task")s.caseId="";refresh();};
  name.oninput=()=>s.title=name.value;caseSelect.onchange=()=>{s.caseId=caseSelect.value;const chosen=allCases.find(c=>c.id===s.caseId);if(chosen){s.title=chosen.name;name.value=chosen.name;}};minutes.oninput=()=>s.minutes=Number(minutes.value);
  const move=(d)=>{const j=i+d;if(j<0||j>=steps.length)return;[steps[i],steps[j]]=[steps[j],steps[i]];refresh();};
  const arrows=node("div",undefined,"evening-actions");arrows.append(btn("↑",()=>move(-1)),btn("↓",()=>move(1)),btn("Entfernen",()=>{steps.splice(i,1);refresh();}));
  row.append(label("Art",kind),label("Bezeichnung",name));if(s.kind==="case")row.append(label("Fall",caseSelect));row.append(label("Minuten",minutes),arrows);table.append(row);
 });
 form.append(table,btn("＋ Programmpunkt",()=>{steps.push({kind:"task",title:"",minutes:15,caseId:""});refresh();}),btn("＋ Szenario",()=>{steps.push({kind:"case",title:"",minutes:30,caseId:""});refresh();}));
 const submit=node("button","Übungsabend speichern","evening-primary");submit.type="submit";form.append(submit,btn("Abbrechen",()=>{edit=null;render();}));form.onsubmit=async e=>{e.preventDefault();capture();submit.disabled=true;try{await write("plan-save",{...edit,steps});edit=null;await load();}catch(e){status(e.message);}finally{submit.disabled=false;}};host.append(form);
}
function renderActive(){
 const {plan:p,index,done}=active,s=p.steps[index];host.append(node("h3",p.title),node("p",done.length+" / "+p.steps.length+" abgeschlossen · "+p.steps.reduce((n,x)=>n+x.minutes,0)+" Min. geplant"));
 const list=node("ol",undefined,"evening-agenda");for(let i=0;i<p.steps.length;i++){const x=p.steps[i],li=node("li",undefined,i===index?"current":"");li.append(node("b",x.title),node("small",x.minutes+" Min. · "+(done.includes(i)?"Erledigt":i===index?"Aktuell":"Geplant")));list.append(li);}host.append(list);
 if(!s){host.append(node("strong","Übungsabend abgeschlossen"),btn("Zur Übersicht",()=>{active=null;store();render();}));return;}
 if(s.kind==="task")host.append(btn("Programmpunkt erledigt →",()=>next(),"evening-primary"));
 else if(active.runId)host.append(btn("Abschluss überprüfen und weiter →",async()=>{const r=await cloud.api("archives");if(!r.some(a=>a.id===active.runId))throw Error("Szenario zuerst vollständig beenden.");next();},"evening-primary"));
 else host.append(btn("Szenario vorbereiten →",async()=>{const fresh=(await cloud.api("plans")).find(x=>x.id===p.id&&x.revision===p.revision);if(!fresh)throw Error("Plan wurde geändert. Bitte Ablauf beenden und neu öffnen.");preparedCase=null;await openCaseStartPreview(s.caseId);if(caseStartCurrent===s.caseId){preparedCase=s.caseId;document.getElementById("caseStartPurpose").value="Übungsabend";}},"evening-primary"));
 host.append(btn("Ablauf verlassen",async()=>{if(await window.RSDialog.choice("Diesen lokalen Ablauf beenden? Der Plan bleibt gespeichert.")){active=null;store();render();}}));
}
function next(){active.done.push(active.index);active.index++;active.runId=null;store();render();}
window.VitaEvening={cancel(){preparedCase=null;},context(id,purpose){const s=active?.plan.steps[active.index];return preparedCase===id&&s?.kind==="case"&&!active.runId&&s.caseId===id&&purpose==="Übungsabend"?{planId:active.plan.id,planRevision:active.plan.revision,planStep:active.index}:{};},started(id,run){const s=active?.plan.steps[active.index];if(s?.caseId===id&&run.trainingMeta?.plan?.id===active.plan.id){active.runId=run.runId;store();}}};
async function load(){try{[plans,allCases,mayEdit]=await Promise.all([cloud.api("plans"),cloud.api("cases").then(a=>a.filter(c=>!c.rsExamExample)),cloud.editorAllowed()]);if(active&&!active.runId&&active.plan.steps[active.index]?.kind==="case"){const state=await cloud.api("state");const context=state.trainingMeta?.plan;if(context?.id===active.plan.id&&context.revision===active.plan.revision&&context.step===active.index&&["running","paused","stopped"].includes(state.phase))active.runId=state.runId;store();}render();}catch(e){host.hidden=false;host.textContent=e.message;}}
fetch("/api/wissen/progress").then(r=>r.json()).then(b=>courses=b.items||[]).catch(()=>{});
load();
})();
