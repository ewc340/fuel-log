import { describe, expect, it } from 'vitest';
import { parseCsv, parseMarkdown, normDate } from './importers';
import { withStats, summarize, byMonth } from './metrics';
import type { FillUp } from './types';

const NOTE = `---
gas_station: Costco
gas_station_city: City of Industry
mpg_before: "40.7"
mileage: "28691"
dte_before: "18"
added_from_empty: true
price_per_gallon: "4.859"
gallons: "11.3"
total_cost: "54.91"
dte_after: "523"
date_gas_added: 2026-11-18 13:56
---
`;

describe('importers', () => {
  it('reads an Obsidian note', () => {
    const [r] = parseMarkdown(NOTE, 'n.md');
    expect(r.errors).toEqual([]);
    expect(r.row).toMatchObject({
      date: '2026-11-18T13:56', odometer: 28691, gallons: 11.3, pricePerGallon: 4.859, totalCost: 54.91,
      station: 'Costco', city: 'City of Industry', fromEmpty: true, fullTank: true, mpgDisplayed: 40.7, dteBefore: 18, dteAfter: 523,
    });
  });
  it('reads CSV with loose headers and derives the missing money field', () => {
    const rows = parseCsv('Date,Mileage,Gallons,Total\n10/2/2026 5:10 PM,"28,200",10,"$49.90"\n,1,2,3');
    expect(rows[0].row).toMatchObject({ date: '2026-10-02T17:10', odometer: 28200, pricePerGallon: 4.99 });
    expect(rows[1].errors).toContain('missing or unreadable date');
    const [noOdo] = parseCsv('date,gallons,total\n2024-03-02,10,45');
    expect(noOdo.errors).toEqual([]);
    expect(noOdo.row?.odometer).toBeUndefined();
  });
  it('normalises dates', () => {
    expect(normDate('2026-1-5')).toBe('2026-01-05T12:00');
    expect(normDate('nonsense')).toBeUndefined();
  });
});

const f = (date: string, odometer: number, gallons: number, extra: Partial<FillUp> = {}): FillUp => ({
  date, odometer, gallons, pricePerGallon: 5, totalCost: gallons * 5, fullTank: true, fromEmpty: false, createdAt: 0, ...extra,
});

describe('metrics', () => {
  it('computes tank-to-tank MPG across a partial fill', () => {
    const s = withStats([f('2026-01-01T10:00', 1000, 10), f('2026-01-05T10:00', 1200, 4, { fullTank: false }), f('2026-01-10T10:00', 1400, 6)]);
    expect(s[1].mpgComputed).toBeUndefined();
    expect(s[2].mpgComputed).toBeCloseTo(40);
    expect(summarize(s).miles).toBe(400);
  });
  it('flags an odometer that goes backwards instead of using it', () => {
    const s = withStats([f('2026-01-01T10:00', 1000, 10), f('2026-01-05T10:00', 100, 3), f('2026-01-10T10:00', 1400, 10)]);
    expect(s[1].odometerIssue).toBe(true);
    expect(s[1].milesSincePrev).toBeUndefined();
    expect(s[2].milesSincePrev).toBe(400);
    expect(s[2].mpgComputed).toBeCloseTo(400 / 13);
  });
  it('lets a fill-up without odometer feed the next MPG and cost per mile', () => {
    const s = withStats([
      f('2026-01-01T10:00', 1000, 10),
      { ...f('2026-01-05T10:00', 0, 4), odometer: undefined },
      f('2026-01-10T10:00', 1400, 6),
    ]);
    expect(s[1].milesSincePrev).toBeUndefined();
    expect(s[1].odometerIssue).toBeFalsy();
    expect(s[2].milesSincePrev).toBe(400);
    expect(s[2].mpgComputed).toBeCloseTo(40); // 400 mi / (4 + 6) gal
    const sum = summarize(s);
    expect(sum.miles).toBe(400);
    expect(sum.costPerMile).toBeCloseTo((4 + 6) * 5 / 400); // both fills paid for those miles
  });
  it('fills empty months', () => {
    const s = withStats([f('2026-01-01T10:00', 1000, 10), f('2026-03-01T10:00', 1400, 10)]);
    expect(byMonth(s).map((b) => b.month)).toEqual(['2026-01', '2026-02', '2026-03']);
  });
});
