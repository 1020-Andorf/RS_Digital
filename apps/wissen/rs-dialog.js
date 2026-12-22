/* Shared in-page notices, confirmations and input dialogs. No browser dialogs. */
(()=>{
 if(window.RSDialog)return;
 let queue=Promise.resolve(),timer;
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;};
 const sheet=el('style');
 sheet.textContent=`
 .rs-dialog{box-sizing:border-box;width:min(460px,calc(100% - 32px));max-height:85vh;overflow:auto;border:1px solid #c8d6dd;border-radius:16px;padding:24px;color:#143247;background:#fff;box-shadow:0 20px 70px #102f4655;font:inherit}
 .rs-dialog::backdrop{background:#102e47a0} .rs-dialog h2{font-size:21px;margin:0 0 12px;color:#143247}
 .rs-dialog p{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.55;margin:0 0 18px;font-size:15px}
 .rs-dialog input{width:100%;box-sizing:border-box;padding:12px;border:1px solid #b6c8d2;border-radius:8px;margin-bottom:16px;color:#143247;background:#fff;font:inherit}
 .rs-dialog-actions{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}
 .rs-dialog button,.rs-site-notice button{border:1px solid #b7cbd4;background:#f4f8fa;color:#143247;border-radius:9px;padding:10px 15px;font:inherit;font-weight:650;cursor:pointer}
 .rs-dialog button[type=submit]{background:#216781;border-color:#216781;color:white}
 .rs-site-notice{display:flex;align-items:flex-start;gap:12px;position:fixed;right:16px;bottom:20px;z-index:2147483647;max-width:min(460px,calc(100vw - 32px));background:#143247;color:#fff;border-radius:12px;box-shadow:0 10px 30px #0004;padding:14px 16px;font:inherit;white-space:pre-wrap;overflow-wrap:anywhere}
 .rs-site-notice button{padding:3px 8px;background:transparent;color:inherit;border-color:#ffffff60}
 `;
 document.head.append(sheet);
 function open(kind,message,initial='',options={}){
  return new Promise(resolve=>{
   const focus=document.activeElement,dialog=el('dialog','','rs-dialog'),form=el('form');
   const title=el('h2',kind==='ask'?'Eingabe':'Bestätigen');title.id='rs-dialog-title';dialog.setAttribute('aria-labelledby',title.id);
   const desc=el('p',String(message));desc.id='rs-dialog-desc';dialog.setAttribute('aria-describedby',desc.id);
   form.append(title,desc);
   let input;if(kind==='ask'){input=el('input');input.type=options.password?'password':'text';input.value=String(initial??'');input.setAttribute('aria-label',String(message));form.append(input);}
   const actions=el('div','','rs-dialog-actions'),cancel=el('button','Abbrechen'),ok=el('button',kind==='ask'?'Übernehmen':'Bestätigen');
   cancel.type='button';ok.type='submit';actions.append(cancel,ok);form.append(actions);dialog.append(form);document.body.append(dialog);
   let value=kind==='ask'?null:false;
   form.onsubmit=e=>{e.preventDefault();value=kind==='ask'?input.value:true;dialog.close();};
   cancel.onclick=()=>dialog.close();
   dialog.addEventListener('close',()=>{dialog.remove();if(focus?.isConnected)focus.focus({preventScroll:true});resolve(value);},{once:true});
   dialog.showModal();if(input){input.focus();input.select();}else cancel.focus();
  });
 }
 function enqueue(...args){const result=queue.then(()=>open(...args));queue=result.catch(()=>{});return result;}
 function notice(message){
  const host=[...document.querySelectorAll('dialog[open]')].at(-1)||document.body;
  document.querySelector('.rs-site-notice')?.remove();
  const box=el('div','','rs-site-notice'),text=el('span',String(message??'Hinweis')),close=el('button','×');
  box.setAttribute('role','status');close.type='button';close.setAttribute('aria-label','Meldung schließen');close.onclick=()=>box.remove();box.append(text,close);host.append(box);
  clearTimeout(timer);timer=setTimeout(()=>box.remove(),8000);
 }
 window.RSDialog=Object.freeze({choice:message=>enqueue('choice',message),ask:(message,initial,options)=>enqueue('ask',message,initial,options),notice});
})();
