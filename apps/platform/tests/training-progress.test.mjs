import test from 'node:test';
import assert from 'node:assert/strict';
import {checkpointDate,relativeLabel,timeline,validateCourses,examplePoints,localToday,checkpointMarkers} from '../../wissen/training-progress.mjs';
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
