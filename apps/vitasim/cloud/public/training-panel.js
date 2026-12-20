const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const label=(text,child)=>{const l=el("label",text);l.append(child);return l;};
const select=values=>{const x=el("select");for(const [v,t] of values)x.add(new Option(t,v));return x;};
const btn=(text,fn)=>{const b=el("button",text,"secondary");b.type="button";b.onclick=fn;return b;};
const timer=ms=>{const n=Math.floor(ms/1000);return Math.floor(n/60)+":"+String(n%60).padStart(2,"0");};
function download(name,data){const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"})),a=el("a");a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);}
export function createTrainingPanel(api,command){
 const $=id=>document.getElementById(id);
 let catalog=null,state=null,signature="",online=false,busy=false;
 const run=data=>command(data);
 function lock(){const active=online&&!busy&&["running","paused"].includes(state?.phase);document.querySelectorAll("#trainingPanel .training-action").forEach(x=>x.disabled=!active);$("exportTraining").disabled=!state;}
 function actionButton(text,fn){const b=btn(text,fn);b.classList.add("training-action");return b;}
 function render(){
  if(!state||!catalog)return;
  const s=state,p=s.caseDefinition||{},key=JSON.stringify([s.runId,s.documentation,s.assessments,s.algorithmScores,s.algorithmQcpr,s.automation]);
  if(key===signature){lock();return;}signature=key;
  $("caseBrief").textContent=[p.scene,p.safety,p.situation||p.caseText||p.description,p.instructorText].filter(Boolean).join("\n\n");
  $("caseEvents").replaceChildren(...(p.eventCards||[]).flatMap((card,i)=>card.hidden?[]:[actionButton(card.name||"Ereignis "+(i+1),()=>run({type:"event",index:i}))]));
  $("eventEmpty").hidden=$("caseEvents").children.length>0;
  const enabled=(p.autoTriggers||[]).filter(rule=>rule.enabled!==false);
  $("autoStatus").hidden=!enabled.length;$("autoStatus").textContent=enabled.length+" automatische Regel(n) · "+(s.automation?.count||0)+" ausgelöst · "+Object.keys(s.automation?.pending||{}).length+" geplant.";
  renderMeasures();renderAssessment();renderAlgorithm();
  const timeline=$("trainingTimeline");timeline.replaceChildren();
  for(const entry of [...(s.documentation||[]),...(s.notes||[]).map(n=>({...n,label:"Notiz",comment:n.text}))].sort((a,b)=>a.elapsedMs-b.elapsedMs)){
    const row=el("li",timer(entry.elapsedMs)+" · "+entry.label+([...(entry.details||[]),...(entry.roles||[]),entry.comment].filter(Boolean).length?" — "+[...(entry.details||[]),...(entry.roles||[]),entry.comment].filter(Boolean).join(" · "):""));timeline.append(row);
  }
  lock();
 }
 function renderMeasures(){
  const target=$("measureEditor"),prev=target.querySelector("select")?.value;
  const allowed=state.caseDefinition?.measureVisibility||[];
  const all=(catalog.measures?.measures||[]).filter(m=>!allowed.includes("__none__")&&(!allowed.length||allowed.includes(m.id))),groups=catalog.measures?.groups||[];
  target.replaceChildren();
  if(!all.length){target.textContent="Für diesen Fall sind keine Maßnahmen freigegeben.";return;}
  const choice=el("select");for(const g of groups){const group=el("optgroup");group.label=g.title;for(const m of all.filter(m=>m.group===g.key))group.append(new Option(m.label,m.id));choice.append(group);}
  if(all.some(m=>m.id===prev))choice.value=prev;
  const fields=el("div",null,"training-fields"),comment=el("input");comment.placeholder="Optionaler Kommentar";comment.maxLength=500;
  const po=el("input"),go=el("input");po.type=go.type="checkbox";
  function details(){fields.replaceChildren();const m=all.find(x=>x.id===choice.value);for(const f of m?.fields||[]){const node=(f.options||[]).length?select([["","–"],...f.options.map(x=>[x,x])]):el("input");node.dataset.detail="1";fields.append(label(f.label,node));}}
  choice.onchange=details;details();
  target.append(label("Maßnahme",choice),fields,label("PO",po),label("GO",go),label("Kommentar",comment),actionButton("Maßnahme dokumentieren",()=>run({type:"measure",id:choice.value,details:[...fields.querySelectorAll("[data-detail]")].map(x=>x.value),roles:[...(po.checked?["PO"]:[]),...(go.checked?["GO"]:[])],comment:comment.value})));
 }
 function renderAssessment(){
  const host=$("assessmentEditor");host.replaceChildren(el("p","Vollständige PO-/GO-Bewertung und Unterpunkte in der Original-Fernbedienung. Die vereinfachte Bewertung hier gilt nur für PO bzw. die gemeinsame Fallbewertung."));
  for(const a of catalog.assessments?.actions||[]){
    const previous=state.assessments?.[a.id]||{},d=el("details"),sum=el("summary",a.title+" · "+({full:"vollständig",partial:"teilweise",none:"unvollständig",unrated:"offen"}[previous.level]||"offen"));d.append(sum);
    const level=select([["unrated","Offen"],["full","Vollständig"],["partial","Teilweise"],["none","Unvollständig"]]);level.value=previous.level||"unrated";d.append(label("Bewertung",level));
    for(const sub of a.subpoints||[]){const ck=el("input");ck.type="checkbox";ck.value=sub.id;ck.checked=!!previous.subpoints?.includes(sub.id);d.append(label(sub.title,ck));}
    const comment=el("input");comment.maxLength=500;comment.value=previous.comment||"";d.append(label("Kommentar",comment),actionButton("Bewertung speichern",()=>run({type:"assessment",id:a.id,level:level.value,subpoints:[...d.querySelectorAll("input[type=checkbox]:checked")].map(x=>x.value),comment:comment.value})));host.append(d);
  }
 }
 function renderAlgorithm(){
  const host=$("algorithmEditor");host.replaceChildren();
  const path=catalog.algorithms?.paths?.find(x=>x.id===state.caseDefinition?.algorithmId);
  $("algorithmSection").hidden=!path;if(!path)return;
  host.append(el("h3",path.title));
  for(const [i,row] of (path.rubricRows||[]).entries()){
    if(row.section)host.append(el("h4",row.section));
    for(const role of ["PO","GO"]){const k=role.toLowerCase(),max=Number(row[k+"Max"]||0);if(!max||!row[k]||(/^QCPR:/.test(row[k])&&!state.algorithmQcpr)||(/Herzdruckmassage: (?:korrekte )?Frequenz, Drucktiefe(?: und|,) Entlastung/i.test(row[k])&&state.algorithmQcpr))continue;
      const item=el("div",null,"algorithm-row"),input=el("input");input.type="number";input.min=0;input.max=max;input.step="any";input.value=state.algorithmScores?.[i+":"+role]?.points??"";
      item.append(label(role+" · "+row[k]+" (max. "+max+")",input),actionButton("Speichern",()=>{if(input.value!==""&&input.checkValidity())run({type:"algorithmScore",row:i,role,points:Number(input.value)});}));host.append(item);
    }
  }
 }
 $("exportTraining").onclick=()=>state&&download("VitaSim-"+state.runId+".json",state);
 $("showArchives").onclick=async()=>{const host=$("archiveList");host.replaceChildren();try{const rows=await api("archives");if(!rows.length)host.textContent="Noch keine abgeschlossenen Trainings.";for(const row of rows){const div=el("div",null,"archive-row");div.append(el("span",new Date(row.archivedAt).toLocaleString("de-AT")+" · "+row.caseName),btn("Debriefing öffnen",()=>{const room=new URL(document.getElementById("remoteLink").href).searchParams.get("room");location.href="/training/debriefing.html?"+new URLSearchParams({room,id:row.id});}),btn("JSON exportieren",async()=>{try{download("VitaSim-"+row.id+".json",await api("archive?id="+encodeURIComponent(row.id)));}catch(e){$("message").textContent=e.message;}}));host.append(div);}}catch(e){host.textContent=e.message;}};
 $("cancelTransitions").onclick=()=>run({type:"cancelTransition"});
 return {async load(){catalog=await api("training-catalog");signature="";render();},update(s){state=s;render();},connection(o,b){online=o;busy=b;lock();}};
}
