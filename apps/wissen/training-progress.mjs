// Calendar dates (not timestamps): UTC arithmetic avoids daylight-saving shifts.
const DAY=86400000;
export function dayNumber(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))throw Error('Bitte ein gültiges Datum eingeben.');
 const ms=Date.parse(value+'T00:00:00Z');
 if(!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==value)throw Error('Bitte ein gültiges Datum eingeben.');
 return ms/DAY;
}
export function localToday(now=new Date()){
 return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Vienna',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
}
export function checkpointDate(course,point){
 const day=point.anchor==='start'?dayNumber(course.start)+point.days:dayNumber(course.exam)-point.days;
 return new Date(day*DAY).toISOString().slice(0,10);
}
export function relativeLabel(p){
 if(!p.days)return p.anchor==='start'?'Am Ausbildungsbeginn':'Am Prüfungstag';
 const duration=p.days%7===0?p.days/7+' '+(p.days===7?'Woche':'Wochen'):p.days+' '+(p.days===1?'Tag':'Tage');
 return duration+(p.anchor==='start'?' nach Ausbildungsbeginn':' vor der Prüfung');
}
// Do not round the fill to integer percentages: even long courses advance daily.
export function elapsedPercent(start,end,now){
 return end===start?(now>=end?100:0):Math.max(0,Math.min(100,(now-start)/(end-start)*100));
}
export function timeline(course,today=localToday()){
 const now=dayNumber(today),start=dayNumber(course.start),exam=dayNumber(course.exam);
 const points=course.points.map(p=>{
  const date=checkpointDate(course,p),delta=dayNumber(date)-now;
  return {...p,date,remaining:delta,position:elapsedPercent(start,exam,dayNumber(date)),elapsed:elapsedPercent(start,dayNumber(date),now),status:p.done?'done':delta<0?'late':delta===0?'due':delta<=7?'soon':'open'};
 }).sort((a,b)=>a.date.localeCompare(b.date));
 return {points,done:points.filter(p=>p.done).length,total:points.length,remaining:exam-now,elapsed:elapsedPercent(start,exam,now)};
}
// A single marker per calendar date; all corresponding tasks stay visible in the grid.
export function checkpointMarkers(points){
 const groups=new Map();
 for(const p of points){
  if(!groups.has(p.date))groups.set(p.date,{date:p.date,position:p.position,points:[]});
  groups.get(p.date).points.push(p);
 }
 const rank={late:0,due:1,soon:2,open:3,done:4};
 return [...groups.values()].map(g=>({...g,status:g.points.reduce((status,p)=>rank[p.status]<rank[status]?p.status:status,'done')}));
}
const text=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const id=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(v);
export function validateCourses(items){
 if(!Array.isArray(items)||items.length>100)throw Error('Maximal 100 Kurse möglich.');
 const ids=new Set();
 return items.map(c=>{
  if(!c||!id(c.id)||ids.has(c.id)||!text(c.name,120))throw Error('Ungültiger Kursname oder Kurs-ID.');
  ids.add(c.id);
  const duration=dayNumber(c.exam)-dayNumber(c.start);
  if(duration<1||duration>3650)throw Error('Die Prüfung muss nach dem Ausbildungsbeginn liegen (maximal 10 Jahre).');
  if(!Array.isArray(c.points)||c.points.length>100)throw Error('Maximal 100 Checkpoints pro Kurs möglich.');
  const pointIds=new Set();
  const points=c.points.map(p=>{
   if(!p||!id(p.id)||pointIds.has(p.id)||!text(p.title,160)||!['start','exam'].includes(p.anchor)||!Number.isInteger(p.days)||p.days<0||p.days>duration||typeof p.done!=='boolean')throw Error('Checkpoint ungültig oder außerhalb des Kurszeitraums.');
   pointIds.add(p.id);
   return {id:p.id,title:p.title.trim(),anchor:p.anchor,days:p.days,done:p.done};
  });
  return {id:c.id,name:c.name.trim(),start:c.start,exam:c.exam,points};
 });
}
export function examplePoints(course){
 const duration=dayNumber(course.exam)-dayNumber(course.start);
 return [{id:'stand',title:'Ausbildungsstand besprechen',anchor:'exam',days:42,done:false},{id:'freistellung',title:'Freistellung erledigt',anchor:'exam',days:14,done:false}].filter(p=>p.days<=duration);
}
