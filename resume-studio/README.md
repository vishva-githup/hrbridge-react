# HRBridge Resume Studio (Resume Builder)

Upload a resume (PDF or Word), name the company and role you are aiming
at, score it against the job description the way an applicant tracking
system reads it, get a concrete fix list, and export it in a proven
format picked for exactly that job and company.

Corporate HRBridge theme throughout: navy + bridge-blue app shell, a
live format catalog (ATS-safe set plus labeled Creative set, incl.
Harvard, Google XYZ, Consulting, Tech Hybrid; counts come from
`/api/formats`, never hardcoded) and themed colorways.
An AI copilot with server-held, admin-managed provider keys (built-in
rules fallback when no provider is enabled — users never supply keys),
an anonymized accepted-patterns library matched to any JD (no scraping,
no personal data), an account document library plus device-local copies,
public share links with view stats and optional passwords, and Markdown
export alongside DOCX / JSON / print-to-PDF.

```
resume (PDF/DOCX/TXT) ─┬─▶ parse ─▶ full resume (+projects, certs, links) ─┬─▶ ATS score vs JD ─▶ fix list
company + role + JD ────┘                                                    └─▶ proven format + theme ─▶ preview / DOCX
from scratch (JD + company ─▶ blank resume ─▶ field-by-field editor with live preview + links)
```

Sign up to keep every resume you explicitly save on your account — one
tailored copy per job, reopenable on any device. The browser also keeps
an account-bound working copy in `localStorage` (bound to the signed-in
account, hidden on sign-out, never shared with another account on the
same browser) so unsaved edits survive reloads on that device.

Parsing, scoring and suggestions are deterministic and explainable.
Accounts, sessions, saved resumes, profiles, community posts, provider
keys, telemetry, and share snapshots live in Postgres; the working copy,
device library, tracker, and editor preferences live in the browser.

## Run it

Database (dedicated Postgres, nothing shared):

```bat
docker compose up -d
```

This starts `resume-builder-db`: its own server, its own volume
(`resume-builder-pgdata`), on `127.0.0.1:5434` — deliberately not 5433,
which belongs to another project's Postgres. The backend talks to it via:

```bat
set DATABASE_URL=postgresql://dev:dev@127.0.0.1:5434/resume_builder
```

Backend (FastAPI, http://127.0.0.1:8102):

```bat
cd backend
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements-dev.txt
.venv\Scripts\python -m pytest
.\run-dev.ps1
```

`run-dev.ps1` starts the database if needed, sets `DATABASE_URL`, and
serves the API on port 8102.

Frontend (Next.js, http://localhost:3001):

```bat
cd frontend
npm install
npm run dev
```

`next.config.ts` rewrites `/backend/*` to the API above, so no CORS setup
and no env files are needed for local use.

## How the ATS score works

Seven dimensions, weights in brackets: keyword match (25), skills coverage
(20), sections complete (15), experience relevance (15), measurable impact
(10), readability & format (5), authentic voice (10) — the last counts
AI-typical writing fingerprints as counted lines, never a probability.
Verdicts: 75+ strong, 50+ fair, else needs work. This is a deterministic
ATS-style heuristic with an explainable breakdown — not any specific
employer’s proprietary ATS.

- Keywords are unigrams plus in-sentence bigrams (`stakeholder
  management`, not `testing 4`), stopwords removed, plurals stemmed
  (`stakeholder` matches `stakeholders`).
- Skills come from a built-in lexicon matched against the JD, so the
  missing-skills list is always actionable vocabulary, not noise.
- Impact counts numbers and strong openers per bullet; unknown data is
  scored, never invented — gaps become prompts (“add a metric”), not
  fabricated achievements.

## Formats and themes

Build from scratch: enter the company, role and job post on the home
page, hit “Start blank resume in the editor”, and fill every field —
contact, links (LinkedIn, portfolio, Scholar/ORCID, per-project URLs),
summary, skills, experience, projects, education and more — with the
live preview and ATS score updating as you type. No upload required.

The ATS check now has an AI second opinion (`POST /api/ats/ai-review`,
“Get AI change review” on the score page). It runs the same engine task
— format, content quality, and job relevance — with AI judgment grounded
in the engine's own score, dimensions and missing terms. Every finding
names the area, severity, location, issue, *what to change and how to
think about it* (`change_basis`), and why. It never rewrites bullets,
summaries or sections: you supply the words and numbers, it supplies the
basis. Without an AI key it returns the built-in engine review, same
shape and same guarantee.

| Format | What it is | Best for |
| --- | --- | --- |
| Harvard Classic | The university-career-office standard. Education first, chronological jobs, nothing a parser can misread. | The default that never misfires |
| Google XYZ | Every bullet as Accomplished [X], measured by [Y], by doing [Z]. | Big tech and metrics-driven roles |
| Consulting One-Pager | Education and scores on top, tight case-like bullets, strictly one page. | MBB-style and strategy roles |
| Tech Hybrid | Skills snapshot on top, then a compact chronological history. | Startups, product, mixed domains |
| Federal Detail | Keyword-mirrored, duty-heavy, hours and context included. | Government and public-sector posts |

Pick a company and the recommender applies its published playbook:
Google's XYZ, consulting's education-first one-pager, banking's conservative
single page, Amazon's STAR bar-raiser, startups' scope-first hybrid, the
federal keyword match. Anything else gets the proven default for its
industry — and the fix list gains a “Target: …” section enforcing that
employer's rules (XYZ rewrites for Google, one-page cuts for banks,
education-first for consulting).

| Theme | Best for |
| --- | --- |
| Professional Navy | Finance, law, consulting, enterprise |
| Modern Teal | Tech, startups, product, data |
| Minimal Mono | ATS-first applies, engineering, academia |
| Bold Maroon | Creative, marketing, media, sales |

`POST /recommend` reads the JD and the resume shape and picks both, with
reasons. Preview renders server-side HTML (print it to PDF from the
browser); **Download Word** exports a real `.docx` with the theme colours.

## Page sizes, page budgets, and section control

The editor renders every resume for a real paper size — **A4, US Letter,
US Legal, or A3** (`GET /api/page-sizes`). The choice drives three things:
the preview width plus the `@page` rule used for print-to-PDF, the
`.docx` section dimensions, and the page-fit budget (A3 holds ~2× an A4
page; Legal ~1.23×). Pick 1–3 pages and the JD-priority fitter trims
low-overlap lines first, never stripping a job bare, and reports exactly
what stayed and why.

When content still overflows — or you simply don't want a section on this
application — the **section toggles** hide whole sections (summary, skills,
experience, projects, education, certs, courses, publications, awards,
languages, research profiles). Hidden sections are excluded *before* the
fit, so no budget is spent on them, and the overflow panel lists every
auto-cut line with its reason plus one-click “Hide section” shortcuts.
DOCX export honours the same size, budget and hidden sections, and the
JSON export round-trips all of it.

## Field memory

Everything you type is remembered on the device — job titles, companies,
skills, schools, degrees, locations — and offered back as dropdown
options in the editor, so a second resume for the next job starts with
familiar values one click away. Memory is local-only, capped, and
clearable from the browser store; signing in does not move it.

## API

| Method | Path | What |
| --- | --- | --- |
| `POST` | `/api/resumes/upload` | PDF/DOCX/TXT file → parsed resume |
| `POST` | `/api/resumes/diagnose` | What a parser found in a file: pages, words, sections |
| `POST` | `/api/resumes/parse-text` | Pasted text → parsed resume |
| `POST` | `/api/ats/score` | `{resume, job_description}` → score + breakdown (7 dimensions) |
| `POST` | `/api/ats/parser-view` | What a parser reads: text, words, sections |
| `POST` | `/api/ats/ai-review` | `{resume, job_description, company?}` → per-area findings with change-basis guidance, never rewritten prose |
| `POST` | `/api/improve` | `{resume, job_description, company?}` → prioritised fixes + quick wins |
| `POST` | `/api/tailor-check` / `/api/tailor-apply` | Requirement coverage; guided tailoring |
| `POST` | `/api/clarity` | Clarity flags on bullets |
| `POST` | `/api/jd/decode` / `/api/jd/intel` | Job-post decoding + team/company brief |
| `POST` | `/api/cover-letter` | Drafted from the resume's own facts: greeting, body, matched skills, honest gaps |
| `GET` | `/api/formats` / `/api/themes` | Live format and theme catalogues (counts come from here, never hardcoded) |
| `GET` | `/api/companies` | Known company playbooks (Google, consulting, banking, …) |
| `GET` | `/api/page-sizes` | Paper sizes (A4, Letter, Legal, A3) with dimensions + capacity factor |
| `GET` | `/api/interview/companies` | Cached companies, cached roles, cached pairs + the full role catalog |
| `POST` | `/api/recommend` | `{resume, job_description, company?, role?}` → format + theme with reasons |
| `POST` | `/api/render` | Themed HTML preview (`page_size`, `hidden_sections` honoured) |
| `POST` | `/api/export-docx` | Themed `.docx` download (same size + sections as preview) |
| `POST` | `/api/export-markdown` | Portable Markdown export |
| `GET` | `/api/ai/providers` | Server-held AI providers (admin-managed; model names only, no keys cross this line) |
| `POST` | `/api/ai/assist` | `{resume, job_description?, task?, selection?…}` → review/rewrites (rules fallback, keys server-held) |
| `GET` | `/api/patterns/library` | Anonymized accepted-patterns library |
| `POST` | `/api/patterns/match` | `{job_description}` → top patterns ranked by JD similarity |
| `POST` | `/api/patterns/analyze` | Shapes ranked by how much of the shape's skills the resume already proves |
| `POST` | `/api/auth/signup` | `{name, email, password}` → `{token, user}` |
| `POST` | `/api/auth/login` | `{email, password}` → `{token, user}` |
| `GET` | `/api/auth/me` | Bearer token → current user |
| `POST` | `/api/auth/logout` | Bearer token → revoke session |
| `GET` | `/api/library` | Your saved resumes, one per job (Bearer) |
| `POST` | `/api/library` | `{name, company, role, job_description, resume}` → saved doc (score recomputed) |
| `GET` / `PUT` / `DELETE` | `/api/library/{id}` | Open / update / delete one saved resume |
| `POST` | `/api/library/{id}/duplicate` | Copy a saved resume for the next job |
| `POST` | `/api/ats/ai-review` | `{resume, job_description, company?}` → per-area findings with change-basis guidance, never rewritten prose |
| `POST` | `/api/share` | `{resume, format_id, theme_id, password?}` → public `{token, path}` |
| `GET` | `/api/share/{token}` | Public snapshot (+ view count) |
| `GET` | `/api/share/{token}/stats` | View stats |

## Limits, stated plainly

- Word import reads `.docx` only — legacy `.doc` is rejected with a
  message telling you to re-save. Image-only PDF scans need OCR first;
  the upload says so instead of scoring silence.
- The app requires sign-in. The working resume lives in account-bound
  browser storage (hidden after sign-out, restored for the same account);
  parsed uploads are not stored server-side until you save the resume.
  Resumes you save to your account library carry company, role, JD, and
  chosen format/theme — open, duplicate or delete any of them per job,
  on any device. Device-only library copies never sync.
- The improvement engine never invents numbers, names or jobs. Where a
  fix needs a fact only you know, it leaves a `[bracketed prompt]`.
