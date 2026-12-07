# Architecture

```
browser ── Next.js (localhost:3001) ── /backend/* proxy ── FastAPI (127.0.0.1:8102)
                                            │                    ├── Postgres :5434 (resume-builder-db)
                                            │                    └── AI provider (server-held key, optional)
                                            └── static legal/sitemap (no API)
```

## Pieces

- **Frontend** (`frontend/`): Next.js App Router. Public surface is only
  `/`, `/login`, `/signup`, `/privacy`, `/terms`, `/share/[token]`, plus
  `/sitemap.xml` and `/robots.txt`. Every other page requires sign-in
  (per-page `RequireAuth`, verified against `/api/auth/me`).
- **Backend** (`backend/app/`): FastAPI. One deterministic engine for ATS
  scoring; AI is always a second opinion, never the source of truth.
  See [backend-api.md](backend-api.md).
- **Database** (`resume-builder-db` container, port 5434): PostgreSQL 16,
  plain-SQL schema, no ORM. **Dedicated**: no other project connects here,
  and this backend connects nowhere else. See [database.md](database.md).
- **AI** (`backend/app/ai_provider.py`): OpenAI-compatible chat plus
  Gemini-native transport, credentials resolved server-side only.
  See [ai.md](ai.md).

## Request flow (scored resume)

1. Upload/paste resume + JD from the dashboard's Start tile → `POST
   /api/resumes/parse-text` or direct `POST /api/ats/score`.
2. `ats.score_ats` runs seven dimensions (keywords 25, skills 20, sections 15,
   experience 15, impact 10, format 5, authentic voice 10) → verdict 75+
   strong / 50+ fair.
3. `POST /api/ats/ai-review` (optional): engine facts first, AI judgment second,
   findings only — never rewritten prose.
4. `POST /api/recommend` picks a format from the live catalog;
   `POST /api/render` / `/export-docx` produce output.

## Trust boundaries

- Browser ↔ API: Bearer tokens (30-day), keys never cross this line.
- API ↔ AI provider: server-held key, resume + JD text only, JSON-only responses.
- API ↔ web (interview pipeline only): polite scraping — robots.txt honored,
  7-day cache, every question carries its source URL.
