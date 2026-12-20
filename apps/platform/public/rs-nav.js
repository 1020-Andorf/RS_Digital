"use strict";
(async()=>{
 try{
  const r=await fetch("/account-status",{cache:"no-store"});
  if(!r.ok)return;
  const m=await r.json();
  for(const a of document.querySelectorAll("[data-rs-exam]"))a.hidden=!m.permissions.pruefung;
  for(const a of document.querySelectorAll("[data-rs-login]"))a.hidden=m.loggedIn;
  for(const a of document.querySelectorAll("[data-rs-logout]"))a.hidden=!m.loggedIn;
 }catch{}
})();
