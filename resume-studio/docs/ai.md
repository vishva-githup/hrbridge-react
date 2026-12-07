# AI providers & the answer judge

## The rule

Keys live on the **server**, managed in the admin portal
(`/admin/providers` → `ai_provider_keys` table, or provider env vars).
Users never see keys, never supply keys, and the browser never holds one.
The client only names a provider (`"auto"` = workspace default,
`"none"` = built-in rules).

## Providers (`backend/app/ai_provider.py`)

OpenAI-compatible chat (`/chat/completions`, JSON mode) plus a native
Gemini transport (`generateContent`, `x-goog-api-key` header). Resolution
per provider: admin DB row → environment → built-in defaults.

| Provider | Default model | Base URL |
|---|---|---|
| OpenAI | `gpt-4o-mini` | `https://api.openai.com/v1` |
| Anthropic | `claude-3-5-haiku-latest` | Anthropic endpoint |
| Gemini (native) | `gemini-3.8-flash` | `https://generativelanguage.googleapis.com/v1beta` |
| OpenRouter | `openai/gpt-4o-mini` | `https://openrouter.ai/api/v1` |
| Ollama (local) | `llama3.1` | `http://localhost:11434/v1` |
| Custom | — | any OpenAI-compatible base URL |

Change the default model only here (`PROVIDERS`). Admin rows override it
per workspace without a deploy.

## How AI is used (guidance only, never ghostwriting)

- **`run_assist`** (copilot: review, bullets, summary, cover, interview,
  template): fixes + direction, never rewritten sections. Falls back to
  `rewrite.py` rules with no key.
- **`run_ats_review`**: engine score + dimensions go in; at most 10 findings
  (`area, severity, location, issue, change_basis, why`) come out.
- **`run_answer_check`** (interview judge): reads the question, the
  candidate's answer, the JD, and the resume. Returns score, verdict,
  8 fixed-dimension checks, strengths, gaps, next steps, and `own_facts` —
  which must be **verbatim** resume quotes (anything else is dropped).
  Without a provider it runs the deterministic rubric instead, and the UI
  labels which judge ran (`checker: "ai" | "rules"`).

## Failure contract

Network error, bad key, unparsable JSON → silent fallback to rules with a
note. AI failures never 500, never block, never invent.
