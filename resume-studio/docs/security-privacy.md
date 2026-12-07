# Security & privacy model

The short version lives at [/privacy](/privacy). This is the implementation
behind it.

## Authentication

- Signup/login only public auth endpoints; logout, `/me`, profile need a token.
- Passwords: PBKDF2-HMAC-SHA256, per-user salt, 600k iterations. No reversible storage.
- Sessions: random 256-bit tokens, **only the SHA-256 hash stored**, 30-day TTL.
- Every other `/api/*` route: `gating.install` rejects without a valid Bearer token (401).
- Admin routes additionally require `is_admin`; the admin account bootstraps
  only from `ADMIN_EMAIL`/`ADMIN_PASSWORD` env (never a default password).

## Keys

- AI provider keys live in `ai_provider_keys` (admin portal) or env vars.
  Resolution: admin row → env → nothing. The browser never sees a key;
  `GET /ai/providers` returns labels and models only.
- The Gemini default (`gemini-3.8-flash`) is a default, not a secret —
  admin rows override it without a deploy.

## Anonymization & sharing

- Community posts: names, emails, phones, URLs stripped **server-side** before
  storage/display. Client-side stripping would be a promise, not a guarantee.
- Share links: random tokens, optional password, view-counted; anyone with
  the link can read that one resume — documented on the share screen.
- Request log records method/path/status/latency + account id for the admin
  feed; never request bodies.

## Client storage

- `localStorage`: resume draft, JD, company/role, auth token, AI provider choice.
  Device-local, no sync, clearing it only signs that device out. No API
  keys are kept in the browser — provider keys live server-side only.
- No advertising trackers, no analytics beacons. Fonts: Inter + Archivo
  Black, self-hosted at build time by `next/font` — no Google Fonts
  request ever leaves the browser (plus a self-hosted symbol subset).
