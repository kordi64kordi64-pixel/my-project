@echo off
chcp 65001 >nul
cd /d "%~dp0"
where py >nul 2>nul
if %errorlevel%==0 (set "PYTHON=py") else (set "PYTHON=python")
echo AirStrings will start at http://127.0.0.1:8000
%PYTHON% -m uvicorn app.main:app --host 127.0.0.1 --port 8000
if errorlevel 1 echo Server stopped with error. Run setup_windows.bat first.
pause
