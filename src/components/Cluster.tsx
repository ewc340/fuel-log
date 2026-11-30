import { useEffect, useState } from 'react';
import type { FillUpWithStats } from '../types';
import { byMonth, summarize, toTime } from '../metrics';
import { fixed, int, monthLabel, usd } from '../format';
import { InfoTip } from './InfoTip';

/* Gauge geometry: a 240° sweep, measured clockwise from 12 o'clock. */
const CX = 160, CY = 150, R = 118;
const START = -120, SWEEP = 240;
const polar = (deg: number, r: number) => {
  const a = (deg * Math.PI) / 180;
  return [CX + r * Math.sin(a), CY - r * Math.cos(a)] as const;
};
const arc = (from: number, to: number, r: number) => {
  const [x1, y1] = polar(from, r);
  const [x2, y2] = polar(to, r);
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
};

/** Scale from the driver's own MPG history, padded and snapped to 5s. */
function gaugeScale(all: FillUpWithStats[]) {
  const vals = all.flatMap((r) => [r.mpgComputed, r.mpgDisplayed]).filter((v): v is number => v != null && v > 0 && v < 150);
  if (!vals.length) return { min: 20, max: 50 };
  const lo = Math.floor((Math.min(...vals) - 2) / 5) * 5;
  const hi = Math.ceil((Math.max(...vals) + 2) / 5) * 5;
  return { min: Math.max(0, lo), max: Math.max(hi, lo + 15) };
}

function useSettled(target: number) {
  // The needle sweeps up from the scale's floor once, on first render; reduced motion skips it.
  const [v, setV] = useState(() =>
    typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches ? target : Number.NaN,
  );
  useEffect(() => {
    const id = requestAnimationFrame(() => setV(target));
    return () => cancelAnimationFrame(id);
  }, [target]);
  return v;
}

export function Cluster({ all, rows, rangeLabel }: { all: FillUpWithStats[]; rows: FillUpWithStats[]; rangeLabel: string }) {
  const s = summarize(rows);
  const { min, max } = gaugeScale(all);
  const angleOf = (mpg: number) => START + (Math.min(max, Math.max(min, mpg)) - min) / (max - min) * SWEEP;
  const mpg = s.avgMpg;
  const dash = s.avgDisplayedMpg;
  const settled = useSettled(mpg != null ? angleOf(mpg) : START);
  const needleAngle = Number.isNaN(settled) ? START : settled;

  const ticks: { v: number; major: boolean }[] = [];
  for (let v = min; v <= max; v++) ticks.push({ v, major: v % 5 === 0 });

  // Trip computer: this calendar month, independent of the range filter.
  const now = new Date();
  const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const thisKey = key(now);
  const lastKey = key(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  const month = byMonth(all).find((m) => m.month === thisKey);
  const prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
  const prevCut = new Date(now.getFullYear(), now.getMonth() - 1, now.getDate(), 23, 59, 59).getTime();
  const prevSoFar = all.filter((r) => { const t = toTime(r.date); return t >= prevStart && t <= prevCut; }).reduce((a, r) => a + r.totalCost, 0);
  const delta = month ? month.cost - prevSoFar : undefined;
  const lastFill = all[all.length - 1];
  const daysAgo = lastFill ? Math.floor((Date.now() - toTime(lastFill.date)) / 86_400_000) : undefined;
  const lastMonthName = monthLabel(lastKey).split(' ')[0];

  return (
    <section className="cluster" aria-label="Instrument cluster">
      <figure className="gauge">
        <svg viewBox="0 0 320 244" role="img" aria-label={mpg != null ? `Average ${fixed(mpg)} MPG over ${rangeLabel}${dash != null ? `; your dashboard averages ${fixed(dash)}` : ''}` : 'Not enough full fill-ups for MPG yet'}>
          <path className="g-track" d={arc(START, START + SWEEP, R)} />
          {mpg != null && <path className="g-value" pathLength={1} d={arc(START, angleOf(mpg), R)} />}
          {ticks.map(({ v, major }) => {
            const a = angleOf(v);
            const [x1, y1] = polar(a, R - 12);
            const [x2, y2] = polar(a, R - (major ? 26 : 18));
            const [lx, ly] = polar(a, R - 42);
            return (
              <g key={v}>
                <line className={major ? 'g-tick major' : 'g-tick'} x1={x1} y1={y1} x2={x2} y2={y2} />
                {major && <text className="g-num" x={lx} y={ly + 5} textAnchor="middle">{v}</text>}
              </g>
            );
          })}
          {dash != null && (() => {
            const a = angleOf(dash);
            const [x1, y1] = polar(a, R + 4);
            const [x2, y2] = polar(a, R + 16);
            return <line className="g-dash" x1={x1} y1={y1} x2={x2} y2={y2} />;
          })()}
          {mpg != null && (
            <g className="g-needle" style={{ transform: `rotate(${needleAngle}deg)`, transformOrigin: `${CX}px ${CY}px` }}>
              <line x1={CX} y1={CY + 12} x2={CX} y2={CY - R + 20} />
            </g>
          )}
          <circle className="g-hub" cx={CX} cy={CY} r="7" />
          <text className="g-readout" x={CX} y={CY + 68} textAnchor="middle">{mpg != null ? fixed(mpg) : '—'}</text>
          <text className="g-unit" x={CX} y={CY + 88} textAnchor="middle">MPG · {rangeLabel}</text>
        </svg>
        <figcaption className="gauge-legend">
          <span><i className="lg-needle" aria-hidden="true" />Calculated</span>
          {dash != null && <span><i className="lg-dash" aria-hidden="true" />Dash says {fixed(dash)}</span>}
          <InfoTip term="calculated MPG">
            <strong>Needle:</strong> Calculated from your own numbers: miles driven since the last full fill-up ÷ gallons added since then. Partial fills are counted in the next full one. <strong>Cyan mark:</strong> the average MPG your car's dashboard showed, for comparison.
          </InfoTip>
        </figcaption>
      </figure>

      <dl className="trip">
        <div className="trip-main">
          <dt>{now.toLocaleDateString('en-US', { month: 'long' })} so far</dt>
          <dd className="trip-big">{usd(month?.cost ?? 0)}</dd>
          {delta != null && Math.round(delta) !== 0 && (
            <dd className={`trip-delta ${delta > 0 ? 'up' : 'down'}`}>
              <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true"><path d={delta > 0 ? 'M5 1 9 8H1Z' : 'M5 9 1 2h8Z'} /></svg>
              {usd(Math.abs(delta), 0)} {delta > 0 ? 'more' : 'less'} than this point in {lastMonthName}
            </dd>
          )}
        </div>
        <div className="trip-row"><dt>Miles</dt><dd>{int(month?.miles ?? 0)}<span> mi</span></dd></div>
        <div className="trip-row"><dt>Fill-ups</dt><dd>{month?.fillups ?? 0}</dd></div>
        <div className="trip-row"><dt>Cost per mile <InfoTip term="cost per mile">Fuel spent ÷ miles driven over the selected range.</InfoTip></dt><dd>{s.costPerMile ? `${fixed(s.costPerMile * 100)}¢` : '—'}<span> {rangeLabel}</span></dd></div>
        {lastFill && (
          <div className="trip-row trip-last">
            <dt>Last fill-up</dt>
            <dd>
              {daysAgo === 0 ? 'Today' : daysAgo === 1 ? 'Yesterday' : `${daysAgo} days ago`}
              <span>{lastFill.station ? ` · ${lastFill.station}` : ''} · {usd(lastFill.pricePerGallon, 3)}/gal</span>
            </dd>
          </div>
        )}
      </dl>
    </section>
  );
}
