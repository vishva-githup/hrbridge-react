# Frontend

Next.js App Router (`frontend/`). Public pages: `/`, `/login`, `/signup`,
`/privacy`, `/terms`, `/share/[token]`, `/sitemap.xml`, `/robots.txt`.
Everything else mounts `RequireAuth`: verify-then-redirect against
`/api/auth/me`, open-redirect guard, `?need=resume` bounce for empty states.

## Routes

| Route | Purpose |
|---|---|
| `/` | Converter landing: live hero, format strip, steps, FAQ (signed-in users bounce to `/dashboard`) |
| `/dashboard` | Bento: Start tile (upload/paste/restore + company/role/JD), Score tile (verdict + breakdown), Patterns tile (coverage + borrow checklist), My resumes list |
| `/score` | Redirect → `/dashboard` |
| `/upload` | Alias → `/dashboard#start` |
| `/editor` | Live preview + inline click-to-edit + ATS strip; 2-column accordion sidebar |
| `/improve` | Fixes, match engine, quality gates |
| `/builder`, `/studio` | Format gallery + Studio export |
| `/tracker` | Application stage board |
| `/jobs` | Postings toolkit: board, paste-score, decode, intel |
| `/interview` | Company questions + answer checker (real comboboxes) |
| `/community`, `/career` | Hiring stories, career graph |
| `/profile`, `/settings` | Career profile; workspace AI choice (admin) |
| `/admin/*` | Users, providers/keys, job posts, activity |
| `/share/[token]` | Public read-only resume view (+ optional password) |

## Shared pieces

- `components/PageHeader.tsx` — eyebrow + title + plain description + step
  chip + actions, 3px accent rule. One hierarchy everywhere.
- `components/Icon.tsx` — Material Symbols subset + inline SVG star/heart.
- `components/DocPreview.tsx` — lazy cached live render (IntersectionObserver,
  never `setState` in effect bodies; mount-gate `window` reads).
- `components/Reveal.tsx`, `components/bits/*` — springs, staggered
  entrances, crossfades. No marquees, no orphan easings.
- `lib/api.ts` — typed client; `selectedAIProvider()` (`"auto"` default),
  keys never touch this file.

## Design tokens

hrbridge.in mirror: Inter (body/UI) + Archivo Black (display), both
self-hosted at build time by `next/font`. Cool paper page `#F0F5FA`, white
cards, ink `#1e293b`, primary blue `#046bd2` (hover `#045cb4`), hairline
`#D1D5DB`. 4px buttons and inputs, 6px cards. Body ≥15px, labels ≥12px,
all ≥4.5:1. Header IA is locked: Logo · My resumes · Jobs · Interview ·
Stories · Tracker + account menu (profile, settings, sign out). No Build
menu, no Patterns entry — Patterns lives in the dashboard. See `DESIGN.md`
for the full visual contract.
