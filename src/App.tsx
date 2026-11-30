import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { liveRows, memoryOnly, removeSample } from './db';
import { SyncBadge } from './components/SyncBadge';
import { SignInSheet } from './components/SignInSheet';
import { openSignIn, useAccount } from './account';
import icon from './icon.svg';
import { withStats } from './metrics';
import type { FillUp } from './types';
import { Dashboard } from './components/Dashboard';
import { LogForm } from './components/LogForm';
import { History } from './components/History';
import { ImportView } from './components/ImportView';

type Tab = 'dashboard' | 'log' | 'history' | 'import';
const ICONS: Record<Tab, string> = {
  dashboard: 'M4 19V11M10 19V5M16 19v-6M3 21h18',
  log: 'M12 5v14M5 12h14',
  history: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  import: 'M12 4v11m0 0-4-4m4 4 4-4M5 20h14',
};
const TABS: { id: Tab; label: string }[] = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'history', label: 'History' },
  { id: 'log', label: 'Log' },
  { id: 'import', label: 'Import' },
];
const SIGNIN_ERRORS: Record<string, string> = {
  cancelled: 'Sign-in was cancelled. You can try again any time.',
  expired: 'That sign-in link expired. Please try signing in again.',
  unverified: "That Google account's email isn't verified, so it can't be used to sign in.",
  not_allowed: "That Google account isn't allowed to use this app.",
  not_configured: "Sign-in isn't set up on this server yet.",
  google_error: "Google sign-in didn't complete. Please try again.",
};
const Icon = ({ d, size = 22 }: { d: string; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);

export default function App() {
  const [tab, setTab] = useState<Tab>(() => {
    const h = location.hash.slice(1) as Tab;
    return TABS.some((t) => t.id === h) ? h : 'dashboard';
  });
  const [editing, setEditing] = useState<FillUp | undefined>();
  const raw = useLiveQuery(liveRows, []);
  const all = useMemo(() => withStats(raw ?? []), [raw]);
  const sampleCount = useMemo(() => all.filter((r) => r.sample).length, [all]);
  const { state: accountState } = useAccount();
  const [signinError] = useState(() => {
    const reason = new URLSearchParams(location.search).get('signin');
    if (reason) { try { history.replaceState(null, '', location.pathname + location.hash); } catch { /* sandboxed */ } }
    return reason ? SIGNIN_ERRORS[reason] ?? SIGNIN_ERRORS.google_error : undefined;
  });
  const guest = accountState === 'guest';

  const go = (t: Tab) => {
    setTab(t);
    setEditing(undefined);
    try { history.replaceState(null, '', `#${t}`); } catch { /* sandboxed frame */ }
    window.scrollTo(0, 0);
  };

  return (
    <div className="app">
      <a className="skip" href="#main">Skip to content</a>
      <header className="top">
        <h1 className="brand"><img src={icon} alt="" width={30} height={30} /><span>Fuel Log</span></h1>
        <nav className="tabs-top" aria-label="Sections">
          {TABS.filter((t) => t.id !== 'log').map((t) => (
            <a key={t.id} href={`#${t.id}`} className={tab === t.id && !editing ? 'on' : ''} aria-current={tab === t.id ? 'page' : undefined} onClick={(e) => { e.preventDefault(); go(t.id); }}>{t.label}</a>
          ))}
        </nav>
        <div className="top-right">
          <SyncBadge />
          <button className="primary log-btn" onClick={() => go('log')}><Icon d={ICONS.log} size={18} /> Log fill-up</button>
        </div>
      </header>
      <main id="main" tabIndex={-1}>
        {memoryOnly && <div className="notice">This browser is blocking storage, so entries last only until you close the page.</div>}
        {signinError && <div className="notice warn" role="alert">{signinError}</div>}
        {guest && !editing && (
          <div className="notice guest">
            <span>You're looking at <strong>sample data</strong>. Sign in to log your own fill-ups and sync them across devices.</span>
            <button className="primary small-btn" onClick={openSignIn}>Sign in</button>
          </div>
        )}
        {!guest && sampleCount > 0 && !editing && (
          <div className="notice">
            <span>Showing {sampleCount} sample fill-ups so you can explore. Your own entries stay when you remove them.</span>
            <button className="ghost small-btn" onClick={() => removeSample()}>Remove sample data</button>
          </div>
        )}
        {raw === undefined ? null : editing ? (
          <LogForm key={editing.id} all={all} editing={editing} onDone={() => setEditing(undefined)} />
        ) : tab === 'dashboard' ? (
          <Dashboard all={all} onLog={() => go('log')} />
        ) : tab === 'log' ? (
          <LogForm key="new" all={all} onDone={() => go('history')} />
        ) : tab === 'history' ? (
          <History rows={all} onEdit={setEditing} />
        ) : (
          <ImportView count={all.length} />
        )}
      </main>
      <SignInSheet />
      <nav className="tabbar" aria-label="Sections">
        {TABS.map((t) => (
          <a key={t.id} href={`#${t.id}`} className={`${t.id === 'log' ? 'tab-log' : ''} ${tab === t.id && !editing ? 'on' : ''}`} aria-current={tab === t.id ? 'page' : undefined} onClick={(e) => { e.preventDefault(); go(t.id); }}>
            <span className="tab-icon"><Icon d={ICONS[t.id]} size={t.id === 'log' ? 26 : 22} /></span>
            <span className="tab-label">{t.label}</span>
          </a>
        ))}
      </nav>
    </div>
  );
}
