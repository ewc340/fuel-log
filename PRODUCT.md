# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

Installed as a home-screen web app (PWA), iPhone first; also used in a laptop browser.

## Users

One driver (the owner) logging every fill-up of their own car. A few other people may sign up later; each sees only their own data.

## Product Purpose

Replace an Obsidian note-per-fill-up with fast logging and honest analytics: true tank-to-tank MPG next to the car's own MPG reading, price per gallon, monthly spend, miles driven, cost per mile, and how accurate the car's range estimate is. Success: logging a fill-up at the pump takes well under a minute, and the dashboard answers "how much am I spending and how efficient is the car" at a glance.

## Positioning

Built around the moment at the pump: the log follows the real sequence (dashboard readings before pumping, the pump's three numbers, range after) and checks the car's displayed MPG and range against what the logged numbers prove.

## Operating Context

- Primary use is on the phone at the pump: outdoors, often in daylight glare, one hand busy with the nozzle or card.
- Logging happens in three steps: before you pump (odometer, MPG shown, range left, added from empty), at the pump (gallons, price per gallon, total sale), after pumping (range now, filled to full).
- The app may be closed mid-entry while pumping; a draft must survive.
- Old fill-ups are backfilled by hand (sometimes without odometer or dashboard readings) or imported from CSV / Obsidian notes.
- Review happens later on phone or laptop.

## Capabilities and Constraints

- Offline-first: data is stored on the device and syncs through a Cloudflare Worker + D1, behind Cloudflare Access sign-in.
- Log form: "Now" timestamp with Change for backfills; station quick picks (pins replace suggestions) and an Edit stations sheet (pin, hide, add); any two of gallons / price / total fill in the third (AUTO); odometer optional; date-aware odometer checks; draft autosave.
- History: month-grouped list on phones, table on wide screens; edit and delete.
- Import CSV / Obsidian .md with preview and duplicate skipping; export CSV; sample data.
- Dashboard: this-month summary, date range filter, KPIs, MPG / price / spend / miles charts, stations table, range-estimate accuracy.
- Light and dark themes follow the system setting.
- Stack: React + Vite + TypeScript, plain CSS, Recharts, Dexie (IndexedDB).
- Terminology to keep: "added from empty", "range left / range now" (Obsidian: dte_before / dte_after), "MPG shown" (mpg_before), "filled to full".

## Brand Commitments

Name: Fuel Log. App icon: white fuel pump with an amber readout on navy. The amber pump-display readout on the Log form is the product's signature.

## Evidence on Hand

Real data: the owner's own fill-ups (synced). Sample data in `src/sample.ts` is clearly labelled as sample. No testimonials, users or metrics beyond that; do not invent any.

## Product Principles

- Logging at the pump must be fast and work one-handed in daylight.
- Numbers are honest: flag suspicious values (odometer typos, totals that don't add up) instead of hiding or silently fixing them.
- Never lose an entry: offline-first, drafts survive, deletes are confirmed.
- Your data, your account: nothing leaves the owner's Cloudflare account.

## Accessibility & Inclusion

No specific needs beyond standard practice: readable contrast (including in sunlight), touch targets of at least 44px, reduced motion respected.
