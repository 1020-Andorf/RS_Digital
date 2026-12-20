"use strict";
const $=id=>document.getElementById(id);
(async()=>{
 try{
  const r=await fetch("/account-status",{cache:"no-store"});
  if(!r.ok)throw Error("Kontostatus momentan nicht verfügbar.");
  const m=await r.json();
  $("pruefung").hidden=!m.permissions.pruefung;
  $("account").textContent=m.loggedIn?m.name:"";
  $("loginLink").hidden=m.loggedIn;
  $("logoutLink").hidden=!m.loggedIn;
 }catch(e){$("status").textContent=e.message;$("status").hidden=false;}
})();
