# Database

PostgreSQL 16 in the `resume-builder-db` container (`docker-compose.yml`),
volume `resume-builder-pgdata`, port `127.0.0.1:5434`. Schema is plain SQL
in `backend/app/db.py` (`SCHEMA`), created plus migrated on backend boot —
no ORM, no migrations folder.

## Isolation rule

This database serves **only** resume-builder, and resume-builder connects
**only** here. The app default is
`postgresql://dev:dev@127.0.0.1:5434/resume_builder`; tests derive
`resume_builder_test` on the same server. Port 5433 belongs to another
project and must never appear in this repo's config again.

## Tables

| Table | Holds |
|---|---|
| `users` | id, email (unique), name, PBKDF2 password hash, is_admin flag |
| `sessions` | token SHA-256 → user, 30-day expiry (tokens themselves never stored) |
| `profiles` | career profile JSON per user (prefill source) |
| `resumes` | saved documents: resume JSON, company/role/JD, score, verdict |
| `career_graphs` | graph + voice JSON per user |
| `job_posts` | admin-curated postings |
| `request_log` | method/path/status/latency per API call (admin feed) |
| `ai_provider_keys` | one row per provider: key, model, base URL, enabled |
| `ai_events`, `ai_model` | copilot feedback + learned weights (tracker outcomes are events here too) |
| `custom_formats`, `custom_format_votes` | community formats + upvotes |
| `community_posts`, `community_post_votes` | anonymized stories + votes |
| `interview_cache` | company questions payload, 7-day TTL, versioned cache key |

## Conventions

- IDs are `prefix_` + 12 hex chars (`store.new_id`); timestamps are epoch float (`store.now()`).
- All access goes through `store.fetchone/fetchall/execute` — one connect
  per call, autocommit, no pooling to misconfigure.
- Test isolation: suite runs on `resume_builder_test`, and only
  `testuser-*@example.com` accounts are ever cleaned up.
