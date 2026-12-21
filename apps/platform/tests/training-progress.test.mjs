import test from 'node:test';
import assert from 'node:assert/strict';
import {checkpointDate,relativeLabel,timeline,validateCourses,examplePoints,localToday} from '../../wissen/training-progress.mjs';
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
