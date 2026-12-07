# Production checklist

## Before first deploy

- [ ] `DATABASE_URL` points at a managed Postgres (not the dev container);
      backups + point-in-time recovery on.
- [ ] `ADMIN_EMAIL` + `ADMIN_PASSWORD` set once; admin signs in and rotates
      the password via the portal. Never ship a default admin.
- [ ] At least one AI provider enabled with a server-held key, or accept
      rules-only mode everywhere (the app works fully without AI).
- [ ] `NEXT_PUBLIC_SITE_URL` set to the public origin (sitemap, robots,
      canonical URLs, metadata).
- [ ] `/privacy` and `/terms` reviewed by whoever owns legal; dates updated.
- [ ] `next.config.ts` rewrites point at the real API host (today: localhost:8102).

## Hardening already in place

- Security headers: `nosniff`, `DENY` framing, strict referrer policy,
  locked-down `Permissions-Policy`.
- Auth gate on every API route; admin-only portal; no BYOK surface.
- No `console.log` secrets; keys masked (`••••1234`) in admin reads.
- Print stylesheets strip chrome; shared links are token-gated.

## Operating

- Watch `request_log` (admin → Activity): 401 spikes = clients with dead
  tokens; 500s = engine or provider failures (AI failures degrade to rules,
  they should never 500).
- `interview_cache` is self-maintaining (7-day TTL, versioned keys).
- Test with `TEST_DATABASE_URL` on every deploy; the suite owns its DB and
  cleans only `testuser-*@example.com` rows.
- Never share one Postgres server between projects again. One project =
  one server, one volume, one port. (Yes, this is written down because it
  happened.)
