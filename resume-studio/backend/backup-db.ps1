# Dump the resume_builder Postgres database to backend/backups/ with a
# timestamp. Run from anywhere:  .\backend\backup-db.ps1
# Restore (destructive): docker exec -i resume-builder-db psql -U dev -d resume_builder < <file>
$ErrorActionPreference = "Stop"

$status = docker inspect resume-builder-db --format "{{.State.Status}}" 2>$null
if ($status -ne "running") {
    throw "resume-builder-db is not running. Start it with: docker compose up -d db"
}

$Dir = Join-Path $PSScriptRoot "backups"
New-Item -ItemType Directory -Force $Dir | Out-Null
$Stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$File = Join-Path $Dir "resume_builder-$Stamp.sql"

cmd /c "docker exec resume-builder-db pg_dump -U dev -d resume_builder > `"$File`""
if ($LASTEXITCODE -ne 0) {
    throw "pg_dump failed (exit $LASTEXITCODE)."
}

$Bytes = (Get-Item $File).Length
Write-Host "Backup written: $File ($Bytes bytes)"
