# VitaSim ESP32-C3-Geräte – vier einzelne Arduino-Sketches

**Alle Geräte sind ausschließlich Trainingssimulationen, keine echten Messgeräte.**

| Ordner | BLE-Name | Empfangsformat | Anzeige |
|---|---|---|---|
| VitaSim_POX | VITASIM-POX01 | V1\|POX\|SpO2\|HF\|SIM | Pulsoximeter + Pleth |
| VitaSim_RR | VITASIM-RR01 | V1\|RR\|SYS\|DIA\|SIM | mmHg |
| VitaSim_BZ | VITASIM-BZ01 | V1\|BZ\|BZ\|SIM | mg/dL |
| VitaSim_TEMP | VITASIM-TEMP01 | V1\|TEMP\|TEMP\|SIM | Grad Celsius |

Jeder Ordner enthält eine gleichnamige `.ino`-Datei, die separat auf einen ESP32-C3 geladen wird.

Für die drei neuen Geräte wurde dieselbe ESP32-C3-SuperMini- und ST7789-240x135-Hardware wie beim Pulsoximeter **angenommen**. Pinbelegung: MOSI 7, SCLK 6, RST 3, DC 4, CS 10. Für abweichende Displays oder Boards sind Anpassungen nötig.

Arduino-Bibliotheken: Arduino-ESP32, ESP32 BLEDevice/BLEUtils/BLEServer, Adafruit GFX, Adafruit ST7789 und SPI. Display niemals gleichzeitig an mehrere Boards ohne getrennte Verdrahtung anschließen.

Alle Sketches benutzen den aus dem funktionierenden POX bekannten GATT-Service und Characteristic, mit `PROPERTY_WRITE | PROPERTY_WRITE_NR`. Für den POX wurde die erfolgreich getestete Callback-Struktur übernommen und nur die fortlaufende serielle Diagnose abschaltbar gemacht (`VITASIM_DEBUG`).

**Status:** POX basiert auf dem vom Nutzer erfolgreich getesteten Diagnose-Sketch. RR, BZ und TEMP wurden aus dem tatsächlich vorhandenen VitaSim-Protokoll neu abgeleitet und sind **nicht hardwaregetestet**.
