@echo off
REM Windows: double-click this file.
REM First time it installs everything (a few minutes), then starts all programs.
cd /d "%~dp0"
if not exist "website\node_modules" call node scripts\setup.mjs
node scripts\dev-all.mjs
pause
