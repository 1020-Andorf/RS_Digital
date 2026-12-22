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
 const lines=[
  "RS Digital | Individuelles Praxisprüfungsprotokoll",
  report.station===1?"Interne Station":"Trauma Station",
  "Prüfling: "+report.name+" | Prüfungsnummer: "+report.examNumber,
  "Prüfung: "+report.examDate+" | "+report.examTitle,
  "Szenario: "+report.caseName+" | "+report.variant,
  "Rolle: "+report.role+" | Prüfer: "+report.examiner,
  "Ergebnis: "+report.points+"/200 Punkte | "+(report.ko||report.points<151?"Negativ":"Positiv"),
  "K.-o.-Kriterium: "+(report.ko?"Ja":"Nein"),"","Einzelbewertung",
  ...report.rows.flatMap(r=>[r.title+" - "+r.points+"/"+r.max+" Punkte ("+labels[r.level]+")",...(r.comment?["  Rückmeldung: "+r.comment]:[]),...r.subpoints.map(s=>"  "+s.title+" - "+(labels[s.level]||"Offen")+(s.comment?" | "+s.comment:"")),""]),
  ...(report.description?["Negativprotokoll: "+report.description]:[]),
  ...(report.measures?["Maßnahmen: "+report.measures]:[]),
  "Freigegeben: "+report.releasedAt+" UTC", "Protokoll-ID: "+report.id
 ].flatMap(t=>t===""?[""]:wrap(t));
 const pages=[];for(let i=0;i<lines.length;i+=48)pages.push(lines.slice(i,i+48));
 const objects=["<< /Type /Catalog /Pages 2 0 R >>","", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"];
 const kids=[];
 for(const [i,page] of pages.entries()){
  const pageId=objects.length+1,contentId=pageId+1;kids.push(pageId+" 0 R");
  const stream="BT /F1 10 Tf 14 TL 44 788 Td "+page.map((line,j)=>(j?"T* ":"")+"<"+hex(line)+"> Tj").join("\n")+"\nET\nBT /F1 9 Tf 44 35 Td <"+hex("RS Digital | Seite "+(i+1)+"/"+pages.length)+"> Tj ET\n";
  objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents "+contentId+" 0 R >>","<< /Length "+stream.length+" >>\nstream\n"+stream+"endstream");
 }
 objects[1]="<< /Type /Pages /Count "+pages.length+" /Kids ["+kids.join(" ")+"] >>";
 let pdf="%PDF-1.4\n",offsets=[0];for(const [i,obj] of objects.entries()){offsets.push(pdf.length);pdf+=(i+1)+" 0 obj\n"+obj+"\nendobj\n";}
 const start=pdf.length;pdf+="xref\n0 "+offsets.length+"\n0000000000 65535 f \n"+offsets.slice(1).map(o=>String(o).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+start+"\n%%EOF\n";
 return btoa(pdf);
}
