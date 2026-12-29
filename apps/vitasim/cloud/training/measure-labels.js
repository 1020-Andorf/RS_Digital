// Display labels only. Keys, form values and archived entries keep their full names.
(()=>{
"use strict";
const captions=new Map(Object.entries({
  "Blutstillung": "Blutstopp",
  "MILS": "MILS",
  "Helmabnahme": "Helm",
  "Atemwege freimachen": "AW frei",
  "Atemwege freihalten": "AW halten",
  "Sauerstoffgabe": "O₂",
  "Beutel-Maskenbeatmung": "BMV",
  "LTS-D": "LTS-D",
  "Herzdruckmassage": "HDM",
  "Defibrillation": "Defi",
  "Lagerung": "Lage",
  "Schienung": "Schiene",
  "Ganzkörperimmobilisation": "Immob.",
  "Schaufeltrage": "Trage",
  "Wundversorgung": "Wunde",
  "EKG": "EKG",
  "i.v. Zugang": "i.v.",
  "AML Vorbereitung": "AML vor",
  "AML Applikation": "AML Gabe",
  "ABCDE unstrukturiert": "ABCDE",
  "SAMPLE(R) vergessen": "SAMPLE",
  "OPQRST unvollständig": "OPQRST",
  "FAST vergessen": "FAST",
  "Diagnostik zu spät": "Diagn.",
  "Maßnahmen verzögert": "Verzug",
  "Prioritäten nicht passend": "Prio",
  "Freier Kommentar": "Notiz",
  "10-for-10 wäre sinnvoll gewesen": "10 für 10",
  "Closed Loop unklar": "Loop",
  "Rollen nicht klar": "Rollen",
  "Kommunikation unstrukturiert": "Komm.",
  "Reevaluation vergessen": "Reeval.",
  "Ressourcen zu spät genutzt": "Mittel"
}));
const custom=new Map();
function caption(label){
 if(/^(o[₂2][ -]?gabe|sauerstoffgabe)$/i.test(label.trim()))return "O₂";
 if(captions.has(label))return captions.get(label);
 if(label.startsWith("Blutstillung ("))return "Blutstopp";
 if(label.startsWith("Schaufeltrage /"))return "Trage";
 if(!custom.has(label))custom.set(label,"Eig. "+(custom.size+1));
 return custom.get(label);
}
function arrow(trend){
 const path={up:"M2 19L10 11L15 15L26 4M17 4H26V13",down:"M2 4L10 12L15 8L26 19M17 19H26V10",flat:"M2 12H26M19 5L26 12L19 19"}[trend];
 if(!path||typeof path!=="string")return null;
 const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
 svg.setAttribute("class","rs-arrow "+trend);
 svg.setAttribute("viewBox","0 0 28 24");
 svg.setAttribute("aria-label",({up:"Steigend",down:"Fallend",flat:"Gleichbleibend"})[trend]);
 svg.setAttribute("role","img");
 const line=document.createElementNS(svg.namespaceURI,"path");
 line.setAttribute("d",path);svg.append(line);return svg;
}
function presentation(label){
 return window.VitaRemoteCloud?.snapshot?.()?.measureCatalog?.measures?.find(x=>x.label===label);
}
function matches(label,q){
 const normalize=value=>value.toLocaleLowerCase("de").replaceAll("₂","2");
 return normalize(presentation(label)?.displayName||captions.get(label)||label).includes(normalize(q));
}
function decorate(item,label){
 if(!document.body.hasAttribute("data-rs-shell")||item.classList.contains("rs-symbol"))return;
 const full=document.createElement("span");
 full.className="rs-full";
 while(item.firstChild)full.append(item.firstChild);
 const short=document.createElement("span");
 short.className="rs-short";
 const m=presentation(label);
 short.textContent=m?.displayName||caption(label);

 const hint=full.querySelector("small")?.textContent||"";
 const status=hint.startsWith("✓")?hint:item.classList.contains("documented")?"✓ dokumentiert":"";
 item.title=label;
 item.setAttribute("aria-label",status?label+", "+status:label);
 item.classList.add("rs-symbol");
 if(short.textContent==="O₂")item.classList.add("rs-o2");
 item.append(short,full);
 if(status){
  const badge=document.createElement("span");
  badge.className="rs-mark";
  badge.textContent=status.replace("dokumentiert","").trim();
  item.append(badge);
 }
}
function toggle(container){
 const legend=document.createElement("button");
 legend.type="button";
 legend.hidden=!document.body.hasAttribute("data-rs-shell");
 legend.className="rs-legend";
 legend.textContent="Aa";
 legend.title="Vollständige Namen anzeigen";
 legend.setAttribute("aria-label","Vollständige Namen anzeigen");
 legend.setAttribute("aria-pressed","false");
 legend.onclick=()=>{
  const visible=container.classList.toggle("rs-show-labels");
  legend.setAttribute("aria-pressed",String(visible));
  legend.title=visible?"Kürzel anzeigen":"Vollständige Namen anzeigen";
 };
 return legend;
}
window.RSMeasureLabels={decorate,toggle,arrow,matches};
function setup(){
 if(!document.body.hasAttribute("data-rs-shell"))return;
 const items=document.getElementById("measureItems");
 const tabs=document.getElementById("measureTabs");
 if(items&&tabs){
  tabs.before(toggle(items.parentElement));
  const refresh=()=>{
   for(const btn of items.querySelectorAll("button[data-measure]"))decorate(btn,btn.dataset.measure);
   for(const tab of tabs.querySelectorAll("button[data-group]")){
    if(tab.dataset.rsReady)continue;
    tab.dataset.rsReady="1";
    tab.title=tab.textContent;
    tab.setAttribute("aria-label",tab.textContent);
    tab.setAttribute("aria-pressed",String(tab.classList.contains("active")));
    tab.textContent=tab.dataset.group==="DIAG"?"Diag.":tab.dataset.group;
   }
  };
  new MutationObserver(refresh).observe(items,{childList:true});
  refresh();
 }
 const vitals={rr:"AF",bp:"RR",temp:"Temp.",glucose:"BZ"};
 for(const el of document.querySelectorAll(".vital-card[data-vital],.free-vital[data-vital]")){
  const short=vitals[el.dataset.vital],label=el.querySelector("small");
  if(!short||!label)continue;
  label.title=label.textContent;
  label.textContent=short;
 }
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",setup,{once:true});
else setup();
})();
