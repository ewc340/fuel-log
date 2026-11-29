import { useSyncExternalStore } from 'react';
import type { Table } from 'dexie';
import { db, onLocalWrite } from './db';

/** Sync is on only in builds deployed next to the API (the deploy workflow sets VITE_SYNC=on). */
export const SYNC_ENABLED = import.meta.env.VITE_SYNC === 'on';
const BATCH = 200;

export type SyncState = 'off' | 'syncing' | 'synced' | 'offline' | 'signed-out' | 'not-configured' | 'error';
export interface SyncStatus { state: SyncState; at?: number; message?: string }

let status: SyncStatus = { state: SYNC_ENABLED ? 'syncing' : 'off' };
const listeners = new Set<() => void>();
const setStatus = (s: SyncStatus) => { status = s; listeners.forEach((l) => l()); };
export const useSyncStatus = () =>
  useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => status);

/** Bookkeeping fields every synced row has; everything else travels as `data`. */
interface SyncRow { id?: number; uid?: string; updatedAt?: number; deleted?: boolean; dirty?: number; sample?: boolean }
interface Remote { uid: string; data: Record<string, unknown>; updatedAt: number; deleted: boolean }

interface Collection { name: string; table: Table<SyncRow, number>; sinceKey: string }
/** Looked up at sync time: `db` can be swapped for an in-memory fallback during startup. */
const collections = (): Collection[] => [
  // `since` (no suffix) predates multiple collections; kept so existing devices don't re-download.
  { name: 'fillups', table: db.fillups as unknown as Table<SyncRow, number>, sinceKey: 'since' },
  { name: 'places', table: db.places as unknown as Table<SyncRow, number>, sinceKey: 'since:places' },
];

function payload(f: SyncRow) {
  const { id: _id, dirty: _d, sample: _s, uid: _u, updatedAt: _t, deleted: _x, ...data } = f;
  return data;
}

type Outcome = 'ok' | 'signed-out' | 'not-configured' | 'error' | 'offline';

async function syncCollection(c: Collection): Promise<Outcome> {
  for (;;) {
    const pushing = (await c.table.where('dirty').equals(1).limit(BATCH).toArray()).filter((f) => !f.sample && f.uid);
    const since = ((await db.meta.get(c.sinceKey))?.value as number | undefined) ?? 0;
    let res: Response;
    try {
      res = await fetch('/api/sync', {
        method: 'POST',
        credentials: 'same-origin',
        redirect: 'manual', // an expired Access session answers with a redirect to the login page
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          collection: c.name,
          since,
          changes: pushing.map((f) => ({ uid: f.uid, data: payload(f), updatedAt: f.updatedAt ?? 0, deleted: !!f.deleted })),
        }),
      });
    } catch {
      return navigator.onLine ? 'error' : 'offline';
    }
    if (res.type === 'opaqueredirect' || res.status === 401 || res.status === 403) return 'signed-out';
    if (res.status === 503) return 'not-configured';
    if (!res.ok) return 'error';
    const body = (await res.json()) as { changes: Remote[]; version: number; more: boolean };

    await db.transaction('rw', c.table, db.meta, async () => {
      // Pushed rows are clean unless they were edited again while we were talking to the server.
      for (const p of pushing) {
        const cur = await c.table.get(p.id!);
        if (cur && cur.updatedAt === p.updatedAt) await c.table.update(p.id!, { dirty: 0 });
      }
      for (const r of body.changes) {
        const local = await c.table.where('uid').equals(r.uid).first();
        if (local?.dirty && (local.updatedAt ?? 0) > r.updatedAt) continue; // our newer edit wins; it goes up next round
        if (!local && r.deleted) continue;
        await c.table.put({ ...r.data, id: local?.id, uid: r.uid, updatedAt: r.updatedAt, deleted: r.deleted || undefined, dirty: 0 });
      }
      await db.meta.put({ key: c.sinceKey, value: body.version });
    });
    if (!body.more && pushing.length < BATCH) return 'ok';
  }
}

async function syncOnce(): Promise<void> {
  if (!navigator.onLine) return setStatus({ ...status, state: 'offline' });
  setStatus({ ...status, state: 'syncing' });
  for (const c of collections()) {
    const out = await syncCollection(c);
    if (out === 'ok') continue;
    if (out === 'error') return setStatus({ ...status, state: 'error', message: 'Could not reach the server.' });
    return setStatus({ ...status, state: out });
  }
  setStatus({ state: 'synced', at: Date.now() });
}

let running: Promise<void> | null = null;
let again = false;
/** Run a sync now (coalesces overlapping requests). */
export function syncNow(): Promise<void> {
  if (!SYNC_ENABLED) return Promise.resolve();
  if (running) { again = true; return running; }
  running = syncOnce()
    .catch((e) => setStatus({ ...status, state: 'error', message: String(e) }))
    .finally(() => {
      running = null;
      if (again) { again = false; void syncNow(); }
    });
  return running;
}

let timer: ReturnType<typeof setTimeout> | undefined;
export function startSync() {
  if (!SYNC_ENABLED) return;
  onLocalWrite(() => { clearTimeout(timer); timer = setTimeout(syncNow, 1500); });
  addEventListener('online', () => void syncNow());
  addEventListener('offline', () => setStatus({ ...status, state: 'offline' }));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void syncNow(); });
  setInterval(() => { if (document.visibilityState === 'visible') void syncNow(); }, 5 * 60_000);
  void syncNow();
}
