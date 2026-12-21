"""Small GATT transport for absolute VitaSim simulation values."""
import asyncio
import time
import secrets

WRITE_TIMEOUT = 5
CONFIRMED_INTERVAL = .25
UNCONFIRMED_INTERVAL = 1.0
DISPLAY_ACK_UUID = "7e570003-7a6d-4e66-9c8a-564954415349"

class GattError(RuntimeError):
    """Contains only device and operation diagnostics, never room credentials."""

class GattConfigurationError(GattError):
    """Requires an explicit different mode or firmware, not automatic retry."""

def diagnostic_error(exc):
    if isinstance(exc, GattError):
        return str(exc)
    if isinstance(exc, TimeoutError):
        return "Zeitüberschreitung (TimeoutError)"
    status = getattr(getattr(exc, "response", None), "status_code", None)
    if isinstance(status, int):
        return f"{type(exc).__name__} (HTTP {status})"
    close_code = getattr(getattr(exc, "rcvd", None), "code", None)
    if isinstance(close_code, int):
        return f"{type(exc).__name__} (WebSocket {close_code})"
    return type(exc).__name__

class GattWriter:
    def __init__(self, client, uuid, name, emit, *, mode="confirmed"):
        self.client, self.name, self.emit = client, name, emit
        self.characteristic = client.services.get_characteristic(uuid)
        if self.characteristic is None:
            raise GattConfigurationError(f"{name}: VitaSim-Schreibcharakteristik nicht gefunden.")
        properties = set(self.characteristic.properties)
        self.with_response = "write" in properties
        self.without_response = "write-without-response" in properties
        if mode not in ("confirmed", "unconfirmed", "display"):
            raise ValueError("Ungültiger BLE-Schreibmodus.")
        self.mode = mode
        if mode == "confirmed" and not self.with_response:
            raise GattConfigurationError(f"{name}: Bestätigtes Schreiben wird nicht unterstützt.")
        if mode in ("unconfirmed", "display") and not self.without_response:
            raise GattConfigurationError(f"{name}: Schreiben ohne GATT-Antwort wird nicht unterstützt.")
        self.min_interval = UNCONFIRMED_INTERVAL if mode == "unconfirmed" else CONFIRMED_INTERVAL
        self.ack_char = None
        self.ack_future = None
        self.ack_expected = None
        self.seq = secrets.randbits(32)
        self.last_display = False
        self.last = None
        self.last_at = 0
        self.last_response = None
        self.failed = False
        mode = {"confirmed": "mit GATT-Antwort (bestätigt)", "unconfirmed": "ohne GATT-Antwort (Kompatibilität)", "display": "mit ESP32-Anzeigebestätigung (V2)"}[self.mode]
        emit(f"{name}: Schreibmodus {mode}.")

    async def prepare(self):
        if self.mode != "display":
            return
        self.ack_char = self.client.services.get_characteristic(DISPLAY_ACK_UUID)
        if self.ack_char is None or "notify" not in self.ack_char.properties:
            raise GattConfigurationError(f"{self.name}: V2-Anzeigebestätigung fehlt. POX-V2-Firmware erforderlich.")
        def received(_char, data):
            if self.ack_future is not None and not self.ack_future.done() and bytes(data) == self.ack_expected:
                self.ack_future.set_result(None)
        await asyncio.wait_for(self.client.start_notify(self.ack_char, received), timeout=WRITE_TIMEOUT)

    def display_frame(self, wire):
        # Compact V2 POX packet fits even the default ATT payload of 20 bytes.
        # Bypass neither parsing nor size checks for old or unsupported devices.
        try:
            version, kind, spo2, pulse, suffix = wire.decode("ascii").strip().split("|")
            if (version, kind, suffix) != ("V1", "POX", "SIM"):
                raise ValueError
            s = 255 if spo2 == "NA" else int(spo2)
            p = 65535 if pulse == "NA" else int(pulse)
            if not (0 <= s <= 255 and 0 <= p <= 65535):
                raise ValueError
        except (ValueError, UnicodeError, AttributeError) as exc:
            raise GattError(f"{self.name}: ungültiges POX-Paket für V2.") from exc
        self.seq = (self.seq + 1) & 0xFFFFFFFF
        return f"V2{self.seq:08X}{s:02X}{p:04X}".encode("ascii")

    async def display_write(self, frame):
        if self.ack_char is None:
            raise GattError("V2-Anzeigebestätigung nicht eingerichtet.")
        self.ack_expected = b"A2" + frame[2:10]
        self.ack_future = asyncio.get_running_loop().create_future()
        try:
            await self.client.write_gatt_char(self.characteristic, frame, response=False)
            await self.ack_future
        finally:
            if not self.ack_future.done():
                self.ack_future.cancel()
            self.ack_future = self.ack_expected = None

    def response_for(self, wire):
        # Do not silently downgrade to a mode that can queue writes in the OS.
        if self.mode == "confirmed" and len(wire) <= 512:
            return True
        if self.mode in ("unconfirmed", "display") and len(wire) <= self.characteristic.max_write_without_response_size:
            return False
        raise GattError(f"{self.name}: Datenpaket überschreitet die GATT-Schreibgröße.")

    async def send(self, wire, *, force=False, timeout=WRITE_TIMEOUT):
        if not self.client.is_connected:
            self.failed = True
            raise GattError(f"{self.name}: Bluetooth-Verbindung verloren.")
        now = time.monotonic()
        # Drop duplicate and rate-limited frames instead of accumulating them.
        # The caller samples the newest state again on its next tick.
        if not force and self.last is not None:
            if wire == self.last or now - self.last_at < self.min_interval:
                return False
        first = self.last is None
        frame = self.display_frame(wire) if self.mode == "display" else wire
        response = self.response_for(frame)
        try:
            if self.mode == "display":
                await asyncio.wait_for(self.display_write(frame), timeout=timeout)
            else:
                await asyncio.wait_for(self.client.write_gatt_char(self.characteristic, frame, response=response), timeout=timeout)
        except asyncio.CancelledError:
            self.failed = True
            raise
        except Exception as exc:
            self.failed = True
            mode = "mit" if response else "ohne"
            label = "V2-Anzeigebestätigung" if self.mode == "display" else f"BLE-Schreiben {mode} GATT-Antwort"
            raise GattError(f"{self.name}: {label} fehlgeschlagen: {diagnostic_error(exc)}.") from exc
        self.last, self.last_at = wire, time.monotonic()
        self.last_display = self.mode == "display"
        if first or response != self.last_response:
            mode = "mit" if response else "ohne"
            label = "Anzeige bestätigt" if self.last_display else f"{mode} GATT-Antwort"
            self.emit(f"{self.name}: Datenpaket gesendet ({label}).")
        self.last_response = response
        return True
