"use strict";
/* Non-blocking replacement for informational browser alert() messages.
   Destructive actions keep explicit confirmations. */
(()=>{
 let timeout;
 function notice(message){
   if(!document.body)return;
   let node=document.getElementById('vitasimGlobalNotice');
   if(!node){node=document.createElement('div');node.id='vitasimGlobalNotice';node.setAttribute('role','status');node.setAttribute('aria-live','polite');Object.assign(node.style,{position:'fixed',right:'16px',bottom:'20px',zIndex:'25000',maxWidth:'min(460px,calc(100vw - 32px))',background:'#103b59',color:'#fff',borderRadius:'12px',boxShadow:'0 12px 35px #0005',padding:'14px 18px',font:'700 14px Inter,Arial,sans-serif',whiteSpace:'pre-wrap',cursor:'pointer'});node.addEventListener('click',()=>node.remove());document.body.appendChild(node)}
   node.textContent=String(message||'Hinweis');node.hidden=false;clearTimeout(timeout);timeout=setTimeout(()=>{node.hidden=true},6500);
 }
 window.VitaSimNotice=notice;
 window.alert=(message)=>notice(message);
})();
