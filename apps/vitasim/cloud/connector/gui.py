"""Room-PC gateway. Explicit room/device selection, optional Windows vault."""
import asyncio
import queue
import threading
import time
import sys
from pathlib import Path
import preferences
from transport import GattWriter, diagnostic_error, GattConfigurationError
from room_feed import run_live
import tkinter as tk
from tkinter import ttk, messagebox

from connect import (origin_from, login, values_at, PREFIXES, FIELDS,
                     BleakScanner, BleakClient, connect, protocol, DEFAULT_URL)


DEVICE_LABELS = {"pulseox": "Pulsoximeter", "bloodpressure": "Blutdruck", "glucose": "Blutzucker", "thermometer": "Thermometer"}


async def make_writer(client, kind, name, emit, mode="auto"):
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


async def local_ble_test(device, stop, emit, write_mode="auto", *, count=20, interval=2.0):
    """Isolate Windows-to-ESP32 BLE; never authenticate or contact the cloud."""
    dev, kind, name = device
    client = BleakClient(dev)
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

async def bridge(origin, room, code, selected, stop, emit, *, cookie=None, deadline=None, write_mode="auto"):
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
            client = BleakClient(dev)
            # Track even a partially connected client for cleanup.
            clients[kind] = client
            await asyncio.wait_for(client.connect(), timeout=20)
            emit("log", name + " verbunden.")
            stage = "BLE-GATT-Charakteristik: " + name
            writers[kind] = await make_writer(client, kind, name, emit, write_mode)
        emit("protocols", " · ".join(f"{DEVICE_LABELS.get(kind, kind)}: {'V2' if writer.mode == 'display' else 'V1'}" for kind, writer in writers.items()))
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
        emit("protocols", "")
        emit("log", "Lokale BLE-Verbindungen getrennt.")

async def reconnecting_bridge(origin, room, code, selected, stop, emit, remember=False, write_mode="auto"):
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
            await bridge(origin, room, "", selected, stop, emit, cookie=cookie, deadline=deadline, write_mode=write_mode)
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
        root.title("RS-Ausbildung · BLE Connector 2.0")
        root.geometry("800x710")
        root.minsize(650, 625)
        root.configure(background="#eaf1f5")
        self.url = tk.StringVar(value=self.settings.get("origin", DEFAULT_URL))
        self.room = tk.StringVar(value=self.settings.get("room", "1"))
        self.code = tk.StringVar()
        self.remember = tk.BooleanVar(value=False)
        self.status = tk.StringVar(value="Nicht verbunden")
        self.protocols = tk.StringVar(value="")
        self.selected_count = tk.StringVar(value="Keine Geräte ausgewählt")
        self.advanced_visible = False

        style = ttk.Style(root)
        style.theme_use("clam")
        style.configure("TFrame", background="#eaf1f5")
        style.configure("Card.TFrame", background="#ffffff")
        style.configure("TLabel", background="#eaf1f5", foreground="#15384e", font=("Segoe UI", 10))
        style.configure("Card.TLabel", background="#ffffff", foreground="#15384e")
        style.configure("Section.TLabel", background="#ffffff", foreground="#15384e", font=("Segoe UI", 12, "bold"))
        style.configure("Muted.TLabel", background="#ffffff", foreground="#536b79", font=("Segoe UI", 9))
        style.configure("Card.TCheckbutton", background="#ffffff", foreground="#15384e")
        style.configure("TButton", font=("Segoe UI", 10), padding=(12, 8), background="#f7fafb", foreground="#15384e", bordercolor="#cedce3")
        style.configure("Connect.TButton", font=("Segoe UI", 10, "bold"), background="#087d70", foreground="#ffffff", padding=(18, 9), bordercolor="#087d70")
        style.map("Connect.TButton", background=[("disabled", "#b2ccc8"), ("active", "#096c62")], foreground=[("disabled", "#edf3f2")])
        style.configure("TEntry", padding=6)
        style.configure("TCombobox", padding=5, fieldbackground="#ffffff")

        header = tk.Frame(root, bg="#102f46", padx=22, pady=17)
        header.pack(fill="x")
        tk.Label(header, text="RS-Ausbildung", bg="#102f46", fg="#ffffff", font=("Segoe UI", 20, "bold")).pack(anchor="w")
        tk.Label(header, text="VitaSim · BLE Connector 2.0", bg="#102f46", fg="#c7e4ea", font=("Segoe UI", 10)).pack(anchor="w")
        frame = ttk.Frame(root, padding=(18, 14))
        frame.pack(fill="both", expand=True)
        frame.columnconfigure(0, weight=1)
        frame.rowconfigure(1, weight=1)
        frame.rowconfigure(3, weight=1)

        room_card = ttk.Frame(frame, style="Card.TFrame", padding=(15, 12))
        room_card.grid(row=0, column=0, sticky="ew", pady=(0, 10))
        room_card.columnconfigure(1, weight=1)
        ttk.Label(room_card, text="Trainingsraum", style="Section.TLabel").grid(row=0, column=0, sticky="w")
        self.room_names = {"1": "1 · RS Prüfung - Intern", "2": "2 · RS Prüfung - Trauma", "3": "3 · OST Übungsraum"}
        self.room_choice = tk.StringVar(value=self.room_names.get(self.room.get(), self.room_names["1"]))
        self.room_box = ttk.Combobox(room_card, textvariable=self.room_choice, values=tuple(self.room_names.values()), state="readonly", width=25)
        self.room_box.grid(row=0, column=1, sticky="w", padx=10)
        self.server_toggle = ttk.Button(room_card, text="Server einstellen", command=self.toggle_server)
        self.server_toggle.grid(row=0, column=2, sticky="e")
        self.advanced = ttk.Frame(room_card, style="Card.TFrame")
        self.advanced.grid(row=1, column=0, columnspan=3, sticky="ew", pady=(8, 0))
        self.advanced.columnconfigure(1, weight=1)
        ttk.Label(self.advanced, text="Serveradresse", style="Card.TLabel").grid(row=0, column=0, sticky="w", padx=(0, 10))
        self.url_entry = ttk.Entry(self.advanced, textvariable=self.url)
        self.url_entry.grid(row=0, column=1, sticky="ew")
        self.advanced.grid_remove()
        ttk.Label(room_card, text="BLE-Zugangscode", style="Card.TLabel").grid(row=2, column=0, sticky="w", pady=(10, 4))
        self.code_entry = ttk.Entry(room_card, textvariable=self.code, show="•")
        self.code_entry.grid(row=2, column=1, columnspan=2, sticky="ew", padx=(10, 0), pady=(10, 4))
        self.remember_box = ttk.Checkbutton(room_card, text="Zugangscode sicher auf diesem PC merken", variable=self.remember, command=self.toggle_remember, style="Card.TCheckbutton")
        self.remember_box.grid(row=3, column=0, columnspan=2, sticky="w")
        self.forget_button = ttk.Button(room_card, text="Code vergessen", command=self.forget)
        self.forget_button.grid(row=3, column=2, sticky="e")

        device_card = ttk.Frame(frame, style="Card.TFrame", padding=(15, 12))
        device_card.grid(row=1, column=0, sticky="nsew", pady=(0, 10))
        device_card.columnconfigure(0, weight=1)
        device_card.rowconfigure(2, weight=1)
        ttk.Label(device_card, text="Simulationsgeräte", style="Section.TLabel").grid(row=0, column=0, sticky="w")
        self.scan_button = ttk.Button(device_card, text="Geräte suchen", command=self.scan)
        self.scan_button.grid(row=0, column=1, sticky="e")
        ttk.Label(device_card, text="Geräte dieses Raums auswählen · V2 wird automatisch erkannt", style="Muted.TLabel").grid(row=1, column=0, columnspan=2, sticky="w", pady=(3, 7))
        listing = ttk.Frame(device_card, style="Card.TFrame")
        listing.grid(row=2, column=0, columnspan=2, sticky="nsew")
        listing.columnconfigure(0, weight=1)
        listing.rowconfigure(0, weight=1)
        self.listbox = tk.Listbox(listing, selectmode=tk.MULTIPLE, height=4, exportselection=False,
                                  font=("Segoe UI", 11), bg="#f1f6f8", fg="#15384e", relief="flat",
                                  highlightthickness=1, highlightbackground="#d3e1e6",
                                  selectbackground="#cbe8e2", selectforeground="#0e5148", activestyle="none")
        self.listbox.grid(row=0, column=0, sticky="nsew")
        device_scroll = ttk.Scrollbar(listing, orient="vertical", command=self.listbox.yview)
        device_scroll.grid(row=0, column=1, sticky="ns")
        self.listbox.configure(yscrollcommand=device_scroll.set)
        ttk.Label(device_card, textvariable=self.selected_count, style="Muted.TLabel").grid(row=3, column=0, columnspan=2, sticky="w", pady=(6, 0))

        controls = ttk.Frame(frame)
        controls.grid(row=2, column=0, sticky="ew", pady=(0, 10))
        self.connect_button = ttk.Button(controls, text="Verbinden", command=self.start, style="Connect.TButton")
        self.connect_button.pack(side="left")
        self.stop_button = ttk.Button(controls, text="Trennen", command=self.request_stop, state="disabled")
        self.stop_button.pack(side="left", padx=8)
        self.test_button = ttk.Button(controls, text="BLE-Test (ohne Cloud)", command=self.start_test)
        self.test_button.pack(side="right")

        log_card = ttk.Frame(frame, style="Card.TFrame", padding=(15, 10))
        log_card.grid(row=3, column=0, sticky="nsew")
        log_card.columnconfigure(0, weight=1)
        log_card.rowconfigure(2, weight=1)
        ttk.Label(log_card, textvariable=self.status, style="Section.TLabel").grid(row=0, column=0, sticky="w")
        self.copy_button = ttk.Button(log_card, text="Protokoll kopieren", command=self.copy_log)
        self.copy_button.grid(row=0, column=1, sticky="e")
        ttk.Label(log_card, textvariable=self.protocols, style="Muted.TLabel", wraplength=600).grid(row=1, column=0, columnspan=2, sticky="w")
        log_area = ttk.Frame(log_card, style="Card.TFrame")
        log_area.grid(row=2, column=0, columnspan=2, sticky="nsew", pady=(5, 0))
        log_area.columnconfigure(0, weight=1)
        log_area.rowconfigure(0, weight=1)
        self.output = tk.Text(log_area, height=6, wrap="word", state="disabled", font=("Consolas", 10),
                              bg="#f1f6f8", fg="#15384e", relief="flat", padx=8, pady=6)
        self.output.grid(row=0, column=0, sticky="nsew")
        log_scroll = ttk.Scrollbar(log_area, orient="vertical", command=self.output.yview)
        log_scroll.grid(row=0, column=1, sticky="ns")
        self.output.configure(yscrollcommand=log_scroll.set)

        self.room_box.bind("<<ComboboxSelected>>", self.select_room)
        self.url_entry.bind("<FocusOut>", self.scope_changed)
        self.listbox.bind("<<ListboxSelect>>", self.update_selection)
        self.active_scope = None
        self.scope_changed()
        root.protocol("WM_DELETE_WINDOW", self.close)
        root.after(100, self.poll)
        root.after(350, self.scan)

    def toggle_server(self):
        self.advanced_visible = not self.advanced_visible
        if self.advanced_visible:
            self.advanced.grid()
            self.server_toggle.configure(text="Server ausblenden")
        else:
            self.scope_changed()
            self.advanced.grid_remove()
            self.server_toggle.configure(text="Server einstellen")

    def copy_log(self):
        self.root.clipboard_clear()
        self.root.clipboard_append(self.output.get("1.0", "end-1c"))

    def update_selection(self, event=None):
        n = len(self.listbox.curselection())
        self.selected_count.set(f"{n} Gerät{'e' if n != 1 else ''} ausgewählt" if n else "Keine Geräte ausgewählt")

    def select_room(self, event=None):
        self.room.set(self.room_choice.get().split(" · ", 1)[0])
        self.scope_changed()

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
        self.update_selection()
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
        for widget in (self.scan_button, self.connect_button, self.test_button, self.url_entry, self.code_entry, self.remember_box, self.forget_button, self.server_toggle):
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
                self.emit("log", "Fehler: " + (str(exc) if isinstance(exc, ValueError) else diagnostic_error(exc)))
            finally:
                self.emit("done", None)
        self.worker = threading.Thread(target=run, daemon=True)
        self.worker.start()

    def scan(self):
        if self.worker and self.worker.is_alive():
            return
        self.status.set("Suche BLE-Geräte …")
        self.listbox.delete(0, tk.END)
        self.found = []
        self.update_selection()
        async def task():
            self.emit("devices", await scan_devices())
        self.launch(task)

    def start(self):
        try:
            origin = origin_from(self.url.get())
            room, code = self.room.get(), self.code.get().strip()
            if room not in ("1", "2", "3") or not 32 <= len(code) <= 256:
                raise ValueError("Raum und langen BLE-Zugangscode (32–256 Zeichen) eingeben, nicht den Trainings-PIN.")
            selected = select_devices(self.found, self.listbox.curselection())
        except Exception as exc:
            self.emit("log", str(exc))
            return
        remember = self.remember.get()
        self.settings.setdefault("devices", {})[preferences.scope(origin, room)] = [dev.address for dev, _, _ in selected]
        self.settings.update(origin=origin, room=room)
        try:
            preferences.save_settings(self.settings)
        except OSError:
            self.emit("log", "Lokale Einstellungen konnten nicht gespeichert werden.")
        if not remember:
            self.code.set("")
        self.status.set("Verbinde …")
        self.launch(lambda: reconnecting_bridge(origin, room, code, selected, self.stop, self.emit, remember), True)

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
        self.launch(lambda: local_ble_test(selected[0], self.stop, self.emit), True)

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
                    self.listbox.insert(tk.END, f"  {name}  ·  {DEVICE_LABELS.get(typ,typ)}  ·  {dev.address}")
                    if dev.address in saved:
                        self.listbox.selection_set(i)
                self.update_selection()
                self.status.set(f"{len(value)} VitaSim-Geräte gefunden")
            elif kind == "state":
                self.status.set(value)
            elif kind == "protocols":
                self.protocols.set(value)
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
        root = tk.Tk()
        root.withdraw()
        Panel(root)
        root.update_idletasks()
        root.destroy()
        Path(sys.argv[2]).write_text("OK", encoding="utf-8")
        sys.exit(0)
    root = tk.Tk()
    Panel(root)
    root.mainloop()
