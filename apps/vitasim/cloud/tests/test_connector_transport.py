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
    async def test_confirmed_default_drops_duplicates_and_rate_limited_values(self):
        client = Client(["write", "write-without-response"])
        messages = []
        writer = transport.GattWriter(client, "test", "POX", messages.append)
        values = [b"V1|POX|98|80|SIM\n", b"V1|POX|92|90|SIM\n", b"V1|POX|90|115|SIM\n"]
        self.assertTrue(await writer.send(values[0]))
        self.assertFalse(await writer.send(values[1]))
        writer.last_at -= transport.CONFIRMED_INTERVAL + 1
        self.assertTrue(await writer.send(values[2]))
        writer.last_at -= 300
        self.assertFalse(await writer.send(values[2]))
        self.assertEqual([(x[1],x[2]) for x in client.writes], [(values[0],True),(values[2],True)])
        self.assertIn("mit GATT-Antwort",messages[0])

    async def test_unconfirmed_is_explicit_and_does_not_refresh(self):
        client = Client(["write", "write-without-response"])
        writer = transport.GattWriter(client, "test", "POX", lambda _:None, mode="unconfirmed")
        self.assertTrue(await writer.send(b"first"))
        self.assertFalse(await writer.send(b"second"))
        writer.last_at -= transport.UNCONFIRMED_INTERVAL + 1
        self.assertTrue(await writer.send(b"latest"))
        writer.last_at -= 300
        self.assertFalse(await writer.send(b"latest"))
        self.assertEqual([(x[1],x[2]) for x in client.writes], [(b"first",False),(b"latest",False)])

    async def test_no_silent_mode_downgrade(self):
        with self.assertRaisesRegex(transport.GattError, "Bestätigtes Schreiben"):
            transport.GattWriter(Client(["write-without-response"]), "test", "POX", lambda _:None)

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
        writer = transport.GattWriter(restricted, "test", "RR", lambda _:None, mode="unconfirmed")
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

    async def test_v2_only_matching_display_ack_counts(self):
        client = Client(["write", "write-without-response"])
        ack = types.SimpleNamespace(properties=["notify"])
        client.services.get_characteristic = lambda uuid: ack if uuid == transport.DISPLAY_ACK_UUID else client.char
        async def subscribe(char, callback):
            client.callback = callback
        client.start_notify = subscribe
        writer = transport.GattWriter(client, "test", "POX", lambda _:None, mode="display")
        await writer.prepare()
        payload = b"V1|POX|98|80|SIM\n"
        sending = asyncio.create_task(writer.send(payload))
        while not client.writes:
            await asyncio.sleep(0)
        _, frame, response = client.writes[0]
        self.assertFalse(response)
        self.assertEqual(len(frame), 16)
        self.assertEqual(frame[:2], b"V2")
        self.assertEqual(frame[10:], b"620050")
        expected = b"A2" + frame[2:10]
        client.callback(ack, b"A200BADBAD")
        await asyncio.sleep(0)
        self.assertFalse(sending.done())
        self.assertIsNone(writer.last)
        client.callback(ack, expected)
        self.assertTrue(await sending)
        self.assertTrue(writer.last_display)
        self.assertEqual(writer.last, payload)
        self.assertFalse(await writer.send(payload))

    async def test_v2_timeout_never_counts_local_write(self):
        client = Client(["write", "write-without-response"])
        ack = types.SimpleNamespace(properties=["notify"])
        client.services.get_characteristic = lambda uuid: ack if uuid == transport.DISPLAY_ACK_UUID else client.char
        async def subscribe(char, callback):
            pass
        client.start_notify = subscribe
        writer = transport.GattWriter(client, "test", "POX", lambda _:None, mode="display")
        await writer.prepare()
        with self.assertRaisesRegex(transport.GattError, "V2-Anzeigebestätigung.*TimeoutError"):
            await writer.send(b"V1|POX|98|80|SIM\n", timeout=.02)
        self.assertEqual(len(client.writes), 1)
        self.assertIsNone(writer.last)
        self.assertIsNone(writer.ack_future)
        self.assertTrue(writer.failed)

    async def test_v2_requires_new_characteristic(self):
        client = Client(["write","write-without-response"])
        writer = transport.GattWriter(client, "test", "POX", lambda _:None, mode="display")
        with self.assertRaises(transport.GattConfigurationError):
            await writer.prepare()

    async def test_auto_selects_v1_or_v2_without_downgrade(self):
        old = Client(["write","write-without-response"])
        old.services.get_characteristic = lambda uuid: None if uuid == transport.DISPLAY_ACK_UUID else old.char
        writer = transport.GattWriter(old, "test", "POX", lambda _:None, mode="auto")
        self.assertEqual(writer.mode, "confirmed")
        await writer.prepare()
        new = Client(["write","write-without-response"])
        ack = types.SimpleNamespace(properties=["notify"])
        new.services.get_characteristic = lambda uuid: ack if uuid == transport.DISPLAY_ACK_UUID else new.char
        async def subscribe(ch, callback):
            new.callback = callback
        new.start_notify = subscribe
        writer = transport.GattWriter(new, "test", "RR", lambda _:None, mode="auto")
        self.assertEqual(writer.mode, "display")
        await writer.prepare()
        # A broken V2 subscription must fail, not silently revert to V1.
        async def fail(ch, callback):
            raise TimeoutError()
        new.start_notify = fail
        with self.assertRaises(TimeoutError):
            await writer.prepare()
        self.assertEqual(writer.mode, "display")

    async def test_v2_frames_for_all_devices_and_clear(self):
        writer = transport.GattWriter(Client(["write","write-without-response"]), "test", "VitaSim", lambda _:None, mode="display")
        cases = [
            (b"V1|POX|98|80|SIM\n", b"620050", 16),
            (b"V1|POX|NA|NA|SIM\n", b"FFFFFF", 16),
            (b"V1|RR|120|80|SIM\n", b"00780050", 18),
            (b"V1|RR|NA|NA|SIM\n", b"FFFFFFFF", 18),
            (b"V1|BZ|100|SIM\n", b"0064FFFF", 18),
            (b"V1|BZ|NA|SIM\n", b"FFFFFFFF", 18),
            (b"V1|TEMP|36.8|SIM\n", b"0170FFFF", 18),
            (b"V1|TEMP|NA|SIM\n", b"FFFFFFFF", 18),
        ]
        for wire, payload, length in cases:
            frame = writer.display_frame(wire)
            self.assertEqual(len(frame), length)
            self.assertEqual(frame[10:], payload)
            self.assertEqual(frame[:2], b"V2")
        with self.assertRaises(transport.GattError):
            writer.display_frame(b"V1|TEMP|nan|SIM\n")
        with self.assertRaises(transport.GattError):
            writer.display_frame(b"V1|RR|501|80|SIM\n")
