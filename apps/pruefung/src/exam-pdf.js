// Minimal, paginated PDF with standard WinAnsi Helvetica. All user text is encoded
// as hexadecimal PDF strings; no HTML, script, URLs or PDF operators are injected.
const latin=s=>String(s??"").replace(/[\u0000-\u001f\u007f]/g," ").replace(/[–—]/g,"-").replace(/[„“”]/g,'"').replace(/[‚‘’]/g,"'").replace(/…/g,"...").replace(/[^\x20-\xff]/g,"?");
function wrap(text,width=52){
 const words=latin(text).split(/\s+/),lines=[];let line="";
 for(let word of words){
  while(word.length>width){if(line){lines.push(line);line="";}lines.push(word.slice(0,width));word=word.slice(width);}
  if(line&&line.length+word.length+1>width){lines.push(line);line="";}
  line+=(line?" ":"")+word;
 }
 if(line)lines.push(line);return lines;
}
const hex=s=>Array.from(latin(s),c=>c.charCodeAt(0).toString(16).padStart(2,"0")).join("");
export function protocolPdf(report){
 const labels={full:"Vollständig",partial:"Teilweise",none:"Nicht erfüllt",unrated:"Offen"};
 const colors={full:[.12,.48,.28],partial:[.66,.40,.08],none:[.65,.16,.20],unrated:[.37,.45,.51]};
 const navy=[.07,.23,.34],blue=[.12,.38,.48],muted=[.32,.42,.49],light=[.92,.96,.97],white=[1,1,1];
 const pages=[];let cmds=[],y=0;
 const num=x=>Number(x.toFixed(2)),rgb=c=>c.join(" ");
 const rect=(x,b,w,h,c)=>cmds.push(rgb(c)+" rg "+[x,b,w,h].map(num).join(" ")+" re f");
 const txt=(s,x,b,size=10,bold=false,c=navy)=>cmds.push("BT "+rgb(c)+" rg /"+(bold?"F2":"F1")+" "+size+" Tf 1 0 0 1 "+num(x)+" "+num(b)+" Tm <"+hex(s)+"> Tj ET");
 function newPage(){if(cmds.length)pages.push(cmds);cmds=[];rect(0,778,595,64,navy);txt("RS DIGITAL  |  PRAXISPRÜFUNG",38,815,11,true,white);txt("Prüfungs-/Ausbildungsdokumentation",38,791,17,true,white);y=755;}
 const ensure=h=>{if(y-h<55)newPage()};
 const write=(s,size=10,bold=false,c=navy,indent=0)=>{for(const t of wrap(s,Math.floor((510-indent)/(size*.54)))){ensure(size+5);txt(t,40+indent,y,size,bold,c);y-=size+5;}};
 const section=s=>{ensure(36);y-=8;rect(38,y-17,519,24,light);txt(s,46,y-9,12,true);y-=30;};
 const time=t=>Math.floor((Number(t)||0)/60)+":"+String(Math.floor((Number(t)||0)%60)).padStart(2,"0");
 newPage();
 write(report.station===1?"Interne Station":"Trauma Station",15,true);
 write("Prüfling: "+report.name+"  |  Prüfungsnummer: "+report.examNumber,12,true);
 write("Rolle: "+report.role+"  |  Prüfer: "+report.examiner);
 write("Prüfung: "+report.examDate+"  |  "+report.examTitle);
 write("Szenario: "+report.caseName+"  |  "+report.variant);
 const ctx=report.context||{};
 if(ctx.startedAt)write("Beginn: "+new Date(ctx.startedAt).toISOString()+"  |  Dauer: "+time(ctx.duration)+" min");
 ensure(80);rect(38,y-59,519,63,blue);txt(report.points+" / 200 Punkte",52,y-24,24,true,white);txt(report.preview?"ENTWURF - noch nicht freigegeben":(report.ko||report.points<151?"Negativ":"Positiv")+"  |  K.-o.-Kriterium: "+(report.ko?"Ja":"Nein"),52,y-45,11,true,white);y-=77;
 if(report.diagnosis&&report.diagnosis!=="unrated"){section("Verdachtsdiagnose (qualitativ)");write(labels[report.diagnosis]||"Offen",10,true);if(report.diagnosisComment)write(report.diagnosisComment);}
 section("Bewertung");
 for(const r of report.rows){
  const title=wrap(r.title,62);ensure(30+title.length*13);const h=title.length*13+34;rect(38,y-h+5,519,h,light);rect(38,y-h+5,4,h,colors[r.level]||muted);title.forEach((s,i)=>txt(s,49,y-10-i*13,11,true));txt(r.points+" / "+r.max+" Punkte",445,y-10,11,true);txt(labels[r.level]||"Offen",49,y-title.length*13-13,10,true,colors[r.level]||muted);y-=h+3;
  if(r.comment)write("Rückmeldung: "+r.comment,10,false,navy,10);
  for(const s of r.subpoints){write(s.title+"  |  "+(labels[s.level]||"Offen"),10,false,colors[s.level]||muted,10);if(s.comment)write(s.comment,9,false,muted,19);}
  y-=8;
 }
 section("Vitalverlauf");
 if(ctx.historyTruncated)write("Aufzeichnung unvollständig – nur gespeicherter Verlauf.",10,true,colors.partial);
 if(!ctx.vitals?.length)write("Kein historischer Vitalverlauf vorhanden.");
 else for(const [key,label,color] of [["hr","HF (bpm)",[.75,.22,.25]],["spo2","SpO2 (%)",[.14,.55,.35]],["systolic","RR syst. (mmHg)",[.14,.42,.70]],["rr","AF (/min)",[.75,.47,.12]]]){
  const values=ctx.vitals.filter(v=>Number.isFinite(v[key])&&Number.isFinite(v.t));if(!values.length)continue;
  ensure(105);const top=y-13,bottom=top-58,left=79,right=549,lo=Math.min(...values.map(v=>v[key])),hi=Math.max(...values.map(v=>v[key])),span=Math.max(1,hi-lo),duration=Math.max(1,ctx.duration||0,...values.map(v=>v.t));
  txt(label,40,y,11,true);for(let n=0;n<3;n++){const yy=bottom+n*29;rect(left,yy,right-left,.5,[.82,.87,.89]);txt(String(Math.round(lo+span*n/2)),40,yy-3,8,false,muted);}
  cmds.push(rgb(color)+" RG 1.4 w "+values.map((v,i)=>num(left+(right-left)*v.t/duration)+" "+num(bottom+58*(v[key]-lo)/span)+(i?" l":" m")).join(" ")+" S");
  txt("0:00",left,bottom-12,8,false,muted);txt(time(duration),right-28,bottom-12,8,false,muted);y=bottom-25;
 }
 section("Zeitstrahl und dokumentierte Maßnahmen");
 if(!ctx.events?.length)write("Keine Ereignisse dokumentiert.");
 for(const e of ctx.events||[])write(time(e.t)+"  |  "+e.label,10,false,navy,0);
 if(report.description){section("Negativprotokoll");write(report.description);}
 if(report.measures){section("Maßnahmen / Hinweise");write(report.measures);}
 section("Prüfungsentscheidung / Bemerkungen");ensure(78);rect(38,y-37,519,.6,muted);y-=53;txt("Datum / Unterschrift Prüfer:in",40,y,9,false,muted);txt("Unterschrift Prüfling",330,y,9,false,muted);y-=20;
 write(report.preview?"Vorläufiges Protokoll":"Freigegeben: "+report.releasedAt,9,false,muted);write("Protokoll-ID: "+report.id,9,false,muted);write("Simulationsdokumentation – keine reale Patientendokumentation.",9,false,muted);
 pages.push(cmds);
 const objects=["<< /Type /Catalog /Pages 2 0 R >>","", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>","<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"];
 const kids=[];
 for(const [i,page] of pages.entries()){
  const pageId=objects.length+1,contentId=pageId+1;kids.push(pageId+" 0 R");
  const stream=page.join("\n")+"\nBT /F1 9 Tf 38 32 Td <"+hex("RS Digital | Seite "+(i+1)+"/"+pages.length)+"> Tj ET\n";
  objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents "+contentId+" 0 R >>","<< /Length "+stream.length+" >>\nstream\n"+stream+"endstream");
 }
 objects[1]="<< /Type /Pages /Count "+pages.length+" /Kids ["+kids.join(" ")+"] >>";
 let pdf="%PDF-1.4\n",offsets=[0];for(const [i,obj] of objects.entries()){offsets.push(pdf.length);pdf+=(i+1)+" 0 obj\n"+obj+"\nendobj\n";}
 const start=pdf.length;pdf+="xref\n0 "+offsets.length+"\n0000000000 65535 f \n"+offsets.slice(1).map(o=>String(o).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+start+"\n%%EOF\n";
 return btoa(pdf);
}
