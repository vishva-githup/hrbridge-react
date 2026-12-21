# HRBridge Studio — Build TODO

Rule for this run: no test suites (pytest / playwright / full build) until every
task below is done. Fast `tsc --noEmit` checks only, to avoid shipping broken code.

## Shipped & verified earlier
- [x] Logo → `/`
- [x] Burger visibility + mobile-native baseline (tap highlight, touch-action, hover gating, 44px targets, preview scroll, theme-color)
- [x] Interview tab in nav
- [x] Community "Use this format" (share picker + story button + profile-seeded draft)
- [x] Redaction hardening (first-name-only, free-text scrub, recursive scrub)
- [x] 25 role formats + 382 source links + render orders + theme pairings (61 live)
- [x] Studio options (start-from, sections, theme picker, career tag, presets)
- [x] Editor JSON dump removed (OverflowPanel only)
- [x] Builder sample fallback + banner fix
- [x] AI-writing checker (bands, flags, route, Score panel)
- [x] Model watermarks (GPT/Claude tells, em-dash flag, families)
- [x] Authentic-voice ATS dimension (7 dims, rebalance verified live)

## Done, needs final verification pass
- [x] Theme mirror to hrbridge.in (tokens, Inter/Archivo Black, 4px shapes)
- [x] Tone pass, soft register (verdicts, empties, backend 422s)
- [x] Builder Start-with-4 + trimmed thumbnails
- [x] Unified DownloadMenu (editor + builder + intake backup move)
- [x] FixList grouped by dimension with measured gains + Improve merge
- [x] Score decision banner + tailor/parser disclosure
- [x] Editor 2-col accordion + sidebar tabs + deep links + collapse + mobile toggle
- [x] Preview bullet markers (inline disc) + regression test
- [x] PDF diagnose endpoint + intake recovery card + pages/words
- [x] Parser rescue for designer PDFs (wrap rejoin, orphan-job adoption across buckets, drop-bucket rescue, contact-scatter strip, preamble summary, cert/skill split, positive education grouping, IGNORECASE title/company fix) — Selvarajan PDF: 5 exact jobs, 9 skills, 3 certs, 4 awards, degree, 84-word summary, live 200
- [x] Landing: signed-in redirect to dashboard, marketing cleanup
- [x] IntakeForm JD-optional + score-prompt modal + login guided routing + 5-min promise
- [x] Header Build menu fully removed (steps 2+3 gone with it)
- [x] Dashboard ⋮ card menu (Download/Share/Duplicate/Delete) + sort + search fix
- [x] Dashboard merged list ("My resumes", badges, refresh note)
- [x] Patterns backend: resume coverage + peer blend in match API

## Still to build
- [x] 1. Header cleanup verify (typecheck after menu removal; kill dead FLOW/STAGES leftovers if any)
- [x] 2. Dashboard bento + Score merge: Start/Score/Patterns tiles, ScoreResults breakdown + patterns detail in-page, `/score` → redirect, `/upload` → `/dashboard#start` alias, href sweep (`/score`, `?need=`, landing, login, nav), IntakeForm retired
- [x] 3. Jobs rework: resume picker (no more dead end), JD tools ungated without resume, cover drafting OUT (lives on dashboard cards), prep/tailor sections removed to their pages, postings-toolkit framing
- [x] 4. Cover-letter dialog on every resume card (dashboard ⋮, JD prefilled from saved copy) + generator rewrite (no duplicated greeting, no ☐ tofu, skill-first requirements, honest adjacent-framing, real skill gaps)
- [x] 5. Patterns page deleted per direction — integrated into dashboard bento instead (`analyze_resume` endpoint, coverage bars, honest borrow checklist, nav + a11y spec updated) + plain-words pass (what shapes are, how ranking counts YOUR resume's skills, example lines labeled, "Add skills I have")
- [x] 6. Interview company/role dropdowns (real combobox dropdowns — cached + known companies; roles = cached + full role catalog since cache can't cover all roles — free text still allowed; backend `/interview/companies` lists cached pairs)
- [x] 7. Career-profile auto-fill from parsed resume (blank → auto-fill + save with note, else one-click "Fill from current resume" when it would add something)
- [x] 9. Editor per feedback: sections as checkbox list, single page scroll (preview column scroll removed), full-bleed grid (sidebar starts at page edge), click-to-edit preview text inline (data-rf fields, full-text mode while editing), one 4px radius everywhere, cert cuts get their Hide chip (plan emits `certs`)
- [x] 8. Final verification: pytest 62/62, frontend build green, tsc + eslint clean, a11y 29/29 (Chromium exposes no name-from-contents on role=alert, so the login test asserts via hasText; pulse-opacity skeletons use shimmer bars + role=status), mobile 0 overflow + 44px targets, Playwright journey drives pass (guided path, tracker board motion, editor tabs, score verdict, bits shipped, zero console errors). Reticle drives substituted: no SDK wired in the app and `init` would touch the :3001 dev server, so verification ran on :3002 via Playwright against the real backend.
- [x] 10. Motion pass (apple-design + motion-only application of high-end-visual-design §§5–6): dialogs/menus/comboboxes spring from trigger with mirrored exits, skip-link on transform, dashboard card exit mirrors enter, tracker board enter/exit/layout bridges, editor mobile pane cross-fade, theme layoutId ring, editor chevrons on house spring (no token/shape/font changes)
- [x] 11. designer-skills marketplace installed globally (`npx skills add … -g`): accessibility-audit, affinity-diagram, research, systems, ui-design, interaction-design, prototyping-testing, design-ops, designer-toolkit, visual-critique families loadable via skill tool
- [x] 12. Redesign per direction: pill buttons with hover sheen, 20px glass cards over paper mesh, 16px fields, pill chips, ShinyText CTA headline, CountUp score digits, gliding segment thumbs, em-dash purge across UI copy, glass tokens (--color-scrim, --gradient-brand), export confirmation toast (first-export milestone), auto-score after Start upload + scroll, Start tile prefills from working copy, /preview a11y + dead-link fixes (→ /builder), empty-state Upload opens the picker directly (was a #start scroll link), editor Formats tab is a visual swatch grid (61 live lazy thumbnails, filter, APG radiogroup, layoutId ring) instead of a blind dropdown, "What the AI learned" telemetry section removed, Ask panel rewritten (one name, per-task outcomes, labeled context box, Ask AI), editor cross-links rebuilt as a labeled Next-steps ladder, transient Copied/Saved confirmations on share-copy/save/cover-copy
- [x] 13. Impeccable audit (14/20 Good) → polish → delight pipeline: audit held few P1s (2 unlabeled textareas, editor skeleton role, CountUp sync) + P3s (dead footer utils removed, scrim/gradient tokens, BlurText will-change release); Nov 27 critique backlog verified cleared; delight = export confirmation only (no manufactured celebration)
- [x] 14. Accepted post-review hardening, all implemented and verified
- [x] 15. Pushed to GitHub (CBS-Edee/resume-builder, main): Slice 4 backend, Slice 5 design system, Slice 6 editor/dashboard/profile/jobs, Slice 7 docs/copy/config. Playwright 29/29 + journey drives green on the pushed tree; pytest 63/63. Excluded from the push: personal PDF, scratch scripts, .bak font, plans/, agent tooling. (pytest 63/63, axe 29/29, journey + UX drives green): (1) 10MB upload cap with 413 + plain message (upload/parse-text/diagnose), _STORE write-only cache deleted, (2) shares persisted in Postgres (survive restarts) + 128-bit tokens + salted PBKDF2 passwords, (3) request_log 90-day retention on boot, (4) verdict-boundary tests (mutation now turns red). Optionals done: canonical UI_SPRING in lib/motion, _count Literal allowlist, usePreviewEditing hook extracted, api.ts split into api-types/api-models/api-storage with barrel re-export + getToken/setToken consolidation.
- [x] 16. Editor document rebuild + guided flows (Slice 9/10): dashboard 3-path flow picker with apply-flow JD gate, format-first step (builder is Step 2 of 5, editor Step 3 of 5), single-scroll document editor with per-section Options menus (reorder/show-hide/ask-AI), inline B/I/U toolbar on summary/bullets/project details, photo upload with ATS-safe/academic hide rules in renderer + DOCX, Review and export section with score breakdown + DownloadMenu + ShareRow, Change-design + History modals, sidebar/accordion removed, copy deck applied (no em dashes, no WhatsApp tone, statement-first microcopy). Backend: photo field + validate_photo/render glyphs, _rich allowlist rendering, plain() measurement strip (ATS/clarity/jobs/markdown clean), opencode Console provider preset. Verified: pytest 66/66, tsc + eslint clean, production build green, axe 29/29, flows journey suite 4/4 (flow gating, upload→builder→editor, document reorder/photo/rich-text/review, mobile overflow).

## Needs the user (dev server)
- [ ] Restart `:3001` dev server + delete `.next` + hard-refresh (clears stale FixList/`hero`/Library builds)
