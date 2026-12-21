"""Non-secret local settings and optional Windows Credential Manager storage."""
import json
import os
from pathlib import Path
import sys

SERVICE = "RS-Ausbildung BLE Connector"

def settings_path():
    root = Path(os.environ.get("LOCALAPPDATA") or Path.home() / ".config")
    return root / "RS-Ausbildung" / "BLE-Connector" / "settings.json"

def load_settings(path=None):
    try:
        data = json.loads((path or settings_path()).read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}

def save_settings(data, path=None):
    path = path or settings_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    temporary.replace(path)

def scope(origin, room):
    return f"{origin}|room:{room}"

def vault():
    if sys.platform != "win32":
        raise RuntimeError("Codes können nur im Windows-Anmeldeinformationsmanager gespeichert werden.")
    # Explicit backend: never fall back to a plaintext file.
    from keyring.backends.Windows import WinVaultKeyring
    return WinVaultKeyring()

def get_code(key):
    return vault().get_password(SERVICE, key) or ""

def set_code(key, code):
    vault().set_password(SERVICE, key, code)

def forget_code(key):
    backend = vault()
    if backend.get_password(SERVICE, key):
        backend.delete_password(SERVICE, key)
