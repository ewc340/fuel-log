import { deleteFillUp } from '../db';
import { ConfirmButton } from './ConfirmButton';
import type { FillUp, FillUpWithStats } from '../types';
import { fixed, int, shortDate, usd } from '../format';

export function History({ rows, onEdit }: { rows: FillUpWithStats[]; onEdit: (f: FillUp) => void }) {
  if (!rows.length) return <div className="card empty">No fill-ups yet.</div>;
  const desc = [...rows].reverse();
  const issues = rows.filter((r) => r.odometerIssue).length;
  return (
    <div className="card">
      <h2>History <span className="muted">· {rows.length} fill-ups</span></h2>
      {issues > 0 && <p className="error">⚠ {issues} fill-up{issues === 1 ? ' has an odometer' : 's have odometers'} lower than the one before. They're left out of MPG and mileage until fixed.</p>}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Date</th><th>Station</th><th className="num">Odometer</th><th className="num">Miles</th>
              <th className="num">Gal</th><th className="num">$/gal</th><th className="num">Total</th>
              <th className="num">MPG</th><th className="num">Dash MPG</th><th />
            </tr>
          </thead>
          <tbody>
            {desc.map((r) => (
              <tr key={r.id}>
                <td>{shortDate(r.date)}</td>
                <td>{r.station ?? '—'}{r.city && <div className="muted small">{r.city}</div>}</td>
                <td className="num">{int(r.odometer)}</td>
                <td className="num">{r.odometerIssue ? <span className="tag warn" title="Odometer is not above the previous fill-up — check for a typo">check odometer</span> : int(r.milesSincePrev)}</td>
                <td className="num">{fixed(r.gallons, 2)}</td>
                <td className="num">{usd(r.pricePerGallon, 3)}</td>
                <td className="num">{usd(r.totalCost)}</td>
                <td className="num">{fixed(r.mpgComputed)}{!r.fullTank && <span className="tag">partial</span>}</td>
                <td className="num">{fixed(r.mpgDisplayed)}</td>
                <td className="row-actions">
                  <button className="link" onClick={() => onEdit(r)}>Edit</button>
                  <ConfirmButton label="Delete" question="Delete?" onConfirm={() => deleteFillUp(r.id!)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
