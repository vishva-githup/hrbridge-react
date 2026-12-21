# 007 — Gate builder card lift to fine pointers and add press feedback

- **Status**: DONE (executed; typecheck + lint clean; feel-check pending human)
- **Commit**: 80ca0de
- **Severity**: LOW
- **Category**: Physicality & origin
- **Estimated scope**: 1 file, 1 card class (~5 lines CSS or 1 class swap)

## Problem

Format cards lift on every `hover`, including touch taps where the hover
sticks until the next tap somewhere else.
`frontend/app/builder/page.tsx:175-179`:

```tsx
// frontend/app/builder/page.tsx:175-179 — current
<div
  key={format.id}
  className="card overflow-hidden p-0 text-left transition-transform hover:-translate-y-0.5"
  style={selected ? { outline: "3px solid var(--color-ink)", outlineOffset: 0 } : undefined}
>
```

Two gaps: the lift is ungated (touch gets a stuck raised card), and there is
no `:active` press state, unlike every button and chip in the app.

## Target

Gate the lift behind the same media query the buttons use, and add the
house press shrink. Pure-CSS option in `frontend/app/globals.css` next to
the button rules:

```css
/* target — new rule, placed after .btn-secondary:active */
@media (hover: hover) and (pointer: fine) {
  .format-card:hover {
    transform: translateY(-2px);
  }
}
.format-card:active {
  transform: translateY(0) scale(0.98);
  transition-duration: 100ms;
}
```

with the card div gaining the `format-card` class and dropping
`transition-transform hover:-translate-y-0.5`. Keep a `transition: transform
350ms var(--ease-fluid)` on `.format-card` so the release eases back like
buttons. Alternatively do it with Tailwind arbitrary variants inline —
either is acceptable, but do not mix both.

## Repo conventions to follow

- Exemplar: the hover gate at `frontend/app/globals.css:120-139`
  (`@media (hover: hover) and (pointer: fine)`) and press rule
  `transform: translateY(0) scale(0.98)` with 100ms `:active` duration
  (`frontend/app/globals.css:140-147`).
- `scale(0.95–0.98)` press subtlety per the audit playbook; `0.98` matches
  the buttons.

## Steps

1. Add the `.format-card` rule(s) to `frontend/app/globals.css` beside the
   button press rules.
2. In `frontend/app/builder/page.tsx:177`, swap
   `transition-transform hover:-translate-y-0.5` for `format-card` (keep
   `card overflow-hidden p-0 text-left`).

## Boundaries

- Do NOT change the selected outline, thumbnails, grid, or filter chips.
- Do NOT change markup beyond the one class swap.
- Do NOT add new dependencies.
- If the card markup has drifted since `80ca0de`, STOP and report.

## Verification

- **Mechanical**: from `frontend/`, `npm run typecheck`, `npm run lint`,
  `npm run build` — all green.
- **Feel check**: on desktop, hover a format card — 2px lift; press —
  instant 0.98 shrink, slow release. On a touch device (real hardware per
  repo rules, no UA sniffing), tap a card — no stuck raised state; the
  selected outline is the only persistent change.
- **Done when**: lift is hover-gated, press shrinks, release eases.
