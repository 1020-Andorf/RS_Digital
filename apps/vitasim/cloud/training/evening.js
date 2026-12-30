/* Shared plans; the execution checklist deliberately stays in this instructor tab. */
((roomCloud)=>{
"use strict";
const host=document.getElementById("eveningPanel"),params=window.location?new URLSearchParams(window.location.search):{get:()=>null};
const cloud=roomCloud;
const key="rs-evening-room-"+cloud.room;
if(!host||!/^(?:[3-9]|[1-9]\d{1,3})(?:\/b)?$/.test(cloud.room))return;
const patientB=cloud.room.endsWith("/b");
let scenarioMode=false,personal=false;
const academy=params.get("from")==="academy";
const backToAcademy=()=>location.replace("/praxisanleiter/?tab=abend"+(params.get("kurs")?"&kurs="+encodeURIComponent(params.get("kurs")):""));
const runEndpoint=id=>"plans?run="+encodeURIComponent(id);
const planType=p=>p.format==="day"?"Übungstag":p.format==="scenario"?"Szenarientraining":"Übungsabend";
function roleLink(p){
 const box=node("details",undefined,"patient-link"),address=input("text",new URL("/vitasim/?room="+cloud.room.split("/")[0]+"&view=evening&slot=B&plan="+encodeURIComponent(p.id),location.origin).href);
 address.readOnly=true;address.onclick=()=>address.select();
 const open=node("a","Patient B öffnen ↗");open.href=address.value;open.target="_blank";open.rel="noopener";
 const copy=btn("Link kopieren",async()=>{try{await navigator.clipboard.writeText(address.value);copy.textContent="Kopiert";}catch{address.select();copy.textContent="Bitte manuell kopieren";}});
 box.append(node("summary","Ausbilder B"),label("Auf dem zweiten Gerät persönlich anmelden und mit Raumcode öffnen",address),copy,open);
 return box;
}
let plans=[],templates=[],allCases=[],mayEdit=false,active=null,edit=null,steps=[],courses=[],preparedCase=null,agendaView=null,editTemplate=false;
try{active=JSON.parse(sessionStorage.getItem(key)||"null");}catch{}
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const btn=(text,action,cls)=>{const b=node("button",text,cls);b.type="button";b.onclick=()=>Promise.resolve(action()).catch(e=>status(e.message));return b;};
const input=(type,value,max)=>{const n=node("input");n.type=type;n.value=value||"";if(max)n.maxLength=max;return n;};
const select=(items,value)=>{const n=node("select");for(const [v,t] of items)n.append(new Option(t,v));n.value=value;return n;};
const label=(t,n)=>{const l=node("label",t);l.append(n);return l;};
const store=()=>{try{sessionStorage.setItem(key,JSON.stringify(active));}catch{}};
const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Vienna"}).format(new Date());
const displayDate=p=>p.date.split("-").reverse().join(".");
const duration=p=>p.steps.reduce((n,x)=>n+x.minutes,0);
function ensureProgress(){if(!active)return;active.order??=active.plan.steps.map((_,i)=>i);active.actual??={};active.stepStartedAt??=Date.now();active.index=active.order.find(i=>!active.done.includes(i))??active.plan.steps.length;}
function moveStep(i,delta){if(!mayEdit)return;ensureProgress();if(active.runId)return;const pos=active.order.indexOf(i),other=active.order[pos+delta];if(other===undefined||active.done.includes(i)||active.done.includes(other))return;const old=active.index;[active.order[pos],active.order[pos+delta]]=[other,i];ensureProgress();if(old!==active.index)active.stepStartedAt=Date.now();store();renderDialog();}
function elapsedLabel(ms){return Math.floor(ms/60000)+":"+String(Math.floor(ms/1000)%60).padStart(2,"0")+" Min.";}
async function completeArchived(){if(!active?.runId)return false;const rows=await cloud.api("archives"),a=rows.find(x=>x.id===active.runId&&x.plan?.id===active.plan.id&&x.plan.revision===active.plan.revision&&x.plan.step===active.index);if(!a)return false;const run=await cloud.api("archive?id="+encodeURIComponent(a.id));active.participants=(run.trainingMeta?.participants||[]).map(x=>({name:x.name,role:x.role}));next(a.elapsedMs);return true;}
ensureProgress();
const dialog=node("dialog",undefined,"evening-dialog");dialog.setAttribute("aria-labelledby","eveningDialogTitle");
const dialogHead=node("header",undefined,"evening-dialog-head"),dialogTitle=node("h2");dialogTitle.id="eveningDialogTitle";
const dialogSub=node("p",undefined,"evening-dialog-sub"),heading=node("div");heading.append(dialogTitle,dialogSub);
const dialogClose=btn("×",()=>closeDialog(),"evening-close");dialogClose.setAttribute("aria-label","Fenster schließen");
dialogHead.append(heading,dialogClose);
const dialogBody=node("div",undefined,"evening-dialog-body"),dialogFoot=node("footer",undefined,"evening-dialog-foot"),dialogStatus=node("p","","evening-status");dialogStatus.setAttribute("role","status");
dialog.append(dialogHead,dialogBody,dialogStatus,dialogFoot);document.body.append(dialog);
function status(t){const target=dialog.open?dialogStatus:host.querySelector("[role=status]");if(target)target.textContent=t;}
function closeDialog(){
 if(!personal&&typeof active?.returnCourse==="string"&&active.index<active.plan.steps.length)return backToAcademy();
 if(agendaView==="active"&&typeof active?.returnCourse==="string"&&active.index>=active.plan.steps.length)return finishPlan();agendaView=null;edit=null;if(dialog.open)dialog.close();renderList();}
dialog.addEventListener("cancel",e=>{e.preventDefault();closeDialog();});
function openDialog(view){agendaView=view;renderDialog();if(!dialog.open)dialog.showModal();}
function renderDialog(){
 dialogBody.replaceChildren();dialogFoot.replaceChildren();dialogStatus.textContent="";
 if(agendaView==="edit"&&edit)renderEditor();
 else if(agendaView==="active"&&active)renderActive();
}
async function write(path,body){const r=await fetch("/api/platform/workspace/"+path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}),b=await r.json();if(!r.ok)throw Error(b.error||"Speichern fehlgeschlagen");return b;}
const tabs=[params.get("liste")==="vorlagen"?"templates":"plans","plans"];
function editPlan(p,{template=false,copy=false,scenario=!!p?.format}={}){
 scenarioMode=scenario;
 editTemplate=template;edit={released:!copy&&p?.released!==false&&!!p,format:p?.format||(scenarioMode?"scenario":""),startTime:p?.startTime||"",id:copy?undefined:p?.id,expectedRevision:copy?null:p?.revision??null,title:p?.title||"",course:p?.course||"",date:template?"":copy?today():p?.date||today()};
 if(!template){
  const current=courses.find(c=>c.id===params.get("kurs"));
  edit.courseId=(!p||copy)&&current?current.id:p?.courseId||"";
  edit.course=courses.find(c=>c.id===edit.courseId)?.name||edit.course;
 }
 steps=(p?.steps||[]).map(s=>({...s}));if(!p&&scenarioMode)steps.push({kind:"case",title:"",minutes:30,caseId:""});openDialog("edit");
}
async function startPlan(p){
 if(p.released===false)throw Error("Bitte den Plan zuerst freigeben.");
 if(patientB){
  if(!p.steps.some(x=>x.caseB))throw Error("Kein Patient B zugeordnet.");
  p={...p,steps:p.steps.map(x=>x.kind==="case"?{...x,caseId:x.caseB||""}:x)};
 }
 const changed=active&&(active.plan.id!==p.id||active.plan.revision!==p.revision);
 if(changed&&!await window.RSDialog.choice("Aktuellen lokalen Ablauf durch diesen Plan ersetzen?"))return;
 if(!active||changed){active={plan:p,index:0,done:[],runId:null};ensureProgress();}
 if(!p.format&&params.get("from")==="academy"&&(!params.get("plan")||params.get("plan")===p.id)){
  active.returnCourse=params.get("kurs")||"";
 }
 store();
 renderList();openDialog("active");
}
function renderList(){
 if(!personal){host.hidden=true;host.replaceChildren();return;}
 host.hidden=typeof libraryMode!=="undefined"&&libraryMode!=="evening";host.replaceChildren();
 const statusLine=node("p","","evening-status");statusLine.setAttribute("role","status");host.append(statusLine);
 if(patientB)host.append(node("strong","Patient B · eigene Fernbedienung"));
 const grid=node("div",undefined,"rs-plans");host.append(grid);
 for(const scenario of [false,true]){
  const panel=node("section",undefined,"rs-plan-column");grid.append(panel);renderColumn(panel,scenario);
 }
}
function renderColumn(panel,scenarioMode){
 const index=Number(scenarioMode),listing=tabs[index];
 const selectedCourse=!scenarioMode&&courses.find(c=>c.id===params.get("kurs"));
 if(selectedCourse)panel.append(node("strong","Kurs · "+selectedCourse.name,"evening-course"));
 const visibleTemplates=templates.filter(p=>!!p.format===scenarioMode);
 const visiblePlans=plans.filter(p=>!!p.format===scenarioMode&&(!patientB||p.steps.some(s=>s.caseB))).filter(p=>!selectedCourse||(p.courseId?p.courseId===selectedCourse.id:p.course===selectedCourse.name));
 const header=node("div",undefined,"evening-head"),head=node("div",undefined,"evening-heading");head.append(node("h2",scenarioMode?"Szenarientrainings":"Übungsabende"),node("small",scenarioMode?"Szenarien und Übungstage":visiblePlans.length===1?"1 geplanter Übungsabend":visiblePlans.length+" geplante Übungsabende"));
 const headActions=node("div",undefined,"evening-actions");const refresh=btn("↻",()=>load(false),"evening-icon");refresh.setAttribute("aria-label","Pläne aktualisieren");refresh.title="Aktualisieren";headActions.append(refresh);if(mayEdit)headActions.append(btn(listing==="templates"?"+ Neue Vorlage":scenarioMode?"+ Neuer Plan":"+ Neuer Übungsabend",()=>editPlan(null,{scenario:scenarioMode,template:listing==="templates"}),"evening-primary"));header.append(head,headActions);panel.append(header);
 if(active&&!!active.plan.format===scenarioMode&&visiblePlans.some(p=>p.id===active.plan.id&&p.released!==false)){const current=node("div",undefined,"evening-current-banner"),content=node("div");content.append(node("strong",active.plan.title),node("small",active.done.length+" von "+active.plan.steps.length+" Programmpunkten erledigt"));current.append(content,btn("Ablauf fortsetzen →",()=>openDialog("active"),"evening-primary"));panel.append(current);}
 const switcher=node("div",undefined,"evening-list-tabs");
 for(const [key,text] of [["plans","Geplant"],["templates","Vorlagen"]]){
  const b=btn(text+" ("+(key==="plans"?visiblePlans.length:visibleTemplates.length)+")",()=>{tabs[index]=key;renderList();});b.setAttribute("aria-pressed",String(listing===key));switcher.append(b);
 }
 panel.append(switcher);
 if(listing==="templates"){
  if(!visibleTemplates.length){panel.append(node("p","Noch keine Vorlagen gespeichert.","evening-empty"));return;}
  const list=node("div",undefined,"evening-list");
  for(const p of visibleTemplates){
   const item=node("article",undefined,"evening-item"),details=node("div",undefined,"evening-item-info"),icon=node("div","≡","evening-date evening-template-icon"),desc=node("div");desc.append(node("strong",p.title),node("small",[planType(p),p.startTime,p.course,p.steps.length+(p.steps.length===1?" Programmpunkt":" Programmpunkte"),duration(p)+" Min."].filter(Boolean).join(" · ")));details.append(icon,desc);
   const actions=node("div",undefined,"evening-actions");
   if(mayEdit){
    const todayButton=btn("Heute starten",async()=>{
     if(todayButton.disabled)return;
     todayButton.disabled=true;
     try{
      const plan=await write("plan-save",{title:p.title,course:selectedCourse?.name||p.course||"",courseId:selectedCourse?.id||"",
       format:p.format||"",date:today(),startTime:p.startTime||"",expectedRevision:null,steps:p.steps,released:true});
      tabs[index]="plans";await load(false);await startPlan(plan);
     }finally{todayButton.disabled=false;}
    });
    todayButton.title="Für heute freigeben und Ablauf öffnen";actions.append(todayButton);
   }
   if(mayEdit)actions.append(btn(scenarioMode?"Plan erstellen →":"Übungsabend erstellen →",()=>editPlan(p,{copy:true}),"evening-primary"),btn("Bearbeiten",()=>editPlan(p,{template:true})),btn("Löschen",async()=>{if(!await window.RSDialog.choice("Vorlage löschen? Bereits erstellte Übungsabende bleiben erhalten."))return;await write("template-delete",{id:p.id,expectedRevision:p.revision});await load(false);},"evening-danger"));
   item.append(details,actions);list.append(item);
  }
  panel.append(list);return;
 }
 if(!visiblePlans.length){panel.append(node("p","Nichts geplant","evening-empty"));return;}
 const list=node("div",undefined,"evening-list");
 for(const p of visiblePlans){
  const item=node("article",undefined,"evening-item"),details=node("div",undefined,"evening-item-info"),date=node("div",undefined,"evening-date");const parts=displayDate(p).split(".");date.append(node("b",parts[0]+"."+parts[1]),node("small",parts[2]));
  const descriptor=node("div");descriptor.append(node("strong",p.title),node("small",[planType(p),p.startTime,p.course,p.steps.length+(p.steps.length===1?" Programmpunkt":" Programmpunkte"),duration(p)+" Min."].filter(Boolean).join(" · ")));if(p.released===false)descriptor.append(node("small","Entwurf · noch nicht freigegeben"));
  details.append(date,descriptor);
  const actions=node("div",undefined,"evening-actions");if(p.released!==false)actions.append(btn(active?.plan.id===p.id?"Fortsetzen →":"Ablauf öffnen →",()=>startPlan(p),"evening-primary"));if(mayEdit){actions.append(btn("Bearbeiten",()=>editPlan(p)),btn("Als Vorlage",()=>editPlan(p,{template:true,copy:true})),btn("Duplizieren",()=>editPlan(p,{copy:true})),btn("Löschen",async()=>{if(!await window.RSDialog.choice("Plan löschen?"))return;await write("plan-delete",{id:p.id,expectedRevision:p.revision});await load(false);},"evening-danger"));}
  if(!patientB&&p.released!==false&&p.steps.some(x=>x.caseB))actions.append(roleLink(p));
  item.append(details,actions);list.append(item);
 }
 panel.append(list);
}
function renderEditor(){
 dialogTitle.textContent=editTemplate?(edit.id?"Vorlage bearbeiten":"Neue Vorlage"):scenarioMode?(edit.id?"Plan bearbeiten":"Neuer Plan"):(edit.id?"Übungsabend bearbeiten":"Neuer Übungsabend");dialogSub.textContent=edit.title||"";
 const form=node("form",undefined,"evening-form"),title=input("text",edit.title,150),course=input("text",edit.course,150),date=input("date",edit.date);title.required=true;date.required=true;course.setAttribute("list","eveningCourses");const dl=node("datalist");dl.id="eveningCourses";for(const c of courses)dl.append(new Option(c.name));form.append(label("Titel",title),label("Kurs (optional)",course),dl);if(!editTemplate)form.append(label("Datum",date));else form.className+=" evening-template-form";
 if(scenarioMode){
  const format=select([["scenario","Szenarientraining"],["day","Übungstag"]],edit.format);
  format.onchange=()=>edit.format=format.value;form.append(label("Format",format));
  const link=node("a","Falleditor öffnen ↗");link.href="/training/editor.html?room="+cloud.room;link.target="_blank";link.rel="noopener";form.append(link,btn("Fallliste aktualisieren",async()=>{
   const fresh=await cloud.api("cases");capture();allCases=fresh;renderDialog();status("Fallliste aktualisiert.");
  }));
 }
 if(!editTemplate){
  const release=select([["draft","Entwurf"],["live","Freigegeben"]],edit.released?"live":"draft");
  release.onchange=()=>edit.released=release.value==="live";
  form.append(label("Freigabe",release));
 }
 const clock=input("time",edit.startTime);if(!editTemplate)form.append(label("Beginn (optional)",clock));
 const capture=()=>{edit.startTime=clock.value;edit.title=title.value;edit.course=course.value;
 const match=courses.filter(c=>c.name===edit.course);
 if(!editTemplate&&courses.find(c=>c.id===edit.courseId)?.name!==edit.course)edit.courseId=match.length===1?match[0].id:"";edit.date=date.value;};
 const refresh=()=>{capture();renderDialog();};
 const table=node("div",undefined,"evening-steps");const tableHead=node("div",undefined,"evening-steps-head");tableHead.append(node("h3","Ablauf"),node("span",steps.reduce((n,x)=>n+x.minutes,0)+" Min. gesamt"));table.append(tableHead);
 steps.forEach((s,i)=>{
  const row=node("div",undefined,"evening-step-edit"),kind=select([["task","Programmpunkt"],["case","Szenario"]],s.kind),name=input("text",s.title,150),caseSelect=select([["","Fall wählen"],...allCases.map(c=>[c.id,(c.rsExamExample?"RS-Prüfungsbeispiel · ":"")+c.name]),...(s.caseId&&!allCases.some(c=>c.id===s.caseId)?[[s.caseId,"Nicht verfügbar – bitte Fall neu wählen"]]:[])],s.caseId),minutes=input("number",String(s.minutes));minutes.min=1;minutes.max=180;minutes.required=true;name.required=true;
  kind.onchange=()=>{s.kind=kind.value;if(s.kind==="task"){s.caseId="";delete s.caseB;}refresh();};
  name.oninput=()=>s.title=name.value;caseSelect.onchange=()=>{s.caseId=caseSelect.value;const chosen=allCases.find(c=>c.id===s.caseId);if(chosen&&(!s.title||allCases.some(c=>c.name===s.title))){s.title=chosen.name;name.value=chosen.name;}};minutes.oninput=()=>{s.minutes=Number(minutes.value);tableHead.lastChild.textContent=steps.reduce((n,x)=>n+x.minutes,0)+" Min. gesamt";};
  const move=(d)=>{const j=i+d;if(j<0||j>=steps.length)return;[steps[i],steps[j]]=[steps[j],steps[i]];refresh();};
  const up=btn("↑",()=>move(-1),"evening-icon"),down=btn("↓",()=>move(1),"evening-icon");up.setAttribute("aria-label","Programmpunkt nach oben verschieben");down.setAttribute("aria-label","Programmpunkt nach unten verschieben");up.disabled=i===0;down.disabled=i===steps.length-1;
  const arrows=node("div",undefined,"evening-actions");arrows.append(up,down,btn("Entfernen",()=>{steps.splice(i,1);refresh();},"evening-danger"));
  row.append(label("Art",kind),label("Bezeichnung",name));if(s.kind==="case")row.append(label("Patient A",caseSelect));row.append(label("Minuten",minutes),arrows);
  if(s.kind==="case"){
   caseSelect.required=true;
   const second=select([["","Nur Patient A"],...allCases.map(c=>[c.id,c.name])],s.caseB||"");
   if(s.caseB&&!allCases.some(c=>c.id===s.caseB))second.append(new Option("Fall nicht verfügbar",s.caseB));
   second.value=s.caseB||"";second.onchange=()=>s.caseB=second.value;
   const field=label("Patient B · zweite Fernbedienung (optional)",second);field.className="patient-choice";row.append(field);
  }
  table.append(row);
 });
 const add=node("div",undefined,"evening-add");add.append(btn("+ Programmpunkt",()=>{steps.push({kind:"task",title:"",minutes:15,caseId:""});refresh();}),btn("+ Szenario",()=>{steps.push({kind:"case",title:"",minutes:30,caseId:""});refresh();}));form.append(table,add);
 form.id="eveningEditorForm";dialogBody.append(form);
 const submit=node("button",editTemplate?"Vorlage speichern":scenarioMode?"Plan speichern":"Übungsabend speichern","evening-primary");submit.type="submit";submit.setAttribute("form",form.id);dialogFoot.append(btn("Abbrechen",closeDialog),submit);form.onsubmit=async e=>{e.preventDefault();capture();submit.disabled=true;try{await write(editTemplate?"template-save":"plan-save",{...edit,steps});tabs[Number(scenarioMode)]=editTemplate?"templates":"plans";closeDialog();await load(false);}catch(e){status(e.message);}finally{submit.disabled=false;}};
}
function finishPlan(){
 const course=active?.returnCourse;
 active=null;store();closeDialog();
 if(typeof course==="string")location.assign("/praxisanleiter/?tab=abend"+(course?"&kurs="+encodeURIComponent(course):""));
}
function renderActive(){
 ensureProgress();const {plan:p,index,done}=active,s=p.steps[index];dialogTitle.textContent=p.title;dialogSub.textContent=[patientB?"Patient B":p.steps.some(x=>x.caseB)?"Patient A":"",p.startTime,displayDate(p),p.course,duration(p)+" Min. geplant · "+elapsedLabel(Object.values(active.actual).reduce((a,b)=>a+b,0))+" abgeschlossen"].filter(Boolean).join(" · ");
 const summary=node("div",undefined,"evening-progress"),summaryTop=node("div",undefined,"evening-progress-top");summaryTop.append(node("b",done.length+" von "+p.steps.length+" abgeschlossen"),node("span",Math.round(100*done.length/Math.max(1,p.steps.length))+" %"));const progress=node("progress");progress.max=Math.max(1,p.steps.length);progress.value=done.length;progress.setAttribute("aria-label","Fortschritt Übungsabend");summary.append(summaryTop,progress);dialogBody.append(summary);
 const list=node("ol",undefined,"evening-agenda");for(const i of active.order){const x=p.steps[i],finished=done.includes(i),li=node("li",undefined,finished?"done":i===index?"current":"");if(i===index)li.setAttribute("aria-current","step");
  const marker=node("span",finished?"✓":String(i+1),"evening-marker"),desc=node("div",undefined,"evening-agenda-desc");desc.append(node("b",x.title+(x.caseB?" · "+(patientB?"B":"A")+" – "+(allCases.find(c=>c.id===x.caseId)?.name||"Fall fehlt"):"")),node("small",x.kind==="case"?"Szenario":"Programmpunkt"));const meta=node("div",undefined,"evening-agenda-meta");meta.append(node("span",x.minutes+" Min."+(finished&&Number.isFinite(active.actual[i])?" · Ist "+elapsedLabel(active.actual[i]):"")),node("span",finished?"Erledigt":i===index?"Aktuell":"Geplant","evening-step-status"));li.append(marker,desc,meta);if(mayEdit&&!finished&&!active.runId){const arrows=node("div",undefined,"evening-actions ux-evening-move");for(const [d,t] of [[-1,"↑"],[1,"↓"]]){const b=btn(t,()=>moveStep(i,d),"evening-icon");b.setAttribute("aria-label",d<0?"Nach oben":"Nach unten");const other=active.order[active.order.indexOf(i)+d];b.disabled=other===undefined||done.includes(other);arrows.append(b);}li.append(arrows);}list.append(li);}
 dialogBody.append(list);
 if(s?.caseB&&p.format){
  dialogBody.append(node("p",patientB?"Patient B vorbereiten und Bereit antippen. A startet beide Fälle.":"B wählt am zweiten Gerät beim Raumeinstieg Patient B und denselben Plan. Sobald B bereit ist, startest du beide Fälle."));
  if(!patientB)dialogBody.append(roleLink(p));
 }
 if(!s){dialogBody.append(node("p","✓ "+planType(p)+" abgeschlossen","evening-finished"));dialogFoot.append(btn(typeof active.returnCourse==="string"?"Zurück zu Übungsabenden":"Zur Übersicht",finishPlan,"evening-primary"));return;}
 dialogFoot.append(btn("Ablauf beenden",async()=>{if(await window.RSDialog.choice("Diesen lokalen Ablauf beenden? Der Plan bleibt gespeichert.")){finishPlan();}},"evening-danger"));
 if(s.kind==="task")dialogFoot.append(btn("Programmpunkt erledigt →",()=>next(),"evening-primary"));
 else if(patientB&&!s.caseB)dialogFoot.append(btn("Ohne B · weiter",()=>next(),"evening-primary"));
 else if(active.runId)dialogFoot.append(btn("Abschluss überprüfen und weiter →",async()=>{if(!await completeArchived())throw Error("Szenario zuerst vollständig beenden.");},"evening-primary"));
 else dialogFoot.append(btn("Szenario vorbereiten →",async()=>{
  const fresh=(await cloud.api(personal?"plans":runEndpoint(p.id))).find(x=>x.id===p.id&&x.revision===p.revision);if(!fresh)throw Error("Plan wurde geändert. Bitte Ablauf beenden und neu öffnen.");
  preparedCase=null;dialog.close();agendaView=null;await openCaseStartPreview(s.caseId);
  if(caseStartCurrent===s.caseId){preparedCase=s.caseId;caseStartSetPurpose("Übungsabend");renderCaseStartPreview(captureCaseStartForm());}else openDialog("active");
 },"evening-primary"));
}
function next(ms=Date.now()-active.stepStartedAt){active.actual[active.index]=Math.max(0,Number(ms)||0);if(!active.done.includes(active.index))active.done.push(active.index);active.runId=null;ensureProgress();active.stepStartedAt=Date.now();store();if(typeof active.returnCourse==="string"&&active.done.length===active.plan.steps.length)return finishPlan();renderList();renderDialog();}
window.VitaEvening={pairRole(id){
 const s=active?.plan.steps[active.index];
 return active?.plan.format&&s?.caseB&&preparedCase===id&&s.caseId===id?(patientB?"B":"A"):"";
},participants(){return preparedCase&&active?.participants?.length?active.participants:[];},cancel(){const fromAgenda=!!preparedCase;preparedCase=null;if(fromAgenda&&active)openDialog("active");},context(id,purpose){const s=active?.plan.steps[active.index];return preparedCase===id&&s?.kind==="case"&&!active.runId&&s.caseId===id&&["Übungsabend","RS-Prüfung"].includes(purpose)?{planId:active.plan.id,planRevision:active.plan.revision,planStep:active.index}:{};},started(id,run){const s=active?.plan.steps[active.index];if(s?.caseId===id&&run.trainingMeta?.plan?.id===active.plan.id){active.runId=run.runId;store();}}};
async function load(autoOpen=false){try{
 personal=typeof planningSession!=="undefined"?await planningSession:await cloud.editorAllowed();
 if(academy&&!params.get("plan"))return backToAcademy();
 if(!personal){
  mayEdit=false;
  const id=academy?params.get("plan"):typeof active?.returnCourse==="string"?active.plan.id:null;
  if(!id||patientB){renderList();if(patientB)document.getElementById("cloudLibraryStatus").textContent="Für geplante Szenarien bitte persönlich anmelden.";return;}
  plans=(await cloud.api(runEndpoint(id))).filter(p=>p.id===id&&!p.format&&p.released!==false);
  if(!plans.length){active=null;store();return backToAcademy();}
 }else{
  [plans,templates,allCases,mayEdit]=await Promise.all([cloud.api("plans"),cloud.api("templates"),cloud.api("cases"),cloud.editorAllowed()]);
 }
 if(patientB)mayEdit=false;
 if(mayEdit&&cloud.planDrafts){
  plans=await cloud.planDrafts();
 }
 if(autoOpen){
  if(params.get("plan"))scenarioMode=!!plans.find(p=>p.id===params.get("plan"))?.format;
  else if(active)scenarioMode=!!active.plan.format;
 }
 let live=false;
 if(active||(autoOpen&&params.get("plan"))){
  const state=await cloud.api("state");live=["running","paused"].includes(state.phase);if(active){const context=state.trainingMeta?.plan;if(!active.runId&&active.plan.steps[active.index]?.kind==="case"&&context?.id===active.plan.id&&context.revision===active.plan.revision&&context.step===active.index&&["running","paused","stopped"].includes(state.phase))active.runId=state.runId;store();if(!live&&active.runId)await completeArchived();}
 }
 renderList();
 if(autoOpen&&(academy||params.get("view")==="evening")&&params.has("plan")){
  const wanted=plans.find(p=>p.id===params.get("plan"));
  if(academy&&(!wanted||wanted.format||wanted.released===false))return backToAcademy();
  if(!wanted||wanted.released===false){status("Plan nicht gefunden.");return;}
  if(!live)await startPlan(wanted);
  else if(!personal)window.alert("Ein Training läuft bereits.");else status("Ein Training läuft bereits.");
  return;
 }
 if(autoOpen&&active&&!live&&plans.some(p=>p.id===active.plan.id&&p.released!==false)){if(typeof setLibraryMode==="function")setLibraryMode("evening");openDialog("active");}else if(dialog.open)renderDialog();
 }catch(e){if(!personal){document.getElementById("cloudLibraryStatus").textContent=e.message;return;}host.hidden=typeof libraryMode!=="undefined"&&libraryMode!=="evening";host.textContent=e.message;}}
const courseRequest=fetch("/api/wissen/progress").then(r=>r.json()).then(b=>courses=b.items||[]).catch(()=>{});
if(params.get("kurs"))courseRequest.then(()=>load(true));else load(true);
})(typeof cloud==="undefined"?null:cloud);
