# Fuel Log

A local-first fill-up tracker that replaces the Obsidian-note-per-fill-up workflow.
One codebase runs as a **web app** and installs to a phone's home screen as a **PWA**
(offline, full-screen, no app store).

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # importer + metrics unit tests
npm run build      # static site in dist/ — host anywhere (Netlify, Vercel, Cloudflare Pages, GitHub Pages)
npm run build:preview  # single self-contained HTML file in dist-artifact/ (no service worker), for a shareable preview
```

## Deployment

Pushing to `main` deploys to **GitHub Pages** via GitHub Actions (`.github/workflows/deploy.yml`):
install → unit tests → build → publish `dist/` to `https://<user>.github.io/<repo>/`.
Pull requests and other branches run tests and a build only (`ci.yml`), so a broken change never reaches the live site.

One-time setup: repo **Settings → Pages → Build and deployment → Source: GitHub Actions**.
GitHub Pages on a *private* repo needs a paid plan (Pro/Team); on a free account make the repo public.
The repo holds only code — fill-up data lives in each browser's IndexedDB, never in the repo.

The app is fully static (hash routing, no server), so any static host works too.
To use one with private repos on a free plan, swap the deploy job for Cloudflare Pages or Netlify (both have
official GitHub Actions and need one API token stored as a repository secret).

## What it does today (v0.1)

| Screen | What's there |
|---|---|
| **Log** | Mobile-first form with one-tap buttons for your usual stations and a dropdown of past stations/cities as you type: date/time (defaults to now), odometer, gallons, price, total (auto-calculated, or type the total and it derives price), station with autocomplete (city auto-fills from your last visit), *filled to full* / *added from empty*, optional dashboard readings (MPG shown, range before/after). Live "412 mi since last fill-up · ≈ 40.3 MPG" preview. |
| **Dashboard** | Date range (3M / 6M / 1Y / YTD / All) scopes everything. Tiles: spend, miles, tank-to-tank MPG (and how far your dash MPG reads high/low), cost per mile. Charts: calculated vs. dashboard MPG, price per gallon, monthly spend, miles per month. Station table (visits, avg $/gal, spend). Range-estimate accuracy. |
| **History** | Every fill-up with derived miles and MPG; edit and delete. Flags odometer typos. |
| **Import** | Backfill from **CSV** or straight from your **Obsidian .md notes** (multi-select the whole folder). Preview with per-row errors before committing; duplicates (same date + odometer) skipped. CSV template, CSV export/backup, sample data. |

## Data model

Your Obsidian fields map 1:1, plus one new field:

| Obsidian | App field | Notes |
|---|---|---|
| `date_gas_added` | `date` | local `YYYY-MM-DDTHH:mm` |
| `mileage` | `odometer` | |
| `gallons`, `price_per_gallon`, `total_cost` | same | any two derive the third |
| `gas_station`, `gas_station_city` | `station`, `city` | |
| `added_from_empty` | `fromEmpty` | |
| `mpg_before` | `mpgDisplayed` | the car's own reading |
| `dte_before`, `dte_after` | `dteBefore`, `dteAfter` | |
| — | **`fullTank`** (default true) | needed for correct MPG on partial fills |

### How the numbers are derived (`src/metrics.ts`)
- **Miles** = odometer minus the previous valid fill-up's odometer.
- **MPG (tank-to-tank)** = miles since the last *full* fill ÷ gallons added since then. Partial fills roll into the next full one. This is the "true" MPG; the dashboard number is shown next to it so you can see the car's bias.
- **Cost per mile** = spend ÷ miles over the selected range.
- **Range accuracy** = (miles driven + range left at this fill) ÷ range promised after the previous fill.
- An odometer lower than the previous one is flagged and left out instead of skewing everything.

## Architecture

- React + TypeScript + Vite; `vite-plugin-pwa` for install/offline.
- **IndexedDB via Dexie**: data lives on the device, works offline, no account needed.
- Recharts for charts; PapaParse for CSV.
- Pure logic (`importers.ts`, `metrics.ts`) has no React or DB code, so it can be shared with a native app or a server.

## Roadmap — fleshing out the idea

**Phase 2 — sync across phone & laptop (the main gap today)**
Data is per-device right now. Add an optional account and sync, e.g. Supabase (Postgres + auth + row-level security)
with a `fillups` table mirroring `FillUp`. Keep IndexedDB as the offline cache and sync on reconnect.
Dexie Cloud is a drop-in alternative if you want less backend work.

**Phase 3 — faster logging at the pump**
- Receipt photo → OCR/vision model to pre-fill gallons, price, total, and station.
- Snap the dashboard/odometer → read mileage and range.
- Geolocation → suggest the nearest station you've used before.
- Home-screen shortcut straight to "Log".

**Phase 4 — smarter analytics**
- Multiple vehicles (`vehicleId` on each row, plus a vehicle switcher).
- Seasonal MPG comparison (same month, year over year), rolling 5-tank average.
- Price vs. regional average (EIA weekly price API) — "you saved $X by buying at Costco".
- Budget and forecast: projected monthly spend from your driving pace.
- Maintenance reminders keyed off the odometer (oil change every N miles).

**Phase 5 — native app (only if the PWA falls short)**
Wrap the same web build with **Capacitor** for App Store / Play Store (camera, widgets, notifications),
or port the UI to React Native/Expo and reuse `metrics.ts` / `importers.ts` unchanged.
