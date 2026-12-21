# Design System: HRBridge Resume Studio (Google Stitch Edition)

> Single source of truth for prompting Stitch to generate new HRBridge screens.
> The production app's engineering contract lives in `DESIGN.md` and
> `frontend/DESIGN.md`; this file translates the same world into Stitch's
> semantic design language. Where the two disagree on taste rules, this file
> wins for generated screens.

## 1. Visual Theme & Atmosphere

A calm, confident cockpit for job-seekers: gallery-airy marketing moments over a balanced daily-driver studio. Density 6 (balanced working app, never a dense trading cockpit), Variance 4 (structured bento grids with one asymmetric editorial surface — the landing hero — and deliberate full-bleed editor), Motion 5 (fluid spring motion, never cinematic, never static). The mood is a well-lit studio desk: cool paper, one confident blue, glass surfaces that feel machined, and numbers that count up like instruments settling. Trust is the aesthetic — nothing glows, nothing shouts, every pixel earns its place.

## 2. Color Palette & Roles

- **Cool Paper** (#F0F5FA) — Primary background surface, with a faint blue/marigold mesh glow behind glass surfaces
- **Pure Surface** (#FFFFFF) — Card and container fill, always frosted over paper (glass, never flat)
- **Slate Ink** (#1E293B) — Primary text, headings, body copy
- **Muted Slate** (#475569) — Secondary text, descriptions, metadata, placeholders
- **Whisper Border** (rgba(209, 213, 219, 1) / #D1D5DB) — Card borders, 1px structural hairlines, dividers
- **Bridge Blue** (#2E7CD0) — THE single accent. CTAs, active states, focus rings, links, matched-skill fills. Saturation ~64%, calm, never neon
- **Pine Deep** (#045CB4) — Accent hover/pressed state only
- **Pine Marigold** (#F59E0B, deep text #B45309) — Badges, fits, highlights on light fills only (ink text on marigold, never white text)
- **Signal Red** (#DC2626, deep #991B1B) — Errors and destructive actions ONLY, never decoration
- **Score Semantic** (green #15803D / amber #B45309 / red #DC2626) — ATS score bands only, never brand elements

Banned: pure black (#000000 — use Slate Ink), AI purple/blue neon anything, violet/indigo gradients, outer-glow shadows, warm/cool gray fluctuation (one cool slate family throughout).

## 3. Typography Rules

- **Display:** Archivo Black — single-weight grotesque, tight tracking (-0.02em), used once per viewport as the loudest element (hero H1, section H2s). Never body copy, never UI labels.
- **Body:** Satoshi — relaxed leading (1.6), 65ch max measure, quiet grotesque for prose, descriptions, card copy. (Note: production app ships Inter; generated screens use Satoshi for character.)
- **Mono:** JetBrains Mono — ALL scores, percentages, counts, verdict numbers, tabular data. Any number the user compares must be monospace.
- **Scale:** Display clamp(2rem, 5vw, 4rem) tight leading; H2 1.5–2.25rem; card titles semibold 1–1.125rem; body 0.875–1rem; micro-labels uppercase 0.625–0.75rem with +0.2em tracking.
- **Banned:** Inter in generated screens; generic serif fonts (Times New Roman, Georgia, Garamond, Palatino) everywhere; system-font fallbacks as a design choice; italics in UI.

## 4. Component Stylings

- **Buttons:** Full pills (999px radius), semibold. Primary: Bridge Blue fill, white text, nested circular icon chip (never a naked arrow glyph), subtle light-catching sheen sweeping across on hover (fine pointers only). Press answers instantly (scale 0.98 over 100ms), releases slowly. Secondary: white pill, 2px blue hairline. Destructive: red-tinted text buttons, never red fills except errors. Minimum 44px height everywhere.
- **Cards:** Frosted glass — white at ~80% over paper, backdrop blur + saturate, 1px Whisper Border, 20px radius, soft slate-tinted lift shadow plus inner top highlight. Used when elevation communicates hierarchy (tiles, dialogs, previews). Flat white reserved for print-safe surfaces.
- **Inputs:** 16px radius, white fill, 1px hairline, label ABOVE the field (semibold micro-label), hint text optional beneath, error text below in Signal Red with problem + recovery wording. Focus ring in Bridge Blue with halo, no layout shift. Textareas and combobox dropdowns share the same radius and border language.
- **Segmented controls / tab pills:** container is a hairline pill with padding; the active option carries a shared gliding pill behind it (spring-animated), never a hard color snap.
- **Combo dropdowns:** 16px white panel, shadow, chevron that rotates via spring (never a CSS flip), anchored to the trigger edge with mirrored enter/exit.
- **Loaders:** Skeletal shimmer bars matching the exact layout dimensions of what's loading, with an accessible loading label. No circular spinners, no generic dots.
- **Empty states:** Composed cards with a clear next action (e.g., "No resumes yet — Upload / Blank canvas" as real buttons), never bare "No data" text.
- **Error states:** Red-tinted banner with the problem AND the recovery step ("Export failed. Please try again in a moment."), inline where the action lives.
- **Confirmations:** Transient in-place acknowledgments ("Copied ✓", "Saved ✓" on the acting button for ~2 seconds), plus a dismissing toast for file-level outcomes (download ready). Never modal confirmations for reversible acts.

## 5. Layout Principles

- Bento-first dashboard thinking: Start / Score / Patterns tiles in a 2-column grid collapsing to one column under 768px. Asymmetric 2-column editor (narrow 400px rail + fluid preview) that breaks full-bleed at wide viewports.
- Landing hero is the ONE asymmetric editorial surface (copy left, proof cascade right); every app screen is a centered single column (max-w-6xl) with bento grids inside.
- The generic "3 equal cards in a row" feature strip is BANNED — use 2-col bento, offset middle card, or horizontal snap-scroll.
- No overlapping elements; no absolute-positioned content stacking; every element owns a clean spatial zone. Dialogs and dropdowns originate from their trigger (transform-origin at the source).
- CSS Grid over flexbox math — never `calc()` percentage hacks. Contain at max-w-6xl (app) / 1400px (marketing bands).
- Full-height moments use `min-height: 100dvh`, never `100vh`.
- Sticky chrome (save bars, headers) clears notches via safe-area insets; mobile gets bottom CTA bars, not floating pills over content.

## 6. Motion & Interaction

- Spring physics for everything interactive: critically-damped default (stiffness ~100, damping ~20 equivalent — `bounce: 0, duration: ~0.35s`), no linear easing, no CSS transitions for anything a finger can grab. Springs always start from the live on-screen value (interruptible, re-targetable mid-flight).
- Entrance choreography: fade + short rise on mount, staggered ~60ms (capped), interruptible. Score numbers count up with ease-out and land; gauge rings sweep on springs.
- Perpetual micro-life ONLY where it means something: shimmer sweep on the single CTA headline, count-up instruments, rotating chevrons on toggles. Decorative infinite loops elsewhere are banned.
- Reduced motion collapses everything to 150–200ms cross-fades (opacity only, no travel, no springs). Reduced transparency renders all glass solid.
- Animate transform and opacity ONLY. Never layout properties. Hover exists only on fine pointers; touch gets `:active` feedback instead (never a stuck hover).
- Dialogs and menus grow from their trigger and dismiss along the same path (symmetric enter/exit). Renders never yank focus; mid-keystroke re-renders defer until commit or cancel.

## 7. Anti-Patterns (Banned)

- No emojis anywhere (✓ is a text glyph, acceptable in transient confirmations only)
- No Inter font in generated screens
- No generic serif fonts, ever
- No pure black (#000000)
- No neon or outer-glow shadows; CTA glow limited to a restrained sheen sweep on hover
- No oversaturated accents (single Bridge Blue, saturation <80%)
- No excessive gradient text (one sheen headline per view, max)
- No custom mouse cursors
- No overlapping elements or stacked absolute content
- No 3-column equal-card feature rows
- No centered hero layout (split or asymmetric only)
- No more than one primary CTA per view
- No "Learn more" secondary links next to the primary CTA
- No generic placeholder names ("John Doe", "Acme", "Lorem ipsum") — use realistic sample data labeled as sample
- No fake round numbers in stats or scores
- No AI copywriting clichés ("Elevate", "Seamless", "Unleash", "Next-Gen", "Supercharge")
- No filler UI text ("Scroll to explore", bouncing chevrons, swipe hints)
- No broken image links — picsum.photos or inline SVG only
- No em dashes in UI copy — commas, colons, and periods (the AI-writing checker flags em-dash runs as machine tells)
- No toasts for reversible inline confirmations (use in-place button text); toasts only for file-level outcomes
- No destructive action without an explicit undo path or confirmation
