// Event-driven recording: only changes to vital trajectories create storage entries.
const copy=structuredClone;
export const MAX_HISTORY=600;
export function recordHistory(s){
 if(s.startedAt===null)return;
 s.vitalHistory??=[];
 const h=s.vitalHistory,last=h.at(-1),entry={t:s.elapsedMs,values:copy(s.values),transitions:copy(s.transitions)};
 if(last&&JSON.stringify(last.values)===JSON.stringify(entry.values)&&JSON.stringify(last.transitions)===JSON.stringify(entry.transitions))return;
 if(h.length>=MAX_HISTORY){s.historyTruncated=true;return;}
 h.push(entry);
}
