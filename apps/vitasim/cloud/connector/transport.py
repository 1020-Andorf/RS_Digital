"""Small GATT transport for absolute VitaSim simulation values."""
import asyncio
import time

WRITE_TIMEOUT = 8
REFRESH_SECONDS = 3

class GattError(RuntimeError):
    """Contains only device and operation diagnostics, never room credentials."""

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
    def __init__(self, client, uuid, name, emit):
        self.client, self.name, self.emit = client, name, emit
        self.characteristic = client.services.get_characteristic(uuid)
        if self.characteristic is None:
            raise GattError(f"{name}: VitaSim-Schreibcharakteristik nicht gefunden.")
        properties = set(self.characteristic.properties)
        self.with_response = "write" in properties
        self.without_response = "write-without-response" in properties
        if not (self.with_response or self.without_response):
            raise GattError(f"{name}: GATT-Charakteristik ist nicht beschreibbar.")
        self.last = None
        self.last_at = 0
        self.last_response = None
        self.failed = False
        mode = "ohne GATT-Antwort" if self.without_response else "mit GATT-Antwort"
        emit(f"{name}: Schreibmodus {mode}.")

    def response_for(self, wire):
        # The ESP32 firmware advertises both modes. Frames contain absolute
        # display values, so no-response writes are idempotent and can be refreshed.
        if self.without_response and len(wire) <= self.characteristic.max_write_without_response_size:
            return False
        if self.with_response and len(wire) <= 512:
            return True
        raise GattError(f"{self.name}: Datenpaket überschreitet die GATT-Schreibgröße.")

    async def send(self, wire, *, force=False, timeout=WRITE_TIMEOUT):
        if not self.client.is_connected:
            self.failed = True
            raise GattError(f"{self.name}: Bluetooth-Verbindung verloren.")
        response = self.response_for(wire)
        now = time.monotonic()
        # A no-response transfer is not proof of peripheral receipt. Refresh
        # unchanged latest frames periodically; do not queue old values.
        if not force and wire == self.last and (response or now - self.last_at < REFRESH_SECONDS):
            return False
        first = self.last is None
        try:
            await asyncio.wait_for(self.client.write_gatt_char(self.characteristic, wire, response=response), timeout=timeout)
        except asyncio.CancelledError:
            self.failed = True
            raise
        except Exception as exc:
            self.failed = True
            mode = "mit" if response else "ohne"
            raise GattError(f"{self.name}: BLE-Schreiben {mode} GATT-Antwort fehlgeschlagen: {diagnostic_error(exc)}.") from exc
        self.last, self.last_at = wire, time.monotonic()
        if first or response != self.last_response:
            mode = "mit" if response else "ohne"
            self.emit(f"{self.name}: Datenpaket gesendet ({mode} GATT-Antwort).")
        self.last_response = response
        return True
