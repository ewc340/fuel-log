import Dexie, { type DexieOptions, type Table } from 'dexie';
import type { FillUp } from './types';

interface Meta { key: string; value: unknown }

class FuelDB extends Dexie {
  fillups!: Table<FillUp, number>;
  meta!: Table<Meta, string>;
  constructor(opts?: DexieOptions) {
    super('fuel-log', opts);
    this.version(1).stores({ fillups: '++id, date, odometer, [date+odometer]' });
    this.version(2)
      .stores({ fillups: '++id, &uid, date, odometer, dirty, [date+odometer]', meta: 'key' })
      .upgrade((tx) =>
        tx.table('fillups').toCollection().modify((f: FillUp) => {
          f.uid ??= newUid();
          f.updatedAt ??= f.createdAt || Date.now();
          if (f.notes === 'sample') { f.sample = true; f.notes = undefined; }
          if (!f.sample) f.dirty = 1;
        }),
      );
  }
}

export const newUid = () =>
  (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, '');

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

/** Listeners (the sync engine) told after every local write. */
const writeListeners = new Set<() => void>();
export const onLocalWrite = (fn: () => void) => { writeListeners.add(fn); return () => writeListeners.delete(fn); };
const changed = () => writeListeners.forEach((fn) => fn());

const stamp = (f: FillUp): FillUp => ({ ...f, uid: f.uid ?? newUid(), updatedAt: Date.now(), dirty: f.sample ? 0 : 1 });

/** Every fill-up the UI should show. */
export const liveRows = () => db.fillups.filter((f) => !f.deleted).toArray();

export async function saveFillUp(f: FillUp) {
  await db.fillups.put(stamp(f));
  changed();
}

export async function deleteFillUp(id: number) {
  const f = await db.fillups.get(id);
  if (!f) return;
  if (f.sample) await db.fillups.delete(id);
  else await db.fillups.put({ ...stamp(f), deleted: true });
  changed();
}

export async function deleteAll() {
  await db.transaction('rw', db.fillups, async () => {
    await db.fillups.filter((f) => !!f.sample).delete();
    const now = Date.now();
    await db.fillups.filter((f) => !f.deleted).modify({ deleted: true, dirty: 1, updatedAt: now });
  });
  changed();
}

/** Key used to detect duplicates on import: same minute + same odometer. */
export const dedupeKey = (f: Pick<FillUp, 'date' | 'odometer'>) => `${f.date.slice(0, 16)}|${f.odometer}`;

export async function addMany(rows: FillUp[]): Promise<{ added: number; skipped: number }> {
  const existing = new Set((await liveRows()).map(dedupeKey));
  const fresh = rows.filter((r) => {
    const k = dedupeKey(r);
    if (existing.has(k)) return false;
    existing.add(k);
    return true;
  });
  await db.fillups.bulkAdd(fresh.map(stamp));
  changed();
  return { added: fresh.length, skipped: rows.length - fresh.length };
}

export const removeSample = async () => {
  const n = await db.fillups.filter((r) => !!r.sample).delete();
  changed();
  return n;
};
