# 005 — Move dashboard list motion onto the house spring

- **Status**: DONE (executed; typecheck + lint clean; feel-check pending human)
- **Commit**: 80ca0de
- **Severity**: LOW
- **Category**: Cohesion & tokens
- **Estimated scope**: 1 file, 3 transitions

## Problem

Dashboard cards and the empty state use one-off `duration + easeOut`
transitions while the rest of the app runs on the critically-damped house
spring (`bounce: 0, duration: ~0.35`). Three sites in
`frontend/app/dashboard/page.tsx`:

```tsx
// frontend/app/dashboard/page.tsx:208 — current (server cards)
transition={reduceMotion ? { duration: 0.15 } : { duration: 0.2, ease: "easeOut" }}
// frontend/app/dashboard/page.tsx:257 — current (empty state)
transition={reduceMotion ? { duration: 0.15 } : { duration: 0.3, ease: "easeOut" }}
// frontend/app/dashboard/page.tsx:276 — current (local cards)
transition={reduceMotion ? { duration: 0.15 } : { duration: 0.2, ease: "easeOut" }}
```

Same app, two motion dialects for the same enter (opacity + 8px rise). The
`easeOut` string is also the weak built-in curve, not the authored one.

## Target

A shared spring constant at the top of the dashboard file, mirroring the
house pattern:

```tsx
// target — add near imports
const UI_SPRING = { type: "spring", bounce: 0, duration: 0.35 } as const;
```

and at all three sites:

```tsx
// target — each transition prop
transition={reduceMotion ? { duration: 0.15 } : UI_SPRING}
```

Reduced-motion branches stay untouched.

## Repo conventions to follow

- Exemplar: `const UI_SPRING = { type: "spring", bounce: 0, duration: 0.35 } as const;`
  (`frontend/components/StepperHeader.tsx:11`, duplicated at
  `frontend/app/editor/page.tsx:42`). Imitate the name and shape exactly so
  a future consolidation grep finds all three.
- Enter/exit values (`initial`/`animate`/`exit`) do not change — spring
  retargets from the live value, so interruptibility is preserved.

## Steps

1. Add the `UI_SPRING` const to `frontend/app/dashboard/page.tsx` next to
   the other module consts (follow the StepperHeader placement: after
   imports, before the component).
2. Replace the three `transition` props (lines 208, 257, 276) with the
   target form.

## Boundaries

- Do NOT change enter/exit values, durations of anything else, stagger, or
  layout.
- Do NOT consolidate the three `UI_SPRING` copies into a shared module —
  that is a separate decision, out of scope.
- Do NOT add new dependencies.
- If the lines have drifted since `80ca0de`, STOP and report.

## Verification

- **Mechanical**: from `frontend/`, `npm run typecheck`, `npm run lint`,
  `npm run build` — all green.
- **Feel check**: delete/filter dashboard docs — cards enter with the same
  rise-and-fade but the settle matches menus/overlays app-wide (compare
  against the StepperHeader "More" menu). Spam the search filter: entries
  must blend, never restart from zero.
- **Done when**: no `easeOut` string remains in the dashboard file.
