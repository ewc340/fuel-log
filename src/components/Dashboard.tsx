import { useMemo, useState } from 'react';
import {
  Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipProps,
} from 'recharts';
import type { FillUpWithStats } from '../types';
import { byMonth, byStation, summarize, toTime } from '../metrics';
import { fixed, int, monthLabel, shortDate, usd } from '../format';
import { useChartTheme, type ChartTheme } from '../theme';

const RANGES = [
  { id: '3m', label: '3M', months: 3 },
  { id: '6m', label: '6M', months: 6 },
  { id: '1y', label: '1Y', months: 12 },
  { id: 'ytd', label: 'YTD', months: 0 },
  { id: 'all', label: 'All', months: -1 },
] as const;
type RangeId = (typeof RANGES)[number]['id'];

function rangeStart(id: RangeId): number {
  const now = new Date();
  if (id === 'all') return -Infinity;
  if (id === 'ytd') return new Date(now.getFullYear(), 0, 1).getTime();
  const months = RANGES.find((r) => r.id === id)!.months;
  return new Date(now.getFullYear(), now.getMonth() - months, now.getDate()).getTime();
}

interface Row { label: string; value: string; color?: string }
function Tip({ active, rows, title }: { active?: boolean; rows: Row[]; title: string }) {
  if (!active || !rows.length) return null;
  return (
    <div className="tip">
      <div className="tip-title">{title}</div>
      {rows.map((r) => (
        <div className="tip-row" key={r.label}>
          {r.color && <span className="key" style={{ background: r.color }} />}
          <strong>{r.value}</strong> <span className="muted">{r.label}</span>
        </div>
      ))}
    </div>
  );
}

function axisProps(t: ChartTheme) {
  return { stroke: t.axis, tick: { fill: t.axis, fontSize: 12 }, tickLine: false, axisLine: { stroke: t.grid } } as const;
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}

export function Dashboard({ all }: { all: FillUpWithStats[] }) {
  const [range, setRange] = useState<RangeId>('1y');
  const t = useChartTheme();
  const rows = useMemo(() => {
    const start = rangeStart(range);
    return all.filter((r) => toTime(r.date) >= start);
  }, [all, range]);
  const s = useMemo(() => summarize(rows), [rows]);
  const months = useMemo(() => byMonth(rows), [rows]);
  const stations = useMemo(() => byStation(rows), [rows]);
  const series = rows.map((r) => ({ x: toTime(r.date), date: r.date, mpg: r.mpgComputed, dash: r.mpgDisplayed, price: r.pricePerGallon }));
  const accuracy = rows.map((r) => r.rangeAccuracy).filter((x): x is number => x != null);
  const avgAcc = accuracy.length ? accuracy.reduce((a, b) => a + b, 0) / accuracy.length : undefined;
  const dashBias = s.avgMpg && s.avgDisplayedMpg ? (s.avgDisplayedMpg / s.avgMpg - 1) * 100 : undefined;
  const timeAxis = { dataKey: 'x', type: 'number' as const, scale: 'time' as const, domain: ['dataMin', 'dataMax'] as [string, string], tickFormatter: (v: number) => new Date(v).toLocaleDateString('en-US', { month: 'short', year: '2-digit' }), minTickGap: 40 };

  if (!all.length) {
    return <div className="card empty">No fill-ups yet. Log one, or head to <strong>Import</strong> to backfill (or load sample data to explore).</div>;
  }

  return (
    <>
      <div className="filters" role="group" aria-label="Date range">
        {RANGES.map((r) => (
          <button key={r.id} className={range === r.id ? 'seg on' : 'seg'} aria-pressed={range === r.id} onClick={() => setRange(r.id)}>{r.label}</button>
        ))}
        <span className="muted small range-note">{rows.length} fill-ups{rows.length ? ` · ${shortDate(rows[0].date)} – ${shortDate(rows[rows.length - 1].date)}` : ''}</span>
      </div>

      <div className="stats">
        <Stat label="Spent" value={usd(s.totalCost, 0)} sub={`${fixed(s.totalGallons, 0)} gal over ${s.fillups} fill-ups`} />
        <Stat label="Miles driven" value={int(s.miles)} sub={s.avgDaysBetween ? `fill-up every ${fixed(s.avgDaysBetween, 0)} days` : undefined} />
        <Stat label="Fuel economy" value={s.avgMpg ? `${fixed(s.avgMpg)} MPG` : '—'} sub={dashBias != null ? `dash reads ${fixed(Math.abs(dashBias))}% ${dashBias >= 0 ? 'high' : 'low'}` : 'tank-to-tank'} />
        <Stat label="Cost per mile" value={s.costPerMile ? `${fixed(s.costPerMile * 100)}¢` : '—'} sub={s.avgPrice ? `avg ${usd(s.avgPrice, 3)}/gal` : undefined} />
      </div>

      <div className="grid">
        <section className="card chart">
          <h3>Fuel economy</h3>
          <div className="legend">
            <span><i className="line" style={{ background: t.s1 }} />Calculated (tank-to-tank)</span>
            <span><i className="line" style={{ background: t.s2 }} />Dashboard reading</span>
          </div>
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={series} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
              <CartesianGrid vertical={false} stroke={t.grid} />
              <XAxis {...axisProps(t)} {...timeAxis} />
              <YAxis {...axisProps(t)} domain={['dataMin - 2', 'dataMax + 2']} tickFormatter={(v) => Math.round(v).toString()} />
              <Tooltip cursor={{ stroke: t.axis, strokeWidth: 1 }} content={(p: TooltipProps<number, string>) => {
                const d = p.payload?.[0]?.payload;
                return <Tip active={p.active} title={d ? shortDate(d.date) : ''} rows={d ? [
                  { label: 'calculated MPG', value: fixed(d.mpg), color: t.s1 },
                  { label: 'dashboard MPG', value: fixed(d.dash), color: t.s2 },
                ] : []} />;
              }} />
              <Line dataKey="mpg" stroke={t.s1} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: t.surface, strokeWidth: 2 }} connectNulls isAnimationActive={false} />
              <Line dataKey="dash" stroke={t.s2} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: t.surface, strokeWidth: 2 }} connectNulls isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </section>

        <section className="card chart">
          <h3>Price per gallon</h3>
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={series} margin={{ top: 8, right: 12, bottom: 0, left: -4 }}>
              <CartesianGrid vertical={false} stroke={t.grid} />
              <XAxis {...axisProps(t)} {...timeAxis} />
              <YAxis {...axisProps(t)} domain={['dataMin - 0.2', 'dataMax + 0.2']} tickFormatter={(v) => `$${v.toFixed(2)}`} />
              <Tooltip cursor={{ stroke: t.axis, strokeWidth: 1 }} content={(p: TooltipProps<number, string>) => {
                const d = p.payload?.[0]?.payload;
                const r = d && rows.find((x) => x.date === d.date);
                return <Tip active={p.active} title={d ? shortDate(d.date) : ''} rows={d ? [{ label: r?.station ?? 'per gallon', value: usd(d.price, 3) }] : []} />;
              }} />
              <Line dataKey="price" stroke={t.s1} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: t.surface, strokeWidth: 2 }} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </section>

        <section className="card chart">
          <h3>Monthly spend</h3>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={months} margin={{ top: 8, right: 12, bottom: 0, left: -12 }} barCategoryGap={2}>
              <CartesianGrid vertical={false} stroke={t.grid} />
              <XAxis {...axisProps(t)} dataKey="month" tickFormatter={monthLabel} minTickGap={16} />
              <YAxis {...axisProps(t)} tickFormatter={(v) => `$${v}`} />
              <Tooltip cursor={{ fill: t.grid, opacity: 0.5 }} content={(p: TooltipProps<number, string>) => {
                const d = p.payload?.[0]?.payload;
                return <Tip active={p.active} title={d ? monthLabel(d.month) : ''} rows={d ? [{ label: `${d.fillups} fill-ups`, value: usd(d.cost) }] : []} />;
              }} />
              <Bar dataKey="cost" fill={t.s1} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </section>

        <section className="card chart">
          <h3>Miles driven per month</h3>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={months} margin={{ top: 8, right: 12, bottom: 0, left: -12 }} barCategoryGap={2}>
              <CartesianGrid vertical={false} stroke={t.grid} />
              <XAxis {...axisProps(t)} dataKey="month" tickFormatter={monthLabel} minTickGap={16} />
              <YAxis {...axisProps(t)} tickFormatter={(v) => int(v)} />
              <Tooltip cursor={{ fill: t.grid, opacity: 0.5 }} content={(p: TooltipProps<number, string>) => {
                const d = p.payload?.[0]?.payload;
                return <Tip active={p.active} title={d ? monthLabel(d.month) : ''} rows={d ? [{ label: 'miles', value: int(d.miles) }, { label: 'gallons', value: fixed(d.gallons) }] : []} />;
              }} />
              <Bar dataKey="miles" fill={t.s1} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </section>

        <section className="card">
          <h3>Stations</h3>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Station</th><th className="num">Visits</th><th className="num">Avg $/gal</th><th className="num">Spent</th></tr></thead>
              <tbody>
                {stations.map((x) => (
                  <tr key={x.station}><td>{x.station}</td><td className="num">{x.visits}</td><td className="num">{usd(x.avgPrice, 3)}</td><td className="num">{usd(x.spent, 0)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card">
          <h3>Range estimate</h3>
          {avgAcc ? (
            <>
              <div className="hero">{fixed(avgAcc * 100, 0)}%</div>
              <p className="muted">
                of the range your car promised after filling up was actually delivered (miles driven + range left at the next fill-up,
                averaged over {accuracy.length} tanks). {avgAcc >= 1.03 ? 'Your range estimate is conservative.' : avgAcc <= 0.97 ? 'Your range estimate runs optimistic — keep a buffer.' : 'Your range estimate is about right.'}
              </p>
            </>
          ) : <p className="muted">Log “range before” and “range after” to see how accurate your car’s range estimate is.</p>}
        </section>
      </div>
    </>
  );
}
