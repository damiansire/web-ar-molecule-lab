import { describe, expect, it } from 'vitest';
import { ELEMENTS } from '../chemistry';
import { VALENCE } from './bonding';
import { PERIODS } from './periodic-table';

const cells = PERIODS.map((period) => period.split(' '));
const elements = cells.flat().filter((cell) => /^[A-Z][a-z]?$/.test(cell));

describe('the periodic table', () => {
  it('has seven periods of eighteen groups, and all the elements out of the two ranges', () => {
    expect(cells.map(({ length }) => length)).toEqual(Array(7).fill(18));
    // 118, less the 15 of each range.
    expect(new Set(elements).size).toBe(88);
    expect(elements).toHaveLength(88);
  });

  it('has everything that can be named', () => {
    for (const symbol of [...Object.keys(ELEMENTS), ...Object.keys(VALENCE)]) expect(elements).toContain(symbol);
  });

  it('counting its cells gives the atomic number of the first ones', () => {
    for (const { symbol, atomicNumber } of Object.values(ELEMENTS)) {
      expect(elements.indexOf(symbol) + 1).toBe(atomicNumber);
    }
  });
});
