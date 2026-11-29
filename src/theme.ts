import { useEffect, useState } from 'react';

/** Chart colours, selected per mode (SVG attributes need concrete values, not CSS vars). */
const LIGHT = { s1: '#257de0', s2: '#f47230', grid: '#e6e6e3', axis: '#666666', text: '#191919', surface: '#ffffff' };
const DARK = { s1: '#338ced', s2: '#e76624', grid: '#333333', axis: '#9c9c9c', text: '#efefef', surface: '#1f1f1f' };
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
