/** The one thing the person has to know now, and nothing once they did it. */
import type { LabEvent } from './lab';
import type { PageTexts } from './texts';

export type HintKey = keyof PageTexts['hints'];

/** With a hand up and not a word heard for this long, something is wrong with the microphone. */
export const SILENCE_S = 12;
/** Hearing words for this long and not one atom, it is probably listening in another language. */
export const NOT_UNDERSTOOD_S = 6;
/** What a word counts for, until the next one. */
const ONE_WORD_S = 2.5;
export const NOT_YET_S = 3;

export class Hint {
  /** Set from outside: who has no camera, or no voice, plays with the mouse. */
  withCamera: boolean;
  canSpeak = true;
  hasHand = false;
  isWaitingForHand = false;
  /** There is water in the hand, and it stays there. */
  holdsWater = false;
  /** What is in the hand does something if it gets close to the candle. */
  hasGas = false;
  private readonly done = new Set<LabEvent['type']>();
  private heard = false;
  private silentS = 0;
  private lastWordS = Infinity;
  /** Hearing words and none of them an element. */
  private confusedS = 0;
  private notYetLeftS = 0;

  constructor(withCamera: boolean) {
    this.withCamera = withCamera;
  }

  learn(event: LabEvent): void {
    // Water that falls on its own teaches nobody how to pour it.
    if (event.type === 'spilled' && !event.wasTilted) return;
    this.done.add(event.type);
  }

  /** It heard something, whatever it was. */
  hear(): void {
    this.heard = true;
    this.lastWordS = 0;
  }

  /** In another language, or after it gave up: what it heard before says nothing about now. */
  listenAgain(): void {
    this.heard = false;
    this.lastWordS = Infinity;
    this.silentS = this.confusedS = 0;
  }

  /** What it heard was an element, also if there is no hand for it yet. */
  understand(): void {
    this.lastWordS = Infinity;
    this.confusedS = 0;
  }

  /** They asked for an element that this page does not have. */
  askForMissing(): void {
    this.notYetLeftS = NOT_YET_S;
  }

  step(dt: number): void {
    this.notYetLeftS = Math.max(0, this.notYetLeftS - dt);
    if (this.hasHand && this.canSpeak && !this.heard) this.silentS += dt;
    this.lastWordS += dt;
    if (this.lastWordS <= ONE_WORD_S) this.confusedS += dt;
  }

  get current(): HintKey | null {
    if (this.notYetLeftS > 0) return 'notYet';
    const started = this.done.has('appeared');
    if (this.withCamera && !this.hasHand && (!started || this.isWaitingForHand)) return 'showHand';
    const speaks = this.withCamera && this.canSpeak;
    if (!started) {
      if (speaks && !this.heard && this.silentS > SILENCE_S) return 'cannotHear';
      if (speaks && this.confusedS > NOT_UNDERSTOOD_S) return 'notUnderstood';
      return speaks ? 'say' : 'press';
    }
    if (this.holdsWater && !this.done.has('spilled')) return 'tilt';
    if (!this.done.has('bonded')) return speaks ? 'sayAnother' : 'pressAnother';
    if (this.hasGas && !this.done.has('gas')) return 'gas';
    return null;
  }
}
