import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { placeUid, removePlace, setPlace } from '../db';
import type { PlaceInfo } from '../places';

const PIN = 'M12 17v5M9 3h6l-1 6 3 3v2H7v-2l3-3-1-6Z';
const EYE_OFF = 'M3 3l18 18M10.6 6.1A9.8 9.8 0 0 1 12 6c5 0 9 6 9 6a17 17 0 0 1-2.6 3.2M6.6 6.6C4.3 8.1 3 12 3 12s4 6 9 6a8.8 8.8 0 0 0 4.4-1.2M9.9 9.9a3 3 0 0 0 4.2 4.2';
const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
const lastLabel = (d?: string) => (d ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '');

/** Pin, hide and add stations. Opened from the Log form; changes sync like fill-ups. */
export function StationsSheet({ places, onClose }: { places: PlaceInfo[]; onClose: () => void }) {
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [msg, setMsg] = useState('');
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [onClose]);

  const shown = places.filter((p) => !p.hidden);
  const hidden = places.filter((p) => p.hidden);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const existing = places.find((p) => p.uid === placeUid(name, city));
    await setPlace(name, city, { custom: existing ? existing.custom || existing.visits === 0 : true, hidden: false });
    setMsg(existing ? `${existing.station} is in your list${existing.hidden ? ' again' : ''}.` : `Added ${name.trim()}.`);
    setName('');
    setCity('');
  }

  const row = (p: PlaceInfo) => (
    <li key={p.uid} className={`place ${p.hidden ? 'is-hidden' : ''}`}>
      <div className="place-text">
        <div className="place-name">{p.station}{p.city && <span className="muted"> · {p.city}</span>}</div>
        <div className="place-meta">
          {p.visits ? `${p.visits} fill-up${p.visits === 1 ? '' : 's'} · last ${lastLabel(p.lastVisit)}` : 'Added by you · no fill-ups yet'}
        </div>
      </div>
      <div className="place-actions">
        {p.hidden ? (
          <button type="button" className="ghost small-btn" onClick={() => setPlace(p.station, p.city, { hidden: false })}>Show</button>
        ) : (
          <>
            <button type="button" className={`icon-btn ${p.pinned ? 'on' : ''}`} aria-pressed={p.pinned} aria-label={`${p.pinned ? 'Unpin' : 'Pin'} ${p.station}`} title={p.pinned ? 'Pinned to quick picks' : 'Pin to quick picks'} onClick={() => setPlace(p.station, p.city, { pinned: !p.pinned })}>
              <Icon d={PIN} />
            </button>
            {p.custom && p.visits === 0 ? (
              <button type="button" className="ghost small-btn danger" onClick={() => removePlace(p.uid)}>Remove</button>
            ) : (
              <button type="button" className="icon-btn" aria-label={`Hide ${p.station}`} title="Hide from suggestions" onClick={() => setPlace(p.station, p.city, { hidden: true, pinned: false })}>
                <Icon d={EYE_OFF} />
              </button>
            )}
          </>
        )}
      </div>
    </li>
  );

  // Portalled to <body>: the Log form is itself a <form>, and forms can't nest.
  return createPortal(
    <div className="sheet-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="stations-title">
        <div className="sheet-head">
          <h2 id="stations-title">Your stations</h2>
          <button ref={closeRef} type="button" className="link" onClick={onClose}>Done</button>
        </div>
        <p className="muted small">
          Pin the stations you want as quick picks. With nothing pinned, the app suggests the ones you've used most lately.
          Hidden stations aren't suggested at all; their past fill-ups stay in your history.
        </p>

        <form className="add-place" onSubmit={add}>
          <div className="field">
            <label htmlFor="new-station">Station</label>
            <div className="input-wrap"><input id="new-station" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" /></div>
          </div>
          <div className="field">
            <label htmlFor="new-city">City</label>
            <div className="input-wrap"><input id="new-city" value={city} onChange={(e) => setCity(e.target.value)} autoComplete="off" /></div>
          </div>
          <button type="submit" className="primary" disabled={!name.trim()}>Add</button>
        </form>
        {msg && <p className="ok small" role="status">{msg}</p>}

        {shown.length > 0 ? <ul className="places">{shown.map(row)}</ul> : <p className="muted small places-empty">No stations yet. They appear here after your first fill-up, or add one above.</p>}

        {hidden.length > 0 && (
          <details className="hidden-places">
            <summary>Hidden ({hidden.length})</summary>
            <ul className="places">{hidden.map(row)}</ul>
          </details>
        )}
      </div>
    </div>,
    document.body,
  );
}
