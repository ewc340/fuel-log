---
version: 1
slug: "src-app-tsx"
primary_target: "src/App.tsx"
related_targets: ["src/components/Dashboard.tsx","src/components/LogForm.tsx","src/styles.css"]
---

# Fuel Log app shell (all screens)

Scope: the whole app: Dashboard, Log, History, Import, stations sheet. Visitor mode: Operate.
Audience and job: the owner, on an iPhone at the pump (daylight, one hand busy) logging a fill-up; later reviewing spend and efficiency on phone or laptop.
Constraints: every existing behavior stays (see PRODUCT.md capabilities). Standard controls only; the world lends type, palette, density and one signature move.

## Direction contract

THESIS: The dashboard reads like the car's own instrument cluster: one MPG gauge with a real needle and a digital trip computer beside it, instead of the category's card-grid of big numbers.

OWN-WORLD: Night-drive cluster. Near-black OLED ground, graphite panels with hairline bezels, warm-white figures, amber as the needle and readout colour, cyan for the car's own (dash) readings, red only as redline for warnings and delete, green only for good news. Barlow Condensed for figures and headings, Barlow for text, JetBrains Mono only inside the pump readout. Thin tick marks as the recurring detail. Daylight mode keeps the same structure on pale graphite.

STORY: Open the app and know this month's spend and how efficient the car is in one glance; tap Log at the pump and move through before / at / after without thinking; check history and imports with ordinary, clear lists.

FIRST VIEWPORT: Phone: top bar (name, sync state); the cluster fills the first screen: semicircle MPG gauge (scale from the driver's own range, needle at the period average, dash average as a cyan tick) with the digital readout inside it; beside/below it the trip computer: month spend, miles this month, fill-ups, last fill-up. Range filter and charts follow. Bottom tab bar with Log as the primary action.

FORM: Pinned by the user ("Bold car-dashboard"), item 1 of 1. seed: none (pinned).

SIGNATURE: The MPG gauge cluster on the dashboard; the amber pump readout on the Log form is the existing brand commitment it echoes.
