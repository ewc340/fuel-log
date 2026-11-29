import { useMemo, useState } from 'react';
import { saveFillUp } from '../db';
import type { FillUp, FillUpWithStats } from '../types';
import { fixed, int, nowLocal, usd } from '../format';
import { Combo, type ComboOption } from './Combo';

interface Props { all: FillUpWithStats[]; editing?: FillUp; onDone: () => void }

const s = (n?: number) => (n == null ? '' : String(n));
const n = (v: string) => (v.trim() === '' ? undefined : Number(v));

export function LogForm({ all, editing, onDone }: Props) {
  const last = all.length ? all[all.length - 1] : undefined;
  const [f, setF] = useState(() => ({
    date: editing?.date ?? nowLocal(),
    odometer: s(editing?.odometer),
    gallons: s(editing?.gallons),
    price: s(editing?.pricePerGallon),
    total: s(editing?.totalCost),
    station: editing?.station ?? last?.station ?? '',
    city: editing?.city ?? last?.city ?? '',
    fullTank: editing?.fullTank ?? true,
    fromEmpty: editing?.fromEmpty ?? false,
    mpg: s(editing?.mpgDisplayed),
    dteBefore: s(editing?.dteBefore),
    dteAfter: s(editing?.dteAfter),
    notes: editing?.notes ?? '',
  }));
  // Total is auto-calculated until the user types into it themselves.
  const [totalTouched, setTotalTouched] = useState(!!editing);
  const [error, setError] = useState('');

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const v = e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value;
    setF((p) => {
      const next = { ...p, [k]: v };
      if (!totalTouched && (k === 'gallons' || k === 'price')) {
        const g = Number(next.gallons), pr = Number(next.price);
        next.total = g && pr ? (g * pr).toFixed(2) : '';
      }
      return next;
    });
  };

  const setVal = (k: 'station' | 'city') => (v: string) => setF((p) => ({ ...p, [k]: v }));

  // Past station + city pairs, most-used first (ties: most recent first).
  const places = useMemo(() => {
    const m = new Map<string, { station: string; city?: string; count: number; last: string }>();
    for (const r of all) {
      if (!r.station) continue;
      const key = `${r.station.toLowerCase()}|${(r.city ?? '').toLowerCase()}`;
      const p = m.get(key) ?? { station: r.station, city: r.city, count: 0, last: '' };
      p.count++;
      if (r.date > p.last) p.last = r.date;
      m.set(key, p);
    }
    return [...m.values()].sort((a, b) => b.count - a.count || b.last.localeCompare(a.last));
  }, [all]);
  const stationOptions: ComboOption[] = places.map((p) => ({ key: `${p.station}|${p.city ?? ''}`, value: p.station, sub: p.city }));
  const cityOptions: ComboOption[] = useMemo(() => {
    const st = f.station.trim().toLowerCase();
    const seen = new Set<string>();
    return [...places]
      .sort((a, b) => Number(b.station.toLowerCase() === st) - Number(a.station.toLowerCase() === st))
      .filter((p) => p.city && !seen.has(p.city.toLowerCase()) && seen.add(p.city.toLowerCase()))
      .map((p) => ({ key: p.city!, value: p.city! }));
  }, [places, f.station]);
  const pickPlace = (station: string, city?: string) => setF((p) => ({ ...p, station, city: city ?? p.city }));
  const atStation = [...all].reverse().find((r) => f.station && r.station?.toLowerCase() === f.station.trim().toLowerCase());
  const lastPrice = atStation ?? last;
  const lastMpg = [...all].reverse().find((r) => r.mpgDisplayed != null);
  const prevForPreview = editing ? all.filter((r) => r.odometer < editing.odometer).pop() : last;
  const miles = n(f.odometer) != null && prevForPreview ? n(f.odometer)! - prevForPreview.odometer : undefined;
  const estMpg = miles && miles > 0 && Number(f.gallons) ? miles / Number(f.gallons) : undefined;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const g = n(f.gallons), pr = n(f.price), t = n(f.total), odo = n(f.odometer);
    let gallons = g, price = pr, total = t;
    if (price == null && gallons && total != null) price = +(total / gallons).toFixed(3);
    if (gallons == null && price && total != null) gallons = +(total / price).toFixed(3);
    if (total == null && gallons != null && price != null) total = +(gallons * price).toFixed(2);
    if (!f.date || odo == null || gallons == null || price == null || total == null) {
      setError('Date, odometer, and two of gallons / price / total are required.');
      return;
    }
    const row: FillUp = {
      date: f.date, odometer: odo, gallons, pricePerGallon: price, totalCost: total,
      station: f.station.trim() || undefined, city: f.city.trim() || undefined,
      fullTank: f.fullTank, fromEmpty: f.fromEmpty,
      mpgDisplayed: n(f.mpg), dteBefore: n(f.dteBefore), dteAfter: n(f.dteAfter),
      notes: f.notes.trim() || undefined, createdAt: editing?.createdAt ?? Date.now(),
    };
    // Keep the identity fields of an edited row; drop derived stats.
    await saveFillUp(editing ? { ...row, id: editing.id, uid: editing.uid, sample: editing.sample } : row);
    onDone();
  }

  return (
    <form className="card form" onSubmit={save}>
      <h2>{editing ? 'Edit fill-up' : 'Log a fill-up'}</h2>
      <fieldset>
        <legend>At the pump</legend>
        <label className="wide">Date &amp; time<input type="datetime-local" value={f.date} id="date" onChange={set('date')} required /></label>
        {places.length > 0 && (
          <div className="wide chips" role="group" aria-label="Your usual stations">
            {places.slice(0, 4).map((p) => {
              const on = f.station.toLowerCase() === p.station.toLowerCase() && (f.city ?? '').toLowerCase() === (p.city ?? '').toLowerCase();
              return (
                <button type="button" key={`${p.station}|${p.city}`} className={on ? 'chip on' : 'chip'} aria-pressed={on} onClick={() => pickPlace(p.station, p.city)}>
                  {p.station}{p.city && <span className="muted"> · {p.city}</span>}
                </button>
              );
            })}
          </div>
        )}
        <Combo id="station" label="Station" value={f.station} onChange={setVal('station')} options={stationOptions} onPick={(o) => pickPlace(o.value, o.sub)} placeholder="Costco" />
        <Combo id="city" label="City" value={f.city} onChange={setVal('city')} options={cityOptions} placeholder="City" />
        <label>Odometer<input inputMode="numeric" value={f.odometer} id="odometer" onChange={set('odometer')} placeholder={last ? `> ${int(last.odometer)}` : 'mi'} required /></label>
        <label>Gallons<input inputMode="decimal" value={f.gallons} id="gallons" onChange={set('gallons')} placeholder="11.3" /></label>
        <label>Price / gal<input inputMode="decimal" value={f.price} id="price" onChange={set('price')} placeholder={lastPrice ? String(lastPrice.pricePerGallon) : '4.859'} />{lastPrice && <span className="field-hint">last {usd(lastPrice.pricePerGallon, 3)}{atStation ? ` at ${atStation.station}` : ''}</span>}</label>
        <label>Total $<input id="total" inputMode="decimal" value={f.total} onChange={(e) => { setTotalTouched(true); set('total')(e); }} placeholder="auto" /></label>
        <label className="check"><input id="full-tank" type="checkbox" checked={f.fullTank} onChange={set('fullTank')} /> Filled to full</label>
        <label className="check"><input id="from-empty" type="checkbox" checked={f.fromEmpty} onChange={set('fromEmpty')} /> Added from empty</label>
      </fieldset>
      <fieldset>
        <legend>From the dashboard <span className="muted">(optional)</span></legend>
        <label>MPG shown<input inputMode="decimal" value={f.mpg} id="mpg" onChange={set('mpg')} placeholder={lastMpg ? String(lastMpg.mpgDisplayed) : '40.7'} /></label>
        <label>Range before<input inputMode="numeric" value={f.dteBefore} id="dte-before" onChange={set('dteBefore')} placeholder="mi" /></label>
        <label>Range after<input inputMode="numeric" value={f.dteAfter} id="dte-after" onChange={set('dteAfter')} placeholder="mi" /></label>
        <label className="wide">Notes<textarea rows={2} value={f.notes} id="notes" onChange={set('notes')} /></label>
      </fieldset>
      {miles != null && (
        <p className="hint">
          {miles > 0 ? <>{int(miles)} mi since last fill-up{estMpg && f.fullTank ? <> · ≈ <strong>{fixed(estMpg)} MPG</strong></> : null}</> : <>Odometer is not above the previous fill-up ({int(prevForPreview!.odometer)}).</>}
        </p>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        {editing && <button type="button" className="ghost" onClick={onDone}>Cancel</button>}
        <button type="submit" className="primary">{editing ? 'Save changes' : 'Save fill-up'}</button>
      </div>
    </form>
  );
}
