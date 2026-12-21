# 010 — Bridge the copilot result teleport with the notice-enter pattern

- **Status**: DONE (executed as outcome (b); typecheck + lint clean; feel-check pending human)
- **Commit**: 80ca0de
- **Severity**: LOW
- **Category**: Missed opportunity (state-change teleport)
- **Estimated scope**: 1–2 files, ~5 lines

## Problem

After "Thinking…", the copilot result block pops into layout instantly,
shoving everything below it. `frontend/components/AiCopilot.tsx:97-127`:

```tsx
// frontend/components/AiCopilot.tsx:97-127 — current (abbreviated)
{result ? (
  <div className="mt-3 space-y-2 text-sm">
    <p className="text-xs text-neutral-500">…</p>
    …
  </div>
) : null}
```

The repo already solved this exact seam for banners: the `notice-enter`
rise-and-fade (`frontend/app/globals.css:222-236`, 220ms, `@starting-style`,
no JS). The copilot result is the same shape — conditionally mounted
content that shoves layout — but never got the treatment.

## Target

```tsx
// target — one class added
{result ? (
  <div className="notice-enter mt-3 space-y-2 text-sm">
```

with zero CSS changes: `.notice-enter` needs `[role="status"]` or
`[role="alert"]` context per the current selectors
(`frontend/app/globals.css:222-223`). So either (a) extend the CSS
selector list to include a plain `.notice-enter` class, or (b) add
`role="status"` to the result div. Prefer (b) — it also announces the
result to screen readers — but verify it causes no double-announcement
with existing live regions on the editor page before committing.

## Repo conventions to follow

- Exemplar: banner entrances, `frontend/app/globals.css:222-236` —
  opacity + 6px rise, 220ms `var(--ease-fluid)`, `@starting-style` entry,
  no JS.
- If (a): keep the 220ms/6px values exactly; do not invent a variant.

## Steps

1. Apply (b): add `role="status"` + `notice-enter` class to the result div
   (`frontend/components/AiCopilot.tsx:98`). Check the editor page for
   competing live regions; if double-announcement is plausible, fall back
   to (a): extend the globals.css selector to `.notice-enter` standalone.
2. Confirm the "Thinking…"→result swap now rises-and-fades once, and
   re-runs (Ask → new result) re-trigger the entrance each time a new
   `result` mounts.

## Boundaries

- Do NOT restyle the result content, change its structure, or touch task
  chips/textarea.
- Do NOT add new dependencies.
- If the result block has drifted since `80ca0de`, STOP and report.

## Verification

- **Mechanical**: from `frontend/`, `npm run typecheck`, `npm run lint`,
  `npm run build` — all green.
- **Feel check**: click "Ask copilot" — the result rises 6px and fades in
  over ~220ms instead of popping. Ask twice in a row — the entrance
  replays per answer. Screen reader: result announced once (b) or
  unchanged (a).
- **Done when**: no layout pop on result arrival, timing matches banners.
