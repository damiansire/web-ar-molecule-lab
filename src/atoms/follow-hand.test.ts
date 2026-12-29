import { beforeEach, describe, expect, it } from 'vitest';
import type { Hand } from '../hands';
import type { AtomSymbol } from './bonding';
import { hand } from './fake-hand';
import { followHand } from './follow-hand';
import { Lab, SHOWN_S } from './lab';
import { Palms } from './palms';
import { stageFor, USUAL_CAMERA_ASPECT } from './stage';
import { IN_HAND_S } from './water';

const FRAME_S = 1 / 60;
const TO_BOND_S = 0.7;
const stage = stageFor(1600, 900, USUAL_CAMERA_ASPECT);
/** Over the candle, and half open. */
const working = hand(0.5, 0.4, 0.14);
const moreOpen = hand(0.2, 0.4, 0.2);

let lab: Lab;
let palms: Palms;
let nowMs: number;

beforeEach(() => {
  lab = new Lab(() => {});
  palms = new Palms();
  nowMs = 1000;
});

function watch(seconds: number, hands: Hand[]): void {
  for (let t = 0; t < seconds; t += FRAME_S) {
    nowMs += FRAME_S * 1000;
    palms.update(hands, USUAL_CAMERA_ASPECT, nowMs);
    followHand(lab, palms, stage, nowMs);
    lab.step(FRAME_S);
  }
}

function say(symbols: AtomSymbol[], hands: Hand[]): void {
  for (const symbol of symbols) {
    lab.hand.name(symbol);
    watch(TO_BOND_S, hands);
  }
}

describe('followHand', () => {
  it('the water falls from the hand that made it, also if another one reaches out more', () => {
    say(['O'], [working]);
    say(['H', 'H'], [working, moreOpen]);
    watch(SHOWN_S + IN_HAND_S + 0.6, [working, moreOpen]);
    expect(lab.candle.state).toBe('out');
  });

  it('once the water fell, the atoms go to the hand that reaches out more', () => {
    say(['O'], [working]);
    say(['H', 'H'], [working, moreOpen]);
    watch(4, [working, moreOpen]);
    say(['C'], [working, moreOpen]);
    // The camera is a mirror: its left is the right of the room.
    expect(lab.hand.body?.atoms[0].position.x).toBeGreaterThan(2);
  });
});
