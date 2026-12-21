"""Receive and reconcile the latest room state independently of BLE I/O."""
import asyncio
import json
import math
import time
import urllib.error
import urllib.request
from transport import diagnostic_error

POLL_SECONDS = 2.0
POLL_TIMEOUT = 3.0
WRITE_TICK = .1
STALE_SECONDS = 10.0
MAX_STATE = 131072

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

def read_room_state(origin, room, cookie):
    """Same authenticated, read-only room endpoint; never follow redirects."""
    request = urllib.request.Request(
        f"{origin}/api/room/{room}/state",
        headers={"Cookie": cookie, "Origin": origin, "Accept": "application/json",
                 "Cache-Control": "no-cache", "User-Agent": "VitaSim-Connector/2.0"},
    )
    try:
        with urllib.request.build_opener(NoRedirect()).open(request, timeout=POLL_TIMEOUT) as response:
            data = response.read(MAX_STATE + 1)
            if len(data) > MAX_STATE:
                raise ValueError("Raumzustand zu groß")
            return json.loads(data)
    except urllib.error.HTTPError as exc:
        if exc.code in (401, 403):
            raise PermissionError("BLE-Raumberechtigung abgelaufen") from None
        raise RuntimeError(f"Cloud-State HTTP {exc.code}") from None

class LatestRoom:
    def __init__(self):
        self.snapshot = None
        self.key = None
        self.received = 0.0
        self.contact = time.monotonic()
        self.source = ""

    def accept(self, state, source):
        if not isinstance(state, dict) or state.get("audience") != "ble":
            raise PermissionError("Unerwartete Raum-Berechtigung")
        version, at = state.get("version"), state.get("at")
        if (type(version) is not int or type(at) not in (int,float) or not math.isfinite(at)
            or not isinstance(state.get("values"), dict) or not isinstance(state.get("transitions"), dict)):
            raise ValueError("Ungültiger Raumzustand")
        key = (version, at)
        if self.key is not None and key < self.key:
            return False
        self.contact = time.monotonic()
        if key == self.key:
            return False
        self.key, self.snapshot, self.received, self.source = key, state, self.contact, source
        return True

def timestamp():
    return time.strftime("%H:%M:%S")

async def run_live(origin, room, cookie, deadline, stop, writers, fields, wire, values_at, socket_connect, emit,
                   *, read_state=read_room_state):
    """One latest-state slot; one independent bounded writer per peripheral."""
    latest = LatestRoom()
    async def ws_loop():
        url = origin.replace("https://", "wss://").replace("http://", "ws://") + f"/api/room/{room}/socket"
        delay = 1
        while not stop.is_set():
            try:
                async with socket_connect(url, origin=origin, additional_headers={"Cookie": cookie},
                                          ping_interval=10, ping_timeout=5, open_timeout=10, max_size=MAX_STATE) as ws:
                    emit("log","Cloud-Live-Kanal verbunden.")
                    delay = 1
                    while not stop.is_set():
                        message = json.loads(await ws.recv())
                        if message.get("type") == "state":
                            latest.accept(message["data"], "WebSocket")
                        await asyncio.sleep(0)  # even a busy socket must yield to BLE writers
            except (PermissionError, ValueError):
                raise
            except Exception as exc:
                if getattr(getattr(exc,"response",None),"status_code",None) in (401,403) or getattr(getattr(exc,"rcvd",None),"code",None)==1008:
                    raise PermissionError("BLE-Raumberechtigung abgelaufen") from None
                emit("log","Cloud-Live-Kanal unterbrochen: " + diagnostic_error(exc) + " – HTTPS-Abgleich bleibt aktiv.")
                await asyncio.sleep(delay)
                delay=min(delay*2,15)

    async def poll_loop():
        failed = False
        while not stop.is_set():
            started=time.monotonic()
            try:
                state=await asyncio.to_thread(read_state,origin,room,cookie)
                latest.accept(state,"HTTPS")
                if failed:emit("log","HTTPS-Abgleich wieder erreichbar.")
                failed=False
            except (PermissionError, ValueError):
                raise
            except Exception as exc:
                if not failed:emit("log","HTTPS-Abgleich fehlgeschlagen: "+diagnostic_error(exc))
                failed=True
            await asyncio.sleep(max(.1,POLL_SECONDS-(time.monotonic()-started)))

    async def watch():
        last_phase=None
        last_version=None
        first=True
        while not stop.is_set() and time.monotonic()<deadline:
            now=time.monotonic()
            if now-latest.contact > STALE_SECONDS:
                raise TimeoutError("Kein aktueller Cloud-Raumzustand")
            if latest.snapshot is not None:
                if first:
                    emit("log","Raumzustand empfangen ("+latest.source+").")
                    first=False
                state=latest.snapshot
                phase=state.get("phase","idle")
                if phase!=last_phase:
                    emit("state",{"running":"Verbunden – Training läuft","paused":"Verbunden – Training pausiert",
                                   "stopped":"Verbunden – Training beendet","idle":"Verbunden – warte auf Training"}.get(phase,"Verbunden"))
                    last_phase=phase
                if state["version"]!=last_version:
                    emit("log",f"{timestamp()} Cloud-Stand {state['version']} ({latest.source}).")
                    last_version=state["version"]
            await asyncio.sleep(WRITE_TICK)
        if not stop.is_set():emit("log","Vier-Stunden-Zugang abgelaufen. Bitte erneut verbinden.")

    async def device_loop(kind,writer):
        logged_at=0.0
        while not stop.is_set():
            state=latest.snapshot
            if state is not None:
                received=latest.received
                # Stop displaying stale state if both transports fail.
                vals=values_at(state,(time.monotonic()-received)*1000) if time.monotonic()-latest.contact <= STALE_SECONDS else {}
                data=wire({"type":kind,**{k:vals.get(k) for k in fields[kind]}})
                changed=(data!=writer.last)
                started=time.monotonic()
                sent=await writer.send(data)
                ended=time.monotonic()
                if sent and changed and ended-logged_at>=1:
                    frame = data.decode("ascii",errors="replace").strip() if isinstance(data,bytes) else str(data)
                    response = getattr(writer, "last_response", None)
                    result = "ESP32-Anzeige bestätigt" if getattr(writer, "last_display", False) else "GATT bestätigt" if response is True else "BLE-Aufruf (unbestätigt)" if response is False else "BLE-Aufruf"
                    emit("log",f"{timestamp()} {writer.name}: {frame} · Stand {state['version']} · {result} {round((ended-started)*1000)} ms.")
                    logged_at=ended
            await asyncio.sleep(WRITE_TICK)

    tasks=[asyncio.create_task(watch()),asyncio.create_task(ws_loop()),asyncio.create_task(poll_loop())]
    tasks.extend(asyncio.create_task(device_loop(kind,writer)) for kind,writer in writers.items())
    try:
        done,_=await asyncio.wait(tasks,return_when=asyncio.FIRST_COMPLETED)
        for task in done:task.result()
    finally:
        for task in tasks:task.cancel()
        await asyncio.gather(*tasks,return_exceptions=True)
