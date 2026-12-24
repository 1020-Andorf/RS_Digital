// One secondary tab per session/station. Open synchronously from the click
// before the API await so browsers do not mistake it for an unsolicited popup.
export function createExamTabs(win,onComplete){
 const tabs=new Map(),key=(sessionId,station)=>sessionId+":"+station;
 const isExamId=id=>typeof id==="string"&&/^[a-f0-9-]{36}$/.test(id);
 function receive(e){
  const d=e.data;
  if(e.origin!==win.location.origin||d?.type!=="rs-exam-collected"||typeof d.sessionId!=="string"||![1,2].includes(d.station)||!isExamId(d.examId))return;
  const k=key(d.sessionId,d.station),record=tabs.get(k);
  if(record){if(record.tab!==e.source||record.examId!==d.examId)return;}
  else{
   // The main tab may have been reloaded; trust only its own same-origin child.
   try{if(e.source?.opener!==win)return;}catch{return;}
  }
  tabs.delete(k);onComplete(d);
 }
 win.addEventListener("message",receive);
 return {async open(sessionId,station,start){
  if(![1,2].includes(station))throw Error("Ungültige Prüfungsstation.");
  const k=key(sessionId,station),existing=tabs.get(k);
  if(existing&&!existing.tab.closed){try{existing.tab.focus();}catch{}return;}
  const child=win.open("about:blank","_blank");
  if(!child)throw Error("Der Browser konnte den Szenario-Tab nicht öffnen. Bitte neue Tabs für diese Website erlauben und erneut starten.");
  const record={tab:child,examId:null};tabs.set(k,record);
  try{
   child.document.title="VitaSim · Szenario wird geöffnet";
   if(child.document.body)child.document.body.textContent="Szenario wird vorbereitet …";
   const result=await start();
   const target=new URL(result.url,win.location.origin);
   if(target.origin!==win.location.origin||target.pathname!=="/training/remote.html"||target.searchParams.get("session")!==sessionId||target.searchParams.get("room")!==String(station)||!isExamId(target.searchParams.get("exam")))throw Error("Ungültige Szenario-Adresse.");
   record.examId=target.searchParams.get("exam");target.searchParams.set("examTab","1");
   if(child.closed)throw Error("Szenario-Tab geschlossen. Über „Szenario fortsetzen“ erneut öffnen.");
   child.location.replace(target.href);try{child.focus();}catch{}
  }catch(error){if(tabs.get(k)===record)tabs.delete(k);try{if(!child.closed)child.close();}catch{}throw error;}
 }};
}
