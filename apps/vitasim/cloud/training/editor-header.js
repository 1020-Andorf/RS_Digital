// Loaded after the cloud adapter, before its asynchronous case request completes.
(()=>{
 const title=document.getElementById("editorCaseTitle");
 const field=document.getElementById("presetName");
 const toggle=document.getElementById("templateToggle");
 const panel=document.getElementById("caseTemplates");
 const status=document.getElementById("status");
 function syncTitle(){
  const name=field.value.trim();
  const existing=Boolean(document.getElementById("presetId").value);
  title.textContent=name||(existing?"Fall bearbeiten":"Neuer Fall");
  if((name||existing)&&status.textContent==="Neuer Fall angelegt.")status.textContent="";
 }
 function templates(open){
  panel.hidden=!open;
  toggle.setAttribute("aria-expanded",String(open));
 }
 toggle.onclick=()=>templates(panel.hidden);
 field.addEventListener("input",syncTitle);
 // Programmatic imports and draft restoration do not dispatch an input event.
 const load=fillPreset;
 fillPreset=function(...args){
  const result=load.apply(this,args);
  syncTitle();
  if(panel.hidden===false){
   templates(false);
   toggle.focus();
  }
  return result;
 };
 const restore=restoreDraft;
 restoreDraft=function(...args){
  const result=restore.apply(this,args);
  syncTitle();
  return result;
 };
 if(!params.get("id"))syncTitle();
})();
