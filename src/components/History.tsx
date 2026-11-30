import { deleteFillUp } from '../db';
import type { FillUp, FillUpWithStats } from '../types';
import { fixed, int, shortDate, usd } from '../format';
import { ConfirmButton } from './ConfirmButton';
import { requireAccount } from '../account';

const day = (d: string) => new Date(d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

export function History({ rows, onEdit }: { rows: FillUpWithStats[]; onEdit: (f: FillUp) => void }) {
  if (!rows.length) return <div className="card empty">No fill-ups yet. Log one from the <strong>+</strong> button.</div>;
  const desc = [...rows].reverse();
  const issues = rows.filter((r) => r.odometerIssue).length;
  // Group by month for the phone list.
  const months = new Map<string, FillUpWithStats[]>();
  for (const r of desc) {
    const k = new Date(r.date).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    months.set(k, [...(months.get(k) ?? []), r]);
  }
  return (
    <>
      <div className="page-head">
        <h2>History</h2>
        <span className="muted">{rows.length} fill-ups</span>
      </div>
      {issues > 0 && (
        <p className="notice warn">
          {issues} fill-up{issues === 1 ? ' has an odometer' : 's have odometers'} lower than the one before, so {issues === 1 ? "it's" : "they're"} left out of MPG and mileage until fixed.
        </p>
      )}

      {/* Phone: grouped cards */}
      <div className="history-list">
        {[...months.entries()].map(([month, items]) => (
          <section key={month}>
            <h3 className="month-head">
              <span>{month}</span>
              <span className="muted">{usd(items.reduce((a, r) => a + r.totalCost, 0), 0)}</span>
            </h3>
            <ul className="fills">
              {items.map((r) => (
                <li key={r.id} className="fill">
                  <button type="button" className="fill-main" onClick={() => onEdit(r)} aria-label={`Edit fill-up on ${shortDate(r.date)}`}>
                    <div className="fill-top">
                      <span className="fill-station">{r.station ?? 'Fill-up'}</span>
                      <span className="fill-total">{usd(r.totalCost)}</span>
                    </div>
                    <div className="fill-meta">
                      <span>{day(r.date)}{r.city ? ` · ${r.city}` : ''}</span>
                      <span>{fixed(r.gallons, 2)} gal · {usd(r.pricePerGallon, 3)}</span>
                    </div>
                    <div className="fill-tags">
                      {r.odometerIssue ? <span className="pill warn">Check odometer</span>
                        : r.milesSincePrev != null && <span className="pill">{int(r.milesSincePrev)} mi</span>}
                      {r.mpgComputed != null && <span className="pill accent">{fixed(r.mpgComputed)} MPG</span>}
                      {!r.fullTank && <span className="pill">Partial</span>}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      {/* Wide screens: table */}
      <div className="card history-table">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th><th>Station</th><th className="num">Odometer</th><th className="num">Miles</th>
                <th className="num">Gallons</th><th className="num">$/gal</th><th className="num">Total</th>
                <th className="num">MPG</th><th className="num">Dash MPG</th><th />
              </tr>
            </thead>
            <tbody>
              {desc.map((r) => (
                <tr key={r.id}>
                  <td>{shortDate(r.date)}</td>
                  <td>{r.station ?? '—'}{r.city && <div className="muted small">{r.city}</div>}</td>
                  <td className="num">{int(r.odometer)}</td>
                  <td className="num">{r.odometerIssue ? <span className="pill warn" title="Odometer is not above the previous fill-up">Check</span> : int(r.milesSincePrev)}</td>
                  <td className="num">{fixed(r.gallons, 2)}</td>
                  <td className="num">{usd(r.pricePerGallon, 3)}</td>
                  <td className="num strong">{usd(r.totalCost)}</td>
                  <td className="num">{fixed(r.mpgComputed)}{!r.fullTank && <span className="pill">partial</span>}</td>
                  <td className="num muted">{fixed(r.mpgDisplayed)}</td>
                  <td className="row-actions">
                    <button className="link" onClick={() => onEdit(r)}>Edit</button>
                    <ConfirmButton label="Delete" question="Delete?" onConfirm={() => { if (requireAccount()) void deleteFillUp(r.id!); }} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
