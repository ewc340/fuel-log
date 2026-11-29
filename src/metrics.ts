import type { FillUp, FillUpWithStats } from './types';

const DAY = 86_400_000;
export const toTime = (d: string) => new Date(d).getTime();

/**
 * Sort by date (then odometer) and attach derived stats to each fill-up.
 * A fill-up with no odometer still counts for money and gallons; its gallons roll into the
 * next tank-to-tank MPG (like a partial fill), since the miles it covered are only known later.
 * A fill-up whose odometer isn't above the previous one is flagged and excluded from
 * distance stats; the next fill-up measures from the last good one, and its gallons still count toward MPG.
 */
export function withStats(rows: FillUp[]): FillUpWithStats[] {
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date) || (a.odometer ?? 0) - (b.odometer ?? 0));
  let lastFullOdo: number | undefined;
  let gallonsSinceFull = 0;
  let prev: FillUp | undefined; // last fill-up with a sane odometer
  // Money and fill-ups with no odometer since the last reading; they fuelled the next stretch too.
  let pendingCost = 0;
  let pendingFills = 0;
  return sorted.map((f) => {
    const out: FillUpWithStats = { ...f };
    gallonsSinceFull += f.gallons;
    if (f.odometer == null) {
      pendingCost += f.totalCost;
      pendingFills++;
      return out;
    }
    if (prev) {
      const miles = f.odometer - prev.odometer!;
      if (miles <= 0) {
        out.odometerIssue = true;
        return out;
      }
      out.milesSincePrev = miles;
      out.daysSincePrev = (toTime(f.date) - toTime(prev.date)) / DAY;
      out.costForMiles = f.totalCost + pendingCost;
      out.costPerMile = out.costForMiles / miles;
      if (!pendingFills && prev.dteAfter && f.dteBefore != null) {
        out.rangeAccuracy = (miles + f.dteBefore) / prev.dteAfter;
      }
    }
    pendingCost = 0;
    pendingFills = 0;
    // Tank-to-tank: gallons added since the last full fill cover the miles since it.
    if (f.fullTank) {
      if (lastFullOdo != null && gallonsSinceFull > 0) {
        const miles = f.odometer - lastFullOdo;
        if (miles > 0) out.mpgComputed = miles / gallonsSinceFull;
      }
      lastFullOdo = f.odometer;
      gallonsSinceFull = 0;
    }
    prev = f;
    return out;
  });
}

export interface Summary {
  fillups: number;
  totalCost: number;
  totalGallons: number;
  miles: number;
  avgMpg?: number;
  avgPrice?: number;
  costPerMile?: number;
  avgDaysBetween?: number;
  avgDisplayedMpg?: number;
}

/** Summarise a (date-filtered) slice of stats rows. */
export function summarize(rows: FillUpWithStats[]): Summary {
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const totalCost = sum(rows.map((r) => r.totalCost));
  const totalGallons = sum(rows.map((r) => r.gallons));
  const miles = sum(rows.map((r) => r.milesSincePrev ?? 0));
  const mpgRows = rows.filter((r) => r.mpgComputed != null);
  const days = rows.map((r) => r.daysSincePrev).filter((d): d is number => d != null);
  const disp = rows.map((r) => r.mpgDisplayed).filter((d): d is number => d != null);
  // Costs attributable to driven miles = fills that have a previous fill.
  const costWithMiles = sum(rows.map((r) => r.costForMiles ?? 0));
  return {
    fillups: rows.length,
    totalCost,
    totalGallons,
    miles,
    // Weighted: total miles / total gallons across tank-to-tank segments.
    avgMpg: mpgRows.length ? sum(mpgRows.map((r) => r.mpgComputed! * r.gallons)) / sum(mpgRows.map((r) => r.gallons)) : undefined,
    avgPrice: totalGallons ? totalCost / totalGallons : undefined,
    costPerMile: miles ? costWithMiles / miles : undefined,
    avgDaysBetween: days.length ? sum(days) / days.length : undefined,
    avgDisplayedMpg: disp.length ? sum(disp) / disp.length : undefined,
  };
}

export interface MonthBucket { month: string; cost: number; miles: number; gallons: number; fillups: number }

export function byMonth(rows: FillUpWithStats[]): MonthBucket[] {
  const m = new Map<string, MonthBucket>();
  for (const r of rows) {
    const k = r.date.slice(0, 7);
    const b = m.get(k) ?? { month: k, cost: 0, miles: 0, gallons: 0, fillups: 0 };
    b.cost += r.totalCost;
    b.miles += r.milesSincePrev ?? 0;
    b.gallons += r.gallons;
    b.fillups += 1;
    m.set(k, b);
  }
  // Fill empty months so gaps show as zero, not as missing x positions.
  const keys = [...m.keys()].sort();
  if (!keys.length) return [];
  const out: MonthBucket[] = [];
  let [y, mo] = keys[0].split('-').map(Number);
  const [ey, emo] = keys[keys.length - 1].split('-').map(Number);
  while (y < ey || (y === ey && mo <= emo)) {
    const k = `${y}-${String(mo).padStart(2, '0')}`;
    out.push(m.get(k) ?? { month: k, cost: 0, miles: 0, gallons: 0, fillups: 0 });
    mo++;
    if (mo > 12) { mo = 1; y++; }
  }
  return out;
}

export interface StationBucket { station: string; visits: number; avgPrice: number; spent: number }

export function byStation(rows: FillUpWithStats[]): StationBucket[] {
  const m = new Map<string, { visits: number; gallons: number; spent: number }>();
  for (const r of rows) {
    const k = [r.station, r.city].filter(Boolean).join(' · ') || 'Unknown';
    const b = m.get(k) ?? { visits: 0, gallons: 0, spent: 0 };
    b.visits++; b.gallons += r.gallons; b.spent += r.totalCost;
    m.set(k, b);
  }
  return [...m.entries()]
    .map(([station, b]) => ({ station, visits: b.visits, spent: b.spent, avgPrice: b.spent / b.gallons }))
    .sort((a, b) => b.visits - a.visits);
}
