"""Room-PC gateway. Explicit room/device selection, optional Windows vault."""
import asyncio
import json
import urllib.request
import urllib.error
import socket
import ssl
from collections import Counter
import re
from typing import NamedTuple
import queue
import threading
import time
import sys
from pathlib import Path
import preferences
from transport import GattWriter, diagnostic_error, GattConfigurationError
from room_feed import run_live
from vitasim_scan import discover
import tkinter as tk
from tkinter import ttk, messagebox

from connect import (origin_from, login, values_at, PREFIXES, FIELDS,
                     BleakScanner, BleakClient, connect, protocol, DEFAULT_URL)


DEVICE_LABELS = {"pulseox": "Pulsoximeter", "bloodpressure": "Blutdruck", "glucose": "Blutzucker", "thermometer": "Thermometer"}


async def make_writer(client, kind, name, emit, mode="auto"):
    writer = GattWriter(client, protocol.WRITE_UUID, name, lambda message: emit("log", message), mode=mode)
    await writer.prepare()
    return writer

class DirectDevice(NamedTuple):
    address: str


def normalize_address(value):
    text = value.strip().upper().replace("-", ":")
    if re.fullmatch(r"[0-9A-F]{12}", text):
        text = ":".join(text[i:i+2] for i in range(0,12,2))
    if not re.fullmatch(r"(?:[0-9A-F]{2}:){5}[0-9A-F]{2}", text):
        raise ValueError("Bluetooth-Adresse im Format AA:BB:CC:DD:EE:FF eingeben.")
    return text


def client_for(dev):
    if not isinstance(dev, DirectDevice):
        return BleakClient(dev)
    # WinRT uses a BLEDevice address directly. A plain string triggers a fresh scan.
    from bleak.backends.device import BLEDevice
    return BleakClient(BLEDevice(dev.address, None, None), winrt={"use_cached_services": False})


def select_devices(found, indices):
    selected = [assign_type(found[i]) for i in indices]
    if not selected or len({d[1] for d in selected}) != len(selected):
        raise ValueError("Bitte mindestens ein Gerät und höchstens eines je Typ auswählen.")
    return selected

async def scan_devices(report=None):
    return await discover(BleakScanner, PREFIXES, report)


def assign_type(item):
    dev, kind, name = item
    if kind != "unknown":
        return item
    from tkinter.simpledialog import askinteger
    choices = list(DEVICE_LABELS)
    labels = "\n".join(f"{i}. {DEVICE_LABELS[k]}" for i, k in enumerate(choices, 1))
    number = askinteger("VitaSim-Gerät", f"Gerät {dev.address} sendet die VitaSim-Kennung ohne eindeutigen Namen.\n{labels}\nTyp eingeben oder abbrechen:", minvalue=1, maxvalue=len(choices))
    if number is None:
        raise ValueError("Keine Gerätezuordnung vorgenommen.")
    kind = choices[number - 1]
    return dev, kind, DEVICE_LABELS[kind]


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
    client = client_for(dev)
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
            client = client_for(dev)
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
    direct = [row for row in selected if isinstance(row[0], DirectDevice)]
    expected = {(dev.address, kind) for dev, kind, _ in selected if not isinstance(dev, DirectDevice)}
    while not stop.is_set() and time.monotonic() < deadline:
        try:
            if retry and expected:
                discovered = await scan_devices()
                by_address = dict(expected)
                selected = [(dev, by_address[dev.address], name) for dev, kind, name in discovered
                            if dev.address in by_address and kind in ("unknown", by_address[dev.address])]
                if {(dev.address, kind) for dev, kind, _ in selected} != expected:
                    raise RuntimeError("Nicht alle ausgewählten Geräte erreichbar")
                selected += direct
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

# Presentation only: keep the connection worker, scan, and transport unchanged.
PALETTE = {
    "canvas": "#edf3f7", "card": "#ffffff", "border": "#d6e2e9",
    "ink": "#12354b", "muted": "#536e80", "navy": "#102c40",
    "teal": "#137d70", "teal_hover": "#0d685d", "field": "#f7fafc",
}


def connection_badge(status):
    """Use real connector states, never infer connection success from a click."""
    if status.startswith("Verbunden"):
        return "Verbunden", "#d9f3e8", "#176147"
    if status.startswith(("Verbinde", "Verbindung unterbrochen", "Trennen", "Suche", "Lokaler BLE-Test")):
        return ("Wiederverbindung" if status.startswith("Verbindung unterbrochen") else "Aktivität"), "#fff1cf", "#795416"
    if "fehlgeschlagen" in status:
        return "Fehler", "#fbe0e3", "#8d303b"
    return "Nicht verbunden", "#dfe8ef", "#405c71"


FIXED_ROOMS = {"1": "RS Prüfung – Intern", "2": "RS Prüfung – Trauma", "3": "OST Übungsraum"}


def room_labels(rows):
    if not isinstance(rows, list):
        raise ValueError("Keine Raumliste")
    rooms = {}
    for row in rows:
        if not isinstance(row, dict):
            raise ValueError("Ungültiger Raum")
        key, name = row.get("id"), row.get("name")
        if type(key) is int:
            key = str(key)
        if isinstance(name, str):
            name = " ".join(name.split())
        if (not isinstance(key, str) or not re.fullmatch("[1-9][0-9]{0,3}", key)
                or key in FIXED_ROOMS or key in rooms or not isinstance(name, str)
                or not name.strip() or not name.isprintable()):
            raise ValueError("Ungültiger Raum")
        rooms[key] = name.strip()
    names = {**FIXED_ROOMS, **dict(sorted(rooms.items(), key=lambda pair: pair[1].casefold()))}
    counts = Counter(name.casefold() for name in names.values())
    used = set(counts)
    for key, name in names.items():
        if counts[name.casefold()] > 1:
            i = 0
            while True:
                suffix = ""
                n = i + 1
                while n:
                    n, letter = divmod(n - 1, 26)
                    suffix = chr(65 + letter) + suffix
                label = f"{name} ({suffix})"
                if label.casefold() not in used:
                    break
                i += 1
            names[key] = label
            used.add(label.casefold())
    return names


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def fetch_rooms(origin):
    origin = origin_from(origin)
    request = urllib.request.Request(origin + "/api/platform/training-rooms", headers={
        "Origin": origin, "User-Agent": "VitaSim-Connector/2.0",
        "Cache-Control": "no-cache", "Accept": "application/json"})
    with urllib.request.build_opener(NoRedirect()).open(request, timeout=12) as response:
        payload = response.read(1048577)
    if payload.lstrip().startswith(b"<"):
        raise ValueError("HTML")
    if len(payload) > 1048576:
        raise ValueError("Raumliste zu groß")
    rows = json.loads(payload)
    room_labels(rows)
    return [{"id": str(row["id"]), "name": " ".join(row["name"].split())} for row in rows]


def room_error(exc):
    if isinstance(exc, urllib.error.HTTPError):
        hint = {401: "Zugriff erfordert Anmeldung", 403: "Zugriff verweigert",
                404: "Serveradresse und Website-Version prüfen"}.get(exc.code, "Server prüfen")
        if 300 <= exc.code < 400:
            hint = "Bitte die endgültige Serveradresse eintragen"
        return f"HTTP {exc.code} – {hint}"
    reason = getattr(exc, "reason", exc)
    if isinstance(reason, ssl.SSLError):
        return "TLS-Verbindung oder Zertifikat prüfen"
    if isinstance(reason, socket.gaierror):
        return "Servername nicht auflösbar"
    if isinstance(reason, TimeoutError):
        return "Zeitüberschreitung"
    if isinstance(exc, ValueError):
        if str(exc) == "HTML":
            return "Webseite statt Raumliste erhalten – Serveradresse und Zugriff prüfen"
        return "Ungültige Raumdaten vom Server"
    return "Verbindungsfehler (" + type(reason).__name__ + ")"


class Panel:
    def __init__(self, root):
        self.root, self.events = root, queue.Queue()
        self.found, self.worker, self.stop = [], None, threading.Event()
        self.closing = False
        self.settings = preferences.load_settings()
        root.title("RS-Ausbildung · BLE Connector 2.4")
        root.geometry("840x740")
        root.minsize(700, 650)
        root.configure(background=PALETTE["canvas"])
        self.url = tk.StringVar(value=self.settings.get("origin", DEFAULT_URL))
        self.room = tk.StringVar(value=self.settings.get("room", "1"))
        self.code = tk.StringVar()
        self.remember = tk.BooleanVar(value=False)
        self.status = tk.StringVar(value="Nicht verbunden")
        self.protocols = tk.StringVar(value="")
        self.selected_count = tk.StringVar(value="Keine Geräte ausgewählt")
        self.advanced_visible = False

        p = PALETTE
        style = ttk.Style(root)
        style.theme_use("clam")
        style.configure("TFrame", background=p["canvas"])
        style.configure("Card.TFrame", background=p["card"], borderwidth=1, relief="solid", bordercolor=p["border"])
        style.configure("Inner.TFrame", background=p["card"], borderwidth=0, relief="flat")
        style.configure("TLabel", background=p["canvas"], foreground=p["ink"], font=("Segoe UI", 10))
        style.configure("Card.TLabel", background=p["card"], foreground=p["ink"], font=("Segoe UI", 10))
        style.configure("Section.TLabel", background=p["card"], foreground=p["ink"], font=("Segoe UI", 12, "bold"))
        style.configure("Muted.TLabel", background=p["card"], foreground=p["muted"], font=("Segoe UI", 9))
        style.configure("Card.TCheckbutton", background=p["card"], foreground=p["ink"], font=("Segoe UI", 9), padding=(0, 3))
        style.map("Card.TCheckbutton", background=[("active", p["card"])], foreground=[("disabled", "#8395a0")])
        style.configure("TButton", font=("Segoe UI", 10, "bold"), padding=(14, 8), background=p["card"], foreground=p["ink"], bordercolor=p["border"], lightcolor=p["border"], darkcolor=p["border"], relief="flat", borderwidth=1, focusthickness=2, focuscolor="#58afa5")
        style.map("TButton", background=[("disabled", "#e7edf1"), ("pressed", "#dfeaf0"), ("active", "#f2f7fa")], foreground=[("disabled", "#8395a0")])
        style.configure("Connect.TButton", font=("Segoe UI", 11, "bold"), background=p["teal"], foreground="#ffffff", padding=(22, 10), bordercolor=p["teal"], lightcolor=p["teal"], darkcolor=p["teal"])
        style.map("Connect.TButton", background=[("disabled", "#d5e5e3"), ("pressed", "#095b52"), ("active", p["teal_hover"])], foreground=[("disabled", "#68847e"), ("!disabled", "#ffffff")])
        style.configure("Stop.TButton", foreground="#a23b42", background="#fff7f7", bordercolor="#edcdd0", lightcolor="#edcdd0", darkcolor="#edcdd0")
        style.map("Stop.TButton", background=[("disabled", "#e7edf1"), ("pressed", "#f1d4d7"), ("active", "#f9e5e7")], foreground=[("disabled", "#8395a0")])
        style.configure("TEntry", padding=(9, 7), fieldbackground=p["field"], bordercolor=p["border"], lightcolor=p["border"], darkcolor=p["border"], foreground=p["ink"])
        style.configure("TCombobox", padding=(9, 7), fieldbackground=p["field"], bordercolor=p["border"], lightcolor=p["border"], darkcolor=p["border"], foreground=p["ink"], arrowcolor=p["muted"])
        style.map("TCombobox", fieldbackground=[("disabled", "#edf2f5"), ("readonly", p["field"])], foreground=[("disabled", "#607886"), ("readonly", p["ink"])], selectbackground=[("readonly", p["field"])], selectforeground=[("readonly", p["ink"])])
        style.map("TEntry", fieldbackground=[("disabled", "#edf2f5")], foreground=[("disabled", "#607886")])
        style.configure("Vertical.TScrollbar", background="#c8d8e2", troughcolor="#edf3f7", bordercolor="#edf3f7", arrowcolor="#536e80", arrowsize=13, width=13)
        root.option_add("*TCombobox*Listbox.font", ("Segoe UI", 10))
        root.option_add("*TCombobox*Listbox.selectBackground", "#d6eee9")
        root.option_add("*TCombobox*Listbox.selectForeground", "#15584d")

        header = tk.Frame(root, bg=p["navy"], padx=24, pady=17)
        header.pack(fill="x")
        brand = tk.Frame(header, bg=p["navy"])
        brand.pack(side="left", fill="x", expand=True)
        tk.Label(brand, text="RS-Ausbildung · VitaSim", bg=p["navy"], fg="#c1d9e3", font=("Segoe UI", 10)).pack(anchor="w")
        tk.Label(brand, text="BLE Connector", bg=p["navy"], fg="#ffffff", font=("Segoe UI", 22, "bold")).pack(anchor="w")
        badge_box = tk.Frame(header, bg=p["navy"])
        badge_box.pack(side="right", anchor="e")
        self.status_badge = tk.Label(badge_box, font=("Segoe UI", 10, "bold"), padx=12, pady=6)
        self.status_badge.pack(anchor="e")
        tk.Label(badge_box, text="Version 2.4", bg=p["navy"], fg="#b4ccd9", font=("Segoe UI", 9)).pack(anchor="e", pady=(5, 0))
        self.status.trace_add("write", self.refresh_badge)
        self.refresh_badge()
        frame = ttk.Frame(root, padding=(19, 14))
        frame.pack(fill="both", expand=True)
        frame.columnconfigure(0, weight=1)
        frame.rowconfigure(1, weight=1)
        frame.rowconfigure(3, weight=1)

        room_card = ttk.Frame(frame, style="Card.TFrame", padding=(16, 11))
        room_card.grid(row=0, column=0, sticky="ew", pady=(0, 10))
        room_card.columnconfigure(1, weight=1)
        ttk.Label(room_card, text="Trainingsraum", style="Section.TLabel").grid(row=0, column=0, sticky="w")
        self.room_names = {}
        self.room_origin = None
        self.room_pending = set()
        self.room_choice = tk.StringVar()
        self.room_box = ttk.Combobox(room_card, textvariable=self.room_choice, state="readonly", width=16)
        self.room_box.grid(row=0, column=1, sticky="ew", padx=(12, 12))
        actions = ttk.Frame(room_card, style="Inner.TFrame")
        actions.grid(row=0, column=2, sticky="e")
        self.refresh_button = ttk.Button(actions, text="Aktualisieren", command=self.refresh_rooms)
        self.refresh_button.pack(side="left", padx=(0, 6))
        self.server_toggle = ttk.Button(actions, text="Server einstellen", command=self.toggle_server)
        self.server_toggle.pack(side="left")
        self.advanced = ttk.Frame(room_card, style="Inner.TFrame")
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

        device_card = ttk.Frame(frame, style="Card.TFrame", padding=(16, 11))
        device_card.grid(row=1, column=0, sticky="nsew", pady=(0, 10))
        device_card.columnconfigure(0, weight=1)
        device_card.rowconfigure(2, weight=1)
        ttk.Label(device_card, text="Simulationsgeräte", style="Section.TLabel").grid(row=0, column=0, sticky="w")
        actions = ttk.Frame(device_card, style="Inner.TFrame")
        actions.grid(row=0, column=1, sticky="e")
        self.direct_button = ttk.Button(actions, text="Direkt per Adresse", command=self.manual)
        if sys.platform == "win32":
            self.direct_button.grid(row=0, column=0, padx=(0,6))
        self.scan_button = ttk.Button(actions, text="Geräte suchen", command=self.scan)
        self.scan_button.grid(row=0, column=1, sticky="e")
        ttk.Label(device_card, text="Geräte dieses Raums auswählen · V2 wird automatisch erkannt", style="Muted.TLabel").grid(row=1, column=0, columnspan=2, sticky="w", pady=(3, 7))
        listing = ttk.Frame(device_card, style="Inner.TFrame")
        listing.grid(row=2, column=0, columnspan=2, sticky="nsew")
        listing.columnconfigure(0, weight=1)
        listing.rowconfigure(0, weight=1)
        self.listbox = tk.Listbox(listing, selectmode=tk.MULTIPLE, height=4, exportselection=False,
                                  font=("Segoe UI", 11), bg=p["field"], fg=p["ink"], disabledforeground="#607886", relief="flat",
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
        self.stop_button = ttk.Button(controls, text="Trennen", command=self.request_stop, state="disabled", style="Stop.TButton")
        self.stop_button.pack(side="left", padx=8)
        self.test_button = ttk.Button(controls, text="BLE-Test (ohne Cloud)", command=self.start_test)
        self.test_button.pack(side="right")

        log_card = ttk.Frame(frame, style="Card.TFrame", padding=(16, 10))
        log_card.grid(row=3, column=0, sticky="nsew")
        log_card.columnconfigure(0, weight=1)
        log_card.rowconfigure(2, weight=1)
        ttk.Label(log_card, textvariable=self.status, style="Section.TLabel").grid(row=0, column=0, sticky="w")
        self.copy_button = ttk.Button(log_card, text="Protokoll kopieren", command=self.copy_log)
        self.copy_button.grid(row=0, column=1, sticky="e")
        ttk.Label(log_card, textvariable=self.protocols, style="Muted.TLabel", wraplength=600).grid(row=1, column=0, columnspan=2, sticky="w")
        log_area = ttk.Frame(log_card, style="Inner.TFrame")
        log_area.grid(row=2, column=0, columnspan=2, sticky="nsew", pady=(5, 0))
        log_area.columnconfigure(0, weight=1)
        log_area.rowconfigure(0, weight=1)
        self.output = tk.Text(log_area, height=6, wrap="word", state="disabled", font=("Consolas", 10),
                              bg="#122e43", fg="#deedf3", selectbackground="#317f80", selectforeground="#ffffff", relief="flat", padx=11, pady=9, highlightthickness=0)
        self.output.grid(row=0, column=0, sticky="nsew")
        log_scroll = ttk.Scrollbar(log_area, orient="vertical", command=self.output.yview)
        log_scroll.grid(row=0, column=1, sticky="ns")
        self.output.configure(yscrollcommand=log_scroll.set)

        self.room_box.bind("<<ComboboxSelected>>", self.select_room)
        self.url_entry.bind("<FocusOut>", self.scope_changed)
        self.listbox.bind("<<ListboxSelect>>", self.update_selection)
        self.active_scope = None
        self.scope_changed()
        if "--self-test" not in sys.argv:
            root.after(60000, self.periodic_rooms)
        root.protocol("WM_DELETE_WINDOW", self.close)
        root.after(100, self.poll)
        root.after(350, lambda: self.scan() if not self.found and not self.root.grab_current() else None)

    def refresh_badge(self, *args):
        label, background, foreground = connection_badge(self.status.get())
        self.status_badge.configure(text=label, bg=background, fg=foreground)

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
        index = self.room_box.current()
        if 0 <= index < len(self.room_names):
            self.room.set(list(self.room_names)[index])
            self.scope_changed()

    def display_rooms(self, names):
        self.room_names = names
        self.room_box.configure(values=tuple(names.values()))
        self.room_choice.set(names.get(self.room.get(), "Raum auswählen"))

    def periodic_rooms(self):
        if str(self.root.tk.call("focus")) != str(self.url_entry):
            self.refresh_rooms()
        self.root.after(60000, self.periodic_rooms)

    def refresh_rooms(self):
        self.scope_changed()
        origin = self.room_origin
        if not origin or origin in self.room_pending:
            return
        self.room_pending.add(origin)
        self.refresh_button.configure(text="Lädt …", state="disabled")

        def load():
            try:
                rows = fetch_rooms(origin)
            except Exception as exc:
                self.emit("rooms", (origin, None, room_error(exc)))
            else:
                self.emit("rooms", (origin, rows))

        threading.Thread(target=load, daemon=True).start()

    def receive_rooms(self, origin, rows, error="Abruf fehlgeschlagen"):
        self.room_pending.discard(origin)
        if origin != self.room_origin:
            return
        self.refresh_button.configure(text="Aktualisieren", state="normal")
        if rows is None:
            self.rooms_failed = True
            self.emit("log", f"Raumliste – {error}. Letzter Stand bleibt erhalten.")
            return
        names = room_labels(rows)
        if names != self.room_names or getattr(self, "rooms_failed", True):
            self.emit("log", f"Raumliste aktualisiert – {len(names)} Räume verfügbar.")
        self.rooms_failed = False
        if self.room.get() and self.room.get() not in names:
            self.room.set("")
            self.emit("log", "Raum nicht mehr verfügbar. Bitte einen anderen Raum auswählen.")
        self.display_rooms(names)
        self.scope_changed()
        cache = self.settings.setdefault("room_lists", {})
        if cache.get(origin) != rows:
            cache[origin] = rows
            try:
                preferences.save_settings(self.settings)
            except OSError:
                self.emit("log", "Raumliste konnte nicht gespeichert werden.")

    def scope_changed(self, event=None):
        try:
            origin = origin_from(self.url.get())
        except ValueError:
            origin = None
        if origin != self.room_origin:
            if self.room_origin:
                self.room.set("")
            self.room_origin = origin
            try:
                names = room_labels(self.settings.get("room_lists", {}).get(origin, []))
            except ValueError:
                names = FIXED_ROOMS
            self.display_rooms(names if origin else {})
            pending = origin in self.room_pending
            self.refresh_button.configure(text="Lädt …" if pending else "Aktualisieren",
                                          state="normal" if origin and not pending else "disabled")
            if origin and "--self-test" not in sys.argv:
                self.root.after_idle(self.refresh_rooms)
        key = preferences.scope(origin, self.room.get()) if origin and self.room.get() in self.room_names else None
        if key == self.active_scope:
            return
        self.active_scope = key
        self.code.set("")
        self.remember.set(False)
        scanned = self.found
        disabled = self.listbox.cget("state") == "disabled"
        self.show_devices(scanned)
        if disabled:
            self.listbox.configure(state="disabled")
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
        for widget in (self.direct_button, self.scan_button, self.connect_button, self.test_button, self.url_entry, self.code_entry, self.remember_box, self.forget_button, self.server_toggle):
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

    def show_devices(self, scanned, choose=None):
        saved = self.settings.get("devices", {}).get(self.active_scope, [])
        direct = self.settings.get("direct", {}).get(self.active_scope, {}) if sys.platform == "win32" else {}
        self.found = [(DirectDevice(addr), typ, "Direkt") for addr, typ in direct.items() if typ in DEVICE_LABELS]
        self.found.extend(row for row in scanned if row[0].address.upper() not in direct and not isinstance(row[0], DirectDevice))
        self.listbox.configure(state="normal")
        self.listbox.delete(0, tk.END)
        for i, (dev, typ, name) in enumerate(self.found):
            label = DEVICE_LABELS.get(typ, "Dienst erkannt")
            self.listbox.insert(tk.END, f"  {name}  ·  {label}  ·  {dev.address}")
            if (choose is not None and choose == dev.address) or (choose is None and typ != "unknown" and dev.address in saved):
                self.listbox.selection_set(i)
        self.update_selection()

    def manual(self):
        from tkinter import simpledialog
        if not self.active_scope:
            messagebox.showerror("Direktverbindung", "Server und Raum prüfen.")
            return
        selected = self.listbox.curselection()
        initial = self.found[selected[0]][0].address if len(selected)==1 else ""
        raw = simpledialog.askstring("Direkt per Adresse", "Bluetooth-Adresse aus Chrome eingeben. Sie wird für diesen Raum gespeichert.", initialvalue=initial, parent=self.root)
        if raw is None:
            return
        try:
            address = normalize_address(raw)
        except ValueError as exc:
            messagebox.showerror("Direktverbindung", str(exc))
            return
        devices = self.settings.setdefault("direct", {}).setdefault(self.active_scope, {})
        kinds = list(DEVICE_LABELS)
        labels = "\n".join(f"{i}. {DEVICE_LABELS[k]}" for i,k in enumerate(kinds,1))
        remove = address in devices
        if remove:
            labels += "\n0. Gespeicherte Adresse entfernen"
        choice = simpledialog.askinteger("Gerätetyp", labels, minvalue=0 if remove else 1, maxvalue=len(kinds), parent=self.root)
        if choice is None:
            return
        if choice:
            devices[address] = kinds[choice-1]
        else:
            del devices[address]
        try:
            preferences.save_settings(self.settings)
        except OSError:
            self.emit("log", "Direktadresse nur für diese Sitzung übernommen.")
        self.show_devices(self.found, address)
        self.status.set("Direktadresse ausgewählt" if choice else "Adresse entfernt")

    def scan(self):
        if self.worker and self.worker.is_alive():
            return
        self.status.set("Suche BLE-Geräte …")
        async def task():
            self.emit("devices", await scan_devices(lambda text: self.emit("log", text)))
        self.launch(task)

    def start(self):
        try:
            origin = origin_from(self.url.get())
            if origin != self.room_origin or self.room.get() not in self.room_names:
                self.scope_changed()
                raise ValueError("Bitte einen Trainingsraum aus der Liste auswählen.")
            room, code = self.room.get(), self.code.get().strip()
            if not (room.isascii() and room.isdigit() and 1 <= len(room) <= 4 and room[0] != "0") or not 32 <= len(code) <= 256:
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
            if kind == "rooms":
                self.receive_rooms(*value)
            elif kind == "devices":
                self.show_devices(value)
                self.status.set(f"Suche: {len(value)} Treffer · Liste: {len(self.found)} Geräte")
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
        panel = Panel(root)
        panel.display_rooms(room_labels([{"id": "12", "name": "Schulungsraum"}]))
        panel.room_box.current(3)
        panel.select_room()
        if panel.room.get() != "12" or panel.room_choice.get() != "Schulungsraum":
            raise RuntimeError("Dynamische Raumauswahl fehlgeschlagen")
        root.update_idletasks()
        root.destroy()
        Path(sys.argv[2]).write_text("OK", encoding="utf-8")
        sys.exit(0)
    root = tk.Tk()
    Panel(root)
    root.mainloop()
