# 006 — Remove dead motion code: orphan CSS and unwired Bits

- **Status**: DONE (executed as outcome (a); typecheck + lint clean; nothing user-visible changed)
- **Commit**: 80ca0de
- **Severity**: LOW
- **Category**: Cohesion & tokens
- **Estimated scope**: deletions in ~2 CSS blocks + 3 unreferenced files (or 1 doc line)

## Problem

Two kinds of dead motion weight, both verified with zero references
repo-wide as of `80ca0de`:

1. Orphan scroll CSS in `frontend/app/globals.css:314-329`:

```css
/* frontend/app/globals.css:314-329 — current, nothing adds .is-visible */
.reveal {
  opacity: 0;
  transform: translateY(4rem);
  filter: blur(12px);
  transition:
    opacity 900ms var(--ease-fluid),
    transform 900ms var(--ease-fluid),
    filter 900ms var(--ease-fluid);
  will-change: transform, opacity;
}
.reveal.is-visible {
  opacity: 1;
  transform: translateY(0);
  filter: blur(0);
}
```

Scroll entries are driven by the Motion-based `Reveal` component
(`frontend/components/Reveal.tsx`); nothing ever adds `.is-visible`, so
this block (plus its now-misleading comment at line 314) can only confuse
the next author. Its reduced-motion companion
(`frontend/app/globals.css:367-371`) goes with it.

2. Unwired Bits: `frontend/components/bits/BlurText.tsx`,
   `frontend/components/bits/RotatingText.tsx`,
   `frontend/components/bits/Magnet.tsx` have **zero imports anywhere**
   under `frontend/`. They still cost: reviewer attention, lint surface
   (all three have needed lint repairs), and a false promise that the
   landing uses them.

## Target

Either (a) delete, or (b) keep exactly one line of direction. Default to
(a); switch to (b) only if the team plans to wire them within one release:

- (a) Delete the `.reveal`/`.is-visible` block + its comment (lines
  314-329), the `.reveal` reduced-motion override (lines 367-371), and the
  three unused `bits/` files.
- (b) Keep the files, add one comment at the top of
  `frontend/components/bits/` (e.g. in the first file alphabetically):
  `{/* Wiring candidate for <surface> — see plan 006; delete if unused by <date>. */}`

## Repo conventions to follow

- Deletion is the established hygiene here: no deprecation wrappers exist
  for dead styles in this codebase.
- If (b): the `DESIGN.md` "Known exceptions" section
  (`frontend/DESIGN.md:68-72`) is where deliberate-but-unused decisions are
  recorded — add the note there, not inline.

## Steps

1. Grep `frontend/` for `is-visible` and `components/bits` to reconfirm
   zero references at execution time. If any reference appeared since
   `80ca0de`, STOP and report (the finding is stale).
2. Apply (a) or (b) per the decision above.

## Boundaries

- Do NOT touch the `Reveal` component, `.orb-drift`, or any live style.
- Do NOT "wire up" the Bits as a drive-by — wiring is real design work
  with its own plan.
- Do NOT add new dependencies.
- If references exist that this audit missed, STOP and report.

## Verification

- **Mechanical**: from `frontend/`, `npm run typecheck`, `npm run lint`,
  `npm run build` — all green (deletions must not break imports).
- **Feel check**: none — nothing user-visible may change. Scroll the
  landing and confirm entries behave exactly as before.
- **Done when**: the grep in step 1 plus the deletions leave no orphan
  motion code, or a dated decision note exists.
