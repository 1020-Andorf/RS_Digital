import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

for (const [file, names] of [
 ['../../pruefung/client/app.js', ['$','isAdmin','api','changeHomeTab','loadSessions','notice']]
]) test('Termin- und Katalogdialog: '+file, async()=>{
 const source=readFileSync(new URL(file,import.meta.url),'utf8');
 const start=source.indexOf('function setupHomeDialogs()');
 const end=source.indexOf('\nasync function ',start);
 assert.ok(start>=0&&end>start);
 const elements=new Map(), calls=[], messages=[];
 let admin=true, reject=false;
 function get(id){
  if(!elements.has(id))elements.set(id,{value:'',files:[],dataset:{},open:false,disabled:false,
   classList:{toggle(){}},querySelector(){return get(id+'-close')},querySelectorAll(){return []},
   addEventListener(){},showModal(){this.open=true},close(){this.open=false},reset(){}});
  return elements.get(id);
 }
 const ctx=Object.fromEntries(names.map((name,i)=>[name,[
  get,()=>admin,async(...args)=>{calls.push(args);if(reject)throw Error('Katalog geschützt');return {count:12}},
  tab=>messages.push(tab),async()=>messages.push('refresh'),msg=>messages.push(msg)
 ][i]]));
 vm.runInNewContext(source.slice(start,end)+';setupHomeDialogs();',ctx);
 admin=false;get('manageSessions').onclick();assert.equal(get('sessionDialog').open,false);
 admin=true;get('manageSessions').onclick();assert.equal(get('sessionDialog').open,true);
 get('newTitle').value='RS Test';get('newDate').value='2028-05-14';get('newVenue').value='RK';
 await get('createSession').onsubmit({preventDefault(){}});
 assert.equal(calls[0][0],'/api/sessions');assert.equal(calls[0][2].title,'RS Test');
 assert.equal(get('sessionDialog').open,false);assert.ok(messages.includes('refresh'));
 await get('manageCatalog').onclick();assert.equal(get('catalogDialog').open,true);
 assert.match(get('catalogStatus').textContent,/12 Fragen/);
 get('catalogFile').files=[{size:40,text:async()=>JSON.stringify({questions:[]})}];
 reject=true;await get('globalCatalog').onsubmit({preventDefault(){}});
 assert.equal(get('catalogDialog').open,true);assert.match(get('catalogStatus').textContent,/Katalog geschützt/);
 reject=false;await get('globalCatalog').onsubmit({preventDefault(){}});
 assert.match(get('catalogStatus').textContent,/12 Fragen importiert/);
});
