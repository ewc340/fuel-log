/** Gallons × price per gallon = total: type any two, the third fills itself in. */
export type PumpField = 'gallons' | 'price' | 'total';
export type PumpValues = Record<PumpField, string>;

const FIELDS: PumpField[] = ['gallons', 'price', 'total'];
/** Pumps price in tenths of a cent ($4.859), so price keeps 3 decimals; gallons and total use 2. */
export const PUMP_DECIMALS: Record<PumpField, number> = { gallons: 2, price: 3, total: 2 };

const num = (s: string) => {
  if (s.trim() === '') return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
};

/**
 * Called after the user edits `edited`. `auto` is the field we filled in last time (or null).
 * Typing into the auto field makes it yours; once two fields are yours, the third is calculated.
 */
export function fillThird(values: PumpValues, auto: PumpField | null, edited: PumpField): { values: PumpValues; auto: PumpField | null } {
  const v = { ...values };
  let a = auto === edited ? null : auto;
  const entered = FIELDS.filter((k) => k !== a && num(v[k]) != null);
  if (entered.length === 2) {
    const third = FIELDS.find((k) => !entered.includes(k))!;
    if (third === a || v[third].trim() === '') {
      const g = num(v.gallons), p = num(v.price), t = num(v.total);
      const x = third === 'total' ? g! * p! : third === 'gallons' ? (p ? t! / p : undefined) : g ? t! / g : undefined;
      if (x != null && Number.isFinite(x) && x > 0) {
        v[third] = x.toFixed(PUMP_DECIMALS[third]);
        a = third;
      } else if (third === a) {
        v[third] = '';
        a = null;
      }
    }
  } else if (a && entered.length < 2) {
    // One of the inputs was cleared: the calculated value no longer means anything.
    v[a] = '';
    a = null;
  }
  return { values: v, auto: a };
}

/** All three typed by hand but they don't agree (more than 5¢ apart): worth a gentle note. */
export function pumpMismatch(values: PumpValues): number | undefined {
  const g = num(values.gallons), p = num(values.price), t = num(values.total);
  if (g == null || p == null || t == null) return undefined;
  const expected = g * p;
  return Math.abs(expected - t) > 0.05 ? expected : undefined;
}
