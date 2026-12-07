# HRBridge Resume Studio — technical documentation

Deterministic ATS scoring that explains itself, AI guidance that never rewrites
facts, and board-ready export. Start here, then go deep by area.

| Document | What it covers |
|---|---|
| [architecture.md](architecture.md) | System map: frontend, backend, database, AI, and how a request flows |
| [development.md](development.md) | Local setup: containers, ports, env vars, scripts, daily loop |
| [backend-api.md](backend-api.md) | Every route, grouped by area, with auth rules |
| [database.md](database.md) | Tables, what lives in each, and the isolation rule |
| [ai.md](ai.md) | Providers, the answer judge, and the rules fallback |
| [interview-pipeline.md](interview-pipeline.md) | How company questions are gathered, attributed, and checked |
| [frontend.md](frontend.md) | Routes, auth model, shared components, design tokens |
| [formats.md](formats.md) | Format/theme catalog, rendering, DOCX export |
| [security-privacy.md](security-privacy.md) | Gating, hashing, anonymization, keys, share links |
| [deployment.md](deployment.md) | Production checklist: env, keys, backups, headers, legal |

One rule crosses every document: **never invent.** No fake employers, dates,
degrees, metrics, testimonials, or placement stats — in the product or in
these docs. Anything illustrative is labeled as a sample.
