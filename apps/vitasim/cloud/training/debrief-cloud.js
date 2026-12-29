/* Archived run, not the current room. Adapter for VitaSim's original printable report. */
(()=>{
"use strict";
const params=new URLSearchParams(location.search),id=params.get("id"),cloud=window.VitaCloud,nativeFetch=window.fetch.bind(window);
if(!/^[a-f0-9-]{36}$/.test(id||""))throw Error("Archiv-ID fehlt");
let archive,cat;
const loaded=Promise.all([cloud.api("archive?id="+encodeURIComponent(id)),cloud.api("training-catalog")]).then(([a,c])=>{archive=a;cat=c;return a;});
const {sessionOf,sample,analysisOf}=window.VitaReviewModel;
const json=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{"Content-Type":"application/json"}});
window.fetch=async (input,opts={})=>{
 const u=new URL(typeof input==="string"?input:input.url,location.href);
 if(u.origin!==location.origin||!u.pathname.startsWith("/api/")||u.pathname.startsWith("/api/room/"))return nativeFetch(input,opts);
 try{const a=await loaded;switch(u.pathname){
 case "/api/state":return json({caseName:a.caseName,selectedPreset:a.caseId,rhythm:a.rhythm});
 case "/api/preset":return json(a.caseDefinition||{});
 case "/api/recording/analysis":return json(analysisOf(a));
 case "/api/debriefing/session":return json(sessionOf(a));
 case "/api/assessment-catalog":return json(cat.assessments);
 case "/api/measure-catalog":return json(cat.measures);
 default:return json({error:"Nicht verfügbar"},501);
 }}catch(e){throw e;}
};
const el=(tag,text)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;return n;};
const labels={feelings:"Gefühle",positives:"Was lief gut?",challenges:"Herausforderungen",clinical:"Klinische Reflexion",crm:"Teamarbeit / CRM",takeaway:"Lernpunkte"};
const levels=[["unrated","Nicht bewertet"],["full","Vollständig"],["partial","Teilweise"],["none","Unvollständig"]];
function select(value){const n=el("select");for(const [k,v] of levels){const o=el("option",v);o.value=k;n.append(o);}n.value=value||"unrated";return n;}
function input(type,value,max){const n=el(type==="textarea"?"textarea":"input");if(type!=="textarea")n.type=type;n.value=value??"";if(type==="number"){n.min=0;n.max=max;n.step=1;}else n.maxLength=max;return n;}
function field(label,n){const l=el("label",label);l.append(n);return l;}
function maxFor(p,i,r){if(p.rubricRows?.length){const row=p.rubricRows[i],k=r.toLowerCase(),label=row[k]||"";if(/^QCPR:/.test(label)&&!archive.algorithmQcpr||/Herzdruckmassage: (?:korrekte )?Frequenz, Drucktiefe(?: und|,) Entlastung/i.test(label)&&archive.algorithmQcpr)return 0;return Number(row[k+"Max"]||0);}const q=p.nodes.map((_,j)=>Math.max(0,Math.round(Number(p.nodePoints?.[j])||0)));return q.some(Boolean)?q[i]:Math.floor(200/q.length)+(i<200%q.length?1:0);}
async function save(c,button){
 button.disabled=true;const status=document.getElementById("cloudReviewStatus");
 try{archive=await cloud.api("archive-save",{id,revision:archive.reviewRevision??0,...c});status.textContent="Gespeichert";renderReport();}catch(e){status.textContent=e.message;}finally{button.disabled=false;}
}
function formFor(host,title,entry,max,build,exam,subs=[]){
 const d=el("details"),s=el("summary",title);d.append(s);const form=el("form"),level=select(entry.level),comment=input("textarea",entry.comment,800),points=input("number",entry.points??0,max);
 form.append(field("Bewertung",level));if(exam)form.append(field("Punkte (max. "+max+")",points));form.append(field("Kommentar",comment));
 const subFields=subs.map(sp=>{const x=entry.subpoints?.[sp.id]||{},status=select(x.level),note=input("textarea",x.comment,600);form.append(field(sp.title,status),field("Kommentar zum Unterpunkt",note));return [sp.id,status,note];});
 const button=el("button","Speichern");button.type="submit";form.append(button);form.onsubmit=e=>{e.preventDefault();const p={level:level.value,comment:comment.value};if(exam)p.points=Number(points.value);if(subFields.length)p.subpoints=Object.fromEntries(subFields.map(([id,l,n])=>[id,{level:l.value,comment:n.value}]));save(build(p),button);};d.append(form);host.append(d);
}
function reportAlgorithm(host,p,exam){
 for(const role of ["PO","GO"]){const k=role.toLowerCase(),heading=el("h3",role),table=el("table");table.className="critical-table";const head=el("tr");for(const t of ["Kriterium","Bewertung",...(exam?["Punkte"]:[]),"Kommentar"])head.append(el("th",t));table.append(head);let total=0,maxTotal=0;
 for(let i=0;i<p.nodes.length;i++){const max=maxFor(p,i,role);if(!max)continue;const x=archive.algorithmAssessments?.["step-"+i]||{},points=x[k+"Points"]??archive.algorithmScores?.[i+":"+role]?.points??0;total+=Math.min(max,points);maxTotal+=max;const row=el("tr");for(const v of [p.rubricRows?.[i]?.[k]||p.nodes[i],levels.find(([l])=>l===x[k+"Level"])?.[1]||"Nicht bewertet",...(exam?[points+" / "+max]:[]),x[k+"Comment"]||""])row.append(el("td",v));table.append(row);}
 host.append(heading);if(exam)host.append(el("p",total+" / "+maxTotal+" Punkte"));host.append(table);}
}
function renderReport(){
 session=sessionOf(archive);const host=document.getElementById("criticalAssessment"),exam=String(session.exercisePurpose).includes("RS-Prüfung"),p=cat.algorithms.paths.find(x=>x.id===archive.caseDefinition?.algorithmId);
 if(!exam){
  const section=host.closest("section");
  section.hidden=true;
  if(!archive.examId&&VitaReviewModel.isCprPractice(archive.caseDefinition,session.exercisePurpose)&&p){
   section.hidden=false;section.querySelector("h2").textContent="CPR-Checkliste · Üben";
   host.replaceChildren();reportAlgorithm(host,p,false);
  }
  document.getElementById("cloudReflectionPrint").closest("section")?.setAttribute("hidden","");return;}
 if(p&&archive.caseDefinition.caseMode==="algorithm"){host.replaceChildren();reportAlgorithm(host,p,exam);}
 else if(exam){const original=session.criticalAssessments;let out="";for(const role of ["PO","GO"]){session.criticalAssessments=session.roleAssessments?.[role]||(role==="PO"?original:{});renderCriticalAssessment();out+="<h3>"+role+"</h3>"+host.innerHTML;}session.criticalAssessments=original;host.innerHTML=out;}
 else renderCriticalAssessment();
 const refl=document.getElementById("cloudReflectionPrint");refl.replaceChildren();if(archive.guided?.diagnosisLevel){refl.append(el("h3","Verdachtsdiagnose"),el("p",(levels.find(([l])=>l===archive.guided.diagnosisLevel)?.[1]||"Offen")+" · "+(archive.guided.diagnosisComment||"")));}for(const [k,label] of Object.entries(labels)){refl.append(el("h3",label),el("p",archive.guided?.[k]||"–"));}
}
async function initialize(){
 await loaded;renderReport();
 if(archive.observers?.length){const section=el("section");section.className="card";section.append(el("h2","Beobachtungen der Praxisanleiter"));for(const o of archive.observers){section.append(el("h3",o.label));for(const [k,r] of Object.entries(o.rows||{})){if(r.mark||r.comment)section.append(el("p",[r.time,k,r.mark==="yes"?"Durchgeführt":r.mark==="partial"?"Teilweise":r.mark==="no"?"Auffällig":"",r.comment].filter(Boolean).join(" · ")));}if(o.text)section.append(el("p",o.text));}document.getElementById("timeline").closest("section")?.after(section);}
 const chart=document.getElementById("timeline"),note=el("p",!archive.vitalHistory?.length?"Keine historische Vitalwertaufzeichnung vorhanden (Training vor Phase 6).":archive.historyTruncated?"Aufzeichnungslimit erreicht: nur der aufgezeichnete Teil ist dargestellt.":"Zeitverlauf aus gespeicherten Zustandsänderungen und Verlaufskurven; keine Messung realer Vitalwerte.");note.className="neutral-note";chart.before(note);
 const editor=document.getElementById("cloudReviewEditor"),exam=String(archive.trainingMeta?.purpose).includes("RS-Prüfung"),p=cat.algorithms.paths.find(x=>x.id===archive.caseDefinition?.algorithmId);
 if(!exam){editor.closest(".cloud-review").hidden=true;return;}
 if(p&&archive.caseDefinition.caseMode==="algorithm"){
  for(const role of ["PO","GO"]){editor.append(el("h3",role));const prefix=role.toLowerCase();for(let i=0;i<p.nodes.length;i++){const max=maxFor(p,i,role);if(!max)continue;const x=archive.algorithmAssessments?.["step-"+i]||{};formFor(editor,p.rubricRows?.[i]?.[prefix]||p.nodes[i],{level:x[prefix+"Level"],points:x[prefix+"Points"],comment:x[prefix+"Comment"]},max,patch=>({type:"algorithmPatch",criterion:"step-"+i,patch:Object.fromEntries(Object.entries(patch).map(([k,v])=>[prefix+k[0].toUpperCase()+k.slice(1),v]))}),exam);}}
 }else{
  for(const role of exam?["PO","GO"]:["PO"]){if(exam)editor.append(el("h3",role));const bank=exam?(session.roleAssessments?.[role]||{}):session.criticalAssessments;for(const a of cat.assessments.actions)formFor(editor,a.title,bank[a.id]||{},a.maxPoints,patch=>({type:"criticalPatch",criterion:a.id,role,patch}),exam,a.subpoints||[]);}
 }
 const reflect=document.getElementById("cloudReflectionEditor");for(const [key,label] of Object.entries(labels)){const f=el("form"),n=input("textarea",archive.guided?.[key],2000),b=el("button","Speichern");b.type="submit";f.append(field(label,n),b);f.onsubmit=e=>{e.preventDefault();save({type:"reflection",key,text:n.value},b);};reflect.append(f);}
}
window.VitaDebriefCloud={initialize,sample,sessionOf,analysisOf};
})();
