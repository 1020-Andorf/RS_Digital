@echo off
setlocal
call "%~dp0cloud\START-CONNECTOR-WINDOWS.bat"
exit /b %errorlevel%
