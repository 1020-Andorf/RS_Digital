/* OST 1020 – Ausbildungsportal. Neue Oberfläche, bestehende JSON-Sammlungen und Worker-API.
 * Keine automatische Publikation medizinischer Entwürfe. Keine Änderung der Worker-Konfiguration.
 */
(() => {
  'use strict';
  const chapters = [ ['A','Airway','Atemweg'], ['B','Breathing','Atmung'], ['C','Circulation','Kreislauf'], ['D','Disability','Neurologie'], ['E','Exposure','Untersuchung & Umgebung'], ['X','Nicht zugeordnet','Nicht zugeordnet'], ['R','Reanimation','Reanimation'], ['CRM','CRM','CRM'] ];
  const chapterOptions = () => chapters.map(([value, name, de])=>({value,label:`${['A','B','C','D','E'].includes(value)?value+' – ':''}${de}`}));
  const chapterName = id => chapters.find(x=>x[0]===id)?.[2] || 'Übergreifend';
  const routes = {home:'index.html',practice:window.WISSEN_PLATFORM_AUTH?'/praxisanleiter/':'praxisanleiter.html',wissen:'wissen.html',changes:'lehrmeinung.html'};
  const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
  const esc = v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const list = v=>Array.isArray(v)?v:[];
  const norm = v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/ß/g,'ss').replace(/₂/g,'2');
  const plain = v=>{const t=document.createElement('template');t.innerHTML=String(v??'');return t.content.textContent||'';};
  const lines = v=>String(v??'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  const safeUrl = v=>{try {const u=new URL(String(v||''));return ['http:','https:'].includes(u.protocol)?u.href:'';} catch{return '';}};
  const qs = o=>new URLSearchParams(o).toString();
  const knowledgeUrl = (ch,store,id)=>'wissen.html?'+qs({kapitel:ch,...(store&&id?{quelle:store,id}:{})});
  const literatureUrl = (tab='all',id='')=>'wissen.html?'+qs({tab:'literatur',typ:tab,...(id?{id}:{})});
  const icons = {
    cardio:'<path d="M12 21 3.8 12.5C-2 6.4 6.2-1 12 5.2 17.8-1 26 6.4 20.2 12.5Z"/><path d="M5 11h4l1.5-3 3 6 1.5-3h4"/>',
    home:'<path d="m3 10 9-7 9 7v10H3z"/><path d="M9 20v-7h6v7"/>',
    clipboard:'<rect x="5" y="4" width="14" height="17" rx="2"/><rect x="9" y="2" width="6" height="4" rx="1"/><path d="m8 12 2 2 5-5M8 17h8"/>',
    book:'<path d="M12 5c-3-2-6-2-9-1v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1zm0 0v15"/>',
    refresh:'<path d="M20 7a9 9 0 0 0-15-2L2 8m0-5v5h5m-3 9a9 9 0 0 0 15 2l3-3m0 5v-5h-5"/>',
    monitor:'<rect x="2" y="3" width="20" height="15" rx="2"/><path d="M8 22h8m-4-4v4M4 11h4l2-4 3 8 2-4h5"/>',
    search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
    arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',
    clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    file:'<path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6"/>',
    external:'<path d="M13 3h8v8m0-8-11 11M10 3H4v17h17v-6"/>',
    edit:'<path d="m14 5 5 5M4 20l5-1L21 7l-4-4L5 15z"/>',
    check:'<path d="m4 12 5 5L20 6"/>',
    brain:'<path d="M12 5a4 4 0 0 0-7 2 4 4 0 0 0-2 6 4 4 0 0 0 4 6 4 4 0 0 0 5-2m0-12a4 4 0 0 1 7 2 4 4 0 0 1 2 6 4 4 0 0 1-4 6 4 4 0 0 1-5-2m0-12v12"/>',
    gear:'<circle cx="12" cy="12" r="3"/><path d="m10 3 4 0 1 3 3 1 3 4-2 2v3l-3 3-3-1-3 3-4-2v-3l-3-2v-4l3-2 1-3z"/>',
    library:'<rect x="3" y="4" width="4" height="16" rx="1"/><rect x="9" y="4" width="4" height="16" rx="1"/><path d="m16 5 4-1 4 15-4 1z"/>',
    pulse:'<path d="M3 12h4l3-7 4 14 3-7h4"/><path d="M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/>',
    anatomy:'<circle cx="12" cy="4" r="2"/><path d="M5 9h14M12 6v8m0 0-5 7m5-7 5 7"/>',
    pill:'<path d="M5 19a5 5 0 0 1 0-7L12 5a5 5 0 0 1 7 7l-7 7a5 5 0 0 1-7 0Z M8.5 8.5l7 7"/>',
    graduation:'<path d="m2 9 10-5 10 5-10 5zM6 11v6c4 3 8 3 12 0v-6m4-2v7"/>',
    files:'<path d="M8 3h8l4 4v14H8zM16 3v5h4M4 17V6m7 6h6m-6 4h6"/>',
    folder:'<path d="M3 6h7l2 2h9v12H3z"/>',
    back:'<path d="M20 12H4m6-6-6 6 6 6"/>'
  };
  const icon = k=>`<svg class="ac-icon" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[k]||icons.book}</svg>`;
  const routeTab = (name,href,active)=>`<a href="${esc(href)}" class="ac-tab${active?' is-active':''}"${active?' aria-current="page"':''}>${esc(name)}</a>`;
  const fmtDate = s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'')?s.split('-').reverse().join('.'):s||'Ohne Datum';
  const clone = x=>JSON.parse(JSON.stringify(x));
  const uid=()=>`lern-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,8)}`;
  const isDraft = (x,store)=>x.status==='draft'||(store==='algorithms'&&String(x.source||'').trim().toLowerCase()==='test'&&/https?:\/\/test(?:\/|$)/i.test(x.sourceUrl||''))||(store==='differential'&&(/entwurf|prüfung erforderlich|nicht freigegeben/i.test(x.editorialStatus||'')||(!x.editorialStatus&&String(x.editorialOrigin||'').includes('KI-'))));
  const isArchived = x=>x.deleted===true||x.status==='archived';
  const newTemplate = (id,ch,title,summary,body,practice,question,answer,source,related=[])=>({id:'academy-'+id,module:'learning',academyChapter:ch,title,summary,body,academyPractice:practice,academyQuestion:question,academyAnswer:answer,sources:source,related,status:'draft',academyMinutes:4,editorialOrigin:'Redaktioneller Lernentwurf zum Portalumbau – fachlich prüfen'});
  // Redaktionelle Startvorlagen. Inhalte sind aus dem vorhandenen Bestand abgeleitet;
  // erst nach ausdrücklicher Freigabe über den Editor als Lernartikel sichtbar.
  const templates = [
    newTemplate('atemweg-schwellung','A','Schwellung der Atemwege','Warum eine Verengung der oberen Atemwege zeitkritisch sein kann.','<h3>Was passiert?</h3><p>Eine Verengung des oberen Atemwegs kann den Luftstrom behindern. Im vorhandenen Wissensartikel zu Stridor werden unter anderem allergische Ödeme, Infektionen und Verletzungen als mögliche Ursachen genannt.</p><h3>Worauf kommt es bei der Beurteilung an?</h3><p>Stimme, Atemgeräusche, Atemarbeit, Schluckbeschwerden und die zeitliche Veränderung sind wichtige Beobachtungen. Die freigegebenen lokalen Vorgaben bestimmen das weitere Vorgehen.</p>','Übungsauftrag: Im Team einen fiktiven Patienten mit veränderter Stimme und auffälligem Atemgeräusch beurteilen. Befunde benennen, Verlauf beschreiben und die Eskalationsentscheidung mit einem Praxisanleiter besprechen.','Welche Beobachtungen helfen dir, eine Verschlechterung zu erkennen?','Veränderungen von Stimme, Atemgeräusch, Atemarbeit, Schluckfähigkeit und Bewusstsein im Verlauf gemeinsam beurteilen.','Bestehender Wissensentwurf: Stridor / Atemwegsverlegung; ABCDE-Datensatz A. Vor Freigabe mit aktueller Lehrmeinung und Originalquellen abgleichen.',[{type:'differential',id:'mw620-stridor-atemwegsverlegung'}]),
    newTemplate('fremdkoerper','A','Fremdkörperverlegung & Heimlich-Manöver','Hintergrundwissen zur Atemwegsverlegung und zum praktischen Training.','<h3>Grundidee</h3><p>Ein Fremdkörper kann den Atemweg teilweise oder vollständig verlegen. Die Fähigkeit zu sprechen oder wirksam zu husten und der Allgemeinzustand liefern Hinweise für die Beurteilung.</p><h3>Praxisbezug</h3><p>Das Heimlich-Manöver ist eine Bezeichnung für abdominale Kompressionen. Die alters- und situationsabhängigen Maßnahmen müssen anhand der aktuellen freigegebenen Lehrunterlage gelernt und praktisch überprüft werden. Diese Einheit enthält bewusst keine Schritt-für-Schritt-Anweisung.</p>','Übungsauftrag: An einer dafür geeigneten Trainingspuppe das Vorgehen bei Fremdkörperverlegung nach freigegebener Lehrmeinung wiederholen. Keine abdominalen Kompressionen an gesunden Übungspartnern.','Warum muss der Übungsfall Alter und Zustand des Patienten enthalten?','Weil die Beurteilung und das freigegebene Vorgehen von Alter, Zustand und Art der Verlegung abhängen.','ABCDE-Datensatz A; bestehender Wissensentwurf Stridor / Atemwegsverlegung. ERC-Leitlinie als weiterführende Quelle im Bestand; genaue Abschnitte vor Freigabe prüfen.',[{type:'articles',id:'erc-guidelines-2025'},{type:'differential',id:'mw620-stridor-atemwegsverlegung'}]),
    newTemplate('af','B','Atemfrequenz (AF)','Atemzüge zählen, Atemmuster beobachten und den Befund einordnen.','<h3>Was misst die AF?</h3><p>Die Atemfrequenz beschreibt die Anzahl der Atemzüge pro Minute. Sie ist eine von mehreren Beobachtungen der Atmung.</p><h3>Warum ist sie relevant?</h3><p>Frequenz, Atemtiefe, Atemmuster und Atemarbeit sollten gemeinsam betrachtet werden. Eine einzelne Zahl ersetzt weder den klinischen Eindruck noch die Reevaluation.</p>','Übungsauftrag: Bei einem einwilligenden, gesunden Übungspartner die Atemfrequenz in Ruhe beobachten und zählen. Atemmuster und Atemarbeit getrennt beschreiben; Messung bei der nächsten Übung wiederholen.','Reicht die Atemfrequenz allein aus, um die Atmung zu beurteilen?','Nein. Atemmuster, Atemarbeit, Oxygenierung, Bewusstsein und Verlauf ergänzen den Befund.','Bestehende Einträge AF, Atmung und Gasaustausch sowie ABCDE-Datensatz B.',[{type:'knowledgeModules',id:'system-01'}]),
    newTemplate('spo2','B','Pulsoxymetrie (SpO₂)','Was der Messwert aussagt und welche Grenzen er hat.','<h3>Was misst das Gerät?</h3><p>SpO₂ ist die pulsoxymetrisch geschätzte arterielle Sauerstoffsättigung. Sie liefert einen Hinweis auf die Oxygenierung, misst jedoch nicht direkt die Ventilation.</p><h3>Fehlerquellen und Zusammenhang</h3><p>Bewegung, Durchblutung und Messbedingungen können die Anzeige beeinflussen. Eine unauffällige SpO₂ schließt eine Hypoventilation nicht aus. Messwert, Signalqualität, klinischer Eindruck und Verlauf gehören zusammen.</p>','Übungsauftrag: Bei einem einwilligenden, gesunden Übungspartner den Sensor nach Geräteanleitung verwenden und Messwert sowie Signalqualität dokumentieren. Im Simulator widersprüchliche Befunde diskutieren. Keine absichtliche Hypoxie herbeiführen.','Kann eine normale SpO₂ allein eine ausreichende Ventilation bestätigen?','Nein. Sie schätzt die Sauerstoffsättigung; Atemfrequenz, Atemarbeit, Vigilanz und weitere Befunde sind ebenfalls relevant.','Bestehende Einträge SpO₂, Atmung und Gasaustausch sowie Hypoxämie / Zyanose (Entwurf).',[{type:'knowledgeModules',id:'system-01'},{type:'differential',id:'mw620-hypoxamie-zyanose'}]),
    newTemplate('atemarbeit','B','Atemarbeit & Thoraxexkursion','Die Atmung nicht nur anhand von Zahlen beurteilen.','<p>Die Beurteilung nach B verbindet Atemfrequenz mit der Beobachtung von Atembewegungen, Atemarbeit und weiteren klinischen Befunden. Die Atemmechanik und der Gasaustausch erklären, weshalb mehrere Beobachtungen nötig sind.</p>','Zwei fiktive Fallbilder mit unterschiedlicher Atemarbeit beschreiben und die auffälligen Befunde strukturiert übergeben.','Welche Beobachtung ergänzt die SpO₂?','Unter anderem Atemfrequenz, Atemmuster, Atemarbeit und Vigilanz.','ABCDE-Datensatz B; Atmung und Gasaustausch.',[{type:'knowledgeModules',id:'system-01'}]),
    newTemplate('puls','C','Puls & Herzfrequenz','Frequenz, Rhythmus und Qualität als getrennte Beobachtungen.','<p>Der Puls ist Teil der Kreislaufbeurteilung. Neben der Frequenz sind Rhythmus und wahrgenommene Pulsqualität sowie der Gesamtzustand bedeutsam. Der Pulsbefund ist zusammen mit den anderen Kreislaufzeichen und dem Verlauf einzuordnen.</p>','Pulsbefund an einem einwilligenden, gesunden Übungspartner erheben und mit drei beschreibenden Merkmalen übergeben.','Welche Merkmale außer der Frequenz kannst du beschreiben?','Rhythmus, wahrgenommene Qualität und die Messsituation.','ABCDE-Datensatz C; Das Herz (Cor).', [{type:'knowledgeModules',id:'system-02'}]),
    newTemplate('rr','C','Blutdruck (RR)','Messwert, Messbedingungen und klinischer Kontext.','<p>Der Blutdruck ist ein Bestandteil der Kreislaufbeurteilung. Ein einzelner Messwert sollte mit Messbedingungen, weiteren klinischen Zeichen und Verlauf betrachtet werden.</p>','Blutdruckmessung gemäß vorhandener Geräteeinweisung bei einem gesunden, einwilligenden Übungspartner durchführen. Messbedingungen und Befund dokumentieren.','Weshalb ist eine Verlaufskontrolle hilfreich?','Sie zeigt Veränderungen, die in Verbindung mit weiteren klinischen Zeichen eingeordnet werden können.','ABCDE-Datensatz C; Skill RR / HF / AF / AVPU / ZOPS.'),
    newTemplate('rekap','C','Rekapillarisierungszeit & Hautbefund','Klinische Zeichen der Durchblutung in den Kontext setzen.','<p>Die Rekapillarisierungszeit, Hautfarbe und Hauttemperatur ergänzen die Kreislaufbeurteilung. Messort und Umgebungstemperatur können den Befund beeinflussen; die Zeichen sind nicht isoliert zu interpretieren.</p>','An einer Übungssituation die Messbedingungen und Hautbefunde benennen und zusammen mit Puls und Blutdruck übergeben.','Warum ist ein kaltes Umfeld für die Interpretation wichtig?','Kälte kann die periphere Durchblutung und damit den beobachteten Befund beeinflussen.','ABCDE-Datensatz C; bestehende Kreislauf-Lernentwürfe.'),
    newTemplate('bewusstsein','D','Bewusstseinsbeurteilung','Reaktionsfähigkeit erfassen, Veränderungen erkennen.','<p>Der D-Abschnitt beinhaltet unter anderem die Beurteilung der neurologischen Funktion und des Bewusstseins. Eine strukturierte, wiederholbare Beschreibung ermöglicht, Veränderungen im Verlauf zu erkennen.</p>','Fiktive Patientenreaktionen nach der freigegebenen Ausbildungsunterlage einordnen und den Befund zu zwei Zeitpunkten übergeben.','Warum ist die genaue Beschreibung der Reaktion wichtig?','Sie erlaubt eine nachvollziehbare Beurteilung und erleichtert die Erkennung von Veränderungen.','ABCDE-Datensatz D; Gehirn und Nervensystem.', [{type:'knowledgeModules',id:'system-03'}]),
    newTemplate('bz','D','Blutzucker (BZ)','Blutzucker als Teil der neurologischen Beurteilung.','<p>Der vorhandene ABCDE-Datensatz nennt die Blutzuckerkontrolle als möglichen Bestandteil von D. Der Messwert muss im klinischen Zusammenhang betrachtet werden; Indikation und Maßnahmen richten sich nach freigegebenen Vorgaben.</p>','Am Trainingsgerät bzw. mit einer geeigneten Simulationslösung einen vorgegebenen Wert ablesen und gemeinsam mit dem neurologischen Befund dokumentieren. Keine invasive Übung ohne geeignete Aufsicht.','Warum gehört ein Messwert in den klinischen Zusammenhang?','Weil er allein keine vollständige Erklärung für den Zustand des Patienten liefert.','ABCDE-Datensatz D; Wissensentwurf Hypoglykämie.',[{type:'differential',id:'mw620-hypoglykamie'}]),
    newTemplate('fast','D','FAST & neurologische Auffälligkeiten','Gezielte Beobachtungen bei Verdacht auf einen Schlaganfall.','<p>FAST bzw. BE-FAST ist im vorhandenen Lernbestand als Screening aufgeführt. Auffälligkeiten, Beginn beziehungsweise letzter bekannter symptomfreier Zeitpunkt und der Verlauf sind wichtige Inhalte einer strukturierten Übergabe. Ein Screening ersetzt keine vollständige Patientenbeurteilung.</p>','Mit einem fiktiven Fall die im lokal freigegebenen Schema vorgesehenen Beobachtungen und die zeitliche Anamnese trainieren.','Welche Zeitangabe ist neben den beobachteten Auffälligkeiten bedeutsam?','Der Symptombeginn beziehungsweise der letzte bekannte Zeitpunkt ohne neue Symptome.','ABCDE-Datensatz D; Schema FAST / BE-FAST; bestehende Schlaganfall-Literatur.',[{type:'algorithms',id:'schema-fast'},{type:'articles',id:'de-stroke-diagnostik-2024'}]),
    newTemplate('temperatur','E','Temperatur & Wärmeerhalt','Umgebung und Körpertemperatur bei der Beurteilung berücksichtigen.','<p>Die Beurteilung nach E umfasst Temperatur und Umfeld. Wärmeerhalt ist im vorhandenen ABCDE-Bestand als Thema enthalten. Beobachtungen, Messbedingungen und der Gesamtzustand gehören zusammen.</p>','Für eine fiktive Einsatzstelle in kalter Umgebung eine Material- und Wärmeerhalt-Checkliste zusammenstellen und mit dem Dienstpartner besprechen.','Warum ist das Umfeld bei einer Temperaturmessung relevant?','Es kann Messbedingungen und Wärmeverlust beeinflussen.','ABCDE-Datensatz E und C; Wissensentwurf Hypothermie.'),
    newTemplate('schmerz','E','Schmerz & gezielte Untersuchung','Schmerzen strukturiert erfassen und dokumentieren.','<p>Die gezielte Untersuchung umfasst unter anderem die Beschreibung von Schmerz und Verletzung. Angaben zur Lokalisation, zeitlichen Veränderung und Intensität können die Befundbeschreibung ergänzen. Das vorhandene ABCDE-Material nennt NRS oder VAS.</p>','Mit einem fiktiven Patienten eine Schmerzanamnese führen und den Befund bei der Übergabe wiedergeben.','Warum sollte die Intensität nicht ohne weitere Angaben dokumentiert werden?','Lokalisation, Verlauf und Begleitumstände liefern zusätzliche Information.','ABCDE-Datensatz E; Schema OPQRST; vorhandene Literatur zur Schmerzversorgung.',[{type:'algorithms',id:'schema-opqrst'},{type:'articles',id:'pain-experiences-prehospital-2023'}]),
    newTemplate('untersuchung','E','Ganzkörperinspektion & Umgebung','Gezielte Untersuchung und Wahrung der Privatsphäre verbinden.','<p>Zu E gehören die Ganzkörperinspektion beziehungsweise gezielte Untersuchung und das Einbeziehen des Umfelds. Ziel ist eine nachvollziehbare Befundbeschreibung unter Berücksichtigung von Würde, Privatsphäre und Wärmeerhalt.</p>','An einer Trainingspuppe eine Untersuchung nach dem freigegebenen Ausbildungsstandard durchführen und die Beobachtungen in der Reihenfolge des Schemas zusammenfassen.','Was muss neben der Untersuchung berücksichtigt werden?','Umgebung, Privatsphäre, Wärmeerhalt und die bereits gesetzten Prioritäten.','ABCDE-Datensatz E; vorhandene Übungschecklisten.',[{type:'knowledgeModules',id:'inline-mvvmltxi-6ygh'}])
  ];
  const moduleChapter = x => {
    if(chapters.some(c=>c[0]===x.academyChapter))return x.academyChapter;
    const id=String(x.id||''), text=norm([x.title,x.organGroup,x.category,x.synonyms].join(' '));
    if(/reanimation|resuscitation|\bcpr\b|herzdruckmassage/.test(text))return 'R';
    if(/\bcrm\b|crew resource|human factors|teamkommunikation/.test(text))return 'CRM';
    if(id==='begriff-008'||id==='begriff-011'||id==='begriff-017')return 'B';
    if(['begriff-009','begriff-010','begriff-014','begriff-015','begriff-016','begriff-018'].includes(id))return 'C';
    if(id==='begriff-012'||id==='begriff-033')return 'D';
    if(/obere atemweg|atemwegsverleg|stridor|fremdkorper|heimlich|absaug|accuvac|airway/.test(text))return 'A';
    if(/atmung|atemfrequenz|atemmechanik|sp[o0]2|oxygen|lunge|bronch|thoraxwand|gas(austausch)|copd|breathing|oximetr|oxygen/.test(text))return 'B';
    if(/herz|kreislauf|blutfluss|blutgefass|mikrozirkulation|hamostase|blut und|blutdruck|puls|erregungsbildung|sepsis|bleeding|haemorrhage/.test(text))return 'C';
    if(/gehirn|nerv|bewusst|neuro|glukose|blutzucker|krampf|schlaganfall|stroke/.test(text))return 'D';
    if(/bauch|abdomen|verdau|niere|harn|temperatur|haut|wund|skelett|gelenk|muskel|wirbelsaule|schwangerschaft|reproduktion|leber|magen|darm|pankreas|fahrtrage|schmerz|pain/.test(text))return 'E';
    return 'X';
  };
  const differentialChapter=x=>{
    if(chapters.some(c=>c[0]===x.academyChapter))return x.academyChapter;
    const id=String(x.id||''); const t=norm(x.title);
    if(/reanimation|resuscitation/.test(t))return 'R';
    if(/stridor|atemwegsverleg|fremdkorper|larynx/.test(t))return 'A';
    if(/thoraxtrauma|lungenodem|pneumothorax|dyspnoe/.test(t))return 'B';
    if(/blutung|sepsis|schock/.test(t)&&!/intrakran/.test(t))return 'C';
    if(/hypogly|hypergly|glukose|ketoazidose|kopfverletzung/.test(t))return 'D';
    return ({Atmung:'B',Kreislauf:'C',Neurologie:'D',Abdomen:'E',Urologie:'E',Trauma:'E'})[x.group]||moduleChapter(x);
  };
  const guideline = x=>!String(x.category||'').startsWith('Schema');
  const articleGuideline = x=>/leitlinie|guideline|guidance/i.test(x.type||'');
  const validDoc = d=>d&&safeUrl(d.url);
  const docs = x=>list(x.links).filter(validDoc).length?list(x.links).filter(validDoc):safeUrl(x.documentUrl||x.sourceUrl)?[{title:'Dokument / Quelle öffnen',url:x.documentUrl||x.sourceUrl,note:''}]:[];
  const docLinks = items=>list(items).filter(validDoc).map(x=>`<a class="ac-document" href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener noreferrer">${icon('file')}<span><strong>${esc(x.title||'Dokument öffnen')}</strong>${x.note?`<small>${esc(x.note)}</small>`:''}</span>${icon('external')}</a>`).join('');
  const nav = (label,iconName,href,sub)=>`<a class="ac-tile" href="${href}"><span class="ac-tile-icon">${icon(iconName)}</span><h2>${esc(label)}</h2><span class="ac-tile-arrow">${icon('arrow')}</span></a>`;
  const search = (ph,id='ac-search')=>`<label class="ac-search">${icon('search')}<input id="${id}" type="search" placeholder="${esc(ph)}" aria-label="${esc(ph)}" autocomplete="off"></label>`;
  const tag = text=>`<span class="ac-tag">${esc(text)}</span>`;
  const empty = text=>`<div class="ac-empty">${esc(text)}</div>`;
  const heading = (eyebrow,title,sub)=>`<div class="ac-page-heading"><h1>${esc(title)}</h1></div>`;
  const section = (title,sub='')=>`<div class="ac-section-heading"><h2>${esc(title)}</h2></div>`;
  const editButton = (key,id,label='Bearbeiten')=>`<button type="button" class="ac-button ac-button-small ac-edit-only" data-ac-action="${esc(key)}" data-ac-id="${esc(id||'')}">${icon('edit')}${esc(label)}</button>`;
  const addButton=(key,label)=>`<button class="ac-button ac-button-outline ac-edit-only" data-ac-action="${key}" type="button">＋ ${esc(label)}</button>`;

  function create(ctx){
    const {API, D, renderModuleText, ost570CleanHtml, ost576Modal, ost574Pin, ost576ToggleEdit, ost576IsEditing, uploadMedia, showFeedback, ost573Toolbar, ost573BindRich} = ctx;
    const root=$('[data-main]');
    const cache=new Map(), failures=new Set();
    const navigation=ctx.navigation||{search:location.search,hash:location.hash,reload:()=>location.reload(),go:href=>location.assign(href)};
    let screen='home', params=new URLSearchParams(navigation.search), currentData={};
    const isEditing=()=>ost576IsEditing();
    async function request(path,options={},ms=7000){
      if(!API)throw Error('Kein Worker konfiguriert.');
      const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),ms);
      try{const r=await fetch(API+path,{cache:'no-store',...options,signal:controller.signal});
        if(!r.ok){const body=await r.json().catch(()=>({}));throw Error(body.error||`Worker HTTP ${r.status}`);}
        return await r.json();
      }finally{clearTimeout(timer);}
    }
    async function remote(name){const rows=await request(name==='articles'?'/articles':'/content/'+name);if(!Array.isArray(rows))throw Error('Ungültiger Datenbestand: '+name);return rows;}
    async function read(name){
      if(!cache.has(name))cache.set(name,(async()=>{
        try{return await remote(name);}catch{failures.add(name);}
        try{const r=await fetch(`data/${name}.json`,{cache:'no-store'});if(r.ok){const data=await r.json();if(Array.isArray(data))return data;}}catch{}
        return clone(list(D[name]));
      })());
      return cache.get(name);
    }
    async function load(names){const vals=await Promise.all(names.map(read));const data=Object.fromEntries(names.map((n,i)=>[n,vals[i]]));const custom=list(data.knowledgeModules).find(x=>x.id==='academy-category-settings');for(const c of list(custom?.categories)){if(c&&/^custom-[a-z0-9-]+$/.test(c.id)&&typeof c.title==='string'&&!chapters.some(a=>a[0]===c.id))chapters.push([c.id,c.title,c.title]);}return data;}
    async function mutate(name,base,transform){
      // Niemals einen statischen Fallback als vollständigen Worker-Datensatz zurückschreiben.
      if(!isEditing())throw Error('Bitte Bearbeitung freigeben.');
      const pin=sessionStorage.getItem('ost1020-editor-pin')||'';
      if(!pin)throw Error('Redaktions-PIN fehlt. Bearbeitung erneut freigeben.');
      let latest;try{latest=await remote(name);}catch(e){throw Error('Aktueller Worker-Bestand konnte nicht geladen werden. Nichts gespeichert. '+e.message);}
      if(base){const row=latest.find(x=>String(x.id)===String(base.id));
        if(base._template){if(row)throw Error('Der Lernentwurf wurde inzwischen übernommen. Seite neu laden.');}
        else if(!row||JSON.stringify(row)!==JSON.stringify(base))throw Error('Dieser Eintrag wurde inzwischen geändert. Bitte Seite neu laden.');
      }
      const next=transform(latest);
      await request('/content/'+name,{method:'PUT',headers:{'Content-Type':'application/json','X-Admin-Pin':pin},body:JSON.stringify(next)},20000);
      cache.delete(name);return true;
    }
    const reload=()=>navigation.reload();
    function updateStatus(){const msg=$('#ac-source');if(msg){msg.hidden=!failures.size;msg.textContent=failures.size?'Worker nicht vollständig erreichbar – gespeicherter Repository-Stand wird angezeigt. Änderungen sind nur mit erreichbarem Worker möglich.':'';}}
    function shell(active){
      screen=active;
      document.body.classList.add('ost-academy');document.body.classList.remove('desktop-has-sidebar');
      const old=$('.topbar');if(old)old.hidden=true;
      $('.ac-header')?.remove();$('.ac-footer')?.remove();
      const links=[['home','Start','home'],['practice','Ausbildung','clipboard'],['wissen','Wissen & Lernen','book'],['changes','Lehrmeinung','refresh']];
      const head=document.createElement('header');head.className='ac-header';
      head.innerHTML=`<div class="ac-header-inner"><a class="ac-brand" href="index.html"><span class="ac-brand-mark">${icon('book')}</span><span><strong>Wissenssammlung 1020</strong></span></a><nav class="ac-nav" aria-label="Hauptnavigation">${links.map(([id,label,ico])=>`<a href="${routes[id]}"${id===active?' class="is-active" aria-current="page"':''}>${icon(ico)}<span>${label}</span></a>`).join('')}</nav></div>`;
      if(!$('.rs-platform-nav'))root.before(head);
      const sharedFooter=$('.rs-content-disclaimer');const foot=document.createElement(sharedFooter?'div':'footer');foot.className='ac-footer';
      foot.innerHTML=`<div class="ac-footer-inner"><div class="ac-footer-actions"><button class="ac-text-button" id="ac-feedback" type="button">Fehler melden</button><button class="ac-text-button" id="ac-toggle" type="button" aria-pressed="${isEditing()}">${icon('edit')} ${isEditing()?'Bearbeitung beenden':'Bearbeitung freigeben'}</button></div></div>`;
      if(sharedFooter){sharedFooter.classList.add("rs-footer-combined");sharedFooter.append(foot);}else {root.after(foot);if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",()=>{const footer=$('.rs-content-disclaimer');if(footer&&foot.isConnected){footer.classList.add("rs-footer-combined");footer.append(foot);}},{once:true});}
      $('#ac-feedback').onclick=showFeedback;
      $('#ac-toggle').onclick=async()=>{const was=isEditing();await ost576ToggleEdit();if(was!==isEditing())reload();};
      document.title=`RS-Ausbildung – ${links.find(x=>x[0]===active)?.[1]||'Ausbildungsportal'}`;
      root.innerHTML='<div id="ac-source" class="ac-source" role="status" hidden></div><div id="ac-content"><p class="ac-loading" role="status">Inhalte werden geladen …</p></div>';
      root.onclick=async e=>{const b=e.target.closest('[data-ac-action]');if(!b)return;e.preventDefault();e.stopPropagation();if(!isEditing())return;try{await handleAction(b.dataset.acAction,b.dataset.acId,b);}catch(err){window.RSDialog.notice(err.message||'Aktion fehlgeschlagen.');}};
    }
    const content=()=>$('#ac-content');
    const storedTemplates = rows=>{
      const known=new Set(rows.map(x=>String(x.id)));
      return [...rows,...templates.filter(x=>!known.has(x.id)).map(x=>({...clone(x),_template:true}))];
    };
    const knowledgeRecords = data=>{
      const modules=storedTemplates(list(data.knowledgeModules)).filter(x=>x.deleted!==true&&(!isArchived(x)||isEditing())&&(['learning','anatomy','pharm','mpg'].includes(x.module)||(x.module==='befund'&&['begriff-008','begriff-009','begriff-010','begriff-011','begriff-012'].includes(x.id))));
      const m=modules.map(x=>({x,store:'knowledgeModules',chapter:moduleChapter(x),kind:x.module==='learning'?'Lerneinheit':x.module==='mpg'?'Gerätekunde':'Grundlagen',draft:isDraft(x,'knowledgeModules')}));
      const d=list(data.differential).filter(x=>x.deleted!==true&&(!isArchived(x)||isEditing())).map(x=>({x,store:'differential',chapter:differentialChapter(x),kind:x.knowledgeType==='disease'?'Krankheitsbild':x.knowledgeType==='basics'?'Grundlagen':'Leitsymptom',draft:isDraft(x,'differential')}));
      const a=list(data.algorithms).filter(x=>x.deleted!==true&&(!isArchived(x)||isEditing())&&!guideline(x)).map(x=>({x,store:'algorithms',chapter:chapters.some(c=>c[0]===x.academyChapter)?x.academyChapter:(x.id==='schema-fast'?'D':'X'),kind:'Merkhilfe',draft:isDraft(x,'algorithms')}));
      return [...m,...d,...a];
    };
    const learningTitle = r=>({'begriff-008':'Atemfrequenz (AF) – Begriff','begriff-009':'Herzfrequenz (HF) – Begriff','begriff-010':'Blutdruck (RR) – Begriff','begriff-011':'SpO₂ – Begriff','begriff-012':'Glasgow Coma Scale (GCS) – Begriff'}[r.x.id]&&!r.x.academyChapter?({'begriff-008':'Atemfrequenz (AF) – Begriff','begriff-009':'Herzfrequenz (HF) – Begriff','begriff-010':'Blutdruck (RR) – Begriff','begriff-011':'SpO₂ – Begriff','begriff-012':'Glasgow Coma Scale (GCS) – Begriff'}[r.x.id]):r.x.title)||'Ohne Titel';
    const summaryFor = r=>r.x.summary||r.x.academySummary||((r.x.articleHtml||r.x.body||r.x.explanation)?plain(r.x.articleHtml||r.x.body||r.x.explanation).replace(/\s+/g,' ').slice(0,145):'');
    const visibleKnowledge = r=>isEditing()||(!r.draft&&!isArchived(r.x));
    const sortLearning = (a,b)=>(a.kind==='Lerneinheit'?0:1)-(b.kind==='Lerneinheit'?0:1)||learningTitle(a).localeCompare(learningTitle(b),'de');
    function recordCard(r){return `<article class="ac-record ac-learning-record"><a class="ac-record-link" href="${esc(knowledgeUrl(r.chapter,r.store,r.x.id))}"><span class="ac-record-icon ac-chapter-${r.chapter}">${icon(r.kind==='Lerneinheit'?'brain':'book')}</span><span class="ac-record-copy">${isArchived(r.x)||r.draft?`<span class="ac-record-status">${isArchived(r.x)?'Archiviert':'Entwurf'}</span>`:''}<strong>${esc(learningTitle(r))}</strong></span>${icon('arrow')}</a>${editButton('edit-learning',r.store+':'+r.x.id)}</article>`;}
    const backLink=href=>`<a class="ac-back" href="${esc(href)}" aria-label="Zurück" title="Zurück">${icon('back')}</a>`;
    const learnNav=()=>`<nav class="ac-library-nav">${backLink('index.html')}</nav>`;
    // Move the existing, route-specific back link beside the page title.
    function alignBackWithHeading(){
      const page=content();
      const back=$(':scope > .ac-back, :scope > .ac-library-nav > .ac-back',page);
      const title=$(':scope > .ac-page-heading > h1, :scope > .ac-chapter-banner h2, :scope > .ac-article-head > h1, :scope > .ac-literature-detail > h1',page);
      if(!back||!title)return;
      const nav=back.closest('.ac-library-nav');
      const row=document.createElement('div');row.className='ac-title-row';
      title.before(row);row.append(back,title);
      if(nav&&!nav.children.length)nav.remove();
    }
    const topics=[['geraete','Geräte','monitor'],['werte','Vitalparameter & Schema','pulse'],['krankheiten','Krankheitsbilder','cardio']];
    const topicOf=x=>x.rsTopic||(x.module==='mpg'?'geraete':x.knowledgeType==='disease'?'krankheiten':
      /^(begriff-0(08|09|10|11|12)|academy-(af|spo2|puls|rr|bz|temperatur|rekap))$/.test(x.id)?'werte':'');
    const topicUrl=id=>'index.html?bereich='+encodeURIComponent(id);
    function topicPage(topic,records){
      const rows=records.filter(r=>topicOf(r.x)===topic[0]||topic[0]==='werte'&&r.store==='algorithms'&&!r.x.rsTopic).sort((a,b)=>learningTitle(a).localeCompare(learningTitle(b),'de'));
      content().innerHTML=backLink(routes.home)+heading('',topic[1],'')+
        '<div class="ac-toolbar">'+search('Thema suchen …')+addButton('add-learning','Lerneinheit hinzufügen')+'</div><div class="rs-topic-list"></div>'+
        (topic[0]==='geraete'?nav('Zum Skilltraining','graduation',routes.practice+'?tab=skills'):'');
      const render=()=>{
        const term=norm($('#ac-search').value.trim());
        const filtered=rows.filter(r=>norm([learningTitle(r),r.x.synonyms,summaryFor(r)].join(' ')).includes(term));
        const links=items=>items.map(r=>
          `<a href="${esc(knowledgeUrl(r.chapter,r.store,r.x.id)+'&bereich='+topic[0])}"><span>${icon(topic[2])}</span><strong>${esc(learningTitle(r))}${r.draft?' · Entwurf':''}</strong>${icon('arrow')}</a>`).join('')||empty(term?'Keine passenden Einträge.':'Hier sind noch keine Artikel freigegeben.');
        $('.rs-topic-list').innerHTML=topic[0]==='werte'?[...chapters.slice(0,5),['X','','Übergreifend']].map(([key,,label])=>{
          const items=filtered.filter(r=>key==='X'?!['A','B','C','D','E'].includes(r.chapter):r.chapter===key);
          if(!items.length&&(term||key==='X'))return '';
          return `<section><h2>${key==='X'?'':key+' · '}${esc(label)}</h2>${items.length?links(items):empty('Noch keine Einträge.')}</section>`;
        }).join('')||empty('Keine Treffer.'):links(filtered);
      };
      $('#ac-search').oninput=render;render();updateStatus();
    }
    function withStations(rows){
      const result=[...rows];
      for(const [letter,,label] of chapters.slice(0,5)){
        if(result.some(g=>g.rsStationChapter===letter))continue;
        const skills=letter==='B'?[{name:'Ambu-Beutel',stationId:'rs-beutel-b',description:'Übungsstation zur Beutel-Masken-Beatmung am Trainingsmodell.',
          sections:[{title:'Übungsablauf',items:['Material am Übungsplatz zuordnen','Anwendung nach freigegebener Anleitung üben','Rückmeldung mit der Übungsleitung besprechen']}]}]:[];
        result.push({name:letter+' · '+label,rsStationChapter:letter,skills});
      }
      return result;
    }
    // Old records have no persistent ID. Keep their first link when renaming a skill or group.
    function stationId(g,s){
      if(s.stationId)return s.stationId;
      // Compact, deterministic lookup key for existing skills, independent of list order.
      const key=JSON.stringify([g.name,s.name]);
      let n=2166136261;
      for(let i=0;i<key.length;i++)n=Math.imul(n^key.charCodeAt(i),16777619);
      return 's-'+(n>>>0).toString(36);
    }
    const stationLink=(g,s)=>routes.practice+'?tab=skills&station='+encodeURIComponent(stationId(g,s));
    async function stationView(groups){
      const matches=groups.flatMap((g,gi)=>list(g.skills).map((s,si)=>({g,s,gi,si}))).filter(({g,s})=>stationId(g,s)===params.get('station'));
      const back=backLink(routes.practice+'?tab=skills');
      if(matches.length!==1){content().innerHTML=back+empty('Station nicht eindeutig gefunden. Bitte die Skillübersicht öffnen.')+nav('Zurück zur Skillübersicht','graduation',routes.practice+'?tab=skills');return;}
      const editor=window.WISSEN_PLATFORM_AUTH?await fetch('/api/platform/me',{cache:'no-store'}).then(async response=>response.ok&&(await response.json()).permissions?.redaktion===true).catch(()=>false):isEditing();
      const {g,s,gi,si}=matches[0],url=new URL(stationLink(g,s),document.baseURI).href;
      const device=list(currentData.knowledgeModules).find(x=>x.id===s.deviceId&&!isArchived(x)&&!isDraft(x,'knowledgeModules'));
      const video=String(s.videoUrl||'').startsWith('https://')&&safeUrl(s.videoUrl),parts=list(s.sections).length?s.sections:[{title:'Ablauf',items:list(s.items)}];
      content().innerHTML=back+`<section class="rs-station"><h1>${esc(s.name)}</h1>
        <div class="rs-skill-actions">${device?`<a href="${esc('/wissen/'+knowledgeUrl(moduleChapter(device),'knowledgeModules',device.id))}">Geräteartikel</a>`:''}${video?`<a class="rs-solid" target="_blank" rel="noopener noreferrer" href="${esc(video)}">Anwendungsvideo ↗</a>`:''}
        ${editor?'<button id="rs-qr-open" type="button" aria-expanded="false" aria-controls="rs-qr-box">QR-Etikett</button>':''}${g.rsStationChapter?editButton('edit-practice-skill',gi+':'+si):''}</div>
        ${editor?`<div id="rs-qr-box" hidden><img alt="QR-Code zur Skillstation" width="216"><a download="RS-Skill.png">Etikett herunterladen</a><input aria-label="Stationslink" readonly value="${esc(url)}"></div>`:''}
        <div class="rs-skill-head"><strong>Übungscheck</strong><output aria-live="polite"></output></div><progress></progress>
        ${parts.map(sec=>`<section><h2>${esc(sec.title)}</h2>${list(sec.items).map(t=>`<label><input type="checkbox"><span>${esc(t)}</span></label>`).join('')}</section>`).join('')}
        <p>Nur für diese Übung. Die Häkchen werden nicht als Ausbildungsnachweis gespeichert.</p><div class="rs-skill-foot"><button id="rs-reset" type="button">Neu üben</button>
        <a href="${routes.practice}?tab=skills">Zurück zur Skillübersicht</a></div></section>`;
      const root=$('.rs-station'),checks=[...root.querySelectorAll('input[type=checkbox]')];
      const count=()=>{const n=checks.filter(i=>i.checked).length;root.querySelector('output').textContent=n+' von '+checks.length;const p=root.querySelector('progress');p.max=checks.length||1;p.value=n};
      count();root.onchange=count;
      $('#rs-reset').onclick=()=>{checks.forEach(i=>i.checked=false);count()};
      if(editor)$('#rs-qr-open').onclick=async e=>{
        const target=$('#rs-qr-box'),button=e.currentTarget;
        target.hidden=!target.hidden;button.setAttribute('aria-expanded',String(!target.hidden));
        if(target.hidden||target.querySelector('img').src)return;
        try{
          const {labelQR}=await import('./rs-qr.js');
          target.querySelector('a').download='RS-'+s.name.replace(/[^a-zA-Z0-9äöüÄÖÜß-]+/g,'-')+'.png';
          target.querySelector('a').href=target.querySelector('img').src=labelQR(url,s.name);
        }catch{target.querySelector('a').textContent='QR-Code nicht verfügbar. Bitte den Link kopieren.';target.querySelector('img').hidden=true}
      };
      updateStatus();
    }
    async function eveningPage(){
      const course=params.get('kurs'),room='/vitasim/?view=evening&mode=abend&resume=control&from=academy';
      const link=room+(course?'&kurs='+encodeURIComponent(course):'');
      content().innerHTML=backLink(course?routes.practice+'?tab=fortschritt#ac-course-'+encodeURIComponent(course):routes.practice)+heading('','Übungsabende','')+'<div id="rs-schedule">Termine werden geladen …</div>';
      const root=$('#rs-schedule');
      try{
        const res=await fetch('/api/platform/evenings',{cache:'no-store'});
        if(res.status===401){root.innerHTML=`<a class="rs-plan-link" href="${esc(link)}">Mit Raumcode öffnen</a>`;return;}
        if(!res.ok)throw Error();
        const plans=(await res.json()).filter(p=>!course||p.courseId===course);
        root.innerHTML=plans.length?`<div class="rs-education-list">${plans.map(p=>
          `<a href="${esc(link+'&plan='+encodeURIComponent(p.id))}"><time datetime="${esc(p.date)}">${esc(p.date.slice(5).split('-').reverse().join('.'))}<small>${esc(p.date.slice(0,4))}</small></time><div><strong>${esc(p.title)}</strong><small>${esc([p.startTime,p.course,p.minutes+' Min.'].filter(Boolean).join(' · '))}</small></div><b>Ablauf starten</b>${icon('arrow')}</a>`
        ).join('')}</div>`:empty('Nichts geplant');
      }catch{root.textContent='Termine konnten nicht geladen werden.';}
    }
    function literatureTopics(all){
      const categories=[...new Set([...list(currentData.literatureCategories).map(x=>typeof x==='string'?x:x?.name),...all.flatMap(r=>tagsFor(r.x).filter(t=>list(r.x.tags).includes(t)||typeof r.x.tags==='string')),'Sonstiges'].filter(Boolean))];
      const aliases={'Notfallmedizin':/notfallmedizin|reanimation|sepsis|trauma|atemweg|airway|blutung|schmerz|pain|cardiac arrest|resuscitation|schlaganfall|stroke/i,'Anatomie & Physiologie':/anatomie|physiologie/i,'Pharmakologie':/pharmakologie|medikament|analgesie/i,'Diagnostik':/diagnostik|neurologie|schlaganfall|screening|ultraschall|ultrasound|stroke/i,'Ausbildung & Training':/ausbildung|training|simulation|crm|human factors|debriefing|briefing/i};
      const directMatch=(r,c)=>tagsFor(r.x).some(t=>norm(t)===norm(c))||norm(r.x.category)===norm(c)||(c==='Leitlinien & Studien'&&litType(r)==='Guideline')||!!aliases[c]?.test?.([r.x.title,...tagsFor(r.x)].join(' '));
      const topicMatches=(r,c)=>directMatch(r,c)||(c==='Sonstiges'&&!categories.some(k=>k!=='Sonstiges'&&directMatch(r,k)));
      return {categories,topicMatches};
    }
    function literatureShelf(){
      const all=litRows().filter(r=>!isDraft(r.x,r.store)&&!isArchived(r.x)).sort((a,b)=>String(b.x.year||'').localeCompare(String(a.x.year||'')));
      const root=$('#rs-lit');
      root.innerHTML=`<div class="rs-lit-bar"><h2>Literatur</h2><select aria-label="Literatur filtern"><option value="">Alle</option><option>Fachartikel</option><option>Guideline</option></select>
        <input type="search" aria-label="Literatur suchen" placeholder="Titel, Autor oder Thema …"></div>
        <div class="rs-education-list"></div><button type="button" class="ac-button ac-button-outline">Mehr anzeigen</button>
        ${isEditing()?nav('Literatur verwalten','book',literatureUrl()):''}`;
      const more=$('button',root),query=$('input',root),type=$('select',root);
      const {categories,topicMatches}=literatureTopics(all);
      const filters=document.createElement('div');filters.className='rs-lit-topics';
      $('.rs-lit-bar',root).after(filters);
      let limit=6,selected='';
      const labels=['',...categories.filter(c=>all.some(row=>topicMatches(row,c)))];
      for(const value of labels){
        const button=document.createElement('button');button.type='button';button.textContent=value||'Alle Themen';
        button.onclick=()=>{selected=value;limit=6;render();};filters.append(button);
      }
      function render(){
        [...filters.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(labels[i]===selected)));
        const rows=all.filter(r=>(!selected||topicMatches(r,selected))&&(!type.value||type.value===litType(r))&&norm([r.x.title,r.x.authors,r.x.journal,...tagsFor(r.x)].join(' ')).includes(norm(query.value.trim())));
        $('.rs-education-list',root).innerHTML=rows.slice(0,limit).map(r=>`<a href="${esc(literatureUrl(r.store==='articles'?'articles':'guidelines',r.x.id))}"><div><span class="rs-lit-name">${esc(r.x.title)}</span><small>${esc([litType(r),r.x.year].filter(Boolean).join(' · '))}</small></div>${icon('arrow')}</a>`).join('')||empty('Keine Beiträge gefunden.');
        more.hidden=rows.length<=limit;
      }
      type.onchange=query.oninput=()=>{limit=6;render();};more.onclick=()=>{limit+=6;render();};render();
    }
    async function home(){
      shell('home');currentData=await load(['knowledgeModules','differential','algorithms','changes','articles','literatureCategories']);
      const records=knowledgeRecords(currentData).filter(r=>!r.draft&&!isArchived(r.x));

      const topic=topics.find(t=>t[0]===params.get('bereich'));
      if(topic)return topicPage(topic,knowledgeRecords(currentData).filter(r=>visibleKnowledge(r)&&!isArchived(r.x)));
      const entries=[...topics.map(([id,label,ico])=>[topicUrl(id),label,ico]),
        ...chapters.slice(6,8).map(([id,title])=>[knowledgeUrl(id),title,id==='R'?'monitor':'brain']),
        [routes.changes,'Lehrmeinungsänderungen','refresh'],...chapters.slice(8).map(([id,title])=>[knowledgeUrl(id),title,'book'])];
      content().innerHTML=`<section class="rs-directory"><h1>Wissen</h1>${search('Begriff suchen …','ac-global-search')}
        <div id="ac-global-results" class="ac-results" hidden></div>
        <div class="rs-topic-grid">${entries.map(([url,label,ico])=>`<a href="${esc(url)}"><span>${icon(ico)}</span><strong>${esc(label)}</strong>${icon('arrow')}</a>`).join('')}</div>
        ${isEditing()?addButton('add-chapter','Kategorie hinzufügen'):''}
        ${window.WISSEN_PLATFORM_AUTH?'':nav('Ausbildung','clipboard',routes.practice)}
        <section id="rs-lit"></section></section>`;
      literatureShelf();
      const index=[...entries.map(([href,title])=>({title,text:title,type:'Bereich',href})),...records.map(r=>({title:learningTitle(r),text:[summaryFor(r),r.x.title,r.x.body,r.x.articleHtml,r.x.synonyms].join(' '),type:chapterName(r.chapter),href:knowledgeUrl(r.chapter,r.store,r.x.id)})),...list(currentData.articles).filter(x=>!isArchived(x)&&!isDraft(x,'articles')).map(x=>({title:x.title,text:[x.title,x.why,x.authors,...list(x.topics)].join(' '),type:'Literatur',href:literatureUrl('articles',x.id)})),...list(currentData.changes).filter(x=>x.active!==false&&!isArchived(x)&&!isDraft(x,'changes')).map(x=>({title:x.title,text:[x.title,x.old,x.new,x.category].join(' '),type:'Lehrmeinung',href:'lehrmeinung.html?id='+encodeURIComponent(x.id)})),...(window.WISSEN_PLATFORM_AUTH?[]:list(currentData.knowledgeModules)).filter(x=>x.module==='checklists'&&!isArchived(x)&&!isDraft(x,'knowledgeModules')).map(x=>({title:x.title,text:x.title,type:'Übungscheckliste',href:routes.practice+'?tab=checklisten#'+encodeURIComponent(x.id)})),...list(currentData.algorithms).filter(x=>guideline(x)&&!isArchived(x)&&!isDraft(x,'algorithms')).map(x=>({title:x.title,text:[x.title,x.source,x.explanation].join(' '),type:'Guideline',href:literatureUrl('guidelines',x.id)}))];
      $('#ac-global-search').oninput=e=>{const q=norm(e.target.value.trim()),out=$('#ac-global-results');out.hidden=q.length<2;if(out.hidden){out.innerHTML='';return;}const matches=index.filter(x=>norm(x.text+' '+x.title).includes(q)).sort((a,b)=>Number(norm(b.title).includes(q))-Number(norm(a.title).includes(q))).slice(0,12);out.innerHTML=matches.map(x=>`<a class="ac-result" href="${esc(x.href)}"><span><small>${esc(x.type)}</small><strong>${esc(x.title)}</strong></span>${icon('arrow')}</a>`).join('')||empty('Keine passenden Inhalte gefunden.');};
      updateStatus();
    }
    async function practice(){
      shell('practice');currentData=await load(['knowledgeModules','guide','skills','articles']);
      currentData={...currentData,skills:withStations(list(currentData.skills))};
      const requested=params.get('tab'),tab=['abend','dokumente','checklisten','simulation','fortschritt','rd','skills','literatur'].includes(requested)?requested:'home';
      const practiceUrl=(name)=>routes.practice+(name==='home'?'':'?tab='+name);
      if(tab==='abend'&&window.WISSEN_PLATFORM_AUTH)return eveningPage();
      const areas=[['checklisten','Übungschecklisten','clipboard'],['dokumente','Offizielle Dokumente','book'],['rd','RD Kenntnisse','book'],['skills','Skilltraining','graduation'],['fortschritt','Ausbildungsfortschritt','clock'],['literatur','Literatur','book']];
      if(window.WISSEN_PLATFORM_AUTH)areas.push(['abend','Übungsabende','clock']);
      const base=backLink(practiceUrl('home'))+heading('',areas.find(x=>x[0]===tab)?.[1]||(tab==='simulation'?'Bedienungsanleitung':'Ausbildung'),'');
      const resources=list(currentData.articles).filter(x=>!isArchived(x)&&!isDraft(x,'articles')&&list(x.topics).some(t=>/ausbildung|simulation|debriefing|human factors|crm/i.test(t)));
      const practiceArticle=id=>practiceUrl('literatur')+'&id='+encodeURIComponent(id);
      if(tab==='home'){
        const checks=list(currentData.knowledgeModules).filter(x=>['checklists','officialDocuments'].includes(x.module)&&!isArchived(x)&&!isDraft(x,'knowledgeModules'));
        const groups=list(currentData.skills);
        const index=[...checks.map(x=>({title:x.title,kind:x.module==='officialDocuments'?'Offizielle Dokumente':'Übungscheckliste',href:practiceUrl(x.module==='officialDocuments'?'dokumente':'checklisten')+'#'+encodeURIComponent(x.id)})),{title:'Ausbildungsfortschritt',kind:'Kurse und Checkpoints',href:practiceUrl('fortschritt')},...groups.flatMap((g,i)=>list(g.skills).map((sk,j)=>g.rsStationChapter?{title:sk.name,kind:'Skilltraining · '+g.name,href:stationLink(g,sk)}:{title:sk.name,kind:'RD Kenntnisse · '+g.name,href:practiceUrl('rd')+'#skill-'+i+'-'+j})),...resources.map(x=>({title:x.title,kind:'Ausbildungsliteratur',href:practiceArticle(x.id)}))];
        if(window.WISSEN_PLATFORM_AUTH)index.push({title:'Übungsabende',kind:'Termine',href:practiceUrl('abend')});
        const order=['fortschritt','checklisten','dokumente','skills','rd','abend','literatur'];
        content().innerHTML=`<div class="rs-directory"><h1>Ausbildung</h1>
          ${search('Ausbildung durchsuchen …','ac-practice-search')}<div id="ac-practice-results" class="ac-results" hidden></div>
          <div class="rs-topic-grid rs-equal">${areas.sort(([a],[b])=>order.indexOf(a)-order.indexOf(b)).map(([id,label,ico])=>
            `<a href="${practiceUrl(id)}"><span>${icon(ico)}</span><strong>${label}</strong>${icon('arrow')}</a>`).join('')}</div></div>`;
        $('#ac-practice-search').oninput=e=>{const q=norm(e.target.value.trim()),out=$('#ac-practice-results');out.hidden=q.length<2;out.innerHTML=out.hidden?'':index.filter(x=>norm(x.title+' '+x.kind).includes(q)).slice(0,20).map(x=>`<a class="ac-result" href="${esc(x.href)}"><span><small>${esc(x.kind)}</small><strong>${esc(x.title)}</strong></span>${icon('arrow')}</a>`).join('')|| (out.hidden?'':empty('Keine passenden Inhalte gefunden.'));};
      }else if(tab==='fortschritt'){
        await progressPage(base);
      }else if(tab==='literatur'){
        if(params.has('id')){
          currentData=await load(['knowledgeModules','differential','algorithms','articles','literatureCategories','changes']);
          renderLiterature(practiceUrl('literatur'));
        }else{
          content().innerHTML=base+`<div class="ac-toolbar">${search('Ausbildungsliteratur suchen …')}${addButton('add-literature','Fachbeitrag')}</div><div class="ac-panel ac-update-list" id="ac-practice-literature"></div>`;
          const render=()=>{const q=norm($('#ac-search').value.trim());$('#ac-practice-literature').innerHTML=resources.filter(x=>norm([x.title,x.authors,...list(x.topics)].join(' ')).includes(q)).map(x=>`<a class="ac-update" href="${esc(practiceArticle(x.id))}"><span class="ac-mini-icon">${icon('book')}</span><span><strong>${esc(x.title)}</strong></span>${icon('arrow')}</a>`).join('')||empty('Keine passende Literatur gefunden.');};$('#ac-search').oninput=render;render();
        }
      }else if(tab==='skills'||tab==='rd'){
        const groups=list(currentData.skills);
        if(tab==='skills'&&params.has('station'))return stationView(groups);
        const training=tab==='skills';
        content().innerHTML=base+`<div class="ac-toolbar">${search(training?'Skillstation suchen …':'RD Kenntnisse suchen …')}${training?'':addButton('add-skill-group','Gruppe hinzufügen')}</div><div class="ac-stack" id="ac-skills"></div>`;
        const render=()=>{const q=norm($('#ac-search').value.trim());$('#ac-skills').innerHTML=groups.map((g,gi)=>({g,gi})).filter(({g})=>!!g.rsStationChapter===training).sort((a,b)=>training?a.g.rsStationChapter.localeCompare(b.g.rsStationChapter):0).map(({g,gi})=>{const entries=list(g.skills).map((sk,si)=>({sk,si})).filter(({sk})=>!q||norm(g.name+' '+sk.name).includes(q));if(q&&!entries.length)return '';return `<section class="ac-panel ac-skill-group" data-skill-tone="${gi%4}"><div class="ac-panel-top"><span class="ac-mini-icon">${training?esc(g.rsStationChapter):icon('book')}</span><div><h2>${esc(training?chapterName(g.rsStationChapter):g.name)}</h2></div>${training?'':editButton('edit-skill-group',String(gi))}</div><div class="rs-education-list rs-skills">${entries.map(({sk,si})=>training?
          `<a href="${esc(stationLink(g,sk))}"><strong>${esc(sk.name)}</strong> ${icon('arrow')}</a>`:
          `<details class="ac-skill-item" id="skill-${gi}-${si}"><summary><strong>${esc(sk.name)}</strong>${icon("arrow")}</summary><div class="ac-skill-body">${(list(sk.sections).length?sk.sections:[{title:'Ablauf',items:list(sk.items)}]).map((sec,i)=>`<section data-skill-section="${i%3}"><h3>${esc(sec.title)}</h3><ul>${list(sec.items).map(item=>`<li>${esc(item)}</li>`).join('')}</ul></section>`).join('')}${editButton('edit-practice-skill',gi+':'+si)}</div></details>`).join('')||empty('Noch keine Skills vorhanden.')}</div>${isEditing()?editButton('add-practice-skill',String(gi),training?'Station hinzufügen':'Eintrag hinzufügen'):''}</section>`;}).join('')||empty('Keine Skills gefunden.');};$('#ac-search').oninput=render;render();
        if(!training&&/^#skill-\d+-\d+$/.test(location.hash)){
          const item=document.getElementById(location.hash.slice(1));
          if(item){item.open=true;item.scrollIntoView({block:'center'});}
        }
      }else if(tab==='checklisten'||tab==='dokumente'){
        const official=tab==='dokumente';
        const checks=list(currentData.knowledgeModules).filter(x=>x.module===(official?'officialDocuments':'checklists')&&x.deleted!==true&&(isEditing()||(!isArchived(x)&&!isDraft(x,'knowledgeModules'))));
        content().innerHTML=base+`<div class="ac-toolbar">${search(official?'Dokument suchen …':'Übungscheckliste suchen …')}${addButton('add-checklist',official?'Dokument hinzufügen':'Checkliste hinzufügen')}</div><div id="ac-checklists" class="ac-stack"></div>`;
        const render=()=>{const q=norm($('#ac-search').value);$('#ac-checklists').innerHTML=checks.filter(x=>norm(x.title+' '+x.summary).includes(q)).map(x=>`<article class="ac-panel ac-checklist" id="${esc(x.id)}"><div class="ac-panel-top"><span class="ac-mini-icon">${icon('clipboard')}</span><div>${isArchived(x)||isDraft(x,'knowledgeModules')?`<span class="ac-record-status">${isArchived(x)?'Archiviert':'Entwurf'}</span>`:''}<h2>${esc(x.title)}</h2></div>${editButton('edit-checklist',x.id)}</div>${docs(x).map((d,i)=>`<a class="ac-button ac-button-outline ac-check-open" href="${esc(safeUrl(d.url))}" target="_blank" rel="noopener noreferrer">Öffnen / Download${docs(x).length>1?' · '+esc(d.title||String(i+1)):''} ${icon('external')}</a>`).join('')||empty('Noch kein Dokument verlinkt.')}</article>`).join('')||empty(official?'Keine offiziellen Dokumente gefunden.':'Keine Checkliste gefunden.');};$('#ac-search').oninput=render;render();
      }else{
        const guide=list(currentData.guide).filter(x=>!isArchived(x));
        content().innerHTML=base+`<div class="ac-feature ac-feature-light"><span class="ac-tile-icon">${icon('monitor')}</span><div><span class="ac-kicker">SIMULATIONSSOFTWARE</span><h2>Bedienungsanleitung</h2><p>Von der Verbindung des Ausbildungstablets bis zum Einsatz der Simulationsgeräte.</p></div></div><div class="ac-toolbar">${section('Bedienung')}${addButton('add-guide','Abschnitt hinzufügen')}</div><div class="ac-stack">${guide.map((x,i)=>`<article class="ac-panel ac-guide" id="${esc(x.id)}"><div class="ac-panel-top"><span class="ac-step-index">${String(i+1).padStart(2,'0')}</span><div><h2>${esc(x.title)}</h2></div>${editButton('edit-guide',x.id)}</div><ol class="ac-steps">${list(x.steps).map((s,i)=>`<li><span>${i+1}</span><div>${esc(s)}</div></li>`).join('')}</ol>${x.body?`<div class="ac-rich">${renderModuleText(x.body)}</div>`:''}${docLinks(docs(x))}</article>`).join('')||empty('Noch keine Bedienungsschritte vorhanden.')}</div>`;
      }
      updateStatus();
      if(navigation.hash){try{const target=decodeURIComponent(navigation.hash.slice(1));setTimeout(()=>{const el=document.getElementById(target);if(el?.tagName==='DETAILS')el.open=true;el?.scrollIntoView({block:'start'});},50);}catch{}}
    }
    async function progressPage(base){
      const model=await import('./training-progress.mjs');
      content().innerHTML=base+'<div id="ac-progress" class="ac-progress"><p role="status">Kurse werden geladen …</p></div>';
      const host=$('#ac-progress');
      let state,account={};
      if(!window.WISSEN_PLATFORM_AUTH){host.innerHTML=empty('Ausbildungsfortschritt ist im Hauptportal verfügbar.');return;}
      try{
        const accountRequest=fetch('/api/platform/me',{cache:'no-store'}).then(r=>r.ok?r.json():{}).catch(()=>({}));
        [state,account]=await Promise.all([request('/progress'),accountRequest]);
      }catch(e){host.innerHTML=empty('Kurse nicht verfügbar: '+e.message);return;}
      const canEdit=()=>!!account?.permissions?.redaktion&&isEditing();
      const courses=()=>state.items;
      const button=(action,label,course='',point='')=>`<button class="ac-button ac-button-outline" type="button" data-progress-action="${action}" data-course="${esc(course)}" data-point="${esc(point)}">${esc(label)}</button>`;
      async function save(next){
        if(!canEdit())throw Error('Bitte Bearbeitung freigeben.');
        const items=model.validateCourses(next);
        state=await request('/progress',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({sha:state.sha,items})},20000);
      }
      let displayedDay,observer;
      function draw(){
        observer?.disconnect();
        displayedDay=model.localToday();
        const rows=courses().slice().sort((a,b)=>a.exam.localeCompare(b.exam)||a.name.localeCompare(b.name,'de'));
        const edit=canEdit();
        const toolbar=`<div class="ac-progress-overview-head"><span class="ac-timebar-countdown">Stand ${fmtDate(displayedDay)}</span><div class="ac-progress-actions">${edit?button('manage','Kurse & Zeitstrahl bearbeiten'):account?.permissions?.redaktion?button('unlock','Bearbeitung freigeben'):''}</div></div>`;
        if(!rows.length){host.innerHTML=toolbar+'<div class="ac-panel ac-progress-empty"><h2>Noch kein Kurs angelegt</h2>'+ (edit?'<p>Lege einen Kurs mit Ausbildungsbeginn und Prüfungstermin an.</p>':'')+'</div>';return;}
        const countdown=(days,label)=>days===0?label+' heute':days>0?(days===1?'Noch 1 Tag':'Noch '+days+' Tage'):Math.abs(days)+(days===-1?' Tag':' Tage')+' vergangen';
        const number=n=>new Intl.NumberFormat('de-AT',{maximumFractionDigits:1}).format(n);
        const data=rows.map(c=>({c,t:model.timeline(c,displayedDay)}));
        const courseRow=({c,t})=>{
          const phases=model.phaseSegments(c,displayedDay).map(p=>`<div class="ac-phase" style="--col:${p.col};--span:${p.span};--lane:${p.lane};--phase-left:${p.barLeft}%;--phase-width:${p.barWidth}%" data-active="${p.active}"><div class="ac-phase-label"><strong>${esc(p.title)}</strong><small>${fmtDate(p.start)} – ${fmtDate(p.end)}${p.active?' · Aktuell':''}</small></div><div class="ac-phase-rail" aria-hidden="true"><span></span></div></div>`).join('');
          const groups=model.markerLabels(model.checkpointMarkers(t.points));
          const labelFor=m=>m.points.map(p=>p.title).join(' · ')+' · '+fmtDate(m.date);
          const markers=groups.map(m=>`<span class="ac-timebar-marker" style="--marker:${m.position}%" title="${esc(labelFor(m))}" aria-hidden="true"></span>`).join('');
          const labels=groups.map(m=>`<div class="ac-marker-label" data-marker-position="${m.position}" style="--label-left:${m.col-1}%;--label-width:${m.span}%;--lane:${m.lane}"><strong class="ac-marker-date">${fmtDate(m.date)}</strong>${m.points.map(p=>`<span>${esc(p.title)}</span>`).join('')}</div>`).join('');
          const leaders=groups.map(()=>'<span class="ac-marker-leader"><span></span></span>').join('');
          return `<article class="ac-panel ac-course-row" id="ac-course-${esc(c.id)}" style="--course-color:${model.courseColor(c)}"><div class="ac-course-head"><div class="ac-progress-row-title"><h3>${esc(c.name)}</h3><span>${esc(countdown(t.remaining,'Prüfung'))}</span></div><div class="ac-progress-actions"><strong class="ac-course-percent">${number(t.elapsed)} %</strong></div></div>${account.permissions?.redaktion||account.permissions?.admin?`<div class="rs-plan-route"><a href="${routes.practice}?tab=abend&kurs=${encodeURIComponent(c.id)}">Übungsabende →</a><a href="/vitasim/?view=evening&mode=abend&resume=control&liste=vorlagen&kurs=${encodeURIComponent(c.id)}">Vorlage wählen</a></div>`:''}<div class="ac-timeline-scroll"><div class="ac-timebar">${leaders?'<div class="ac-marker-leaders" aria-hidden="true">'+leaders+'</div>':''}${phases?'<div class="ac-phase-grid" aria-label="Übungsphasen">'+phases+'</div>':''}<div class="ac-timebar-track"><progress max="100" value="${t.elapsed}" aria-label="${esc(c.name)} – zeitlicher Ausbildungsfortschritt"></progress>${markers}</div>${labels?'<div class="ac-marker-labels">'+labels+'</div>':''}<div class="ac-timebar-dates"><span class="ac-course-date ac-course-date-start"><small>Ausbildungsbeginn</small><strong>${fmtDate(c.start)}</strong></span><span class="ac-course-date ac-course-date-exam"><small>Prüfung</small><strong>${fmtDate(c.exam)}</strong></span></div></div></div></article>`;
        };
        host.innerHTML=toolbar+`<section class="ac-course-overview" aria-labelledby="ac-course-overview-title"><div class="ac-progress-plan-title"><h2 id="ac-course-overview-title">Kursübersicht</h2></div><div class="ac-course-list">${data.map(courseRow).join('')}</div></section><p role="status" id="ac-progress-status"></p>`;
        const connectLabels=()=>{
          for(const row of host.querySelectorAll('.ac-timebar')){
            const bounds=row.getBoundingClientRect(),markers=row.querySelectorAll('.ac-timebar-marker'),leaders=row.querySelectorAll('.ac-marker-leader');
            row.querySelectorAll('.ac-marker-label').forEach((label,i)=>{
              const marker=markers[i].getBoundingClientRect(),rect=label.getBoundingClientRect();
              const g=model.markerLeader(marker.left+marker.width/2-bounds.left,marker.bottom-bounds.top,rect.left+rect.width/2-bounds.left,rect.top-bounds.top);
              leaders[i].dataset.straight=String(g.width===0);
              const style=leaders[i].style;
              for(const key of ['left','top','width','height'])style[key]=g[key]+'px';
              style.setProperty('--from',g.from+'px');style.setProperty('--to',g.to+'px');
              style.setProperty('--elbow',g.elbow+'px');
            });
          }
        };
        requestAnimationFrame(connectLabels);
        if(window.ResizeObserver){observer=new ResizeObserver(connectLabels);host.querySelectorAll('.ac-timebar').forEach(el=>observer.observe(el));}
      }
      function errorMessage(e){const line=$('#ac-progress-status',host);if(line)line.textContent=e.message;else window.RSDialog.notice(e.message);}
      let manager=null;
      function manageCourses(){
        if(manager?.open)return;
        const draft=structuredClone(courses());
        let selected=draft[0]?.id||'',dirty=false,saving=false;
        const colors=[['blue','Blau'],['teal','Türkis'],['purple','Violett'],['red','Rot'],['orange','Orange'],['green','Grün'],['slate','Grau']];
        const dialog=document.createElement('dialog');manager=dialog;dialog.className='ac-course-manager';dialog.setAttribute('aria-labelledby','ac-course-manager-title');
        dialog.innerHTML='<header class="ac-manager-header"><h2 id="ac-course-manager-title">Kurse &amp; Zeitstrahl bearbeiten</h2><button class="ac-button ac-button-outline" type="button" data-manager="close" aria-label="Schließen">×</button></header><form novalidate><div class="ac-manager-layout"><aside class="ac-manager-sidebar"></aside><div class="ac-manager-detail"></div></div><footer class="ac-manager-footer"><p role="status" data-manager-status></p><button class="ac-button ac-button-outline" type="button" data-manager="close">Abbrechen</button><button class="ac-button ac-button-primary" type="submit">Änderungen speichern</button></footer></form>';
        document.body.append(dialog);
        const focus=document.activeElement,form=$('form',dialog),side=$('.ac-manager-sidebar',dialog),detail=$('.ac-manager-detail',dialog),status=$('[data-manager-status]',dialog);
        const active=()=>draft.find(c=>c.id===selected);
        const option=(value,label,current)=>`<option value="${esc(value)}" ${value===current?'selected':''}>${esc(label)}</option>`;
        const markDirty=()=>{dirty=true;status.textContent='Ungespeicherte Änderungen';};
        const action=(act,label,id='')=>`<button class="ac-button ${act==='add-course'?'ac-button-primary':'ac-button-outline'}" type="button" data-manager="${act}" data-id="${esc(id)}">${esc(label)}</button>`;
        function renderSidebar(){
          side.innerHTML=`<div class="ac-manager-course-list">${draft.map(c=>`<button type="button" data-manager="select" data-id="${esc(c.id)}" class="ac-manager-course-choice ${c.id===selected?'is-active':''}" ${c.id===selected?'aria-current="true"':''}><span style="background:${model.courseColor(c)}"></span><strong>${esc(c.name||'Neuer Kurs')}</strong></button>`).join('')}</div>${action('add-course','＋ Neuer Kurs')}`;
        }
        function datePreview(c,p){
          try{if(p.anchor!=='fixed'&&(!Number.isInteger(p.days)||p.days<0))return 'Ungültiger Abstand';const date=model.checkpointDate(c,p);if(model.dayNumber(date)<model.dayNumber(c.start)||model.dayNumber(date)>model.dayNumber(c.exam))return 'Außerhalb des Kurszeitraums';return fmtDate(date);}catch{return '–';}
        }
        function phasePreview(c,p){
          try{model.validatePhaseDates(c,p);return (model.dayNumber(p.end)-model.dayNumber(p.start)+1)+' Kalendertage';}
          catch(e){return e.message;}
        }
        function renderDetail(){
          const c=active();if(!c){detail.innerHTML=empty('Lege einen Kurs an, um Meilensteine und Übungsphasen zu planen.');return;}
          detail.innerHTML=`<div class="ac-manager-fields"><label class="ac-manager-wide">Kursbezeichnung<input type="text" data-course-field="name" value="${esc(c.name)}" maxlength="120" required></label><label>Ausbildungsbeginn<input type="date" data-course-field="start" value="${esc(c.start)}" required></label><label>Prüfungstermin<input type="date" data-course-field="exam" value="${esc(c.exam)}" required></label><label>Balkenfarbe<select data-course-field="color">${colors.map(([v,l])=>option(v,l,c.color||'blue')).join('')}</select></label><div class="ac-manager-color-preview" style="--course-color:${model.courseColor(c)}" aria-hidden="true"></div></div><div class="ac-manager-points-head"><h3>Meilensteine</h3>${action('add-point','＋ Meilenstein')}</div><div class="ac-manager-points">${c.points.map(p=>{
            const fixed=p.anchor==='fixed',unit=p._unit||(p.days%7===0?'weeks':'days'),amount=p._amount??(unit==='weeks'?p.days/7:p.days);
            return `<div class="ac-manager-point" data-point-id="${esc(p.id)}"><label class="ac-manager-wide">Beschreibung<input data-point-field="title" value="${esc(p.title)}" type="text" maxlength="160" required></label><label>Zeitbezug<select data-point-field="anchor">${[['exam','Vor der Prüfung'],['start','Nach Ausbildungsbeginn'],['fixed','Fixes Datum']].map(([v,l])=>option(v,l,p.anchor)).join('')}</select></label>${fixed?`<label>Datum<input type="date" data-point-field="date" value="${esc(p.date||'')}" required></label>`:`<label>Abstand<input type="number" min="0" max="3650" step="1" data-point-field="amount" value="${Number.isFinite(amount)?amount:''}" required></label><label>Einheit<select data-point-field="unit">${option('weeks','Wochen',unit)}${option('days','Tage',unit)}</select></label>`}<div class="ac-manager-preview"><small>Datum am Zeitstrahl</small><strong data-preview>${esc(datePreview(c,p))}</strong></div>${action('remove-point','Entfernen',p.id)}</div>`;
          }).join('')||empty('Noch keine Meilensteine.')}</div><div class="ac-manager-points-head"><h3>Übungsphasen</h3>${action('add-phase','＋ Übungsphase')}</div><div class="ac-manager-points">${(c.phases||[]).map(p=>`<div class="ac-manager-point" data-phase-id="${esc(p.id)}"><label class="ac-manager-wide">Beschreibung<input data-phase-field="title" value="${esc(p.title)}" type="text" maxlength="160" required placeholder="z. B. Üben für Zertifizierung an den OST"></label><label>Von<input type="date" data-phase-field="start" value="${esc(p.start)}" required></label><label>Bis<input type="date" data-phase-field="end" value="${esc(p.end)}" required></label><div class="ac-manager-preview"><small data-phase-preview>${esc(phasePreview(c,p))}</small></div>${action('remove-phase','Entfernen',p.id)}</div>`).join('')||empty('Noch keine Übungsphasen.')}</div><div class="ac-manager-delete">${action('remove-course','Kurs löschen',c.id)}</div>`;
        }
        const render=()=>{renderSidebar();renderDetail();};
        const refreshPreviews=()=>{const c=active();if(!c)return;for(const row of detail.querySelectorAll('[data-point-id]')){const p=c.points.find(x=>x.id===row.dataset.pointId);$('[data-preview]',row).textContent=datePreview(c,p);}for(const row of detail.querySelectorAll('[data-phase-id]')){const p=c.phases.find(x=>x.id===row.dataset.phaseId);$('[data-phase-preview]',row).textContent=phasePreview(c,p);}};
        detail.addEventListener('input',e=>{
          const el=e.target,c=active();if(!c)return;
          if(el.dataset.courseField){
            c[el.dataset.courseField]=el.value;markDirty();refreshPreviews();
            if(el.dataset.courseField==='color'){$('.ac-manager-color-preview',detail).style.setProperty('--course-color',model.courseColor(c));renderSidebar();}
            if(el.dataset.courseField==='name')renderSidebar();
            return;
          }
          if(el.dataset.phaseField){
            const p=(c.phases||[]).find(x=>x.id===el.closest('[data-phase-id]')?.dataset.phaseId);
            if(p){p[el.dataset.phaseField]=el.value;markDirty();refreshPreviews();}
            return;
          }
          const row=el.closest('[data-point-id]'),p=c.points.find(x=>x.id===row?.dataset.pointId),key=el.dataset.pointField;if(!p||!key)return;
          if(key==='anchor'){
            const oldDate=(()=>{try{return model.checkpointDate(c,p);}catch{return '';}})();
            p.anchor=el.value;
            if(p.anchor==='fixed')p.date=oldDate||c.exam;
            else {try{p.days=p.anchor==='exam'?model.dayNumber(c.exam)-model.dayNumber(oldDate):model.dayNumber(oldDate)-model.dayNumber(c.start);}catch{p.days=0;}delete p._unit;delete p._amount;}
            renderDetail();
          }else if(key==='amount'||key==='unit'){
            const amountEl=$('[data-point-field="amount"]',row),unitEl=$('[data-point-field="unit"]',row);
            p._amount=amountEl.value===''?NaN:Number(amountEl.value);p._unit=unitEl.value;p.days=p._amount*(p._unit==='weeks'?7:1);
          }else p[key]=el.value;
          markDirty();refreshPreviews();
        });
        async function close(){if(saving)return;if(dirty&&!await window.RSDialog.choice('Nicht gespeicherte Änderungen verwerfen?'))return;dialog.close();}
        dialog.addEventListener('cancel',e=>{e.preventDefault();void close();});
        dialog.addEventListener('close',()=>{dialog.remove();manager=null;if(focus?.isConnected)focus.focus({preventScroll:true});},{once:true});
        dialog.addEventListener('click',async e=>{
          const b=e.target.closest('[data-manager]');if(!b||saving)return;
          const act=b.dataset.manager,c=active();
          if(act==='close'){await close();return;}
          if(act==='select'){selected=b.dataset.id;render();return;}
          if(act==='add-course'){const today=model.localToday();const next={id:uid(),name:'',start:today,exam:'',color:colors[draft.length%colors.length][0],points:[],phases:[]};draft.push(next);selected=next.id;markDirty();render();$('[data-course-field="name"]',detail)?.focus();return;}
          if(!c)return;
          if(act==='add-point'){c.points.push({id:uid(),title:'',anchor:'exam',days:14,done:false});markDirty();renderDetail();detail.querySelectorAll('[data-point-field="title"]').item(c.points.length-1)?.focus();return;}
          if(act==='add-phase'){
            c.phases??=[];
            const today=model.localToday(),start=c.start&&c.exam&&today>=c.start&&today<=c.exam?today:c.start;
            c.phases.push({id:uid(),title:'',start,end:start});markDirty();renderDetail();
            detail.querySelectorAll('[data-phase-field="title"]').item(c.phases.length-1)?.focus();return;
          }
          if(act==='remove-phase'){if(!await window.RSDialog.choice('Diese Übungsphase entfernen?'))return;c.phases=c.phases.filter(p=>p.id!==b.dataset.id);}
          else if(act==='remove-point'){if(!await window.RSDialog.choice('Diesen Meilenstein entfernen?'))return;c.points=c.points.filter(p=>p.id!==b.dataset.id);}
          else if(act==='remove-course'){if(!await window.RSDialog.choice('Diesen Kurs samt seinen Meilensteinen und Übungsphasen löschen?'))return;draft.splice(draft.indexOf(c),1);selected=draft[0]?.id||'';}
          else return;
          markDirty();render();
        });
        form.addEventListener('submit',async e=>{
          e.preventDefault();if(saving)return;
          try{
            for(const c of draft){try{model.validateCourses([c]);}catch(err){selected=c.id;render();throw Error((c.name||'Neuer Kurs')+': '+err.message);}}
            saving=true;const submit=$('button[type="submit"]',dialog);submit.disabled=true;side.inert=true;detail.inert=true;status.textContent='Speichere …';
            await save(draft);dirty=false;dialog.close();draw();window.RSDialog.notice('Kurse, Meilensteine und Übungsphasen gespeichert.');
          }catch(err){status.textContent=err.message;const submit=$('button[type="submit"]',dialog);if(submit)submit.disabled=false;side.inert=false;detail.inert=false;}finally{saving=false;}
        });
        render();dialog.showModal();
      }
      host.onclick=async e=>{
        const b=e.target.closest('[data-progress-action]');if(!b)return;
        const action=b.dataset.progressAction;
        if(action==='unlock'){await ost576ToggleEdit();reload();return;}
        if(!canEdit())return;
        try{if(action==='manage')manageCourses();}catch(e){errorMessage(e);}
      };
      draw();
      // Recompute when the Austrian calendar date changes, including in an open tab.
      const clock=setInterval(()=>{if(!host.isConnected){clearInterval(clock);observer?.disconnect();return;}if(displayedDay!==model.localToday()&&!manager?.open&&!$('.ost576-modal-backdrop')&&!host.querySelector('button:disabled'))draw();},30000);
    }
    function relatedLinks(r){
      const rows=knowledgeRecords(currentData);
      return [...list(r.x.related),...litRows().filter(l=>list(l.x.related).some(ref=>refMatch(ref,r))&&!list(r.x.related).some(ref=>refMatch(ref,l))).map(l=>({type:l.store,id:l.x.id}))].map(ref=>{
        if(ref.type==='articles'){const x=list(currentData.articles).find(x=>String(x.id)===String(ref.id));return x&&!isArchived(x)&&(!isDraft(x,'articles')||isEditing())?{title:x.title,kind:'Literatur',href:literatureUrl('articles',x.id)}:null;}
        if(ref.type==='algorithms'){const x=list(currentData.algorithms).find(x=>String(x.id)===String(ref.id));if(x&&guideline(x)&&!isArchived(x)&&(!isDraft(x,'algorithms')||isEditing()))return {title:x.title,kind:'Guideline',href:literatureUrl('guidelines',x.id)};}
        if(ref.type==='knowledgeModules'){const x=list(currentData.knowledgeModules).find(x=>String(x.id)===String(ref.id));if(x?.module==='checklists'&&!isArchived(x)&&(!isDraft(x,'knowledgeModules')||isEditing()))return {title:x.title,kind:'Übungscheckliste',href:routes.practice+'?tab=checklisten#'+encodeURIComponent(x.id)};}
        if(ref.type==='changes'){const x=list(currentData.changes).find(x=>String(x.id)===String(ref.id));if(x&&!isArchived(x)&&x.active!==false&&(!isDraft(x,'changes')||isEditing()))return {title:x.title,kind:'Lehrmeinung',href:'lehrmeinung.html?id='+encodeURIComponent(x.id)};}
        const found=rows.find(y=>y.store===ref.type&&String(y.x.id)===String(ref.id)&&visibleKnowledge(y));return found?{title:learningTitle(found),kind:'Weiterlernen',href:knowledgeUrl(found.chapter,found.store,found.x.id)}:null;
      }).filter(Boolean);
    }
    function renderRelated(r){const links=relatedLinks(r);return links.length?`<section class="ac-panel ac-article-section"><h2>Passende Inhalte</h2>${links.map(x=>`<a class="ac-document" href="${esc(x.href)}">${icon('book')}<span><small>${esc(x.kind)}</small><strong>${esc(x.title)}</strong></span>${icon('arrow')}</a>`).join('')}</section>`:'';}
    function renderLearningDetail(r){
      const x=r.x, ch=r.chapter;
      const sourceContent=x.sources||x.source||'';
      const body=r.store==='differential'?(x.articleHtml||x.theory||x.info||''):r.store==='algorithms'?(x.explanation||''):(x.body||'');
      const extras=r.store==='differential'?Object.entries(x.quickInfo||{}).filter(([,v])=>v?.visible&&v.html).map(([,v])=>`<section class="ac-panel ac-article-section"><h2>${esc(v.title||'Beurteilung')}</h2><div class="ac-rich">${ost570CleanHtml(v.html)}</div></section>`).join(''):'';
      const refs=list(x.editorialSources).filter(safeUrl).map(url=>({title:url,url}));
      const image=/^assets\/[a-zA-Z0-9._/-]+$/.test(String(x.image||''))?x.image:safeUrl(x.image||x.imageUrl);
      return `${backLink(topics.some(t=>t[0]===params.get('bereich'))?topicUrl(params.get('bereich')):chapters.slice(6).some(c=>c[0]===ch)?knowledgeUrl(ch):routes.home)}<article class="ac-article-head"><div class="ac-meta">${esc(ch==='X'?'ÜBERGREIFEND':ch+' · '+chapterName(ch).toUpperCase())} · ${esc(r.kind)}${x.academyMinutes?' · '+esc(x.academyMinutes)+' MIN.':''}</div><h1>${esc(learningTitle(r))}</h1>${editButton('edit-learning',r.store+':'+x.id)}</article>${isArchived(x)?'<div class="ac-draft-note"><strong>Archivierter Eintrag – nicht öffentlich sichtbar.</strong><p>In der Redaktion kann der Status wieder geändert werden.</p></div>':r.draft?'<div class="ac-draft-note"><strong>Redaktioneller Entwurf – nicht fachlich freigegeben.</strong><p>Nur in der freigegebenen Bearbeitungsansicht sichtbar. Inhalte und Quellen vor Veröffentlichung prüfen.</p></div>':''}<section class="ac-panel ac-article-section ac-rich">${image?`<figure><img src="${esc(image)}" alt="${esc(x.imageCaption||x.title)}" loading="lazy">${x.imageCaption?`<figcaption>${esc(x.imageCaption)}</figcaption>`:''}</figure>`:''}${body?renderModuleText(body):empty('Zu diesem Eintrag ist noch kein Artikeltext hinterlegt.')}${r.store==='algorithms'&&list(x.steps).length?`<ol>${list(x.steps).map(s=>`<li>${esc(s)}</li>`).join('')}</ol>`:''}</section>${extras}${x.academyPractice?`<section class="ac-panel ac-article-section ac-practice-block"><div class="ac-section-label">${icon('clipboard')} PRAXISBEZUG</div><h2>Vom Wissen zur Anwendung</h2><div class="ac-rich">${renderModuleText(x.academyPractice)}</div></section>`:''}${x.academyQuestion?`<section class="ac-panel ac-article-section"><div class="ac-section-label">${icon('brain')} WISSENSCHECK</div><h2>${esc(x.academyQuestion)}</h2><details class="ac-answer"><summary>Antwort anzeigen</summary><div class="ac-rich">${renderModuleText(x.academyAnswer||'Noch keine Musterantwort hinterlegt.')}</div></details></section>`:''}${renderRelated(r)}${sourceContent||refs.length||docs(x).length?`<section class="ac-panel ac-article-section"><h2>Quellen & weiterführende Informationen</h2><div class="ac-rich">${sourceContent?renderModuleText(sourceContent):''}</div>${docLinks([...refs,...docs(x)])}${x.lastReviewed?`<p class="ac-muted">Letzte fachliche Prüfung: ${esc(fmtDate(x.lastReviewed))}</p>`:''}</section>`:''}`;
    }
    const groups=['Grundlagen','Praxis','Geräte','Notfälle','Literatur'];
    const groupOf=r=>groups.includes(r.x.academyGroup)?r.x.academyGroup:r.kind==='Gerätekunde'?'Geräte':r.store==='differential'&&r.kind!=='Grundlagen'?'Notfälle':r.kind==='Merkhilfe'||/heimlich|beatmungsbeutel|management|ganzkörperuntersuchung/i.test(r.x.title||'')?'Praxis':'Grundlagen';
    const litRows=()=>[...list(currentData.articles).map(x=>({x,store:'articles'})),...list(currentData.algorithms).filter(guideline).map(x=>({x,store:'algorithms'}))].filter(r=>r.x.deleted!==true&&(isEditing()||(!isArchived(r.x)&&!isDraft(r.x,r.store))));
    const refMatch=(ref,r)=>ref.type===r.store&&String(ref.id)===String(r.x.id);
    const litChapters=r=>{const explicit=list(r.x.academyChapters);if(explicit.length)return explicit;const linked=knowledgeRecords(currentData).filter(k=>list(k.x.related).some(ref=>refMatch(ref,r))||list(r.x.related).some(ref=>refMatch(ref,k))).map(k=>k.chapter);return linked.length?[...new Set(linked)]:[moduleChapter(r.x)];};
    const litCard=r=>`<article class="ac-record"><a class="ac-record-link" href="${literatureUrl(r.store==='articles'?'articles':'guidelines',r.x.id)}"><span class="ac-record-icon">${icon('book')}</span><span class="ac-record-copy">${isArchived(r.x)||isDraft(r.x,r.store)?`<span class="ac-record-status">${isArchived(r.x)?'Archiviert':'Entwurf'}</span>`:''}<strong>${esc(r.x.title)}</strong><small>${esc(plain(r.x.why||r.x.explanation||r.x.authors||'').slice(0,150))}</small></span>${icon('arrow')}</a>${editButton(r.store==='articles'?'edit-literature':'edit-guideline',r.x.id)}</article>`;
    async function knowledge(){
      shell('wissen');currentData=await load(['knowledgeModules','differential','algorithms','articles','literatureCategories','changes']);
      if(params.get('tab')==='literatur'){renderLiterature();updateStatus();return;}
      const records=knowledgeRecords(currentData), valid=chapters.some(c=>c[0]===params.get('kapitel'))?params.get('kapitel'):'A';
      const selected=records.find(r=>String(r.x.id)===params.get('id')&&r.store===params.get('quelle'));
      if(params.has('id')){
        content().innerHTML=(selected&&visibleKnowledge(selected)?renderLearningDetail(selected):`${backLink(routes.home)}${empty('Dieser Lernartikel ist nicht verfügbar oder noch nicht freigegeben.')}`);

        if(selected&&visibleKnowledge(selected)&&topicOf(selected.x)==='geraete'){
          const groups=withStations(list(await read('skills'))).filter(g=>g.rsStationChapter);
          const buttons=groups.flatMap(g=>list(g.skills).filter(sk=>sk.deviceId===selected.x.id).map(sk=>`<a class="rs-plan-link" href="${esc(stationLink(g,sk))}">Skill starten · ${esc(sk.name)}</a>`));
          if(!buttons.length)buttons.push(nav('Zum Skilltraining','graduation',routes.practice+'?tab=skills'));
          content().insertAdjacentHTML('beforeend',`<div class="rs-plan-route">${buttons.join('')}</div>`);
        }
        updateStatus();return;
      }
      if(!params.has('kapitel')||chapters.slice(0,5).some(c=>c[0]===valid)){
        location.replace(routes.home);return;
      }
      content().innerHTML=learnNav()+`<div class="ac-chapter-banner ac-chapter-${valid}"><div><span class="ac-kicker">Nachschlagen</span><h2>${['A','B','C','D','E'].includes(valid)?valid+' – '+esc(chapters.find(c=>c[0]===valid)[1]):esc(chapterName(valid))}</h2></div></div><div class="ac-toolbar">${search('Lernkapitel durchsuchen …')}${addButton('add-learning','Lernartikel')}${addButton('add-literature','Fachbeitrag')}${addButton('add-guideline','Guideline')}</div><div class="ac-learning-filters">${['Alle',...groups,...(isEditing()?['Entwürfe']:[])].map((g,i)=>`<button type="button" data-ac-kind="${i?g:'all'}" class="ac-chip ${i?'':'is-active'}">${g}</button>`).join('')}</div><div id="ac-learning-list"></div>`;
      let filter='all';
      const render=()=>{const q=norm($('#ac-search').value.trim());const matching=records.filter(r=>r.chapter===valid&&visibleKnowledge(r)&&(!q||norm(learningTitle(r)+' '+summaryFor(r)).includes(q))).sort(sortLearning);const literature=litRows().filter(r=>litChapters(r).includes(valid)&&(!q||norm(r.x.title+' '+r.x.why+' '+r.x.explanation).includes(q)));const sections=groups.map(g=>{if(filter!=='all'&&filter!==g&&filter!=='Entwürfe')return '';const rows=g==='Literatur'?literature.filter(r=>filter!=='Entwürfe'||isDraft(r.x,r.store)).map(litCard):matching.filter(r=>groupOf(r)===g&&(filter!=='Entwürfe'||r.draft)).map(recordCard);return rows.length?section(g)+`<div class="ac-group-list">${rows.join('')}</div>`:'';});$('#ac-learning-list').innerHTML=sections.join('')||empty('Keine passenden freigegebenen Inhalte gefunden.');};
      $('#ac-search').oninput=render;
      $$('[data-ac-kind]').forEach(b=>b.onclick=()=>{filter=b.dataset.acKind;$$('[data-ac-kind]').forEach(x=>x.classList.toggle('is-active',x===b));render();});
      render();updateStatus();
    }
    const tagsFor=x=>[...new Set([...list(x.tags),...(typeof x.tags==='string'?x.tags.split(',').map(s=>s.trim()):[]),...list(x.topics)])].filter(Boolean);
    const articleUrl=x=>safeUrl(x.freeUrl)||safeUrl(x.publisherUrl)||(x.doi?safeUrl('https://doi.org/'+String(x.doi).replace(/^https?:\/\/doi\.org\//,'')):'');
    const litType=r=>r.store==='algorithms'||articleGuideline(r.x)?'Guideline':'Fachartikel';
    function renderLiterature(returnTo=literatureUrl()){
      const mode=params.get('typ')||'all',id=params.get('id');
      const all=litRows();
      const selected=id?(all.find(r=>String(r.x.id)===id&&r.store===(mode==='guidelines'?'algorithms':'articles'))||all.find(r=>String(r.x.id)===id)):null;
      const base=backLink(returnTo===literatureUrl()?'index.html':returnTo)+heading('','Literatursammlung','');
      if(id){if(!selected){content().innerHTML=base+empty('Dieser Literatureintrag ist nicht verfügbar.');return;}const {x,store}=selected;
        const linked=knowledgeRecords(currentData).filter(r=>visibleKnowledge(r)&&(list(r.x.related).some(ref=>ref.type===store&&String(ref.id)===String(x.id))||list(x.related).some(ref=>refMatch(ref,r))));
        content().innerHTML=`${backLink(returnTo)}<article class="ac-panel ac-literature-detail">${isArchived(x)||isDraft(x,store)?`<span class="ac-record-status">${isArchived(x)?'Archiviert':'Entwurf'}</span>`:''}<h1>${esc(x.title)}</h1><p class="ac-muted">${esc([x.authors,x.journal,x.year].filter(Boolean).join(' · '))}</p>${editButton(store==='articles'?'edit-literature':'edit-guideline',x.id)}<div class="ac-tags">${tagsFor(x).map(tag).join('')}</div>${x.why||x.explanation?`<div class="ac-rich">${renderModuleText(x.why||x.explanation)}</div>`:''}${x.stand?`<p><strong>Stand:</strong> ${esc(x.stand)}</p>`:''}${x.source?`<div class="ac-rich"><strong>Quelle:</strong> ${renderModuleText(x.source)}</div>`:''}${x.doi?`<p class="ac-muted">DOI: ${esc(x.doi)}</p>`:''}${store==='articles'&&articleUrl(x)?`<a class="ac-button ac-button-primary" href="${esc(articleUrl(x))}" target="_blank" rel="noopener noreferrer">Originalartikel öffnen ${icon('external')}</a>`:''}${store==='algorithms'&&safeUrl(x.sourceUrl)?`<a class="ac-button ac-button-primary" href="${esc(safeUrl(x.sourceUrl))}" target="_blank" rel="noopener noreferrer">Originalquelle öffnen ${icon('external')}</a>`:''}${docLinks(docs(x))}${list(x.steps).length?`<ol>${list(x.steps).map(t=>`<li>${esc(t)}</li>`).join('')}</ol>`:''}${['background','checklists'].flatMap(k=>list(x.materials?.[k])).filter(validDoc).length?docLinks(['background','checklists'].flatMap(k=>list(x.materials?.[k]))):''}</article>${linked.length?section('Dazu passende Lernkapitel')+`<div class="ac-stack">${linked.map(recordCard).join('')}</div>`:''}`;return;}

      const {categories,topicMatches}=literatureTopics(all);
      const types=['Alle','Fachartikel','Guideline'];
      let type='Alle',cat='';
      const topicIcons={'Alle Themen':'library','Notfallmedizin':'pulse','Anatomie & Physiologie':'anatomy','Pharmakologie':'pill','Diagnostik':'search','Ausbildung & Training':'graduation','Leitlinien & Studien':'files','Sonstiges':'folder'};
      const tile=(attr,value,label,count,ico)=>`<button type="button" class="ac-lit-tile" ${attr}="${esc(value)}" aria-pressed="false"><span class="ac-filter-symbol">${icon(ico||topicIcons[label]||'folder')}</span><strong>${esc(label)}</strong><span class="ac-filter-count">${count}</span></button>`;
      content().innerHTML=base+`<div class="ac-toolbar">${search('Literatur, Guidelines, Autor oder Thema suchen …')}${addButton('add-literature','Fachbeitrag')}${addButton('add-guideline','Guideline')}${addButton('edit-categories','Kategorien bearbeiten')}</div><section class="ac-lit-filters ac-lit-v74"><h2>Themenbereiche</h2><div class="ac-lit-grid ac-topic-grid">${tile('data-lit-cat','','Alle Themen',all.length)}${categories.map(c=>tile('data-lit-cat',c,c,all.filter(r=>topicMatches(r,c)).length)).join('')}</div><div class="ac-lit-typebar" role="group" aria-label="Publikationstyp">${types.map(t=>tile('data-lit-type',t,t,all.filter(r=>t==='Alle'||litType(r)===t).length,t==='Guideline'?'clipboard':t==='Alle'?'library':'file')).join('')}</div><div class="ac-lit-controls"><button class="ac-button" type="button" id="ac-lit-reset">Filter zurücksetzen</button><label>Sortierung <select id="ac-lit-sort"><option value="date">Neueste zuerst</option><option value="title">Titel A–Z</option></select></label></div></section><div id="ac-literature-list" aria-live="polite"></div>`;
      const render=()=>{const q=norm($('#ac-search').value.trim()), matches=all.filter(r=>(type==='Alle'||litType(r)===type)&&(!cat||topicMatches(r,cat))&&(!q||norm([r.x.title,r.x.authors,r.x.journal,r.x.why,r.x.explanation,r.x.source,r.x.type,r.x.category,...tagsFor(r.x)].join(' ')).includes(q)));const date=r=>String(r.x.publishedAt||r.x.added||r.x.activeSince||r.x.year||'');matches.sort((a,b)=>$('#ac-lit-sort').value==='title'?a.x.title.localeCompare(b.x.title,'de'):date(b).localeCompare(date(a))||a.x.title.localeCompare(b.x.title,'de'));
        for(const [attr,value] of [['data-lit-type',type],['data-lit-cat',cat]])$$('['+attr+']').forEach(b=>b.setAttribute('aria-pressed',String(b.getAttribute(attr)===value)));
        $$('[data-lit-type]').forEach(b=>{const t=b.dataset.litType;b.querySelector('.ac-filter-count').textContent=all.filter(r=>(!cat||topicMatches(r,cat))&&(t==='Alle'||litType(r)===t)).length;});
        $('#ac-literature-list').innerHTML=section(matches.length+' Beiträge')+`<div class="ac-group-list">${matches.map(r=>`<article class="ac-record ac-lit-record"><a class="ac-record-link" href="${literatureUrl(r.store==='articles'?'articles':'guidelines',r.x.id)}"><span class="ac-record-icon">${icon(litType(r)==='Guideline'?'clipboard':'book')}</span><span class="ac-record-copy">${isArchived(r.x)||isDraft(r.x,r.store)?`<span class="ac-record-status">${isArchived(r.x)?'Archiviert':'Entwurf'}</span>`:''}<strong>${esc(r.x.title)}</strong><span class="ac-lit-meta">${esc(litType(r))}${r.x.year?' · '+esc(r.x.year):''}</span></span>${icon('arrow')}</a>${editButton(r.store==='articles'?'edit-literature':'edit-guideline',r.x.id)}</article>`).join('')||empty('Keine passenden Einträge gefunden.')}</div>`;};
      for(const [attr,set] of [['data-lit-type',v=>type=v],['data-lit-cat',v=>{cat=v;type='Alle';}]])$$('['+attr+']').forEach(b=>b.onclick=()=>{set(b.getAttribute(attr));render();});
      $('#ac-search').oninput=render;$('#ac-lit-sort').onchange=render;$('#ac-lit-reset').onclick=()=>{type='Alle';cat='';$('#ac-search').value='';render();};render();
    }
    async function changes(){
      shell('changes');currentData=await load(['changes','knowledgeModules','differential','articles','algorithms']);
      const rows=list(currentData.changes).filter(x=>x.deleted!==true&&(isEditing()||(!isArchived(x)&&x.active!==false&&!isDraft(x,'changes')))).sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
      const id=params.get('id'),x=id?rows.find(x=>String(x.id)===id):null;
      const base=heading('LEHRMEINUNG','Lehrmeinungsänderungen','Was hat sich geändert? Was bedeutet das für die praktische Tätigkeit?');
      if(id){content().innerHTML=`${backLink('lehrmeinung.html')}`+(x?`<article class="ac-article-head"><span class="ac-record-status">${esc(fmtDate(x.date))}${isArchived(x)||x.active===false?' · Archiviert':isDraft(x,'changes')?' · Entwurf':''}</span><h1>${esc(x.title)}</h1>${editButton('edit-change',x.id)}</article><div class="ac-compare"><section class="ac-panel"><span class="ac-kicker ac-muted">BISHER</span><div class="ac-rich">${renderModuleText(x.old||'Noch nicht hinterlegt.')}</div></section><section class="ac-panel ac-compare-new"><span class="ac-kicker">NEU</span><div class="ac-rich">${renderModuleText(x.new||'Noch nicht hinterlegt.')}</div></section></div>${x.academyPractice?`<section class="ac-panel ac-article-section"><h2>Bedeutung für die Praxis</h2><div class="ac-rich">${renderModuleText(x.academyPractice)}</div></section>`:''}<section class="ac-panel ac-article-section"><h2>Quelle & Gültigkeit</h2><div class="ac-rich">${renderModuleText(x.source||'Quelle noch nicht hinterlegt.')}${x.validity?renderModuleText(x.validity):'<p>Gültigkeit bitte anhand der freigegebenen Originalunterlage prüfen.</p>'}</div>${safeUrl(x.imageUrl)?`<img class="ac-change-image" src="${esc(safeUrl(x.imageUrl))}" alt="${esc(x.title)}">`:''}${safeUrl(x.sourceUrl)?docLinks([{title:'Originalquelle',url:x.sourceUrl}]):''}</section>${renderRelated({x,store:'changes'})}`:empty('Änderung nicht verfügbar.'));}
      else{content().innerHTML=backLink('index.html')+base+`<div class="ac-toolbar">${search('Lehrmeinungsänderungen suchen …')}${addButton('add-change','Änderung hinzufügen')}</div><div id="ac-change-list" class="ac-timeline"></div>`;const render=()=>{const q=norm($('#ac-search').value);$('#ac-change-list').innerHTML=rows.filter(x=>norm([x.title,x.category,x.old,x.new,x.source].join(' ')).includes(q)).map(x=>`<article class="ac-timeline-item"><span class="ac-timeline-dot" aria-hidden="true"></span><div class="ac-timeline-date">${esc(fmtDate(x.date))}</div><div class="ac-panel ac-change-card"><div class="ac-panel-top"><div>${isArchived(x)||x.active===false||isDraft(x,'changes')?`<span class="ac-record-status">${isArchived(x)||x.active===false?'Archiviert':'Entwurf'}</span>`:''}<h2><a href="lehrmeinung.html?id=${encodeURIComponent(x.id)}">${esc(x.title)}</a></h2></div>${editButton('edit-change',x.id)}</div>${x.new?`<p class="ac-muted">${esc(plain(x.new).replace(/\s+/g,' ').slice(0,210))}</p>`:''}<a class="ac-inline-link" href="lehrmeinung.html?id=${encodeURIComponent(x.id)}">Änderung ansehen ${icon('arrow')}</a></div></article>`).join('')||empty('Keine Änderungen vorhanden.');};$('#ac-search').oninput=render;render();}
      updateStatus();
    }
    const field=(key,label,value='',type='text',extra={})=>({key,label,value:value??'',type,...extra});
    const rich=(key,label,value='')=>field(key,label,value?renderModuleText(value):'','rich');
    const statusOf=(x,store)=>isArchived(x)?'archived':isDraft(x,store)?'draft':'published';
    const statusField=(x,store)=>field('status','Redaktioneller Status',x?statusOf(x,store):'draft','select',{options:[{value:'draft',label:'Entwurf – nicht veröffentlicht'},{value:'published',label:'Freigegeben / veröffentlicht'},{value:'archived',label:'Archiviert – nicht sichtbar'}]});
    const existing=(name,id)=>list(currentData[name]).find(x=>String(x.id)===String(id));
    function cleanTextValues(vals,keys){const out={};for(const k of keys)if(k in vals)out[k]=String(vals[k]??'').trim();return out;}
    function validLink(v,label){if(String(v||'').trim()&&!safeUrl(v))throw Error(label+': Bitte eine gültige HTTP(S)-Adresse eingeben.');return String(v||'').trim();}
    function requireTitle(vals){const title=String(vals.title||'').trim();if(!title)throw Error('Bitte einen Titel eingeben.');return title;}
    async function reviewConfirm(base,vals,name){if(vals.status==='published'&&(!base||isDraft(base,name)||isArchived(base))&&!await window.RSDialog.choice('Diesen Inhalt nach fachlicher Prüfung für die Mitarbeiter veröffentlichen?'))return false;return true;}
    function plainRichUnchanged(base,fields,vals,keys){const out={};for(const k of keys){if(!(k in vals))continue;const original=fields.find(f=>f.key===k)?.value||'';out[k]=(base&&ost570CleanHtml(original)===vals[k])?(base[k]??vals[k]):vals[k];}return out;}
    // Link- und Datei-Editor: verwendet den vorhandenen /media-Endpunkt und denselben Redaktions-PIN.
    function attachDocuments(dialog,initial){
      const form=$('form',dialog), actions=$('.ost576-form-actions',form);
      const wrapper=document.createElement('fieldset');wrapper.className='ac-form-fieldset';wrapper.innerHTML='<legend>Dokumente & Weblinks</legend><p>PDF, Präsentation oder Webadresse. Uploads werden wie bisher im Repository abgelegt.</p><div data-ac-doc-rows></div><button class="ac-button ac-button-outline" type="button" data-ac-add-doc>＋ Link / Datei hinzufügen</button><p class="ac-form-message" role="status" data-ac-upload-status></p>';
      actions.before(wrapper);
      const container=$('[data-ac-doc-rows]',wrapper),status=$('[data-ac-upload-status]',wrapper);let uploading=0;
      const collect=()=>$$('[data-ac-doc-row]',container).map(row=>({...row._acOriginal,title:$('[data-doc-title]',row).value.trim(),url:$('[data-doc-url]',row).value.trim(),note:$('[data-doc-note]',row).value.trim()}));
      function row(doc={}){
        const el=document.createElement('div');el.className='ac-doc-edit-row';el.dataset.acDocRow='';el._acOriginal={...doc};
        el.innerHTML=`<label>Titel<input data-doc-title value="${esc(doc.title||'')}" placeholder="z. B. Übungscheckliste"></label><label>URL<input type="url" data-doc-url value="${esc(doc.url||'')}" placeholder="https://…"></label><label>Beschreibung<input data-doc-note value="${esc(doc.note||'')}"></label><div class="ac-doc-edit-actions"><label class="ac-upload-label">Datei hochladen<input type="file" data-doc-file accept="application/pdf,.pdf,image/jpeg,image/png,image/webp,.ppt,.pptx,.odp"></label><button type="button" class="ac-text-button" data-doc-up aria-label="Link nach oben verschieben">↑</button><button type="button" class="ac-text-button" data-doc-down aria-label="Link nach unten verschieben">↓</button><button type="button" class="ac-text-button" data-doc-remove>Entfernen</button></div>`;
        container.append(el);
        $('[data-doc-remove]',el).onclick=()=>el.remove();
        $('[data-doc-up]',el).onclick=()=>{if(el.previousElementSibling)container.insertBefore(el,el.previousElementSibling);};
        $('[data-doc-down]',el).onclick=()=>{if(el.nextElementSibling)container.insertBefore(el.nextElementSibling,el);};
        $('[data-doc-file]',el).onchange=async e=>{
          const inp=e.target,file=inp.files?.[0];if(!file)return;
          if(file.size>19*1024*1024||!(/\.(pdf|jpg|jpeg|png|webp|ppt|pptx|odp)$/i.test(file.name))){status.textContent='Dateiformat nicht unterstützt oder Datei größer als 19 MB.';inp.value='';return;}
          const submit=$('button[type="submit"]',form);uploading++;submit.disabled=true;inp.disabled=true;status.textContent='Datei wird hochgeladen …';
          try{const u=await uploadMedia(file);if(!safeUrl(u))throw Error('Keine gültige URL erhalten.');$('[data-doc-url]',el).value=u;if(!$('[data-doc-title]',el).value)$('[data-doc-title]',el).value=file.name;status.textContent='Upload erfolgreich. Jetzt den Eintrag speichern.';}
          catch(err){status.textContent='Upload fehlgeschlagen: '+err.message;}
          finally{uploading--;inp.disabled=false;inp.value='';submit.disabled=uploading>0;}
        };
      }
      initial.forEach(row);$('[data-ac-add-doc]',wrapper).onclick=()=>row();
      return ()=>{if(uploading)throw Error('Bitte Upload abschließen.');return collect().filter(d=>d.title||d.url||d.note).map(d=>{if(!d.url)throw Error('Bitte für jeden Dokumenteintrag eine URL hinterlegen oder die Zeile entfernen.');return {...d,url:validLink(d.url,'Dokumentlink'),title:d.title||'Dokument öffnen'};});};
    }
    function referenceChoices(exclude){
      const out=[];const add=(type,x,label,title)=>{if(!x||!x.id||isArchived(x)||(exclude&&exclude.store===type&&String(exclude.x.id)===String(x.id)))return;out.push({type,id:String(x.id),label,title:String(title||x.title||'Ohne Titel')});};
      knowledgeRecords(currentData).forEach(r=>add(r.store,r.x,r.draft?'Lernentwurf':'Lernkapitel',learningTitle(r)));
      list(currentData.knowledgeModules).filter(x=>x.module==='checklists').forEach(x=>add('knowledgeModules',x,'Übungscheckliste'));
      list(currentData.articles).forEach(x=>add('articles',x,'Literatur'));
      list(currentData.algorithms).filter(guideline).forEach(x=>add('algorithms',x,'Guideline'));
      list(currentData.changes).forEach(x=>add('changes',x,'Lehrmeinung'));
      return out.sort((a,b)=>a.label.localeCompare(b.label,'de')||a.title.localeCompare(b.title,'de'));
    }
    function attachReferences(dialog,initial,choices){
      const form=$('form',dialog),actions=$('.ost576-form-actions',form),fs=document.createElement('fieldset');fs.className='ac-form-fieldset';
      fs.innerHTML='<legend>Verknüpfungen</legend><p>Passende Lernkapitel, Checklisten, Literatur und Lehrmeinungsänderungen auswählen. Nicht freigegebene Ziele werden öffentlich nicht angezeigt.</p><label>Inhalt suchen<input type="search" data-ref-query placeholder="Titel eingeben …"></label><label>Passender Eintrag<select data-ref-select></select></label><button type="button" class="ac-button ac-button-outline" data-ref-add>＋ Verknüpfen</button><div class="ac-ref-list" data-ref-list></div>';
      actions.before(fs);
      const refs=list(initial).filter(x=>x&&x.type&&x.id).map(x=>({...x}));
      const same=(a,b)=>a.type===b.type&&String(a.id)===String(b.id);
      function drawSelect(){const q=norm($('[data-ref-query]',fs).value),remaining=choices.filter(x=>!refs.some(r=>same(x,r))&&(!q||norm(x.title+' '+x.label).includes(q)));const s=$('[data-ref-select]',fs);s.innerHTML=remaining.length?remaining.map(x=>`<option value="${esc(x.type+':'+x.id)}">${esc(x.label+' · '+x.title)}</option>`).join(''):'<option value="">Keine passenden Einträge</option>';}
      function drawRefs(){$('[data-ref-list]',fs).innerHTML=refs.map((r,i)=>{const x=choices.find(c=>same(c,r));return `<div class="ac-ref-row"><span>${esc(x?x.label+' · '+x.title:r.type+' · '+r.id)}</span><button type="button" class="ac-text-button" data-ref-remove="${i}" aria-label="Verknüpfung entfernen">×</button></div>`;}).join('')||'<p class="ac-muted">Noch keine Verknüpfungen.</p>';drawSelect();}
      $('[data-ref-query]',fs).oninput=drawSelect;
      $('[data-ref-add]',fs).onclick=()=>{const v=$('[data-ref-select]',fs).value,idx=v.indexOf(':');if(idx<0)return;const ref={type:v.slice(0,idx),id:v.slice(idx+1)};if(!refs.some(x=>same(x,ref)))refs.push(ref);drawRefs();};
      $('[data-ref-list]',fs).onclick=e=>{const b=e.target.closest('[data-ref-remove]');if(!b)return;refs.splice(Number(b.dataset.refRemove),1);drawRefs();};drawRefs();return ()=>refs;
    }
    async function editor({name,base=null,title,fields,build,documents=false,references=false,referenceExclude=null,deletable=true,after=reload}){
      if(!isEditing()||!await ost574Pin())return;
      let getDocs=()=>[],getRefs=()=>[],dialog;
      dialog=ost576Modal(title,fields,async vals=>{
        if(!isEditing())throw Error('Bearbeitung wurde beendet.');
        if(!await reviewConfirm(base,vals,name))return false;
        const docValues=documents?getDocs():undefined,refValues=references?getRefs():undefined;
        const original=base?clone(base):{};delete original._template;
        const next=build(vals,original,docValues,refValues);
        if(!next.id)next.id=uid();
        if(next.status==='published'&&!next.publishedAt&&(!base||isDraft(base,name)))next.publishedAt=new Date().toISOString();
        if(!next.title?.trim())throw Error('Titel darf nicht leer sein.');
        await mutate(name,base,latest=>{
          if(base&&!base._template)return latest.map(x=>String(x.id)===String(base.id)?next:x);
          if(latest.some(x=>String(x.id)===String(next.id)))throw Error('Eintrag existiert bereits. Bitte neu laden.');
          return [...latest,next];
        });
        after(next);return true;
      });
      if(documents)getDocs=attachDocuments(dialog,base?(list(base.links).length?base.links:docs(base)):[]);
      if(references)getRefs=attachReferences(dialog,base?.related||[],referenceChoices(referenceExclude));
      const form=$('form',dialog);dialog.classList.add('ac-editor-dialog');
      const advanced=document.createElement('details');advanced.className='ac-editor-advanced';advanced.innerHTML='<summary>Weitere Angaben · Quellen, Freigabe und Zusatzinhalte</summary>';
      const mainKeys=new Set(['title','academyChapter','academyGroup','body','articleHtml','explanation','why','old','new','steps','status','summary','academySummary','date','type','sourceUrl','freeUrl','publisherUrl']);
      $$('.ost583-modal-field',form).forEach(el=>{const input=el.querySelector('[name],[data-ost583-rich]');const key=input?.name||input?.dataset.ost583Rich;if(key&&!mainKeys.has(key)&&!key.startsWith('chapter_')&&!input.required)advanced.append(el);});
      if(advanced.children.length>1)form.insertBefore(advanced,$('.ost576-form-actions',form));
      $$('.ac-form-fieldset',form).forEach(el=>{const d=document.createElement('details');d.className='ac-editor-advanced';const label=el.querySelector('legend')?.textContent||'Anhänge';d.innerHTML='<summary>'+esc(label)+'</summary>';el.before(d);d.append(el);});
      if(base&&deletable){
        const actions=$('.ost576-form-actions',dialog),b=document.createElement('button');b.type='button';b.className='btn ac-delete';b.textContent=base._template?'Vorlage ausblenden':'Eintrag löschen';
        b.onclick=async()=>{if(!await window.RSDialog.choice(base._template?'Diese Vorlage dauerhaft ausblenden?':'Eintrag „'+(base.title||'')+'“ wirklich löschen?'))return;b.disabled=true;const status=$('[data-status]',dialog);status.textContent='Speichere …';try{await mutate(name,base,rows=>base._template?[...rows,{id:base.id,module:'learning',academyChapter:base.academyChapter,title:base.title,status:'archived',deleted:true}]:rows.filter(x=>String(x.id)!==String(base.id)));reload();}catch(e){status.textContent=e.message;b.disabled=false;}};actions.prepend(b);
      }
    }
    async function learningEditor(record){
      const name=record?.store||'knowledgeModules',x=record?.x||null,ch=record?.chapter||params.get('kapitel')||'A';
      const draftBodyKey=name==='differential'?'articleHtml':name==='algorithms'?'explanation':'body';
      const actualBody=x?(x[draftBodyKey]||(name==='differential'?x.theory||x.info:'')||''):'';
      const summaryKey=name==='knowledgeModules'?'summary':'academySummary';
      const fields=[field('title','Titel',x?.title||'','text',{required:true}),field('academyChapter','Lernkapitel',chapters.some(c=>c[0]===ch)?ch:'A','select',{options:chapterOptions()}),field('academyGroup','Inhaltstyp',x?.academyGroup||(record?groupOf(record):'Grundlagen'),'select',{options:groups.filter(g=>g!=='Literatur').map(g=>({value:g,label:g}))}),field('academyMinutes','Lernzeit in Minuten',x?.academyMinutes||5,'number'),field(summaryKey,'Kurzbeschreibung',x?.[summaryKey]||'','textarea'),rich(draftBodyKey,'Lernartikel / medizinischer Hintergrund',actualBody)];
      fields.push(field('rsTopic','Bereich in Wissen',x?.rsTopic||params.get('bereich')||'','select',{options:[{value:'',label:'Automatisch'},...topics.map(([value,label])=>({value,label}))]}));
      if(name==='algorithms')fields.push(field('steps','Schema / Merkpunkte (eine Zeile pro Punkt)',list(x?.steps).join('\n'),'textarea'));
      if(name==='differential'){
        for(const [key,label] of [['redflags','Warnzeichen'],['anamnesis','Anamnese']]){
          const q=x?.quickInfo?.[key]||{};fields.push(field('show_'+key,label+' anzeigen',!!q.visible,'checkbox'),field('title_'+key,'Überschrift '+label,q.title||label),rich('html_'+key,label,q.html||''));
        }
      }
      fields.push(rich('academyPractice','Praxisbezug / Übungsauftrag',x?.academyPractice||''),field('academyQuestion','Wissensfrage',x?.academyQuestion||'','textarea'),rich('academyAnswer','Musterantwort / Erklärung',x?.academyAnswer||''));
      const sourceKey=name==='knowledgeModules'?'sources':'source';fields.push(rich(sourceKey,'Quellen und fachliche Hinweise',x?.[sourceKey]||''));
      if(name==='differential')fields.push(field('editorialSources','Originalquellen (HTTPS-Links, eine pro Zeile)',list(x?.editorialSources).join('\n'),'textarea'));
      if(name==='algorithms')fields.push(field('sourceUrl','Originalquelle – URL',x?.sourceUrl||'','url'));
      fields.push(field('reviewOwner','Fachlich geprüft durch / zuständig',x?.reviewOwner||''),field('lastReviewed','Letzte fachliche Prüfung',x?.lastReviewed||'','date'),field('reviewDue','Nächste fachliche Prüfung',x?.reviewDue||'','date'),field('academyFeatured','Als Lernimpuls auf Startseite bevorzugen',!!x?.academyFeatured,'checkbox'),statusField(x,name));
      await editor({name,base:x,title:x?'Lernkapitel bearbeiten':'Neue Lerneinheit',fields,references:true,referenceExclude:record,
        build:(v,old,_docs,refs)=>{
          const next={...old,...cleanTextValues(v,['academyChapter','academyGroup',summaryKey,'academyQuestion','reviewOwner','lastReviewed','reviewDue','status']),...plainRichUnchanged(x,fields,v,[draftBodyKey,'academyPractice','academyAnswer',sourceKey]),title:requireTitle(v),academyMinutes:Math.max(1,Math.min(180,Number(v.academyMinutes)||5)),academyFeatured:!!v.academyFeatured,related:refs,deleted:false};
          next.rsTopic=v.rsTopic||'';if(!x)next.module='learning';
          if(name==='algorithms'){next.steps=lines(v.steps);next.sourceUrl=validLink(v.sourceUrl,'Originalquelle');}
          if(name==='differential'){
            next.articleFormat='unified';next.quickInfo={...(old.quickInfo||{})};for(const key of ['redflags','anamnesis'])next.quickInfo[key]={...(old.quickInfo?.[key]||{}),visible:!!v['show_'+key],title:v['title_'+key]||key,html:v['html_'+key]||''};
            next.editorialSources=lines(v.editorialSources).map(u=>validLink(u,'Originalquelle'));
            next.editorialStatus=v.status==='published'?'Fachlich freigegeben':v.status==='archived'?'Archiviert':'Entwurf – fachliche Prüfung erforderlich';
          }
          return next;
        },after:next=>{navigation.go(knowledgeUrl(next.academyChapter,name,next.id));}});
    }
    async function checklistEditor(x){
      const official=x?x.module==='officialDocuments':params.get('tab')==='dokumente';
      const fields=[field('title','Titel',x?.title||'','text',{required:true}),field('summary','Kurzbeschreibung',x?.summary||'','textarea'),rich('body',official?'Hinweise':'Übungshintergrund / Hinweise',x?.body||''),statusField(x,'knowledgeModules')];
      await editor({name:'knowledgeModules',base:x,title:official?(x?'Dokument bearbeiten':'Dokument hinzufügen'):x?'Übungscheckliste bearbeiten':'Übungscheckliste hinzufügen',fields,documents:true,
        build:(v,old,links)=>({...old,module:official?'officialDocuments':'checklists',category:official?'Offizielle Dokumente':old.category||'Übungscheckliste',title:requireTitle(v),summary:String(v.summary||'').trim(),...plainRichUnchanged(x,fields,v,['body']),status:v.status,links,documentUrl:links[0]?.url||'',deleted:false})});
    }
    async function guideEditor(x){
      const fields=[field('title','Abschnittstitel',x?.title||'','text',{required:true}),field('steps','Bedienungsschritte (eine Zeile pro Schritt)',list(x?.steps).join('\n'),'textarea',{required:true}),rich('body','Zusätzliche Hinweise',x?.body||'')];
      await editor({name:'guide',base:x,title:x?'Bedienungsanleitung bearbeiten':'Neuen Abschnitt anlegen',fields,documents:true,
        build:(v,old,links)=>({...old,title:requireTitle(v),steps:lines(v.steps),...plainRichUnchanged(x,fields,v,['body']),links,deleted:false})});
    }
    async function changeEditor(x){
      const fields=[field('title','Titel',x?.title||'','text',{required:true}),field('date','Datum der Änderung',x?.date||new Date().toISOString().slice(0,10),'date',{required:true}),field('category','Kategorie',x?.category||'Allgemein'),rich('old','Bisher',x?.old||''),rich('new','Neu',x?.new||''),rich('academyPractice','Konsequenz für den Einsatz / Ausbildung',x?.academyPractice||''),rich('source','Quelle und Einordnung',x?.source||''),rich('validity','Gültigkeit / Freigabestand',x?.validity||''),field('sourceUrl','Link zur Originalquelle',x?.sourceUrl||'','url'),field('imageUrl','Bild-URL (optional)',x?.imageUrl||'','url'),field('active','Aktuell anzeigen',x?x.active!==false:true,'checkbox'),statusField(x,'changes')];
      await editor({name:'changes',base:x,title:x?'Lehrmeinungsänderung bearbeiten':'Lehrmeinungsänderung hinzufügen',fields,references:true,
        build:(v,old,_docs,refs)=>({...old,...cleanTextValues(v,['date','category','status']),...plainRichUnchanged(x,fields,v,['old','new','academyPractice','source','validity']),title:requireTitle(v),active:!!v.active,sourceUrl:validLink(v.sourceUrl,'Originalquelle'),imageUrl:validLink(v.imageUrl,'Bild-URL'),related:refs,deleted:false})});
    }
    async function literatureEditor(x){
      const cats=[...new Set([...list(currentData.literatureCategories).map(v=>typeof v==='string'?v:v?.name),...list(currentData.articles).flatMap(y=>typeof y.tags==='string'?y.tags.split(',').map(t=>t.trim()):list(y.tags)),'Sonstiges'].filter(Boolean))];
      const fields=[field('title','Titel',x?.title||'','text',{required:true}),field('authors','Autor:innen',x?.authors||''),field('journal','Zeitschrift / Herausgeber',x?.journal||''),field('year','Jahr',x?.year||''),field('type','Publikationstyp (z. B. Studie, Leitlinie, Review)',x?.type||'Fachartikel'),field('litCategory','Hauptkategorie',cats.find(c=>tagsFor(x||{}).some(t=>norm(t)===norm(c)))||'Sonstiges','select',{options:cats.map(c=>({value:c,label:c}))}),field('topics','Themen / Stichwörter (eine Zeile pro Thema)',list(x?.topics).join('\n'),'textarea'),field('read','Lesezeit',x?.read||''),field('doi','DOI',x?.doi||''),field('freeUrl','Link zum Volltext',x?.freeUrl||'','url'),field('publisherUrl','Verlagslink / Originalquelle',x?.publisherUrl||'','url'),rich('why','Kurzbeschreibung / Lesetipp / Praxisrelevanz',x?.why||''),field('featured','Als Lesetipp auf der Startseite anzeigen',!!x?.featured,'checkbox'),statusField(x,'articles')];
      fields.splice(1,0,...chapters.map(([c,en,de])=>field('chapter_'+c,(['A','B','C','D','E'].includes(c)?c+' – ':'')+de,list(x?.academyChapters).length?list(x.academyChapters).includes(c):(params.get('kapitel')===c||!!x&&litChapters({x,store:'articles'}).includes(c)),'checkbox')));
      await editor({name:'articles',base:x,title:x?'Literatur bearbeiten':'Literatur hinzufügen',fields,documents:true,references:true,referenceExclude:x?{x,store:'articles'}:null,
        build:(v,old,links,refs)=>({...old,related:refs,academyChapters:chapters.filter(c=>v['chapter_'+c[0]]).map(c=>c[0]),...cleanTextValues(v,['authors','journal','year','type','read','doi','status']),...plainRichUnchanged(x,fields,v,['why']),title:requireTitle(v),topics:lines(v.topics),tags:[...new Set([v.litCategory,...list(old.tags).filter(t=>!cats.some(c=>norm(c)===norm(t)))].filter(Boolean))],freeUrl:validLink(v.freeUrl,'Volltext'),publisherUrl:validLink(v.publisherUrl,'Originalquelle'),featured:!!v.featured,links,deleted:false})});
    }
    async function guidelineEditor(x){
      const fields=[field('title','Titel',x?.title||'','text',{required:true}),field('category','Kategorie',x?.category||'Leitlinie'),field('stand','Stand / Version',x?.stand||''),rich('source','Herausgeber / Quelle',x?.source||''),field('sourceUrl','Originalquelle – URL',x?.sourceUrl||'','url'),rich('explanation','Kurzbeschreibung / Praxisrelevanz',x?.explanation||''),field('steps','Zusätzliche Hinweise (eine Zeile pro Punkt)',list(x?.steps).join('\n'),'textarea'),field('reviewOwner','Prüfverantwortliche Person',x?.reviewOwner||''),field('lastReviewed','Letzte fachliche Prüfung',x?.lastReviewed||'','date'),field('reviewDue','Nächste fachliche Prüfung',x?.reviewDue||'','date'),statusField(x,'algorithms')];
      fields.splice(1,0,...chapters.map(([c,en,de])=>field('chapter_'+c,(['A','B','C','D','E'].includes(c)?c+' – ':'')+de,list(x?.academyChapters).length?list(x.academyChapters).includes(c):(params.get('kapitel')===c||!!x&&litChapters({x,store:'algorithms'}).includes(c)),'checkbox')));
      await editor({name:'algorithms',base:x,title:x?'Guideline bearbeiten':'Guideline hinzufügen',fields,documents:true,references:true,referenceExclude:x?{x,store:'algorithms'}:null,
        build:(v,old,links,refs)=>{if(String(v.category).startsWith('Schema'))throw Error('Für ein Lernschema bitte den Bereich Wissen verwenden.');return {...old,related:refs,academyChapters:chapters.filter(c=>v['chapter_'+c[0]]).map(c=>c[0]),...cleanTextValues(v,['category','stand','reviewOwner','lastReviewed','reviewDue','status']),...plainRichUnchanged(x,fields,v,['source','explanation']),title:requireTitle(v),sourceUrl:validLink(v.sourceUrl,'Originalquelle')||links[0]?.url||'',steps:lines(v.steps),materials:old.materials||{background:[],checklists:[]},links,deleted:false};}});
    }
    async function categoryEditor(){
      if(!isEditing()||!await ost574Pin())return;
      const cats=list(currentData.literatureCategories).map(x=>typeof x==='string'?x:x?.name).filter(Boolean);
      ost576Modal('Literaturkategorien bearbeiten',[field('names','Kategorien (eine pro Zeile). Bestehende Tags können beim Artikel angepasst werden.',cats.join('\n'),'textarea',{required:true})],async v=>{const next=[...new Set(lines(v.names))];if(!next.length)throw Error('Mindestens eine Kategorie erforderlich.');await mutate('literatureCategories',null,()=>next);reload();return true;});
    }
    async function practiceSkillEditor(action,id){
      if(!await ost574Pin())return;
      const [gi,si]=String(id||'').split(':').map(Number),groups=list(currentData.skills);
      const group=action==='add-skill-group'?null:groups[gi];
      if(action!=='add-skill-group'&&!group)throw Error('Skillgruppe nicht gefunden.');
      const groupAction=action==='add-skill-group'||action==='edit-skill-group';
      const skill=action==='edit-practice-skill'?list(group?.skills)[si]:null;
      if(action==='edit-practice-skill'&&!skill)throw Error('Skill nicht gefunden.');
      const sections=skill?(list(skill.sections).length?skill.sections:[{title:'Ablauf',items:list(skill.items)}]):[{title:'Was muss man können?',items:[]},{title:'Benötigtes Material',items:[]},{title:'Praxis-Tipp',items:[]}];
      const fields=[field('title',groupAction?'Name der Skillgruppe':'Name des Skills',groupAction?group?.name:skill?.name,'text',{required:true})];
      const rd=params.get('tab')==='rd';
      if(!groupAction&&!rd)fields.push(field('description','Kurzbeschreibung',skill?.description||'','textarea'));
      if(!groupAction&&!rd)fields.push(field('deviceId','Geräteartikel',skill?.deviceId||'','select',{options:[{label:'Keine Verknüpfung',value:''},...list(currentData.knowledgeModules).filter(x=>topicOf(x)==='geraete'&&!isArchived(x)).map(x=>({value:x.id,label:x.title}))]}));
      if(!groupAction&&!rd)fields.push(field('videoUrl','Anwendungsvideo (HTTPS-Link)',skill?.videoUrl||'','url'));
      if(!groupAction)for(let i=0;i<=sections.length;i++){fields.push(field('section'+i,'Abschnitt '+(i+1)+' · Titel',sections[i]?.title||''));fields.push(field('items'+i,'Inhalte (eine Zeile pro Punkt)',list(sections[i]?.items).join('\n'),'textarea'));}
      const updateGroup=async transform=>mutate('skills',null,rows=>{rows=withStations(rows);if(!group)return transform(rows);if(JSON.stringify(rows[gi])!==JSON.stringify(group))throw Error('Skillgruppe wurde inzwischen geändert. Bitte neu laden.');return rows.map((g,i)=>i===gi?transform(g):g);});
      const dialog=ost576Modal(groupAction?'Skillgruppe':'Skill bearbeiten',fields,async v=>{const name=requireTitle(v);
        if(groupAction){await updateGroup(rows=>group?{...rows,name,skills:list(rows.skills).map(sk=>({...sk,stationId:stationId(rows,sk)}))}:[...rows,{name,skills:[]}]);}
        else {const nextSections=[];for(let i=0;i<=sections.length;i++){const title=String(v['section'+i]||'').trim(),items=lines(v['items'+i]);if(title||items.length){if(!title)throw Error('Bitte einen Abschnittstitel eingeben.');nextSections.push({...sections[i],title,items});}}const videoUrl=String(v.videoUrl||'').trim();if(videoUrl&&!safeUrl(videoUrl)?.startsWith('https://'))throw Error('Bitte einen gültigen HTTPS-Link eingeben.');const next={...skill,name,sections:nextSections,...(rd?{}:{description:v.description||'',deviceId:v.deviceId||'',videoUrl}),stationId:skill?stationId(group,skill):uid()};await updateGroup(g=>({...g,skills:skill?list(g.skills).map((sk,i)=>i===si?next:sk):[...list(g.skills),next]}));}
        reload();return true;
      });
      if(skill||groupAction&&group){const button=document.createElement('button');button.type='button';button.className='btn ac-delete';button.textContent=skill?'Skill löschen':'Skillgruppe löschen';button.onclick=async()=>{if(!await window.RSDialog.choice('Eintrag wirklich löschen?'))return;button.disabled=true;try{if(skill)await updateGroup(g=>({...g,skills:list(g.skills).filter((_,i)=>i!==si)}));else await mutate('skills',null,rows=>{rows=withStations(rows);if(JSON.stringify(rows[gi])!==JSON.stringify(group))throw Error('Skillgruppe wurde inzwischen geändert.');return rows.filter((_,i)=>i!==gi);});reload();}catch(e){$('[data-status]',dialog).textContent=e.message;button.disabled=false;}};$('.ost576-form-actions',dialog).prepend(button);}
    }
    async function handleAction(action,id){
      if(['add-skill-group','edit-skill-group','add-practice-skill','edit-practice-skill'].includes(action))return practiceSkillEditor(action,id);
      if(action==='add-chapter'){
        if(!await ost574Pin())return;
        ost576Modal('Lernkategorie hinzufügen',[field('title','Name der Kategorie','','text',{required:true})],async v=>{const title=requireTitle(v);if(chapters.some(c=>norm(c[1])===norm(title)))throw Error('Diese Kategorie existiert bereits.');const id='custom-'+uid();await mutate('knowledgeModules',null,rows=>{const prev=rows.find(x=>x.id==='academy-category-settings');if(list(prev?.categories).some(c=>norm(c.title)===norm(title)))throw Error('Diese Kategorie existiert bereits.');const next={...prev,id:'academy-category-settings',title:'Lernkategorien (Systemeinstellung)',module:'academyCategories',categories:[...list(prev?.categories),{id,title}]};return [...rows.filter(x=>x.id!==next.id),next];});reload();return true;});return;
      }
      if(action==='add-learning')return learningEditor(null);
      if(action==='edit-learning'){const sep=id.indexOf(':'),name=id.slice(0,sep),rid=id.slice(sep+1);const record=knowledgeRecords(currentData).find(r=>r.store===name&&String(r.x.id)===rid);if(record)return learningEditor(record);}
      if(action==='add-checklist'||action==='edit-checklist')return checklistEditor(id?existing('knowledgeModules',id):null);
      if(action==='add-guide'||action==='edit-guide')return guideEditor(id?existing('guide',id):null);
      if(action==='add-change'||action==='edit-change')return changeEditor(id?existing('changes',id):null);
      if(action==='add-literature'||action==='edit-literature')return literatureEditor(id?existing('articles',id):null);
      if(action==='add-guideline'||action==='edit-guideline')return guidelineEditor(id?existing('algorithms',id):null);
      if(action==='edit-categories')return categoryEditor();
    }
    return {start:async active=>{try{if(active==='home')await home();else if(active==='practice')await practice();else if(active==='wissen')await knowledge();else if(active==='changes')await changes();alignBackWithHeading();}catch(e){console.error('OST Academy:',e);const out=content()||root;out.innerHTML=empty('Inhalte konnten nicht vollständig geladen werden. Bitte Seite neu laden.');updateStatus();}}};
  }
  window.OSTAcademy={start:(ctx,active)=>create(ctx).start(active)};
})();
