# 002 — Land input focus feedback in ~180ms, not 700ms

- **Status**: DONE (executed; typecheck + lint clean; feel-check pending human)
- **Commit**: 80ca0de
- **Severity**: MEDIUM
- **Category**: Easing & duration
- **Estimated scope**: 1 file, 1 rule

## Problem

Every text input in the app waits 700ms for its focus ring. `frontend/app/globals.css:289-292`:

```css
/* frontend/app/globals.css:289-292 — current */
.field-input {
  /* ... */
  transition:
    border-color 700ms var(--ease-fluid),
    box-shadow 700ms var(--ease-fluid),
    transform 700ms var(--ease-fluid);
}
```

Focus indication is responsiveness feedback — keyboard users tabbing a form
watch the halo crawl behind them. The 700ms release belongs to button
shadows (a settled DESIGN.md decision), not to focus.

## Target

```css
/* target */
.field-input {
  transition:
    border-color 180ms var(--ease-fluid),
    box-shadow 180ms var(--ease-fluid);
}
```

180ms sits inside the 150–250ms budget for small interactive elements, keeps
the house `--ease-fluid` curve, and drops `transform` (inputs never translate;
listing it only risks animating an unintended transform).

## Repo conventions to follow

- Easing token lives in `frontend/app/globals.css:34`:
  `--ease-fluid: cubic-bezier(0.32, 0.72, 0, 1);` — reuse it, do not invent a
  new curve.
- Chip-buttons (`frontend/app/globals.css:211-217`) are the exemplar for
  fast interactive feedback: `100ms ease-out` press, short durations.

## Steps

1. In `frontend/app/globals.css`, edit the `.field-input` `transition` block
   (lines 289-292) to the target above.
2. Confirm nothing else references `.field-input` transition timing (grep
   `field-input` under `frontend/` — only class usages should remain).

## Boundaries

- Do NOT touch `.btn-primary`/`.btn-secondary` 700ms releases — that
  asymmetry is a settled decision (DESIGN.md).
- Do NOT change colors, radii, halo shape, or the coarse-pointer 16px rule.
- Do NOT add new dependencies.
- If the rule has drifted since `80ca0de`, STOP and report.

## Verification

- **Mechanical**: from `frontend/`, `npm run build` green (CSS-only change;
  typecheck/lint unaffected but run them anyway).
- **Feel check**: tab through `/editor` inputs — the brass halo must feel
  attached to the keypress, not trailing. Toggle `prefers-reduced-motion`
  (Rendering panel): focus change still cross-fades, no travel (unchanged
  behavior, just faster).
- **Done when**: halo lands in ~180ms on keypress with the same curve and
  appearance as today.
