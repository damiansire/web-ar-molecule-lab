/**
 * A button that a hand presses by staying on it, for an action that loses something: a hand
 * that was just resting there must not press it.
 */

/** Seen elsewhere for less than this, the tracking only lost the hand on the button for some frames. */
export const HAND_LEFT_MS = 400;

/** Out of the button for no more than this, the hand may still be there: the charge waits for it. */
export const HAND_LOST_MS = 200;

/** Where the hands are: one on the button, all of them elsewhere, or none in sight. */
export type HandsAt = 'button' | 'elsewhere' | 'unseen';

export class HoldButton {
  private readonly holdMs: number;
  private heldMs = 0;
  private awayMs = 0;
  private elsewhereMs = 0;
  /** A hand can arrive and press: the button was left since the last time it could not. */
  private ready = false;

  constructor(holdMs: number) {
    this.holdMs = holdMs;
  }

  /** From 0 to 1. */
  get progress(): number {
    return this.heldMs / this.holdMs;
  }

  /**
   * Once per frame; true when it is pressed. It looks at the button and not at each hand
   * because the tracking can swap left and right while both are still.
   */
  update(hands: HandsAt, canAct: boolean, dtMs: number): boolean {
    if (hands !== 'button') {
      this.awayMs += dtMs;
      if (this.awayMs > HAND_LOST_MS) this.heldMs = 0;
      // A hand that comes back into sight on the button may never have left it.
      if (hands === 'elsewhere') this.elsewhereMs += dtMs;
      if (this.elsewhereMs >= HAND_LEFT_MS) this.ready = true;
      return false;
    }
    this.awayMs = 0;
    this.elsewhereMs = 0;
    if (!canAct) this.ready = false;
    this.heldMs = this.ready ? this.heldMs + dtMs : 0;
    if (this.heldMs < this.holdMs) return false;
    this.heldMs = 0;
    this.ready = false;
    return true;
  }
}
