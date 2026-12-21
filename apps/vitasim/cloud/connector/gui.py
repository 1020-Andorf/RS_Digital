"""Room-PC gateway. Explicit room/device selection, optional Windows vault."""
import asyncio
import json
import queue
import threading
import time
import sys
from pathlib import Path
import preferences
from transport import GattWriter, diagnostic_error, GattConfigurationError
from room_feed import run_live
from windows_ble import WindowsClient
import tkinter as tk
from tkinter import ttk, messagebox

from connect import (origin_from, login, values_at, PREFIXES, FIELDS,
                     BleakScanner, BleakClient, connect, protocol, DEFAULT_URL)


WRITE_MODES = {"Bestätigt (V1)": "confirmed", "Anzeige bestätigt (POX V2)": "display", "Ohne Bestätigung (nur Diagnose)": "unconfirmed"}
BACKENDS = {"Windows direkt · Durchsatzprofil": "native", "Windows direkt · Standardprofil": "standard", "Bisherige BLE-Bibliothek": "legacy"}


def make_client(dev, emit, backend):
    if backend in ("native", "standard"):
        return WindowsClient(dev, lambda message: emit("log", message), profile="throughput" if backend == "native" else "standard")
    return BleakClient(dev)


async def make_writer(client, kind, name, emit, mode):
    # The optional POX V2 firmware is the only one with display acknowledgements.
    # Other device types keep the established V1 protocol.
    if mode == "display" and kind != "pulseox":
        mode = "confirmed"
        emit("log", f"{name}: V1 bestätigt (V2 nur beim POX).")
    writer = GattWriter(client, protocol.WRITE_UUID, name, lambda message: emit("log", message), mode=mode)
    await writer.prepare()
    return writer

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

def test_values(kind, step):
    return {
        "pulseox": {"spo2": 98, "hr": 80 + step},
        "glucose": {"glucose": 100 + step},
        "bloodpressure": {"systolic": 120 + step, "diastolic": 80},
        "thermometer": {"temp": 36 + step / 10},
    }[kind]


async def local_ble_test(device, stop, emit, write_mode="confirmed", *, count=20, interval=2.0, backend="legacy"):
    """Isolate Windows-to-ESP32 BLE; never authenticate or contact the cloud."""
    dev, kind, name = device
    client = make_client(dev, emit, backend)
    writer = None
    completed = 0
    durations = []
    emit("state", "Lokaler BLE-Test läuft …")
    emit("log", f"Lokaler Test: {name}, {count} verschiedene Testwerte. Keine Cloud-Verbindung.")
    try:
        started = time.monotonic()
        await asyncio.wait_for(client.connect(), timeout=20)
        emit("log", f"{name}: verbunden nach {round((time.monotonic()-started)*1000)} ms.")
        writer = await make_writer(client, kind, name, emit, write_mode)
        for step in range(count):
            if stop.is_set():
                break
            payload = {"type": kind, **test_values(kind, step)}
            values = ", ".join(f"{key}={value:g}" for key, value in payload.items() if key != "type")
            started = time.monotonic()
            emit("log", f"{time.strftime('%H:%M:%S')} Test {step+1}/{count}: sende {values}")
            await writer.send(protocol.wire(payload), force=True)
            duration = round((time.monotonic()-started)*1000)
            durations.append(duration)
            completed += 1
            reply = "ESP32-Anzeige bestätigt" if writer.last_display else "GATT bestätigt" if writer.last_response else "nur lokaler Schreibaufruf"
            emit("log", f"{time.strftime('%H:%M:%S')} Test {step+1}/{count}: {reply} nach {duration} ms.")
            if step + 1 < count:
                until = time.monotonic() + interval
                while not stop.is_set() and time.monotonic() < until:
                    await asyncio.sleep(min(.1, max(0, until-time.monotonic())))
        if completed == count:
            emit("state", "Lokaler Test abgeschlossen")
        else:
            emit("state", "Lokaler Test abgebrochen")
    except Exception as exc:
        emit("state", "Lokaler Test fehlgeschlagen")
        emit("log", f"Test {completed+1}/{count} fehlgeschlagen: {diagnostic_error(exc)}")
    finally:
        if writer and not writer.failed and client.is_connected:
            try:
                await writer.send(protocol.wire({"type":kind}), force=True, timeout=2)
            except Exception:
                pass
        try:
            await asyncio.wait_for(client.disconnect(), timeout=4)
        except Exception:
            pass
        summary = f"Lokaler Test: {completed}/{count} Schreibaufrufe abgeschlossen"
        if durations:
            summary += f"; min. {min(durations)} ms, max. {max(durations)} ms"
        emit("log", summary + ". Anzeige am Gerät separat prüfen.")
        emit("log", "Lokale BLE-Verbindung getrennt.")

async def bridge(origin, room, code, selected, stop, emit, *, cookie=None, deadline=None, write_mode="confirmed", backend="legacy"):
    clients, writers = {}, {}
    stage = "Cloud-Anmeldung"
    try:
        if cookie is None:
            cookie = await asyncio.to_thread(login, origin, room, code)
        if deadline is None:
            deadline = time.monotonic() + 4 * 3600
        if stop.is_set():
            return
        emit("log", "Cloud-Zugang bestätigt.")
        for dev, kind, name in selected:
            if stop.is_set():
                return
            stage = "BLE-Verbindungsaufbau: " + name
            client = make_client(dev, emit, backend)
            # Track even a partially connected client for cleanup.
            clients[kind] = client
            await asyncio.wait_for(client.connect(), timeout=20)
            emit("log", name + " verbunden.")
            stage = "BLE-GATT-Charakteristik: " + name
            writers[kind] = await make_writer(client, kind, name, emit, write_mode)
        stage = "Live-Übertragung"
        emit("log", "Öffne Cloud-Live-Kanal und HTTPS-Abgleich …")
        await run_live(origin, room, cookie, deadline, stop, writers, FIELDS, protocol.wire, values_at, connect, emit)
    except Exception as exc:
        emit("log", stage + ": " + diagnostic_error(exc))
        raise
    finally:
        for kind, client in clients.items():
            try:
                writer = writers.get(kind)
                if writer and not writer.failed and client.is_connected:
                    await writer.send(protocol.wire({"type": kind}), force=True, timeout=2)
            except Exception:
                pass
            try:
                await asyncio.wait_for(client.disconnect(), timeout=4)
            except Exception:
                pass
        emit("log", "Lokale BLE-Verbindungen getrennt.")

async def reconnecting_bridge(origin, room, code, selected, stop, emit, remember=False, write_mode="confirmed", backend="legacy"):
    # Authenticate once per explicitly started session. Reconnect using the same
    # limited-lived cookie; never silently extend the four-hour grant.
    cookie = await asyncio.to_thread(login, origin, room, code)
    deadline = time.monotonic() + 4 * 3600
    key = preferences.scope(origin, room)
    if remember:
        try:
            await asyncio.to_thread(preferences.set_code, key, code)
            emit("log", "Zugangscode im Windows-Anmeldeinformationsmanager gespeichert.")
        except Exception:
            emit("log", "Zugangscode konnte nicht sicher gespeichert werden.")
    delay = 2
    retry = False
    expected = {(dev.address, kind) for dev, kind, _ in selected}
    while not stop.is_set() and time.monotonic() < deadline:
        try:
            if retry:
                discovered = await scan_devices()
                selected = [item for item in discovered if (item[0].address, item[1]) in expected]
                if {(dev.address, kind) for dev, kind, _ in selected} != expected:
                    raise RuntimeError("Nicht alle ausgewählten Geräte erreichbar")
            if stop.is_set() or time.monotonic() >= deadline:
                return
            await bridge(origin, room, "", selected, stop, emit, cookie=cookie, deadline=deadline, write_mode=write_mode, backend=backend)
            return
        except Exception as exc:
            if stop.is_set():
                return
            if isinstance(exc, GattConfigurationError):
                emit("log", "BLE-Konfiguration prüfen: " + diagnostic_error(exc))
                return
            # Authentication/protocol failure requires user action, not repeated login.
            if isinstance(exc, (ValueError, PermissionError)) or "Berechtigung" in str(exc) or getattr(getattr(exc, "response", None), "status_code", None) in (401, 403) or getattr(getattr(exc, "rcvd", None), "code", None) == 1008:
                emit("log", "Zugang oder Raum-Berechtigung ungültig. Bitte erneut anmelden.")
                return
            emit("state", "Verbindung unterbrochen – Wiederverbindung …")
            emit("log", "Cloud oder BLE nicht erreichbar. Erneuter Versuch in " + str(delay) + " Sekunden.")
            for _ in range(delay * 5):
                if stop.is_set() or time.monotonic() >= deadline:
                    return
                await asyncio.sleep(.2)
            delay = min(delay * 2, 30)
            retry = True
    if not stop.is_set():
        emit("log", "Vier-Stunden-Zugang abgelaufen. Bitte erneut verbinden.")

class Panel:
    def __init__(self, root):
        self.root, self.events = root, queue.Queue()
        self.found, self.worker, self.stop = [], None, threading.Event()
        self.closing = False
        self.settings = preferences.load_settings()
        root.title("RS-Ausbildung – BLE Connector · 1.5")
        root.geometry("780x720")
        root.minsize(650, 640)
        self.url = tk.StringVar(value=self.settings.get("origin", DEFAULT_URL))
        self.room = tk.StringVar(value=self.settings.get("room", "1"))
        self.code = tk.StringVar()
        self.remember = tk.BooleanVar(value=False)
        self.write_mode = tk.StringVar(value=next(iter(WRITE_MODES)))
        self.backend = tk.StringVar(value=next(iter(BACKENDS)) if sys.platform == "win32" else list(BACKENDS)[-1])
        self.status = tk.StringVar(value="Nicht verbunden")
        frame = ttk.Frame(root, padding=18)
        frame.pack(fill="both", expand=True)
        frame.columnconfigure(1, weight=1)
        ttk.Label(frame, text="RS-Ausbildung · BLE Connector", font=("Segoe UI", 19, "bold")).grid(row=0, columnspan=2, sticky="w", pady=(0, 12))
        ttk.Label(frame, text="Serveradresse").grid(row=1, column=0, sticky="w")
        self.url_entry = ttk.Entry(frame, textvariable=self.url)
        self.url_entry.grid(row=1, column=1, sticky="ew", pady=4)
        ttk.Label(frame, text="Trainingsraum").grid(row=2, column=0, sticky="w")
        self.room_box = ttk.Combobox(frame, textvariable=self.room, values=("1", "2"), state="readonly", width=8)
        self.room_box.grid(row=2, column=1, sticky="w", pady=4)
        ttk.Label(frame, text="BLE-Zugangscode").grid(row=3, column=0, sticky="w")
        self.code_entry = ttk.Entry(frame, textvariable=self.code, show="•")
        self.code_entry.grid(row=3, column=1, sticky="ew", pady=4)
        self.remember_box = ttk.Checkbutton(frame, text="Zugangscode sicher auf diesem PC merken", variable=self.remember, command=self.toggle_remember)
        self.remember_box.grid(row=4, column=1, sticky="w")
        self.forget_button = ttk.Button(frame, text="Code vergessen", command=self.forget)
        self.forget_button.grid(row=4, column=0, sticky="w")
        ttk.Label(frame, text="BLE-Schreibmodus").grid(row=5, column=0, sticky="w")
        self.mode_box = ttk.Combobox(frame, textvariable=self.write_mode, values=tuple(WRITE_MODES), state="readonly")
        self.mode_box.grid(row=5, column=1, sticky="ew", pady=4)
        ttk.Label(frame, text="BLE-Anbindung").grid(row=6, column=0, sticky="w")
        self.backend_box = ttk.Combobox(frame, textvariable=self.backend, values=tuple(BACKENDS) if sys.platform == "win32" else (list(BACKENDS)[-1],), state="readonly")
        self.backend_box.grid(row=6, column=1, sticky="ew", pady=4)
        self.scan_button = ttk.Button(frame, text="Geräte suchen", command=self.scan)
        self.scan_button.grid(row=7, columnspan=2, sticky="w", pady=(12, 4))
        ttk.Label(frame, text="Geräte dieses Raums anklicken (maximal eines je Typ).").grid(row=8, columnspan=2, sticky="w")
        self.listbox = tk.Listbox(frame, selectmode=tk.MULTIPLE, height=7, exportselection=False)
        self.listbox.grid(row=9, columnspan=2, sticky="nsew", pady=7)
        frame.rowconfigure(9, weight=1)
        controls = ttk.Frame(frame)
        controls.grid(row=10, columnspan=2, sticky="ew")
        self.connect_button = ttk.Button(controls, text="Verbinden", command=self.start)
        self.connect_button.pack(side="left")
        self.stop_button = ttk.Button(controls, text="Trennen", command=self.request_stop, state="disabled")
        self.stop_button.pack(side="left", padx=8)
        self.test_button = ttk.Button(controls, text="BLE-Test (ohne Cloud)", command=self.start_test)
        self.test_button.pack(side="left", padx=8)
        ttk.Label(frame, textvariable=self.status, font=("Segoe UI", 11, "bold")).grid(row=11, columnspan=2, sticky="w", pady=8)
        self.output = tk.Text(frame, height=6, wrap="word", state="disabled", font=("Consolas", 10))
        self.output.grid(row=12, columnspan=2, sticky="nsew")
        self.room_box.bind("<<ComboboxSelected>>", self.scope_changed)
        self.url_entry.bind("<FocusOut>", self.scope_changed)
        self.active_scope = None
        self.scope_changed()
        root.protocol("WM_DELETE_WINDOW", self.close)
        root.after(100, self.poll)

    def scope_changed(self, event=None):
        try:
            key = preferences.scope(origin_from(self.url.get()), self.room.get())
        except ValueError:
            key = None
        if key == self.active_scope:
            return
        self.active_scope = key
        self.code.set("")
        self.remember.set(False)
        self.found = []
        self.listbox.delete(0, tk.END)
        if key and sys.platform == "win32":
            try:
                code = preferences.get_code(key)
                self.code.set(code)
                self.remember.set(bool(code))
            except Exception:
                self.emit("log", "Gespeicherter Zugangscode konnte nicht gelesen werden.")

    def toggle_remember(self):
        if not self.remember.get() and self.active_scope:
            try:
                preferences.forget_code(self.active_scope)
            except Exception:
                self.emit("log", "Gespeicherter Code konnte nicht entfernt werden.")

    def forget(self):
        self.remember.set(False)
        self.toggle_remember()
        self.code.set("")

    def emit(self, kind, value):
        self.events.put((kind, value))

    def busy(self, active, can_stop=False):
        for widget in (self.scan_button, self.connect_button, self.test_button, self.url_entry, self.code_entry, self.remember_box, self.forget_button):
            widget.configure(state="disabled" if active else "normal")
        self.room_box.configure(state="disabled" if active else "readonly")
        self.mode_box.configure(state="disabled" if active else "readonly")
        self.backend_box.configure(state="disabled" if active else "readonly")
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
                self.emit("log", "Fehler: " + (str(exc) if isinstance(exc, ValueError) else diagnostic_error(exc)))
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
        remember = self.remember.get()
        write_mode = WRITE_MODES[self.write_mode.get()]
        if write_mode == "unconfirmed":
            self.emit("log", "Unbestätigtes Schreiben ist nur für den lokalen Diagnosetest vorgesehen. Bitte V1 oder POX V2 auswählen.")
            return
        backend = BACKENDS[self.backend.get()]
        self.settings.setdefault("devices", {})[preferences.scope(origin, room)] = [dev.address for dev, _, _ in selected]
        self.settings.update(origin=origin, room=room)
        try:
            preferences.save_settings(self.settings)
        except OSError:
            self.emit("log", "Lokale Einstellungen konnten nicht gespeichert werden.")
        if not remember:
            self.code.set("")
        self.status.set("Verbinde …")
        self.launch(lambda: reconnecting_bridge(origin, room, code, selected, self.stop, self.emit, remember, write_mode, backend), True)

    def start_test(self):
        try:
            selected = select_devices(self.found, self.listbox.curselection())
            if len(selected) != 1:
                raise ValueError("Für den lokalen BLE-Test bitte genau ein Gerät auswählen.")
        except ValueError as exc:
            self.emit("log", str(exc))
            return
        if not messagebox.askyesno("Lokaler BLE-Test", "Nur außerhalb eines laufenden Trainings starten. Der Test sendet 20 künstliche Werte direkt an das ausgewählte Gerät. Andere Connectoren vorher trennen. Fortfahren?"):
            return
        mode = WRITE_MODES[self.write_mode.get()]
        backend = BACKENDS[self.backend.get()]
        self.launch(lambda: local_ble_test(selected[0], self.stop, self.emit, mode, backend=backend), True)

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
                saved = self.settings.get("devices", {}).get(self.active_scope, [])
                for i, (dev, typ, name) in enumerate(value):
                    self.listbox.insert(tk.END, f"{name} | {typ} | {dev.address}")
                    if dev.address in saved:
                        self.listbox.selection_set(i)
                self.status.set(f"{len(value)} VitaSim-Geräte gefunden")
            elif kind == "state":
                self.status.set(value)
            elif kind == "log":
                self.output.configure(state="normal")
                self.output.insert(tk.END, value + "\n")
                lines = int(self.output.index("end-1c").split(".")[0])
                if lines > 300:
                    self.output.delete("1.0", f"{lines-300}.0")
                self.output.see(tk.END)
                self.output.configure(state="disabled")
            elif kind == "done":
                if self.closing:
                    self.root.destroy()
                    return
                self.busy(False)
                if self.status.get().startswith(("Verbunden", "Verbinde", "Verbindung unterbrochen", "Trennen", "Suche")):
                    self.status.set("Nicht verbunden")
        self.root.after(100, self.poll)

if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "--self-test":
        from bleak.backends.winrt.client import BleakClientWinRT
        from keyring.backends.Windows import WinVaultKeyring
        from windows_ble import load_api
        load_api()
        root = tk.Tk()
        root.withdraw()
        root.update_idletasks()
        root.destroy()
        Path(sys.argv[2]).write_text("OK", encoding="utf-8")
        sys.exit(0)
    root = tk.Tk()
    Panel(root)
    root.mainloop()
