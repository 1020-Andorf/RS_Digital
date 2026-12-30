(()=>{"use strict";
 const room=new URLSearchParams(location.search).get("room");
 const valid=/^(?:[3-9]|[1-9]\d{1,3})(?:\/b)?$/.test(room);
 async function api(endpoint,data){
  if(!valid)throw Error("Trainingsraum fehlt. Bitte zuerst als Ausbilder anmelden.");
  const r=await fetch("/api/room/"+room+"/"+endpoint,{method:data===undefined?"GET":"POST",headers:data===undefined?{}:{"Content-Type":"application/json"},body:data===undefined?undefined:JSON.stringify(data),cache:"no-store",...(typeof AbortSignal!=="undefined"&&AbortSignal.timeout?{signal:AbortSignal.timeout(8000)}:{})});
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
 const deviceStatus=document.getElementById?.("cloudDeviceStatus");
 if(valid&&deviceStatus){
  let pendingStatus=false;
  async function refreshDeviceStatus(){if(pendingStatus)return;pendingStatus=true;try{
   const d=await api("room-status");const full="Steuerung "+(d.controller?1:0)+" · Beobachter "+d.observers+" · Monitor "+d.monitors+" · BLE-Connector "+d.ble;
   const compact=[d.observers?"Beob. "+d.observers:"",d.monitors?"TV "+d.monitors:"",d.ble?"BLE "+d.ble:""].filter(Boolean).join(" · ")||"Keine Zusatzgeräte";
   if(window.VitaUX)window.VitaUX.deviceStatus(deviceStatus,d);else deviceStatus.textContent=compact;deviceStatus.dataset.compact=compact;
   deviceStatus.title=full+" · "+new Date(d.checkedAt).toLocaleTimeString("de-AT");deviceStatus.dataset.connection="ok";
  }catch{if(window.VitaUX)window.VitaUX.deviceStatus(deviceStatus,null);else deviceStatus.textContent="Gerätestatus nicht verfügbar";deviceStatus.dataset.connection="lost";deviceStatus.dataset.compact="Geräte offline";}finally{pendingStatus=false;}}
  refreshDeviceStatus();setInterval(refreshDeviceStatus,10000);
 }
 async function planDrafts(){
  const response=await fetch("/api/platform/workspace/plans",{cache:"no-store"});
  if(!response.ok)throw Error("Pläne konnten nicht geladen werden.");
  return response.json();
 }
 let displayName="";
 try{displayName=sessionStorage.getItem("room-name:"+room?.split("/")[0])||"";}catch{}
 window.VitaCloud={planDrafts,presence,access:()=>access,room,roomName:(displayName||(room?.split("/")[0]==="3"?"OST Übungsraum":"Übungsraum "+room?.split("/")[0]))+(room?.endsWith("/b")?" · Patient B":""),api,go,home,authorize,editorAllowed};
 if(valid)document.querySelectorAll?.('a[href="/"]:not(.rs-platform-nav a)').forEach(a=>a.href="/vitasim/?room="+room+"&resume=control");
})();
