import { useEffect, useMemo, useState } from 'react';
import { deleteFillUp, saveFillUp } from '../db';
import { ConfirmButton } from './ConfirmButton';
import type { FillUp, FillUpWithStats } from '../types';
import { fixed, int, nowLocal, usd } from '../format';
import { Combo, type ComboOption } from './Combo';
import { Field } from './Field';
import { InfoTip } from './InfoTip';
import { requireAccount } from '../account';
import { fillThird, pumpMismatch, type PumpField } from '../pump';
import { StationsSheet } from './StationsSheet';
import { usePlaces } from '../places';

interface Props { all: FillUpWithStats[]; editing?: FillUp; onDone: () => void }

const s = (n?: number) => (n == null ? '' : String(n));
const n = (v: string) => (v.trim() === '' ? undefined : Number(v));
const whenLabel = (d: string) =>
  new Date(d).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

type FormState = ReturnType<typeof initialState>;
const initialState = (editing: FillUp | undefined, last: FillUp | undefined) => ({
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
});

/** A half-finished new entry survives the app being closed or reloaded (e.g. while you pump). */
const DRAFT_KEY = 'fuel-log-draft';
const DRAFT_MAX_AGE = 12 * 3600_000;
interface Draft { f: FormState; customDate: boolean; auto?: PumpField | null; savedAt: number }
function readDraft(): Draft | undefined {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null') as Draft | null;
    return d && Date.now() - d.savedAt < DRAFT_MAX_AGE ? d : undefined;
  } catch { return undefined; }
}
const clearDraft = () => { try { localStorage.removeItem(DRAFT_KEY); } catch { /* storage blocked */ } };
const hasInput = (f: FormState) =>
  [f.odometer, f.gallons, f.price, f.total, f.mpg, f.dteBefore, f.dteAfter, f.notes].some((v) => v.trim() !== '');

export function LogForm({ all, editing, onDone }: Props) {
  const last = all.length ? all[all.length - 1] : undefined;
  const [draft] = useState(() => (editing ? undefined : readDraft()));
  const [restoredAt, setRestoredAt] = useState(draft?.savedAt);
  const [f, setF] = useState<FormState>(() => draft?.f ?? initialState(editing, last));
  // New entries are timestamped "now" (at the moment you save) unless you pick another time.
  const [customDate, setCustomDate] = useState(draft?.customDate ?? !!editing);
  const [, tick] = useState(0);
  useEffect(() => {
    if (customDate) return;
    const t = setInterval(() => tick((x) => x + 1), 30_000);
    return () => clearInterval(t);
  }, [customDate]);
  // Total is calculated until you type into it yourself.
  // Which of gallons / price / total we calculated (shown as AUTO); the other two are yours.
  const [auto, setAuto] = useState<PumpField | null>(draft?.auto ?? null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (editing) return;
    try {
      if (hasInput(f)) localStorage.setItem(DRAFT_KEY, JSON.stringify({ f, customDate, auto, savedAt: Date.now() } satisfies Draft));
      else clearDraft();
    } catch { /* storage blocked: the form still works, it just won't survive a reload */ }
  }, [editing, f, customDate, auto]);

  const discardDraft = () => {
    clearDraft();
    setF(initialState(undefined, last));
    setCustomDate(false);
    setAuto(null);
    setRestoredAt(undefined);
  };

  const setField = (k: keyof typeof f, v: string | boolean) => {
    if (k === 'gallons' || k === 'price' || k === 'total') {
      const next = fillThird({ gallons: f.gallons, price: f.price, total: f.total, [k]: v as string }, auto, k);
      setF((p) => ({ ...p, ...next.values }));
      setAuto(next.auto);
      return;
    }
    setF((p) => ({ ...p, [k]: v }));
  };
  const autoTag = (k: PumpField) => auto === k && f[k] ? <span className="pump-tag">auto</span> : null;
  const mismatch = auto ? undefined : pumpMismatch({ gallons: f.gallons, price: f.price, total: f.total });
  const on = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setField(k, e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value);

  const { all: placeList, visible, quick, suggesting } = usePlaces(all);
  const [managing, setManaging] = useState(false);
  const stationOptions: ComboOption[] = visible.map((p) => ({ key: p.uid, value: p.station, sub: p.city }));
  const cityOptions: ComboOption[] = useMemo(() => {
    const st = f.station.trim().toLowerCase();
    const seen = new Set<string>();
    return [...visible]
      .sort((a, b) => Number(b.station.toLowerCase() === st) - Number(a.station.toLowerCase() === st))
      .filter((p) => p.city && !seen.has(p.city.toLowerCase()) && seen.add(p.city.toLowerCase()))
      .map((p) => ({ key: p.city!, value: p.city! }));
  }, [visible, f.station]);
  const pickPlace = (station: string, city?: string) => setF((p) => ({ ...p, station, city: city ?? p.city }));

  // Hints and checks compare with the fill-ups around the date being entered, not just the latest one.
  const backfilling = customDate;
  const refDate = customDate ? f.date : nowLocal();
  const others = editing ? all.filter((r) => r.id !== editing.id) : all;
  const earlier = others.filter((r) => r.date < refDate).reverse(); // newest first
  const prevOdo = earlier.find((r) => r.odometer != null);
  const nextOdo = others.find((r) => r.date > refDate && r.odometer != null);
  const atStation = earlier.find((r) => f.station && r.station?.toLowerCase() === f.station.trim().toLowerCase());
  const priceRef = atStation ?? earlier[0];
  const lastMpg = earlier.find((r) => r.mpgDisplayed != null);
  const odoNum = n(f.odometer);
  const miles = odoNum != null && prevOdo ? odoNum - prevOdo.odometer! : undefined;
  const pastNext = odoNum != null && nextOdo ? odoNum >= nextOdo.odometer! : false;
  const estMpg = miles && miles > 0 && Number(f.gallons) ? miles / Number(f.gallons) : undefined;
  const onDay = (d: string) => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const prevWord = backfilling || editing ? 'Previous' : 'Last';
  const blankOk = backfilling ? "Leave blank if you don't remember." : undefined;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!requireAccount()) return; // guests: the draft is kept while they sign in
    const odo = n(f.odometer);
    let gallons = n(f.gallons), price = n(f.price), total = n(f.total);
    if (price == null && gallons && total != null) price = +(total / gallons).toFixed(3);
    if (gallons == null && price && total != null) gallons = +(total / price).toFixed(3);
    if (total == null && gallons != null && price != null) total = +(gallons * price).toFixed(2);
    if (gallons == null || price == null || total == null) return setError('Enter two of gallons, price per gallon and total.');
    const row: FillUp = {
      date: customDate ? f.date : nowLocal(),
      odometer: odo, gallons, pricePerGallon: price, totalCost: total,
      station: f.station.trim() || undefined, city: f.city.trim() || undefined,
      fullTank: f.fullTank, fromEmpty: f.fromEmpty,
      mpgDisplayed: n(f.mpg), dteBefore: n(f.dteBefore), dteAfter: n(f.dteAfter),
      notes: f.notes.trim() || undefined, createdAt: editing?.createdAt ?? Date.now(),
    };
    // Keep the identity fields of an edited row; drop derived stats.
    await saveFillUp(editing ? { ...row, id: editing.id, uid: editing.uid, sample: editing.sample } : row);
    if (!editing) clearDraft();
    onDone();
  }


  return (
    <form className="card log" onSubmit={save} noValidate>
      <div className="log-head">
        <h2>{editing ? 'Edit fill-up' : 'Log a fill-up'}</h2>
        {customDate ? (
          <div className="when-edit">
            <input id="date" type="datetime-local" aria-label="Date and time" value={f.date} onChange={on('date')} />
            {!editing && <button type="button" className="link" onClick={() => setCustomDate(false)}>Use now</button>}
          </div>
        ) : (
          <div className="when">
            <span className="when-dot" aria-hidden="true" />
            <span><strong>Now</strong> · {whenLabel(nowLocal())}</span>
            <button type="button" className="link" onClick={() => { setField('date', nowLocal()); setCustomDate(true); }}>Change</button>
          </div>
        )}
      </div>
      {restoredAt && hasInput(f) && (
        <div className="draft-note" role="status">
          <span>Picked up where you left off at {new Date(restoredAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}.</span>
          <button type="button" className="link" onClick={discardDraft}>Start over</button>
        </div>
      )}

      <section className="block">
        <div className="block-title-row">
          <h3 className="block-title">Station</h3>
          <button type="button" className="link small" onClick={() => { if (requireAccount()) setManaging(true); }}>Edit stations</button>
        </div>
        {quick.length > 0 && (
          <div className="chips" role="group" aria-label={suggesting ? 'Suggested stations' : 'Pinned stations'}>
            {quick.map((p) => {
              const sel = f.station.toLowerCase() === p.station.toLowerCase() && f.city.toLowerCase() === (p.city ?? '').toLowerCase();
              return (
                <button type="button" key={p.uid} className={sel ? 'chip on' : 'chip'} aria-pressed={sel} onClick={() => pickPlace(p.station, p.city)}>
                  {p.station}{p.city && <span className="chip-sub"> · {p.city}</span>}
                </button>
              );
            })}
            {suggesting && <p className="chips-note">Suggested from your recent fill-ups. Pin your regulars in Edit stations.</p>}
          </div>
        )}
        <div className="two">
          <Combo id="station" label="Name" value={f.station} onChange={(v) => setField('station', v)} options={stationOptions} onPick={(o) => pickPlace(o.value, o.sub)} />
          <Combo id="city" label="City" value={f.city} onChange={(v) => setField('city', v)} options={cityOptions} />
        </div>
      </section>

      <section className="block step">
        <h3 className="block-title"><span className="step-num">1</span>Before you pump</h3>
        <Field
          id="odometer" label="Odometer" suffix="mi"
          hint={miles != null && miles <= 0
            ? <span className="warn-text">Not higher than the fill-up before it ({int(prevOdo!.odometer)} mi on {onDay(prevOdo!.date)}). Check for a typo.</span>
            : pastNext
              ? <span className="warn-text">Not lower than the fill-up after it ({int(nextOdo!.odometer)} mi on {onDay(nextOdo!.date)}). Check for a typo.</span>
              : miles != null
                ? <><strong>{int(miles)} mi</strong> since the previous fill-up{estMpg && f.fullTank ? <> · about <strong>{fixed(estMpg)} MPG</strong></> : null}</>
                : <>{prevOdo ? `${prevWord}: ${int(prevOdo.odometer)} mi. ` : ''}{blankOk}</>}
        >
          <input id="odometer" inputMode="numeric" autoComplete="off" value={f.odometer} onChange={on('odometer')} />
        </Field>
        <div className="two gap-top">
          <Field id="mpg" label="MPG shown" info={<InfoTip term="MPG shown">The average MPG your car's dashboard displays right now. The app compares it with the MPG it calculates from your fill-ups.</InfoTip>} hint={!f.mpg && blankOk ? blankOk : lastMpg ? `${prevWord}: ${lastMpg.mpgDisplayed}` : undefined}>
            <input id="mpg" inputMode="decimal" autoComplete="off" value={f.mpg} onChange={on('mpg')} />
          </Field>
          <Field id="dte-before" label="Range left" suffix="mi" info={<InfoTip term="range left">The distance-to-empty your dashboard shows before you pump. Used to check how accurate your car's range estimate is.</InfoTip>} hint={!f.dteBefore ? blankOk : undefined}>
            <input id="dte-before" inputMode="numeric" autoComplete="off" value={f.dteBefore} onChange={on('dteBefore')} />
          </Field>
        </div>
        <div className="toggles">
          <span className="toggle-row"><label className="switch"><input id="from-empty" type="checkbox" checked={f.fromEmpty} onChange={on('fromEmpty')} /><span className="track" aria-hidden="true" /><span>Added from empty</span></label><InfoTip term="added from empty">Turn on if the tank was nearly empty (fuel light on). It's a note for your records and doesn't change any numbers.</InfoTip></span>
        </div>
      </section>

      <section className="block step">
        <h3 className="block-title"><span className="step-num">2</span>At the pump <InfoTip term="the pump readout">Type any two of gallons, price per gallon and total sale; the third is calculated and marked AUTO. Type over it to use your own number.</InfoTip></h3>
      <div className="pump" role="group" aria-label="Pump readout">
        <div className="pump-total">
          <label htmlFor="total">Total sale {autoTag('total')}</label>
          <div className="pump-input big">
            <span aria-hidden="true">$</span>
            <input id="total" inputMode="decimal" autoComplete="off" value={f.total} onChange={on('total')} />
          </div>
        </div>
        <div className="pump-pair">
          <div>
            <label htmlFor="gallons">Gallons {autoTag('gallons')}</label>
            <div className="pump-input"><input id="gallons" inputMode="decimal" autoComplete="off" value={f.gallons} onChange={on('gallons')} /></div>
          </div>
          <div>
            <label htmlFor="price">Price / gal {autoTag('price')}</label>
            <div className="pump-input"><span aria-hidden="true">$</span><input id="price" inputMode="decimal" autoComplete="off" value={f.price} onChange={on('price')} /></div>
          </div>
        </div>
        {mismatch != null && (
          <p className="pump-warn" role="status">
            These don't add up: {f.gallons} gal × ${f.price} = {usd(mismatch)}. Check one of them.
          </p>
        )}
        {priceRef && !f.price && (
          <button type="button" className="pump-hint" onClick={() => setField('price', String(priceRef.pricePerGallon))}>
            Use {usd(priceRef.pricePerGallon, 3)} · {backfilling ? 'price before this date' : 'last price'}{atStation ? ` at ${atStation.station}` : ''}
          </button>
        )}
      </div>
      </section>

      <section className="block step">
        <h3 className="block-title"><span className="step-num">3</span>After pumping</h3>
        <div className="half">
          <Field id="dte-after" label="Range now" suffix="mi" info={<InfoTip term="range now">The distance-to-empty your dashboard shows after pumping.</InfoTip>} hint={f.dteBefore && f.dteAfter && Number(f.dteAfter) > Number(f.dteBefore) ? <>+{int(Number(f.dteAfter) - Number(f.dteBefore))} mi of range added</> : !f.dteAfter ? blankOk : undefined}>
            <input id="dte-after" inputMode="numeric" autoComplete="off" value={f.dteAfter} onChange={on('dteAfter')} />
          </Field>
        </div>
        <div className="toggles">
          <span className="toggle-row"><label className="switch"><input id="full-tank" type="checkbox" checked={f.fullTank} onChange={on('fullTank')} /><span className="track" aria-hidden="true" /><span>Filled to full</span></label><InfoTip term="filled to full">Leave on if you pumped until the nozzle clicked off. Turn off for a partial fill; its gallons are added into the next full fill-up so MPG stays accurate.</InfoTip></span>
        </div>
      </section>

      <details className="block more" open={!!f.notes}>
        <summary><h3 className="block-title">Notes</h3><span className="muted small">Optional</span></summary>
        <Field id="notes" label="Notes">
          <textarea id="notes" rows={2} value={f.notes} onChange={on('notes')} />
        </Field>
      </details>

      {managing && <StationsSheet places={placeList} onClose={() => setManaging(false)} />}
      {error && <p className="error" role="alert">{error}</p>}
      <div className={`actions form-actions ${editing ? 'editing' : ''}`}>
        <button type="submit" className="primary wide-btn">{editing ? 'Save changes' : 'Save fill-up'}</button>
        {editing && <button type="button" className="ghost cancel-btn" onClick={onDone}>Cancel</button>}
        {editing && (
          <div className="delete-slot">
            <ConfirmButton className="link danger" label="Delete fill-up" question="Delete this fill-up?" onConfirm={async () => { if (!requireAccount()) return; await deleteFillUp(editing.id!); onDone(); }} />
          </div>
        )}
      </div>
    </form>
  );
}
