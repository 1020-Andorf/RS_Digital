"""Headless tests of GUI bridge orchestration; no Bluetooth hardware required."""
import asyncio
import importlib.util
import json
from pathlib import Path
import sys
import threading
import types
import unittest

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
spec = importlib.util.spec_from_file_location("connector_gui", Path(__file__).parent.parent / "connector" / "gui.py")
gui = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gui)

class ConnectorTests(unittest.TestCase):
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
                return json.dumps({"type":"state","data":{"audience":"ble","phase":"running"}})
        gui.BleakClient = Client
        gui.connect = lambda *a, **k: Socket()
        asyncio.run(gui.bridge("https://test", "1", "secret", [("a", "pulseox", "A")], stop, lambda *a: None))
        self.assertEqual(writes[0]["hr"], 80)
        self.assertEqual(writes[-1], {"type": "pulseox"})
        self.assertEqual(disconnected, ["a"])

if __name__ == "__main__":
    unittest.main()
