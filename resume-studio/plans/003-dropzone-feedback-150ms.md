# 003 — Make the upload dropzone track the pointer in ~150ms

- **Status**: DONE (executed; typecheck + lint clean; feel-check pending human)
- **Commit**: 80ca0de
- **Severity**: MEDIUM
- **Category**: Easing & duration
- **Estimated scope**: 1 file, 1 inline style

## Problem

The landing-page dropzone highlight lags the drag by nearly a second.
`frontend/app/page.tsx:269-273`:

```tsx
// frontend/app/page.tsx:269-273 — current
style={{
  borderColor: dragOver ? "var(--color-ink)" : "var(--color-line)",
  background: dragOver ? "rgb(168 106 31 / 0.07)" : "transparent",
  transition: "border-color 700ms cubic-bezier(0.32,0.72,0,1), background-color 700ms cubic-bezier(0.32,0.72,0,1)",
}}
```

Drag-over feedback is pointer-linked — it must answer in ~100–150ms or the
zone feels disconnected from the file being held over it. 700ms also
hand-writes the house curve instead of using the token.

## Target

```tsx
// target — same style object, transition line only
transition: "border-color 150ms var(--ease-fluid), background-color 150ms var(--ease-fluid)",
```

Same colors, same curve family, ~5× faster. `var(--ease-fluid)` resolves
because this is page CSS under `globals.css` scope.

## Repo conventions to follow

- Token: `--ease-fluid: cubic-bezier(0.32, 0.72, 0, 1);`
  (`frontend/app/globals.css:34`). The banner pattern
  (`frontend/app/globals.css:226-229`, 220ms rise-and-fade) is the exemplar
  for fast state-change feedback.

## Steps

1. In `frontend/app/page.tsx`, replace the `transition` string in the
   dropzone label's `style` (line 272) with the target above. Nothing else
   in the object changes.

## Boundaries

- Do NOT touch drag handlers, file intake, colors, or layout.
- Do NOT extract to a CSS class — stay inline, one line.
- Do NOT add new dependencies.
- If the style object has drifted since `80ca0de`, STOP and report.

## Verification

- **Mechanical**: from `frontend/`, `npm run typecheck`, `npm run lint`,
  `npm run build` — all green.
- **Feel check**: drag a file over the landing dropzone — the border/ink
  wash must snap on/off with the pointer, no trailing glow after drag-leave.
  Confirm the non-drag resting appearance is pixel-identical.
- **Done when**: highlight tracks the pointer with no perceptible lag.
