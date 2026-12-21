# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Indian job seekers first — students, freshers, and working professionals applying in India (campus placements, IT services, startups, consulting, banking, PSU/federal) — with global users secondary. Evidence: sample persona "Asha Sharma, Pune"; playbooks for Indian startups, PSU & federal, IT services alongside Google XYZ / Amazon STAR / consulting.

## Product Purpose

HRBridge Resume Studio turns a resume + a job post into an ATS-proof application: deterministic scoring that explains itself, AI guidance that never rewrites facts, accepted-pattern matching, and board-ready export. Success = the user ships a tailored resume per job and knows exactly why it passes the screen.

## Positioning

The score explains itself and re-checks every edit (one deterministic engine, no black-box number); AI guides but never ghostwrites (never invents employers, dates, degrees, metrics); community proof is anonymized with contact details stripped server-side.

## Operating Context

Signed-in studio: landing converts → `/signup` → `/dashboard` (three guided path cards: apply with a job post / improve existing / start from scratch, plus the account + device resume library) → `/upload` (file/paste/backup intake + company/role/JD, or Start blank) → `/builder` (design step: recommended formats/themes, live previews) → `/editor` (single-column sheet, in-place editing, ATS strip, floating toolbar, AI/Tailor/Clarity, Review & export). `/score` is the standalone scoring page (resume picker + visible JD box + breakdown + accepted-shape Patterns); it hands the selected resume/JD to the editor/builder as the working copy. `/improve` is the full-page fix list + Match & quality workbench over the working copy. Supporting surfaces: `/tracker` (device-local application board), `/jobs` (postings toolkit: role ranking, active board, paste-score, decode, intel), `/interview` (company questions + answer checker), `/career` (graph, intake, work-trail, JD gap map), `/community` (anonymized hiring stories), `/profile` (reusable career profile), `/settings` (account + account deletion), `/studio` (custom format recipes), `/preview` (full-page format preview deep link), `/share/[token]` (public snapshot). Everything requires sign-in except signup, login, shared-link views, `/health`, `/privacy`, `/terms`, `/robots.txt`, `/sitemap.xml`. AI keys are server-held and admin-managed; users never see keys, no BYOK. The browser working copy is bound to the signed-in account; device-only copies never sync, and account-library saves are explicit.

## Capabilities and Constraints

- ATS scoring with dimension breakdown (7 dimensions: keywords 25, skills 20, sections 15, experience 15, impact 10, format 5, authentic voice 10), tailor check, parser view; match/quality engines (ranked bullets, variants, positioning, strategy, coherence, claim verification, simulated screening, interview prep, outcomes).
- 36 formats / 16 themes (count from live catalog; do not hardcode), ATS-safe default set + labeled Creative set, DOCX export, print-safe preview.
- Freemium: free core; paid Pro later (AI limits, formats). No pricing surface exists yet — do not invent prices, tiers, or limits.
- No fabricated metrics: never invent user counts, ratings, hired-at logos, testimonials, or placement stats. Community stories are the only proof asset, anonymized.

## Brand Commitments

Name: HRBridge Studio. Voice: direct, honest, plain — no AI cliches, no exclamation-mark success copy. Visual world mirrors hrbridge.in: cool paper `#F0F5FA`, primary blue `#046bd2` (hover `#045cb4`), slate ink `#1e293b`/`#334155`, Inter body + Archivo Black display, pill buttons, 16px fields, 20px cards. Eyebrows kept, hairline borders, grain overlay. Banned: violet, indigo, AI-gradient purple, warm-paper brown monochrome, Fraunces, Jakarta Sans, Bricolage.

## Evidence on Hand

- Backend suite: backend/tests/test_api.py (62 tests at last green run).
- Live format/theme catalogs via /backend/formats, /backend/themes.
- Community posts via /backend/community (anonymized; contact details redacted server-side).
- Competitor teardown in TODO.md section G (Rezi, FlowCV, Kickresume, Novoresume fetched 2026-11-27).
- No user counts, ratings, press, or placement data on hand — absences future work must not fabricate.

## Product Principles

1. Truth over vibes: every number shown can point at its evidence.
2. Guidance, not ghostwriting: the user owns every fact on the page.
3. Score clearly, decorate honestly: the guided path loads content, offers a design, then edits with the ATS strip live — the score is always one click away and never dressed up as an employer-specific guarantee.
4. One account, many resumes: a tailored copy per job, reopenable any time.
5. Private by default: sign-in wall, redacted community, export any time.

## Accessibility & Inclusion

Free tier must stay fully usable with keyboard only; coarse-pointer users get 16px inputs (no zoom hacks, no UA sniffing); reduced-motion cross-fades; near-solid contrast preferences honored. Primary audience includes low-bandwidth mobile users — keep pages light, no heavy imagery without placeholders.
