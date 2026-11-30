import { useState } from 'react';
import { addMany, deleteAll, liveRows, removeSample } from '../db';
import { ConfirmButton } from './ConfirmButton';
import { SYNC_ENABLED } from '../sync';
import { openSignIn, pendingChanges, requireAccount, signOut, useAccount } from '../account';
import { CSV_COLUMNS, parseFiles, toCsv, type ParsedRow } from '../importers';
import { sampleData } from '../sample';
import { int, shortDate, usd } from '../format';

const EMBEDDED = import.meta.env.MODE === 'artifact';

/** Save a file; in the hosted preview (where downloads are blocked) copy it to the clipboard instead. */
async function deliver(name: string, text: string, type: string): Promise<string> {
  if (EMBEDDED) {
    try { await navigator.clipboard.writeText(text); return `Copied ${name} to the clipboard. Paste it into a file or note.`; }
    catch { return 'Copying was blocked in this preview. Use the installed app to export.'; }
  }
  download(name, text, type);
  return `Downloaded ${name}.`;
}

function download(name: string, text: string, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function ImportView({ count }: { count: number }) {
  const { state: account, email, name } = useAccount();
  const guest = account === 'guest';
  const [unsynced, setUnsynced] = useState<number | null>(null);
  const [parsed, setParsed] = useState<ParsedRow[] | null>(null);
  const [msg, setMsg] = useState('');
  const [drag, setDrag] = useState(false);

  const load = async (files: FileList | null) => {
    if (!files?.length) return;
    setMsg('');
    setParsed(await parseFiles([...files]));
  };
  const good = parsed?.filter((p) => p.row) ?? [];
  const bad = parsed?.filter((p) => !p.row) ?? [];

  async function commit() {
    if (!requireAccount()) return;
    const { added, skipped } = await addMany(good.map((p) => p.row!));
    setMsg(`Imported ${added} fill-up${added === 1 ? '' : 's'}${skipped ? `, skipped ${skipped} duplicate${skipped === 1 ? '' : 's'}` : ''}.`);
    setParsed(null);
  }

  return (
    <>
      <div className="card">
        <h2>Backfill</h2>
        <p className="muted">
          Drop a <strong>CSV</strong> (one row per fill-up) or select your <strong>Obsidian notes</strong> (.md files with the
          frontmatter fields). Headers are matched loosely: <code>mileage</code> or <code>odometer</code>, <code>date_gas_added</code> or <code>date</code>, etc.
          Any two of gallons / price / total is enough; mileage is optional. Rows with the same date and odometer as an existing entry are skipped.
        </p>
        <label
          className={`drop ${drag ? 'over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); load(e.dataTransfer.files); }}
        >
          <input type="file" multiple accept=".csv,.tsv,.txt,.md,.markdown,text/csv,text/markdown" onChange={(e) => load(e.target.files)} />
          <strong>Choose files</strong> or drop them here
          <span className="muted small">.csv or .md · multiple files OK</span>
        </label>
        <div className="actions left">
          <button className="ghost" onClick={async () => setMsg(await deliver('fuel-log-template.csv', CSV_COLUMNS.join(',') + '\n2026-11-18 13:56,28691,11.3,4.859,54.91,Costco,City of Industry,true,true,40.7,18,523,\n', 'text/csv'))}>{EMBEDDED ? 'Copy CSV template' : 'Download CSV template'}</button>
        </div>
        {msg && <p className="ok" role="status">{msg}</p>}
      </div>

      {parsed && (
        <div className="card">
          <h2>Preview <span className="muted">· {good.length} ready{bad.length ? `, ${bad.length} with problems` : ''}</span></h2>
          {bad.length > 0 && (
            <ul className="errors">
              {bad.map((b, i) => <li key={i}><strong>{b.source}</strong>: {b.errors.join('; ')}</li>)}
            </ul>
          )}
          {good.length > 0 && (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Date</th><th>Station</th><th className="num">Odometer</th><th className="num">Gal</th><th className="num">$/gal</th><th className="num">Total</th></tr></thead>
                <tbody>
                  {good.slice(0, 50).map((p, i) => (
                    <tr key={i}>
                      <td>{shortDate(p.row!.date)}</td><td>{p.row!.station ?? '—'}</td><td className="num">{int(p.row!.odometer)}</td>
                      <td className="num">{p.row!.gallons}</td><td className="num">{usd(p.row!.pricePerGallon, 3)}</td><td className="num">{usd(p.row!.totalCost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {good.length > 50 && <p className="muted small">…and {good.length - 50} more</p>}
            </div>
          )}
          <div className="actions">
            <button className="ghost" onClick={() => setParsed(null)}>Cancel</button>
            <button className="primary" disabled={!good.length} onClick={commit}>Import {good.length} fill-up{good.length === 1 ? '' : 's'}</button>
          </div>
        </div>
      )}

      <div className="card">
        <h2>Your data</h2>
        <p className="muted">{count} fill-ups stored in this browser{SYNC_ENABLED ? ' and synced to your account' : ''}. Export regularly as a backup — the export re-imports cleanly.</p>
        <div className="actions left wrap">
          <button className="ghost" disabled={!count} onClick={async () => setMsg(await deliver(`fuel-log-${new Date().toISOString().slice(0, 10)}.csv`, toCsv((await liveRows()).sort((a, b) => a.date.localeCompare(b.date))), 'text/csv'))}>{EMBEDDED ? 'Copy all as CSV' : 'Export CSV'}</button>
          {!guest && <button className="ghost" onClick={async () => { const r = await addMany(sampleData()); setMsg(`Loaded ${r.added} sample fill-ups.`); }}>Load sample data</button>}
          {!guest && <button className="ghost" disabled={!count} onClick={async () => { const n = await removeSample(); setMsg(`Removed ${n} sample fill-ups.`); }}>Remove sample data</button>}
          {!guest && <ConfirmButton className="ghost danger" disabled={!count} label="Delete everything" question={`Delete all ${count} fill-ups, including on your other devices?`} onConfirm={() => deleteAll()} />}
        </div>
      </div>

      {account === 'signed-in' && (
        <div className="card">
          <h2>Account</h2>
          <p className="muted">Signed in{email ? <> as <strong>{name ? `${name} (${email})` : email}</strong></> : ''}. Your fill-ups are stored in your account and sync to any device you sign in on.</p>
          <div className="actions left wrap">
            {unsynced === null ? (
              <button className="ghost" onClick={async () => setUnsynced(await pendingChanges())}>Sign out</button>
            ) : (
              <span className="confirm">
                <span className="small">{unsynced ? `${unsynced} change${unsynced === 1 ? " hasn't" : "s haven't"} synced yet and will be lost. Sign out anyway?` : 'Sign out and remove your fill-ups from this device? They stay in your account.'}</span>
                <button className="ghost danger" onClick={() => void signOut()}>Sign out</button>
                <button className="link" onClick={() => setUnsynced(null)}>Cancel</button>
              </span>
            )}
          </div>
        </div>
      )}
      {guest && (
        <div className="card">
          <h2>Account</h2>
          <p className="muted">You're exploring with sample data. Sign in to import your own history and keep it synced.</p>
          <div className="actions left"><button className="primary" onClick={openSignIn}>Sign in</button></div>
        </div>
      )}
    </>
  );
}
