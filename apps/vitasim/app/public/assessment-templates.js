(function(){
  const mk=(id,title,category,maxPoints,evidence=[],opts={})=>({id,title,category,maxPoints,evidence,subpoints:(opts.subpoints||[]).map((title,i)=>({id:'sub-'+(i+1),title})),full:opts.full||'strukturiert, vollständig, priorisiert und zeitgerecht',mostly:opts.mostly||'im Wesentlichen korrekt, mit kleiner Lücke oder Verzögerung',partial:opts.partial||'erkennbar bearbeitet, aber mit relevanten Defiziten',safetyCritical:!!opts.safetyCritical});
  const templates={
    internal:{
      id:'internal',label:'Interner Notfall',short:'Intern',description:'Allgemeines Bewertungsraster für internistische und sonstige nicht-traumatologische Szenarien.',
      actions:[
        mk('int-safety','3S / Sicherheit am Einsatzort, PSA','Sicherheit',20,['3S','Sicherheit','PSA'],{safetyCritical:true}),
        mk('int-crm','Kommunikation / Teamarbeit','CRM',20,['Closed Loop','Rollen','Team','Kommunikation','10-for-10']),
        mk('int-first','Erster Eindruck – Beurteilung und Maßnahmen','Assessment',20,['Erster Eindruck','AVPU','Bewusstsein']),
        mk('int-abcd','A–B–C–D – Beurteilung und Maßnahmen','Assessment / Therapie',30,['Atemwege','Sauerstoff','Beatmung','Kreislauf','Herzdruckmassage','Defibrillation','Blutzucker','FAST'],{safetyCritical:true}),
        mk('int-sample','E – SAMPLE(R): Beurteilung und Maßnahmen','Anamnese',20,['SAMPLE','Allergie','Medikation','Vorgeschichte']),
        mk('int-apparative','E – Apparative Beurteilung und Maßnahmen','Diagnostik',15,['EKG','SpO₂','EtCO₂','Blutzucker','Temperatur','RR']),
        mk('int-ten','10-for-10 / Teamabsprache / weitere Schritte','Entscheidung',20,['10-for-10','Teamabsprache','Priorität','Ressourcen']),
        mk('int-equipment','Gerätemanagement','Handhabung',15,['Gerät','Monitor','Defi','Absaug','Sauerstoff']),
        mk('int-transfer','Wärmeerhalt / Lagerung / Transfer','Versorgung',15,['Wärmeerhalt','Lagerung','Transfer']),
        mk('int-reeval','Reevaluierung / Transport- und Bereitschaftsplanung','Abschluss',15,['Reevaluation','Transport','Absaug','DEFI','Defi'],{safetyCritical:true}),
        mk('int-questions','Fachliche Begründung / max. 2 Fragen je Teilnehmer','Wissen / Reflexion',10,['Frage','Begründung'])
      ]
    },
    trauma:{
      id:'trauma',label:'Allgemeines Bewertungsraster',short:'Bewertung',description:'Einheitliches Critical-Actions-Raster für alle VitaSim-Szenarien.',
      actions:[
        mk('tra-safety','3S / Sicherheit am Einsatzort, PSA','Sicherheit',20,['3S','Sicherheit','PSA'],{safetyCritical:true,subpoints:['Eigenschutz / PSA','Einsatzstelle / Gefahren','Patientensicherheit']}),
        mk('tra-crm','Kommunikation / Teamarbeit','CRM',20,['Closed Loop','Rollen','Team','Kommunikation','10-for-10'],{subpoints:['Rollenverteilung','Closed Loop','Teamkommunikation','Ressourcen / 10-for-10']}),
        mk('tra-first','Erster Eindruck – unmittelbare Maßnahmen','Assessment',25,['Erster Eindruck','Blutstillung','Crash','MILS','Helm','Umdrehen'],{safetyCritical:true}),
        mk('tra-abcd','A–B–C–D – Beurteilung und Maßnahmen','Assessment / Therapie',35,['Atemwege','Beatmung','Sauerstoff','Kreislauf','Blutstillung','Blutzucker','FAST'],{safetyCritical:true,subpoints:['A – Airway','B – Breathing','C – Circulation','D – Disability']}),
        mk('tra-e','E – Ganzkörperuntersuchung / SAMPLE(R)','Traumaassessment',25,['Ganzkörper','SAMPLE','Trauma','Untersuchung']),
        mk('tra-apparative','E – Apparative Beurteilung und Maßnahmen','Diagnostik',15,['EKG','SpO₂','EtCO₂','Blutzucker','Temperatur','RR']),
        mk('tra-ten','10-for-10 / Teamabsprache / weitere Schritte','Entscheidung',20,['10-for-10','Teamabsprache','Priorität','Ressourcen']),
        mk('tra-equipment','Gerätemanagement','Handhabung',15,['Gerät','Monitor','Defi','Absaug','Sauerstoff']),
        mk('tra-transfer','Wärmeerhalt / Lagerung / spezielle Maßnahmen / Transfer','Versorgung',15,['Wärmeerhalt','Lagerung','Transfer','HWS','Schaufeltrage','Vakuum','Schnitzler']),
        mk('tra-reeval','Reevaluierung / Transport- und Bereitschaftsplanung','Abschluss',10,['Reevaluation','Transport','Absaug','DEFI','Defi'],{safetyCritical:true})
      ]
    }
  };
  function guess(preset){const t=((preset&&preset.category)||'')+' '+((preset&&preset.name)||'')+' '+((preset&&preset.description)||'');return /(trauma|unfall|verletz|sturz|verkehr|polytrauma|blutung|fraktur)/i.test(t)?'trauma':'internal'}
  function actionsFor(type,scheme,catalog){const base=(catalog&&Array.isArray(catalog.actions)&&catalog.actions.length?catalog.actions:(templates[type]||templates.internal).actions);const sc=scheme&&typeof scheme==='object'?scheme:{};return base.map(a=>({...a,maxPoints:Number.isFinite(Number(sc[a.id]))?Math.max(0,Math.round(Number(sc[a.id]))):a.maxPoints}))}
  window.VitaSimAssessment={templates,guess,actionsFor};
})();
