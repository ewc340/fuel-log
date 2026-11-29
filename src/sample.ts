import type { FillUp } from './types';

/** ~18 months of plausible fill-ups so the dashboard can be explored before real data exists. */
export function sampleData(): FillUp[] {
  const out: FillUp[] = [];
  const stations = [['Costco', 'City of Industry'], ['Arco', 'West Covina'], ['Shell', 'Diamond Bar'], ['Costco', 'Montebello']];
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let odo = 18400;
  let t = new Date(2025, 5, 3, 9, 0).getTime();
  const end = new Date(2026, 10, 26).getTime();
  let dteAfter = 520;
  while (t < end) {
    const month = new Date(t).getMonth();
    const mpg = 41 + 3 * Math.sin(((month - 1) / 12) * 2 * Math.PI) + (rand() - 0.5) * 3;
    const miles = Math.round(330 + rand() * 170);
    const gallons = +(miles / mpg).toFixed(2);
    const days = Math.max(4, Math.round(miles / (35 + rand() * 15)));
    t += days * 86_400_000 + Math.round(rand() * 8) * 3_600_000;
    odo += miles;
    const [station, city] = stations[Math.floor(rand() * rand() * stations.length)];
    const base = 4.6 + 0.35 * Math.sin((month / 12) * 2 * Math.PI + 1) + (station === 'Costco' ? -0.25 : station === 'Shell' ? 0.3 : 0);
    const price = +(base + (rand() - 0.5) * 0.3).toFixed(3);
    const d = new Date(t);
    const pad = (n: number) => String(n).padStart(2, '0');
    const dteBefore = Math.max(5, Math.round(dteAfter - miles + (rand() - 0.5) * 40));
    dteAfter = Math.round(470 + rand() * 70);
    out.push({
      date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`,
      odometer: odo, gallons, pricePerGallon: price, totalCost: +(gallons * price).toFixed(2),
      station, city, fullTank: true, fromEmpty: dteBefore < 40,
      mpgDisplayed: +(mpg * (1.02 + rand() * 0.04)).toFixed(1), dteBefore, dteAfter, notes: 'sample', createdAt: Date.now(),
    });
  }
  return out;
}
