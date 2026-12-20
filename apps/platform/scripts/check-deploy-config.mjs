import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {pathToFileURL} from "node:url";
const canonical=fileURLToPath(new URL("../wrangler.platform.local.jsonc",import.meta.url));
const assert=(ok,message)=>{if(!ok)throw new Error(message);};
export function checkConfig(c,{template=false}={}){
 assert(c.name==="rs-digital-platform","Falscher Ziel-Worker");
 assert(c.main==="src/index.mjs","Nur der zentrale Einstieg ist zulässig");
 assert(!c.services?.some(x=>x.binding==="VITASIM"||x.service==="rs-digital-vitasim-pilot"),"Altes VitaSim-Service-Binding");
 assert(c.durable_objects?.bindings?.some(x=>x.name==="ROOMS"&&x.class_name==="TrainingRoom"&&!x.script_name),"ROOMS muss lokal gebunden sein");
 const transfer=c.migrations?.find(x=>x.tag==="vitasim-transfer-1");
 assert(transfer?.transferred_classes?.some(x=>x.from==="TrainingRoom"&&x.to==="TrainingRoom"&&x.from_script==="rs-digital-vitasim-pilot"),"Ursprünglichen Transfer-Tag unverändert behalten");
 assert(!c.migrations.some(x=>x.new_classes?.includes("TrainingRoom")||x.new_sqlite_classes?.includes("TrainingRoom")||x.deleted_classes?.includes("TrainingRoom")),"TrainingRoom darf nicht neu angelegt oder gelöscht werden");
 const db=c.d1_databases?.find(x=>x.binding==="DB"&&x.database_name==="rs-digital-test");
 const wissen=c.d1_databases?.find(x=>x.binding==="WISSEN_DB"&&x.database_name==="rs-digital-wissen");
 assert(db&&wissen&&db.database_id!==wissen.database_id,"Zwei getrennte bestehende D1-Datenbanken erforderlich");
 assert(c.assets?.binding==="ASSETS"&&c.assets?.directory==="./dist"&&c.assets?.run_worker_first===true,"ASSETS: Router muss auch geschützte Assets kontrollieren");
 assert(!Object.keys(c.vars||{}).some(k=>k.startsWith("WISSEN_GITHUB_")),"Alte GitHub-Laufzeitkonfiguration");
 if(!template){
  const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
  assert(uuid.test(db.database_id)&&uuid.test(wissen.database_id),"Bestehende D1-IDs fehlen");
  assert(/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/i.test(c.vars?.TEAM_DOMAIN||""),"Access-Team-Domain fehlt");
  assert(/^[a-f0-9]{64}$/i.test(c.vars?.POLICY_AUD||""),"Access-Audience fehlt");
 }
 return true;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{
  checkConfig(JSON.parse(readFileSync(canonical,"utf8").replace(/^\uFEFF/,"")));
  console.log("Zentrale Single-Worker-Konfiguration geprüft.");
 }catch(e){console.error("Deployment gestoppt:",e.message);process.exitCode=1;}
}
