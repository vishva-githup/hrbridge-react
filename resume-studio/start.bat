@echo off
REM Resume Builder: dedicated Postgres on :5434, backend on :8102, frontend on :3001.
cd /d "%~dp0backend"
if not exist .venv (
  python -m venv .venv
  call .venv\Scripts\python.exe -m pip install -r requirements-dev.txt
)
start "resume-builder-api" powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0backend\run-dev.ps1"
cd /d "%~dp0frontend"
if not exist node_modules call npm install
start "resume-builder-web" cmd /c "npm run dev"
echo Resume Builder starting: frontend http://localhost:3001, api http://127.0.0.1:8102, db 127.0.0.1:5434
