/* Public room entry; authenticated users land immediately in the library. */
(()=>{
"use strict";
const $=id=>document.getElementById(id),params=new URLSearchParams(location.search);
let remembered="";try{remembered=sessionStorage.getItem("rs-vitasim-room")||"";}catch{}
let room=["1","2"].includes(params.get("room"))?params.get("room"):["1","2"].includes(remembered)?remembered:"1";
async function api(action,body){const r=await fetch("/api/room/"+room+"/"+action,{method:body===undefined?"GET":"POST",headers:body===undefined?{}:{"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body),cache:"no-store"});const data=await r.json();if(!r.ok)throw Error(data.error||"HTTP "+r.status);return data;}
function enter(s){
 if(s.audience!=="control")throw Error("Ausbilder-Zugang erforderlich");
 try{sessionStorage.setItem("rs-vitasim-room",room);}catch{}
 location.replace("/training/library.html?"+new URLSearchParams({room}));
}
$("room").value=room;
$("cloudLoginForm").onsubmit=async e=>{e.preventDefault();room=$("room").value;const btn=e.submitter;btn.disabled=true;$("loginMessage").textContent="";try{await api("login",{role:"control",code:$("code").value});$("code").value="";enter(await api("state"));}catch(e){$("loginMessage").textContent=e.message;}finally{btn.disabled=false;}};
if(params.get("login")!=="1"&&(params.get("resume")==="control"||remembered===room)){
 api("state").then(enter).catch(()=>{try{sessionStorage.removeItem("rs-vitasim-room");}catch{}});
}
})();
