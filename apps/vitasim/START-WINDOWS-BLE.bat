@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js installieren. & pause & exit /b 1)
if not exist ".venv\Scripts\python.exe" (
  py -3 -m venv .venv || (pause & exit /b 1)
)
".venv\Scripts\python.exe" -m pip install bleak || (pause & exit /b 1)
set VITASIM_BLE=1
set VITASIM_BLE_PYTHON=%CD%\.venv\Scripts\python.exe
set VITASIM_BIND_HOST=127.0.0.1
set PORT=3000
start "" http://localhost:3000
node app\server.js
pause
