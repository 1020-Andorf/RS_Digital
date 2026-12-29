"use strict";
window.observationTile=function(id,title,record,limit,change){
 const labels={"":"Offen",yes:"Erfüllt",partial:"Teilweise",no:"Auffällig"};
 const row=document.createElement("div"),mark=document.createElement("button"),comment=document.createElement("button"),input=document.createElement("input"),status=document.createElement("small");
 row.className="obs-tile";
 mark.type=comment.type="button";
 mark.className="obs-mark";
 mark.textContent=title;
 mark.append(status);
 const paint=value=>{
  row.dataset.result=value;
  status.textContent=labels[value];
  mark.setAttribute("aria-label",title+" · "+labels[value]+" · Status wechseln");
 };
 paint(record?.mark||"");
 mark.onclick=()=>{
  const keys=Object.keys(labels),next=keys[(keys.indexOf(row.dataset.result)+1)%keys.length];
  if(change({mark:next})!==false)paint(next);
 };
 input.maxLength=limit;
 input.placeholder="Kommentar …";
 input.setAttribute("aria-label","Kommentar zu "+title);
 input.value=record?.comment||"";
 comment.className="obs-comment";
 comment.setAttribute("aria-label","Kommentar zu "+title);
 const indicator=()=>{comment.textContent=input.value.trim()?"✎ ✓":"✎";};
 const open=show=>{input.hidden=!show;comment.setAttribute("aria-expanded",String(show));};
 indicator();open(false);
 comment.onclick=()=>{open(input.hidden);if(!input.hidden)input.focus();};
 input.oninput=()=>{change({comment:input.value});indicator();};
 input.onkeydown=e=>{if(e.key==="Enter"||e.key==="Escape"){e.preventDefault();open(false);comment.focus();}};
 row.append(mark,comment,input);
 return row;
};
