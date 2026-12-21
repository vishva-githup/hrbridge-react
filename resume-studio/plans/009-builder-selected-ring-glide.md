# 009 — Glide the builder's selected ring between format cards

- **Status**: DONE (executed; typecheck + lint clean; feel-check pending human)
- **Commit**: 80ca0de
- **Severity**: LOW
- **Category**: Missed opportunity (spatial connection)
- **Estimated scope**: 1 file, ~10 lines

## Problem

The format gallery is a 36-option radiogroup; the "selected" outline
teleports. `frontend/app/builder/page.tsx:175-179`:

```tsx
// frontend/app/builder/page.tsx:175-179 — current
<div
  key={format.id}
  className="card overflow-hidden p-0 text-left transition-transform hover:-translate-y-0.5"
  style={selected ? { outline: "3px solid var(--color-ink)", outlineOffset: 0 } : undefined}
>
```

Tapping card B after card A snaps the 3px ring with no explanation of
where "selected" went. A traveling ring turns 36 static options into one
connected surface. (Coordinate with plan 007 — both touch this div; run
007 first, then apply this on top.)

## Target

A shared-element ring via Motion `layoutId`, rendered only under the
selected card:

```tsx
// target — inside the selected card's button, after existing content
{selected ? (
  <motion.span
    layoutId="format-selected-ring"
    className="pointer-events-none absolute inset-0 rounded-[2rem]"
    style={{ outline: "3px solid var(--color-ink)", outlineOffset: 0 }}
    transition={{ type: "spring", bounce: 0, duration: 0.35 }}
  />
) : null}
```

Requirements: parent card gets `relative` (check current positioning —
add it if absent); the inline `style` outline on the div is removed (the
ring element carries it); spring matches the house (`bounce: 0, duration:
0.35`); `useReducedMotion` → render the ring with no `layoutId` (instant
swap, i.e. today's behavior).

## Repo conventions to follow

- House spring exemplar: `UI_SPRING` in
  `frontend/components/StepperHeader.tsx:11`.
- Trigger-anchored motion precedent: editor "More" menu scales from
  `transformOrigin: "top right"` (`frontend/app/editor/page.tsx:498-502`).
- Reduced-motion handling: instant/no-travel branch, as in every
  `reduceMotion ? … : …` site.

## Steps

1. (After 007.) In `frontend/app/builder/page.tsx`, remove the outline
   from the card div's `style`, ensure the card (or its button) is
   `relative`, and add the conditional `motion.span` ring above.
2. Thread `useReducedMotion` into this component (check whether it already
   exists in the file — reuse if so) and branch the ring: reduced motion
   renders a plain span with no `layoutId`.

## Boundaries

- Do NOT change card size, thumbnails, grid, filters, or selection logic —
  `setFormatId` stays exactly as-is.
- Do NOT animate anything else on the cards.
- Do NOT add new dependencies (`motion` is already imported? verify — if
  not, import from `motion/react` like the editor does).
- If the card markup has drifted since `80ca0de`, STOP and report.

## Verification

- **Mechanical**: from `frontend/`, `npm run typecheck`, `npm run lint`,
  `npm run build` — all green.
- **Feel check**: click card A, then card Z across the grid — the ring
  visibly travels between them in ~0.35s with no overshoot. Rapid
  A→B→C clicks blend mid-flight, never jump. With reduced motion: instant
  swap, identical to today.
- **Done when**: selection travel is visible and interruptible, reduced
  motion unchanged.
