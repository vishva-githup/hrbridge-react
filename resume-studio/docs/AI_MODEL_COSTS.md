# AI Model Pick & Monthly Cost Estimate

Dated: 2026-12-05. Prices move fast. Verify at the linked source pages before
buying. All prices in USD per 1M tokens unless noted.

## How HRBridge uses AI (what you are paying for)

Every AI feature goes through `backend/app/ai_provider.py` (`run_assist` and
siblings). Keys stay server-side; switching models is an admin-portal setting,
no code change. Typical call:

- Input: system prompt + resume brief (capped ~6,000 chars) + job post. Roughly
  **2,500 input tokens**.
- Output: JSON guidance (fixes, bullets, summary, cover outline, interview Qs).
  Roughly **800 output tokens**.
- No tools, no web search, no images. Straight text in / text out.

Planning figure: an active job-seeker month is about **20 AI calls**, i.e.
**50k input + 16k output tokens per user per month**. Scale linearly from there.

Privacy rule that constrains the choice: **production must run on a paid tier**.
Gemini's free tier (and Contributor tier) uses content to improve Google's
products. User resumes must never go through a training-on-data tier.
Budget the paid rate from day one; use free only for local dev smoke tests.

## Recommended: Google Gemini 3.8 Flash (`gemini-3.8-flash`)

This is already the configured default (`PROVIDERS` in `ai_provider.py`). Keep it.

- Paid: **$0.75 input / $3.75 output per 1M through Dec 31, 2026**,
  rising to **$1.50 / $7.50 from Jan 1, 2027**.
  Source: https://ai.google.dev/pricing
- Intelligence: Artificial-Analysis index 31 (via OpenRouter), described by
  Google as its most intelligent Flash model.
- Fits the task: short structured guidance, JSON mode supported, thinking
  tokens are billed as output so keep prompts tight (already the case).
- Free tier exists for dev, but see the privacy rule above.

Cost per active user-month: about **$0.10** at 2026 prices (~$0.20 at 2027 prices).

| Scale (active AI users) | 2026 prices | 2027 prices |
| --- | --- | --- |
| 100 | ~$10/mo | ~$20/mo |
| 1,000 | ~$100/mo | ~$195/mo |
| 10,000 | ~$975/mo | ~$1,950/mo |

Schedule a re-check before Jan 2027: the doubling is the natural moment to
re-run this comparison.

## Alternative 1: Anthropic Claude Haiku 5.5 — cheapest and smartest on paper

- Paid, first-party: **$0.10 input / $0.50 output per 1M** (prompts under 100k
  tokens, which is always our case; no free tier, $5 minimum credit purchase).
  Source: https://platform.claude.com/docs/en/about-claude/pricing
- Intelligence index 37, above Gemini 3.8 Flash's 31.
- Integration: the app already has an `anthropic` provider slot using the
  OpenAI-compatible endpoint. Set model to the current Haiku ID.
- Newer-tokenizer note: irrelevant here, our prompts are far under 100k.

Cost per active user-month: about **$0.013**.
100 users ~$1.30/mo, 1,000 ~$13/mo, 10,000 ~$130/mo.

This is the strongest alternative: better-or-equal intelligence at roughly
one-eighth the Gemini cost. Trade-off: Anthropic has no free tier, so even dev
testing burns (tiny) credit.

## Alternative 2: DeepSeek V4 Pro — cheapest flagship-class open model

- Paid, first-party (billed top-up, no subscription):
  **$1.32 input / $3.96 output peak, $0.66 / $1.98 off-peak**
  (peak is weekday 01:00-04:00 and 06:00-10:00 UTC; everything else is off-peak).
  Source: https://api-docs.deepseek.com/quick_start/pricing
- Intelligence: open-weight frontier class; consistently top of the cheap-model
  tier on public benchmarks. Strong at structured JSON output.
- Integration: OpenAI-compatible (`https://api.deepseek.com`), so it plugs
  into the app's existing `custom` provider slot today.
- Caveat: data goes to DeepSeek servers (China). Fine for a cost play, but
  note it in the privacy policy if used.

Cost per active user-month: about **$0.13 peak / $0.065 off-peak**.
At mixed usage, 100 users ~$7-13/mo, 1,000 ~$65-130/mo, 10,000 ~$650-1,290/mo.

## Alternative 3: OpenAI GPT-6.1 Terra — the intelligence step-up

- Observed **~$1.00 input / $5.00 output per 1M** via OpenRouter (aggregator
  markup included, so first-party direct is usually equal or lower).
  Source: https://openrouter.ai/api/v1/models
- Intelligence index 51, clearly above Gemini 3.8 Flash's 31.
- Integration: the app already has an `openai` provider slot, but its default
  model string still says `gpt-4o-mini`, which is stale. Update it if you go
  this route.
- Trade-off: roughly 1.3x the Gemini output cost for meaningfully better
  guidance quality. Worth A/B testing on the rewrite-bullets and cover tasks,
  where quality differences show up most.

Cost per active user-month: about **$0.13**.
100 users ~$13/mo, 1,000 ~$130/mo, 10,000 ~$1,300/mo.

## Alternative 4: Anthropic Claude Sonnet 5.5 — the quality step-up

- Paid, first-party: **$2.00 input / $10.00 output per 1M** (no free tier).
  Source: https://platform.claude.com/docs/en/about-claude/pricing
- Intelligence index 55, a full tier above Haiku (37) and Gemini 3.8 Flash
  (31). Anthropic positions Sonnet as the default for production workloads.
- Integration: same `anthropic` provider slot as Haiku, just a different model
  ID. Prompt caching is cheap here ($0.10/M on cache reads), though the app
  does not use caching today.
- Trade-off: roughly 2.6x the Gemini cost for flagship judgment. Best used
  surgically: keep Haiku (or Gemini) as the default and route only the two
  taste-critical tasks, rewrite-bullets and cover letter, to Sonnet. The app
  already threads a model per call, so this is config-level.

Cost per active user-month (if used for everything): about **$0.26**.
100 users ~$26/mo, 1,000 ~$260/mo, 10,000 ~$2,600/mo. In a two-tier setup
(Haiku default, Sonnet on six tasks) the blended cost lands around
**$0.44 per user-month** — see the routing section below.

## Two-tier routing: what runs where (read from the code)

All AI entry points live in `backend/app/ai_provider.py` (`run_assist`,
`run_ats_review`, `run_answer_check`, `run_ai_writing_check`) plus
`company_deep_dive` in `backend/app/jd_intel.py`. Token sizes below come from
the code's own caps (`_resume_brief` ~6,000 chars, JD slices, output caps like
`[:10]` findings and `[:8]` bullets).

Haiku 5.5 bucket — mechanical, constrained, or code-validated output:
`assist/summary` (2-line extractive summary), `assist/interview` (question
enumeration), `assist/template` (layout suggestions), `run_ai_writing_check`
(band + verbatim quotes; non-verbatim quotes are dropped in code, so a weaker
model cannot do harm). About 10 calls/user-month, ~26k in / ~7.6k out.

Sonnet 5.5 bucket — taste, judgment, inference under uncertainty:
`assist/review` (returns bullet rewrites), `assist/rewrite_bullets` (XYZ/STAR
without inventing facts), `assist/cover` (persuasive mapping),
`run_ats_review` (flagship second-opinion surface),
`run_answer_check` (free-text answer judging, deepest comprehension task),
`company_deep_dive` (employer priorities from a posting under a never-invent
rule; stronger models hallucinate less). About 30 calls/user-month, ~89k in
/~25k out.

| Setup | Per user-mo | 1,000 users/mo |
| --- | --- | --- |
| Two-tier (Haiku 10 calls + Sonnet 30) | ~$0.44 | ~$435 |
| All Haiku 5.5 | ~$0.028 | ~$28 |
| All Gemini 3.8 Flash (2026 prices) | ~$0.21 | ~$209 |
| All Sonnet 5.5 | ~$0.56 | ~$557 |

Feasibility: small change. Every `run_*` currently uses one workspace model
from `_resolve()`. Per-task routing needs a task-to-model map (a
`TASK_MODELS` dict in `ai_provider.py`, roughly 30 lines) plus one admin-UI
dropdown. No endpoint or router changes: `task` and `provider` already flow
through. Rules-engine fallbacks run before AI regardless, and output caps
already bound the expensive Sonnet output tokens.

## Alternative 5: xAI Grok 4.7 — comparable brains, higher price

- Paid, first-party: **$2.00 input / $6.00 output per 1M**, 500k context.
  Source: https://x.ai/api
- Intelligence index 31-35, squarely comparable to Gemini 3.8 Flash, not better.
- Integration: OpenAI-compatible (`https://api.x.ai/v1`), fits the `custom`
  provider slot.
- Honest verdict: included for completeness as a non-Big-3 option, but it
  costs ~2x Gemini for the same intelligence. Only pick it for leverage in
  negotiations or if you specifically want xAI's stack.

Cost per active user-month: about **$0.20**.
100 users ~$20/mo, 1,000 ~$196/mo, 10,000 ~$1,960/mo.

## Bottom line

| Model | In / 1M | Out / 1M | Intel index | Per user-mo | 1k users/mo |
| --- | --- | --- | --- | --- | --- |
| Gemini 3.8 Flash (default, 2026) | $0.75 | $3.75 | 31 | ~$0.10 | ~$100 |
| Gemini 3.8 Flash (2027 prices) | $1.50 | $7.50 | 31 | ~$0.20 | ~$195 |
| Claude Haiku 5.5 | $0.10 | $0.50 | 37 | ~$0.013 | ~$13 |
| Claude Sonnet 5.5 | $2.00 | $10.00 | 55 | ~$0.26 | ~$260 |
| DeepSeek V4 Pro (off-peak) | $0.66 | $1.98 | top open tier | ~$0.065 | ~$65 |
| GPT-6.1 Terra | ~$1.00 | ~$5.00 | 51 | ~$0.13 | ~$130 |
| Grok 4.7 | $2.00 | $6.00 | 31-35 | ~$0.20 | ~$196 |

## One-key option: opencode Console (wired in as a provider preset)

Instead of holding separate keys per lab, a single opencode Console key serves
every model above through one OpenAI-compatible endpoint:

- Base URL: `https://opencode.ai/inference/openai/v1` (already the default in
  the new `opencode` provider entry; every text model is translated onto this
  API even when its native API is Messages or generateContent).
- Model IDs for the split in this doc: `claude-haiku-5-5` (Haiku bucket),
  `claude-sonnet-5-5` (Sonnet bucket), `gemini-3.8-flash`, `deepseek-v4-pro`,
  `gpt-6.1-sol`.
- Prices match first-party for our picks (Haiku $0.10/$0.50, Sonnet $2/$10,
  Gemini 3.8 Flash $0.75/$3.75 through Dec 2026). Two small deltas: DeepSeek
  V4 Pro is a flat $1.74/$3.48 (no peak/off-peak), and credit purchases carry
  a 4.6% + $0.31 processing fee.
- Privacy clears the bar: US/EU hosting, zero-retention by default, no
  training on data. Requests are retained briefly for abuse monitoring
  (30 days OpenAI/Anthropic, up to 55 days Google), stated per provider.
- Every response reports its own `cost`, so real per-task spend logging is a
  small follow-up instead of estimates.
- Free-tier models are unreachable from outside OpenCode (HTTP 403), so there
  is no accidental free-tier data path. Paid only, as required.

Two things to verify on the first live call (no key was available when this
was wired, so verification is mocked, not live): (1) the `temperature`
parameter — the Console model list marks it unsupported on Haiku 5.5, so if
the endpoint 400s, strip temperature for Console-routed calls and the code's
existing fallback keeps everything working; (2) `response_format:
json_object` passthrough for Haiku/Sonnet, which the suite cannot prove
without a key.

Recommendation: **stay on Gemini 3.8 Flash now** (already wired, cheapest
major-lab option through 2026, free tier for dev). When ready to move, skip a
wholesale switch and **route per task**: Haiku 5.5 on the four mechanical
tasks, Sonnet 5.5 on the six judgment tasks (~$0.44/user-mo, ~$435/mo per
1,000 active users). Re-run
this sheet before the January 2027 Gemini price rise.

Notes and limits: per-call token figures are measured estimates from the
`_resume_brief` 6,000-char cap plus a typical job post, not metered logs. Add
server-side token logging per task if spend ever matters enough to optimize.
Batch APIs (50% off at Google and Anthropic) do not apply: every call here is
interactive with a 25-30s timeout.
