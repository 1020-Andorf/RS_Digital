"""Direct Windows Runtime GATT transport; Bleak is used only for discovery.

No private Bleak internals. Imports are deferred so Linux/Pi and headless tests
can still use the existing backend. Actual Windows hardware validation required.
"""
import asyncio
from types import SimpleNamespace
from uuid import UUID
from transport import GattError

async def wait_native(operation):
    # Explicitly cancel native operations too, including older PyWinRT versions.
    try:
        return await operation
    except asyncio.CancelledError:
        cancel = getattr(operation, "cancel", None)
        if cancel is not None:
            try:
                cancel()
            except Exception:
                pass
        raise


SERVICE_UUID = UUID("7e570001-7a6d-4e66-9c8a-564954415349")


def load_api():
    from bleak.backends.winrt.util import uninitialize_sta
    from winrt.windows.devices.bluetooth import (
        BluetoothLEDevice, BluetoothCacheMode, BluetoothConnectionStatus,
        BluetoothLEPreferredConnectionParameters,
    )
    from winrt.windows.devices.bluetooth.genericattributeprofile import (
        GattSession, GattSessionStatus, GattCharacteristicProperties, GattCommunicationStatus,
        GattWriteOption, GattClientCharacteristicConfigurationDescriptorValue,
    )
    from winrt.windows.storage.streams import Buffer
    # Worker uses asyncio, not a Windows UI message pump.
    uninitialize_sta()
    return SimpleNamespace(
        device=BluetoothLEDevice, cache=BluetoothCacheMode, connection=BluetoothConnectionStatus,
        preferred=BluetoothLEPreferredConnectionParameters, session=GattSession,
        session_status=GattSessionStatus, properties=GattCharacteristicProperties,
        status=GattCommunicationStatus, write=GattWriteOption,
        cccd=GattClientCharacteristicConfigurationDescriptorValue, buffer=Buffer,
    )


class Characteristic:
    def __init__(self, native, owner):
        self.native, self.owner = native, owner
        self.properties = [
            label for label, flag in (
                ("write", owner.api.properties.WRITE),
                ("write-without-response", owner.api.properties.WRITE_WITHOUT_RESPONSE),
                ("notify", owner.api.properties.NOTIFY),
            ) if native.characteristic_properties & flag
        ]

    @property
    def max_write_without_response_size(self):
        return max(0, self.owner.session.max_pdu_size - 3)


class WindowsClient:
    def __init__(self, device, emit, *, profile="throughput", api=None):
        self.address = int(device.address.replace(":", "").replace("-", ""), 16)
        self.emit, self.profile = emit, profile
        self.api = api
        self.device = self.session = self.preference = None
        self.native_services = []
        self.chars = {}
        self.services = SimpleNamespace(get_characteristic=lambda uuid: self.chars.get(str(uuid).lower()))
        self.notifications = []
        self.last_link = None
        self.closed = False

    def _check(self, result, operation):
        if result.status != self.api.status.SUCCESS:
            status = getattr(result.status, "name", str(result.status))
            protocol = getattr(result, "protocol_error", None)
            suffix = f", ATT {protocol}" if protocol is not None else ""
            raise GattError(f"WinRT {operation}: {status}{suffix}")

    async def connect(self):
        if self.api is None:
            self.api = load_api()
        self.device = await wait_native(self.api.device.from_bluetooth_address_async(self.address))
        if self.device is None:
            raise GattError("WinRT: BLE-Gerät nicht gefunden.")
        self.session = await wait_native(self.api.session.from_device_id_async(self.device.bluetooth_device_id))
        if self.session is None:
            raise GattError("WinRT: GATT-Sitzung nicht verfügbar.")
        if self.session.can_maintain_connection:
            self.session.maintain_connection = True
        # Discover only this service directly, not the complete or cached GATT tree.
        result = await wait_native(self.device.get_gatt_services_for_uuid_with_cache_mode_async(SERVICE_UUID, self.api.cache.UNCACHED))
        self.native_services = list(result.services or ())
        self._check(result, "Service-Suche")
        if len(self.native_services) != 1:
            raise GattError("WinRT: VitaSim-Service fehlt oder ist nicht eindeutig.")
        result = await wait_native(self.native_services[0].get_characteristics_with_cache_mode_async(self.api.cache.UNCACHED))
        self._check(result, "Charakteristik-Suche")
        self.chars = {str(c.uuid).lower(): Characteristic(c, self) for c in result.characteristics}
        # Request throughput only once a native session has actually become active.
        for _ in range(60):
            if self.is_connected:
                break
            await asyncio.sleep(.05)
        else:
            raise GattError("WinRT: GATT-Sitzung nicht aktiv.")
        self.emit("WinRT: GATT direkt und ohne Service-Cache verbunden.")
        self.log_link()
        if self.profile == "throughput":
            try:
                self.preference = self.device.request_preferred_connection_parameters(self.api.preferred.throughput_optimized)
                status = self.preference.status
                self.emit(f"WinRT Durchsatzprofil angefordert: {getattr(status, 'name', status)}.")
            except (AttributeError, OSError, NotImplementedError) as exc:
                self.emit(f"WinRT Durchsatzprofil nicht verfügbar ({type(exc).__name__}); Windows-Standard bleibt aktiv.")
        else:
            self.emit("WinRT Verbindungsprofil: Windows-Standard.")
        self.log_link()

    @property
    def is_connected(self):
        return bool(not self.closed and self.device is not None and
                    self.session is not None and self.session.session_status == self.api.session_status.ACTIVE)

    def log_link(self):
        try:
            p = self.device.get_connection_parameters()
            link = (p.connection_interval * 1.25, p.connection_latency, p.link_timeout * 10, self.session.max_pdu_size)
            if link[0] and link != self.last_link:
                self.emit(f"WinRT Link: Intervall {link[0]:g} ms, Latenz {link[1]} Ereignisse, Timeout {link[2]} ms, MTU {link[3]}.")
                self.last_link = link
        except (AttributeError, OSError, NotImplementedError):
            if self.last_link is None:
                self.emit("WinRT: Linkparameter auf diesem Windows nicht verfügbar.")
                self.last_link = ()

    async def write_gatt_char(self, char, data, response):
        if not self.is_connected:
            raise GattError("WinRT: Gerät nicht verbunden.")
        self.log_link()
        buf = self.api.buffer(len(data))
        buf.length = len(data)
        with memoryview(buf) as view:
            view[:] = data
        option = self.api.write.WRITE_WITH_RESPONSE if response else self.api.write.WRITE_WITHOUT_RESPONSE
        result = await wait_native(char.native.write_value_with_result_async(buf, option))
        self._check(result, "Schreiben")
        self.log_link()

    async def start_notify(self, char, callback):
        loop = asyncio.get_running_loop()
        def received(sender, args):
            payload = bytes(args.characteristic_value)
            try:
                loop.call_soon_threadsafe(callback, char, payload)
            except RuntimeError:
                pass  # loop closed during disconnect
        token = char.native.add_value_changed(received)
        self.notifications.append((char.native, token))
        result = await wait_native(char.native.write_client_characteristic_configuration_descriptor_with_result_async(self.api.cccd.NOTIFY))
        self._check(result, "Anzeige-Rückmeldung aktivieren")

    async def disconnect(self):
        self.closed = True
        # A timed-out I/O must not be followed by extra CCCD writes. Remove
        # local event handlers and release every native handle synchronously.
        for char, token in self.notifications:
            try:
                char.remove_value_changed(token)
            except Exception:
                pass
        self.notifications.clear()
        if self.preference is not None:
            try:
                self.preference.close()
            except Exception:
                pass
            self.preference = None
        self.chars.clear()
        for service in self.native_services:
            try:
                service.close()
            except Exception:
                pass
        self.native_services.clear()
        if self.session is not None:
            try:
                self.session.maintain_connection = False
            except Exception:
                pass
            try:
                self.session.close()
            except Exception:
                pass
            self.session = None
        if self.device is not None:
            try:
                self.device.close()
            except Exception:
                pass
            self.device = None
