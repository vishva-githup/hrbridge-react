# Backend API

Base path `/api` (via the frontend `/backend/*` proxy). Auth: Bearer session
token on everything except the public set — see [security-privacy.md](security-privacy.md).

## Intake & scoring

| Method & path | Purpose |
|---|---|
| `POST /resumes/upload` | PDF/DOCX upload → parsed resume |
| `POST /resumes/diagnose` | What a parser found in a file: pages, words, sections |
| `POST /resumes/parse-text` | Pasted text → parsed resume (rejects non-resumes) |
| `POST /ats/score` | Deterministic score: 7 dimensions + verdict + gaps |
| `POST /ats/parser-view` | What a parser reads: text, words, sections |
| `POST /ats/ai-review` | Engine facts first, AI second opinion (findings only) |
| `POST /improve` | Improvement plan for the editor |
| `POST /tailor-check` / `POST /tailor-apply` | Requirement coverage; guided tailoring |
| `POST /clarity` | Clarity flags on bullets |
| `POST /jd/decode` / `POST /jd/intel` | Job-post decoding + team/company brief |
| `POST /cover-letter` | Cover letter draft: greeting, body, matched skills, honest gaps |

## Formats, themes, export

| Method & path | Purpose |
|---|---|
| `GET /formats` / `GET /themes` | Live catalog (counts come from here, never hardcoded) |
| `POST /recommend` | Format + theme for a resume + JD (+ company playbook) |
| `POST /fit-to-pages` / `POST /render` | Page-fit check; HTML render for preview/export |
| `POST /export-docx` / `POST /export-markdown` | Take-home files |
| `POST /formats/custom`, `/import`, `/export`, vote, delete | Community formats with upvotes |
| `GET /companies` / `GET /page-sizes` | Playbook profiles; page geometry |

## Match, quality, career

| Method & path | Purpose |
|---|---|
| `POST /match/rank-bullets`, `/pick-for-pages`, `/variants`, `/positioning`, `/strategy`, `/coherence` | Bullet-level match engine |
| `POST /quality/claims`, `/screening`, `/interview-readiness` | Claim verification, simulated screen, prep cards |
| `POST /outcomes`, `GET /outcomes/summary` | Application tracker facts |
| `POST /career/graph`, `GET /career/graph`, `/intake`, `/voice`, `/work-trail`, `/hidden-strengths`, `/gaps` | Career graph + intake |
| `POST /jobs/match` | Posting match |

## Interview (web-sourced + judged)

| Method & path | Purpose |
|---|---|
| `POST /interview-prep` | STAR stories + likely questions from the resume |
| `POST /interview/company-questions` | Real questions with source links, or labeled role patterns |
| `GET /interview/companies` | Cached companies, cached roles, cached pairs + the full role catalog |
| `POST /interview/check-answer` | AI judge (or rules fallback); never writes the answer |

## Community, patterns, sharing

| Method & path | Purpose |
|---|---|
| `GET/POST /community`, `GET/DELETE /community/{id}`, `/upvote` | Anonymized hiring stories |
| `GET /patterns/library`, `POST /patterns/match` | Accepted patterns (shape library + JD similarity) |
| `POST /patterns/analyze` | Shapes ranked by how much of the shape's skills your resume already proves |
| `POST /share`, `GET /share/{token}`, `/stats` | Token share links (public reads) |

## Accounts & admin

| Method & path | Purpose |
|---|---|
| `POST /auth/signup`, `/auth/login` (public), `GET /auth/me`, `POST /auth/logout` | Sessions; 30-day Bearer tokens |
| `GET/PUT /auth/profile` | Career profile reused for prefill |
| `GET /ai/providers`, `POST /ai/assist`, `GET /ai/insights`, `POST /ai/feedback` | Copilot + feedback |
| `/admin/*` (admin only) | Overview, users, events, request log, providers/keys, job posts |

Public, no token: signup, login, share reads, `/health`.
