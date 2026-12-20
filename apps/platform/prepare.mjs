// Build private static assets only. Never copy secrets, config, raw data exports or backend code.
import {cpSync,existsSync,mkdirSync,readFileSync,readdirSync,rmSync,writeFileSync,statSync} from "node:fs";
import {join,dirname} from "node:path";
import {fileURLToPath} from "node:url";
import {execFileSync} from "node:child_process";
const root=dirname(fileURLToPath(import.meta.url)),apps=dirname(root),out=join(root,"dist");
execFileSync(process.execPath,[join(apps,"vitasim/cloud/prepare-training.mjs")],{stdio:"inherit"});
rmSync(out,{recursive:true,force:true});mkdirSync(out,{recursive:true});
cpSync(join(root,"public"),out,{recursive:true});
const copy=(from,to)=>{mkdirSync(dirname(to),{recursive:true});cpSync(from,to,{recursive:true});};
const nav=current=>'<nav class="rs-platform-nav" aria-label="RS Digital Plattform"><a href="/">RS Digital</a><a href="/vitasim/"'+(current==="vitasim"?' aria-current="page"':'')+'>VitaSim</a><a href="/wissen/"'+(current==="wissen"?' aria-current="page"':'')+'>Wissen</a><a href="/pruefung/" data-rs-exam hidden'+(current==="pruefung"?' aria-current="page"':'')+'>Prüfung</a><a href="/login" data-rs-login>Anmelden</a><a href="/logout" data-rs-logout hidden>Abmelden</a></nav>';
function withNav(file,current,change=x=>x){
 let s=readFileSync(file,"utf8");s=change(s);s=s.replace(/<\/head>/i,'<link rel="stylesheet" href="/rs-nav.css"><script defer src="/rs-nav.js"></script></head>');s=s.replace(/<body\b[^>]*>/i,x=>x+nav(current));writeFileSync(file,s);
}
const vs=join(apps,"vitasim/cloud/public");
for(const name of ["index.html","app.js","style.css","training-panel.js"])copy(join(vs,name),join(out,"vitasim",name));
copy(join(vs,"training"),join(out,"training"));
withNav(join(out,"vitasim/index.html"),"vitasim",s=>s.replace('href="/style.css"','href="/vitasim/style.css"').replace('src="/app.js"','src="/vitasim/app.js"').replace('<label>Rolle<select id="role">','<label hidden>Rolle<select id="role">').replace('<label>Zugangscode<input id="code" type="password" required autocomplete="off"></label>','<label>Zahlencode<input id="code" type="password" inputmode="numeric" pattern="[0-9]{6,8}" maxlength="8" required autocomplete="off"></label>').replace('Diese Vorschau ist ausschließlich für fiktive Simulationsfälle.','Wähle einen Trainingsraum und gib den Zahlencode ein.').replace("VitaSim Cloud – Pilot","VitaSim | RS Digital"));
for(const name of readdirSync(join(out,"training")).filter(x=>x.endsWith(".html")))withNav(join(out,"training",name),"vitasim",s=>s.replace('href="/library.html"','href="/vitasim/"'));
const w=join(apps,"wissen");
for(const name of readdirSync(w))if(/\.(html|css|js)$/.test(name)||["assets","data"].includes(name))copy(join(w,name),join(out,"wissen",name));
writeFileSync(join(out,"wissen/config.js"),'window.WISSEN_API_URL = "/api/wissen";\n');
for(const name of readdirSync(join(out,"wissen")).filter(x=>x.endsWith(".html")))withNav(join(out,"wissen",name),"wissen");
const exam=join(apps,"pruefung/public");
for(const name of ["index.html","app.js","style.css","questions-media"])copy(join(exam,name),join(out,"pruefung",name));
withNav(join(out,"pruefung/index.html"),"pruefung",s=>s.replace('href="/style.css"','href="/pruefung/style.css"').replace('src="/app.js"','src="/pruefung/app.js"').replace('href="/cdn-cgi/access/logout"','href="/logout"'));
console.log("Plattform-Assets erzeugt: Portal, VitaSim, Wissen und Prüfung");
