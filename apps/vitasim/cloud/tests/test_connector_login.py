"""Cloud connector login and Windows launcher regression checks (no BLE device)."""
import importlib.util
import io
import json
from pathlib import Path
import sys
import types
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "cloud/connector"))
modules = {
    "ble_bridge": types.ModuleType("ble_bridge"),
    "bleak": types.SimpleNamespace(BleakClient=None, BleakScanner=None),
    "websockets.asyncio.client": types.SimpleNamespace(connect=None),
}
spec = importlib.util.spec_from_file_location("real_cloud_connector", ROOT / "cloud/connector/connect.py")
connector = importlib.util.module_from_spec(spec)
with patch.dict(sys.modules, modules):
    spec.loader.exec_module(connector)

class CloudConnectorLoginTests(unittest.TestCase):
    def test_short_pin_rejected_before_http(self):
        with patch.object(connector.urllib.request, "build_opener") as opener:
            with self.assertRaisesRegex(ValueError, "Trainings-PIN"):
                connector.login(connector.DEFAULT_URL, "1", "123456")
            opener.assert_not_called()

    def test_login_uses_central_room_and_long_code(self):
        class Response(io.BytesIO):
            headers = {"Set-Cookie": "vs_cloud_room_2=mock; HttpOnly"}
        code = "x" * 64
        with patch.object(connector.urllib.request, "build_opener") as opener:
            opener.return_value.open.return_value = Response(b'{"role":"ble"}')
            self.assertEqual(connector.login(connector.DEFAULT_URL, "2", " "+code+" "), "vs_cloud_room_2=mock")
            req = opener.return_value.open.call_args.args[0]
            self.assertEqual(req.full_url, connector.DEFAULT_URL + "/api/room/2/login")
            self.assertEqual(req.get_header("User-agent"), "VitaSim-Connector/2.0")
            self.assertEqual(json.loads(req.data), {"role":"ble","code":code})
            self.assertIn("rs-digital-platform", connector.DEFAULT_URL)

    def test_third_room_login(self):
        class Response(io.BytesIO):
            headers = {"Set-Cookie": "vs_cloud_room_3=mock; HttpOnly"}
        with patch.object(connector.urllib.request, "build_opener") as opener:
            opener.return_value.open.return_value = Response(b'{"role":"ble"}')
            self.assertEqual(connector.login(connector.DEFAULT_URL, "3", "x"*64), "vs_cloud_room_3=mock")
            self.assertTrue(opener.return_value.open.call_args.args[0].full_url.endswith("/api/room/3/login"))

    def test_dynamic_room_login(self):
        class Response(io.BytesIO):
            headers = {"Set-Cookie": "vs_cloud_room_12=mock; HttpOnly"}
        with patch.object(connector.urllib.request, "build_opener") as opener:
            opener.return_value.open.return_value = Response(b'{"role":"ble"}')
            self.assertEqual(connector.login(connector.DEFAULT_URL, "12", "x"*64), "vs_cloud_room_12=mock")
            self.assertTrue(opener.return_value.open.call_args.args[0].full_url.endswith("/api/room/12/login"))
            for bad in ("", "0", "03", "4/b", "12345"):
                with self.assertRaises(ValueError):
                    connector.login(connector.DEFAULT_URL, bad, "x"*64)

    def test_auth_failure_does_not_echo_code(self):
        with patch.object(connector.urllib.request, "build_opener") as opener:
            opener.return_value.open.side_effect = HTTPError(connector.DEFAULT_URL, 401, "Unauthorized", {}, None)
            with self.assertRaisesRegex(ValueError, "Raum und langen BLE-Zugangscode"):
                connector.login(connector.DEFAULT_URL, "1", "x"*64)

    def test_windows_default_launches_cloud(self):
        self.assertIn(r'cloud\START-CONNECTOR-WINDOWS.bat', (ROOT / "START-CONNECTOR-WINDOWS.bat").read_text())
        self.assertIn(r'cloud\START-CONNECTOR-GUI-WINDOWS.bat', (ROOT / "START-CONNECTOR-GUI-WINDOWS.bat").read_text())
        self.assertTrue((ROOT / "START-CONNECTOR-LOKAL-WINDOWS.bat").is_file())
