import { beforeEach, describe, expect, it } from 'vitest';
import { Hint, NOT_UNDERSTOOD_S, NOT_YET_S, SILENCE_S } from './hint';
import type { LabEvent } from './lab';

const APPEARED = { type: 'appeared' } as LabEvent;
const BONDED = { type: 'bonded' } as LabEvent;

let hint: Hint;

beforeEach(() => {
  hint = new Hint(true);
  hint.hasHand = true;
});

describe('Hint', () => {
  it('asks for the hand first, then for a word', () => {
    hint.hasHand = false;
    expect(hint.current).toBe('showHand');
    hint.hasHand = true;
    expect(hint.current).toBe('say');
  });

  it('says one thing at a time, and stops when it was done once', () => {
    hint.learn(APPEARED);
    expect(hint.current).toBe('sayAnother');
    hint.learn(BONDED);
    expect(hint.current).toBeNull();
  });

  it('says how to pour only to who holds water, until they do it once', () => {
    hint.learn(APPEARED);
    hint.learn(BONDED);
    hint.holdsWater = true;
    expect(hint.current).toBe('tilt');
    hint.learn({ type: 'spilled', wasTilted: false });
    expect(hint.current).toBe('tilt');
    hint.learn({ type: 'spilled', wasTilted: true });
    expect(hint.current).toBeNull();
  });

  it('asks for the hand again only if an atom is waiting for it', () => {
    hint.learn(APPEARED);
    hint.learn(BONDED);
    hint.hasHand = false;
    expect(hint.current).toBeNull();
    hint.isWaitingForHand = true;
    expect(hint.current).toBe('showHand');
  });

  it('who cannot speak presses the atoms', () => {
    hint.canSpeak = false;
    expect(hint.current).toBe('press');
    hint.learn(APPEARED);
    expect(hint.current).toBe('pressAnother');
    expect(new Hint(false).current).toBe('press');
  });

  it('notices that it hears nothing, and not before the hand is up', () => {
    hint.hasHand = false;
    hint.step(SILENCE_S * 2);
    hint.hasHand = true;
    expect(hint.current).toBe('say');
    hint.step(SILENCE_S + 1);
    expect(hint.current).toBe('cannotHear');
    hint.hear();
    expect(hint.current).toBe('say');
  });

  /** Somebody who talks for a while. */
  function talk(seconds: number) {
    for (let t = 0; t < seconds; t += 0.5) {
      hint.hear();
      hint.step(0.5);
    }
  }

  it('one word that is not an atom is not enough to say that it does not understand', () => {
    hint.hear();
    hint.step(NOT_UNDERSTOOD_S * 3);
    expect(hint.current).toBe('say');
  });

  it('an element in between is enough to know that it does, also before there is a hand', () => {
    talk(NOT_UNDERSTOOD_S - 1);
    hint.understand();
    talk(2);
    expect(hint.current).toBe('say');
  });

  it('starts again when it listens in another language', () => {
    talk(NOT_UNDERSTOOD_S + 1);
    hint.listenAgain();
    expect(hint.current).toBe('say');
    hint.step(SILENCE_S + 1);
    expect(hint.current).toBe('cannotHear');
    hint.listenAgain();
    expect(hint.current).toBe('say');
  });

  it('notices that it hears words and not one atom', () => {
    talk(NOT_UNDERSTOOD_S + 1);
    expect(hint.current).toBe('notUnderstood');
    hint.learn(APPEARED);
    expect(hint.current).toBe('sayAnother');
  });

  it('answers for a moment to an element that is not here', () => {
    hint.askForMissing();
    expect(hint.current).toBe('notYet');
    hint.step(NOT_YET_S);
    expect(hint.current).toBe('say');
  });

  it('says what a gas is for while there is one in the hand, until one was used', () => {
    hint.learn(APPEARED);
    hint.learn(BONDED);
    expect(hint.current).toBeNull();
    hint.hasGas = true;
    expect(hint.current).toBe('gas');
    hint.hasGas = false;
    expect(hint.current).toBeNull();
    hint.learn({ type: 'gas' } as LabEvent);
    hint.hasGas = true;
    expect(hint.current).toBeNull();
  });
});
