import { describe, expect, it } from 'vitest';
import { elementsHeard } from './near-name';

describe('elementsHeard', () => {
  it('finds the names that are right', () => {
    expect(elementsHeard('Hidrógeno, oxígeno y carbono')).toEqual(['H', 'O', 'C']);
    expect(elementsHeard('two hydrogens and oxygen')).toEqual(['H', 'O']);
    expect(elementsHeard('phosphorus, nitrógenos y sodios')).toEqual(['P', 'N', 'Na']);
  });

  // All of these are what Chrome wrote when a voice said the name.
  it.each([
    ['hirógeno', 'H'], ['hidrógen', 'H'], ['oxigen', 'O'], ['cardono', 'C'], ['Cardona', 'C'], ['carbona', 'C'],
    ['crono', 'C'], ['quirófano', 'H'],
  ])('%s is almost a name', (heard, symbol) => {
    expect(elementsHeard(heard)).toEqual([symbol]);
  });

  it.each([
    'carro', 'árbol', 'cargo', 'camión', 'claro', 'mirá la vela', 'se apagó el agua', 'cabin', 'what is this candle for',
  ])('"%s" is not', (heard) => {
    expect(elementsHeard(heard)).toEqual([]);
  });

  it('nitrogen is not taken for hydrogen, and a word close to it is nothing', () => {
    expect(elementsHeard('nitrógeno')).toEqual(['N']);
    expect(elementsHeard('nitróxeno')).toEqual([]);
  });
});
