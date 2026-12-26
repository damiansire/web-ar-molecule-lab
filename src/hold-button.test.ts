import { describe, it, expect } from 'vitest';
import { HAND_LEFT_MS, HAND_LOST_MS, HoldButton, type HandsAt } from './hold-button';

const HOLD_MS = 1800;
const FRAME_MS = 20;

/** Runs the button for `ms` and counts how many times it is pressed. */
function run(button: HoldButton, hands: HandsAt, ms: number, canAct = true): number {
  let presses = 0;
  for (let t = 0; t < ms; t += FRAME_MS) if (button.update(hands, canAct, FRAME_MS)) presses++;
  return presses;
}

/** A button with a hand in sight that has not touched it yet. */
function freeButton(): HoldButton {
  const button = new HoldButton(HOLD_MS);
  run(button, 'elsewhere', HAND_LEFT_MS);
  return button;
}

describe('HoldButton', () => {
  it('is pressed by a hand that arrives and stays the whole time, with its progress', () => {
    const button = freeButton();
    expect(run(button, 'button', HOLD_MS / 2)).toBe(0);
    expect(button.progress).toBeCloseTo(0.5);
    expect(run(button, 'button', HOLD_MS / 2 - FRAME_MS)).toBe(0);
    expect(run(button, 'button', FRAME_MS)).toBe(1);
  });

  it.each(['elsewhere', 'unseen'] as const)('starts from zero if the hand leaves before the end (%s)', (away) => {
    const button = freeButton();
    run(button, 'button', HOLD_MS - FRAME_MS);
    run(button, away, HAND_LOST_MS + FRAME_MS);
    expect(button.progress).toBe(0);
    expect(run(button, 'button', HOLD_MS - FRAME_MS)).toBe(0);
    expect(run(button, 'button', FRAME_MS)).toBe(1);
  });

  it.each(['elsewhere', 'unseen'] as const)('waits, without charging, while the hand is lost for some frames (%s)', (away) => {
    const button = freeButton();
    run(button, 'button', HOLD_MS / 2);
    // More than once: the time lost does not add up.
    for (let i = 0; i < 3; i++) {
      run(button, away, HAND_LOST_MS);
      expect(button.progress).toBeCloseTo(0.5 + (i * FRAME_MS) / HOLD_MS);
      expect(run(button, 'button', FRAME_MS)).toBe(0);
    }
    expect(run(button, 'button', HOLD_MS / 2 - 4 * FRAME_MS)).toBe(0);
    expect(run(button, 'button', FRAME_MS)).toBe(1);
  });

  it('does not charge while there is nothing to act on', () => {
    const button = freeButton();
    expect(run(button, 'button', HOLD_MS * 3, false)).toBe(0);
    expect(button.progress).toBe(0);
  });

  it('after a press, the hand has to leave before it charges again', () => {
    const button = freeButton();
    expect(run(button, 'button', HOLD_MS * 4)).toBe(1);
    expect(button.progress).toBe(0);
    run(button, 'elsewhere', HAND_LEFT_MS);
    expect(run(button, 'button', HOLD_MS)).toBe(1);
  });

  it('ignores a hand that is already there when the tracking starts, until it leaves', () => {
    const button = new HoldButton(HOLD_MS);
    run(button, 'unseen', 5000);
    expect(run(button, 'button', HOLD_MS * 2)).toBe(0);
    run(button, 'elsewhere', HAND_LEFT_MS);
    expect(run(button, 'button', HOLD_MS)).toBe(1);
  });

  it('ignores a hand that was there before there was something to act on', () => {
    const button = freeButton();
    run(button, 'button', HOLD_MS, false);
    expect(run(button, 'button', HOLD_MS * 2)).toBe(0);
  });

  it('does not take the tracking losing a resting hand as the hand leaving', () => {
    const button = new HoldButton(HOLD_MS);
    // Both hands lost, for any time; and only the resting one, for some frames.
    for (const [away, ms] of [['unseen', 3000], ['elsewhere', HAND_LEFT_MS / 2]] as const) {
      for (let i = 0; i < 5; i++) {
        expect(run(button, 'button', HOLD_MS)).toBe(0);
        run(button, away, ms);
      }
    }
  });
});
