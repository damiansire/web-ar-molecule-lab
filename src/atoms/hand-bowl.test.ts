import { Vector3 } from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import { FORMS_S, HandBowl, HOLDS_S } from './hand-bowl';
import type { Palm } from './in-hand';

const FRAME_S = 1 / 120;
const UP = 0;

let palm: Palm;
let bowl: HandBowl;

beforeEach(() => {
  palm = {
    position: new Vector3(0, 1, 0), present: true, holderY: 1, size: 2, facing: new Vector3(0, 1, 0), fingers: new Vector3(),
    sighting: 1,
  };
  bowl = new HandBowl();
});

/** 0 looks up, 90 to the right and 180 to the floor. */
function turnTo(degrees: number): void {
  const angle = (degrees * Math.PI) / 180;
  palm.facing.set(Math.sin(angle), Math.cos(angle), 0);
  if (palm.fingers.length() > 0) palm.fingers.set(Math.cos(angle), -Math.sin(angle), 0).multiplyScalar(2);
}

/** How much leaves over the edge, in molecules. */
function wait(seconds: number, each: () => void = () => {}): number {
  let spilt = 0;
  for (let t = 0; t < seconds; t += FRAME_S) {
    each();
    bowl.step(FRAME_S);
    spilt += bowl.spilt;
  }
  return spilt;
}

function fill(degrees = UP): void {
  turnTo(degrees);
  bowl.fill(palm.position, palm, true);
}

describe('a hand that holds water', () => {
  it('holds all of it with the palm up', () => {
    fill();
    expect(wait(HOLDS_S)).toBe(0);
    expect(bowl.volume).toBeCloseTo(1);
  });

  it.each([-13, 13])('still holds it with the %s degrees that the detector can be wrong', (degrees) => {
    fill(degrees);
    expect(wait(HOLDS_S)).toBe(0);
  });

  it('pours to the lowest side', () => {
    fill();
    wait(FORMS_S);
    turnTo(45);
    expect(wait(1)).toBeGreaterThan(0.4);
    expect(bowl.towardsEdge.x).toBeGreaterThan(0.5);
    expect(bowl.towardsEdge.y).toBeLessThan(-0.5);
  });

  it('pours more the more it is tilted, and keeps the rest', () => {
    const left = [30, 38, 46].map((degrees) => {
      bowl = new HandBowl();
      fill();
      wait(FORMS_S);
      turnTo(degrees);
      wait(HOLDS_S - FORMS_S);
      return bowl.volume;
    });
    expect(left[0]).toBeLessThan(1);
    expect(left[1]).toBeLessThan(left[0]);
    expect(left[2]).toBeLessThan(left[1]);
    expect(left[2]).toBeGreaterThan(0);
  });

  it.each([['on its side', 90], ['upside down', 180]])('loses all of it %s', (_, degrees) => {
    fill();
    wait(FORMS_S);
    for (let turned = 0; turned <= degrees; turned += 6) {
      turnTo(turned);
      wait(1 / 60);
    }
    wait(1.2);
    expect(bowl.isEmpty).toBe(true);
  });

  it('loses all of it also if the detector did not see it turn over', () => {
    fill();
    wait(FORMS_S);
    turnTo(180);
    wait(0.3);
    expect(bowl.isEmpty).toBe(true);
  });

  it('loses all of it looking at the camera, without anyone doing anything', () => {
    palm.facing.set(0, 0, 1);
    bowl.fill(palm.position, palm, true);
    expect(wait(FORMS_S + 1.5)).toBeCloseTo(1);
    expect(bowl.isEmpty).toBe(true);
  });

  // The detector says the same of the palm and of the back: with a minus, it is the other hand.
  it.each([
    [50, 1], [50, -1], [65, 1], [65, -1], [74, 1], [74, -1],
  ])('pours over its edge a palm that somebody looks at, %s degrees towards them (%s)', (degrees, sign) => {
    const angle = (degrees * Math.PI) / 180;
    palm.facing.set(0, Math.cos(angle), -Math.sin(angle)).multiplyScalar(sign);
    bowl.fill(palm.position, palm, true);
    let cameOff = false;
    wait(FORMS_S + 0.2, () => { cameOff ||= bowl.comesOff; });
    expect(bowl.normal.y).toBeCloseTo(Math.cos(angle));
    expect(cameOff).toBe(false);
    expect(bowl.isEmpty).toBe(false);
    expect(wait(6)).toBeGreaterThan(0.3);
  });

  it.each([-13, -7, 0, 7, 13])('pours the same looking at the camera with the detector wrong by %s degrees', (degrees) => {
    const angle = (degrees * Math.PI) / 180;
    for (const sign of [1, -1]) {
      bowl = new HandBowl();
      palm.facing.set(0, Math.sin(angle), Math.cos(angle)).multiplyScalar(sign);
      bowl.fill(palm.position, palm, true);
      let cameOff = false;
      wait(FORMS_S + 1.6, () => { cameOff ||= bowl.comesOff; });
      expect(bowl.normal.z).toBeGreaterThan(0.9);
      expect(cameOff).toBe(false);
      expect(bowl.isEmpty).toBe(true);
    }
  });

  it('does not care whether the detector sees the palm or the back', () => {
    palm.facing.set(0, -1, 0);
    bowl.fill(palm.position, palm, true);
    expect(wait(HOLDS_S)).toBe(0);
    expect(bowl.normal.y).toBeCloseTo(1);
  });

  it('stays in the other hand, whose palm the detector sees the other way round', () => {
    fill();
    wait(FORMS_S);
    palm.present = false;
    wait(0.5);
    // Both look up, but one is the left one and the other the right one.
    palm.present = true;
    palm.sighting = 2;
    palm.facing.set(0, -1, 0);
    wait(0.8);
    expect(bowl.volume).toBeCloseTo(1);
    expect(bowl.normal.y).toBeCloseTo(1);
  });

  it('is carried by a calm hand and spilt by a brusque one', () => {
    fill();
    wait(FORMS_S);
    let t = 0;
    const move = (seconds: number) => () => {
      t += FRAME_S;
      const u = Math.min(1, t / seconds);
      palm.position.x = 4 * u * u * (3 - 2 * u);
    };
    expect(wait(1.4, move(1.4))).toBe(0);
    t = 0;
    palm.position.x = 0;
    bowl = new HandBowl();
    fill();
    wait(FORMS_S);
    expect(wait(0.8, move(0.35))).toBeGreaterThan(0.3);
  });

  it('is not shaken by the trembling of the detector', () => {
    fill();
    wait(FORMS_S);
    let k = 0;
    expect(wait(HOLDS_S - FORMS_S, () => {
      if (k++ % 5 === 0) palm.position.x = 0.04 * Math.sin(k * 12.9);
    })).toBe(0);
  });

  it('leaks in the end, so that nobody is left waiting', () => {
    fill();
    expect(wait(8)).toBe(0);
    expect(bowl.isEmpty).toBe(true);
  });

  it('overflows with the water of two molecules', () => {
    fill();
    wait(FORMS_S);
    bowl.fill(palm.position, palm, true);
    expect(bowl.volume).toBeCloseTo(2);
    wait(FORMS_S);
    turnTo(20);
    expect(wait(0.6)).toBeGreaterThan(0);
  });

  it('runs over the fingers when it goes to them, and not when it goes to the side', () => {
    palm.fingers.set(2, 0, 0);
    fill();
    wait(FORMS_S);
    turnTo(40);
    wait(0.4);
    expect(bowl.lip).toBeGreaterThan(bowl.edge * 1.4);
    turnTo(-40);
    wait(0.6);
    expect(bowl.lip).toBe(bowl.edge);
  });
});
