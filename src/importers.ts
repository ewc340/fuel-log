import Papa from 'papaparse';
import type { FillUp } from './types';

/** Header aliases → FillUp field. Obsidian property names are included verbatim. */
const ALIASES: Record<string, keyof FillUp> = {
  date: 'date', date_gas_added: 'date', datetime: 'date', filled_at: 'date', timestamp: 'date', time: 'date',
  odometer: 'odometer', mileage: 'odometer', odo: 'odometer',
  gallons: 'gallons', gal: 'gallons', volume: 'gallons',
  price_per_gallon: 'pricePerGallon', pricepergallon: 'pricePerGallon', price: 'pricePerGallon', ppg: 'pricePerGallon',
  total_cost: 'totalCost', totalcost: 'totalCost', total: 'totalCost', cost: 'totalCost', amount: 'totalCost',
  gas_station: 'station', station: 'station', brand: 'station',
  gas_station_city: 'city', city: 'city', location: 'city',
  full_tank: 'fullTank', fulltank: 'fullTank', full: 'fullTank', filled_up: 'fullTank',
  added_from_empty: 'fromEmpty', from_empty: 'fromEmpty', fromempty: 'fromEmpty',
  mpg_before: 'mpgDisplayed', mpg: 'mpgDisplayed', displayed_mpg: 'mpgDisplayed', mpgdisplayed: 'mpgDisplayed',
  dte_before: 'dteBefore', dtebefore: 'dteBefore', range_before: 'dteBefore',
  dte_after: 'dteAfter', dteafter: 'dteAfter', range_after: 'dteAfter',
  notes: 'notes', note: 'notes',
};

const normKey = (k: string) => k.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

export const fieldFor = (header: string): keyof FillUp | undefined => ALIASES[normKey(header)];

const unquote = (v: string) => v.trim().replace(/^["']|["']$/g, '').trim();

function num(v: unknown): number | undefined {
  if (v == null) return undefined;
  const s = unquote(String(v)).replace(/[$,\s]/g, '');
  if (!s) return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

function bool(v: unknown): boolean | undefined {
  if (v == null) return undefined;
  const s = unquote(String(v)).toLowerCase();
  if (['true', 'yes', 'y', '1', 'x'].includes(s)) return true;
  if (['false', 'no', 'n', '0', ''].includes(s)) return false;
  return undefined;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Normalise many date spellings to local "YYYY-MM-DDTHH:mm". */
export function normDate(v: unknown): string | undefined {
  if (v == null) return undefined;
  const s = unquote(String(v));
  if (!s) return undefined;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/);
  if (m) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}T${pad(+(m[4] ?? 12))}:${m[5] ?? '00'}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:,?\s+(\d{1,2}):(\d{2})\s*([ap]m)?)?/i);
  if (m) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    let h = +(m[4] ?? 12);
    if (m[6]) h = (h % 12) + (m[6].toLowerCase() === 'pm' ? 12 : 0);
    return `${y}-${pad(+m[1])}-${pad(+m[2])}T${pad(h)}:${m[5] ?? '00'}`;
  }
  const t = Date.parse(s);
  if (!Number.isNaN(t)) {
    const d = new Date(t);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  return undefined;
}

export interface ParsedRow { row?: FillUp; errors: string[]; source: string }

/** Turn a loose key/value record (CSV row or frontmatter) into a FillUp. */
export function toFillUp(raw: Record<string, unknown>, source: string): ParsedRow {
  const v: Partial<Record<keyof FillUp, unknown>> = {};
  for (const [k, val] of Object.entries(raw)) {
    const f = fieldFor(k);
    if (f && (v[f] == null || v[f] === '')) v[f] = val;
  }
  const errors: string[] = [];
  const date = normDate(v.date);
  const odometer = num(v.odometer);
  let gallons = num(v.gallons);
  let price = num(v.pricePerGallon);
  let total = num(v.totalCost);
  // Any two of gallons / price / total give the third.
  if (gallons == null && price && total != null) gallons = +(total / price).toFixed(3);
  if (price == null && gallons && total != null) price = +(total / gallons).toFixed(3);
  if (total == null && gallons != null && price != null) total = +(gallons * price).toFixed(2);
  if (!date) errors.push('missing or unreadable date');
  if (odometer == null) errors.push('missing odometer');
  if (gallons == null) errors.push('missing gallons');
  if (price == null || total == null) errors.push('need two of gallons / price / total');
  if (errors.length) return { errors, source };
  const str = (x: unknown) => (x == null ? undefined : unquote(String(x)) || undefined);
  return {
    source,
    errors,
    row: {
      date: date!,
      odometer: odometer!,
      gallons: gallons!,
      pricePerGallon: price!,
      totalCost: total!,
      station: str(v.station),
      city: str(v.city),
      fullTank: bool(v.fullTank) ?? true,
      fromEmpty: bool(v.fromEmpty) ?? false,
      mpgDisplayed: num(v.mpgDisplayed),
      dteBefore: num(v.dteBefore),
      dteAfter: num(v.dteAfter),
      notes: str(v.notes),
      createdAt: Date.now(),
    },
  };
}

export function parseCsv(text: string, fileName = 'csv'): ParsedRow[] {
  const res = Papa.parse<Record<string, string>>(text.trim(), { header: true, skipEmptyLines: 'greedy' });
  return res.data.map((r, i) => toFillUp(r, `${fileName} row ${i + 2}`));
}

/** Read the YAML frontmatter of an Obsidian note (flat key: value pairs only). */
export function parseFrontmatter(md: string): Record<string, string> | undefined {
  const m = md.replace(/^﻿/, '').match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return undefined;
  const out: Record<string, string> = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z0-9_ -]+):\s*(.*)$/);
    if (kv) out[kv[1].trim()] = kv[2];
  }
  return out;
}

export function parseMarkdown(text: string, fileName = 'note.md'): ParsedRow[] {
  const fm = parseFrontmatter(text);
  if (!fm) return [{ errors: ['no frontmatter block found'], source: fileName }];
  return [toFillUp(fm, fileName)];
}

export async function parseFiles(files: File[]): Promise<ParsedRow[]> {
  const out: ParsedRow[] = [];
  for (const f of files) {
    const text = await f.text();
    if (/\.(md|markdown)$/i.test(f.name)) out.push(...parseMarkdown(text, f.name));
    else out.push(...parseCsv(text, f.name));
  }
  return out;
}

export const CSV_COLUMNS = [
  'date', 'odometer', 'gallons', 'price_per_gallon', 'total_cost', 'station', 'city',
  'full_tank', 'added_from_empty', 'mpg_before', 'dte_before', 'dte_after', 'notes',
] as const;

export function toCsv(rows: FillUp[]): string {
  return Papa.unparse(
    rows.map((r) => ({
      date: r.date.replace('T', ' '), odometer: r.odometer, gallons: r.gallons,
      price_per_gallon: r.pricePerGallon, total_cost: r.totalCost, station: r.station ?? '', city: r.city ?? '',
      full_tank: r.fullTank, added_from_empty: r.fromEmpty, mpg_before: r.mpgDisplayed ?? '',
      dte_before: r.dteBefore ?? '', dte_after: r.dteAfter ?? '', notes: r.notes ?? '',
    })),
    { columns: [...CSV_COLUMNS] },
  );
}
