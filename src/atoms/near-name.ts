/**
 * The names of the elements in what the browser wrote, also when it almost got them right:
 * "hirógeno" and "Cardona" are what it can make of a name said fast or with an accent.
 */
import type { ElementSymbol } from '../chemistry';
import { elementsIn, WORD_TO_SYMBOL, wordsIn } from '../voice';
import { isAtomSymbol } from './bonding';

/**
 * How much of a word can be wrong. With this, 15 of the 50,000 most common words in Spanish
 * count as an atom, and the only ones that people say often are "cariño" and "origen". With a
 * bit more, 0.35, they are 105, and "carro" and "árbol" are carbon.
 */
const MOST_WRONG = 0.3;

/**
 * Too far from the name, but it is what Chrome 159 wrote when a voice said it. Only words that
 * nobody says while they play: it also wrote "hermano" for carbon.
 */
const ALSO_HEARD_AS: ReadonlyMap<string, ElementSymbol> = new Map([
  ['crono', 'C'], ['cagon', 'C'], ['caravana', 'C'], ['quirofano', 'H'],
]);

const NAMES = Object.entries(WORD_TO_SYMBOL).map(([name, symbol]) => ({ sound: soundOf(name), symbol }));

export function elementsHeard(transcript: string): ElementSymbol[] {
  return wordsIn(transcript).flatMap((word) => {
    // "Nitrógenos" too: the nearest one is only for the atoms of this page.
    const exact = elementsIn(word).concat(word.endsWith('s') ? elementsIn(word.slice(0, -1)) : []);
    return exact.length > 0 ? exact : ALSO_HEARD_AS.get(word) ?? nearest(word) ?? [];
  });
}

/** Only for the atoms of this page: for the rest, not being sure is not worth an answer. */
function nearest(word: string): ElementSymbol | null {
  const sound = soundOf(word);
  let best: ElementSymbol | null = null;
  let leastWrong = MOST_WRONG;
  for (const name of NAMES) {
    const wrong = changes(sound, name.sound) / Math.max(sound.length, name.sound.length);
    if (wrong > leastWrong) continue;
    leastWrong = wrong;
    best = name.symbol;
  }
  return best && isAtomSymbol(best) ? best : null;
}

/** How it sounds, more or less, in Spanish: the letters that sound the same become one. */
function soundOf(word: string): string {
  return word
    .replace(/ph/g, 'f')
    .replace(/h/g, '')
    .replace(/y/g, 'i')
    .replace(/x/g, 'ks')
    .replace(/c(?=[ei])|z/g, 's')
    .replace(/qu?|c/g, 'k')
    .replace(/g(?=[ei])/g, 'j')
    .replace(/v/g, 'b')
    .replace(/(.)\1/g, '$1');
}

/** Letters to add, take out or change to go from one word to the other. */
function changes(from: string, to: string): number {
  let row = Array.from({ length: to.length + 1 }, (_, i) => i);
  for (let i = 1; i <= from.length; i++) {
    const next = [i];
    for (let j = 1; j <= to.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (from[i - 1] === to[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[to.length];
}
