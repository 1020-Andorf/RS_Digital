
function connect(onState) {
  let lastSerialized = "";
  let pollBusy = false;

  function deliver(state) {
    const serialized = JSON.stringify(state);
    if (serialized === lastSerialized) return;
    lastSerialized = serialized;
    onState(state);
  }

  const es = new EventSource("/events");
  es.onmessage = e => {
    try {
      const msg = JSON.parse(e.data);
      if (msg.type === "state") deliver(msg.state);
    } catch {}
  };

  async function pollState() {
    if (pollBusy) return;
    pollBusy = true;
    try {
      const r = await fetch("/api/state", { cache: "no-store" });
      if (r.ok) deliver(await r.json());
    } catch {}
    finally { pollBusy = false; }
  }

  pollState();
  // Fallback for TVs/tablets whose browser or WLAN drops EventSource updates.
  setInterval(pollState, 500);
}

async function update(patch) {
  await fetch("/api/state", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch)
  });
}

function n(v, digits = 0) {
  return Number(v).toFixed(digits);
}

function mmss(sec) {
  sec = Math.max(0, Math.floor(sec));
  return String(Math.floor(sec / 60)).padStart(2, "0") + ":" +
         String(sec % 60).padStart(2, "0");
}


async function startTransition(key, target, seconds) {
  await fetch("/api/transition", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key, target, seconds })
  });
}

async function cancelTransition(key) {
  await fetch("/api/transition/cancel", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(key ? { key } : {})
  });
}


async function releaseOverride(key) {
  await fetch("/api/override/release", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key })
  });
}

async function releaseAllOverrides() {
  await fetch("/api/override/release", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ all: true })
  });
}


async function triggerQuickEvent(type) {
  await fetch("/api/quick-event", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type })
  });
}

async function setRhythm(rhythm) {
  await fetch("/api/rhythm", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rhythm })
  });
}


async function loadScenarioDefinition(id) {
  const r = await fetch("/api/scenario?id=" + encodeURIComponent(id));
  if (!r.ok) throw new Error("Szenario konnte nicht geladen werden");
  return r.json();
}

async function saveScenarioDefinition(data) {
  const r = await fetch("/api/scenario/save", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data)
  });
  if (!r.ok) throw new Error("Szenario konnte nicht gespeichert werden");
  return r.json();
}


async function startSimulationRecording() {
  const r = await fetch("/api/recording/start", { method: "POST" });
  if (!r.ok) throw new Error("Aufzeichnung konnte nicht gestartet werden.");
  return r.json();
}

async function stopSimulationRecording() {
  const r = await fetch("/api/recording/stop", { method: "POST" });
  if (!r.ok) throw new Error("Aufzeichnung konnte nicht beendet werden.");
  return r.json();
}

async function getRecordingStatus() {
  const r = await fetch("/api/recording/status");
  if (!r.ok) throw new Error("Aufzeichnungsstatus konnte nicht geladen werden.");
  return r.json();
}


async function getRecordingAnalysis() {
  const r = await fetch("/api/recording/analysis");
  if (!r.ok) throw new Error("Auswertung konnte nicht geladen werden.");
  return r.json();
}


async function listPresets(){
  const r=await fetch("/api/presets");
  if(!r.ok) throw new Error("Fallvorlagen konnten nicht geladen werden.");
  return r.json();
}
async function loadPresetDefinition(id){
  const r=await fetch("/api/preset?id="+encodeURIComponent(id));
  if(!r.ok) throw new Error("Fallvorlage konnte nicht geladen werden.");
  return r.json();
}
async function applyPreset(id){
  const r=await fetch("/api/preset/apply",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id})});
  if(!r.ok) throw new Error("Fallvorlage konnte nicht angewendet werden.");
  return r.json();
}
async function savePresetDefinition(data){
  const r=await fetch("/api/preset/save",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
  if(!r.ok) throw new Error(await r.text() || "Fallvorlage konnte nicht gespeichert werden.");
  return r.json();
}
async function duplicatePresetDefinition(sourceId,id,name){
  const r=await fetch("/api/preset/duplicate",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({sourceId,id,name})});
  if(!r.ok) throw new Error(await r.text() || "Fallvorlage konnte nicht dupliziert werden.");
  return r.json();
}

async function setCaseImageIndex(index){
  const r=await fetch("/api/case-image",{
    method:"POST",
    headers:{"Content-Type":"application/json"},
    body:JSON.stringify({index})
  });
  if(!r.ok) throw new Error("Fallbild konnte nicht gewechselt werden.");
  return r.json();
}

async function setCaseIntroVisible(visible){
  const r=await fetch("/api/case-intro",{
    method:"POST",
    headers:{"Content-Type":"application/json"},
    body:JSON.stringify({visible:!!visible})
  });
  if(!r.ok) throw new Error("Fallbildanzeige konnte nicht umgeschaltet werden.");
  return r.json();
}
