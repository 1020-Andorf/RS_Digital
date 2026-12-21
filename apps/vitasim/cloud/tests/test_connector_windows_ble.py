"""Fake WinRT objects verify discovery, preferred profile and cleanup."""
import asyncio
from enum import IntFlag, IntEnum
from pathlib import Path
from types import SimpleNamespace as NS
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, Mock
from uuid import UUID
import sys
sys.path.insert(0, str(Path(__file__).parent.parent / "connector"))
from windows_ble import WindowsClient, SERVICE_UUID
from transport import GattError

WRITE = UUID("7e570002-7a6d-4e66-9c8a-564954415349")
ACK = UUID("7e570003-7a6d-4e66-9c8a-564954415349")

class Properties(IntFlag):
    WRITE = 1
    WRITE_WITHOUT_RESPONSE = 2
    NOTIFY = 4

class Status(IntEnum):
    SUCCESS = 0
    UNREACHABLE = 1

class Buffer(bytearray):
    pass

def fixture():
    preference = NS(status="accepted", close=Mock())
    session = NS(can_maintain_connection=True, maintain_connection=False,
                 session_status="active", max_pdu_size=23, close=Mock())
    char = NS(uuid=WRITE, characteristic_properties=Properties.WRITE | Properties.WRITE_WITHOUT_RESPONSE,
              write_value_with_result_async=AsyncMock(return_value=NS(status=Status.SUCCESS)))
    ack = NS(uuid=ACK, characteristic_properties=Properties.NOTIFY,
             add_value_changed=Mock(return_value=2), remove_value_changed=Mock(),
             write_client_characteristic_configuration_descriptor_with_result_async=AsyncMock(return_value=NS(status=Status.SUCCESS)))
    service = NS(get_characteristics_with_cache_mode_async=AsyncMock(return_value=NS(status=Status.SUCCESS, characteristics=[char, ack])), close=Mock())
    device = NS(bluetooth_device_id="id", request_preferred_connection_parameters=Mock(return_value=preference),
                get_connection_parameters=Mock(return_value=NS(connection_interval=24, connection_latency=0, link_timeout=400)),
                get_gatt_services_for_uuid_with_cache_mode_async=AsyncMock(return_value=NS(status=Status.SUCCESS, services=[service])),
                close=Mock())
    api = NS(device=NS(from_bluetooth_address_async=AsyncMock(return_value=device)),
             session=NS(from_device_id_async=AsyncMock(return_value=session)), session_status=NS(ACTIVE="active"),
             cache=NS(UNCACHED="uncached"), preferred=NS(throughput_optimized="fast"),
             status=Status, properties=Properties, buffer=Buffer, cccd=NS(NOTIFY="notify"),
             write=NS(WRITE_WITH_RESPONSE="response", WRITE_WITHOUT_RESPONSE="no-response"))
    return api, device, session, char, ack, service, preference

class NativeTests(IsolatedAsyncioTestCase):
    async def test_native_targeted_uncached_connection_and_write(self):
        api, device, session, char, ack, service, preference = fixture()
        messages = []
        client = WindowsClient(NS(address="AA:BB:CC:DD:EE:FF"), messages.append, api=api)
        await client.connect()
        device.request_preferred_connection_parameters.assert_called_once_with("fast")
        device.get_gatt_services_for_uuid_with_cache_mode_async.assert_awaited_once_with(SERVICE_UUID, "uncached")
        self.assertTrue(client.is_connected)
        self.assertTrue(session.maintain_connection)
        self.assertIn("Intervall 30 ms", "\n".join(messages))
        c = client.services.get_characteristic(str(WRITE))
        self.assertEqual(c.max_write_without_response_size, 20)
        await client.write_gatt_char(c, b"example", response=True)
        args = char.write_value_with_result_async.call_args.args
        self.assertEqual(bytes(args[0]), b"example")
        self.assertEqual(args[1], "response")
        await client.disconnect()
        self.assertFalse(session.maintain_connection)
        for obj in (device, session, service, preference):
            obj.close.assert_called_once()
        self.assertFalse(client.is_connected)

    async def test_native_status_is_not_silently_success(self):
        api, device, session, char, ack, service, preference = fixture()
        client = WindowsClient(NS(address="AA:BB:CC:DD:EE:FF"), lambda _:None, profile="standard", api=api)
        await client.connect()
        device.request_preferred_connection_parameters.assert_not_called()
        char.write_value_with_result_async.return_value = NS(status=Status.UNREACHABLE, protocol_error=None)
        with self.assertRaisesRegex(GattError, "UNREACHABLE"):
            await client.write_gatt_char(client.services.get_characteristic(str(WRITE)), b"123", response=True)
        await client.disconnect()

    async def test_notifications_and_partial_connection_cleanup(self):
        api, device, session, char, ack, service, preference = fixture()
        client = WindowsClient(NS(address="AA:BB:CC:DD:EE:FF"), lambda _:None, api=api)
        await client.connect()
        callback = Mock()
        await client.start_notify(client.services.get_characteristic(str(ACK)), callback)
        handler = ack.add_value_changed.call_args.args[0]
        handler(None, NS(characteristic_value=b"A2DEADBEEF"))
        await asyncio.sleep(0)
        self.assertEqual(callback.call_args.args[1], b"A2DEADBEEF")
        await client.disconnect()
        ack.remove_value_changed.assert_called_once_with(2)
        api, device, session, char, ack, service, preference = fixture()
        service.get_characteristics_with_cache_mode_async.return_value = NS(status=Status.UNREACHABLE)
        client = WindowsClient(NS(address="AA:BB:CC:DD:EE:FF"), lambda _:None, api=api)
        with self.assertRaises(GattError):
            await client.connect()
        await client.disconnect()
        for obj in (device, session, service):
            obj.close.assert_called_once()
        preference.close.assert_not_called()
