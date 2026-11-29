import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { liveRows, memoryOnly, removeSample } from './db';
import { SyncBadge } from './components/SyncBadge';
import icon from './icon.svg';
import { withStats } from './metrics';
import type { FillUp } from './types';
import { Dashboard } from './components/Dashboard';
import { LogForm } from './components/LogForm';
import { History } from './components/History';
import { ImportView } from './components/ImportView';

type Tab = 'dashboard' | 'log' | 'history' | 'import';
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: 'M4 20V10M10 20V4M16 20v-7M22 20H2' },
  { id: 'log', label: 'Log', icon: 'M12 5v14M5 12h14' },
  { id: 'history', label: 'History', icon: 'M4 6h16M4 12h16M4 18h10' },
  { id: 'import', label: 'Import', icon: 'M12 3v12m0 0-4-4m4 4 4-4M4 17v3h16v-3' },
];

export default function App() {
  const [tab, setTab] = useState<Tab>(() => (location.hash.slice(1) as Tab) || 'dashboard');
  const [editing, setEditing] = useState<FillUp | undefined>();
  const raw = useLiveQuery(liveRows, []);
  const all = useMemo(() => withStats(raw ?? []), [raw]);

  const go = (t: Tab) => {
    setTab(t);
    setEditing(undefined);
    try { history.replaceState(null, '', `#${t}`); } catch { /* sandboxed frame */ }
    window.scrollTo(0, 0);
  };
  const sampleCount = useMemo(() => all.filter((r) => r.sample).length, [all]);

  return (
    <div className="app">
      <header className="top">
        <div className="brand"><img src={icon} alt="" width={28} height={28} /> Fuel Log</div>
        <SyncBadge />
        <nav className="tabs-top">
          {TABS.map((t) => <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => go(t.id)}>{t.label}</button>)}
        </nav>
      </header>
      <main>
        {memoryOnly && <div className="banner">This browser is blocking storage, so entries last only until you close the page.</div>}
        {sampleCount > 0 && !editing && (
          <div className="banner">
            <span>Showing {sampleCount} sample fill-ups so you can explore. Your own entries are kept when you remove them.</span>
            <button className="ghost" onClick={() => removeSample()}>Remove sample data</button>
          </div>
        )}
        {raw === undefined ? null : editing ? (
          <LogForm key={editing.id} all={all} editing={editing} onDone={() => setEditing(undefined)} />
        ) : tab === 'dashboard' ? (
          <Dashboard all={all} />
        ) : tab === 'log' ? (
          <LogForm key={all.length} all={all} onDone={() => go('history')} />
        ) : tab === 'history' ? (
          <History rows={all} onEdit={setEditing} />
        ) : (
          <ImportView count={all.length} />
        )}
      </main>
      <nav className="tabs-bottom">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => go(t.id)}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={t.icon} /></svg>
            {t.label}
          </button>
        ))}
      </nav>
    </div>
  );
}
