import test from 'node:test';
import assert from 'node:assert/strict';
import {checkpointDate,relativeLabel,timeline,validateCourses,examplePoints,localToday,checkpointMarkers,markerLabels,courseColor,phaseSegments,markerLeader} from '../../wissen/training-progress.mjs';
const course={id:'april',name:'Frühjahr',start:'2027-01-10',exam:'2027-04-15',points:[]};
test('relative Checkpoints berechnen sich unabhängig pro Kurs neu',()=>{
 const points=examplePoints(course);
 assert.equal(checkpointDate(course,points[0]),'2027-03-04');
 assert.equal(checkpointDate(course,points[1]),'2027-04-01');
 const sept={...course,id:'sept',start:'2027-06-01',exam:'2027-09-16',points};
 assert.equal(checkpointDate(sept,points[1]),'2027-09-02');
 assert.equal(relativeLabel(points[1]),'2 Wochen vor der Prüfung');
 assert.equal(checkpointDate(sept,{anchor:'start',days:7}),'2027-06-08');
 assert.equal(localToday(new Date('2027-03-28T22:30:00Z')),'2027-03-29');
 assert.equal(checkpointDate({...course,exam:'2028-03-01'},{anchor:'exam',days:1}),'2028-02-29');
});
test('Status, erledigt und Reihenfolge sind unabhängig vom zeitlichen Fortschritt',()=>{
 const c={...course,points:examplePoints(course).reverse()};
 c.points[0].done=true;
 const t=timeline(c,'2027-03-05');
 assert.equal(t.points[0].status,'late');assert.equal(t.points[1].status,'done');assert.equal(t.done,1);
 assert.equal(timeline(c,'2027-03-01').points[0].status,'soon');
 assert.equal(timeline(c,'2027-02-01').points[0].status,'open');
 assert.equal(timeline(c,'2027-05-01').elapsed,100);
});
test('ungültige Kurse, Datumsangaben und Checkpoints werden abgewiesen',()=>{
 assert.deepEqual(validateCourses([course]),[course]);
 assert.throws(()=>validateCourses([{...course,start:'2027-02-30'}]));
 assert.throws(()=>validateCourses([{...course,exam:course.start}]));
 assert.throws(()=>validateCourses([course,course]));
 assert.throws(()=>validateCourses([{...course,points:[{id:'p',title:'Test',anchor:'exam',days:999,done:false}]}]));
 assert.throws(()=>validateCourses([{...course,points:[{id:'p',title:'Test',anchor:'exam',days:2.5,done:false}]}]));
});
test('Zeitbalken wachsen täglich unterschiedlich schnell und bleiben unabhängig vom Abhaken',()=>{
 const c={...course,points:examplePoints(course)};
 const start=timeline(c,c.start);assert.equal(start.elapsed,0);assert.equal(start.points[0].elapsed,0);
 const t=timeline(c,'2027-02-01'),tomorrow=timeline(c,'2027-02-02');
 assert.ok(t.points[0].elapsed>t.points[1].elapsed);assert.ok(t.points[1].elapsed>t.elapsed);
 assert.ok(tomorrow.points[0].elapsed>t.points[0].elapsed);assert.ok(tomorrow.elapsed>t.elapsed);
 c.points[0].done=true;
 assert.equal(timeline(c,'2027-02-01').points[0].elapsed,t.points[0].elapsed);
 const due=timeline(c,'2027-04-01');assert.equal(due.points[1].elapsed,100);assert.equal(due.points[1].status,'due');assert.equal(due.points[1].done,false);
 const same={...c,points:[{id:'p',title:'Kursstart',anchor:'start',days:0,done:false}]};
 assert.equal(timeline(same,'2027-01-09').points[0].elapsed,0);assert.equal(timeline(same,c.start).points[0].elapsed,100);
});

test('Ein Balken pro Kurs: Checkpoints sitzen am relativen Kalenderdatum auf der Kursachse',()=>{
 const c={...course,points:[...examplePoints(course),{id:'p3',title:'Gleicher Termin',anchor:'exam',days:14,done:true}]};
 const t=timeline(c,'2027-04-02');
 assert.equal(t.points[0].position,53/95*100);
 assert.equal(t.points[1].position,81/95*100);
 const markers=checkpointMarkers(t.points);assert.equal(markers.length,2);
 assert.equal(markers[1].points.length,2);assert.equal(markers[1].status,'late');
 assert.equal(markers[1].position,t.points[1].position);
 const second={...c,id:'sept',start:'2027-06-01',exam:'2027-09-16'};
 const secondT=timeline(second,'2027-07-01');
 assert.ok(secondT.elapsed<100);
 assert.notEqual(secondT.points[1].position,t.points[1].position);
 assert.equal(timeline(c,'2027-04-15').elapsed,100);
});

test('Kursfarben bleiben gespeichert, alte Kurse behalten Standardfarbe und ungeprüfte CSS-Werte sind verboten',()=>{
 const old=validateCourses([course])[0];assert.equal(courseColor(old),'#216781');
 const colored=validateCourses([{...course,color:'purple'}])[0];assert.equal(colored.color,'purple');assert.equal(courseColor(colored),'#6b57a1');
 assert.throws(()=>validateCourses([{...course,color:'red;display:none'}]));
 assert.throws(()=>validateCourses([{...course,color:'constructor'}]));
});
test('Meilensteine nahe am Endtermin werden in nicht überlappende Beschriftungszeilen gelegt',()=>{
 const result=markerLabels([{position:2},{position:12},{position:82},{position:94},{position:100}]);
 for(const x of result){assert.ok(x.col>=1&&x.col+x.span<=101);}
 for(const a of result)for(const b of result)if(a!==b&&a.lane===b.lane)assert.ok(a.col+a.span<=b.col||b.col+b.span<=a.col);
 assert.ok(result[3].lane!==result[4].lane);
});
test('Fixe und relative Meilensteine bleiben pro Kurs unabhängig editierbar',()=>{
 const points=[...examplePoints(course),{id:'fixed',title:'Praxiseinführung',anchor:'fixed',date:'2027-03-15',done:true},{id:'start',title:'Einführung',anchor:'start',days:7,done:false}];
 const c=validateCourses([{...course,color:'teal',points}])[0];
 const shifted=validateCourses([{...c,exam:'2027-04-29'}])[0];
 assert.equal(checkpointDate(c,c.points[1]),'2027-04-01');
 assert.equal(checkpointDate(shifted,shifted.points[1]),'2027-04-15');
 assert.equal(checkpointDate(shifted,shifted.points[2]),'2027-03-15');
 assert.equal(checkpointDate(shifted,shifted.points[3]),'2027-01-17');
 assert.equal(shifted.points[2].done,true);
 assert.equal(shifted.color,'teal');
 assert.equal(relativeLabel(c.points[2]),'Fixes Datum');
 assert.equal(timeline(shifted,'2027-03-01').points.find(p=>p.id==='fixed').date,'2027-03-15');
 for(const date of ['2027-02-29','2027-01-01','2027-05-01',''])assert.throws(()=>validateCourses([{...course,points:[{...points[2],date}]}]));
});

test('Übungsphasen sind optional, kursspezifisch und auf gültige Kalenderdaten beschränkt',()=>{
 const phase={id:'ost',title:' Üben für Zertifizierung an den OST ',start:'2027-01-10',end:'2027-01-29'};
 const c=validateCourses([{...course,phases:[phase]}])[0];
 assert.equal(c.phases[0].title,phase.title.trim());
 assert.deepEqual(phaseSegments(course,'2027-01-10'),[]);
 for(const p of [{...phase,start:'2027-01-09'},{...phase,end:'2027-04-16'},{...phase,end:'2027-01-09'},{...phase,end:'2027-02-29'},{...phase,title:' '}]){
  assert.throws(()=>validateCourses([{...course,phases:[p]}]));
 }
 assert.throws(()=>validateCourses([{...course,phases:[phase,phase]}]));
 assert.throws(()=>validateCourses([{...course,phases:null}]));
 const shifted=validateCourses([{...c,exam:'2027-04-29'}])[0];
 assert.deepEqual(shifted.phases,c.phases);
 assert.ok(phaseSegments(shifted,'2027-01-10')[0].right<phaseSegments(c,'2027-01-10')[0].right);
});
test('Übungsphasen liegen datumsgerecht und kollisionsfrei über dem Kursbalken',()=>{
 const phases=[
  {id:'1',title:'OST',start:'2027-01-10',end:'2027-01-29'},
  {id:'2',title:'Skills',start:'2027-01-20',end:'2027-02-05'},
  {id:'3',title:'Prüfung',start:'2027-04-15',end:'2027-04-15'},
  {id:'4',title:'Vorbereitung',start:'2027-03-10',end:'2027-04-15'},
  {id:'5',title:'Ganzer Kurs',start:course.start,end:course.exam},
 ];
 const c=validateCourses([{...course,phases}])[0];
 const segments=phaseSegments(c,'2027-01-29');
 const ost=segments.find(p=>p.id==='1');assert.equal(ost.left,0);assert.equal(ost.right,20);assert.equal(ost.active,true);
 assert.equal(phaseSegments(c,'2027-01-30').find(p=>p.id==='1').active,false);
 assert.equal(segments.find(p=>p.id==='3').right,100);
 for(const a of segments){
  assert.ok(a.col>=1&&a.col+a.span<=101);
  assert.ok(Math.abs(a.col-1+a.barLeft/100*a.span-a.left)<1e-8);
  assert.ok(Math.abs(a.barWidth/100*a.span-(a.right-a.left))<1e-8);
  for(const b of segments)if(a!==b&&a.lane===b.lane)assert.ok(a.col+a.span<=b.col||b.col+b.span<=a.col);
 }
 assert.notEqual(ost.lane,segments.find(p=>p.id==='2').lane);
});

test('Leaderlines verbinden versetzte Beschriftungen am Kursanfang und Kursende mittig mit dem Punkt',()=>{
 const nearEnd=markerLeader(1170,100,1060,125);
 assert.deepEqual(nearEnd,{left:1060,top:100,width:110,height:25,from:110,to:0,elbow:9});
 const nearStart=markerLeader(11,100,125,125);
 assert.deepEqual(nearStart,{left:11,top:100,width:114,height:25,from:0,to:114,elbow:9});
 const centered=markerLeader(500,100,500,130);
 assert.equal(centered.width,0);assert.equal(centered.from,0);assert.equal(centered.to,0);
 const lowerLane=markerLeader(600,100,550,200);
 assert.equal(lowerLane.height,100);assert.equal(lowerLane.elbow,9);
 assert.equal(markerLeader(0,0,10,4).elbow,2);
});

test('Mittlere Meilensteine stehen exakt unter ihren Punkten, nur Ränder werden eingerückt',()=>{
 const positions=[0,5,19.625,46.375,61.125,96,100];
 const labels=markerLabels(positions.map(position=>({position})));
 for(const label of labels){
  const center=label.col-1+label.span/2;
  assert.ok(Math.abs(center-Math.max(11,Math.min(89,label.position)))<1e-8);
  const line=markerLeader(label.position*10,100,center*10,130);
  if(label.position>=11&&label.position<=89){
   assert.equal(line.width,0);assert.equal(line.elbow,0);
  }else{assert.ok(line.width>0);assert.ok(line.elbow>0);}
 }
 assert.deepEqual(markerLeader(500.25,100,500,130),{left:500.25,top:100,width:0,height:30,from:0,to:0,elbow:0});
 for(const a of labels)for(const b of labels)if(a!==b&&a.lane===b.lane)assert.ok(a.col+a.span<=b.col||b.col+b.span<=a.col);
});
