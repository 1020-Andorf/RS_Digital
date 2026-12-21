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


## V2-Firmware für Windows und Pi

| Gerät | V2-Sketch | Stand |
|---|---|---|
| Pulsoximeter | VitaSim_POX_V2/VitaSim_POX_V2.ino | Lokal und im Training vom Nutzer erfolgreich getestet |
| Blutdruck | VitaSim_RR_V2/VitaSim_RR_V2.ino | Neu, Hardwareabnahme offen |
| Blutzucker | VitaSim_BZ_V2/VitaSim_BZ_V2.ino | Neu, Hardwareabnahme offen |
| Temperatur | VitaSim_TEMP_V2/VitaSim_TEMP_V2.ino | Neu, Hardwareabnahme offen |

Die ursprünglichen V1-Sketches bleiben unverändert und können jederzeit
wieder geflasht werden. Die V2-Sketches behalten Namen, Anzeige und
V1-Schreibcharakteristik bei, sodass der bisherige Pi-Bridge weiterhin V1
senden kann. Nicht gleichzeitig zwei Connectors an dasselbe Gerät anschließen.
Connector 2.0 erkennt die ACK-Charakteristik 7e570003-7a6d-4e66-9c8a-564954415349
automatisch; ohne sie bleibt das Gerät auf V1. Wenn eine vorhandene
V2-Charakteristik nicht funktioniert, wird nicht still auf V1 gewechselt.

- POX: 16 ASCII-Zeichen, `V2` + 8-stellige Hex-Paketnummer + 2-stellige
  Hex-SpO2 + 4-stelliger Hex-Puls. `FF`/`FFFF` bedeuten NA. Unverändert
  gegenüber der hardwaregetesteten POX-V2-Firmware.
- RR/BZ/TEMP: 18 ASCII-Zeichen, `V2` + 8-stellige Hex-Paketnummer +
  4-stelliger Hex-Wert A + 4-stelliger Hex-Wert B. `FFFF` bedeutet NA oder
  unbenutztes zweites Feld; bei TEMP wird in Zehntelgrad übertragen.
- Rückmeldung: 10 ASCII-Zeichen, `A2` + dieselbe 8-stellige Hex-Paketnummer.
  Sie wird nach Rückkehr der Display-Zeichenbefehle gesendet (kein Nachweis
  der physischen Pixel bei defektem Display).
- Connector sendet ohne ATT-Schreibantwort und wartet auf die passende
  V2-Notify-Rückmeldung. Keine Folgepakete während des Wartens, bei 5 s ohne
  ACK Verbindungsfehler. Der zuletzt empfangene Raumzustand bleibt maßgeblich.

Die GitHub-Action BLE Connector – Windows EXE kompiliert alle vier V2-Sketches.
Vor Einsatz die jeweilige Firmware einzeln flashen und den lokalen
20-Werte-Test sowie ein echtes Training mit dem Gerät durchführen.
