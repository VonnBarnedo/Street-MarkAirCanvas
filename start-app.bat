@echo off
title Street-Mark AirCanvas — Local Server
cd /d "%~dp0"

echo ========================================================
echo   Street-Mark AirCanvas (First Prototype)
echo   Starting local server at http://127.0.0.1:8080
echo.
echo   Keep this window OPEN while using the app.
echo   Press Ctrl+C or close this window to stop the server.
echo ========================================================
echo.

REM Open the browser automatically after a 1-second delay
start "" cmd /c "timeout /t 1 /nobreak >nul && start http://127.0.0.1:8080"

REM Start Python HTTP server bound explicitly to IPv4 localhost
python -m http.server 8080 --bind 127.0.0.1

echo.
echo Server stopped.
pause
