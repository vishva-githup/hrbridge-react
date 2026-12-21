# 008 — Decide the fate of ungated color-only hovers

- **Status**: DONE (executed as outcome (a); typecheck + lint clean; feel-check pending human)
- **Commit**: 80ca0de (+ uncommitted menus in StepperHeader/editor)
- **Severity**: LOW
- **Category**: Accessibility
- **Estimated scope**: 2–3 files, class-only edits (or a 1-line decision)

## Problem

Several menu affordances use ungated `hover:bg-black/5` (plus one
`hover:text-*`). On touch, the highlight sticks after the tap until the
user taps elsewhere. Sites:

```tsx
// frontend/components/StepperHeader.tsx:199 — current
className="block rounded-xl px-3 py-2 text-sm font-semibold transition-colors hover:bg-black/5"
// frontend/components/StepperHeader.tsx:217 — current
className="block rounded-xl px-3 py-2 text-sm font-semibold text-[var(--color-muted)] transition-colors hover:bg-black/5 hover:text-[var(--color-ink)]"
// frontend/app/editor/page.tsx:516,532 — current (same pattern in the "More" menu)
className="block w-full rounded-xl px-3 py-2 text-left text-sm font-semibold transition-colors hover:bg-black/5"
```

Color-only, 5% black — genuinely minor. This plan exists so the decision
is recorded, not because the symptom is severe. Two acceptable outcomes.

## Target

Outcome A (gate them): scope each hover under the fine-pointer query. The
cheapest repo-consistent way is a shared utility in
`frontend/app/globals.css`:

```css
/* target — only if Outcome A */
@media (hover: hover) and (pointer: fine) {
  .menu-hover:hover {
    background: rgb(0 0 0 / 0.05);
  }
}
```

then swap `hover:bg-black/5` → `menu-hover` at the four sites (keeping
`hover:text-[var(--color-ink)]` at line 217 as-is or gating it the same
way — pick one, be consistent).

Outcome B (accept): leave the classes, and append one line to the Motion
section of `frontend/DESIGN.md` recording that color-only touch-stuck
hovers are accepted as harmless. No code change.

## Repo conventions to follow

- Exemplar for gating: `frontend/app/globals.css:120-139` (buttons gate
  lift/background behind `(hover: hover) and (pointer: fine)`).
- Exemplar for accepting: `frontend/DESIGN.md:68-72` "Known exceptions".

## Steps

1. Pick Outcome A or B (A if menus feel sticky on the team's test phones,
   B otherwise — one sentence of rationale in the PR/summary).
2. Apply: the class swaps (A), or the one DESIGN.md line (B).

## Boundaries

- Do NOT restyle menus, change padding/typography, or touch `:active`
  states.
- Do NOT add new dependencies.
- If the menu markup has drifted since `80ca0de`, STOP and report.

## Verification

- **Mechanical**: from `frontend/`, `npm run typecheck`, `npm run lint`,
  `npm run build` — all green.
- **Feel check** (Outcome A): on a real touch device, tap a menu item —
  no lingering highlight after the menu closes. On desktop, hovers behave
  exactly as today.
- **Done when**: either gated hovers or a recorded accept decision — no
  unexamined third state.
