/** The periodic table: what can be named, lit in its place, and the rest of it around. */
import { ELEMENTS, localizedName, type ElementSymbol } from '../chemistry';
import { isAtomSymbol, type AtomSymbol } from './bonding';
import type { PageLang } from './texts';

/** One text for each period, with a dot where there is no element. */
export const PERIODS: readonly string[] = [
  'H . . . . . . . . . . . . . . . . He',
  'Li Be . . . . . . . . . . B C N O F Ne',
  'Na Mg . . . . . . . . . . Al Si P S Cl Ar',
  'K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr',
  'Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe',
  'Cs Ba 57–71 Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn',
  'Fr Ra 89–103 Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og',
];

const FLASH: Keyframe[] = [
  { transform: 'scale(1)', filter: 'brightness(1)' },
  { transform: 'scale(1.5)', filter: 'brightness(1.7)', offset: 0.25 },
  { transform: 'scale(1)', filter: 'brightness(1)' },
];
const FLASH_MS = 600;

export class PeriodicTable {
  private readonly cells = new Map<string, HTMLElement>();
  private readonly names = new Map<AtomSymbol, HTMLElement>();

  constructor(parent: HTMLElement, onPress: (symbol: AtomSymbol) => void) {
    PERIODS.forEach((period, row) => {
      period.split(' ').forEach((symbol, column) => {
        if (symbol === '.') return;
        const cell = isAtomSymbol(symbol) ? this.createButton(symbol, onPress) : createDimCell(symbol);
        cell.style.gridArea = `${row + 1} / ${column + 1}`;
        this.cells.set(symbol, cell);
        parent.append(cell);
      });
    });
  }

  paint(lang: PageLang): void {
    for (const [symbol, name] of this.names) name.textContent = localizedName(ELEMENTS[symbol], lang);
  }

  /** Someone named it: this is how they know that it was understood. */
  flash(symbol: ElementSymbol): void {
    this.cells.get(symbol)?.animate(FLASH, { duration: FLASH_MS, easing: 'ease-out' });
  }

  private createButton(symbol: AtomSymbol, onPress: (symbol: AtomSymbol) => void): HTMLElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'element';
    button.dataset.symbol = symbol;
    button.style.setProperty('--color', ELEMENTS[symbol].color);
    const letter = document.createElement('b');
    letter.textContent = symbol;
    const name = document.createElement('span');
    button.append(letter, name);
    button.addEventListener('click', () => onPress(symbol));
    this.names.set(symbol, name);
    return button;
  }
}

function createDimCell(symbol: string): HTMLElement {
  const cell = document.createElement('span');
  cell.className = 'dim';
  cell.toggleAttribute('data-range', symbol.includes('–'));
  cell.textContent = symbol;
  cell.ariaHidden = 'true';
  return cell;
}
