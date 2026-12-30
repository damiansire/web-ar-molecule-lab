/**
 * What the drawings do: one at a time, once, and then they rest with their molecule finished, so that
 * a still picture tells it too. Every movement goes from wherever the drawing is, and that is why
 * any of them can be cut short.
 */
import type { AtomSymbol } from '../bonding';
import { find } from '../dom';
import type { PlayWith } from '../place';
import { HAND_ATOMS, HAND_WORD } from './drawings/hand';
import { HEAD_ATOMS, HEAD_WORD } from './drawings/head';
import { ARROW, MOUSE_ATOMS, MOUSE_WORD, OXYGEN_TILE } from './drawings/mouse';
import type { DrawnAtom, Spot } from './drawings/shapes';
import type { Way } from './steps';

const SPRING = 'cubic-bezier(.3,1.75,.5,1)';
const FALL = 'cubic-bezier(.5,0,.9,.55)';
const EASE = 'cubic-bezier(.45,0,.2,1)';
const LAND = 'cubic-bezier(.3,.1,.3,1.25)';

/** Of the whole lesson, and the wait before the last one: what moves for ever cannot be read next to. */
const LESSONS = 2;
const BETWEEN_LESSONS_MS = 5000;

/** Each one, and where it comes from: what is said, or the table. */
const MOLECULES: Readonly<Record<Way, { readonly atoms: readonly DrawnAtom[]; readonly word: Spot }>> = {
  hand: { atoms: HAND_ATOMS, word: HAND_WORD },
  head: { atoms: HEAD_ATOMS, word: HEAD_WORD },
  mouse: { atoms: MOUSE_ATOMS, word: MOUSE_WORD },
};

/** Where the person of the drawing looks. */
const GAZE: Readonly<Record<Way, Spot>> = { hand: [-6.5, -1], head: [0, -7], mouse: [6.5, -1] };

/** What each step waits before the next one, in milliseconds. */
type Script = Generator<number, void>;

export class Acts {
  private readonly drawings: Readonly<Record<Way, SVGSVGElement>>;
  private readonly say: ((symbol: AtomSymbol) => string) | null;
  private readonly prefersStill: () => boolean;
  private clock: ReturnType<typeof setTimeout> | undefined;
  private acting: Way | null = null;

  /**
   * `say` is how a person names an atom, in the language that they are reading, or `null` where nobody
   * is going to speak and the atoms come from the table.
   */
  constructor(
    drawings: Readonly<Record<Way, SVGSVGElement>>, say: ((symbol: AtomSymbol) => string) | null,
    prefersStill: () => boolean,
  ) {
    this.drawings = drawings;
    this.say = say;
    this.prefersStill = prefersStill;
  }

  /** Builds its molecule once. It does not start again if that is what it is doing. */
  play(way: Way): void {
    if (this.acting === way) return;
    this.run(way, this.build(way, () => {}));
    // The last word is this one: a head that is cut short goes back to looking at its own molecule.
    this.lookAt(way);
  }

  /** The same, slower to follow, telling in which of its three moments it is. */
  teach(way: Way, onMoment: (moment: 0 | 1 | 2) => void): void {
    this.run(way, this.lessons(way, onMoment));
  }

  rest(): void {
    clearTimeout(this.clock);
    if (this.acting) this.settle(this.acting);
    this.acting = null;
  }

  lookAt(way: Way): void {
    const [x, y] = GAZE[way];
    for (const eye of this.all('head', '.gaze')) move(eye, `translate(${x}px,${y}px)`, this.prefersStill() ? 0 : 260);
  }

  private run(way: Way, script: Script): void {
    this.rest();
    if (this.prefersStill()) return;
    this.acting = way;
    const step = () => {
      const { done, value } = script.next();
      if (!done) this.clock = setTimeout(step, value);
      else this.acting = null;
    };
    step();
  }

  private *lessons(way: Way, onMoment: (moment: 0 | 1 | 2) => void): Script {
    for (let i = 0; i < LESSONS; i++) {
      if (i > 0) yield BETWEEN_LESSONS_MS;
      yield* this.build(way, onMoment);
    }
  }

  private *build(way: Way, onMoment: (moment: 0 | 1 | 2) => void): Script {
    const { atoms, word } = MOLECULES[way];
    for (const each of this.all(way, '.atom, .bond, .shine')) move(each, 'none', 200, EASE, 0);
    yield 320;
    for (const [i, { symbol, x, y }] of atoms.entries()) {
      const ball = this.part(way, `.atom[data-index="${i}"]`);
      const isFirst = i === 0;
      onMoment(isFirst ? 0 : 1);
      yield* way === 'mouse' ? this.press(isFirst) : this.call(way, symbol);
      place(ball, `translate(${word[0] - x}px,${word[1] - y}px) scale(.15)`, 0);
      move(ball, 'none', 430, LAND, 1);
      yield 330;
      // The first one has nothing to hook on to.
      if (isFirst) move(this.part(way, '.shine'), 'none', 500, EASE, 1);
      else move(this.part(way, `.bond[data-index="${i}"]`), 'none', 120, EASE, 1);
      // What arrives pushes the rest a little.
      const mol = this.part(way, '.mol');
      move(mol, `translate(${(x - word[0]) * 0.05}px,${(y - word[1]) * 0.06}px) scale(1.06,.95)`, 90);
      yield 95;
      move(mol, 'none', 460, SPRING);
      this.hush(way);
      yield 430;
    }
    onMoment(2);
    yield 300;
    yield* this.bringToCandle(way);
    this.settle(way);
    yield 700;
  }

  private *call(way: PlayWith, symbol: AtomSymbol): Script {
    if (!this.say) {
      yield* this.pressTile(way, symbol);
      return;
    }
    const bubble = this.part(way, '.bubble');
    this.part(way, '.word').textContent = this.say(symbol);
    place(bubble, 'scale(.3)', 0);
    move(bubble, 'none', 300, SPRING, 1);
    if (way === 'head') {
      const mouth = this.part('head', '.mouth');
      for (const shape of ['scale(.55,1.3)', 'scale(.95,.45)', 'scale(.7,1)']) {
        move(mouth, shape, 110);
        yield 135;
      }
      move(mouth, 'none', 110);
      yield 215;
    } else yield 620;
  }

  private *pressTile(way: PlayWith, symbol: AtomSymbol): Script {
    const tile = this.part(way, `.called-tile[data-symbol="${symbol}"]`);
    place(tile, 'scale(.3)', 0);
    move(tile, 'none', 300, SPRING, 1);
    yield 420;
    move(tile, 'translate(0,7px) scale(.94)', 80);
    yield 130;
    move(tile, 'none', 260, SPRING);
    yield 70;
  }

  private hush(way: Way): void {
    for (const each of this.all(way, '.bubble, .called-tile')) move(each, 'scale(.3)', 180, FALL, 0);
  }

  /** The arrow does what the mouse on the table does, only bigger. */
  private *press(hasToGo: boolean): Script {
    const [x, y] = [OXYGEN_TILE[0] - ARROW[0], OXYGEN_TILE[1] - ARROW[1] + 10];
    const tile = this.part('mouse', '.tile[data-symbol="O"]');
    const button = this.part('mouse', '.press');
    const click = this.part('mouse', '.click');
    if (hasToGo) {
      move(this.part('mouse', '.pointer'), `translate(${x}px,${y}px)`, 520);
      move(this.part('mouse', '.device'), `translate(${x * 0.2}px,${y * 0.12}px)`, 520);
      yield 560;
    }
    move(tile, 'translate(0,6px) scale(.95)', 80);
    move(button, 'none', 60, EASE, 0.85);
    place(click, 'scale(.2)', 1);
    move(click, 'scale(1.3)', 380, EASE, 0);
    yield 120;
    move(tile, 'none', 260, SPRING);
    move(button, 'none', 200, EASE, 0);
  }

  /** What happens there is for them to find out. */
  private *bringToCandle(way: Way): Script {
    if (way === 'hand') move(this.part(way, '.lean'), 'translate(38px,24px) rotate(7deg)', 620);
    if (way === 'head') {
      for (const each of this.all(way, '.bow')) move(each, 'translate(8px,42px) rotate(4deg)', 640);
      move(this.part(way, '.features'), 'translate(0,9px)', 640);
      for (const eye of this.all(way, '.gaze')) move(eye, 'translate(3px,8px)', 300);
    }
    if (way === 'mouse') {
      const pointer = this.part(way, '.pointer');
      const device = this.part(way, '.device');
      for (const each of [pointer, device]) move(each, 'none', 520);
      yield 560;
      move(this.part(way, '.press'), 'none', 60, EASE, 0.85);
      for (const each of [pointer, this.part(way, '.carried')]) move(each, 'translate(-46px,66px)', 640);
      move(device, 'translate(-22px,14px)', 640);
    }
    yield 1500;
  }

  /** Everything back to how it waits. */
  private settle(way: Way): void {
    for (const each of this.all(way, '.atom, .bond, .shine')) move(each, 'none', 300, EASE, 1);
    const moved = '.mol, .lean, .bow, .features, .mouth, .pointer, .device, .carried, .tile';
    for (const each of this.all(way, moved)) move(each, 'none', 480);
    for (const each of this.all(way, '.press, .click')) move(each, 'none', 100, EASE, 0);
    this.hush(way);
    if (way === 'head') this.lookAt(way);
  }

  private part(way: Way, selector: string): SVGElement {
    return find(selector, SVGElement, this.drawings[way]);
  }

  private all(way: Way, selector: string): SVGElement[] {
    return [...this.drawings[way].querySelectorAll<SVGElement>(selector)];
  }
}

function move(part: SVGElement, transform: string, ms: number, curve = EASE, opacity?: number): void {
  part.style.transition = `transform ${ms}ms ${curve}, opacity ${Math.min(ms, 220)}ms linear`;
  part.style.transform = transform;
  if (opacity !== undefined) part.style.opacity = String(opacity);
}

/** At once: the next movement starts from here. */
function place(part: SVGElement, transform: string, opacity: number): void {
  move(part, transform, 0, 'linear', opacity);
  // Without asking for its place, the browser would put this and the next movement together.
  part.getBoundingClientRect();
}
