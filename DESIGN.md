# Design

Fuel Log's visual system: a **night-drive instrument cluster**. Recorded from the built app (src/styles.css, src/fonts.css, src/theme.ts, src/components/Cluster.tsx). Product truth lives in PRODUCT.md.

## Principles

- The car's world lends **type, palette, density and one signature move** (the MPG gauge cluster). Navigation, buttons, inputs, tabs and tables stay ordinary web controls.
- **Instruments switch day/night with the theme**, like a car's own cluster: the dashboard gauge (`--cl-*`) and the pump readout (`--pp-*`) are dark instruments at night and daylight panels in light mode. Their identity comes from type and amber, not from staying black.
- Built for the pump: one hand, daylight. Touch targets ≥ 44px (form fields 52px, primary actions 54px), body text 16–17px, high contrast.
- Numbers are tabular everywhere they line up or change.

## Colors

Dark (night) is the default; light (daylight) under `prefers-color-scheme: light`. Tokens in `:root`.

| Role | Dark | Light | Use |
|---|---|---|---|
| `--ground` | `#07090c` | `#e8ebef` | page background, theme-color |
| `--panel` / `--panel-2` / `--inset` | `#11161d` / `#171d26` / `#0b0f14` | `#fff` / `#f3f5f8` / `#f1f3f6` | cards / raised controls / input wells |
| `--line` / `--line-strong` | `#222a35` / `#323c4a` | `#d8dde4` / `#b9c1cc` | hairline bezels / input borders |
| `--ink` / `--ink-2` / `--ink-3` | `#efece6` / `#9ba4b2` / `#6e7887` | `#10141a` / `#4b5462` / `#6f7987` | text, secondary, tertiary |
| `--amber` | `#ffad1f` | `#9c5800` | needle, readouts, selection, focus, links |
| `--amber-fill` / `--amber-on` | `#ffad1f` / `#1c1200` | `#f2a516` / `#1c1200` | primary buttons, Log tab, toggles on |
| `--cyan` | `#3cc3df` | `#00799a` | the car's own readings (dash MPG) |
| `--red` | `#ff5f4f` | `#c02f22` | redline only: warnings, typos, delete |
| `--green` | `#4fd18b` | `#17774a` | good news only (synced, spending down) |

Instrument tokens: `--dash-*` (pump readout, same in both themes): bg `#090c10`, panel `#0f1319`, line `#252d38`, ink `#f1eee8` / `#8f99a8`, amber `#ffad1f`, cyan `#3cc3df`. `--cl-*` (dashboard cluster): equal to `--dash-*` at night; by day white panel, line `#dfe3e9`, ink `#10141a` / `#4b5462`, needle/arc and spend `#b86a00`, dash tick `#0088a8`, green `#17774a` (all ≥ 4:1 on white).

**Charts** (`src/theme.ts`, validated with the dataviz palette checker: lightness band, CVD separation, contrast): calculated series amber `#d98404` (dark) / `#b86a00` (light); dash series cyan `#169ab5` / `#0088a8`. Two series max; a legend always names them.

## Typography

Bundled, latin-only (`src/fonts.css`), works offline.

- **Barlow Condensed** 600/700: headings, figures, gauge numbers, tab labels, uppercase labels (letter-spacing 0.06–0.14em).
- **Barlow** 400/500/600: body and UI text. Base 16px; inputs 17px.
- **JetBrains Mono** 500: only inside the pump readout (gallons, price, total).

Scale: page title 1.75rem · section 1.2rem · stat 1.85rem · trip big `clamp(2.6rem, 11vw, 3.4rem)` · gauge readout 52px.

## Shape and depth

Radius: cards 16 · inputs 11 · buttons/chips/segments 10 · cluster 22 · pump 27 (concentric: 10 inner + 16 padding + 1 border) · sheet 20 top. Structure comes from 1px hairline borders; depth is a soft offset shadow on cards, a deeper one on instruments. No glass, no gradients except the cluster's faint top-left light.

## Signature: the cluster

Dashboard first viewport. A 240° SVG gauge: scale from the driver's own MPG range (snapped to 5s), minor ticks per MPG, the period's calculated average as an amber needle and arc, the dash average as a cyan tick outside the arc, digital readout and range below the hub. Beside it (below on phones) the trip computer: month-to-date spend in amber, comparison with the same point last month, miles, fill-ups, cost per mile, last fill-up. The needle and arc sweep in once on load (1s, `cubic-bezier(0.16, 1, 0.3, 1)`); reduced motion shows the settled state.

## Components

- **Top bar**: brand as `h1`, sync badge (uppercase condensed, status dot). Desktop: underline tabs plus a "Log fill-up" primary button.
- **Tab bar** (phones): docked, solid panel; Log is an amber pill in line with the other tabs. Tabs are links (`#dashboard`, `#log`, …).
- **Buttons**: primary = amber fill, uppercase condensed 700; ghost = raised panel with strong border; link = amber text. Destructive actions confirm inline (no browser dialogs).
- **Inputs**: inset well, 52px, amber focus ring; units as suffix; hints underneath ("Last: …"), never example values as placeholders.
- **Chips**: 44px, selected = amber border + wash.
- **Switches**: squared 50×30 track, amber when on.
- **Pump readout**: dark instrument, amber mono digits right-aligned, AUTO tag on the calculated field.
- **History**: month-grouped list in one bordered panel (phones), table on wide screens.
- **Sheet**: bottom sheet on phones, centered dialog on desktop; contains its own scroll.

## Explanations

Terms a new user may not know (calculated vs dash MPG, dash accuracy, cost per mile, average price, range estimate, MPG shown, range left/now, added from empty, filled to full, AUTO) get an ⓘ button (`InfoTip`): tap to open a short note, tap again / outside / Esc to close. Never hover-only. Copy is plain and says what the number means and how it is calculated.

## Motion

One authored moment (the gauge sweep), plus short state transitions (150–180ms) and the sheet's 320ms rise. Everything off under `prefers-reduced-motion`. Hover styling only under `@media (hover: hover)`.
