import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Body, RoomAtom } from './body';
import type { AtomSymbol } from './bonding';
import { FED_S, RELIGHT_S } from './candle';
import { WAITS_FOR_HAND_S } from './in-hand';
import { BEND, GAS_TRAVEL_S, Lab, SHOWN_S, type LabEvent } from './lab';
import { CANDLE } from './stage';
import { IN_HAND_S } from './water';

const FRAME_S = 1 / 60;
/** More than what an atom takes to appear and bond. */
const TO_BOND_S = 0.7;

let lab: Lab;
let events: LabEvent[];

beforeEach(() => {
  // Always the same luck: with some, a molecule that starts straight takes longer to bend.
  let seed = 1;
  vi.spyOn(Math, 'random').mockImplementation(() => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  });
  events = [];
  lab = new Lab((event) => events.push(event));
});

afterEach(() => { vi.restoreAllMocks(); });

function wait(seconds: number): void {
  for (let t = 0; t < seconds; t += FRAME_S) lab.step(FRAME_S);
}

function holdOut(at: { x: number; y: number }): void {
  lab.hand.palm.position.set(at.x, at.y, 0);
  lab.hand.palm.holderY = at.y;
  lab.hand.palm.present = true;
}

/** Moves the hand in a straight line, as fast as a calm person. */
function moveTo(to: { x: number; y: number }, seconds = 0.5): void {
  const { x, y } = lab.hand.palm.position;
  for (let t = 0; t < seconds; t += FRAME_S) {
    const done = Math.min(1, (t + FRAME_S) / seconds);
    holdOut({ x: x + (to.x - x) * done, y: y + (to.y - y) * done });
    lab.step(FRAME_S);
  }
}

/** 0 is a palm that looks up, and 90 one that looks to the right. */
function tilt(degrees: number): void {
  const angle = (degrees * Math.PI) / 180;
  lab.hand.palm.facing.set(Math.sin(angle), Math.cos(angle), 0);
}

/** Names the atoms one by one, waiting for each to bond. */
function say(...symbols: AtomSymbol[]): void {
  for (const symbol of symbols) {
    lab.hand.name(symbol);
    wait(TO_BOND_S);
  }
}

function inHand(): Body {
  const { body } = lab.hand;
  if (!body) throw new Error('The hand is empty');
  return body;
}

const count = (type: LabEvent['type']) => events.filter((event) => event.type === type).length;
const symbols = () => lab.hand.body?.atoms.map(({ symbol }) => symbol).sort().join('') ?? '';
const madeFormulas = () => events.flatMap((event) => (event.type === 'closed' ? [event.body.molecule?.formula] : []));

function angle(centre: RoomAtom, a: RoomAtom, b: RoomAtom): number {
  const one = a.position.clone().sub(centre.position);
  return (one.angleTo(b.position.clone().sub(centre.position)) * 180) / Math.PI;
}

const FAR_FROM_CANDLE = { x: 0, y: 2.8 };
const ABOVE_CANDLE = { x: 0, y: 0.6 };
const AT_FLAME = { x: 0.6, y: CANDLE.flameY + 0.8 };

describe('naming atoms', () => {
  it('the first one appears in the middle of the palm', () => {
    holdOut({ x: 3, y: 1 });
    lab.hand.name('O');
    wait(0.1);
    const [{ position }] = inHand().atoms;
    expect(position.x).toBeCloseTo(3, 1);
    expect(position.y).toBeCloseTo(1, 1);
  });

  it('the next one appears and bonds by itself', () => {
    holdOut(FAR_FROM_CANDLE);
    say('O');
    lab.hand.name('H');
    wait(0.1);
    expect(lab.hand.bodies).toHaveLength(2);
    expect(count('bonded')).toBe(0);
    wait(TO_BOND_S);
    expect(lab.hand.bodies).toHaveLength(1);
    expect(symbols()).toBe('HO');
  });

  it('several at once bond one at a time', () => {
    holdOut(FAR_FROM_CANDLE);
    (['C', 'H', 'H', 'H', 'H'] as const).forEach((symbol) => lab.hand.name(symbol));
    let mostAtOnce = 0;
    for (let t = 0; t < 4; t += FRAME_S) {
      const before = count('bonded');
      lab.step(FRAME_S);
      mostAtOnce = Math.max(mostAtOnce, count('bonded') - before);
    }
    expect(mostAtOnce).toBe(1);
    expect(inHand().molecule?.formula).toBe('CH₄');
  });

  it('what is in the hand keeps up with it, and its middle stays in the palm', () => {
    holdOut({ x: -4, y: 2 });
    say('C', 'O');
    moveTo({ x: 4, y: 2 }, 0.8);
    const { atoms } = inHand();
    const middle = atoms.reduce((sum, { position }) => sum + position.x, 0) / atoms.length;
    // At 10 units a second, less than what the hand moves in 60 ms.
    expect(Math.abs(4 - middle)).toBeLessThan(0.6);
    wait(0.5);
    const later = atoms.reduce((sum, { position }) => sum + position.x, 0) / atoms.length;
    expect(later).toBeCloseTo(4, 1);
  });
});

describe('without a hand', () => {
  it('an atom named a moment before waits for it', () => {
    lab.hand.name('O');
    wait(1);
    expect(lab.hand.isWaitingForHand).toBe(true);
    expect(lab.hand.bodies).toHaveLength(0);
    holdOut(FAR_FROM_CANDLE);
    wait(0.1);
    expect(symbols()).toBe('O');
  });

  it('but not one named long ago', () => {
    lab.hand.name('O');
    wait(WAITS_FOR_HAND_S + 0.5);
    holdOut(FAR_FROM_CANDLE);
    wait(0.5);
    expect(lab.hand.bodies).toHaveLength(0);
  });

  it('what it had stays there, and goes to the hand when it comes back', () => {
    holdOut({ x: -3, y: 2 });
    say('C');
    lab.hand.palm.present = false;
    wait(3);
    const [{ position }] = inHand().atoms;
    expect(Math.hypot(position.x + 3, position.y - 2)).toBeLessThan(0.5);
    holdOut({ x: 3, y: 1 });
    wait(0.6);
    expect(position.x).toBeCloseTo(3, 0);
  });
});

describe('what comes out', () => {
  it.each([['O', 'H', 'H'], ['H', 'O', 'H'], ['H', 'H', 'O']] as const)(
    '%s, %s and %s are water, bent as in reality', (...order) => {
      holdOut(FAR_FROM_CANDLE);
      say(...order);
      // With the two hydrogens first, they part and bond one by one. From the last bond it takes
      // up to 0.7 s to bend, and a second to become water.
      const isBent = () => inHand().molecule?.formula === 'H₂O' && inHand().sinceBond > 0.8;
      for (let t = 0; t < 3 && !isBent(); t += FRAME_S) lab.step(FRAME_S);
      const { molecule, atoms } = inHand();
      expect(molecule?.formula).toBe('H₂O');
      const oxygen = atoms.find(({ symbol }) => symbol === 'O')!;
      const [h1, h2] = atoms.filter(({ symbol }) => symbol === 'H');
      expect(angle(oxygen, h1, h2)).toBeGreaterThan(95);
      expect(angle(oxygen, h1, h2)).toBeLessThan(125);
    },
  );

  it.each([['C', 'O', 'O'], ['O', 'C', 'O'], ['O', 'O', 'C']] as const)(
    '%s, %s and %s are carbon dioxide, straight as in reality', (...order) => {
      holdOut(FAR_FROM_CANDLE);
      say(...order);
      wait(2);
      const { molecule, atoms } = inHand();
      expect(molecule?.formula).toBe('CO₂');
      const [a, b] = atoms.filter(({ symbol }) => symbol === 'O');
      expect(angle(atoms.find(({ symbol }) => symbol === 'C')!, a, b)).toBeGreaterThan(165);
    },
  );

  it('two oxygens close with a double bond', () => {
    holdOut(FAR_FROM_CANDLE);
    say('O', 'O');
    expect(inHand().molecule?.formula).toBe('O₂');
    expect(inHand().bonds[0].order).toBe(2);
  });

  it('something without a use stays in the hand until another atom is named', () => {
    holdOut(FAR_FROM_CANDLE);
    say('H', 'H');
    wait(SHOWN_S * 3);
    expect(inHand().molecule?.formula).toBe('H₂');
    say('H');
    expect(symbols()).toBe('H');
    wait(1);
    expect(lab.hand.bodies).toHaveLength(1);
  });

  it('never makes O=C=C=O, which falls apart in an instant: the last oxygen bounces', () => {
    holdOut(FAR_FROM_CANDLE);
    say('O', 'C', 'C', 'O');
    expect(count('bonded')).toBe(2);
    expect(count('bounced')).toBe(1);
    expect(symbols()).toBe('CCO');
    wait(1);
    expect(lab.hand.bodies).toHaveLength(1);
  });

  it('nor three oxygens in a row', () => {
    holdOut(FAR_FROM_CANDLE);
    say('H', 'O', 'O', 'O');
    expect(count('bounced')).toBe(1);
    expect(symbols()).toBe('HOO');
    say('H');
    expect(inHand().molecule?.formula).toBe('H₂O₂');
  });
});

describe('what each molecule does', () => {
  it('water falls from the hand and puts out the candle, which lights itself again', () => {
    holdOut(ABOVE_CANDLE);
    say('O', 'H', 'H');
    expect(lab.candle.state).toBe('burning');
    wait(SHOWN_S + IN_HAND_S + 0.6);
    expect(count('becameWater')).toBe(1);
    expect(lab.hand.body).toBeNull();
    expect(lab.candle.state).toBe('out');
    wait(RELIGHT_S);
    expect(lab.candle.state).toBe('burning');
  });

  it('water falls from where the hand is, and not from where it was made', () => {
    holdOut({ x: -4, y: 2 });
    say('O', 'H', 'H');
    moveTo(ABOVE_CANDLE);
    wait(SHOWN_S + IN_HAND_S);
    expect(lab.candle.state).toBe('out');
  });

  it('a flat palm holds the water until it is tilted, and there is a moment to say so', () => {
    holdOut({ x: -3, y: 1 });
    lab.hand.palm.facing.set(0, 1, 0);
    say('O', 'H', 'H');
    wait(SHOWN_S + IN_HAND_S + 0.9);
    expect(lab.water.isHeld).toBe(true);
    expect(count('spilled')).toBe(0);
    lab.hand.palm.facing.set(-Math.SQRT1_2, Math.SQRT1_2, 0);
    wait(1);
    expect(lab.water.isHeld).toBe(false);
    expect(events.filter((event) => event.type === 'spilled' && event.wasTilted)).toHaveLength(1);
  });

  it('tells once that the water left, also when all of it falls at the same time', () => {
    holdOut({ x: -3, y: 1 });
    lab.hand.palm.facing.set(0, 1, 0);
    say('O', 'H', 'H');
    wait(SHOWN_S + IN_HAND_S);
    lab.hand.palm.facing.set(0, -1, 0);
    wait(0.5);
    expect(lab.water.isInHand).toBe(false);
    expect(count('spilled')).toBe(1);
  });

  it('tells every time that water leaves the hand', () => {
    holdOut({ x: -3, y: 1 });
    lab.hand.palm.facing.set(0, 1, 0);
    say('O', 'H', 'H');
    wait(SHOWN_S + IN_HAND_S);
    tilt(40);
    wait(0.35);
    tilt(0);
    wait(0.6);
    expect(count('spilled')).toBe(1);
    expect(lab.water.bowl.volume).toBeGreaterThan(0.5);
    tilt(40);
    wait(0.6);
    expect(count('spilled')).toBe(2);
  });

  it('a jolt spills water, and nobody learns from it how to pour', () => {
    holdOut({ x: -3, y: 1 });
    lab.hand.palm.facing.set(0, 1, 0);
    say('O', 'H', 'H');
    wait(SHOWN_S + IN_HAND_S + 0.9);
    moveTo({ x: 3, y: 1 }, 0.3);
    wait(0.5);
    const told = events.flatMap((event) => (event.type === 'spilled' ? [event.wasTilted] : []));
    expect(told.length).toBeGreaterThan(0);
    expect(told).not.toContain(true);
  });

  it('drops that fall between the fingers are not somebody pouring', () => {
    holdOut({ x: -3, y: 1 });
    lab.hand.palm.facing.set(0, 1, 0);
    say('O', 'H', 'H');
    wait(SHOWN_S + IN_HAND_S + 8);
    expect(lab.water.isInHand).toBe(false);
    expect(count('spilled')).toBe(0);
  });

  it('tells nothing if the hand was tilted and no water fell', () => {
    for (let degrees = 16; degrees <= 32; degrees += 0.5) {
      lab.reset();
      events.length = 0;
      holdOut({ x: -3, y: 1 });
      lab.hand.palm.facing.set(0, 1, 0);
      say('O', 'H', 'H');
      wait(SHOWN_S + IN_HAND_S);
      tilt(degrees);
      wait(0.4);
      tilt(0);
      wait(0.2);
      const fell = lab.water.stream.pieces.some(({ alive }) => alive);
      if (!fell) expect(count('spilled'), `at ${degrees} degrees`).toBe(0);
    }
  });

  it('water in a palm falls when the next atom needs it', () => {
    holdOut({ x: -3, y: 1 });
    lab.hand.palm.facing.set(0, 1, 0);
    say('O', 'H', 'H');
    wait(SHOWN_S + IN_HAND_S + 0.9);
    say('C');
    expect(symbols()).toBe('C');
    wait(0.6);
    expect(lab.water.isInHand).toBe(false);
  });

  it('water far from the candle leaves it burning', () => {
    holdOut({ x: -3, y: 1 });
    say('O', 'H', 'H');
    wait(SHOWN_S + 2);
    expect(count('becameWater')).toBe(1);
    expect(lab.candle.state).toBe('burning');
  });

  it('water poured lower than the flame falls past the candle, and does not jump up to it', () => {
    holdOut({ x: 0, y: CANDLE.waxTop - 0.8 });
    say('O', 'H', 'H');
    wait(SHOWN_S + IN_HAND_S + 0.6);
    expect(count('becameWater')).toBe(1);
    expect(lab.candle.state).toBe('burning');
  });

  it('there is a gas in the hand until another atom takes its place', () => {
    holdOut(FAR_FROM_CANDLE);
    say('O');
    expect(lab.hasGas).toBe(false);
    say('O');
    expect(lab.hasGas).toBe(true);
    say('H');
    expect(lab.hasGas).toBe(false);
  });

  it('an atom named while the water is still a molecule starts the next one', () => {
    holdOut(FAR_FROM_CANDLE);
    (['O', 'H', 'H', 'C', 'O'] as const).forEach((symbol) => lab.hand.name(symbol));
    wait(5);
    expect(madeFormulas()).toEqual(['H₂O']);
    expect(count('becameWater')).toBe(1);
    expect(symbols()).toBe('CO');
  });

  it('oxygen makes the flame grow, only near it', () => {
    holdOut(FAR_FROM_CANDLE);
    say('O', 'O');
    wait(SHOWN_S * 2);
    expect(lab.candle.state).toBe('burning');
    moveTo(AT_FLAME);
    wait(GAS_TRAVEL_S + 0.5);
    expect(lab.candle.state).toBe('fed');
    expect(lab.candle.flame).toBeGreaterThan(2);
    wait(FED_S);
    expect(lab.candle.state).toBe('burning');
  });

  it('a gas in a palm next to the candle is near, whichever way it turned', () => {
    holdOut({ x: 1.6, y: -0.6 });
    say('C', 'O', 'O');
    wait(SHOWN_S + GAS_TRAVEL_S);
    expect(lab.candle.state).toBe('out');
  });

  // Over the candle: a person of a usual height, and one with a low chair or a high camera.
  it.each([3, 1.2])('over a head at %d a gas waits until it bends down', (y) => {
    lab.isOverHead = true;
    // However the molecule turned: the lowest of its atoms is not a reason.
    for (let turn = 0; turn < 12; turn++) {
      lab.reset();
      holdOut({ x: 0, y });
      say('C', 'O', 'O');
      wait(SHOWN_S * 3);
      expect(lab.candle.state).toBe('burning');
      expect(inHand().molecule?.formula).toBe('CO₂');
      moveTo({ x: 0, y: Math.min(y - BEND * 1.1, CANDLE.flameY + 4) });
      wait(GAS_TRAVEL_S + 0.1);
      expect(lab.candle.state).toBe('out');
    }
  });

  it('over a head that was already bent when it was made, it does not have to go up first', () => {
    lab.isOverHead = true;
    holdOut({ x: 0, y: 3 });
    say('C', 'O');
    moveTo({ x: 0, y: 1 });
    wait(5);
    say('O');
    wait(SHOWN_S + GAS_TRAVEL_S);
    expect(lab.candle.state).toBe('out');
  });

  it.each([
    ['sat down just before', () => {}],
    ['starts over', () => lab.reset()],
    ['came in after somebody taller', () => {
      // The palm stays where it was seen last.
      holdOut({ x: 0, y: 3 });
      lab.hand.palm.present = false;
      wait(1);
      holdOut({ x: 0, y: 1 });
    }],
  ])('who %s is not bent', (_, happens) => {
    lab.isOverHead = true;
    holdOut({ x: 0, y: 3 });
    wait(1);
    moveTo({ x: 0, y: 1 });
    happens();
    say('C', 'O', 'O');
    wait(SHOWN_S * 3);
    expect(count('gas')).toBe(0);
  });

  it('who comes in low, with nobody there before, is not bent', () => {
    lab.isOverHead = true;
    wait(1);
    holdOut({ x: 0, y: -1.5 });
    say('O', 'O');
    wait(SHOWN_S * 3);
    expect(count('gas')).toBe(0);
  });

  it('over a head that was lost, where it was seen last does not count as standing up', () => {
    lab.isOverHead = true;
    holdOut({ x: 0, y: 0 });
    say('O', 'O');
    lab.hand.palm.present = false;
    lab.hand.palm.holderY = 3;
    wait(0.5);
    holdOut({ x: 0, y: 0 });
    wait(SHOWN_S * 2);
    expect(count('gas')).toBe(0);
  });

  it('over a head that is not by the candle, bending down is not enough', () => {
    lab.isOverHead = true;
    holdOut({ x: 5, y: 3 });
    say('O', 'O');
    moveTo({ x: 5, y: 0 });
    wait(SHOWN_S * 2);
    expect(count('gas')).toBe(0);
  });

  it('carbon dioxide puts it out', () => {
    holdOut(FAR_FROM_CANDLE);
    say('C', 'O', 'O');
    wait(SHOWN_S);
    moveTo(AT_FLAME);
    wait(GAS_TRAVEL_S + 0.1);
    expect(lab.candle.state).toBe('out');
  });

  it('a gas waits for the candle to be lit again', () => {
    lab.candle.putOut();
    holdOut(AT_FLAME);
    say('O', 'O');
    wait(SHOWN_S);
    expect(lab.hand.body).not.toBeNull();
    wait(RELIGHT_S + GAS_TRAVEL_S);
    expect(lab.candle.state).toBe('fed');
    expect(lab.hand.body).toBeNull();
  });
});

it('starting over leaves the hand empty and the candle burning', () => {
  holdOut(FAR_FROM_CANDLE);
  say('O', 'H');
  lab.hand.name('H');
  lab.candle.putOut();
  lab.reset();
  wait(1);
  expect(lab.hand.bodies).toHaveLength(0);
  expect(lab.hand.body).toBeNull();
  expect(lab.candle.state).toBe('burning');
});
