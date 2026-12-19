import { unzipSync, strFromU8 } from 'fflate';
import QRCode from 'qrcode';
export {QRCode};
const norm = v=>String(v??'').trim();
const iso = value=>{
 const s=norm(value);
 if(/^\d{4}-\d{2}-\d{2}$/.test(s))return s;
 const m=s.match(/^(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{4})$/);
 if(m)return `${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;
 return s;
};
export function parseCsv(text){
 const delim=(text.split(/\r?\n/)[0].match(/;/g)||[]).length > (text.split(/\r?\n/)[0].match(/,/g)||[]).length?';':',';
 const result=[];let row=[],field='',quoted=false;
 text=text.replace(/^\uFEFF/,'');
 for(let i=0;i<text.length;i++){
  const c=text[i];if(quoted){if(c==='"'&&text[i+1]==='"'){field+='"';i++}else if(c==='"')quoted=false;else field+=c}
  else if(c==='"')quoted=true;else if(c===delim){row.push(field);field=''}else if(c==='\n'){row.push(field.replace(/\r$/,''));result.push(row);row=[];field=''}else field+=c;
 }
 if(quoted)throw new Error('CSV: Nicht geschlossene Anführungszeichen');
 if(row.length||field){row.push(field);result.push(row)}
 return result;
}
const xml=(s)=>{const doc=new DOMParser().parseFromString(s,'application/xml');if(doc.getElementsByTagName('parsererror').length)throw new Error('Ungültiges XLSX-XML');return doc};
const elements=(el,name)=>Array.from(el.getElementsByTagNameNS('*',name));
const text=(e)=>elements(e,'t').map(n=>n.textContent).join('');
function excelDate(v){const n=Number(v);if(!Number.isFinite(n)||n<1||n>100000)return v;return new Date(Date.UTC(1899,11,30)+Math.round(n)*86400000).toISOString().slice(0,10)}
export function parseXlsx(bytes){
 if(bytes.length>2_000_000)throw new Error('XLSX-Datei darf maximal 2 MB groß sein');
 const files=unzipSync(bytes,{filter:e=>e.name==='xl/sharedStrings.xml'||e.name==='xl/worksheets/sheet1.xml'});
 const sheet=files['xl/worksheets/sheet1.xml'];if(!sheet)throw new Error('Erstes Tabellenblatt nicht lesbar. Bitte eine einfache XLSX-Liste verwenden.');
 if(sheet.length>4_000_000)throw new Error('Tabellenblatt zu groß');
 const ss=files['xl/sharedStrings.xml'];if(ss&&ss.length>4_000_000)throw new Error('XLSX-Textdaten zu groß');
 const shared=ss?elements(xml(strFromU8(ss)),'si').map(text):[];
 const rows=elements(xml(strFromU8(sheet)),'row');if(rows.length>102)throw new Error('Maximal 100 Teilnehmer plus Kopfzeile');
 return rows.map(row=>{const cells=[];for(const c of elements(row,'c')){
  if(elements(c,'f').length)throw new Error('Formeln werden beim Import aus Sicherheitsgründen nicht unterstützt');
  const ref=c.getAttribute('r')||'';const letters=(ref.match(/^[A-Z]+/)||[])[0];if(!letters)continue;
  let col=0;for(const l of letters)col=col*26+l.charCodeAt(0)-64;col--;
  if(col>25)throw new Error('Maximal 26 Spalten');
  const value=elements(c,'v')[0]?.textContent||'';
  const type=c.getAttribute('t');
  const val=type==='s'?shared[Number(value)]??'':type==='inlineStr'?text(c):value;
  cells[col]=val;
 }return cells.map(x=>x??'')});
}
export function normalizeRoster(matrix){
 const rows=matrix.filter(r=>r.some(c=>norm(c)));if(rows.length<2)throw new Error('Kopfzeile und mindestens eine Person erforderlich');
 const cleanHeader=s=>norm(s).toLocaleLowerCase('de-AT').replace(/[ _-]/g,'');
 const h=rows.shift().map(cleanHeader);
 const pick=(...names)=>h.findIndex(x=>names.includes(x));
 const cols={street_address:pick('adresse','strasse','straße','streetaddress'),postal_code:pick('plz','postleitzahl','postalcode'),city:pick('ort','wohnort','city'),email:pick('email','e-mail','emailadresse','e-mailadresse','mail'),social_insurance_no:pick('svnr','svnummer','sozialversicherungsnummer'),first_name:pick('vorname','firstname','firstname(s)'),last_name:pick('nachname','familienname','lastname'),birth_date:pick('geburtsdatum','gebdatum','birthdate','geb.datum'),personnel_no:pick('personalnummer','personalnr','personalnr.','personalnummer(optional)')};
 if(cols.first_name<0||cols.last_name<0||cols.birth_date<0)throw new Error('Spalten Vorname, Nachname, Geburtsdatum fehlen');
 if(rows.length>100)throw new Error('Maximal 100 Personen je Import');
 return rows.map(r=>({first_name:norm(r[cols.first_name]),last_name:norm(r[cols.last_name]),birth_date:/^\d{5}$/.test(norm(r[cols.birth_date]))?excelDate(r[cols.birth_date]):iso(r[cols.birth_date]),personnel_no:cols.personnel_no<0?'':norm(r[cols.personnel_no]),street_address:cols.street_address<0?'':norm(r[cols.street_address]),postal_code:cols.postal_code<0?'':norm(r[cols.postal_code]),city:cols.city<0?'':norm(r[cols.city]),email:cols.email<0?'':norm(r[cols.email]),social_insurance_no:cols.social_insurance_no<0?'':norm(r[cols.social_insurance_no])}));
}
