import { useEffect, useState } from 'react';

/**
 * Chart colours per mode (SVG attributes need concrete values, not CSS vars).
 * s1 amber = calculated values, s2 cyan = the car's own readings. Validated with the dataviz
 * palette checker against each mode's panel colour (lightness band, CVD separation, contrast).
 */
const LIGHT = { s1: '#b86a00', s2: '#0088a8', grid: '#e1e4e9', axis: '#5b6473', text: '#12161c', surface: '#ffffff' };
const DARK = { s1: '#d98404', s2: '#169ab5', grid: '#232a34', axis: '#8a93a2', text: '#efece6', surface: '#11161d' };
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
