# Interview pipeline

`backend/app/interview_bank.py` + `POST /api/interview/*`. Two halves:
real questions in, judged answers out. Nothing is ever invented.

## Gathering (`company_questions`)

1. **Search** the public web for `"Company" "interview questions"` variants
   (quoted phrases — unquoted queries return the company homepage).
   RSS endpoint first (real target URLs), HTML flavour as fallback.
2. **Filter**: blocklists (forums, video, social, shopping), spam-farm
   markers, and a company-mention gate — a page that never names the
   company is a generic SEO page, not a source.
3. **Harvest** politely: robots.txt honored, one request at a time, short
   timeouts. FAQPage JSON-LD first, then visible question-like lines.
   Every question keeps `{source_title, source_url, source_site}`.
4. **Fill gaps honestly**: a role-archetype bank (engineering, analytics,
   design, commercial, product, general) supplies standard questions labeled
   `origin: "pattern"` — never dressed up as findings.
5. **Cache** 7 days (`interview_cache`, versioned key); per-question angle
   and "why" are built from the JD and the candidate's own bullets.

## Judging (`check_answer` → `run_answer_check`)

- **AI judge** (provider enabled): scores the answer against the question,
  JD, and resume across 8 fixed dimensions
  (Structure, Evidence, Ownership, Job fit, Length, Clutter, Pace,
  Company fit). It may re-word but never drop a dimension; `own_facts`
  must be verbatim resume quotes.
- **Rules floor** (no provider): deterministic rubric on the same 8
  dimensions; also grounds the AI's judgment when enabled.
- The response carries `checker: "ai" | "rules"` so the UI labels the
  judge honestly. The checker never writes the answer — beats and
  next-steps only.
