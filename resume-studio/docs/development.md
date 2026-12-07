# Development

## Prerequisites

- Docker Desktop (the database runs in it)
- Python 3.12+ (backend `.venv`)
- Node 20+ (frontend)

## Start everything

```bat
start.bat
```

That boots the API on http://127.0.0.1:8102 and the web app on
http://localhost:3001. Manual equivalent:

```bat
docker compose up -d
cd backend
.\run-dev.ps1
cd ..\frontend
npm install
npm run dev
```

## Ports (fixed, each owned by exactly one thing)

| Port | Owner | Notes |
|---|---|---|
| 3001 | Next.js dev | `next.config.ts` proxies `/backend/*` → 8102 |
| 8102 | FastAPI | was 8101; moved after a stale worker squatted it |
| 5434 | `resume-builder-db` | dedicated Postgres 16; **not** 5433 (another project's DB) |

## Environment

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | `postgresql://dev:dev@127.0.0.1:5434/resume_builder` | backend + tests derive from this |
| `TEST_DATABASE_URL` | `<DATABASE_URL base>/resume_builder_test` | pytest scratch DB (created on demand) |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | unset (no admin bootstrapped) | creates/promotes the admin on backend boot |
| `NEXT_PUBLIC_SITE_URL` | `http://localhost:3001` | canonical host for sitemap/robots/metadata |
| Provider keys (`OPENAI_API_KEY`, …) | unset | fallback when the admin portal holds no key |

Dev admin: `admin@hrbridge.local` / `ChangeMe123!` — change both in
Settings → Your account immediately after first sign-in. Any signed-in
user can change their own email (current password required) and password
(sessions die everywhere) from the same page.

## Daily loop

- Backend tests: `cd backend && .venv\Scripts\python -m pytest` (53 tests).
- Frontend checks: `cd frontend && npm run typecheck && npm run lint && npm run build`.
- Accessibility suite: `cd frontend && npm run test:a11y` — Playwright axe scans
  (WCAG 2.2 AA) on every page plus keyboard tests for menus and radiogroups.
  Needs the API on :8102 and the web app on BASE_URL (default :3001).
  CI runs the same suite plus a Lighthouse accessibility budget (≥0.95).
- Manual pass (once per release, real assistive tech — automation never
  covers it): keyboard-only full flows, 200% text zoom + 400% browser zoom,
  VoiceOver + NVDA run-throughs, mobile screen-reader pass on the converter
  path. Log findings against WCAG 2.2 criteria with owners.
- Test accounts must use `testuser-*@example.com` — the suite cleanup deletes them.

## Never again

- Two projects must never share one Postgres server. The resume builder got
  its own container, volume, and port after it was found living inside
  college-platform's database.
- `cmd /c "set VAR=value && ..."` appends a **trailing space** to the value.
  That created a database literally named `resume_builder `. In batch files use
  `set "VAR=value"`; in PowerShell use `$env:VAR = "..."`. Prefer
  `backend/run-dev.ps1`, which does it correctly.
