"use strict";
const cloud=window.VitaCloud, statusEl=document.getElementById("cloudLibraryStatus");
const q=document.getElementById("q"),cat=document.getElementById("cat"),diff=document.getElementById("diff"),count=document.getElementById("count"),grid=document.getElementById("grid");
let selected=null,working=false;
function status(t){statusEl.textContent=t;}
async function reload(){try{cases=await cloud.api("cases");status("");render();}catch(e){status(e.message);grid.replaceChildren();}}
for(const el of [q,cat,diff])el.addEventListener("input",render);
document.getElementById("freeSimulation").onclick=()=>cloud.go("free-simulation.html");
document.getElementById("newCase").onclick=()=>cloud.go("editor.html");
document.getElementById("importCase").onclick=()=>cloud.go("editor.html",{import:"1"});
document.querySelector(".page-quicknav .home").onclick=e=>{e.preventDefault();cloud.home();};
async function openDuplicate(id){
 const newId=prompt("Neue eindeutige Fall-ID (Kleinbuchstaben, Zahlen, Bindestrich):",id+"-kopie");if(!newId)return;
 const name=prompt("Titel der Fallkopie:",(cases.find(c=>c.id===id)?.name||id)+" – Kopie");if(!name)return;
 try{const item=await cloud.api("case?id="+encodeURIComponent(id));item.preset.id=newId;item.preset.name=name;await cloud.api("case-save",{preset:item.preset,images:item.images,sounds:item.sounds,expectedRevision:null});await reload();}catch(e){status(e.message);}
}
function openVariant(id){cloud.go("editor.html",{id,variant:"1"});}
async function openDelete(id){
 const p=cases.find(x=>x.id===id);if(!p||!confirm("Fall "+p.name+" aus der gemeinsamen Cloud-Bibliothek löschen?"))return;
 try{await cloud.api("case-delete",{id,expectedRevision:p.revision});await reload();}catch(e){status(e.message);}
}
async function openCaseStartPreview(id){
 try{selected=await cloud.api("case?id="+encodeURIComponent(id));const p=selected.preset;
 const host=document.getElementById("cloudPreviewContent");host.replaceChildren();
 const add=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;host.append(e);return e;};
 add("h2",p.name);
 for(const [label,text] of [["Szene",p.scene],["Sicherheit",p.safety],["Situation",p.situation||p.caseText||p.description],["Ausbildungsziel",p.trainingGoal],["SAMPLE(R)",Object.entries(p.sample||{}).filter(([,v])=>v).map(([k,v])=>k+": "+v).join("\n")],["OPQRST",Object.entries(p.opqrst||{}).filter(([,v])=>v).map(([k,v])=>k+": "+v).join("\n")],["Ausbilderhinweis",p.instructorText]])if(text){add("h3",label);add("p",text).style.whiteSpace="pre-wrap";}
 for(const img of (selected.images||[]).filter(img=>!Array.isArray(p.introImages)||p.introImages.includes(img.name))){const node=document.createElement("img");node.src=img.data;node.alt=p.imageTitles?.[img.name]||img.name;node.className="cloud-preview-image";host.append(node);}
 for(const sound of selected.sounds||[]){const audio=document.createElement("audio");audio.controls=true;audio.src=sound.data;host.append(audio);}
 add("h3","Fallvariante");const select=document.createElement("select");select.id="variantSelect";select.add(new Option("Standard",""));(p.variants||[]).forEach((v,i)=>select.add(new Option(v.name,String(i))));host.append(select);
 const purpose=document.createElement("select");purpose.id="trainingPurpose";for(const s of ["Übungsabend","RS-Prüfung","NFS-Prüfung","Freies Üben"])purpose.add(new Option(s,s));add("h3","Übungszweck");host.append(purpose);
 document.getElementById("cloudPreview").showModal();
 }catch(e){status(e.message);}
}
document.getElementById("closePreview").onclick=()=>document.getElementById("cloudPreview").close();
document.getElementById("loadCase").onclick=async()=>{
 if(!selected||working)return;working=true;const button=document.getElementById("loadCase");button.disabled=true;
 try{const s=await cloud.api("state");if(["running","paused"].includes(s.phase))throw Error("Das laufende Training zuerst beenden.");
  if(s.phase==="stopped"&&!confirm("Abgeschlossenen Trainingsstand durch den neuen Fall ersetzen? Exportiere zuvor die Dokumentation."))return;
  const variant=document.getElementById("variantSelect").value;
  const next=await cloud.api("action",{type:"load",version:s.version,caseId:selected.id,variantIndex:variant===""?null:Number(variant)});
  await cloud.api("action",{type:"setup",version:next.version,purpose:document.getElementById("trainingPurpose").value});
  cloud.go("remote.html",{preset:selected.id});
 }catch(e){status(e.message);document.getElementById("cloudPreview").close();}finally{working=false;button.disabled=false;}
};
reload();
