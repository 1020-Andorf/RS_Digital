"""Small GATT transport for absolute VitaSim simulation values."""
import asyncio
import time

WRITE_TIMEOUT = 5
CONFIRMED_INTERVAL = .25
UNCONFIRMED_INTERVAL = 1.0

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
    def __init__(self, client, uuid, name, emit, *, mode="confirmed"):
        self.client, self.name, self.emit = client, name, emit
        self.characteristic = client.services.get_characteristic(uuid)
        if self.characteristic is None:
            raise GattError(f"{name}: VitaSim-Schreibcharakteristik nicht gefunden.")
        properties = set(self.characteristic.properties)
        self.with_response = "write" in properties
        self.without_response = "write-without-response" in properties
        if mode not in ("confirmed", "unconfirmed"):
            raise ValueError("Ungültiger BLE-Schreibmodus.")
        self.mode = mode
        if mode == "confirmed" and not self.with_response:
            raise GattError(f"{name}: Bestätigtes Schreiben wird nicht unterstützt.")
        if mode == "unconfirmed" and not self.without_response:
            raise GattError(f"{name}: Schreiben ohne GATT-Antwort wird nicht unterstützt.")
        self.min_interval = CONFIRMED_INTERVAL if mode == "confirmed" else UNCONFIRMED_INTERVAL
        self.last = None
        self.last_at = 0
        self.last_response = None
        self.failed = False
        mode = "mit GATT-Antwort (bestätigt)" if self.mode == "confirmed" else "ohne GATT-Antwort (Kompatibilität)"
        emit(f"{name}: Schreibmodus {mode}.")

    def response_for(self, wire):
        # Do not silently downgrade to a mode that can queue writes in the OS.
        if self.mode == "confirmed" and len(wire) <= 512:
            return True
        if self.mode == "unconfirmed" and len(wire) <= self.characteristic.max_write_without_response_size:
            return False
        raise GattError(f"{self.name}: Datenpaket überschreitet die GATT-Schreibgröße.")

    async def send(self, wire, *, force=False, timeout=WRITE_TIMEOUT):
        if not self.client.is_connected:
            self.failed = True
            raise GattError(f"{self.name}: Bluetooth-Verbindung verloren.")
        response = self.response_for(wire)
        now = time.monotonic()
        # Drop duplicate and rate-limited frames instead of accumulating them.
        # The caller samples the newest state again on its next tick.
        if not force and self.last is not None:
            if wire == self.last or now - self.last_at < self.min_interval:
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
