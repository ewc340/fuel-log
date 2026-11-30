import { useSyncExternalStore } from 'react';
import { addMany, db, removeSample } from './db';
import { sampleData } from './sample';
import { SYNC_ENABLED, startSync, syncNow } from './sync';

/**
 * Who is using the app on this device.
 * - local:     no sync backend (local dev, preview build): everything works on-device.
 * - signed-in: synced account; real data on this device or a valid session.
 * - guest:     not signed in and nothing of their own here yet: sample data, writes ask to sign in.
 */
export type AccountState = 'checking' | 'local' | 'signed-in' | 'guest';
interface Account { state: AccountState; email?: string; name?: string; prompt: boolean }

let account: Account = { state: SYNC_ENABLED ? 'checking' : 'local', prompt: false };
const listeners = new Set<() => void>();
const set = (patch: Partial<Account>) => { account = { ...account, ...patch }; listeners.forEach((l) => l()); };
export const useAccount = () =>
  useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => account);

async function whoAmI(): Promise<{ email: string; name?: string } | undefined> {
  try {
    const res = await fetch('/api/me', { credentials: 'same-origin', redirect: 'manual' });
    if (!res.ok) return undefined; // 401/403, or an opaque redirect to a sign-in page
    const me = (await res.json()) as { email?: string; name?: string };
    return me.email ? { email: me.email, name: me.name } : undefined;
  } catch {
    return undefined; // offline
  }
}

export async function initAccount() {
  if (!SYNC_ENABLED) return;
  const stored = (await db.meta.get('account'))?.value as string | undefined;
  const storedName = (await db.meta.get('accountName'))?.value as string | undefined;
  const hasOwnData = (await db.fillups.filter((f) => !f.sample && !f.deleted).count()) > 0;
  if (stored || hasOwnData) {
    // This device already belongs to someone: never drop them into the demo, even offline.
    set({ state: 'signed-in', email: stored, name: storedName });
    startSync();
    void whoAmI().then((me) => { if (me) void rememberAccount(me); });
    return;
  }
  const me = await whoAmI();
  if (me) {
    if ((await db.meta.get('guestDemo'))?.value) { await removeSample(); await db.meta.delete('guestDemo'); }
    await rememberAccount(me);
    set({ state: 'signed-in' });
    startSync();
    return;
  }
  // Guest: show what the app does with sample data. Sample rows never sync.
  if ((await db.fillups.filter((f) => !!f.sample).count()) === 0) {
    await addMany(sampleData());
    await db.meta.put({ key: 'guestDemo', value: true });
  }
  set({ state: 'guest' });
}

async function rememberAccount(me: { email: string; name?: string }) {
  await db.meta.put({ key: 'account', value: me.email });
  if (me.name) await db.meta.put({ key: 'accountName', value: me.name });
  set({ email: me.email, name: me.name });
}

/** Call before any write. Guests get the sign-in sheet instead; returns whether to proceed. */
export function requireAccount(): boolean {
  if (account.state !== 'guest') return true;
  set({ prompt: true });
  return false;
}
export const openSignIn = () => set({ prompt: true });
export const closeSignIn = () => set({ prompt: false });

/** Sign in with Google and come back to the same screen. */
export function signIn() {
  const to = /^#[a-z-]+$/.test(location.hash) ? location.hash : '';
  location.href = `/api/auth/google${to ? `?to=${encodeURIComponent(to)}` : ''}`;
}

/** Push anything pending, end the session on the server, and forget this device's copy. */
export async function signOut() {
  await syncNow();
  try { await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }); } catch { /* offline: cookie expires on its own */ }
  await db.transaction('rw', db.fillups, db.places, db.meta, async () => {
    await db.fillups.clear();
    await db.places.clear();
    await db.meta.clear();
  });
  try { localStorage.removeItem('fuel-log-draft'); } catch { /* storage blocked */ }
  location.href = '/';
}

/** Rows this device still has to upload (signing out would lose them if the upload fails). */
export const pendingChanges = async () =>
  (await db.fillups.where('dirty').equals(1).count()) + (await db.places.where('dirty').equals(1).count());
