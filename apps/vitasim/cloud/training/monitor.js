(function(){
"use strict";
var el=function(id){return document.getElementById(id);},room=null,epoch=0,timer=null,lastOK=0,currentKey="",lastMedia=null,missed=false,lastData=null;
var names={1:"RS Prüfung – Intern",2:"RS Prüfung – Trauma",3:"OST Übungsraum"};
var fields=[["hr","HF","/min",0,200],["spo2","SpO₂","%",0,100],["rr","AF","/min",0,60],["systolic","RR syst.","mmHg",0,220],["diastolic","RR diast.","mmHg",0,150],["temp","Temperatur","°C",20,45],["etco2","EtCO₂","mmHg",0,100],["glucose","Blutzucker","mg/dl",0,400]];
function api(path,body,r){var request=fetch("/api/room/"+(r||room)+"/"+path,{method:body===undefined?"GET":"POST",credentials:"same-origin",cache:"no-store",headers:body===undefined?{}:{"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body)}).then(function(res){return res.json().then(function(b){if(!res.ok){var e=new Error(b.error||"HTTP "+res.status);e.status=res.status;throw e;}return b;});});return Promise.race([request,new Promise(function(_,reject){setTimeout(function(){reject(new Error("Zeitüberschreitung"));},6000);})]);}
function node(tag,t,cls){var n=document.createElement(tag);if(t!==undefined)n.textContent=t;if(cls)n.className=cls;return n;}
function clear(){el("display").textContent="";document.body.classList.remove("black");}
function status(t){el("status").textContent=t;}
function time(ms){var n=Math.floor((ms||0)/1000);return Math.floor(n/60)+":"+("0"+n%60).slice(-2);}
function number(v,k){return typeof v!=="number"||!isFinite(v)?"—":String(k==="temp"?Math.round(v*10)/10:k==="etco2"?Math.round(v*7.50062):Math.round(v));}
// Darker signal colours maintain contrast on the light TV tiles.
var colors=["#167344","#16658d","#805a05","#a93143","#a93143","#7049a4","#096f69","#995118"];
function standby(t){clear();var box=node("div",undefined,"center-box");box.appendChild(node("div",names[room]||"","sub"));box.appendChild(node("h2",t));el("display").appendChild(box);}
function heading(host,title,detail){var h=node("div",title,"display-heading");h.appendChild(node("span",detail||""));host.appendChild(h);}
function tiles(host,callback){var area=node("div",undefined,"tile-area"),table=node("table",undefined,"tile-table"),body=node("tbody"),cols=window.innerWidth>=window.innerHeight?4:2;
 for(var i=0;i<fields.length;i+=cols){var row=node("tr");row.style.height=(100/(fields.length/cols))+"%";for(var j=i;j<Math.min(i+cols,fields.length);j++){var cell=node("td");callback(cell,fields[j],j);row.appendChild(cell);}body.appendChild(row);}table.appendChild(body);area.appendChild(table);host.appendChild(area);}
function chart(cv,f,index,c,range){
 var rect=cv.getBoundingClientRect(),w=Math.floor(rect.width),h=Math.floor(rect.height);if(w<30||h<30)return;
 var scale=Math.min(window.devicePixelRatio||1,2);cv.width=Math.round(w*scale);cv.height=Math.round(h*scale);
 var ctx=cv.getContext("2d");if(!ctx)return;ctx.scale(scale,scale);
 var rows=c.rows||[],nums=rows.map(function(r){return typeof r.values[f[0]]==="number"?Number(number(r.values[f[0]],f[0])):null;}),present=nums.filter(function(n){return n!==null&&isFinite(n);});
 var min=present.length?Math.min.apply(null,present):f[3],max=present.length?Math.max.apply(null,present):f[4],pad=Math.max((max-min)*.15,(f[4]-f[3])*.05),step=Math.pow(10,Math.floor(Math.log(Math.max(pad,0.1))/Math.LN10)),low=Math.floor((min-pad)/step)*step,high=Math.ceil((max+pad)/step)*step;
 if(f[0]!=="temp")low=Math.max(0,low);if(high<=low)high=low+1;
 range.textContent=present.length?String(min)+(min===max?"":" – "+max):"Keine Daten";
 var font=Math.max(10,Math.min(17,Math.floor(w/19))),left=font*3.1,right=w-8,top=font,bottom=h-font*1.6;
 ctx.font=font+"px Arial";ctx.textBaseline="middle";ctx.lineWidth=1;
 for(var n=0;n<3;n++){var y=top+(bottom-top)*n/2;ctx.strokeStyle="#cbdbe3";ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(right,y);ctx.stroke();ctx.fillStyle="#486576";ctx.fillText(String(Math.round((high-(high-low)*n/2)*10)/10),2,y);}
 ctx.fillStyle="#486576";ctx.fillText("0:00",left,h-font/2);ctx.textAlign="right";ctx.fillText(time(c.duration),right,h-font/2);
 ctx.strokeStyle=colors[index];ctx.fillStyle=colors[index];ctx.lineWidth=2.5;ctx.beginPath();var prev=false,lastX,lastY;
 (c.markers||[]).forEach(function(m){if(typeof m.t!=="number"||m.t<0||m.t>c.duration)return;var xx=left+(right-left)*m.t/Math.max(1,c.duration);ctx.save();ctx.strokeStyle="#986514";ctx.globalAlpha=.85;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(xx,top);ctx.lineTo(xx,bottom);ctx.stroke();ctx.restore();});
 ctx.beginPath();
 rows.forEach(function(r,i){var v=nums[i];if(v===null||!isFinite(v)){prev=false;return;}var x=left+(right-left)*Math.min(1,r.t/Math.max(1,c.duration)),y=top+(bottom-top)*(high-v)/(high-low);if(prev)ctx.lineTo(x,y);else ctx.moveTo(x,y);prev=true;lastX=x;lastY=y;});ctx.stroke();if(lastX!==undefined){ctx.beginPath();ctx.arc(lastX,lastY,3,0,Math.PI*2);ctx.fill();}
}
function fitText(box,max){var size=max;box.style.fontSize=size+"px";while(box.scrollHeight>box.clientHeight&&size>12){size-=2;box.style.fontSize=size+"px";}}
function render(d){
 lastData=d;var key=d.mode+":"+d.id,host=el("display"),c=d.content||{};
 if(d.mode==="vitals"){
  if(currentKey!==key){clear();heading(host,"Live-Vitalwerte","");host.firstChild.lastChild.id="elapsed";tiles(host,function(cell,f,i){var card=node("div",undefined,"vital"),v=node("b","—");card.appendChild(node("small",f[1]));v.id="v-"+f[0];v.style.color=colors[i];card.appendChild(v);card.appendChild(node("small",f[2],"unit"));cell.appendChild(card);});}
  el("elapsed").textContent=(d.phase==="paused"?"Pausiert · ":"Simulation · ")+time(d.elapsedMs);
  fields.forEach(function(f){el("v-"+f[0]).textContent=number((d.values||{})[f[0]],f[0]);});currentKey=key;return;
 }
 if(currentKey===key)return;
 currentKey=key;lastMedia=null;clear();
 if(d.mode==="black"){document.body.classList.add("black");return;}
 if(d.mode==="standby"){standby("Bereit für das nächste Training");return;}
 if(d.mode==="question"){var box=node("div",undefined,"center-box");box.appendChild(node("div","Debriefing · Frage "+(c.index+1)+" von "+c.total,"sub"));box.appendChild(node("div",c.text,"question"));host.appendChild(box);return;}
 if(d.mode==="history"){heading(host,"Vitalverlauf","Dauer "+time(c.duration)+((c.markers||[]).length?" · Gold: dokumentierte Maßnahmen":"")+(c.truncated?" · Aufzeichnung unvollständig":""));var graphs=[];tiles(host,function(cell,f,i){var card=node("div",undefined,"graph"),range=node("span","","range"),cv=node("canvas");card.appendChild(node("b",f[1]+" · "+f[2]));card.appendChild(range);card.appendChild(cv);cell.appendChild(card);graphs.push([cv,f,i,c,range]);});graphs.forEach(function(args){chart.apply(null,args);});return;}
 var layout=node("div",undefined,"media-layout"),body=node("div",undefined,"media-text"),content=node("div");
 if(d.mode==="dispatch"&&(c.fields||[]).length){var dl=node("dl"),labels={keyword:"Einsatzstichwort",location:"Einsatzort",patient:"Patienteninformation",details:"Meldung",unit:"Einsatzmittel"};body.className+=" dispatch";content.appendChild(node("h2","Einsatzmeldung"));c.fields.forEach(function(f){dl.appendChild(node("dt",labels[f[0]]||f[0]));dl.appendChild(node("dd",f[1]));});content.appendChild(dl);}
 else if(!d.media||d.mode==="finding"){content.appendChild(node("h2",c.title||"Befund"));if(c.text)content.appendChild(node("p",c.text));(c.medications||[]).forEach(function(m){content.appendChild(node("p",[m.name,m.strength,m.schedule].filter(Boolean).join(" · ")));});}
 body.appendChild(content);layout.appendChild(body);
 if(d.media){layout.className+=" has-picture"+(!content.childNodes.length?" image-only":content.childNodes.length===1?" title-only":"");var imageBox=node("div",undefined,"media-img");layout.appendChild(imageBox);var id=d.id;lastMedia=id;api("presentation-media?id="+encodeURIComponent(id)).then(function(b){if(lastMedia!==id||currentKey!==key||!room)return;var img=node("img",undefined,"picture");img.alt=c.title||"Fallbild";img.src=b.data;imageBox.appendChild(img);}).catch(function(){if(currentKey===key){imageBox.appendChild(node("p","Bild konnte nicht geladen werden."));currentKey="";}});}
 host.appendChild(layout);fitText(body,Math.max(18,Math.min(38,Math.round(window.innerWidth*.026))));
}
var resizeTimer;window.addEventListener("resize",function(){clearTimeout(resizeTimer);resizeTimer=setTimeout(function(){if(room&&lastData&&!missed){currentKey="";render(lastData);}},120);});
function unpair(message){epoch++;clearTimeout(timer);room=null;currentKey="";lastMedia=null;clear();el("pairing").hidden=false;el("display").hidden=true;el("disconnect").hidden=true;el("error").textContent=message||"";status("");try{sessionStorage.removeItem("vs-tv-room");}catch(e){}}
function poll(){var e=epoch,r=room;if(!r)return;api("presentation",undefined,r).then(function(d){if(e!==epoch)return;lastOK=Date.now();missed=false;status(names[r]+" · Verbunden");render(d);}).catch(function(err){if(e!==epoch)return;if(err.status===401||err.status===403){unpair("Sitzung abgelaufen. Bitte erneut koppeln.");return;}status("Verbindung unterbrochen");if(!missed){missed=true;currentKey="";lastMedia=null;standby("Verbindung wird wiederhergestellt …");}}).then(function(){if(e===epoch)timer=setTimeout(poll,1200);});}
function start(r){epoch++;room=r;currentKey="";lastOK=Date.now();missed=false;el("pairing").hidden=true;el("display").hidden=false;el("disconnect").hidden=false;standby("Verbindung wird hergestellt …");try{sessionStorage.setItem("vs-tv-room",r);}catch(e){}poll();}
el("pairForm").onsubmit=function(e){e.preventDefault();var r=el("room").value,b=this.querySelector("button");b.disabled=true;el("error").textContent="";api("login",{role:"monitor",pairCode:el("code").value},r).then(function(){el("code").value="";start(r);}).catch(function(e){el("error").textContent=e.message;}).then(function(){b.disabled=false;});};
el("disconnect").onclick=function(){var r=room;unpair();if(r)api("logout",{},r).catch(function(){});};
el("fullscreen").onclick=function(){var f=document.documentElement.requestFullscreen||document.documentElement.webkitRequestFullscreen;if(f){try{var p=f.call(document.documentElement);if(p&&p.catch)p.catch(function(){status("Vollbild im TV-Browser wählen");});}catch(e){status("Vollbild im TV-Browser wählen");}}else status("Vollbild im TV-Browser wählen");};
setInterval(function(){if(room&&Date.now()-lastOK>7000&&!missed){missed=true;currentKey="";lastMedia=null;status("Verbindung unterbrochen");standby("Verbindung wird wiederhergestellt …");}},1000);
function restore(){try{var saved=sessionStorage.getItem("vs-tv-room");if(names[saved]){el("room").value=saved;start(saved);}}catch(e){}}
fetch("/api/platform/training-rooms",{cache:"no-store"}).then(function(r){return r.json();}).then(function(rows){
 rows.forEach(function(row){names[row.id]=row.name;el("room").appendChild(new Option(row.id+" · "+row.name,row.id));});
}).then(restore,restore);
})();
