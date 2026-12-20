"""Optional Windows desktop panel. Uses the existing tested connector protocol.
No credential persistence and no automatic device selection."""
import asyncio
import json
import queue
import threading
import time
import tkinter as tk
from tkinter import ttk

from connect import (origin_from, login, values_at, PREFIXES, FIELDS,
                     BleakScanner, BleakClient, connect, protocol, DEFAULT_URL)


def select_devices(found, indices):
    selected = [found[i] for i in indices]
    if not selected or len({d[1] for d in selected}) != len(selected):
        raise ValueError("Bitte mindestens ein Gerät und höchstens eines je Typ auswählen.")
    return selected

async def scan_devices():
    found = []
    for _, (dev, adv) in (await BleakScanner.discover(timeout=5, return_adv=True)).items():
        name = (adv.local_name or dev.name or "").upper()
        kind = next((k for k, prefixes in PREFIXES.items() if name.startswith(prefixes)), None)
        if kind:
            found.append((dev, kind, name))
    return sorted(found, key=lambda x: (x[1], x[2], x[0].address))

async def bridge(origin, room, code, selected, stop, emit):
    clients = {}
    try:
        cookie = await asyncio.to_thread(login, origin, room, code)
        deadline = time.monotonic() + 4 * 3600
        if stop.is_set():
            return
        emit("log", "Cloud-Zugang bestätigt.")
        for dev, kind, name in selected:
            if stop.is_set():
                return
            client = BleakClient(dev)
            # Track even a partially connected client for cleanup.
            clients[kind] = client
            await asyncio.wait_for(client.connect(), timeout=20)
            emit("log", name + " verbunden.")
        ws_url = origin.replace("https://", "wss://").replace("http://", "ws://") + f"/api/room/{room}/socket"
        async with connect(ws_url, origin=origin, additional_headers={"Cookie": cookie},
                           ping_interval=10, ping_timeout=5, open_timeout=10, max_size=131072) as ws:
            emit("state", "Verbunden – warte auf Training")
            snapshot, received, last, last_phase = None, 0, {}, None
            while not stop.is_set() and time.monotonic() < deadline:
                try:
                    raw = await asyncio.wait_for(ws.recv(), timeout=.25)
                    b = json.loads(raw)
                    if b.get("type") == "state":
                        s = b["data"]
                        if s.get("audience") != "ble":
                            raise RuntimeError("Unerwartete Raum-Berechtigung")
                        snapshot, received = s, time.monotonic()
                except asyncio.TimeoutError:
                    pass
                dt = (time.monotonic() - received) * 1000
                vals = values_at(snapshot, dt)
                phase = (snapshot or {}).get("phase", "idle")
                if phase != last_phase:
                    emit("state", {"running": "Verbunden – Training läuft", "paused": "Verbunden – Training pausiert",
                                   "stopped": "Verbunden – Training beendet", "idle": "Verbunden – warte auf Training"}.get(phase, "Verbunden"))
                    last_phase = phase
                for kind, client in clients.items():
                    if not client.is_connected:
                        raise RuntimeError("BLE-Verbindung verloren: " + kind)
                    wire = protocol.wire({"type": kind, **{k: vals.get(k) for k in FIELDS[kind]}})
                    if wire != last.get(kind):
                        await asyncio.wait_for(client.write_gatt_char(protocol.WRITE_UUID, wire, response=True), timeout=4)
                        last[kind] = wire
                await asyncio.sleep(.2)
            if not stop.is_set():
                emit("log", "Vier-Stunden-Zugang abgelaufen. Bitte erneut verbinden.")
    finally:
        for kind, client in clients.items():
            try:
                if client.is_connected:
                    await asyncio.wait_for(client.write_gatt_char(protocol.WRITE_UUID, protocol.wire({"type": kind}), response=True), timeout=2)
            except Exception:
                pass
            try:
                await asyncio.wait_for(client.disconnect(), timeout=4)
            except Exception:
                pass
        emit("log", "Lokale BLE-Verbindungen getrennt.")

class Panel:
    def __init__(self, root):
        self.root, self.events = root, queue.Queue()
        self.found, self.worker, self.stop = [], None, threading.Event()
        self.closing = False
        root.title("VitaSim – BLE Connector")
        root.geometry("660x570")
        root.minsize(580, 510)
        self.url = tk.StringVar(value=DEFAULT_URL)
        self.room = tk.StringVar(value="1")
        self.code = tk.StringVar()
        self.status = tk.StringVar(value="Nicht verbunden")
        frame = ttk.Frame(root, padding=18)
        frame.pack(fill="both", expand=True)
        frame.columnconfigure(1, weight=1)
        ttk.Label(frame, text="VitaSim BLE Connector", font=("Segoe UI", 19, "bold")).grid(row=0, columnspan=2, sticky="w", pady=(0, 12))
        ttk.Label(frame, text="Serveradresse").grid(row=1, column=0, sticky="w")
        self.url_entry = ttk.Entry(frame, textvariable=self.url)
        self.url_entry.grid(row=1, column=1, sticky="ew", pady=4)
        ttk.Label(frame, text="Trainingsraum").grid(row=2, column=0, sticky="w")
        self.room_box = ttk.Combobox(frame, textvariable=self.room, values=("1", "2"), state="readonly", width=8)
        self.room_box.grid(row=2, column=1, sticky="w", pady=4)
        ttk.Label(frame, text="BLE-Zugangscode").grid(row=3, column=0, sticky="w")
        self.code_entry = ttk.Entry(frame, textvariable=self.code, show="•")
        self.code_entry.grid(row=3, column=1, sticky="ew", pady=4)
        self.scan_button = ttk.Button(frame, text="Geräte suchen", command=self.scan)
        self.scan_button.grid(row=4, columnspan=2, sticky="w", pady=(12, 4))
        ttk.Label(frame, text="Nur Geräte dieses Trainingsraums auswählen (Strg/Klick).").grid(row=5, columnspan=2, sticky="w")
        self.listbox = tk.Listbox(frame, selectmode=tk.EXTENDED, height=7, exportselection=False)
        self.listbox.grid(row=6, columnspan=2, sticky="nsew", pady=7)
        frame.rowconfigure(6, weight=1)
        controls = ttk.Frame(frame)
        controls.grid(row=7, columnspan=2, sticky="ew")
        self.connect_button = ttk.Button(controls, text="Verbinden", command=self.start)
        self.connect_button.pack(side="left")
        self.stop_button = ttk.Button(controls, text="Trennen", command=self.request_stop, state="disabled")
        self.stop_button.pack(side="left", padx=8)
        ttk.Label(frame, textvariable=self.status, font=("Segoe UI", 11, "bold")).grid(row=8, columnspan=2, sticky="w", pady=8)
        self.output = tk.Text(frame, height=6, wrap="word", state="disabled", font=("Consolas", 10))
        self.output.grid(row=9, columnspan=2, sticky="nsew")
        root.protocol("WM_DELETE_WINDOW", self.close)
        root.after(100, self.poll)

    def emit(self, kind, value):
        self.events.put((kind, value))

    def busy(self, active, can_stop=False):
        for widget in (self.scan_button, self.connect_button, self.url_entry, self.code_entry):
            widget.configure(state="disabled" if active else "normal")
        self.room_box.configure(state="disabled" if active else "readonly")
        self.listbox.configure(state="disabled" if active else "normal")
        self.stop_button.configure(state="normal" if can_stop else "disabled")

    def launch(self, coroutine, can_stop=False):
        if self.worker and self.worker.is_alive():
            return
        self.stop.clear()
        self.busy(True, can_stop)
        def run():
            try:
                asyncio.run(coroutine())
            except Exception as exc:
                # The request password and session cookie are never logged.
                self.emit("log", "Fehler: " + str(exc))
            finally:
                self.emit("done", None)
        self.worker = threading.Thread(target=run, daemon=True)
        self.worker.start()

    def scan(self):
        self.status.set("Suche BLE-Geräte …")
        self.listbox.delete(0, tk.END)
        self.found = []
        async def task():
            self.emit("devices", await scan_devices())
        self.launch(task)

    def start(self):
        try:
            origin = origin_from(self.url.get())
            room, code = self.room.get(), self.code.get().strip()
            if room not in ("1", "2") or not 32 <= len(code) <= 256:
                raise ValueError("Raum und langen BLE-Zugangscode (32–256 Zeichen) eingeben, nicht den Trainings-PIN.")
            selected = select_devices(self.found, self.listbox.curselection())
        except Exception as exc:
            self.emit("log", str(exc))
            return
        self.code.set("")
        self.status.set("Verbinde …")
        self.launch(lambda: bridge(origin, room, code, selected, self.stop, self.emit), True)

    def request_stop(self):
        self.stop.set()
        self.status.set("Trennen …")
        self.stop_button.configure(state="disabled")

    def close(self):
        if self.worker and self.worker.is_alive():
            self.closing = True
            self.request_stop()
        else:
            self.root.destroy()

    def poll(self):
        while True:
            try:
                kind, value = self.events.get_nowait()
            except queue.Empty:
                break
            if kind == "devices":
                self.found = value
                self.listbox.configure(state="normal")
                for dev, typ, name in value:
                    self.listbox.insert(tk.END, f"{name} | {typ} | {dev.address}")
                self.status.set(f"{len(value)} VitaSim-Geräte gefunden")
            elif kind == "state":
                self.status.set(value)
            elif kind == "log":
                self.output.configure(state="normal")
                self.output.insert(tk.END, value + "\n")
                self.output.see(tk.END)
                self.output.configure(state="disabled")
            elif kind == "done":
                if self.closing:
                    self.root.destroy()
                    return
                self.busy(False)
                if self.status.get().startswith(("Verbunden", "Verbinde", "Trennen", "Suche")):
                    self.status.set("Nicht verbunden")
        self.root.after(100, self.poll)

if __name__ == "__main__":
    root = tk.Tk()
    Panel(root)
    root.mainloop()
