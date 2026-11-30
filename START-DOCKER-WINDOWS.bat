@echo off
setlocal
cd /d "%~dp0"

echo ==========================================
echo       CareLens - Docker Launcher
echo ==========================================
echo.

where docker >nul 2>nul
if errorlevel 1 (
  echo Docker was not found.
  echo Install Docker Desktop, start it, and run this file again.
  echo.
  pause
  exit /b 1
)

echo Building and starting CareLens...
docker compose up --build -d
if errorlevel 1 (
  echo.
  echo CareLens could not start with Docker.
  echo Make sure Docker Desktop is running and port 3000 is available.
  echo.
  pause
  exit /b 1
)

echo Waiting for CareLens...
set /a tries=0
:wait_loop
set /a tries+=1
powershell -NoProfile -Command "try { $r=Invoke-WebRequest -UseBasicParsing http://localhost:3000/api/health -TimeoutSec 2; if ($r.StatusCode -eq 200) { exit 0 } } catch {}; exit 1" >nul 2>nul
if not errorlevel 1 goto ready
if %tries% GEQ 30 goto timeout
ping 127.0.0.1 -n 2 >nul
goto wait_loop

:ready
echo CareLens is ready at http://localhost:3000
start "" http://localhost:3000
echo.
echo To stop it later, run STOP-DOCKER-WINDOWS.bat
pause
exit /b 0

:timeout
echo.
echo The container started but CareLens did not become ready in time.
echo Run: docker compose logs
pause
exit /b 1
