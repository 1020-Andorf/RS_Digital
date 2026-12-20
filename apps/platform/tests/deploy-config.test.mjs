import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {checkConfig} from "../scripts/check-deploy-config.mjs";
const config=()=>JSON.parse(readFileSync(new URL("../wrangler.example.jsonc",import.meta.url),"utf8"));
test("Single-Worker-Vorlage behält Namespace-Transfer und beide D1-Bindings",()=>assert.equal(checkConfig(config(),{template:true}),true));
test("Alte Service-Bindings, neuer Namespace oder fehlender Transfer werden abgelehnt",()=>{
 for(const modify of [c=>c.services=[{binding:"VITASIM",service:"rs-digital-vitasim-pilot"}],c=>c.migrations.push({tag:"bad",new_sqlite_classes:["TrainingRoom"]}),c=>c.migrations=[],c=>c.assets.run_worker_first=false,c=>c.name="rs-digital-vitasim-pilot"]){
  const c=config();modify(c);assert.throws(()=>checkConfig(c,{template:true}));
 }
});
