import engine from "../../app/server/services/simulation-engine.js";
const {curveFactor}=engine;
const MAX_EXECUTIONS=250;
const conditions=t=>Array.isArray(t.conditions)&&t.conditions.length?t.conditions:t.condition?[t.condition]:[];
const rules=s=>(s.caseDefinition?.autoTriggers||[]).filter(t=>t&&t.enabled!==false&&typeof t.id==="string"&&t.id.length<=80&&conditions(t).length>0).slice(0,50);
const own=(o,k)=>Object.hasOwn(o,k);
function ensure(s){
 s.automation??={pending:{},latched:{},count:0};
 s.firedTriggers??=[];
 return s.automation;
}
function compare(a,op,b){
 if(!Number.isFinite(a)||!Number.isFinite(b))return false;
 return op==="lt"?a<b:op==="lte"?a<=b:op==="gt"?a>b:op==="gte"?a>=b:op==="eq"?Math.abs(a-b)<0.05:false;
}
function met(s,c){
 if(!c)return false;
 if(c.type==="time")return s.elapsedMs>=Number(c.seconds)*1000;
 if(c.type==="vital")return compare(s.values[c.vital],c.op,Number(c.value));
 if(c.type==="measure")return s.documentation.some(d=>d.type==="measure"&&(d.id===c.measure||d.label===c.measure||s.measureCatalog?.measures?.some(m=>m.id===d.id&&m.aliases?.includes(c.measure))));
 if(c.type==="event")return s.documentation.some(d=>d.type==="event"&&d.action===c.event);
 return false;
}
function matches(s,t){const cs=conditions(t);return t.logic==="or"?cs.some(c=>met(s,c)):cs.every(c=>met(s,c));}
function key(t){return "rule:"+t.id;}
function log(s,label,comment){if(s.documentation.length<500)s.documentation.push({at:s.at,elapsedMs:s.elapsedMs,type:"event",label,comment:String(comment||"").slice(0,220)});}
export function evaluate(s,fire){
 if(s.phase!=="running")return false;
 const a=ensure(s),rs=rules(s);if(!rs.length)return false;
 let changed=false;
 // A bounded fixed point handles cascades without spinning on recurring conditions.
 for(let round=0;round<=rs.length;round++){
  let again=false;
  for(const t of rs){
   const k=key(t),once=t.once!==false,m=matches(s,t);
   // Repeating rules re-arm only after their condition goes false.
   if(!m&&a.latched[k]){delete a.latched[k];changed=true;}
   if(a.count>=MAX_EXECUTIONS)continue;
   if(!own(a.pending,k)&&m&&!a.latched[k]&&!(once&&s.firedTriggers.includes(t.id))){
    a.latched[k]=true;a.pending[k]=s.elapsedMs+Math.max(0,Math.min(600,Number(t.delaySec)||0))*1000;
    changed=true;
   }
   if(!own(a.pending,k)||a.pending[k]>s.elapsedMs)continue;
   delete a.pending[k];if(m)a.latched[k]=true;a.count++;changed=true;again=true;
   if(once&&!s.firedTriggers.includes(t.id))s.firedTriggers.push(t.id);
   try{
    if(t.action?.event)fire(s,t.action.event,"Automatik: "+(t.name||t.title||t.id),s.at);
    if(t.action?.note)log(s,"Automatik",t.action.note);
   }catch(e){if(s.documentation.length<500)s.documentation.push({at:s.at,elapsedMs:s.elapsedMs,type:"warning",label:"Automatik nicht ausgeführt",comment:String(e.message).slice(0,200)});}
  }
  if(!again)break;
 }
 return changed;
}
// Find the first future millisecond where a monotonic curve crosses a boundary.
function crossing(t,threshold,strict){
 const remaining=Math.ceil(t.durationMs-t.elapsedMs);if(remaining<=0)return Infinity;
 const value=dt=>t.start+(t.target-t.start)*curveFactor(Math.min(1,(t.elapsedMs+dt)/t.durationMs),t.curve);
 const side=dt=>strict?value(dt)>threshold:value(dt)>=threshold;
 const start=side(0);if(side(remaining)===start)return Infinity;
 let lo=1,hi=remaining;
 while(lo<hi){const mid=Math.floor((lo+hi)/2);if(side(mid)===start)lo=mid+1;else hi=mid;}
 return lo;
}
export function nextAutomationAt(s,limitMs){
 if(s.phase!=="running"&&s.phase!=="paused")return null;
 const deadline=s.startedAt+limitMs;
 if(s.phase==="paused")return deadline;
 let dt=Infinity;
 const a=s.automation||{pending:{},latched:{},count:0};
 for(const t of rules(s)){
  if(a.count>=MAX_EXECUTIONS)break;
  const k=key(t);
  if(own(a.pending,k))dt=Math.min(dt,Math.max(1,Math.ceil(a.pending[k]-s.elapsedMs)));
  if(t.once!==false&&s.firedTriggers.includes(t.id))continue;
  for(const c of conditions(t)){
   if(!c)continue;
   if(c.type==="time"&&Number(c.seconds)*1000>s.elapsedMs)dt=Math.min(dt,Math.ceil(Number(c.seconds)*1000-s.elapsedMs));
   if(c.type==="vital"&&s.transitions[c.vital]){
    const tr=s.transitions[c.vital],v=Number(c.value);if(!Number.isFinite(v))continue;
    if(c.op==="eq"){dt=Math.min(dt,crossing(tr,v-0.05,true),crossing(tr,v+0.05,false));}
    else dt=Math.min(dt,crossing(tr,v,c.op==="gt"||c.op==="lte"));
   }
  }
 }
 return Math.min(deadline,s.at+dt);
}
