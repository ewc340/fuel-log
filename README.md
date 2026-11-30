# Fuel Log

An offline-first fuel tracker for logging fill-ups at the pump and analyzing fuel economy, price and spend over time. It is a React web app that installs to a phone's home screen as a PWA, syncing across devices through a Cloudflare Worker + D1 behind Google sign-in.

<p align="center">
  <img src="docs/media/dashboard.gif" width="280" alt="Dashboard: MPG gauge sweeps to the period average, then scrolling through price, spend and mileage charts">
  &nbsp;&nbsp;
  <img src="docs/media/log-fill-up.gif" width="280" alt="Logging a fill-up: pick a station, enter dashboard readings, gallons and price fill in the total automatically, save to history">
</p>
<p align="center"><sub>Dashboard and logging a fill-up (sample data)</sub></p>

**Stack:** React 18 · TypeScript · Vite (PWA) · Dexie/IndexedDB · Recharts · Cloudflare Workers + D1 + Access · GitHub Actions · Vitest

## Features

- **Logging, built around the pump.** Before pumping: odometer, the car's displayed MPG and range. At the pump: gallons, price per gallon, total. Any two of the three fill in the third. After: range now, filled to full. The time is stamped at save, with an override for backfills, and half-finished entries survive the app being closed.
- **Stations:** one-tap quick picks (pinned, or suggested from recent visits), a filtered dropdown, and a manage sheet to pin, hide or add stations.
- **Dashboard:** an MPG gauge (calculated vs. the car's own reading) with month-to-date spend, then KPIs and charts for MPG, price per gallon, monthly spend and miles, a per-station breakdown, and range-estimate accuracy over a selectable date range.
- **History:** month-grouped list on phones, table on desktop; edit and delete.
- **Data integrity:** odometer readings are checked against neighboring fill-ups by date, mismatched gallons × price totals are flagged, and partial fills roll into the next full tank so MPG stays honest.
- **Try before signing in:** visitors who aren't signed in explore the app with sample data; saving, editing or importing asks them to sign in with Google, and a half-typed fill-up survives the sign-in round trip.
- **Plain-language explanations:** ⓘ buttons explain terms like tank-to-tank MPG, dash accuracy and range estimate.
- **Import / export:** CSV, or Obsidian markdown notes with YAML frontmatter, with a per-row preview and duplicate detection; CSV export.

## Architecture

```
 Phone / laptop (PWA)                         Cloudflare
┌──────────────────────────┐   HTTPS   ┌───────────────────────────────────────┐
│ React UI                 │           │ Access ── Google sign-in, issues JWT  │
│   │                      │           │   │                                   │
│ Dexie (IndexedDB)  ◄─────┼── sync ──►│ Worker ── serves static app (dist/)   │
│   fillups, places, meta  │           │   │       POST /api/sync              │
│ Service worker (offline) │           │ D1 (SQLite): records, counters        │
└──────────────────────────┘           └───────────────────────────────────────┘
```

- **Offline-first.** The UI reads and writes IndexedDB only; the network is never on the critical path.
- **Sync** (`src/sync.ts` ↔ `worker/index.ts`). Changed rows are marked `dirty`. `POST /api/sync { collection, since, changes[] }` upserts pushed rows and returns every row with `version > since`.
  - Each user has a counter that versions changes in commit order, inside a single D1 batch transaction.
  - Conflicts resolve last-write-wins on `updatedAt`. Deletes are tombstones, so they propagate to other devices.
  - Sync runs after local writes, on reconnect, on focus, and every 5 minutes.
- **Generic backend.** The server stores opaque JSON records per `(user, collection, uid)`. Fill-ups and station preferences are two collections over the same endpoint, so the Worker can back other apps unchanged.
- **Auth.** In-app Sign in with Google (`worker/auth.ts`): OpenID Connect authorization-code flow with PKCE, Google ID token verified against Google's JWKS (verified email required), then an HttpOnly, Secure, SameSite=Lax session cookie. Sessions live in D1 as SHA-256 hashes, slide to 60 days, and are deleted on sign-out; state-changing requests must be same-origin. The app shell is public so guests can try it with sample data (`src/account.ts`: local / guest / signed-in). The Worker verifies the Access JWT (`Cf-Access-Jwt-Assertion`, checked against the team JWKS and app AUD) and uses the verified email as the user id. It fails closed when Access isn't configured.
- **Pure logic is separated.** `metrics.ts`, `importers.ts` and `pump.ts` contain no React or storage code and are unit-tested directly.

## Data model

**`FillUp`** (`src/types.ts`; IndexedDB table `fillups`, synced collection `fillups`)

| Field | Type | Notes |
|---|---|---|
| `uid` | string | stable id across devices |
| `date` | `YYYY-MM-DDTHH:mm` | local time |
| `odometer` | number? | optional for backfills |
| `gallons`, `pricePerGallon`, `totalCost` | number | any two derive the third |
| `station`, `city` | string? | |
| `fullTank` | boolean | partial fills roll into the next full fill for MPG |
| `fromEmpty` | boolean | tank was near empty |
| `mpgDisplayed` | number? | the car's own MPG reading |
| `dteBefore`, `dteAfter` | number? | distance-to-empty before / after |
| `notes` | string? | |
| `updatedAt`, `deleted`, `dirty` | — | sync bookkeeping (last-write-wins, tombstone, pending push) |
| `sample` | boolean? | demo data, never synced |

**`Place`** (`places`): per station + city preference (`pinned`, `hidden`, `custom`), keyed by a hash of the normalized station + city so every device derives the same id.

**Server** (`worker/migrations/`): `records(user_id, collection, uid, data JSON, updated_at, deleted, version)`, `counters(user_id, v)` and `sessions(id_hash, email, name, created_at, expires_at)`.

### Derived metrics (`src/metrics.ts`)

- **Miles:** odometer minus the previous fill-up with a valid reading. A reading that goes backwards is flagged and excluded.
- **MPG (tank-to-tank):** miles since the last full fill ÷ gallons added since then, including partial and no-odometer fills in between.
- **Cost per mile:** spend ÷ miles, with each stretch's cost including any fills that had no odometer reading.
- **Range accuracy:** (miles driven + range left at this fill) ÷ range promised after the previous fill.

## Project layout

```
src/
  App.tsx              shell, tabs, routing (#dashboard, #log, #history, #import)
  components/          Dashboard, Cluster (MPG gauge), LogForm, History, ImportView, StationsSheet, …
  db.ts                Dexie schema + migrations, write helpers (soft delete, dirty flags)
  sync.ts              sync engine and status
  metrics.ts           derived stats         pump.ts       gallons/price/total auto-fill
  importers.ts         CSV + Obsidian parsing places.ts    station suggestions/preferences
worker/
  index.ts             static assets, /api/sync, Access JWT verification
  migrations/          D1 schema
scripts/               resolve-d1 (CI deploy), make-icons, make-artifact
PRODUCT.md, DESIGN.md  product brief and design system
```

## Development

```bash
npm install
npm run dev          # app only, no sync          → http://localhost:5173
npm test             # unit tests (metrics, importers, auto-fill, DB migration)
npm run dev:worker   # app + Worker + local D1    → http://localhost:8787
                     # .dev.vars: DEV_USER_EMAIL=you@example.com (no Google), or GOOGLE_CLIENT_SECRET=…
```

## Deployment

GitHub Actions: `ci.yml` runs tests and builds on branches and PRs. `deploy.yml` runs on push to `main`:

1. Test and build (with sync enabled).
2. Find or create the D1 database (`scripts/resolve-d1.mjs`).
3. Apply migrations.
4. `wrangler deploy`.

**One-time setup**
- **Repository secrets:** `CLOUDFLARE_API_TOKEN` (Workers edit + D1 edit) and `CLOUDFLARE_ACCOUNT_ID`.
- **Google sign-in:** a Google OAuth client (web) with redirect URI `https://<app-host>/api/auth/callback`. Put its client ID in `wrangler.toml` (`GOOGLE_CLIENT_ID`, public) and its secret as a Worker secret `GOOGLE_CLIENT_SECRET` (never in the repo; CI fails if one is committed). Optional `ALLOWED_EMAILS` restricts sign-up.

## Future ideas

- **Faster logging:** read the pump receipt or dashboard from a photo; suggest the nearest familiar station by location; a home-screen shortcut straight to Log.
- **Analytics:** multiple vehicles, year-over-year seasonal MPG, rolling averages, comparison with regional prices (EIA), spend forecasts, odometer-based maintenance reminders.
- **Accounts:** first-party sign-in (Google + email code via Better Auth on the Worker) to replace Access for open sign-ups.
- **Platform:** custom domain; native wrappers (Capacitor) if the PWA falls short, reusing the logic modules as-is.
