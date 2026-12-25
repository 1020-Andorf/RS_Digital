"use strict";
(async()=>{
 try{
  const r=await fetch("/account-status",{cache:"no-store"});
  if(!r.ok)throw Error("Kontostatus momentan nicht verfügbar.");
  const m=await r.json();
  for(const a of document.querySelectorAll("[data-rs-editor]"))a.hidden=!(m.permissions.admin||m.permissions.redaktion);
  for(const a of document.querySelectorAll("[data-rs-admin]"))a.hidden=!m.permissions.admin;
  for(const a of document.querySelectorAll("[data-rs-exam]"))a.hidden=!m.permissions.pruefung;
  for(const a of document.querySelectorAll("[data-rs-login]"))a.hidden=m.loggedIn;
  for(const a of document.querySelectorAll("[data-rs-logout]"))a.hidden=!m.loggedIn;
  for(const a of document.querySelectorAll("[data-rs-account]")){a.textContent=m.loggedIn?m.name:"";a.hidden=!m.loggedIn;}
 }catch(e){const status=document.querySelector(".portal-shell #status");if(status){status.textContent=e.message;status.hidden=false;}}
})();
