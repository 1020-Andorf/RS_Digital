"""Headless tests of GUI bridge orchestration; no Bluetooth hardware required."""
import asyncio
import importlib.util
import json
from pathlib import Path
import sys
import threading
import types
import unittest
from unittest.mock import patch, AsyncMock
import tempfile
import time

stub = types.ModuleType("connect")
stub.DEFAULT_URL = "https://rs-digital-platform.simon-halas-sh.workers.dev"
stub.PREFIXES = {"pulseox": ("VITASIM-POX",)}
stub.FIELDS = {"pulseox": ["hr", "spo2"]}
stub.origin_from = lambda x: x
stub.login = lambda *a: "cookie"
stub.values_at = lambda snapshot, dt: {"hr": 80, "spo2": 98} if snapshot else {}
stub.protocol = types.SimpleNamespace(wire=lambda x: dict(x), WRITE_UUID="test")
stub.BleakScanner = None
stub.BleakClient = None
stub.connect = None
sys.modules["connect"] = stub
sys.path.insert(0, str(Path(__file__).parent.parent / "connector"))
spec = importlib.util.spec_from_file_location("connector_gui", Path(__file__).parent.parent / "connector" / "gui.py")
gui = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gui)

def snapshot(version=0, hr=80):
    return {"audience":"ble","phase":"running","version":version,"at":1000+version,"values":{"hr":hr,"spo2":98},"transitions":{},"hr":hr}

def mock_live(*args, **kwargs):
    from room_feed import run_live
    return run_live(*args, **kwargs, read_state=lambda *a:snapshot())

class ConnectorTests(unittest.TestCase):
    def test_service_only_scan_and_late_name(self):
        from vitasim_scan import SERVICE
        dev = types.SimpleNamespace(address="a", name=None)
        other = types.SimpleNamespace(address="b", name="ESP32")
        def ad(name=None, uuids=()):
            return types.SimpleNamespace(local_name=name, service_uuids=uuids)
        class Scanner:
            def __init__(self, detection_callback, scanning_mode):
                self.receive = detection_callback
            async def __aenter__(self):
                self.receive(dev, ad(None,[SERVICE.upper()]))
                self.receive(dev, ad("VITASIM-POX01"))
                self.receive(dev, ad(None,[SERVICE]))
                self.receive(other, ad(None,[SERVICE]))
                self.receive(types.SimpleNamespace(address="c", name="other"), ad())
            async def __aexit__(self, *args):
                pass
        with patch.object(gui,"BleakScanner",Scanner),patch("asyncio.sleep",AsyncMock()):
            rows=asyncio.run(gui.scan_devices())
        self.assertEqual([(x.address,k) for x,k,_ in rows],[("a","pulseox"),("b","unknown")])
        with patch("tkinter.simpledialog.askinteger",return_value=1):
            self.assertEqual(gui.select_devices(rows,[1])[0][1],"pulseox")
        with patch("tkinter.simpledialog.askinteger",return_value=None):
            with self.assertRaises(ValueError):
                gui.select_devices(rows,[1])

    def test_direct_address_and_reconnect(self):
        address = "02:00:00:00:00:01"
        for raw in [address, address.lower().replace(":","-"), address.replace(":","")]:
            self.assertEqual(gui.normalize_address(raw), address)
        with self.assertRaises(ValueError):
            gui.normalize_address("VITASIM-POX01")
        dev = gui.DirectDevice(address)
        cls = types.SimpleNamespace(BLEDevice=lambda a,n,d: types.SimpleNamespace(address=a))
        with patch.dict(sys.modules, {"bleak.backends.device":cls}),patch.object(gui,"BleakClient") as client:
            gui.client_for(dev)
            self.assertEqual(client.call_args.args[0].address,address)
            self.assertFalse(client.call_args.kwargs["winrt"]["use_cached_services"])
        stop = threading.Event()
        selected = [(dev,"pulseox","Direkt")]
        seen = []
        async def bridge(origin,room,code,devices,*args,**kwargs):
            seen.append(devices)
            if len(seen)==1:
                raise RuntimeError("offline")
            stop.set()
        with patch.object(gui,"bridge",bridge),patch.object(gui,"scan_devices",AsyncMock()) as scan,patch.object(gui.asyncio,"sleep",AsyncMock()),patch.object(gui,"login",return_value="cookie"):
            asyncio.run(asyncio.wait_for(gui.reconnecting_bridge("https://example.org","3","secret",selected,stop,lambda *args:None),2))
            scan.assert_not_called()
        self.assertEqual(seen,[selected,selected])

    def test_new_room_selection(self):
        from unittest.mock import Mock
        ui = Mock()
        ui.room_names = gui.room_labels([{"id":"4", "name":"West"}, {"id":"12", "name":"Nord · Saal"}])
        self.assertEqual(list(ui.room_names.values())[3:], ["Nord · Saal", "West"])
        ui.room_box.current.return_value = 3
        gui.Panel.select_room(ui)
        ui.room.set.assert_called_once_with("12")
        ui.scope_changed.assert_called_once()

    def test_duplicate_names_and_invalid_ids(self):
        labels = gui.room_labels([{"id":"4","name":"Nord"},{"id":"5","name":"Nord"}])
        self.assertEqual((labels["4"], labels["5"]), ("Nord (A)", "Nord (B)"))
        self.assertEqual(gui.room_labels([{"id":7,"name":"Saal\u00a0West"}])["7"], "Saal West")
        for bad in ["4/b", "0", "1", "04", "10000"]:
            with self.assertRaises(ValueError):
                gui.room_labels([{"id":bad, "name":"Test"}])

    def test_public_request(self):
        with patch.object(gui.urllib.request, "build_opener") as build:
            op = build.return_value.open
            op.return_value.__enter__.return_value.read.return_value = b'[{"id":"5","name":"West","other":42}]'
            self.assertEqual(gui.fetch_rooms("https://example.org"), [{"id":"5","name":"West"}])
            req = op.call_args.args[0]
            self.assertEqual(req.full_url, "https://example.org/api/platform/training-rooms")
            self.assertFalse(req.has_header("Authorization"))
            self.assertEqual(req.get_header("Origin"), "https://example.org")
            self.assertTrue(req.get_header("User-agent").startswith("VitaSim-Connector/"))

    def test_room_endpoint_over_http(self):
        from http.server import BaseHTTPRequestHandler, HTTPServer
        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass
            def do_GET(self):
                self.send_response(200 if self.path == "/api/platform/training-rooms" else 404)
                self.end_headers()
                self.wfile.write(json.dumps([{"id":7,"name":"Süd"}]).encode())
        with HTTPServer(("127.0.0.1", 0), Handler) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                self.assertEqual(gui.fetch_rooms(f"http://127.0.0.1:{server.server_port}"),
                                 [{"id":"7","name":"Süd"}])
            finally:
                server.shutdown()
                thread.join()

    def test_room_errors(self):
        exc = gui.urllib.error.HTTPError("hidden",403,"private",{},None)
        self.assertIn("HTTP 403",gui.room_error(exc))
        self.assertNotIn("private",gui.room_error(exc))
        self.assertIn("Zeit",gui.room_error(TimeoutError()))
        self.assertIn("Webseite",gui.room_error(ValueError("HTML")))

    def test_refresh_rename_delete_offline_and_stale(self):
        from unittest.mock import Mock
        ui = Mock(room_origin="server", room_pending=set(), settings={})
        ui.room.get.return_value = "5"
        with patch.object(gui.preferences, "save_settings") as save:
            gui.Panel.receive_rooms(ui, "other", [])
            gui.Panel.receive_rooms(ui, "server", None)
            ui.display_rooms.assert_not_called()
            gui.Panel.receive_rooms(ui, "server", [{"id":"5","name":"West"}])
            self.assertEqual(ui.display_rooms.call_args.args[0]["5"], "West")
            ui.room.set.assert_not_called()
            save.assert_called_once()
            gui.Panel.receive_rooms(ui, "server", [])
            ui.room.set.assert_called_once_with("")
            self.assertEqual(ui.settings["room_lists"]["server"], [])

    def test_connection_badge_represents_real_states(self):
        for state, expected in [
            ("Nicht verbunden", "Nicht verbunden"),
            ("Verbinde …", "Aktivität"),
            ("Verbindung unterbrochen – Wiederverbindung …", "Wiederverbindung"),
            ("Verbunden – warte auf Training", "Verbunden"),
            ("Verbunden – Training läuft", "Verbunden"),
            ("Trennen …", "Aktivität"),
            ("Lokaler Test fehlgeschlagen", "Fehler"),
        ]:
            self.assertEqual(gui.connection_badge(state)[0], expected)

    def test_local_diagnostic_never_contacts_cloud(self):
        writes, messages = [], []
        client = types.SimpleNamespace(is_connected=True)
        client.connect = AsyncMock()
        client.disconnect = AsyncMock()
        char = types.SimpleNamespace(properties=["write", "write-without-response"], max_write_without_response_size=20)
        client.services = types.SimpleNamespace(get_characteristic=lambda uuid:char if uuid == "test" else None)
        async def write(char, data, response):
            writes.append((data, response))
        client.write_gatt_char = write
        with patch.object(gui, "BleakClient", return_value=client), patch.object(gui, "login", side_effect=AssertionError("unexpected cloud login")), patch.object(gui, "run_live", side_effect=AssertionError("unexpected cloud feed")):
            asyncio.run(gui.local_ble_test(("a", "pulseox", "POX"), threading.Event(), lambda kind,value: messages.append(value), count=3, interval=0))
        self.assertEqual([x[0]["hr"] for x in writes[:-1]], [80,81,82])
        self.assertTrue(all(x[1] for x in writes))
        self.assertEqual(writes[-1][0], {"type":"pulseox"})
        client.disconnect.assert_awaited_once()
        self.assertTrue(any("3/3 Schreibaufrufe" in m for m in messages))

    def test_local_diagnostic_stops_on_write_failure(self):
        messages = []
        client = types.SimpleNamespace(is_connected=True, connect=AsyncMock(), disconnect=AsyncMock())
        char = types.SimpleNamespace(properties=["write"], max_write_without_response_size=20)
        client.services = types.SimpleNamespace(get_characteristic=lambda uuid:char if uuid == "test" else None)
        client.write_gatt_char = AsyncMock(side_effect=TimeoutError())
        with patch.object(gui, "BleakClient", return_value=client):
            asyncio.run(gui.local_ble_test(("a", "pulseox", "POX"), threading.Event(), lambda kind,value: messages.append(value), count=3, interval=0))
        self.assertTrue(any("Test 1/3 fehlgeschlagen" in m for m in messages))
        self.assertTrue(any("0/3 Schreibaufrufe" in m for m in messages))
        client.write_gatt_char.assert_awaited_once()
        client.disconnect.assert_awaited_once()

    def test_device_selection(self):
        found = [("a", "pulseox", "A"), ("b", "pulseox", "B"), ("c", "thermometer", "C")]
        self.assertEqual(len(gui.select_devices(found, [0, 2])), 2)
        with self.assertRaises(ValueError):
            gui.select_devices(found, [0, 1])

    def test_connect_transmit_cleanup(self):
        writes, disconnected = [], []
        stop = threading.Event()
        class Client:
            is_connected = False
            def __init__(self, dev):
                self.dev = dev
                characteristic = types.SimpleNamespace(properties=["write", "write-without-response"], max_write_without_response_size=20)
                self.services = types.SimpleNamespace(get_characteristic=lambda uuid: characteristic if uuid == "test" else None)
            async def connect(self):
                self.is_connected = True
            async def write_gatt_char(self, uuid, data, response):
                writes.append(data)
                stop.set()
            async def disconnect(self):
                self.is_connected = False
                disconnected.append(self.dev)
        class Socket:
            async def __aenter__(self):
                return self
            async def __aexit__(self, *exc):
                return False
            async def recv(self):
                await asyncio.sleep(.01)
                return json.dumps({"type":"state","data":snapshot()})
        gui.BleakClient = Client
        gui.connect = lambda *a, **k: Socket()
        with patch.object(gui,"run_live",mock_live):
            asyncio.run(gui.bridge("https://test", "1", "secret", [("a", "pulseox", "A")], stop, lambda *a: None))
        self.assertEqual(writes[0]["hr"], 80)
        self.assertEqual(writes[-1], {"type": "pulseox"})
        self.assertEqual(disconnected, ["a"])

    def test_bridge_value_changes_keep_connection(self):
        stop = threading.Event()
        writes, messages, disconnects = [], [], []
        class Client:
            is_connected = False
            def __init__(self, dev):
                char=types.SimpleNamespace(properties=["write","write-without-response"], max_write_without_response_size=20)
                self.services=types.SimpleNamespace(get_characteristic=lambda uuid:char if uuid == "test" else None)
            async def connect(self):self.is_connected=True
            async def write_gatt_char(self, char, data, response):
                writes.append((data,response))
                if len(writes)==3:stop.set()
            async def disconnect(self):
                self.is_connected=False
                disconnects.append(True)
        class Socket:
            index=0
            async def __aenter__(self):return self
            async def __aexit__(self,*args):return False
            async def recv(self):
                await asyncio.sleep(.15)
                self.index+=1
                return json.dumps({"type":"state","data":snapshot(self.index,80+self.index)})
        with patch.object(gui,"BleakClient",Client),patch.object(gui,"connect",lambda *a,**k:Socket()),patch.object(gui,"run_live",mock_live),patch.object(gui,"values_at",lambda s,dt:{"hr":s["hr"],"spo2":98}):
            asyncio.run(gui.bridge("https://test","1","secret",[("a","pulseox","POX")],stop,lambda kind,value:messages.append(value)))
        transmitted=[x[0]["hr"] for x in writes[:3]]
        self.assertEqual(transmitted, sorted(set(transmitted)))
        self.assertGreaterEqual(transmitted[-1],82)
        self.assertTrue(all(x[1] for x in writes))
        self.assertEqual(disconnects,[True])
        self.assertTrue(any("Raumzustand empfangen" in m for m in messages))

    def test_reconnect_keeps_room_cookie_and_exact_devices(self):
        stop = threading.Event()
        dev = types.SimpleNamespace(address="A")
        wrong = types.SimpleNamespace(address="B")
        first = [(dev, "pulseox", "A")]
        seen = []
        async def bridge(origin, room, code, selected, stop, emit, **auth):
            seen.append((room, selected, auth))
            if len(seen) == 1:
                raise RuntimeError("offline")
            stop.set()
        with patch.object(gui, "bridge", bridge), patch.object(gui, "scan_devices", AsyncMock(return_value=[(wrong,"pulseox","B"), *first])), patch.object(gui.asyncio, "sleep", AsyncMock()), patch.object(gui, "login", return_value="one-cookie") as auth:
            asyncio.run(gui.reconnecting_bridge("https://test", "1", "secret", first, stop, lambda *x:None))
        self.assertEqual(auth.call_count, 1)
        self.assertEqual(len(seen), 2)
        self.assertEqual(seen[1][1], first)
        self.assertEqual(seen[0][2], seen[1][2])
        self.assertEqual(seen[1][2]["cookie"], "one-cookie")

    def test_non_secret_preferences_and_room_specific_vault(self):
        prefs = gui.preferences
        with tempfile.TemporaryDirectory() as path:
            destination = Path(path) / "settings.json"
            data = {"origin":"https://test","room":"1","devices":{prefs.scope("https://test","1"):["A"]}}
            prefs.save_settings(data, destination)
            self.assertEqual(prefs.load_settings(destination), data)
            self.assertNotIn("secret", destination.read_text())
        self.assertNotEqual(prefs.scope("https://test","1"), prefs.scope("https://test","2"))
        store = {}
        class Vault:
            def set_password(self, service, key, code):store[(service,key)] = code
            def get_password(self, service, key):return store.get((service,key))
            def delete_password(self, service, key):del store[(service,key)]
        with patch.object(prefs, "vault", return_value=Vault()):
            prefs.set_code("one", "secret")
            self.assertEqual(prefs.get_code("one"), "secret")
            self.assertEqual(prefs.get_code("two"), "")
            prefs.forget_code("one")
            self.assertEqual(prefs.get_code("one"), "")

if __name__ == "__main__":
    unittest.main()
