@echo off
setlocal
title Street-Mark AirCanvas — Local Server
cd /d "%~dp0"

REM Pick the first free port starting at 8123 (avoids common 8080 conflicts & old browser cache)
set PORT=8123
for /f %%p in ('python -c "import socket;print(next(p for p in range(8123,8150) if socket.socket().connect_ex(('127.0.0.1',p))!=0))"') do set PORT=%%p

echo ========================================================
echo   Street-Mark AirCanvas
echo   Serving folder: %CD%
echo   Live URL:       http://127.0.0.1:%PORT%/
echo.
echo   Keep this window OPEN while using the app.
echo   Press Ctrl+C or close this window to stop the server.
echo ========================================================
echo.

REM Wait 3 seconds so Python finishes binding before the browser opens
start "" cmd /c "timeout /t 3 /nobreak >nul && start http://127.0.0.1:%PORT%/?v=%RANDOM%"

REM Run Python's standard HTTP server
python -m http.server %PORT% --bind 127.0.0.1

echo.
echo Server stopped.
pause
