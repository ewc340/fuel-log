import { useEffect, useState } from 'react';
import { syncNow, useSyncStatus } from '../sync';
import { openSignIn, useAccount } from '../account';

function ago(t: number) {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
}

/** Small status pill in the header. Hidden when the build has no sync. */
export function SyncBadge() {
  const s = useSyncStatus();
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30_000); return () => clearInterval(t); }, []);
  const { state: account } = useAccount();
  if (account === 'guest') return <button type="button" className="sync signin-btn" onClick={openSignIn}>Sign in</button>;
  if (s.state === 'off' || account === 'checking') return null;
  if (s.state === 'signed-out') {
    // /api/login goes through the Access login, then back to the app.
    return <a className="sync bad" href="/api/login">Sign in to sync</a>;
  }
  const label = {
    syncing: 'Syncing…',
    synced: `Synced ${s.at ? ago(s.at) : ''}`,
    offline: 'Offline · saved on this device',
    'not-configured': 'Sync not set up yet',
    error: 'Sync failed · tap to retry',
  }[s.state];
  return (
    <button type="button" className={`sync ${s.state === 'error' ? 'bad' : s.state === 'synced' ? 'ok' : ''}`} title={s.message} onClick={() => void syncNow()}>
      <span className="dot" aria-hidden="true" />{label}
    </button>
  );
}
