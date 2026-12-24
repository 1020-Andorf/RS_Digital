// Calendar dates (not timestamps): UTC arithmetic avoids daylight-saving shifts.
const DAY=86400000;
export const COURSE_COLORS=Object.freeze({blue:'#216781',teal:'#117a70',purple:'#6b57a1',red:'#c1324b',orange:'#b86a19',green:'#477b40',slate:'#526b79'});
export const courseColor=course=>Object.hasOwn(COURSE_COLORS,course.color)?COURSE_COLORS[course.color]:COURSE_COLORS.blue;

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
 if(point.anchor==='fixed'){dayNumber(point.date);return point.date;}
 const day=point.anchor==='start'?dayNumber(course.start)+point.days:dayNumber(course.exam)-point.days;
 return new Date(day*DAY).toISOString().slice(0,10);
}
export function relativeLabel(p){
 if(p.anchor==='fixed')return 'Fixes Datum';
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
// A single marker per calendar date; all corresponding tasks stay visible beside the marker.
export function checkpointMarkers(points){
 const groups=new Map();
 for(const p of points){
  if(!groups.has(p.date))groups.set(p.date,{date:p.date,position:p.position,points:[]});
  groups.get(p.date).points.push(p);
 }
 const rank={late:0,due:1,soon:2,open:3,done:4};
 return [...groups.values()].map(g=>({...g,status:g.points.reduce((status,p)=>rank[p.status]<rank[status]?p.status:status,'done')}));
}
export function markerLabels(markers,width=22){
 const lanes=[];
 return markers.map(m=>{
  const col=Math.max(1,Math.min(101-width,m.position-width/2+1));
  let lane=lanes.findIndex(end=>end<=col);
  if(lane===-1)lane=lanes.length;
  lanes[lane]=col+width;
  return {...m,col,span:width,lane:lane+1};
 });
}
// Draw a straight line for centered labels; only edge-clamped labels need an elbow.
export function markerLeader(markerX,markerY,labelX,labelY){
 const height=Math.max(0,labelY-markerY);
 // Browser subpixel rounding must not produce tiny visible steps.
 if(Math.abs(markerX-labelX)<=1)return {left:markerX,top:markerY,width:0,height,from:0,to:0,elbow:0};
 const left=Math.min(markerX,labelX);
 return {left,top:markerY,width:Math.abs(markerX-labelX),height,from:markerX-left,to:labelX-left,elbow:Math.min(9,height/2)};
}
// Reserve space for both the date-accurate segment and its readable label.
export function phaseSegments(course,today=localToday()){
 const start=dayNumber(course.start),end=dayNumber(course.exam),now=dayNumber(today);
 const segments=(course.phases||[]).map(p=>{
  const from=dayNumber(p.start),to=dayNumber(p.end);
  const left=elapsedPercent(start,end,from),right=elapsedPercent(start,end,to);
  const labelStart=Math.max(0,Math.min(70,(left+right)/2-15));
  const first=Math.floor(Math.min(left,labelStart)),last=Math.ceil(Math.max(right,labelStart+30));
  return {...p,left,right,col:first+1,span:last-first,active:from<=now&&now<=to};
 }).sort((a,b)=>a.col-b.col||a.left-b.left||a.right-b.right);
 const lanes=[];
 return segments.map(p=>{
  let lane=lanes.findIndex(end=>end<p.col-1);
  if(lane===-1)lane=lanes.length;
  lanes[lane]=p.col+p.span-1;
  return {...p,lane:lane+1,barLeft:(p.left-p.col+1)/p.span*100,barWidth:(p.right-p.left)/p.span*100};
 });
}
export function validatePhaseDates(course,phase){
 const start=dayNumber(phase.start),end=dayNumber(phase.end);
 if(end<start)throw Error('Das Ende der Übungsphase darf nicht vor dem Beginn liegen.');
 if(start<dayNumber(course.start)||end>dayNumber(course.exam))throw Error('Übungsphase liegt außerhalb des Kurszeitraums.');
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
   if(!p||!id(p.id)||pointIds.has(p.id)||!text(p.title,160)||!['start','exam','fixed'].includes(p.anchor)||typeof p.done!=='boolean')throw Error('Ungültiger Meilenstein.');
   pointIds.add(p.id);
   const fields={id:p.id,title:p.title.trim(),anchor:p.anchor,done:p.done};
   if(p.anchor==='fixed'){
    const date=dayNumber(p.date);
    if(date<dayNumber(c.start)||date>dayNumber(c.exam))throw Error('Fixes Datum liegt außerhalb des Kurszeitraums.');
    return {...fields,date:p.date};
   }
   if(!Number.isInteger(p.days)||p.days<0||p.days>duration)throw Error('Relativer Meilenstein liegt außerhalb des Kurszeitraums.');
   return {...fields,days:p.days};
  });
  let phases;
  if(c.phases!==undefined){
   if(!Array.isArray(c.phases)||c.phases.length>100)throw Error('Maximal 100 Übungsphasen pro Kurs möglich.');
   const phaseIds=new Set();
   phases=c.phases.map(p=>{
    if(!p||!id(p.id)||phaseIds.has(p.id)||!text(p.title,160))throw Error('Ungültige Übungsphase: Bitte eine Beschreibung eingeben.');
    phaseIds.add(p.id);
    validatePhaseDates(c,p);
    return {id:p.id,title:p.title.trim(),start:p.start,end:p.end};
   });
  }
  if(c.color!==undefined&&!Object.hasOwn(COURSE_COLORS,c.color))throw Error("Ungültige Kursfarbe.");
  return {id:c.id,name:c.name.trim(),start:c.start,exam:c.exam,points,...(phases!==undefined?{phases}:{}),...(c.color!==undefined?{color:c.color}:{})};
 });
}
export function examplePoints(course){
 const duration=dayNumber(course.exam)-dayNumber(course.start);
 return [{id:'stand',title:'Ausbildungsstand besprechen',anchor:'exam',days:42,done:false},{id:'freistellung',title:'Freistellung erledigt',anchor:'exam',days:14,done:false}].filter(p=>p.days<=duration);
}
