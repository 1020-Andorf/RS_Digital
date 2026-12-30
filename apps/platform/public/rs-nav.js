"use strict";
// Measure wrapped navigation and editor headers so sticky controls never overlap.
(()=>{
 const nav=document.querySelector(".rs-platform-nav");
 if(!nav)return;
 // Keep the live exam title and refresh status in a single responsive row.
 const examTitle=document.querySelector("body[data-rs-exam-page] .exam-legacy-header #context");
 const examActions=document.querySelector("#workspace .top-actions");
 if(examTitle&&examActions){
  examTitle.setAttribute("role","heading");
  examTitle.setAttribute("aria-level","1");
  examActions.prepend(examTitle);
 }
 const brand=nav.querySelector(".rs-nav-brand");
 if(brand){
  const shortcuts=document.createElement("div");
  shortcuts.className="rs-shortcuts";
  const icon=path=>'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>';
  shortcuts.innerHTML='<button type="button" aria-label="Zurück" title="Zurück">'+icon("M20 12H4m7-7-7 7 7 7")+'</button><a href="/" aria-label="Startseite" title="Startseite">'+icon("M3 10L12 3L21 10V21H15V14H9V21H3Z")+'</a>';
  const back=shortcuts.firstElementChild;
  back.disabled=location.pathname==="/"||location.pathname==="/index.html";
  back.onclick=()=>{
   const control=document.querySelector("#backToLibrary,.ac-back,.admin-heading a.back,.workspace:not([hidden]) .top-actions #back,#workspace:not([hidden]) .top-actions #back");
   if(control)return control.click();
   if(document.referrer&&new URL(document.referrer).origin===location.origin&&history.length>1)return history.back();
   location.assign("/");
  };
  brand.before(shortcuts);
  document.body.classList.add("rs-has-shortcuts");
 }
 const root=document.documentElement, toggle=nav.querySelector("[data-rs-account-toggle]"),menu=nav.querySelector(".rs-account-menu");
 function setOpen(open,focus=false){
  if(!toggle||!menu)return;
  toggle.setAttribute("aria-expanded",String(open));menu.classList.toggle("is-open",open);
  if(focus)toggle.focus();
 }
 toggle?.addEventListener("click",()=>setOpen(toggle.getAttribute("aria-expanded")!=="true"));
 document.addEventListener("click",e=>{if(!nav.querySelector(".rs-nav-account")?.contains(e.target))setOpen(false);});
 document.addEventListener("keydown",e=>{if(e.key==="Escape"&&toggle?.getAttribute("aria-expanded")==="true")setOpen(false,true);});
 const mobile=window.matchMedia?.("(max-width:1180px), (max-width:1366px) and (any-pointer:coarse)");mobile?.addEventListener?.("change",()=>setOpen(false));
 let observer,resizeHandler;
 const observe=()=>{
  observer?.disconnect();if(resizeHandler)window.removeEventListener("resize",resizeHandler);
  const header=document.querySelector(".ux-editor-shell .offline-head"), section=document.querySelector(".ux-editor-nav");
  const update=()=>{
   root.style.setProperty("--rs-nav-height",Math.ceil(nav.getBoundingClientRect().height)+"px");
   root.style.setProperty("--rs-editor-head-height",Math.ceil(header?.getBoundingClientRect().height||0)+"px");
   // The desktop sidebar is absolute and spans the page, so measure only the mobile selector.
   root.style.setProperty("--rs-editor-selector-height",window.matchMedia("(max-width:900px)").matches?Math.ceil(section?.getBoundingClientRect().height||0)+"px":"0px");
  };
  if(typeof ResizeObserver!=="undefined"){observer=new ResizeObserver(update);observer.observe(nav);if(header)observer.observe(header);if(section)observer.observe(section);}
  resizeHandler=update;window.addEventListener("resize",update,{passive:true});update();
 };
 observe();
 // The editor adds its section bar after authorization; observe once it is inserted.
 if(document.querySelector(".offline-shell")&&typeof MutationObserver!=="undefined"){
  const mo=new MutationObserver(()=>{if(document.querySelector(".ux-editor-nav")){mo.disconnect();observe();}});
  mo.observe(document.querySelector(".offline-shell"),{childList:true});
 }
})();
(async()=>{
 try{
  const r=await fetch("/account-status",{cache:"no-store"});
  if(!r.ok)throw Error("Kontostatus momentan nicht verfügbar.");
  const m=await r.json();
  for(const a of document.querySelectorAll("[data-rs-editor]"))a.hidden=!(m.permissions.admin||m.permissions.redaktion);
  for(const a of document.querySelectorAll("[data-rs-admin]"))a.hidden=!m.permissions.admin;
  for(const a of document.querySelectorAll("[data-rs-exam]"))a.hidden=!m.permissions.pruefung;
  for(const a of document.querySelectorAll("[data-rs-login]"))a.hidden=m.loggedIn;
  for(const a of document.querySelectorAll("[data-rs-logout],[data-rs-account-toggle]"))a.hidden=!m.loggedIn;
  for(const a of document.querySelectorAll("[data-rs-account]")){a.textContent=m.loggedIn?m.name:"";a.hidden=!m.loggedIn;}
 }catch(e){const status=document.querySelector(".portal-shell #status");if(status){status.textContent=e.message;status.hidden=false;}}
})();

// Keep elapsed time visible once the full simulation header has scrolled away.
(()=>{
 const clock=document.querySelector(".rh #timer,.free-header-shell #freeTimer");
 const account=document.querySelector(".rs-nav-account");
 if(!clock||!account)return;
 const elapsed=document.createElement("span");
 elapsed.className="rs-elapsed";
 elapsed.hidden=true;
 account.before(elapsed);
 const sync=()=>{elapsed.textContent=clock.textContent;};
 sync();
 new MutationObserver(sync).observe(clock,{childList:true,subtree:true,characterData:true});
 new IntersectionObserver(([entry])=>{
   elapsed.hidden=!entry.boundingClientRect.width||entry.boundingClientRect.bottom>0;
 }).observe(clock);
})();

// Feedback is available from the central home page only.
(()=>{
 const dialog=document.getElementById("rs-report");
 if(!dialog)return;
 const form=dialog.querySelector("form"),status=form.querySelector("[role=status]");
 const send=form.querySelector("[type=submit]");
 document.getElementById("rs-report-open").onclick=()=>dialog.showModal();
 form.querySelector("[type=button]").onclick=()=>dialog.close();
 form.oninput=()=>{status.textContent="";};
 form.onsubmit=async event=>{
  event.preventDefault();
  if(send.disabled)return;
  const title=form.elements.namedItem("title").value.trim();
  const message=form.elements.namedItem("message").value.trim();
  if(title.length<3||message.length<10){status.textContent="Bitte Thema und Beschreibung ergänzen.";return;}
  send.disabled=true;
  status.textContent="Wird gesendet …";
  try{
   const response=await fetch("/api/wissen/feedback",{method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({title,message,href:location.origin+"/"})});
   if(!response.ok){status.textContent=response.status===429?"Bitte später erneut senden.":"Meldung konnte nicht gespeichert werden.";return;}
   form.reset();status.textContent="Danke, deine Meldung wurde gespeichert.";
  }catch{status.textContent="Verbindung fehlgeschlagen. Bitte erneut versuchen.";}
  finally{send.disabled=false;}
 };
})();
