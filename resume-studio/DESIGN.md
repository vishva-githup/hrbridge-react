---
name: HRBridge Resume Studio
description: HRBridge Studio — blue primary #046bd2, slate ink, Inter body + Archivo Black display, pill buttons, glass cards, 16px fields.
colors:
  primary: "#046bd2"
  primary-deep: "#045cb4"
  ink: "#1e293b"
  ink-soft: "#334155"
  muted: "#475569"
  paper: "#F0F5FA"
  paper-deep: "#E4EAF1"
  card: "#ffffff"
  line: "#D1D5DB"
  error: "#DC2626"
  error-deep: "#991B1B"
  marigold: "#f59e0b"
  marigold-deep: "#b45309"
  rose: "#c2255c"
  rose-deep: "#9d174d"
typography:
  display:
    fontFamily: "Archivo Black, sans-serif"
    fontWeight: 400
    lineHeight: 1.05
    letterSpacing: "-0.02em"
  body:
    fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif"
    fontWeight: 400
    lineHeight: 1.6
rounded:
  control: "999px"
  field: "16px"
  card: "20px"
  menu: "12px"
  pill: "999px"
  frame: "0.75rem"
spacing:
  section: "3.5rem"
  card: "1.5rem"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "#ffffff"
    rounded: "{rounded.control}"
  button-primary-hover:
    backgroundColor: "{colors.primary-deep}"
    textColor: "#ffffff"
    rounded: "{rounded.control}"
  button-secondary:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
---

# Design System: HRBridge Resume Studio

## Overview

**North Star: "hrbridge.in, carried into the product."**

The studio mirrors the hrbridge.in visual language: a single confident blue
(#046bd2) carries every action, slate ink carries the words, and a cool
paper (#F0F5FA) holds white cards. Display type is Archivo Black (heavy,
single-weight, tight tracking); body is Inter (quiet, dense, readable).
Depth comes from hairline enclosures and a single tinted lift shadow.
Motion is short and interruptible; reduced-motion collapses everything to
quick cross-fades.

**Key Characteristics:**
- One action color (blue), one error color (red), two highlight colors
  (marigold, rose) reserved for badges, scores and community votes.
- Pill buttons with a light-catching sheen, 20px glass cards over a paper
  mesh, 16px fields. Motion is short, interruptible, and reduced-motion safe.
- Eyebrows kept as small uppercase labels above headings.
- Every number shown can point at its evidence; sample content is labeled.
- UI copy never uses em dashes — commas, colons, and periods do the work.

## Colors

Cool paper base, blue actions, slate ink. Neutrals all tinted from the same
cool hue — no warm paper, no brown monochrome.

### Primary
- **HRBridge Blue** (#046BD2): every primary CTA, focus ring, link, matched
  chip text, score bar. Deep variant (#045CB4) for hover and pressed states.

### Secondary
- **Marigold** (#F59E0B) with deep text variant (#B45309): badges, fits, and
  highlights on light fills — ink text, never white text, on marigold.
- **Rose** (#C2255C) with deep variant (#9D174D): community votes and
  social accents only.
- **Error Red** (#DC2626) with deep variant (#991B1B): destructive actions,
  validation errors, and honesty warnings.

### Neutral
- **Paper** (#F0F5FA): app background.
- **Paper Deep** (#E4EAF1): unselected chips, skeleton fills, quiet bands.
- **Card White** (#FFFFFF): card surfaces.
- **Ink** (#1E293B): headings and body text, never pure black.
- **Ink Soft** (#334155): secondary emphasis, descriptions.
- **Muted** (#475569): captions and metadata, minimum 4.5:1 on paper.
- **Line** (#D1D5DB): borders, dividers, progress tracks.

### Named Rules
**The One-Accent Rule.** Marigold and rose are highlights, not decoration —
one highlighted element per view; a second demotes the first.
**The Blue Rule.** Blue is the action color. It is never used for
decorative fills, and no violet, indigo, or AI-gradient purple appears
anywhere.

## Typography

**Display Font:** Archivo Black (single weight, self-hosted at build time)
**Body Font:** Inter (self-hosted at build time)

Both fonts are downloaded at build time by `next/font` — the browser never
makes a Google Fonts request. Display type is always Archivo Black with
tight tracking; body never rises above Semibold except in labels.

### Hierarchy
- **Display** (Archivo Black, clamp to ~4.5rem, ~1.05 line-height,
  -0.02em tracking): hero H1 only, max two lines, balanced.
- **Headline** (Archivo Black, 1.5–2.25rem): section H2s, card titles.
- **Title** (Semibold 600, 1–1.125rem): card subheads, bento titles.
- **Body** (Regular 400, 0.875–1rem, 1.6 line-height, 65–75ch max): prose.
- **Label** (Semibold 600, 0.625–0.75rem, +0.2em tracking, uppercase):
  eyebrows, table eyebrows, kickers.

### Named Rule
**The Display-once Rule.** Archivo Black headlines appear once per viewport
as the loudest thing; everything else steps down to Inter.

## Layout

Single centered column (`max-w-6xl`, auto margins) with asymmetric splits
inside: editorial hero (copy left, proof cascade right), a bento grid on the
dashboard that collapses to stacked below 1500px, offset middle card in the
3-step row. Section rhythm 3.5–5rem; card padding 1.5–2.5rem; more space
above headings than below.

**Breakouts.** Long working surfaces (the editor) break out of the centered
column to the full viewport width — the sidebar starts at the page edge and
the preview takes the rest (`.editor-full`). Marketing bands use the same
breakout math, one system.

**Single scroll.** The editor is one page scroll: the preview is not a
nested scroll region. Sticky chrome clears the notch and home indicator via
`env(safe-area-inset-*)`.

## Elevation & Depth

Hairline enclosures define rest state; a tinted lift shadow adds height on
interaction. Shadows always carry the slate hue, never neutral black.

### Shadow Vocabulary
- **Card lift** (`inset 0 1px 0 rgb(255 255 255 / 0.9), 0 1px 2px
  rgb(30 41 59 / 0.08), 0 24px 48px -24px rgb(30 41 59 / 0.3)`): card rest.
- **CTA lift** (`inset 0 1px 1px rgb(255 255 255 / 0.2), 0 24px 48px -20px
  rgb(30 41 59 / 0.45)`): primary buttons and floating chrome.

## Shapes

Buttons are pills (999px) — every action reads as one gesture. Inputs are
soft 16px squircles. Cards are 20px glass: frosted white over the paper
mesh, one hairline edge, a soft top-light. Menu items are 12px soft
rounds; pills belong to buttons, not menus. Dropdown panels are 16px.
Nothing is a sharp corner.

Glass is real but restrained: backdrop blur lives on cards, dialogs,
dropdowns and sticky chrome — never on long scrolling lists of dense
text, and never in print (the resume sheet prints flat white).
Reduced-motion and reduced-transparency users get solid surfaces.

## Components

### Buttons
- **Shape:** full pill, semibold. Primary carries a light-catching sheen
  that sweeps on hover (fine pointers only, never under reduced motion).
- **Primary:** blue fill, white text, nested icon orb (never a naked arrow
  glyph); hover deepens to #045CB4 with -2px lift; press answers in 100ms
  (scale 0.98), release eases over 700ms.
- **Hover / Focus:** deepen plus a visible focus ring; focus never shifts
  layout.
- **Secondary:** white fill, hairline enclosure, same press physics.

### Chips
- **Style:** pill, semibold 12px; blue or marigold fills for matched
  and notable states, line-bordered white for neutral.
- **State:** filter chips press at 0.98 over 100–160ms given their frequency.

### Cards / Containers
- **Corner Style:** 20px outer radius, frosted glass (white over the paper
  mesh, blur + saturate, hairline edge, inner top-light).
- **Background:** translucent white over paper on screen; flat white on paper.
- **Shadow Strategy:** card-lift vocabulary.
- **Border:** 1px line (#D1D5DB). Borders are always visible — never
  white-on-white.
- **Internal Padding:** 1.25–2.5rem by context.

### Inputs / Fields
- **Style:** white, 16px radius, 1px line stroke, 10px/16px padding.
- **Focus:** blue border plus halo ring, no layout shift.
- **Error / Disabled:** red-tinted alert banners with problem + recovery;
  disabled controls at 45% opacity.
- **Coarse pointers:** inputs render at 16px so iOS never zooms the page.

### Section visibility
Sections are toggled from a vertical checkbox list, not chips — the list
reads as a set of independent choices, and the chip radius stays uniform
across the app.

### Navigation
- Floating island header: detached, hairline-ringed. Desktop nav is locked
  to: Logo · My resumes · Jobs · Interview · Stories · Tracker, plus the
  account dropdown (profile, settings, sign out). No Build menu, no
  Patterns entry — Patterns lives inside the dashboard.
- Mobile: hamburger opens a full overlay with staggered links and bottom
  auth actions; the toggle returns focus to the burger on Escape.

## Do's and Don'ts

### Do:
- **Do** ration marigold and rose to one highlighted element per view.
- **Do** keep eyebrows as small uppercase labels above H1/H2s.
- **Do** mirror press physics everywhere: 100ms answer, slow release.
- **Do** gate hover states to fine pointers; touch gets `:active` only.
- **Do** write real copy and label illustrative values as examples.
- **Do** let AI guide and confirm — never let it rewrite a whole section.

### Don't:
- **Don't** use violet, indigo, or AI-gradient purple anywhere.
- **Don't** invent user counts, ratings, testimonials, placement stats,
  employers, dates, degrees, metrics, people, URLs, or funding.
- **Don't** count sample data as progress or as the user's identity.
- **Don't** put intake forms on the landing page — intake lives on the
  dashboard's Start tile (`/dashboard#start`).
- **Don't** animate layout properties; transform and opacity only.
- **Don't** use em dashes in UI copy — commas, colons, and periods do the
  work (the AI-writing check flags em-dash runs as machine tells; the UI
  should model the human standard).
