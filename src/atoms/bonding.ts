/**
 * Which atoms bond, with how many bonds, and which real molecule comes out.
 */
import { MOLECULES, type ElementSymbol, type Molecule } from '../chemistry';

/** The elements that can appear in the hand. */
export type AtomSymbol = Extract<ElementSymbol, 'H' | 'O' | 'C'>;

/** Bonds an atom has to offer, and the pairs of electrons that offer none but take up room. */
export const VALENCE: Readonly<Record<AtomSymbol, { readonly bonds: number; readonly lonePairs: number }>> = {
  H: { bonds: 1, lonePairs: 0 },
  O: { bonds: 2, lonePairs: 2 },
  C: { bonds: 4, lonePairs: 0 },
};

export function isAtomSymbol(symbol: string): symbol is AtomSymbol {
  return Object.hasOwn(VALENCE, symbol);
}

export type BondOrder = 1 | 2 | 3;

/**
 * Two atoms use every bond that both have free. Never four: two carbons alone would close
 * with a quadruple bond, and with three they become acetylene, which exists.
 */
export function bondOrder(freeOfOne: number, freeOfOther: number): BondOrder | 0 {
  const order = Math.min(freeOfOne, freeOfOther, 3);
  return order === 1 || order === 2 || order === 3 ? order : 0;
}

interface Structure {
  readonly symbols: readonly ElementSymbol[];
  /** Positions in `symbols`. */
  readonly bonds: readonly { readonly a: number; readonly b: number; readonly order: number }[];
}

/**
 * Same key, same molecule. It says who is bonded to whom and not only how many atoms there
 * are, because the same atoms in another order are another substance with another name.
 */
function structureKey({ symbols, bonds }: Structure): string {
  return symbols
    .map((symbol, atom) => {
      const neighbours = bonds
        .filter(({ a, b }) => a === atom || b === atom)
        .map(({ a, b, order }) => `${order}${symbols[a === atom ? b : a]}`);
      return `${symbol}(${neighbours.sort().join()})`;
    })
    .sort()
    .join(' ');
}

const KNOWN: ReadonlyMap<string, Molecule> = new Map(
  MOLECULES.map((molecule) => [
    structureKey({ symbols: molecule.atoms.map(({ symbol }) => symbol), bonds: molecule.bonds }),
    molecule,
  ]),
);

/** The molecule of the catalogue with this structure, or `null` if the game has no name for it. */
export function knownMolecule(structure: Structure): Molecule | null {
  return KNOWN.get(structureKey(structure)) ?? null;
}
