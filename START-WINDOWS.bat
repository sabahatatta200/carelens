@echo off
setlocal
cd /d "%~dp0"
title CareLens Launcher

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo [CareLens] Node.js is not installed.
  echo Install the Node.js LTS version, then run this file again.
  echo https://nodejs.org
  echo.
  pause
  exit /b 1
)

echo Starting CareLens...
start "CareLens Server" /D "%~dp0" cmd /k node server.js

echo Waiting for the local server...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ok=$false; for($i=0;$i -lt 20;$i++){ try { $r=Invoke-WebRequest -UseBasicParsing -Uri 'http://localhost:3000/api/health' -TimeoutSec 1; if($r.StatusCode -eq 200){$ok=$true; break} } catch {}; Start-Sleep -Milliseconds 300 }; if(-not $ok){exit 1}"
if errorlevel 1 (
  echo.
  echo CareLens could not start on port 3000.
  echo Check the CareLens Server window for the error.
  echo If port 3000 is already being used, close the other app and try again.
  echo.
  pause
  exit /b 1
)

start "" "http://localhost:3000"
echo CareLens is ready at http://localhost:3000
exit /b 0
