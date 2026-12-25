@echo off
cd /d "%~dp0"
node infra\backup-folder.mjs
echo.
pause
