# 012 — Remove the dead noscript fallback, fix stale doc references

- **Status**: DONE (executed; typecheck + lint + build clean; zero live .reveal references)
- **Commit**: 80ca0de
- **Severity**: LOW
- **Category**: Cohesion & tokens (follow-up to 006)
- **Estimated scope**: 2 files, 3 lines

## Problem

Plan 006 deleted the orphan `.reveal` CSS. Three references to the deleted
class remain, all dead but misleading:

```css
/* frontend/app/layout.tsx:36-38 — current: targets a class nothing emits */
<noscript>
  <style>{`.reveal{opacity:1 !important;transform:none !important;filter:none !important;}`}</style>
</noscript>
```

```md
<!-- frontend/DESIGN.md:45 — current -->
- `.reveal`: IO-driven entry (translate-y + fade, custom cubic-bezier).
<!-- frontend/DESIGN.md:66 — current (tail of the sentence) -->
... `<noscript>` forces `.reveal` visible.
```

The `Reveal` component (`frontend/components/Reveal.tsx`) never emitted
`class="reveal"`, so the noscript block never fired — removing it changes
no-JS behavior by exactly zero (it is as broken/working as today, which is
unchanged). Leaving it invites a future author to believe a fallback
exists.

## Target

- `layout.tsx`: delete the `<noscript>` block (lines 36-38) entirely.
- `DESIGN.md:45`: `` `.reveal`: IO-driven entry ... `` → `` `Reveal`
  (Motion component): IO-driven entry ... `` — same parenthetical, new
  subject.
- `DESIGN.md:66`: drop the `` `<noscript>` forces `.reveal` visible. ``
  clause (keep the `prefers-contrast` sentence intact).

## Repo conventions to follow

- DESIGN.md documents components, not classes, elsewhere (`.btn-primary`
  entries describe the class because the class exists; `Reveal` is a
  component — name it as one).
- Deletion hygiene per plan 006: no deprecation wrappers for dead code.

## Steps

1. In `frontend/app/layout.tsx`, remove lines 36-38 (`<noscript>` block).
2. In `frontend/DESIGN.md`, apply the two line edits above.

## Boundaries

- Do NOT build a working no-JS fallback — that is real accessibility
  work with its own plan, explicitly out of scope.
- Do NOT touch `Reveal.tsx`, `globals.css`, or anything else.
- Do NOT add new dependencies.
- If the lines have drifted since `80ca0de`, STOP and report.

## Verification

- **Mechanical**: from `frontend/`, `npm run typecheck`, `npm run lint`,
  `npm run build` — all green.
- **Feel check**: none — zero behavior change by construction. Grep
  `frontend/` for `.reveal`/`is-visible`: only historical mentions (if
  any) may remain, no live selectors.
- **Done when**: the grep shows no live `.reveal` references and the doc
  names the component.
