@echo off
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  py -3 -m venv .venv || (pause & exit /b 1)
)
".venv\Scripts\python.exe" -c "import bleak, websockets, tkinter, keyring" 2>nul
if errorlevel 1 (
  ".venv\Scripts\python.exe" -m pip install -r connector\requirements.txt || (pause & exit /b 1)
)
".venv\Scripts\python.exe" connector\gui.py
if errorlevel 1 pause
