import Dexie, { type DexieOptions, type Table } from 'dexie';
import type { FillUp } from './types';

class FuelDB extends Dexie {
  fillups!: Table<FillUp, number>;
  constructor(opts?: DexieOptions) {
    super('fuel-log', opts);
    this.version(1).stores({ fillups: '++id, date, odometer, [date+odometer]' });
  }
}

export let db = new FuelDB();
/** True when the browser blocked IndexedDB and we fell back to an in-memory store. */
export let memoryOnly = false;

/** Open the database; if the browser refuses storage (private mode, sandboxed embeds), keep working in memory. */
export async function initDb() {
  try {
    await db.open();
  } catch {
    const { indexedDB, IDBKeyRange } = await import('fake-indexeddb');
    db = new FuelDB({ indexedDB, IDBKeyRange });
    await db.open();
    memoryOnly = true;
  }
}

/** Key used to detect duplicates on import: same minute + same odometer. */
export const dedupeKey = (f: Pick<FillUp, 'date' | 'odometer'>) => `${f.date.slice(0, 16)}|${f.odometer}`;

export async function addMany(rows: FillUp[]): Promise<{ added: number; skipped: number }> {
  const existing = new Set((await db.fillups.toArray()).map(dedupeKey));
  const fresh = rows.filter((r) => {
    const k = dedupeKey(r);
    if (existing.has(k)) return false;
    existing.add(k);
    return true;
  });
  await db.fillups.bulkAdd(fresh);
  return { added: fresh.length, skipped: rows.length - fresh.length };
}

export const removeSample = () => db.fillups.filter((r) => r.notes === 'sample').delete();
