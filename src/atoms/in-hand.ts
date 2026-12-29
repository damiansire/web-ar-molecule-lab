/**
 * What the person makes in the palm of the hand, one atom at a time: they name it, it appears
 * there and it bonds with what is already there. No DOM and no drawing. Who plays with the head
 * has the palm over it: from here on it is the same.
 */
import { Vector3 } from 'three';
import {
  bondLength, createAtomBody, fitsInside, joinBodies, moveBody, partnerFor, shapeBody, splitPair,
  type Body, type RoomAtom, type RoomBond,
} from './body';
import type { AtomSymbol } from './bonding';

export interface Palm {
  readonly position: Vector3;
  /** Whether there is a hand. Without one, what it had stays where it was last seen. */
  present: boolean;
  /** How high whoever has it is: the hand, or the head that has it over it. */
  holderY: number;
  /** From the wrist to the knuckles, more or less. */
  size: number;
  /** Which way it looks, of length 1. The palm and the back count as the same. */
  readonly facing: Vector3;
  /** From its middle to the tips of the fingers: water runs over them. 0 where there are none. */
  readonly fingers: Vector3;
  /** Another number for each hand that shows up, but not for one that is back after a moment: 0 if no camera sees it. */
  sighting: number;
}

/** Without a camera there is no hand to measure: one like any other, that looks at the person. */
const USUAL_SIZE = 2;

export type HandEvent =
  | { readonly type: 'appeared'; readonly body: Body }
  | { readonly type: 'bonded'; readonly bond: RoomBond }
  | { readonly type: 'closed'; readonly body: Body }
  | { readonly type: 'bounced'; readonly x: number; readonly y: number };

/** An atom on its way to what is in the hand. */
interface Arrival {
  readonly body: Body;
  /** Where it starts from, seen from the palm. */
  readonly from: Vector3;
  /** Where it goes: a free bond of an atom in the hand. `null` until its turn. */
  target: { readonly partner: RoomAtom; readonly freeBond: Vector3 } | null;
  elapsedS: number;
}

export const WATER = 'H₂O';

/** An atom named before the hand is up waits for it, but not for long. */
export const WAITS_FOR_HAND_S = 3;
/** Time to see the new atom next to the others before it bonds. */
export const ARRIVE_S = 0.35;
/** Atoms bond one at a time, also when they are named all at once. */
export const BETWEEN_BONDS_S = 0.25;
/** Beyond the length of the bond: there the tips of the two free bonds touch. */
const ARRIVE_GAP = 0.6;

const FOLLOW_STIFFNESS = 1200;
const FOLLOW_DAMPING = 56;
const SWING_DAMPING = 5;
const SWAY = 0.35;
const LEAVE_S = 0.9;
const LEAVE_SPEED = 3.5;
const BOUNCE_SPEED = 7;
const LONGEST_STEP_S = 1 / 90;

const _spot = /*@__PURE__*/ new Vector3();
const _goal = /*@__PURE__*/ new Vector3();
const _mean = /*@__PURE__*/ new Vector3();

export class InHand {
  readonly palm: Palm = {
    position: new Vector3(), present: false, holderY: 0, size: USUAL_SIZE, facing: new Vector3(0, 0, 1),
    fingers: new Vector3(), sighting: 0,
  };
  /** Everything there is to see: what is in the hand, what comes to it and what leaves it. */
  readonly bodies: Body[] = [];
  private _body: Body | null = null;
  private readonly arrivals: Arrival[] = [];
  private readonly named: { readonly symbol: AtomSymbol; waitedS: number }[] = [];
  private readonly onEvent: (event: HandEvent) => void;
  private time = 0;

  constructor(onEvent: (event: HandEvent) => void) {
    this.onEvent = onEvent;
  }

  /** What the hand has, or `null`. */
  get body(): Body | null {
    return this._body;
  }

  /** An atom was named and there is no hand for it. */
  get isWaitingForHand(): boolean {
    return this.named.length > 0 && !this.palm.present;
  }

  name(symbol: AtomSymbol): void {
    this.named.push({ symbol, waitedS: 0 });
  }

  /** From now on the palm is a place in the room, and not a hand that is seen. */
  restPalm(): void {
    this.palm.present = true;
    this.palm.size = USUAL_SIZE;
    this.palm.facing.set(0, 0, 1);
    this.palm.fingers.set(0, 0, 0);
    this.palm.sighting = 0;
  }

  /** Takes out what is in the hand: it became something else. */
  takeOut(): void {
    if (this._body) this.discard(this._body);
    this._body = null;
  }

  reset(): void {
    this.bodies.length = 0;
    this.arrivals.length = 0;
    this.named.length = 0;
    this._body = null;
  }

  step(dt: number): void {
    this.bringNamed(dt);
    const steps = Math.max(1, Math.ceil(dt / LONGEST_STEP_S));
    for (let i = 0; i < steps; i++) this.shortStep(dt / steps);
  }

  private bringNamed(dt: number): void {
    if (!this.palm.present) {
      for (const each of this.named) each.waitedS += dt;
      while (this.named.length > 0 && this.named[0].waitedS > WAITS_FOR_HAND_S) this.named.shift();
      return;
    }
    // Water takes in nothing else: in a moment it falls, and the next atom starts again.
    if (this.arrivals.length > 0 || this._body?.molecule?.formula === WATER) return;
    const next = this.named.shift();
    if (next) this.bring(next.symbol);
  }

  private bring(symbol: AtomSymbol): void {
    let second: Body | null = null;
    if (this._body?.closed) {
      if (fitsInside(this._body, symbol)) second = splitPair(this._body);
      else this.leaveBehind();
    }
    if (!this._body) {
      this._body = createAtomBody(symbol, this.palm.position);
      this.show(this._body);
      return;
    }
    const loose = createAtomBody(symbol, this.palm.position);
    const partner = partnerFor(this._body, loose);
    if (!partner) {
      this.bounceOff(loose);
      return;
    }
    this.arrivals.push(this.arrivalNextTo(partner, symbol));
    if (second) {
      this.bodies.push(second);
      const from = second.atoms[0].position.clone().sub(this.palm.position);
      this.arrivals.push({ body: second, from, target: null, elapsedS: 0 });
    }
  }

  private arrivalNextTo(partner: RoomAtom, symbol: AtomSymbol): Arrival {
    const [freeBond] = partner.freeBonds;
    // Its own free bond looks at the one it is about to bond with.
    const body = createAtomBody(symbol, partner.position, Math.atan2(-freeBond.y, -freeBond.x));
    const [atom] = body.atoms;
    atom.position.addScaledVector(freeBond, bondLength(partner, atom) + ARRIVE_GAP);
    this.show(body);
    const from = atom.position.clone().sub(this.palm.position);
    return { body, from, target: { partner, freeBond }, elapsedS: 0 };
  }

  private show(body: Body): void {
    this.bodies.push(body);
    this.onEvent({ type: 'appeared', body });
  }

  private discard(body: Body): void {
    this.bodies.splice(this.bodies.indexOf(body), 1);
  }

  /** What is finished makes room for the next one. */
  private leaveBehind(): void {
    if (!this._body) return;
    this._body.gone = Number.EPSILON;
    for (const { velocity } of this._body.atoms) velocity.y += LEAVE_SPEED;
    this._body = null;
  }

  /** No bond that exists takes it: it shows up, hits what is there and goes away. */
  private bounceOff(loose: Body): void {
    if (!this._body) return;
    const [atom] = loose.atoms;
    const hit = this._body.atoms.reduce((right, each) => (each.position.x > right.position.x ? each : right));
    atom.position.copy(hit.position);
    atom.position.x += hit.radius + atom.radius;
    atom.velocity.set(BOUNCE_SPEED, BOUNCE_SPEED / 2, 0);
    loose.gone = Number.EPSILON;
    this.bodies.push(loose);
    this.onEvent({ type: 'bounced', x: hit.position.x + hit.radius, y: hit.position.y });
  }

  private shortStep(dt: number): void {
    this.time += dt;
    for (const body of this.bodies) shapeBody(body, dt, this.time);
    if (this._body) this.followPalm(this._body, dt);
    for (const body of this.bodies) moveBody(body, dt);
    this.arrivals.forEach((arrival, i) => this.approach(arrival, i === 0, dt));
    this.fade(dt);
  }

  /** All of it together, so that it is the middle and not one of its atoms that stays in the palm. */
  private followPalm({ atoms, swayPhase }: Body, dt: number): void {
    _spot.set(0, 0, 0);
    _mean.set(0, 0, 0);
    for (const { position, velocity } of atoms) {
      _spot.add(position);
      _mean.add(velocity);
    }
    _spot.divideScalar(-atoms.length).add(this.palm.position).multiplyScalar(FOLLOW_STIFFNESS * dt);
    if (!this.palm.present) _spot.y += Math.sin(this.time * 1.3 + swayPhase) * SWAY;
    _mean.divideScalar(atoms.length);
    const together = Math.exp(-FOLLOW_DAMPING * dt);
    const swing = Math.exp(-SWING_DAMPING * dt);
    for (const { velocity } of atoms) {
      velocity.sub(_mean).multiplyScalar(swing).addScaledVector(_mean, together).add(_spot);
    }
  }

  private approach(arrival: Arrival, isItsTurn: boolean, dt: number): void {
    const [atom] = arrival.body.atoms;
    _spot.addVectors(this.palm.position, arrival.from);
    atom.velocity.set(0, 0, 0);
    if (!isItsTurn || !this._body || this._body.sinceBond < BETWEEN_BONDS_S) {
      atom.position.copy(_spot);
      return;
    }
    arrival.target ??= this.targetFor(arrival.body);
    if (!arrival.target) return;
    const { partner, freeBond } = arrival.target;
    arrival.elapsedS += dt;
    const progress = Math.min(1, arrival.elapsedS / ARRIVE_S);
    _goal.copy(partner.position).addScaledVector(freeBond, bondLength(partner, atom) + ARRIVE_GAP);
    atom.position.lerpVectors(_spot, _goal, progress * progress * (3 - 2 * progress));
    if (progress < 1) return;
    this.arrivals.shift();
    this.bond(this._body, partner, arrival.body);
  }

  private targetFor(loose: Body): Arrival['target'] {
    const partner = this._body && partnerFor(this._body, loose);
    if (partner) return { partner, freeBond: partner.freeBonds[0] };
    // Not expected, but an atom that can go nowhere must not keep the rest waiting.
    this.arrivals.shift();
    loose.gone = Number.EPSILON;
    return null;
  }

  private bond(body: Body, partner: RoomAtom, loose: Body): void {
    const [atom] = loose.atoms;
    atom.velocity.copy(partner.velocity);
    const bond = joinBodies(body, partner, loose, atom);
    if (!bond) return;
    this.discard(loose);
    this.onEvent({ type: 'bonded', bond });
    if (body.closed) this.onEvent({ type: 'closed', body });
  }

  private fade(dt: number): void {
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const body = this.bodies[i];
      if (body.gone === 0) continue;
      body.gone += dt / LEAVE_S;
      if (body.gone >= 1) this.discard(body);
    }
  }
}
