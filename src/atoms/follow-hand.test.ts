import { beforeEach, describe, expect, it } from 'vitest';
import type { Hand } from '../hands';
import type { AtomSymbol } from './bonding';
import { flatHand, hand } from './fake-hand';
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

  describe('a hand that holds water and is lost for a moment', () => {
    const LOST_S = 0.6;
    const water = () => (lab.water.isInHand ? lab.water.bowl.volume : 0);

    beforeEach(() => {
      const palmUp = [flatHand(0.3, 0.4, 0)];
      say(['O', 'H', 'H'], palmUp);
      watch(SHOWN_S + IN_HAND_S, palmUp);
      expect(water()).toBeCloseTo(1);
      watch(LOST_S, []);
    });

    it('drops it if it comes back turned over', () => {
      watch(1, [flatHand(0.32, 0.42, 180)]);
      expect(water()).toBe(0);
    });

    it('still has it if it comes back as it was, also if the first answer is wrong', () => {
      watch(FRAME_S, [flatHand(0.3, 0.4, 180)]);
      watch(0.6, [flatHand(0.3, 0.4, 0)]);
      expect(water()).toBeGreaterThan(0.9);
    });

    it('gives it to one that shows up somewhere else, whichever hand it is', () => {
      watch(1, [flatHand(0.75, 0.4, 180)]);
      expect(water()).toBeGreaterThan(0.4);
    });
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
