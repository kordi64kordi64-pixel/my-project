@echo off
chcp 65001 >nul
cd /d "%~dp0"
where py >nul 2>nul
if %errorlevel%==0 (set "PYTHON=py") else (set "PYTHON=python")
echo Installing AirStrings dependencies with %PYTHON% ...
%PYTHON% -m pip install --upgrade pip
if errorlevel 1 goto err
%PYTHON% -m pip install -r requirements.txt
if errorlevel 1 goto err
%PYTHON% -m app.download_model
if errorlevel 1 goto err
echo.
echo Setup completed. Run start_windows.bat
pause
exit /b 0
:err
echo.
echo Setup failed. Check error above and Python version.
pause
exit /b 1
