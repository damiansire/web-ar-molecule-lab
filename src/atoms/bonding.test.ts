import { describe, expect, it } from 'vitest';
import { bondOrder, knownMolecule } from './bonding';

describe('bondOrder', () => {
  it('uses every bond that both atoms have free', () => {
    expect(bondOrder(1, 2)).toBe(1);
    expect(bondOrder(2, 2)).toBe(2);
    expect(bondOrder(4, 2)).toBe(2);
  });

  it('never makes a quadruple bond', () => {
    expect(bondOrder(4, 4)).toBe(3);
  });

  it('makes none when one has nothing free', () => {
    expect(bondOrder(0, 4)).toBe(0);
  });
});

describe('knownMolecule', () => {
  it('finds a molecule whatever the order it was built in', () => {
    const water = knownMolecule({ symbols: ['H', 'H', 'O'], bonds: [{ a: 2, b: 0, order: 1 }, { a: 1, b: 2, order: 1 }] });
    expect(water?.formula).toBe('H₂O');
  });

  it('does not name another substance with the same atoms', () => {
    // Performic acid has the atoms of carbonic acid.
    const performic = knownMolecule({
      symbols: ['C', 'O', 'O', 'O', 'H', 'H'],
      bonds: [
        { a: 0, b: 1, order: 2 }, { a: 0, b: 2, order: 1 }, { a: 2, b: 3, order: 1 },
        { a: 0, b: 4, order: 1 }, { a: 3, b: 5, order: 1 },
      ],
    });
    expect(performic).toBeNull();
  });
});
