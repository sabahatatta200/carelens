@echo off
setlocal
cd /d "%~dp0"
echo Stopping CareLens Docker container...
docker compose down
echo Done.
pause
