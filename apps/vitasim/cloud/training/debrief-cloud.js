/* Archived run, not the current room. Adapter for VitaSim's original printable report. */
(()=>{
"use strict";
const params=new URLSearchParams(location.search),id=params.get("id"),cloud=window.VitaCloud,nativeFetch=window.fetch.bind(window);
if(!/^[a-f0-9-]{36}$/.test(id||""))throw Error("Archiv-ID fehlt");
let archive,cat;
const loaded=Promise.all([cloud.api("archive?id="+encodeURIComponent(id)),cloud.api("training-catalog")]).then(([a,c])=>{archive=a;cat=c;return a;});
function sessionOf(a){
 const m=a.trainingMeta||{},p=a.caseDefinition||{};
 return {caseName:a.caseName,exercisePurpose:m.purpose||"",trainees:(m.participants||[]).map(x=>x.name),traineeRoles:(m.participants||[]).map(x=>x.role),caseDescription:[p.scene,p.safety,p.situation||p.caseText||p.description,p.instructorText].filter(Boolean).join("\n\n"),sample:p.sample||{},opqrst:p.opqrst||{},criticalAssessments:a.criticalAssessments||Object.fromEntries(Object.entries(a.assessments||{}).map(([k,v])=>[k,{...v,subpoints:Object.fromEntries((v.subpoints||[]).map(x=>[x,{level:"full"}]))}])),roleAssessments:a.roleAssessments,algorithmAssessments:a.algorithmAssessments||{},guided:a.guided||{}};
}
function sample(a){
 const h=a.vitalHistory||[],out=[],duration=a.elapsedMs||0;
 const curve=(f,c)=>c==="smooth"?f*f*(3-2*f):c==="fast"?1-Math.pow(1-f,2.7):c==="delayed"?Math.pow(f,2.4):f;
 const at=(e,t)=>{const v={...e.values,t:t/1000};for(const [k,tr] of Object.entries(e.transitions||{})){const f=Math.max(0,Math.min(1,(tr.elapsedMs+t-e.t)/tr.durationMs));v[k]=tr.start+(tr.target-tr.start)*curve(f,tr.curve);}return v;};
 const step=Math.max(1000,Math.ceil(duration/600/1000)*1000);
 for(let i=0;i<h.length;i++){
  const e=h[i],end=h[i+1]?.t??(a.historyTruncated?e.t:duration);
  out.push(at(e,e.t));for(let t=e.t+step;t<end;t+=step)out.push(at(e,t));if(end>e.t)out.push(at(e,end));
 }
 return out;
}
function analysisOf(a){
 const events=[...(a.documentation||[]).map(d=>({t:d.elapsedMs/1000,label:(d.type==="measure"?"DOKUMENTIERT: ":"")+d.label+(d.details?.length?" ["+d.details.join(", ")+"]":"")+(d.comment?" – Kommentar: "+d.comment:"")})),...(a.notes||[]).map(d=>({t:d.elapsedMs/1000,label:"AUSBILDER · Notiz: "+d.text}))].sort((a,b)=>a.t-b.t);
 return {duration:a.elapsedMs/1000,startedAt:a.startedAt,endedAt:a.at,vitals:sample(a),events};
}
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
 if(p&&archive.caseDefinition.caseMode==="algorithm"){host.replaceChildren();reportAlgorithm(host,p,exam);}
 else if(exam){const original=session.criticalAssessments;let out="";for(const role of ["PO","GO"]){session.criticalAssessments=session.roleAssessments?.[role]||(role==="PO"?original:{});renderCriticalAssessment();out+="<h3>"+role+"</h3>"+host.innerHTML;}session.criticalAssessments=original;host.innerHTML=out;}
 else renderCriticalAssessment();
 const refl=document.getElementById("cloudReflectionPrint");refl.replaceChildren();for(const [k,label] of Object.entries(labels)){refl.append(el("h3",label),el("p",archive.guided?.[k]||"–"));}
}
async function initialize(){
 await loaded;renderReport();
 const chart=document.getElementById("timeline"),note=el("p",!archive.vitalHistory?.length?"Keine historische Vitalwertaufzeichnung vorhanden (Training vor Phase 6).":archive.historyTruncated?"Aufzeichnungslimit erreicht: nur der aufgezeichnete Teil ist dargestellt.":"Zeitverlauf aus gespeicherten Zustandsänderungen und Verlaufskurven; keine Messung realer Vitalwerte.");note.className="neutral-note";chart.before(note);
 const editor=document.getElementById("cloudReviewEditor"),exam=String(archive.trainingMeta?.purpose).includes("RS-Prüfung"),p=cat.algorithms.paths.find(x=>x.id===archive.caseDefinition?.algorithmId);
 if(p&&archive.caseDefinition.caseMode==="algorithm"){
  for(const role of ["PO","GO"]){editor.append(el("h3",role));const prefix=role.toLowerCase();for(let i=0;i<p.nodes.length;i++){const max=maxFor(p,i,role);if(!max)continue;const x=archive.algorithmAssessments?.["step-"+i]||{};formFor(editor,p.rubricRows?.[i]?.[prefix]||p.nodes[i],{level:x[prefix+"Level"],points:x[prefix+"Points"],comment:x[prefix+"Comment"]},max,patch=>({type:"algorithmPatch",criterion:"step-"+i,patch:Object.fromEntries(Object.entries(patch).map(([k,v])=>[prefix+k[0].toUpperCase()+k.slice(1),v]))}),exam);}}
 }else{
  for(const role of exam?["PO","GO"]:["PO"]){if(exam)editor.append(el("h3",role));const bank=exam?(session.roleAssessments?.[role]||{}):session.criticalAssessments;for(const a of cat.assessments.actions)formFor(editor,a.title,bank[a.id]||{},a.maxPoints,patch=>({type:"criticalPatch",criterion:a.id,role,patch}),exam,a.subpoints||[]);}
 }
 const reflect=document.getElementById("cloudReflectionEditor");for(const [key,label] of Object.entries(labels)){const f=el("form"),n=input("textarea",archive.guided?.[key],2000),b=el("button","Speichern");b.type="submit";f.append(field(label,n),b);f.onsubmit=e=>{e.preventDefault();save({type:"reflection",key,text:n.value},b);};reflect.append(f);}
}
window.VitaDebriefCloud={initialize,sample,sessionOf,analysisOf};
})();
