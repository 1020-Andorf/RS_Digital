"""VitaSim Cloud pilot: authorized room feed to local ESP32 training simulators."""
import asyncio, json, ssl, time, sys, getpass, urllib.request, urllib.parse, urllib.error
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/"pi"/"ble"))
import ble_bridge as protocol
from bleak import BleakClient,BleakScanner
from websockets.asyncio.client import connect
from transport import GattWriter, diagnostic_error

DEFAULT_URL = "https://rs-digital-platform.simon-halas-sh.workers.dev"

PREFIXES={"pulseox":("VITASIM-POX","VITASIM-PULSEOX"),"glucose":("VITASIM-BZ","VITASIM-GLUCOSE"),"bloodpressure":("VITASIM-RR","VITASIM-NIBP","VITASIM-BP"),"thermometer":("VITASIM-TEMP","VITASIM-THERMO")}
FIELDS={"pulseox":["spo2","hr"],"glucose":["glucose"],"bloodpressure":["systolic","diastolic"],"thermometer":["temp"]}

def origin_from(raw):
    p=urllib.parse.urlsplit(raw.strip())
    if p.scheme not in ("http","https") or not p.hostname or p.username or p.password or p.query or p.fragment or p.path not in ("","/"): raise ValueError("Nur Serveradresse ohne Pfad eingeben")
    if p.scheme!="https" and p.hostname not in ("localhost","127.0.0.1"): raise ValueError("HTTPS erforderlich")
    return p.scheme+"://"+p.netloc

def login(origin, room, code):
    if room not in ("1", "2"):
        raise ValueError("Trainingsraum 1 oder 2 auswählen.")
    code = code.strip()
    if not 32 <= len(code) <= 256:
        raise ValueError("Langen BLE-Zugangscode des gewählten Raums (32–256 Zeichen) eingeben, nicht den kurzen Trainings-PIN.")

    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *a, **kw):
            return None

    r = urllib.request.Request(
        f"{origin}/api/room/{room}/login",
        data=json.dumps({
            "role": "ble",
            "code": code
        }).encode(),
        headers={
            "Content-Type": "application/json",
            "Origin": origin,
            "User-Agent": "VitaSim-Connector/1.0"
        },
        method="POST"
    )

    try:
        with urllib.request.build_opener(NoRedirect()).open(
            r, timeout=10
        ) as response:
            result = json.load(response)
            cookie = response.headers.get(
                "Set-Cookie", ""
            ).split(";", 1)[0]

            if (
                result.get("role") != "ble"
                or not cookie.startswith(
                    "vs_cloud_room_" + room + "="
                )
            ):
                raise ValueError("Keine BLE-Berechtigung")

            return cookie

    except urllib.error.HTTPError as e:
        if e.code in (401, 403):
            raise ValueError(f"BLE-Anmeldung fehlgeschlagen (HTTP {e.code}): Raum und langen BLE-Zugangscode prüfen.") from None
        if e.code == 503:
            raise ValueError("BLE-Zugang am zentralen Worker noch nicht eingerichtet (HTTP 503).") from None
        if 300 <= e.code < 400:
            raise ValueError(f"Server leitet die Anmeldung um (HTTP {e.code}). Zentrale Plattform-Adresse prüfen.") from None
        raise ValueError(f"BLE-Anmeldung fehlgeschlagen (HTTP {e.code}).") from None

def values_at(snapshot,dt_ms):
    if not snapshot or snapshot.get("phase") not in ("running","paused"):return {}
    s=snapshot
    if s.get("startedAt") is None or s["at"]+dt_ms>=s["startedAt"]+14400000:return {}
    vals=dict(s["values"])
    if s["phase"]=="running":
        for key,tr in s.get("transitions",{}).items():
            f=max(0,min(1,(tr["elapsedMs"]+dt_ms)/tr["durationMs"]))
            c=tr.get("curve","linear")
            f=f*f*(3-2*f) if c=="smooth" else 1-(1-f)**2.7 if c=="fast" else f**2.4 if c=="delayed" else f
            vals[key]=tr["start"]+(tr["target"]-tr["start"])*f
    return vals

async def main():
    origin=origin_from(input(f"Plattform-URL [{DEFAULT_URL}]: ").strip() or DEFAULT_URL)
    room=input("Trainingsraum (1 oder 2): ").strip()
    if room not in ("1","2"):raise ValueError("Ungültiger Raum")
    code=getpass.getpass("Langer BLE-Zugangscode des Raums (Eingabe unsichtbar): ")
    cookie=await asyncio.to_thread(login,origin,room,code)
    deadline=time.monotonic()+4*3600
    print("Zugang bestätigt. Suche VitaSim-Simulationsgeräte ...")
    devices=await BleakScanner.discover(timeout=5,return_adv=True)
    found=[]
    for _,(dev,adv) in devices.items():
        name=(adv.local_name or dev.name or "").upper()
        kind=next((k for k,p in PREFIXES.items() if name.startswith(p)),None)
        if kind:found.append((dev,kind,name))
    if not found:raise RuntimeError("Keine VitaSim-Geräte gefunden")
    print("Bitte nur Geräte dieses Raums verbinden. Gerät auswählen oder überspringen.")
    for i,(dev,kind,name) in enumerate(found,1):print(f"{i}: {name} | {dev.address} | {kind}")
    selected=input("Gerätenummern kommagetrennt (z.B. 1,3): ")
    indices=[int(i.strip())-1 for i in selected.split(",") if i.strip()]
    if not indices or len(set(indices))!=len(indices) or any(i<0 or i>=len(found) for i in indices):raise ValueError("Ungültige Auswahl")
    kinds=[found[i][1] for i in indices]
    if len(set(kinds))!=len(kinds):raise ValueError("Pro Gerätetyp nur ein Gerät verbinden")
    clients={};writers={}
    try:
        for i in indices:
            dev,kind,name=found[i]
            client=BleakClient(dev)
            clients[kind]=client
            await asyncio.wait_for(client.connect(),timeout=20)
            print(f"{name} verbunden")
            writers[kind]=GattWriter(client,protocol.WRITE_UUID,name,print)
        ws_url=origin.replace("https://","wss://").replace("http://","ws://")+f"/api/room/{room}/socket"
        async with connect(ws_url,origin=origin,additional_headers={"Cookie":cookie},ping_interval=10,ping_timeout=5,open_timeout=10,max_size=131072) as ws:
            print("Live-Kanal verbunden. Strg+C beendet und trennt alle Geräte.")
            snapshot=None; received=0
            while time.monotonic()<deadline:
                try:
                    raw=await asyncio.wait_for(ws.recv(),timeout=.25)
                    b=json.loads(raw)
                    if b.get("type")=="state":snapshot=b["data"];received=time.monotonic()
                except asyncio.TimeoutError:pass
                if snapshot is None:
                    await asyncio.sleep(.2);continue
                if snapshot.get("audience")!="ble":raise ValueError("Unerwartete Raum-Berechtigung")
                vals=values_at(snapshot,(time.monotonic()-received)*1000)
                for kind,writer in writers.items():
                    payload={"type":kind,**{k:vals.get(k) for k in FIELDS[kind]}}
                    await writer.send(protocol.wire(payload))
                await asyncio.sleep(.2)
    finally:
        for kind,client in clients.items():
            try:
                writer=writers.get(kind)
                if writer and not writer.failed and client.is_connected:
                    await writer.send(protocol.wire({"type":kind}),force=True,timeout=2)
            except Exception:pass
            try:await asyncio.wait_for(client.disconnect(),timeout=4)
            except Exception:pass
        print("Lokale BLE-Verbindungen getrennt.")
if __name__=="__main__":
    try:asyncio.run(main())
    except KeyboardInterrupt:pass
    except Exception as e:print("Connector beendet:",str(e) if isinstance(e, ValueError) else diagnostic_error(e));sys.exit(1)
