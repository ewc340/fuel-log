import { useEffect, useState } from 'react';

/** Chart colours, selected per mode (SVG attributes need concrete values, not CSS vars). */
const LIGHT = { s1: '#257de0', s2: '#f47230', grid: '#e8ecf2', axis: '#66758a', text: '#101827', surface: '#ffffff' };
const DARK = { s1: '#338ced', s2: '#e76624', grid: '#243041', axis: '#8b98ab', text: '#e8edf4', surface: '#141b25' };
export type ChartTheme = typeof LIGHT;

export function useChartTheme(): ChartTheme {
  const q = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : undefined;
  const [dark, setDark] = useState(!!q?.matches);
  useEffect(() => {
    if (!q) return;
    const on = (e: MediaQueryListEvent) => setDark(e.matches);
    q.addEventListener('change', on);
    return () => q.removeEventListener('change', on);
  }, [q]);
  return dark ? DARK : LIGHT;
}
