import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';

describe('database upgrade v1 → v2', () => {
  it('gives existing rows sync ids and separates sample data', async () => {
    const old = new Dexie('fuel-log');
    old.version(1).stores({ fillups: '++id, date, odometer, [date+odometer]' });
    await old.table('fillups').bulkAdd([
      { date: '2026-11-18T13:56', odometer: 28691, gallons: 11.3, pricePerGallon: 4.859, totalCost: 54.91, fullTank: true, fromEmpty: true, createdAt: 1 },
      { date: '2026-11-01T10:00', odometer: 28300, gallons: 10, pricePerGallon: 4.5, totalCost: 45, fullTank: true, fromEmpty: false, notes: 'sample', createdAt: 2 },
    ]);
    old.close();

    const { db, liveRows, deleteFillUp } = await import('./db');
    const rows = await db.fillups.orderBy('odometer').toArray();
    expect(rows[0]).toMatchObject({ sample: true, notes: undefined });
    expect(rows[0].dirty).toBeFalsy();
    expect(rows[1]).toMatchObject({ dirty: 1, updatedAt: 1 });
    expect(rows[1].uid).toMatch(/^[A-Za-z0-9_-]{8,64}$/);

    await deleteFillUp(rows[1].id!); // real row: tombstone so the delete syncs
    await deleteFillUp(rows[0].id!); // sample row: just removed
    expect(await liveRows()).toHaveLength(0);
    expect(await db.fillups.toArray()).toMatchObject([{ deleted: true, dirty: 1 }]);
  });
});

describe('placeUid', () => {
  it('is stable across spacing and case, and valid for the sync API', async () => {
    const { placeUid } = await import('./db');
    expect(placeUid('Costco', 'City of Industry')).toBe(placeUid('  costco ', 'city  of industry'));
    expect(placeUid('Costco', 'City of Industry')).not.toBe(placeUid('Costco', 'Montebello'));
    expect(placeUid('Arco')).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
  });
});
