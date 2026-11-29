import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { livePlaces, placeUid } from './db';
import type { FillUp } from './types';

export interface PlaceInfo {
  uid: string;
  station: string;
  city?: string;
  visits: number;
  lastVisit?: string;
  pinned: boolean;
  hidden: boolean;
  custom: boolean;
}

/** Stations from your fill-up history merged with your pin / hide / add choices. */
export function usePlaces(fillups: FillUp[]) {
  const prefs = useLiveQuery(livePlaces, []);
  return useMemo(() => {
    const m = new Map<string, PlaceInfo>();
    for (const r of fillups) {
      if (!r.station?.trim()) continue;
      const uid = placeUid(r.station, r.city);
      const p = m.get(uid) ?? { uid, station: r.station.trim(), city: r.city?.trim() || undefined, visits: 0, pinned: false, hidden: false, custom: false };
      p.visits++;
      if (!p.lastVisit || r.date > p.lastVisit) p.lastVisit = r.date;
      m.set(uid, p);
    }
    for (const pref of prefs ?? []) {
      const p = m.get(pref.uid) ?? { uid: pref.uid, station: pref.station, city: pref.city, visits: 0, pinned: false, hidden: false, custom: false };
      if (!m.has(pref.uid) && !pref.custom) continue; // a pin/hide for a station whose fill-ups are all gone
      p.pinned = !!pref.pinned;
      p.hidden = !!pref.hidden;
      p.custom = !!pref.custom;
      m.set(pref.uid, p);
    }
    const all = [...m.values()].sort(
      (a, b) => Number(b.pinned) - Number(a.pinned) || b.visits - a.visits || (b.lastVisit ?? '').localeCompare(a.lastVisit ?? '') || a.station.localeCompare(b.station),
    );
    const visible = all.filter((p) => !p.hidden);
    // Quick picks: every pinned station, then the most-visited ones, four in total (more if you pinned more).
    const pinned = visible.filter((p) => p.pinned);
    const quick = [...pinned, ...visible.filter((p) => !p.pinned)].slice(0, Math.max(4, pinned.length));
    return { all, visible, quick };
  }, [fillups, prefs]);
}
