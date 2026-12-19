(()=>{'use strict';
const canvas=document.getElementById('inkCanvas');if(!canvas)return;
const ctx=canvas.getContext('2d');if(!ctx)return;
const $=id=>document.getElementById(id);let strokes=[],working=null,tool='pen',db=null,loaded=false,saveTimer=null;
const key='vitasim.handwriting.v1';
function status(s){$('inkStatus').textContent=s}
function openDb(){return new Promise((resolve,reject)=>{if(!window.indexedDB)return reject(new Error('IndexedDB nicht verfügbar'));const req=indexedDB.open('VitaSimLocalNotes',1);req.onupgradeneeded=()=>{const database=req.result;if(!database.objectStoreNames.contains('notes'))database.createObjectStore('notes')};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
function read(){return new Promise((resolve,reject)=>{const t=db.transaction('notes','readonly');const req=t.objectStore('notes').get(key);req.onsuccess=()=>resolve(req.result||[]);req.onerror=()=>reject(req.error)})}
function write(data){return new Promise((resolve,reject)=>{const t=db.transaction('notes','readwrite');t.objectStore('notes').put(data,key);t.oncomplete=resolve;t.onerror=()=>reject(t.error)})}
function size(){const rect=canvas.getBoundingClientRect();const ratio=Math.min(window.devicePixelRatio||1,2);canvas.width=Math.max(1,Math.round(rect.width*ratio));canvas.height=Math.max(1,Math.round(rect.height*ratio));ctx.setTransform(canvas.width,0,0,canvas.height,0,0);redraw()}
function path(stroke){const pts=stroke.points;if(!pts.length)return;ctx.save();ctx.globalCompositeOperation=stroke.tool==='eraser'?'destination-out':'source-over';ctx.strokeStyle='#173e5d';ctx.fillStyle='#173e5d';ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=(stroke.tool==='eraser'?0.035:0.0038);if(pts.length===1){ctx.beginPath();ctx.arc(pts[0][0],pts[0][1],ctx.lineWidth/2,0,Math.PI*2);ctx.fill()}else{ctx.beginPath();ctx.moveTo(pts[0][0],pts[0][1]);for(let i=1;i<pts.length;i++)ctx.lineTo(pts[i][0],pts[i][1]);ctx.stroke()}ctx.restore()}
function redraw(){ctx.clearRect(0,0,1,1);strokes.forEach(path);if(working)path(working)}
function scheduleSave(){if(!loaded)return;clearTimeout(saveTimer);saveTimer=setTimeout(async()=>{try{await write(strokes);status('Handschrift lokal gespeichert.')}catch(e){status('Speichern fehlgeschlagen: '+e.message)}},250)}
function pos(evt){const r=canvas.getBoundingClientRect();return [Math.min(1,Math.max(0,(evt.clientX-r.left)/r.width)),Math.min(1,Math.max(0,(evt.clientY-r.top)/r.height))]}
canvas.addEventListener('pointerdown',e=>{if(e.button!==0&&e.pointerType==='mouse')return;e.preventDefault();try{canvas.setPointerCapture(e.pointerId)}catch{}working={tool,points:[pos(e)]};redraw()});
canvas.addEventListener('pointermove',e=>{if(!working)return;e.preventDefault();working.points.push(pos(e));redraw()});
function finish(){if(!working)return;strokes.push(working);working=null;redraw();scheduleSave()}
canvas.addEventListener('pointerup',finish);canvas.addEventListener('pointercancel',finish);canvas.addEventListener('lostpointercapture',finish);
function select(mode){tool=mode;for(const [id,val] of [['inkPen','pen'],['inkEraser','eraser']]){const el=$(id);el.classList.toggle('ink-selected',val===mode);el.classList.toggle('light',val!==mode);el.setAttribute('aria-pressed',String(val===mode))}}
$('inkPen').onclick=()=>select('pen');$('inkEraser').onclick=()=>select('eraser');$('inkUndo').onclick=()=>{strokes.pop();redraw();scheduleSave()};
async function clear(){clearTimeout(saveTimer);strokes=[];working=null;redraw();if(!loaded){try{db=await openDb();loaded=true}catch{return}}try{await write([]);status('Handschrift gelöscht.')}catch(e){status('Löschen fehlgeschlagen: '+e.message)}}
window.VitaSimInk={clear};$('inkClear').onclick=()=>{if(confirm('Handschriftliche Notizen wirklich löschen?'))void clear()};
$('inkPng').onclick=()=>{const out=document.createElement('canvas');out.width=canvas.width;out.height=canvas.height;const c=out.getContext('2d');c.fillStyle='#ffffff';c.fillRect(0,0,out.width,out.height);c.drawImage(canvas,0,0);out.toBlob(blob=>{if(!blob){status('PNG konnte nicht erstellt werden.');return}const u=URL.createObjectURL(blob);const a=document.createElement('a');a.href=u;a.download='VitaSim-Handschrift.png';a.click();setTimeout(()=>URL.revokeObjectURL(u),2000)},'image/png')};
window.addEventListener('resize',size);if(window.ResizeObserver)new ResizeObserver(size).observe(canvas);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&loaded){clearTimeout(saveTimer);void write(strokes).catch(()=>{})}});
size();openDb().then(async d=>{db=d;const existing=await read();if(Array.isArray(existing))strokes=existing.filter(x=>x&&['pen','eraser'].includes(x.tool)&&Array.isArray(x.points));loaded=true;redraw();status('Handschrift lokal gespeichert (auch nach Neuladen).')}).catch(e=>{status('Lokale Handschriften-Speicherung nicht verfügbar: '+e.message)});
})();
