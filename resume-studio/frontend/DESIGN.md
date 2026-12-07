# HRBridge Resume Studio — frontend DESIGN.md

Committed visual world: **soft glass over cool paper.** Cool paper
(#F0F5FA) with a faint blue/marigold mesh, HRBridge blue (#046bd2) pill
actions, slate ink, frosted 20px cards, 16px fields. Archivo Black
(display) + Inter (body), both self-hosted at build time by `next/font` —
the browser never makes a Google Fonts request.

## Tokens (`app/globals.css` @theme)

| Token | Value | Use |
|---|---|---|
| `--color-pine` | `#046bd2` | Primary actions, links, focus rings, matched chips |
| `--color-pine-deep` | `#045cb4` | Hover / pressed primary |
| `--color-ink` | `#1e293b` | Headings and body text |
| `--color-ink-soft` | `#334155` | Secondary emphasis |
| `--color-muted` | `#475569` | Captions and metadata — minimum 4.5:1 on paper |
| `--color-paper` | `#F0F5FA` | App background |
| `--color-paper-deep` | `#E4EAF1` | Unselected chips, skeleton fills, quiet bands |
| `--color-card` | `#ffffff` | Card surfaces |
| `--color-line` | `#D1D5DB` | Hairlines, borders, progress tracks |
| `--color-ember` / `--ember-deep` | `#DC2626` / `#991B1B` | Errors and destructive actions (the name is legacy) |
| `--color-marigold` / `--marigold-deep` | `#f59e0b` / `#b45309` | Badges, fits, highlights — ink text on marigold fills |
| `--color-rose` / `--rose-deep` | `#c2255c` / `#9d174d` | Community votes and social accents only |

Legacy variable names (`--color-pine` now means blue, `--color-ember` now
means red) are kept so component code does not churn — do not "fix" the
names without a decision.

## Type

- Display: Archivo Black (`--font-display`), single weight, -0.02em
  tracking for headlines. No italics in UI.
- Body/UI: Inter (`--font-sans`).
- Tabular numerals where numbers compare (`tabular-nums`).
- Both fonts load via `next/font` at build time — self-hosted, swapped in.

## Components

- `.card`: 20px frosted glass — translucent white over the paper mesh,
  blur + saturate, 1px `--color-line` edge, inner top-light. Never remove
  the border; never add a second one. Prints flat white, no blur.
- `.btn-primary`: blue pill, white text, light-catching sheen sweep on
  hover (fine pointers only), nested `.btn-orb` icon circle (never a naked
  arrow), press physics (350ms transform, 700ms shadow). `.btn-secondary`:
  white pill, blue hairline enclosure, same press.
- `.eyebrow`: small uppercase label above major H1/H2s. This world keeps
  eyebrows; do not strip them.
- `.field-input`: white, 16px radius, 1px line stroke, blue focus ring.
  Coarse pointers get 16px so iOS never zooms the page.
- `.chip`: pill meta label. Red tint is reserved for missing/urgent,
  marigold for notable, line-bordered white for neutral.
- `.shiny-text` / `.shiny-light`: slow sheen sweep for the one display
  line per view (React Bits Shiny Text); static under reduced motion.
- `.menu-hover`: 12px soft round (pills belong to buttons, not menus).
- Segmented controls (editor tabs): the active pill is a shared
  `layoutId` thumb that glides between options on the house spring.
- Section visibility is a vertical checkbox list, not chips — independent
  choices read as a list.
- `Reveal` (Motion component): IO-driven entry (translate-y + fade, custom
  cubic-bezier). Marketing/proof elements only — never wrap functional
  forms or sticky CTAs.
- `.grain`: fixed film-grain overlay, pointer-events-none, hidden in print.
- `.editor-full`: full-bleed breakout for the editor — the sidebar starts
  at the page edge, the preview takes the rest.
- Header: floating island (detached, hairline ring). Mobile gets a
  hamburger + full overlay with staggered links. Desktop nav is locked to
  Logo · My resumes · Jobs · Interview · Stories · Tracker + account menu.

## Motion

One authored cubic-bezier (`--ease-fluid: cubic-bezier(0.32,0.72,0,1)`).
Press answers in 100ms (`:active` shortens the transition); release eases
back over 700ms. Menus, sheets, and overlays run on critically-damped
springs (Motion, `bounce: 0`, `duration ~0.35`) that re-target from the
live value — enter and exit mirror each other. Score/gauge values ride
`useSpring` so re-scores blend instead of restarting. Banner alerts enter
via `@starting-style` (opacity + 6px rise, 220ms, no JS); native
`<details>` accordions bridge with grid-rows. Chip-buttons press at
`scale(0.98)` / 100–160ms given their frequency. Transform/opacity only;
blur confined to fixed nav/overlay; `prefers-reduced-motion` cross-fades
(200ms, no travel); `prefers-reduced-transparency` frosts chrome;
`prefers-contrast: more` goes near-solid.

## Rules that hold everywhere

- Hover states are gated to fine pointers (`@media (hover: hover) and
  (pointer: fine)`); touch gets `:active` only, so a tap never leaves a
  stuck hover behind.
- Interactive targets are at least 44px tall.
- Real `<form>` elements everywhere — Enter submits.
- No violet, indigo, or AI-gradient purple anywhere.
- No em dashes in UI copy — commas, colons, and periods do the work.
- Sample data is labeled as sample and never counts as progress or as the
  user's identity.
- Numbers that move count up (React Bits CountUp, ease-out, instant under
  reduced motion); they never jump.

## Known exceptions (do not "fix" without a decision)

- Score/ATS status colors stay semantic (green/amber/red), not brand blue.
- Resume preview HTML/DOCX keep their own print-safe palette.
- `--color-pine*` / `--color-ember*` names are legacy; they mean blue / red.
