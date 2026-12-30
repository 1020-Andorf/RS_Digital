"""Match VitaSim advertisements even if Windows reports the name separately."""
import asyncio
import re

SERVICE = "7e570001-7a6d-4e66-9c8a-564954415349"


def identify(dev, adv, prefixes):
    for text in (adv.local_name, dev.name):
        name = (text or "").strip().upper()
        compact = re.sub(r"[ _-]", "", name)
        for kind, choices in prefixes.items():
            if any(compact.startswith(re.sub(r"[ _-]", "", p)) for p in choices):
                return kind, name
    if SERVICE in [u.lower() for u in (getattr(adv, "service_uuids", []) or [])]:
        return "unknown", "VitaSim · Typ wählen"
    return None


async def discover(scanner, prefixes, report=None):
    seen, matches = set(), {}
    def receive(dev, adv):
        seen.add(dev.address)
        match = identify(dev, adv, prefixes)
        if match and (match[0] != "unknown" or dev.address not in matches):
            matches[dev.address] = (dev, *match)

    # Accumulate advertisements and scan responses instead of keeping only the last packet.
    async with scanner(detection_callback=receive, scanning_mode="active"):
        await asyncio.sleep(10 if report else 5)
    if report:
        report(f"BLE-Suche: {len(seen)} Geräte empfangen, {len(matches)} VitaSim-Treffer.")
        if not matches:
            report("Kein BLE-Signal empfangen. Bluetooth am PC und Adapter prüfen." if not seen else
                   "Andere BLE-Geräte sichtbar. POX zurücksetzen, andere Verbindungen trennen und erneut suchen.")
    return sorted(matches.values(), key=lambda x: (x[1], x[2], x[0].address))
