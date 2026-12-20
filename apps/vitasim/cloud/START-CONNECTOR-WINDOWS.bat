@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  py -3 -m venv .venv || (pause & exit /b 1)
)
".venv\Scripts\python.exe" -m pip install -r connector\requirements.txt || (pause & exit /b 1)
echo RS-Ausbildung - Cloud BLE Connector
".venv\Scripts\python.exe" connector\connect.py
set "CONNECTOR_EXIT=%errorlevel%"
pause
exit /b %CONNECTOR_EXIT%
