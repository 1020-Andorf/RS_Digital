import {randomBytes} from "node:crypto";
import {writeFileSync,existsSync} from "node:fs";
const file=new URL("./pilot-secrets.local.json",import.meta.url),vars=new URL("./.dev.vars",import.meta.url);
if(existsSync(file)||existsSync(vars)){console.error("Zugangsdaten existieren bereits. Keine Datei überschrieben.");process.exit(1);}
const names=["SESSION_SECRET",...["1","2","3"].flatMap(n=>["CONTROL","MONITOR","BLE"].map(role=>"ROOM"+n+"_"+role))];
const values=Object.fromEntries(names.map(k=>[k,randomBytes(24).toString("hex")]));
writeFileSync(file,JSON.stringify(values,null,2)+"\n",{flag:"wx",mode:0o600});
writeFileSync(vars,Object.entries(values).map(([k,v])=>k+"="+v).join("\n")+"\n",{flag:"wx",mode:0o600});
console.log("Zugangsdaten lokal erzeugt. pilot-secrets.local.json nur privat öffnen; niemals committen oder teilen.");
