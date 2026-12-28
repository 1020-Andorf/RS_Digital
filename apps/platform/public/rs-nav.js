"use strict";
// Measure wrapped navigation and editor headers so sticky controls never overlap.
(()=>{
 const nav=document.querySelector(".rs-platform-nav");
 if(!nav)return;
 const root=document.documentElement, toggle=nav.querySelector("[data-rs-account-toggle]"),menu=nav.querySelector(".rs-account-menu");
 function setOpen(open,focus=false){
  if(!toggle||!menu)return;
  toggle.setAttribute("aria-expanded",String(open));menu.classList.toggle("is-open",open);
  if(focus)toggle.focus();
 }
 toggle?.addEventListener("click",()=>setOpen(toggle.getAttribute("aria-expanded")!=="true"));
 document.addEventListener("click",e=>{if(!nav.querySelector(".rs-nav-account")?.contains(e.target))setOpen(false);});
 document.addEventListener("keydown",e=>{if(e.key==="Escape"&&toggle?.getAttribute("aria-expanded")==="true")setOpen(false,true);});
 const mobile=window.matchMedia?.("(max-width:1024px)");mobile?.addEventListener?.("change",()=>setOpen(false));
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
