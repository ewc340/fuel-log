import { describe, expect, it } from 'vitest';
import { fillThird, pumpMismatch, type PumpField, type PumpValues } from './pump';

const type = (seq: [PumpField, string][], start: PumpValues = { gallons: '', price: '', total: '' }) => {
  let state = { values: start, auto: null as PumpField | null };
  for (const [k, val] of seq) state = fillThird({ ...state.values, [k]: val }, state.auto, k);
  return state;
};

describe('fillThird', () => {
  it('gallons + price → total (2 decimals)', () => {
    expect(type([['gallons', '11.3'], ['price', '4.859']])).toEqual({ values: { gallons: '11.3', price: '4.859', total: '54.91' }, auto: 'total' });
  });
  it('total + price → gallons (2 decimals)', () => {
    expect(type([['total', '54.91'], ['price', '4.859']])).toEqual({ values: { gallons: '11.30', price: '4.859', total: '54.91' }, auto: 'gallons' });
  });
  it('gallons + total → price (3 decimals, like the pump sign)', () => {
    expect(type([['gallons', '11.3'], ['total', '54.91']])).toEqual({ values: { gallons: '11.3', price: '4.859', total: '54.91' }, auto: 'price' });
  });
  it('keeps recalculating the auto field as you change an input', () => {
    expect(type([['gallons', '10'], ['price', '4'], ['gallons', '12']]).values.total).toBe('48.00');
  });
  it('typing over the auto value makes it yours, nothing is recalculated', () => {
    const s = type([['gallons', '10'], ['price', '4'], ['total', '41.50']]);
    expect(s).toEqual({ values: { gallons: '10', price: '4', total: '41.50' }, auto: null });
  });
  it('clearing an input clears the calculated field', () => {
    expect(type([['gallons', '10'], ['price', '4'], ['price', '']])).toEqual({ values: { gallons: '10', price: '', total: '' }, auto: null });
  });
  it('does not divide by zero', () => {
    expect(type([['total', '50'], ['price', '0']]).values.gallons).toBe('');
  });
  it('leaves three hand-typed values alone (editing an old entry)', () => {
    const s = type([['gallons', '12']], { gallons: '11.3', price: '4.859', total: '54.91' });
    expect(s).toEqual({ values: { gallons: '12', price: '4.859', total: '54.91' }, auto: null });
    expect(pumpMismatch(s.values)).toBeCloseTo(58.308);
    expect(pumpMismatch({ gallons: '11.3', price: '4.859', total: '54.91' })).toBeUndefined();
  });
});
