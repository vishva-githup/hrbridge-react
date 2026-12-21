# Dev entrypoint: own database, own backend, nothing shared.
# Run from the repo root:  .\backend\run-dev.ps1
$ErrorActionPreference = "Stop"

$DbUrl = "postgresql://dev:dev@127.0.0.1:5434/resume_builder"

$dbUp = (docker inspect resume-builder-db --format "{{.State.Status}}" 2>$null)
if ($dbUp -ne "running") {
  Write-Host "Starting resume-builder-db (dedicated Postgres on 127.0.0.1:5434)..."
  docker compose -f "$PSScriptRoot\..\docker-compose.yml" up -d | Out-Null
  $tries = 0
  do {
    Start-Sleep -Seconds 2
    $dbUp = (docker inspect resume-builder-db --format "{{.State.Health.Status}}" 2>$null)
    $tries++
  } while ($dbUp -ne "healthy" -and $tries -lt 30)
  if ($dbUp -ne "healthy") { throw "resume-builder-db did not become healthy." }
}

$env:DATABASE_URL = if ($env:DATABASE_URL) { $env:DATABASE_URL } else { $DbUrl }
Write-Host "DATABASE_URL=$env:DATABASE_URL"
# Optional: $env:UVICORN_WORKERS = "4" before running for a multi-worker
# server (the app is stateless: sessions and keys live in Postgres).
$WorkerArgs = @()
if ($env:UVICORN_WORKERS) { $WorkerArgs = @("--workers", $env:UVICORN_WORKERS) }
& "$PSScriptRoot\.venv\Scripts\python.exe" -m uvicorn app.main:app --host 127.0.0.1 --port 8102 --app-dir "$PSScriptRoot" @WorkerArgs
