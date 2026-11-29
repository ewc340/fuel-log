import { useSyncExternalStore } from 'react';
import { db, onLocalWrite } from './db';
import type { FillUp } from './types';

/** Sync is on only in builds deployed next to the API (the deploy workflow sets VITE_SYNC=on). */
export const SYNC_ENABLED = import.meta.env.VITE_SYNC === 'on';
const COLLECTION = 'fillups';
const BATCH = 200;

export type SyncState = 'off' | 'syncing' | 'synced' | 'offline' | 'signed-out' | 'not-configured' | 'error';
export interface SyncStatus { state: SyncState; at?: number; message?: string }

let status: SyncStatus = { state: SYNC_ENABLED ? 'syncing' : 'off' };
const listeners = new Set<() => void>();
const setStatus = (s: SyncStatus) => { status = s; listeners.forEach((l) => l()); };
export const useSyncStatus = () =>
  useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => status);

/** Fields that travel to the server (device-local bookkeeping stays behind). */
function payload(f: FillUp) {
  const { id: _id, dirty: _d, sample: _s, uid: _u, updatedAt: _t, deleted: _x, ...data } = f;
  return data;
}

interface Remote { uid: string; data: Omit<FillUp, 'id'>; updatedAt: number; deleted: boolean }

async function syncOnce(): Promise<void> {
  if (!navigator.onLine) return setStatus({ ...status, state: 'offline' });
  setStatus({ ...status, state: 'syncing' });
  for (;;) {
    const pushing = (await db.fillups.where('dirty').equals(1).limit(BATCH).toArray()).filter((f) => !f.sample && f.uid);
    const since = ((await db.meta.get('since'))?.value as number | undefined) ?? 0;
    let res: Response;
    try {
      res = await fetch('/api/sync', {
        method: 'POST',
        credentials: 'same-origin',
        redirect: 'manual', // an expired Access session answers with a redirect to the login page
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          collection: COLLECTION,
          since,
          changes: pushing.map((f) => ({ uid: f.uid, data: payload(f), updatedAt: f.updatedAt ?? 0, deleted: !!f.deleted })),
        }),
      });
    } catch {
      return setStatus({ ...status, state: navigator.onLine ? 'error' : 'offline', message: 'Could not reach the server.' });
    }
    if (res.type === 'opaqueredirect' || res.status === 401 || res.status === 403) return setStatus({ ...status, state: 'signed-out' });
    if (res.status === 503) return setStatus({ ...status, state: 'not-configured' });
    if (!res.ok) return setStatus({ ...status, state: 'error', message: `Server error ${res.status}` });
    const body = (await res.json()) as { changes: Remote[]; version: number; more: boolean };

    await db.transaction('rw', db.fillups, db.meta, async () => {
      // Pushed rows are clean unless they were edited again while we were talking to the server.
      for (const p of pushing) {
        const cur = await db.fillups.get(p.id!);
        if (cur && cur.updatedAt === p.updatedAt) await db.fillups.update(p.id!, { dirty: 0 });
      }
      for (const r of body.changes) {
        const local = await db.fillups.where('uid').equals(r.uid).first();
        if (local?.dirty && (local.updatedAt ?? 0) > r.updatedAt) continue; // our newer edit wins; it goes up next round
        if (!local && r.deleted) continue;
        await db.fillups.put({ ...r.data, id: local?.id, uid: r.uid, updatedAt: r.updatedAt, deleted: r.deleted || undefined, dirty: 0 } as FillUp);
      }
      await db.meta.put({ key: 'since', value: body.version });
    });
    if (!body.more && pushing.length < BATCH) break;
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
