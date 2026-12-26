(function(){
"use strict";
var el=function(id){return document.getElementById(id);},room=null,epoch=0,timer=null,lastOK=0,currentKey="",lastMedia=null,missed=false;
var names={1:"RS Prüfung – Intern",2:"RS Prüfung – Trauma",3:"OST Übungsraum"};
var fields=[["hr","HF","/min",0,200],["spo2","SpO₂","%",0,100],["rr","AF","/min",0,60],["systolic","RR syst.","mmHg",0,220],["diastolic","RR diast.","mmHg",0,150],["temp","Temperatur","°C",20,45],["etco2","EtCO₂","mmHg",0,100],["glucose","Blutzucker","mg/dl",0,400]];
function api(path,body,r){var request=fetch("/api/room/"+(r||room)+"/"+path,{method:body===undefined?"GET":"POST",credentials:"same-origin",cache:"no-store",headers:body===undefined?{}:{"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body)}).then(function(res){return res.json().then(function(b){if(!res.ok){var e=new Error(b.error||"HTTP "+res.status);e.status=res.status;throw e;}return b;});});return Promise.race([request,new Promise(function(_,reject){setTimeout(function(){reject(new Error("Zeitüberschreitung"));},6000);})]);}
function node(tag,t,cls){var n=document.createElement(tag);if(t!==undefined)n.textContent=t;if(cls)n.className=cls;return n;}
function clear(){el("display").textContent="";document.body.classList.remove("black");}
function status(t){el("status").textContent=t;}
function time(ms){var n=Math.floor((ms||0)/1000);return Math.floor(n/60)+":"+("0"+n%60).slice(-2);}
function number(v,k){return typeof v!=="number"||!isFinite(v)?"—":String(k==="temp"?Math.round(v*10)/10:k==="etco2"?Math.round(v*7.50062):Math.round(v));}
function standby(t){clear();el("display").appendChild(node("div",names[room]||"","sub"));el("display").appendChild(node("h2",t));}
function render(d){
 var key=d.mode+":"+d.id,host=el("display"),c=d.content||{};
 if(d.mode==="vitals"){
  if(currentKey!==key){clear();host.appendChild(node("div","","sub"));host.firstChild.id="elapsed";var grid=node("div",undefined,"vital-grid");fields.forEach(function(f){var card=node("div",undefined,"vital");card.appendChild(node("small",f[1]+" · "+f[2]));var v=node("b","—");v.id="v-"+f[0];card.appendChild(v);grid.appendChild(card);});host.appendChild(grid);}
  el("elapsed").textContent=(d.phase==="paused"?"Pausiert · ":"Simulation · ")+time(d.elapsedMs);
  fields.forEach(function(f){el("v-"+f[0]).textContent=number((d.values||{})[f[0]],f[0]);});currentKey=key;return;
 }
 if(currentKey===key)return;
 currentKey=key;lastMedia=null;clear();
 if(d.mode==="black"){document.body.classList.add("black");return;}
 if(d.mode==="standby"){standby("Bereit für das nächste Training");return;}
 if(d.mode==="question"){host.appendChild(node("div","Debriefing · Frage "+(c.index+1)+" von "+c.total,"sub"));host.appendChild(node("div",c.text,"question"));return;}
 if(d.mode==="history"){host.appendChild(node("h2","Vitalverlauf"));host.appendChild(node("div","Trainingsdauer "+time(c.duration)+(c.truncated?" · Aufzeichnung unvollständig":""),"sub"));var g=node("div",undefined,"history");fields.forEach(function(f){var card=node("div",undefined,"graph");card.appendChild(node("b",f[1]+" · "+f[2]));var cv=node("canvas");cv.width=480;cv.height=180;card.appendChild(cv);g.appendChild(card);var ctx=cv.getContext("2d");if(!ctx)return;var points=(c.rows||[]).filter(function(r){return typeof r.values[f[0]]==="number";});var nums=points.map(function(r){return Number(number(r.values[f[0]],f[0]));});var low=Math.min.apply(null,[f[3]].concat(nums)),high=Math.max.apply(null,[f[4]].concat(nums));ctx.strokeStyle="#365266";ctx.lineWidth=1;for(var n=0;n<4;n++){var y=10+n*47;ctx.beginPath();ctx.moveTo(42,y);ctx.lineTo(470,y);ctx.stroke();ctx.fillStyle="#a9bfcc";ctx.font="15px Arial";ctx.fillText(String(Math.round(high-(high-low)*n/3)),2,y+5);}ctx.strokeStyle="#6ce2ca";ctx.lineWidth=4;ctx.beginPath();points.forEach(function(r,i){var x=42+428*r.t/Math.max(1,c.duration),y=10+141*(high-nums[i])/Math.max(1,high-low);if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);});ctx.stroke();ctx.fillText("0:00",42,175);ctx.fillText(time(c.duration),420,175);});host.appendChild(g);return;}
 if(d.mode==="dispatch"&&(c.fields||[]).length){var box=node("div",undefined,"dispatch"),dl=node("dl"),labels={keyword:"Einsatzstichwort",location:"Einsatzort",patient:"Patienteninformation",details:"Meldung",unit:"Einsatzmittel"};box.appendChild(node("h2","Einsatzmeldung"));c.fields.forEach(function(f){var line=node("div");line.appendChild(node("dt",labels[f[0]]||f[0]));line.appendChild(node("dd",f[1]));dl.appendChild(line);});box.appendChild(dl);host.appendChild(box);}
 else if(!d.media||d.mode==="finding"){host.appendChild(node("h2",c.title||"Befund"));if(c.text)host.appendChild(node("p",c.text));(c.medications||[]).forEach(function(m){host.appendChild(node("p",[m.name,m.strength,m.schedule].filter(Boolean).join(" · ")));});}
 if(d.media){var id=d.id;lastMedia=id;api("presentation-media?id="+encodeURIComponent(id)).then(function(b){if(lastMedia!==id||currentKey!==key||!room)return;var img=node("img",undefined,"picture");img.alt=c.title||"Fallbild";img.src=b.data;host.appendChild(img);}).catch(function(){if(currentKey===key){host.appendChild(node("p","Bild konnte nicht geladen werden."));currentKey="";}});}
}
function unpair(message){epoch++;clearTimeout(timer);room=null;currentKey="";lastMedia=null;clear();el("pairing").hidden=false;el("display").hidden=true;el("disconnect").hidden=true;el("error").textContent=message||"";status("");try{sessionStorage.removeItem("vs-tv-room");}catch(e){}}
function poll(){var e=epoch,r=room;if(!r)return;api("presentation",undefined,r).then(function(d){if(e!==epoch)return;lastOK=Date.now();missed=false;status(names[r]+" · Verbunden");render(d);}).catch(function(err){if(e!==epoch)return;if(err.status===401||err.status===403){unpair("Sitzung abgelaufen. Bitte erneut koppeln.");return;}status("Verbindung unterbrochen");if(!missed){missed=true;currentKey="";lastMedia=null;standby("Verbindung wird wiederhergestellt …");}}).then(function(){if(e===epoch)timer=setTimeout(poll,1200);});}
function start(r){epoch++;room=r;currentKey="";lastOK=Date.now();missed=false;el("pairing").hidden=true;el("display").hidden=false;el("disconnect").hidden=false;standby("Verbindung wird hergestellt …");try{sessionStorage.setItem("vs-tv-room",r);}catch(e){}poll();}
el("pairForm").onsubmit=function(e){e.preventDefault();var r=el("room").value,b=this.querySelector("button");b.disabled=true;el("error").textContent="";api("login",{role:"monitor",pairCode:el("code").value},r).then(function(){el("code").value="";start(r);}).catch(function(e){el("error").textContent=e.message;}).then(function(){b.disabled=false;});};
el("disconnect").onclick=function(){var r=room;unpair();if(r)api("logout",{},r).catch(function(){});};
el("fullscreen").onclick=function(){var f=document.documentElement.requestFullscreen||document.documentElement.webkitRequestFullscreen;if(f){try{var p=f.call(document.documentElement);if(p&&p.catch)p.catch(function(){status("Vollbild im TV-Browser wählen");});}catch(e){status("Vollbild im TV-Browser wählen");}}else status("Vollbild im TV-Browser wählen");};
setInterval(function(){if(room&&Date.now()-lastOK>7000&&!missed){missed=true;currentKey="";lastMedia=null;status("Verbindung unterbrochen");standby("Verbindung wird wiederhergestellt …");}},1000);
try{var saved=sessionStorage.getItem("vs-tv-room");if(names[saved]){el("room").value=saved;start(saved);}}catch(e){}
})();
