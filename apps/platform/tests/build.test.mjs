import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFileSync,existsSync,readdirSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {join} from "node:path";
const base=fileURLToPath(new URL("../dist/",import.meta.url));
test("Plattform-Build integriert Originalmodule und nur freigegebene Assets",()=>{
 execFileSync(process.execPath,[fileURLToPath(new URL("../prepare.mjs",import.meta.url))]);
 for(const file of ["index.html","vitasim/index.html","training/remote.html","training/free-simulation.html","training/debriefing.html","wissen/index.html","pruefung/index.html"]){
  const html=readFileSync(join(base,file),"utf8");
  if(file!=="index.html")assert.match(html,/rs-platform-nav/);
  for(const [,path] of html.matchAll(/(?:src|href)="\/([^"?]+)(?:\?[^"]*)?"/g)){
   if(path.startsWith("cdn-cgi/")||["vitasim/","wissen/","pruefung/","logout","login"].includes(path))continue;
   assert.ok(existsSync(join(base,path)),file+": "+path);
  }
 }
 assert.match(readFileSync(join(base,"vitasim/index.html"),"utf8"),/inputmode="numeric"/);
 assert.match(readFileSync(join(base,"index.html"),"utf8"),/id="pruefung"[^>]+hidden/);
 assert.match(readFileSync(join(base,"wissen/config.js"),"utf8"),/\/api\/wissen/);
 assert.doesNotMatch(readdirSync(base).join(" "),/\.dev.vars|pilot-secrets|wrangler/);
 assert.equal(existsSync(join(base,"wissen/worker")),false);
});
