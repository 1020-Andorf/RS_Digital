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


## Experimenteller POX-V2-Transport für Windows

Die Originalfirmware `VitaSim_POX/VitaSim_POX.ino` bleibt unverändert. Den
separaten Sketch `VitaSim_POX_V2/VitaSim_POX_V2.ino` nur zum Test auf dem
Pulsoximeter flashen (gleiches Board, Pins und Display). Der V2-Sketch behält
den Namen und die V1-Schreibcharakteristik bei, sodass der Pi weiterhin V1
senden kann. Nicht gleichzeitig V1 und V2 von verschiedenen Hosts senden.
V2 ergänzt die Notify-Charakteristik 7e570003-7a6d-4e66-9c8a-564954415349:

- Schreiben: 16 ASCII-Zeichen, `V2` + 8-stellige Hex-Paketnummer + 2-stellige
  Hex-SpO2 + 4-stelliger Hex-Puls. `FF`/ `FFFF` bedeuten NA.
- Rückmeldung: 10 ASCII-Zeichen, `A2` + dieselbe 8-stellige Hex-Paketnummer.
  Sie wird erst nach Rückkehr der Display-Zeichenbefehle aus der Hauptschleife
  gesendet (kein Nachweis der physischen Pixel, bei defektem Display).
- Connector sendet ohne ATT-Schreibantwort, wartet aber auf exakt diese
  V2-Notify-Rückmeldung und verwirft veraltete/abweichende ACKs. Kein
  Folgepaket während des Wartens, bei 5 s ohne ACK Verbindungsfehler.
- V1-Rückwärtskompatibilität: alte Firmware und andere Geräte bleiben auf V1.
  V2 wird nur bei ausdrücklicher Auswahl am POX aktiviert. Rückkehr durch
  Flashen des unveränderten Original-Sketches möglich.

Der neue Sketch ist experimentell; Hardware- und Arduino-Kompilierung sind
vor der Freigabe erforderlich. Zunächst den nativen Windows-Transport mit
der alten Firmware und V1 testen. Das Verbindungstuning ist unabhängig von
diesem optionalen Protokollwechsel.
