# 011 — Pop the community vote count on upvote

- **Status**: DONE (executed; typecheck + lint + build clean; feel-check pending human)
- **Commit**: 80ca0de
- **Severity**: LOW
- **Category**: Missed opportunity (feedback on action)
- **Estimated scope**: 1 file, ~10 lines

## Problem

Upvoting a hiring story gives no kinetic acknowledgment — the count snaps
`n → n+1` inside a static chip. `frontend/app/community/page.tsx` upvote
path:

```tsx
// frontend/app/community/page.tsx — current (upvote handler)
const res = await api.community.upvote(id);
if (!res.duplicate) {
  setPosts((current) => current.map((p) => (p.id === id ? { ...p, votes: p.votes + 1 } : p)));
}
```

rendered by a plain chip:

```tsx
// frontend/app/community/page.tsx — current (count display)
{post.votes > 0 ? <span className="chip border border-[var(--color-line)] bg-white">♥ {post.votes}</span> : null}
```

First-time voters get no feel-confirmation their tap landed (the button
label never changes either).

## Target

Key the count chip by value so a fresh mount replays the house micro
entrance on every increment:

```tsx
// target
{post.votes > 0 ? (
  <motion.span
    key={post.votes}
    className="chip border border-[var(--color-line)] bg-white"
    initial={{ opacity: 0, scale: 0.9 }}
    animate={{ opacity: 1, scale: 1 }}
    transition={{ type: "spring", bounce: 0, duration: 0.35 }}
  >
    ♥ {post.votes}
  </motion.span>
) : null}
```

`motion` import from `motion/react` (check the file — add following the
editor/StepperHeader import shape). Reduced motion: `useReducedMotion`
branch rendering the plain span (today's behavior, instant swap).

## Repo conventions to follow

- House spring (`bounce: 0, duration: 0.35`) and reduced-motion
  instant-swap branching, per `frontend/components/StepperHeader.tsx:11`
  and every `reduceMotion ? { duration: 0.15 } : …` site.
- `scale(0.9–0.97) + opacity` entry per the physicality rules — never
  `scale(0)`.

## Steps

1. In `frontend/app/community/page.tsx`, swap the vote chip for the keyed
   `motion.span` above; add the `motion`/`useReducedMotion` imports.
2. Add the reduced-motion branch (plain span, no key animation).

## Boundaries

- Do NOT change upvote logic, auth handling, button labels, or card
  layout.
- Do NOT animate the whole card — the count chip only.
- Do NOT add new dependencies.
- If the vote UI has drifted since `80ca0de`, STOP and report.

## Verification

- **Mechanical**: from `frontend/`, `npm run typecheck`, `npm run lint`,
  `npm run build` — all green.
- **Feel check**: upvote a story — the count pops (scale 0.9→1,
  ~0.35s, no overshoot). Upvote again (duplicate) — no pop, correctly.
  Reduced motion: instant number swap.
- **Done when**: each accepted vote visibly acknowledges; duplicates stay
  still.
