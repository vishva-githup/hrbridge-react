# 001 — Render the score gauge number from the motion value, not React state

- **Status**: DONE (executed; typecheck + lint clean; feel-check pending human)
- **Commit**: 80ca0de
- **Severity**: MEDIUM
- **Category**: Performance
- **Estimated scope**: 1 file, ~15 lines

## Problem

`Gauge` in `frontend/app/score/page.tsx:16-28` subscribes to the spring and calls
`setDisplay` on **every animation frame**, re-rendering the whole gauge subtree
(including 40 tick spans at `frontend/app/score/page.tsx:61-77`) for ~0.9s —
right on the verdict beat, the most emotional moment of the page:

```tsx
// frontend/app/score/page.tsx:21-28 — current
const sprung = useSpring(score, { bounce: 0, duration: 0.9 });
useEffect(() => {
  sprung.set(score);
}, [score, sprung]);
const dash = useTransform(sprung, (v) => `${(v / 100) * 326.7} 326.7`);
const [display, setDisplay] = useState(score);
useEffect(() => sprung.on("change", (v) => setDisplay(Math.round(v))), [sprung]);
const shown = reduceMotion ? score : display;
```

`shown` then drives both the big number (`{shown}`, line 58) and all 40 ticks
(`lit`, line 63). On low-end phones this is real jank risk during first paint
of the verdict.

## Target

The number renders from the motion value with no React re-render. End state:

```tsx
const rounded = useTransform(sprung, (v) => String(Math.round(v)));
// ...
<motion.span className="... tabular-nums">{rounded}</motion.span>
```

Ticks keep following the animation (they already should — progressive
light-up is good feedback), but via a motion value, not state. Hard requirement:
**zero `setState` calls per frame**; `useState`/`useEffect` for `display` gone.

## Repo conventions to follow

- `DimBar` in the same file (`frontend/app/score/page.tsx:82-104`) is the
  exemplar: `useSpring` → `useTransform` → motion value passed straight into
  `style`, no state subscription.
- Reduced-motion branch stays: plain `{score}` with no spring
  (`frontend/app/score/page.tsx:33-43` pattern).
- Springs stay critically damped: `{ bounce: 0, duration: 0.9 }` — do not
  retune the spring itself.

## Steps

1. In `frontend/app/score/page.tsx`, delete the `display`/`setDisplay` state
   and its subscription effect (lines 24-26). Add
   `const rounded = useTransform(sprung, (v) => String(Math.round(v)));`
   next to `dash` (line 23).
2. Replace the number span (line 58)
   `<span className="... text-4xl font-bold tabular-nums">{shown}</span>`
   with `<motion.span className="<same classes>">{rounded}</motion.span>`.
   In the `reduceMotion` branch render plain `{score}` as today.
3. Replace the per-tick `lit` computation (line 63,
   `i / ticks.length <= shown / 100`) so it no longer depends on React state.
   Simplest within scope: keep ticks static at the final value
   (`i / ticks.length <= score / 100`) — they are decorative, and the
   sweeping number already carries the animation. Do NOT add 40 animated
   tick motion values.
4. Remove the now-unused `useState` import if nothing else in the file uses
   it (check: `result`, `tailor`, `parser`, `error`, `loading`, `input` still
   use it — so keep the import).

## Boundaries

- Do NOT touch `DimBar`, the SVG ring, verdict copy, or anything else on the
  score page.
- Do NOT change markup/classes — motion wiring only (plus the one
  `motion.span` swap in step 2).
- Do NOT add new dependencies.
- If the code at the cited lines has drifted since `80ca0de`, STOP and report
  instead of improvising.

## Verification

- **Mechanical**: from `frontend/`, `npm run typecheck`, `npm run lint`,
  `npm run build` — all green.
- **Feel check**: load `/score` with a resume + JD, watch the gauge: number
  sweeps 0→score over ~0.9s exactly as before; ticks sit at the final value.
  In React DevTools profiler, record the sweep: `Gauge` must not re-render
  per frame (before: ~50+ renders; after: 1–2).
- **Done when**: no `on("change")` + `setState` remains in `Gauge`, and the
  sweep looks identical to today.
