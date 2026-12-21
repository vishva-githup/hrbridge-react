# 004 — Drop the blur from scroll reveals, keep travel + fade

- **Status**: DONE (executed; typecheck + lint clean; feel-check pending human)
- **Commit**: 80ca0de
- **Severity**: MEDIUM
- **Category**: Performance
- **Estimated scope**: 1 file (+ 1 doc line), ~6 lines

## Problem

Every landing scroll entry animates a 12px Gaussian blur through a 0.7s
spring. `frontend/components/Reveal.tsx:38-48`:

```tsx
// frontend/components/Reveal.tsx:38-48 — current
return (
  <motion.div
    className={className}
    initial={{ opacity: 0, y: 64, filter: "blur(12px)" }}
    whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
    viewport={{ once: true, margin: "0px 0px -8% 0px" }}
    transition={{ type: "spring", bounce: 0, duration: 0.7, delay: delay / 1000 }}
  >
    {children}
  </motion.div>
);
```

This contradicts the committed rule in `frontend/DESIGN.md:64` — "blur
confined to fixed nav/overlay" — and filter animation is the most expensive
property here after layout: the hero mounts 4 stacked `Reveal`s
(`frontend/app/page.tsx:160,206,219,232`), so first paint on mid phones can
jank exactly when the brand impression lands. 12px is under the 20px cap,
but ×4 concurrent spring-driven blurs is the problem, not one blur.

## Target

```tsx
// target
initial={{ opacity: 0, y: 64 }}
whileInView={{ opacity: 1, y: 0 }}
```

Spring, viewport, delay, and the reduced-motion crossfade branch
(lines 22-36) stay exactly as they are. Travel shrinks nothing; the entry
keeps its choreography minus the filter.

## Repo conventions to follow

- Critically-damped house spring (`bounce: 0`) is untouched — only the
  animated properties change.
- Reduced-motion branch (`frontend/components/Reveal.tsx:22-36`, 200ms
  opacity-only) is the exemplar for "comprehension without movement" and
  stays.
- After the code change, update `frontend/DESIGN.md:45` (`.reveal` line)
  which currently documents "translate-y + blur": change to "translate-y +
  fade". One line, so the doc stops contradicting the code.

## Steps

1. In `frontend/components/Reveal.tsx`, remove `filter: "blur(12px)"` from
   `initial` and `filter: "blur(0px)"` from `whileInView` (lines 41-42).
2. In `frontend/DESIGN.md:45`, change `(translate-y + blur, custom
   cubic-bezier)` to `(translate-y + fade, custom cubic-bezier)`.

## Boundaries

- Do NOT retune the spring, delay prop, viewport margin, or `y: 64` travel.
- Do NOT touch the reduced-motion branch or overlay/menu blurs (those are
  the sanctioned blur uses).
- Do NOT add new dependencies.
- If `Reveal.tsx` has drifted since `80ca0de`, STOP and report.

## Verification

- **Mechanical**: from `frontend/`, `npm run typecheck`, `npm run lint`,
  `npm run build` — all green.
- **Feel check**: scroll the landing slowly — cards still rise-and-fade in
  sequence with identical timing; only the soft-focus dissolve is gone. In
  DevTools Animations panel at 10% playback, confirm no `filter`
  interpolation on `.Reveal` divs. On a mid-tier phone (or 4× CPU throttle),
  hero entries must not drop frames.
- **Done when**: no `filter`/`blur` remains in the non-reduced-motion path
  and the doc matches the code.
