import { describe, expect, it } from 'vitest';
import type { Hand } from '../hands';
import { CLOSED, hand, OPEN, turnedHand } from './fake-hand';
import { LOST_AFTER_MS, Palms, PASSES_AFTER_MS } from './palms';
import { LOST_WITHOUT_ANSWERS_MS } from './place';

const FRAME_MS = 33;

/** Shows each group of hands for one frame. */
function watch(palms: Palms, frames: Hand[][], startMs = 0): number {
  let now = startMs;
  for (const hands of frames) {
    now += FRAME_MS;
    palms.update(hands, 1, now);
    palms.forgetLost(now);
  }
  return now;
}

describe('Palms', () => {
  it('finds the middle of the palm', () => {
    const palms = new Palms();
    const now = watch(palms, [[hand(0.3, 0.6)]]);
    const palm = palms.pick(false, now);
    expect(palm?.x).toBeCloseTo(0.3);
    expect(palm?.y).toBeCloseTo(0.6);
  });

  it('a hand that is lost for a moment is still there, and then it is not', () => {
    const palms = new Palms();
    const now = watch(palms, [[hand(0.5, 0.5)], [], []]);
    expect(palms.pick(false, now)).not.toBeNull();
    palms.forgetLost(now + LOST_AFTER_MS);
    expect(palms.pick(false, now + LOST_AFTER_MS)).toBeNull();
  });

  it('a detector that is slow to answer does not lose the hand, and one that died does', () => {
    const palms = new Palms();
    const now = watch(palms, [[hand(0.5, 0.5)]]);
    palms.forgetLost(now + LOST_AFTER_MS * 3);
    expect(palms.all[0].present).toBe(true);
    palms.forgetLost(now + LOST_WITHOUT_ANSWERS_MS);
    expect(palms.all[0].present).toBe(false);
  });

  it('knows which hand is which by where they were, not by what the detector calls them', () => {
    const palms = new Palms();
    watch(palms, [
      [hand(0.2, 0.5, OPEN, 'Left'), hand(0.8, 0.5, OPEN, 'Right')],
      [hand(0.78, 0.5, OPEN, 'Left'), hand(0.22, 0.5, OPEN, 'Right')],
      [hand(0.76, 0.5, OPEN, 'Left')],
    ]);
    expect(palms.all[0].x).toBeLessThan(0.3);
    expect(palms.all[1].x).toBeGreaterThan(0.7);
  });

  it('a hand detected twice is one hand', () => {
    const palms = new Palms();
    watch(palms, [[hand(0.5, 0.5), hand(0.52, 0.5)]]);
    expect(palms.all.filter(({ present }) => present)).toHaveLength(1);
  });

  it('knows which way the palm looks, and how big it is', () => {
    const palms = new Palms();
    const [first] = palms.all;
    watch(palms, [[turnedHand(0.5, 0.5, 0)]]);
    expect(Math.abs(first.facing.z)).toBeCloseTo(1);
    // From the wrist to the knuckles.
    expect(first.size).toBeCloseTo(0.2);
    watch(palms, Array.from({ length: 20 }, () => [turnedHand(0.5, 0.5, 60)]), FRAME_MS);
    expect(Math.abs(first.facing.z)).toBeCloseTo(0.5);
    expect(Math.abs(first.facing.y)).toBeCloseTo(0);
  });

  it('a hand that goes on turning does not flip when it shows its back', () => {
    const palms = new Palms();
    const [first] = palms.all;
    let { x, z } = first.facing;
    let mostTurned = 0;
    let now = 0;
    for (let degrees = 0; degrees <= 180; degrees += 5) {
      now = watch(palms, [[turnedHand(0.5, 0.5, degrees)]], now);
      if (degrees > 0) mostTurned = Math.max(mostTurned, Math.acos(Math.min(1, x * first.facing.x + z * first.facing.z)));
      ({ x, z } = first.facing);
    }
    expect((mostTurned * 180) / Math.PI).toBeLessThan(15);
    expect(Math.abs(first.facing.z)).toBeGreaterThan(0.9);
  });

  it('a hand that turned over between two answers looks the other way, but not because of one doubt', () => {
    const palms = new Palms();
    const [first] = palms.all;
    let now = watch(palms, [[turnedHand(0.5, 0.5, 20)]]);
    const before = first.facing.z;
    now = watch(palms, [[turnedHand(0.5, 0.5, 200)], [turnedHand(0.5, 0.5, 20)]], now);
    expect(first.facing.z * before).toBeGreaterThan(0);
    watch(palms, Array.from({ length: 8 }, () => [turnedHand(0.5, 0.5, 200)]), now);
    expect(first.facing.z * before).toBeLessThan(0);
  });

  it('a detector that answers slowly also has to insist before a hand turns over', () => {
    const palms = new Palms();
    const [first] = palms.all;
    const slowMs = 200;
    let now = 0;
    const answer = (degrees: number) => palms.update([turnedHand(0.5, 0.5, degrees)], 1, now += slowMs);
    answer(20);
    const before = first.facing.z;
    answer(200);
    answer(200);
    expect(first.facing.z * before).toBeGreaterThan(0);
    answer(20);
    answer(200);
    answer(200);
    answer(200);
    expect(first.facing.z * before).toBeLessThan(0);
  });

  it('a hand that comes back soon and close is the same one, and otherwise it can be another', () => {
    const palms = new Palms();
    let now = 0;
    const loseIt = (ms: number) => { now = watch(palms, Array.from({ length: Math.ceil(ms / FRAME_MS) }, () => []), now); };
    const sightingAt = (x: number) => {
      now = watch(palms, [[hand(x, 0.5)]], now);
      return palms.pick(true, now)?.sighting;
    };
    const first = sightingAt(0.2);
    expect(first).toBeGreaterThan(0);
    loseIt(FRAME_MS);
    expect(sightingAt(0.22)).toBe(first);
    loseIt(LOST_AFTER_MS + PASSES_AFTER_MS / 2);
    expect(palms.all[0].present).toBe(false);
    expect(sightingAt(0.3)).toBe(first);
    loseIt(LOST_AFTER_MS * 2);
    const farAway = sightingAt(0.7);
    expect(farAway).not.toBe(first);
    loseIt(LOST_AFTER_MS + PASSES_AFTER_MS * 1.5);
    expect(sightingAt(0.7)).not.toBe(farAway);
  });

  it('knows how far the fingers reach, and where to', () => {
    const palms = new Palms();
    watch(palms, [[hand(0.5, 0.5)]]);
    const { fingers } = palms.all[0];
    expect(fingers.y).toBeCloseTo(OPEN);
    expect(fingers.x).toBeCloseTo(0);
  });

  it('a hand whose turn cannot be told keeps the one it had', () => {
    const palms = new Palms();
    watch(palms, [[turnedHand(0.5, 0.5, 40)], [hand(0.5, 0.5)]]);
    expect(Math.hypot(...Object.values(palms.all[0].facing))).toBeCloseTo(1);
    expect(Math.abs(palms.all[0].facing.z)).toBeCloseTo(Math.cos((40 * Math.PI) / 180));
  });

  it('steadies a still hand and keeps up with a fast one', () => {
    const palms = new Palms();
    const [first] = palms.all;
    watch(palms, [[hand(0.5, 0.5)], [hand(0.504, 0.5)]]);
    expect(first.x - 0.5).toBeLessThan(0.003);
    watch(palms, [[hand(0.6, 0.5)]], 2 * FRAME_MS);
    expect(first.x).toBeGreaterThan(0.58);
  });
});

describe('with two hands', () => {
  const resting = () => hand(0.2, 0.9, CLOSED);

  it('the atoms go to the one that reaches out, also if the other was there first', () => {
    const palms = new Palms();
    let now = watch(palms, [[resting()]]);
    expect(palms.pick(false, now)?.x).toBeCloseTo(0.2);
    now = watch(palms, [[resting(), hand(0.7, 0.4)]], now);
    expect(palms.pick(false, now)?.x).toBeCloseTo(0.7);
  });

  it('the one that has something keeps it when another reaches out more', () => {
    const palms = new Palms();
    let now = watch(palms, [[resting()]]);
    palms.pick(false, now);
    now = watch(palms, [[resting(), hand(0.7, 0.4)]], now);
    expect(palms.pick(true, now)?.x).toBeCloseTo(0.2);
  });

  it('what a lost hand had waits for it, and then goes to the other one', () => {
    const palms = new Palms();
    let now = watch(palms, [[hand(0.7, 0.4), resting()]]);
    palms.pick(false, now);
    while (palms.all[0].present) now = watch(palms, [[resting()]], now);
    expect(palms.pick(true, now)).toBeNull();
    now = watch(palms, Array.from({ length: Math.ceil(PASSES_AFTER_MS / FRAME_MS) }, () => [resting()]), now);
    expect(palms.pick(true, now)?.x).toBeCloseTo(0.2);
  });

  it('one that was lost and comes back somewhere else gets back what it had', () => {
    const palms = new Palms();
    let now = watch(palms, [[hand(0.9, 0.8)]]);
    palms.pick(false, now);
    while (palms.all[0].present) now = watch(palms, [[]], now);
    now = watch(palms, [[hand(0.1, 0.2)]], now);
    expect(palms.pick(true, now)?.x).toBeCloseTo(0.1);
  });

  it('the second one gets back what it had as soon as it is seen again', () => {
    const palms = new Palms();
    let now = watch(palms, [[resting()], [resting(), hand(0.7, 0.4)]]);
    while (palms.all[0].present) now = watch(palms, [[hand(0.7, 0.4)]], now);
    palms.pick(false, now);
    while (palms.all[1].present) now = watch(palms, [[]], now);
    now = watch(palms, [[hand(0.7, 0.4)]], now);
    expect(palms.pick(true, now)?.x).toBeCloseTo(0.7);
  });
});
