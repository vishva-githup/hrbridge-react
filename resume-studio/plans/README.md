# Animation plans

Audit of 2026-11-27 (commit `80ca0de`), per the `improve-animations`
workflow. Recon: Motion v14 springs (`bounce: 0`, ~0.35s), one CSS token
`--ease-fluid`, 100ms press answers, reduced-motion branches throughout.
Deliberate DESIGN.md decisions (700ms button release, 900ms hero reveal,
opacity-only exits) were respected, not reported.

## Execution order

Run in numeric order — later plans build on earlier ones where they share
a file (007 → 009 share the builder card; the rest are independent and
can go parallel).

| # | Plan | Severity | Status | Depends on |
|---|------|----------|--------|------------|
| 001 | Gauge number without re-render | MEDIUM | DONE | — |
| 002 | Field-input focus to ~180ms | MEDIUM | DONE | — |
| 003 | Dropzone feedback to ~150ms | MEDIUM | DONE | — |
| 004 | Reveal: drop blur, keep travel + fade | MEDIUM | DONE | — |
| 005 | Dashboard onto the house spring | LOW | DONE | — |
| 006 | Remove dead motion code | LOW | DONE | — |
| 007 | Builder card: gate lift, add press | LOW | DONE | 009 builds on it |
| 008 | Gate (or accept) touch-stuck hovers | LOW | DONE (outcome A) | — |
| 009 | Builder selected-ring glide | LOW | DONE | 007 |
| 010 | Copilot result entrance | LOW | DONE | — |
| 011 | Vote-count pop | LOW | DONE | — |

| 012 | Noscript fallback + doc consistency (follow-up to 006) | LOW | DONE | — |

## Notes

- 001 is the highest leverage (verdict-beat jank on real phones).
- 006 can stale fastest (someone may wire the Bits); its step 1 re-greps
  before deleting.
- 008 ends in either a code change or a recorded accept — both are done.
