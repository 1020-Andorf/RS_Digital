"""Regression cases for value changes and GATT modes without real BLE hardware."""
import asyncio
from pathlib import Path
import sys
import types
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).parent.parent / "connector"))
import transport

class Client:
    is_connected = True
    def __init__(self, properties, max_bytes=20):
        self.char = types.SimpleNamespace(properties=properties, max_write_without_response_size=max_bytes)
        self.services = types.SimpleNamespace(get_characteristic=lambda uuid: self.char)
        self.writes = []
        self.timeout = False

    async def write_gatt_char(self, char, data, response):
        if self.timeout:
            raise TimeoutError()
        self.writes.append((char, data, response))

class TransportTests(unittest.IsolatedAsyncioTestCase):
    async def test_value_changes_and_periodic_refresh(self):
        client = Client(["write", "write-without-response"])
        messages = []
        writer = transport.GattWriter(client, "test", "POX", messages.append)
        values = [b"V1|POX|98|80|SIM\n", b"V1|POX|90|115|SIM\n"]
        for value in values:
            self.assertTrue(await writer.send(value))
            self.assertFalse(await writer.send(value))
        writer.last_at -= transport.REFRESH_SECONDS + 1
        self.assertTrue(await writer.send(values[-1]))
        self.assertEqual([(x[1],x[2]) for x in client.writes], [(values[0],False),(values[1],False),(values[1],False)])
        self.assertIn("ohne GATT-Antwort",messages[0])

    async def test_write_only_uses_response(self):
        client = Client(["write"])
        writer = transport.GattWriter(client, "test", "POX", lambda _:None)
        await writer.send(b"example")
        writer.last_at -= 10
        self.assertFalse(await writer.send(b"example"))
        self.assertTrue(client.writes[0][2])

    async def test_size_respected_and_no_fragmentation(self):
        client = Client(["write","write-without-response"], max_bytes=10)
        writer = transport.GattWriter(client, "test", "RR", lambda _:None)
        await writer.send(b"V1|RR|120|80|SIM\n")
        self.assertTrue(client.writes[0][2])
        restricted = Client(["write-without-response"],max_bytes=10)
        writer = transport.GattWriter(restricted, "test", "RR", lambda _:None)
        with self.assertRaisesRegex(transport.GattError, "Schreibgröße"):
            await writer.send(b"V1|RR|120|80|SIM\n")
        self.assertEqual(restricted.writes, [])

    async def test_timeout_has_device_and_operation_not_empty(self):
        client = Client(["write","write-without-response"])
        writer = transport.GattWriter(client, "test", "POX", lambda _:None)
        client.timeout = True
        with self.assertRaisesRegex(transport.GattError, "POX: BLE-Schreiben .*TimeoutError"):
            await writer.send(b"example")
        self.assertTrue(writer.failed)
        self.assertIsNone(writer.last)
        self.assertEqual(transport.diagnostic_error(TimeoutError()), "Zeitüberschreitung (TimeoutError)")

    async def test_missing_characteristic(self):
        client = Client([])
        client.services.get_characteristic=lambda uuid:None
        with self.assertRaisesRegex(transport.GattError,"nicht gefunden"):
            transport.GattWriter(client,"test","POX",lambda _:None)
