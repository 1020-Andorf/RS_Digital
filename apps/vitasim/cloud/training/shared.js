(()=>{"use strict";
 const room=new URLSearchParams(location.search).get("room");
 const valid=room==="3";
 async function api(endpoint,data){
  if(!valid)throw Error("Trainingsraum fehlt. Bitte zuerst als Ausbilder anmelden.");
  const r=await fetch("/api/room/"+room+"/"+endpoint,{method:data===undefined?"GET":"POST",headers:data===undefined?{}:{"Content-Type":"application/json"},body:data===undefined?undefined:JSON.stringify(data),cache:"no-store"});
  const result=await r.json();if(!r.ok)throw Object.assign(Error(result.error||"HTTP "+r.status),{status:r.status});return result;
 }
 function go(path,params={}){location.href="/training/"+path+"?"+new URLSearchParams({room,...params});}
 const home=()=>location.href="/vitasim/?room="+encodeURIComponent(room)+"&resume=control";
 async function editorAllowed(){try{const r=await fetch("/api/platform/me",{cache:"no-store"});return r.ok&&(await r.json()).permissions?.redaktion===true;}catch{return false;}}
 async function authorize(){await api("cases");return true;}
 let access=null,pending=null;
 function presence(){
  if(!pending)pending=api("presence",{}).then(a=>{access=a;window.dispatchEvent(new CustomEvent("vitasim-presence",{detail:a}));return a;}).finally(()=>pending=null);
  return pending;
 }
 // Only active instructor pages renew a lease; leaving for another platform area
 // automatically frees it after 35 seconds. Navigation within a room retains it.
 if(valid){setInterval(()=>presence().catch(()=>{}),8000);addEventListener("pageshow",()=>presence().catch(()=>{}));}
 window.VitaCloud={presence,access:()=>access,room,roomName:"OST Übungsraum",api,go,home,authorize,editorAllowed};
 if(valid)document.querySelectorAll?.('a[href="/"]:not(.rs-platform-nav a)').forEach(a=>a.href="/vitasim/?room="+room+"&resume=control");
})();
