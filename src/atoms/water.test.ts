import { Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Palm } from './in-hand';
import { GRAVITY } from './hand-bowl';
import { PASSES_AFTER_MS } from './palms';
import { CANDLE, FLOOR_Y } from './stage';
import type { Piece } from './stream';
import { IN_HAND_S, Water } from './water';

const FRAME_S = 1 / 60;
/** From when it is made, whatever the hand does. */
const LONGEST_IN_HAND_S = 8.2;
/** Also down the side of the candle, that is slower. */
const TO_THE_FLOOR_S = 2;
let palm: Palm;
let water: Water;
let hits: number;

beforeEach(() => {
  let seed = 1;
  vi.spyOn(Math, 'random').mockImplementation(() => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  });
  hits = 0;
  water = new Water(() => { hits++; });
  palm = {
    position: new Vector3(0, 2, 0), present: true, holderY: 2, size: 2, facing: new Vector3(0, 0, 1), fingers: new Vector3(),
    sighting: 1,
  };
});

afterEach(() => { vi.restoreAllMocks(); });

function wait(seconds: number, each: () => void = () => {}, frame = FRAME_S): void {
  for (let t = 0; t < seconds; t += frame) {
    each();
    water.step(frame);
  }
}

const alive = () => water.stream.pieces.filter((piece) => piece.alive);

/** 0 looks up, 90 to the right and 180 to the floor. */
function turnTo(degrees: number): void {
  const angle = (degrees * Math.PI) / 180;
  palm.facing.set(Math.sin(angle), Math.cos(angle), 0);
}

/** Water that is already quiet in a flat palm. */
function holdFlat(): void {
  turnTo(0);
  water.hold(palm.position, palm, false);
  wait(IN_HAND_S + 0.15);
}

describe('the water', () => {
  it.each([0, 20, 28, 31.5, 34, 36, 38, 45, 60, 90, 180])('is all gone in some 8 seconds in a hand tilted %s degrees', (degrees) => {
    holdFlat();
    turnTo(degrees);
    wait(LONGEST_IN_HAND_S - IN_HAND_S - 0.15);
    expect(water.isInHand).toBe(false);
    wait(TO_THE_FLOOR_S);
    expect(alive()).toHaveLength(0);
    expect(water.stream.drops.some((drop) => drop.alive)).toBe(false);
  });

  it('a drop that grows at the edge falls: it does not go back into the hand', () => {
    holdFlat();
    turnTo(31.5);
    let hung = 0;
    let wentBack = 0;
    wait(LONGEST_IN_HAND_S, () => {
      const fell = alive().some(({ ageS }) => ageS < 1.5 * FRAME_S);
      if (hung > 0.004 && water.hanging < 0.002 && !fell) wentBack++;
      hung = water.hanging;
    });
    expect(wentBack).toBe(0);
  });

  it('falls when its hand is gone, after the time that the hand has to come back', () => {
    holdFlat();
    palm.present = false;
    wait(PASSES_AFTER_MS / 1000 - 0.1);
    expect(water.isInHand).toBe(true);
    wait(1);
    expect(water.isInHand).toBe(false);
  });

  it('stays in a hand that was only lost for a moment', () => {
    holdFlat();
    palm.present = false;
    wait(0.5);
    palm.present = true;
    wait(0.6);
    expect(water.bowl.volume).toBeCloseTo(1);
  });

  it('nobody holds it when there is no hand', () => {
    holdFlat();
    wait(1);
    expect(water.isHeld).toBe(true);
    palm.present = false;
    wait(FRAME_S);
    expect(water.isHeld).toBe(false);
  });

  it('falls in one thread that breaks into drops', () => {
    palm.position.y = 4;
    water.hold(palm.position, palm, false);
    let longest = 0;
    let broken = 0;
    const joints = new Map<Piece, Piece>();
    wait(2.5, () => {
      const falling = alive();
      longest = Math.max(longest, falling.filter((piece) => piece.ahead || piece.behind).length);
      // Both are still falling, and they were joined a moment ago.
      for (const [piece, ahead] of joints) if (piece.alive && ahead.alive && piece.ahead !== ahead) broken++;
      joints.clear();
      for (const piece of falling) if (piece.ahead) joints.set(piece, piece.ahead);
    });
    expect(longest).toBeGreaterThan(12);
    expect(broken).toBeGreaterThan(0);
  });

  it.each([60, 90, 144, 240])('the first water of a thread hangs from the hand and not from where the last one was, at %s frames a second', (fps) => {
    turnTo(90);
    palm.position.set(-5, 3, 0);
    water.hold(palm.position, palm, false);
    wait(2.5, () => {}, 1 / fps);
    let seen = 0;
    let farthest = 0;
    const look = () => {
      if (water.hanging < 0.001 || water.stream.newest) return;
      seen++;
      farthest = Math.max(farthest, Math.hypot(water.hangsX - palm.position.x, water.hangsY - palm.position.y));
    };
    for (const startsOver of [false, true]) {
      if (startsOver) water.reset();
      palm.position.x += 5;
      water.hold(palm.position, palm, false);
      wait(1.2, look, 1 / fps);
      wait(1.5, () => {}, 1 / fps);
    }
    if (fps > 60) expect(seen).toBeGreaterThan(0);
    expect(farthest).toBeLessThan(water.bowl.edge * 1.1);
  });

  it('falls as a thing that is thrown: a tilted hand pours on a candle that is next to it', () => {
    palm.facing.set(0, 1, 0);
    palm.position.set(-2.4, 1.7, 0);
    water.hold(palm.position, palm, false);
    wait(1);
    expect(hits).toBe(0);
    palm.facing.set(Math.sin(0.73), Math.cos(0.73), 0);
    wait(1.6);
    expect(hits).toBeGreaterThan(0);
  });

  it('keeps the speed of the hand', () => {
    water.hold(palm.position, palm, false);
    wait(0.8);
    let k = 0;
    wait(0.5, () => { palm.position.x = 6 * (++k * FRAME_S); });
    expect(Math.max(...alive().map((piece) => piece.vx))).toBeGreaterThan(3);
  });

  it('drips from a flat palm, and a drop is enough to put out the candle', () => {
    palm.facing.set(0, 1, 0);
    water.hold(palm.position, palm, false);
    wait(2.2);
    expect(hits).toBe(0);
    wait(3);
    expect(hits).toBeGreaterThan(0);
  });

  it('over a head it falls at once, with nothing to hold it', () => {
    palm.facing.set(0, 0.93, 0.37);
    water.hold(palm.position, palm, true);
    wait(2.4);
    expect(water.isInHand).toBe(false);
    expect(hits).toBeGreaterThan(0);
  });

  it('is the same on a slow screen: it takes the same to fall and nothing jumps', () => {
    const fallsAt = [1 / 120, 1 / 60, 1 / 20].map((frame) => {
      water = new Water(() => { hits++; });
      hits = 0;
      water.hold(palm.position, palm, false);
      let t = 0;
      while (hits === 0 && t < 4) {
        water.step(frame);
        t += frame;
      }
      return t;
    });
    expect(Math.max(...fallsAt) - Math.min(...fallsAt)).toBeLessThan(0.08);
    const fall = Math.sqrt((2 * (palm.position.y - CANDLE.waxTop)) / GRAVITY);
    expect(fallsAt[0]).toBeGreaterThan(fall);
  });

  it('gives way to the next atom', () => {
    palm.facing.set(0, 1, 0);
    water.hold(palm.position, palm, false);
    wait(1);
    water.giveWay();
    wait(1);
    expect(water.isInHand).toBe(false);
  });

  it.each([
    ['right over the wax', 2, 0, CANDLE.waxTop + 0.3],
    ['at the flame', 2, 0, CANDLE.flameY],
    ['at the flame, close to the camera', 3, 0, CANDLE.flameY],
    ['with its lower edge far below the wax', 3, 0, CANDLE.waxTop + 0.3],
    ['at the flame, a little to one side', 2, 0.6, CANDLE.flameY],
  ])('puts out the candle from a hand that is %s', (_, size, x, y) => {
    palm.size = size;
    palm.position.set(x, y, 0);
    water.hold(palm.position, palm, false);
    wait(3);
    expect(hits).toBeGreaterThan(0);
  });

  it('drips on the wick from a flat hand that is in front of the flame', () => {
    palm.position.set(0, CANDLE.waxTop + 0.1, 0);
    holdFlat();
    expect(hits).toBe(0);
    wait(3);
    expect(hits).toBeGreaterThan(0);
  });

  it('in front of the flame, it puts it out when it falls and not while the hand has it', () => {
    palm.position.set(0, CANDLE.flameY, 0);
    holdFlat();
    wait(1);
    expect(hits).toBe(0);
    turnTo(50);
    wait(0.6);
    expect(hits).toBeGreaterThan(0);
  });

  it.each([
    ['beside the flame', 2, 1.4, CANDLE.flameY],
    ['beside the flame, close to the camera', 3, -1.8, CANDLE.flameY],
    ['under the wax', 2, 0, CANDLE.waxTop - 0.8],
    ['under the wax, close to the camera', 3, 0, CANDLE.waxTop - 1],
  ])('leaves the candle burning from a hand that is %s', (_, size, x, y) => {
    palm.size = size;
    palm.position.set(x, y, 0);
    water.hold(palm.position, palm, false);
    wait(4);
    expect(water.isInHand).toBe(false);
    expect(hits).toBe(0);
  });

  it('puts out the flame also from the fingers, before it leaves them', () => {
    const piece = water.stream.addToThread(CANDLE.x - 1, CANDLE.flameY - 0.1, 0, 0, 0.01);
    Object.assign(piece, { distanceToLip: 3, slideX: 1, slideY: 0, slideSpeed: 3, slope: 0 });
    wait(0.5);
    expect(piece.distanceToLip).toBeGreaterThan(0);
    expect(hits).toBeGreaterThan(0);
  });

  it('puts out the flame also when it only crosses it on its way to the floor', () => {
    water.stream.addToThread(CANDLE.x - 1, CANDLE.flameY - 0.1, 10, 0, 0.01);
    wait(0.5);
    expect(hits).toBeGreaterThan(0);
  });

  it('never goes under the floor and never runs out of room, however much falls', () => {
    palm.position.y = 4.5;
    let most = 0;
    let lowest = Infinity;
    let isBroken = false;
    wait(20, () => {
      if (!water.isInHand) water.hold(palm.position, palm, false);
      const falling = alive();
      most = Math.max(most, falling.length);
      // Asking `expect` about each piece takes seconds on a busy computer.
      for (const { x, y, radius } of falling) {
        isBroken ||= !Number.isFinite(x + y + radius);
        lowest = Math.min(lowest, y);
      }
    });
    expect(isBroken).toBe(false);
    expect(lowest).toBeGreaterThanOrEqual(FLOOR_Y);
    expect(most).toBeGreaterThan(20);
    expect(most).toBeLessThan(water.stream.pieces.length / 2);
  });
});
