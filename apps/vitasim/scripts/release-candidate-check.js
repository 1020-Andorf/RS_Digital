"use strict";
const {spawnSync}=require("child_process");
const fs=require("fs"),path=require("path");
const root=path.resolve(__dirname,"..");
function fail(m){console.error("RC check: FAIL - "+m);process.exit(1)}
const required=["app/server.js","service-worker.js","manifest.webmanifest","pi/scripts/update-vitasim.sh","pi/scripts/backup-vitasim.sh","scripts/regression-test.js","scripts/data-preflight.js"];
for(const rel of required)if(!fs.existsSync(path.join(root,rel)))fail(`fehlt: ${rel}`);
const server=fs.readFileSync(path.join(root,"app/server.js"),"utf8");if(!server.includes('3.20.3'))fail("server version marker fehlt");
const sw=fs.readFileSync(path.join(root,"service-worker.js"),"utf8");if(!/3-20-3/i.test(sw))fail("service-worker cache marker nicht auf 3.20.3");
const js=[];(function walk(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);if(e.isDirectory())walk(p);else if(e.isFile()&&p.endsWith('.js'))js.push(p)}})(path.join(root,"app"));
for(const p of js){const r=spawnSync(process.execPath,["--check",p],{encoding:"utf8"});if(r.status!==0)fail(`JS-Syntax ${path.relative(root,p)}: ${r.stderr||r.stdout}`)}
for(const script of ["data-preflight.js","regression-test.js"]){const r=spawnSync(process.execPath,[path.join(__dirname,script)],{cwd:root,encoding:"utf8",timeout:30000});process.stdout.write(r.stdout||"");process.stderr.write(r.stderr||"");if(r.status!==0)fail(script+" fehlgeschlagen")}
console.log(`VitaSim 3.20.3 final release check: OK (${js.length} JS-Dateien geprüft)`);
