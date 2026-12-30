"use strict";
(()=>{
 const $=id=>document.getElementById(id);
 const el=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;};
 let users=[],me=null,busy=false;
 const status=(message,type="")=>{$("status").className=type;$("status").textContent=message;};
 async function api(path,method="GET",body){
  const res=await fetch(path,{method,cache:"no-store",credentials:"same-origin",headers:body===undefined?{}:{"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body)});
  const data=await res.json().catch(()=>({}));
  if(!res.ok)throw Error(data.error||("Anfrage fehlgeschlagen (HTTP "+res.status+")"));
  return data;
 }
 function action(label,fn,disabled=false,cls=""){
  const b=el("button",cls,label);b.type="button";b.disabled=busy||disabled;b.onclick=fn;return b;
 }
 function render(){
  const q=$("search").value.trim().toLocaleLowerCase("de-AT"),filter=$("filter").value;
  const filtered=users.filter(u=>(!q||[u.display_name,u.email,u.initials].join(" ").toLocaleLowerCase("de-AT").includes(q))&&(filter==="all"||filter==="active"&&u.active||filter==="inactive"&&!u.active||filter==="admin"&&u.role==="admin"));
  $("userCount").textContent=filtered.length+" von "+users.length;
  const list=$("users");list.replaceChildren();
  if(!filtered.length){list.append(el("p","hint","Keine passenden Benutzer vorhanden."));return;}
  for(const u of filtered){
   const own=u.id===me?.id,isAdmin=u.role==="admin";
   const row=el("article","user"),top=el("div","user-top"),info=el("div","user-info"),badges=el("div","badges");
   info.append(el("strong","",u.display_name),el("small","",u.email+" · Kürzel: "+u.initials));
   badges.append(el("span","badge",isAdmin?"Administrator":"Standardbenutzer"),el("span","badge "+(u.active?"active":"inactive"),u.active?"Aktiv":"Gesperrt"));
   if(u.pruefung||isAdmin)badges.append(el("span","badge","Prüfung"));
   if(u.redaktion)badges.append(el("span","badge","Bearbeitung"));
   if(own)badges.append(el("span","badge","Eigenes Konto"));
   top.append(el("span","avatar",u.initials),info,badges);
   const actions=el("div","actions");
   actions.append(action("Kürzel ändern",()=>manage(u,"initials")),action("Berechtigungen",()=>manage(u,"permissions")));
   if(!own){
    actions.append(action(u.active?"Sperren":"Aktivieren",()=>manage(u,"active"),false,u.active?"danger":""));
    if(u.active)actions.append(action(isAdmin?"Adminrechte entziehen":"Adminrechte vergeben",()=>manage(u,"permanent-admin")));
    actions.append(action("Löschen",()=>manage(u,"delete"),false,"danger"));
   }
   row.append(top,actions);list.append(row);
  }
 }
 async function refresh(){
  users=(await api("/api/users")).users;render();
 }
 function locked(value){
  busy=value;$("createUser").querySelector("button").disabled=value;render();
 }
 async function mutate(path,method,body,success,after){
  if(busy)return;locked(true);status("Änderung wird gespeichert …");
  try{
   await api(path,method,body);
   after?.();
   try{await refresh();status(success,"success");}
   catch(e){status(success+" Liste konnte nicht aktualisiert werden: "+e.message+" Bitte Seite neu laden.","error");}
  }catch(e){status(e.message,"error");}
  finally{locked(false);}
 }
 function dialog({title,description,label="Bestätigen",danger=false,initials=null,permissions=null}){
  const d=$("actionDialog"),input=$("initials"),button=$("actionConfirm");
  $("actionTitle").textContent=title;$("actionDescription").textContent=description;
  $("initialsLabel").hidden=initials===null;input.required=initials!==null;input.value=initials??"";
  $("permissionFields").hidden=permissions===null;
  $("permissionExam").checked=!!permissions?.pruefung||permissions?.role==="admin";
  $("permissionExam").disabled=permissions?.role==="admin";
  $("permissionEdit").checked=!!permissions?.redaktion;
  button.textContent=label;button.className=danger?"danger":"primary";
  d.returnValue="cancel";
  return new Promise(resolve=>{
   d.addEventListener("close",()=>resolve(d.returnValue==="confirm"?{initials:input.value.trim(),pruefung:$("permissionExam").checked,redaktion:$("permissionEdit").checked}:null),{once:true});
   d.showModal();
  });
 }
 async function manage(u,kind){
  if(busy||$("actionDialog").open)return;
  const path="/api/users/"+encodeURIComponent(u.id)+"/"+kind,who=u.display_name+" ("+u.email+")";
  if(kind==="initials"){
   const answer=await dialog({title:"Kürzel ändern",description:who,initials:u.initials,label:"Speichern"});
   if(answer)await mutate(path,"PUT",{initials:answer.initials},"Kürzel geändert.");
  }else if(kind==="permissions"){
   const answer=await dialog({title:"Plattformrechte ändern",description:who,permissions:u,label:"Speichern"});
   if(answer)await mutate(path,"PUT",{pruefung:answer.pruefung,redaktion:answer.redaktion},"Berechtigungen gespeichert.");
  }else if(kind==="active"){
   const active=!u.active;
   const answer=await dialog({title:active?"Benutzer aktivieren":"Benutzer sperren",description:who+"\n"+(active?"Das Konto wird mit den gespeicherten Plattformrechten wieder aktiviert. Eine Cloudflare-Freigabe ist weiterhin notwendig.":"Persönlicher Prüfungs- und Bearbeitungszugang werden gesperrt. Der allgemeine Raumcode bleibt unabhängig."),label:active?"Aktivieren":"Sperren",danger:!active});
   if(answer)await mutate(path,"PUT",{active},active?"Benutzer aktiviert.":"Konto gesperrt.");
  }else if(kind==="permanent-admin"){
   const enabled=u.role!=="admin";
   const answer=await dialog({title:enabled?"Dauerhafte Adminrechte vergeben":"Adminrechte entziehen",description:who+"\n"+(enabled?"Diese Person erhält globale Verwaltungsrechte für alle Prüfungstermine und die Benutzerverwaltung. E-Mail-Adresse vorher prüfen.":"Die globale Administratorberechtigung wird entzogen. Bestehende terminbezogene Zuteilungen bleiben erhalten."),label:enabled?"Adminrechte vergeben":"Adminrechte entziehen",danger:true});
   if(answer)await mutate(path,"PUT",{enabled,confirm:enabled?"ADMIN FREIGEBEN":"ADMIN ENTZIEHEN"},enabled?"Administratorrechte vergeben.":"Administratorrechte entzogen.");
  }else if(kind==="delete"){
   const answer=await dialog({title:"Benutzer dauerhaft entfernen",description:who+"\nDas Konto wird gesperrt und anonymisiert. Prüfungs- und Bearbeitungszugang entfallen; historische Prüfungs- und Auditdaten bleiben erhalten. Cloudflare-Freigabe separat entfernen.",label:"Benutzer entfernen",danger:true});
   if(answer)await mutate(path,"DELETE",{confirm:"BENUTZER LÖSCHEN"},"Prüfungskonto entfernt. Cloudflare-Freigabe separat prüfen.");
  }
 }
 $("createUser").addEventListener("submit",async e=>{
  e.preventDefault();const form=e.currentTarget,fields=new FormData(form);
  const data={email:String(fields.get("email")).trim().toLowerCase(),display_name:String(fields.get("display_name")).trim(),initials:String(fields.get("initials")).trim(),pruefung:fields.has("pruefung"),redaktion:fields.has("redaktion")};
  if(!data.initials||data.display_name.length<2){status("Bitte Name und Kürzel vollständig eintragen.","error");return;}
  await mutate("/api/users","POST",data,"Benutzer angelegt. Jetzt die E-Mail-Adresse manuell in Cloudflare Access freigeben.",()=>form.reset());
 });
 $("search").oninput=render;$("filter").onchange=render;
 (async()=>{
  try{
   me=(await api("/api/me")).user;
   if(me?.role!=="admin")throw Error("Administratorberechtigung erforderlich");
   const toggle=$("showUsers");
   $("adminMenu").hidden=false;status("");
   let loaded=false;
   function switchPanel(current){
    const opening=current.getAttribute("aria-expanded")!=="true";
    for(const button of $("adminMenu").querySelectorAll("button[aria-controls]")){
     const active=button===current&&opening;
     $(button.getAttribute("aria-controls")).hidden=!active;
     button.setAttribute("aria-expanded",String(active));
    }
   }
   toggle.onclick=async()=>{
    if(!loaded){
     toggle.disabled=true;status("Benutzer werden geladen …");
     try{await refresh();loaded=true;status("");}
     catch(error){status(error.message,"error");return;}
     finally{toggle.disabled=false;}
    }
    switchPanel(toggle);
   };
   for(const button of document.querySelectorAll("#adminMenu [data-page]")){
    const area=$(button.getAttribute("aria-controls"));
    button.onclick=async()=>{
     if(!area.dataset.loaded){
      button.disabled=true;
      try{
       const page=button.dataset.page;
       const res=await fetch(page+".html",{cache:"no-store"});
       if(!res.ok)throw Error("Bereich konnte nicht geladen werden.");
       const main=new DOMParser().parseFromString(await res.text(),"text/html").querySelector("main");
       if(!main?.querySelector("#status"))throw Error("Keine Berechtigung oder Sitzung abgelaufen.");
       main.querySelector("header")?.remove();
       main.querySelector("#status").id=area.id+"Status";
       area.replaceChildren(...main.children);
       const script=document.createElement("script");script.src=page+".js";
       await new Promise((ok,fail)=>{script.onload=ok;script.onerror=()=>fail(Error("Laden fehlgeschlagen"));area.append(script)});
       area.dataset.loaded="true";
      }catch(error){area.replaceChildren();status(error.message,"error");return;}
      finally{button.disabled=false;}
     }
     switchPanel(button);
    };
   }
   await toggle.onclick();
  }catch(e){status(e.message,"error");}
 })();
})();
