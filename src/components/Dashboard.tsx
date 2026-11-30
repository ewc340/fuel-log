import { useMemo, useState } from 'react';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipProps,
} from 'recharts';
import type { FillUpWithStats } from '../types';
import { byMonth, byStation, summarize, toTime } from '../metrics';
import { fixed, int, monthLabel, shortDate, usd } from '../format';
import { useChartTheme, type ChartTheme } from '../theme';
import { Cluster } from './Cluster';
import { InfoTip } from './InfoTip';

const RANGES = [
  { id: '3m', label: '3M', long: '3 months', months: 3 },
  { id: '6m', label: '6M', long: '6 months', months: 6 },
  { id: '1y', label: '1Y', long: '12 months', months: 12 },
  { id: 'ytd', label: 'YTD', long: 'this year', months: 0 },
  { id: 'all', label: 'All', long: 'all time', months: -1 },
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

function Stat({ label, value, sub, info }: { label: string; value: string; sub?: string; info?: React.ReactNode }) {
  return (
    <div className="stat">
      <div className="stat-label">{label}{info && <> <InfoTip term={label}>{info}</InfoTip></>}</div>
      <div className="stat-value">{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}

function ChartHead({ title, value, note, info }: { title: string; value?: string; note?: string; info?: React.ReactNode }) {
  return (
    <div className="chart-head">
      <h3>{title}{info && <> <InfoTip term={title}>{info}</InfoTip></>}</h3>
      {value && <div className="chart-value">{value}{note && <span>{note}</span>}</div>}
    </div>
  );
}

export function Dashboard({ all, onLog }: { all: FillUpWithStats[]; onLog: () => void }) {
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
    return (
      <div className="card empty">
        <h2>No fill-ups yet</h2>
        <p className="muted">Log your next trip to the pump, or backfill from a CSV or your Obsidian notes on the Import tab.</p>
        <button className="primary" onClick={onLog}>Log a fill-up</button>
      </div>
    );
  }

  return (
    <>
      <div className="filters">
        <div className="segmented" role="group" aria-label="Date range">
          {RANGES.map((r) => (
            <button key={r.id} className={range === r.id ? 'on' : ''} aria-pressed={range === r.id} onClick={() => setRange(r.id)}>{r.label}</button>
          ))}
        </div>
        <span className="muted small range-note">{rows.length} fill-ups{rows.length ? ` · ${shortDate(rows[0].date)} – ${shortDate(rows[rows.length - 1].date)}` : ''}</span>
      </div>

      <Cluster all={all} rows={rows} rangeLabel={RANGES.find((r) => r.id === range)!.long} />

      <div className="stats">
        <Stat label="Spent" value={usd(s.totalCost, 0)} sub={`${s.fillups} fill-up${s.fillups === 1 ? '' : 's'}${s.avgDaysBetween ? ` · every ${fixed(s.avgDaysBetween, 0)} days` : ''}`} />
        <Stat label="Miles driven" value={int(s.miles)} sub={`${fixed(s.totalGallons, 0)} gal`} />
        <Stat label="Avg price" value={s.avgPrice ? usd(s.avgPrice, 3) : '—'} sub="per gallon" info="Total spent ÷ total gallons, so bigger fill-ups count more than small top-ups." />
        <Stat label="Dash accuracy" value={dashBias != null ? `${dashBias >= 0 ? '+' : '−'}${fixed(Math.abs(dashBias))}%` : '—'} sub={dashBias != null ? `dash MPG reads ${dashBias >= 0 ? 'high' : 'low'}` : 'log “MPG shown” to compare'} info="How far the MPG your car displays is from the MPG calculated from your fill-ups. +4% means the dashboard claims 4% better mileage than you really get." />
      </div>

      <div className="grid">
        <section className="card chart">
          <ChartHead title="Fuel economy" value={s.avgMpg ? fixed(s.avgMpg) : undefined} note="MPG avg" info={<><strong>Calculated (tank-to-tank):</strong> Calculated from your own numbers: miles driven since the last full fill-up ÷ gallons added since then. Partial fills are counted in the next full one. <strong>Dashboard reading:</strong> the MPG your car showed when you logged it.</>} />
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
          <ChartHead title="Price per gallon" value={rows.length ? usd(rows[rows.length - 1].pricePerGallon, 3) : undefined} note="latest" />
          <ResponsiveContainer width="100%" height={240}>
            <AreaChart data={series} margin={{ top: 8, right: 12, bottom: 0, left: -4 }}>
              <defs>
                <linearGradient id="priceFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={t.s1} stopOpacity={0.22} />
                  <stop offset="100%" stopColor={t.s1} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke={t.grid} />
              <XAxis {...axisProps(t)} {...timeAxis} />
              <YAxis {...axisProps(t)} domain={['dataMin - 0.2', 'dataMax + 0.2']} tickFormatter={(v) => `$${v.toFixed(2)}`} />
              <Tooltip cursor={{ stroke: t.axis, strokeWidth: 1 }} content={(p: TooltipProps<number, string>) => {
                const d = p.payload?.[0]?.payload;
                const r = d && rows.find((x) => x.date === d.date);
                return <Tip active={p.active} title={d ? shortDate(d.date) : ''} rows={d ? [{ label: r?.station ?? 'per gallon', value: usd(d.price, 3) }] : []} />;
              }} />
              <Area dataKey="price" stroke={t.s1} strokeWidth={2} fill="url(#priceFill)" dot={false} activeDot={{ r: 4, stroke: t.surface, strokeWidth: 2 }} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </section>

        <section className="card chart">
          <ChartHead title="Monthly spend" value={months.length ? usd(s.totalCost / months.length, 0) : undefined} note="avg / month" />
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
          <ChartHead title="Miles per month" value={months.length ? int(s.miles / months.length) : undefined} note="avg / month" />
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
          <ChartHead title="Stations" value={stations.length ? String(stations.length) : undefined} note="visited" />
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
          <ChartHead title="Range estimate" info="After each fill-up your car predicts how far you can go. This compares that promise with what you actually got: miles driven plus the range still left at the next fill-up. Over 100% means the estimate was cautious." />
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
