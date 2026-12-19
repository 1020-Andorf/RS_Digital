@echo off
cd /d "%~dp0"
set PORT=3000
start "" http://localhost:3000
node app\server.js
pause
