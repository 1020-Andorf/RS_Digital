import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
test('Website-Dialoge: Bestätigen, Abbrechen und Eingaben lösen erst ihre tatsächliche Auswahl aus',async()=>{
 const dialogs=[];
 const doc={head:null,body:null,activeElement:null};
 class E{
  constructor(tag){this.tag=tag;this.children=[];this.handlers={};this.isConnected=true;}
  append(...children){this.children.push(...children);}
  setAttribute(){}
  addEventListener(name,fn){this.handlers[name]=fn;}
  focus(){doc.activeElement=this;}
  select(){}
  showModal(){dialogs.push(this);}
  close(){this.handlers.close?.();}
  remove(){this.isConnected=false;}
 }
 doc.head=new E('head');doc.body=new E('body');doc.createElement=tag=>new E(tag);
 const context={window:{},document:doc};vm.runInNewContext(readFileSync(new URL('../../wissen/rs-dialog.js',import.meta.url),'utf8'),context);
 const api=context.window.RSDialog;
 const first=api.choice('Löschen?');await Promise.resolve();
 assert.equal(dialogs.length,1);const [form]=dialogs[0].children;
 const actions=form.children.at(-1);actions.children[0].onclick();assert.equal(await first,false);
 const second=api.choice('Löschen?');await Promise.resolve();await Promise.resolve();
 dialogs[1].children[0].onsubmit({preventDefault(){}});assert.equal(await second,true);
 const third=api.ask('PIN','',{password:true});await Promise.resolve();await Promise.resolve();
 const f=dialogs[2].children[0],input=f.children[2];assert.equal(input.type,'password');input.value='1234';f.onsubmit({preventDefault(){}});assert.equal(await third,'1234');
 const fourth=api.ask('Name');await Promise.resolve();await Promise.resolve();dialogs[3].children[0].children.at(-1).children[0].onclick();assert.equal(await fourth,null);
});
