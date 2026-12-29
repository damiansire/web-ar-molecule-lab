/**
 * The water that a hand holds. A palm works as a shallow round bowl: the water goes to its lowest
 * point, which moves when the hand turns or is pushed, and what reaches past the edge leaves. That
 * is the only rule. Flat it holds, tilted it pours some, on its side it pours all, and shaken it
 * spills. No DOM and no drawing.
 */
import { Vector3 } from 'three';
import type { Palm } from './in-hand';
import { PASSES_AFTER_MS } from './palms';

export const GRAVITY = 22;

/** From the middle of the palm to its edge, for a palm of size 1. */
const EDGE = 0.45;
const SMALLEST_EDGE = 0.6;
const BIGGEST_EDGE = 1.7;
/** How deep the bowl is, for an edge of 1. Deeper, it has to be tilted more before it pours. */
const DEPTH = 0.85;
/** How much of the palm the water of one molecule covers. */
const SPREAD = 0.7;
/**
 * How fast that shrinks with what is left. In a perfect bowl it would be 1/4, and a palm would have
 * to stand almost on its side to lose the last of it.
 */
const SPREAD_POWER = 1 / 7;
/** The middle of the water never gets closer to the edge than this. */
const FARTHEST = 0.75;
/** What the water loses as it goes from side to side: enough to see it swing, and not to spill on its own. */
const SWING_DAMPING = 2.8;

/** Molecules of water a second, for water that reaches a whole edge too far. */
const FLOW = 2.6;
const FLOW_CURVE = 0.8;
/** In molecules a second. Slower than this it does not make a thread: it drips. */
export const THREAD_FLOW = 0.16;
/** Looking down, the palm holds nothing and all of it comes off. This is how hard it has to be pulled, in gravities. */
const COMES_OFF_BELOW = -0.3;
/**
 * How much of a side looks up in a hand that stands: some 14 degrees, more than what the detector is
 * wrong by. Any more, and the side that is seen could look down enough for its water to come off.
 */
const STANDS_BELOW = 0.25;
/** With no hand under it, over a head, in molecules a second. */
const FALLS_THROUGH = 1.6;
/** Less than this is not worth waiting for. */
const LAST_DROPS = 0.025;

/** Fingers are not a bowl: after a while the water finds its way between them. */
export const HOLDS_S = 2.2;
const LEAK = 0.05;
const LEAK_GROWS = 0.045;
/** A hand that is lost can come back, or give the water to the other one. After that, nobody has it. */
const NOBODY_HAS_IT_AFTER_S = PASSES_AFTER_MS / 1000;

/** Around this the water is a ball that has just been made, and holds on to the hand. */
export const FORMS_S = 0.75;

/** The hand as it is drawn. */
const FOLLOW_RATE = 20;
/** The hand as the water feels it: the detector trembles, and that must not shake the water. */
const FEEL_RATE = 12;
const TURN_RATE = 16;
/** Of the push of the hand, what the water notices: with all of it nobody could carry it. */
const PUSH_SHARE = 0.4;
/** In gravities. The jump of a hand that was lost for a moment is not a push. */
const STRONGEST_PUSH = 2.2;

const _push = /*@__PURE__*/ new Vector3();
const _pull = /*@__PURE__*/ new Vector3();

export class HandBowl {
  /** The middle of the palm. */
  readonly position = new Vector3();
  readonly velocity = new Vector3();
  /** Out of the side of the hand that has the water, of length 1. */
  readonly normal = new Vector3(0, 0, 1);
  /** From the middle of the palm to the middle of the water, along the palm. */
  readonly offset = new Vector3();
  readonly offsetVelocity = new Vector3();
  /** Along the palm to where the water leaves, of length 1. */
  readonly towardsEdge = new Vector3(0, -1, 0);
  /** From the middle of the palm to its edge. */
  edge = 1;
  /** From the middle of the palm to where the water loses the hand: the tips, if it goes that way. */
  lip = 1;
  /** 1 is the water of one molecule. */
  volume = 0;
  ageS = 0;
  /** How much the water is being shaken, 0..1. */
  restless = 0;
  /** The hand does not hold it any more: it comes off all at once, and not over the edge. */
  comesOff = false;
  /** What left over the edge, or all at once, since the last step. */
  spilt = 0;
  /** What left between the fingers since the last step. */
  leaked = 0;

  private palm: Palm | null = null;
  private holds = true;
  private withoutHandS = 0;
  /** Which side of the hand has the water: the palm and the back count as the same for the camera. */
  private side = 1;
  /** Of which hand that side is. */
  private sighting = 0;
  private readonly felt = new Vector3();
  /** On its way to where the palm looks now. Not of length 1, or a hand that turned over at once would get stuck. */
  private readonly turning = new Vector3();

  get isEmpty(): boolean {
    return this.palm === null;
  }

  /** How far the water reaches from its middle. */
  get reach(): number {
    return this.reachOf(this.volume);
  }

  /** The same, if it had that much. */
  reachOf(volume: number): number {
    return this.edge * SPREAD * volume ** SPREAD_POWER;
  }

  /** Water is made at `at`. Without `holds` there is no hand under it, only air. */
  fill(at: Vector3, palm: Palm, holds: boolean): void {
    if (this.palm === null) {
      this.position.copy(at);
      this.felt.copy(palm.position);
      this.velocity.set(0, 0, 0);
      this.offset.set(0, 0, 0);
      this.offsetVelocity.set(0, 0, 0);
      this.volume = 0;
      this.chooseSide(palm);
      this.normal.copy(palm.facing).multiplyScalar(this.side);
      this.turning.copy(this.normal);
    }
    this.palm = palm;
    this.holds = holds;
    this.volume += 1;
    this.ageS = this.withoutHandS = 0;
    this.restless = 1;
  }

  /** What comes next needs the hand: whatever water is left falls through it. */
  giveWay(): void {
    this.holds = false;
  }

  /** There is a palm under it, and not only air. */
  get isHeldByHand(): boolean {
    return this.holds;
  }

  /** That palm is in sight: a hand that is lost keeps its water for a moment. */
  get isHandInSight(): boolean {
    return this.palm !== null && this.palm.present;
  }

  empty(): void {
    this.palm = null;
    this.volume = this.spilt = this.leaked = 0;
  }

  step(dt: number): void {
    this.spilt = this.leaked = 0;
    const { palm } = this;
    if (!palm) return;
    this.ageS += dt;
    this.withoutHandS = palm.present ? 0 : this.withoutHandS + dt;
    if (this.withoutHandS >= NOBODY_HAS_IT_AFTER_S) this.giveWay();
    this.follow(palm, dt);
    this.restless += (Math.min(1, this.offsetVelocity.length() / 4) - this.restless) * (1 - Math.exp(-2.5 * dt));
    // It gets heavy little by little: from one moment to the next, it would swing out of a still hand.
    this.swing(dt, Math.min(1, (this.ageS / FORMS_S) ** 3));
    if (this.ageS >= FORMS_S) this.letGo(palm, dt);
  }

  /** Water can only be on the upper side. Of a hand that stands, neither is, and it goes on the one that is seen. */
  private chooseSide({ facing, sighting }: Palm): void {
    const towards = Math.abs(facing.y) > STANDS_BELOW ? facing.y : facing.z;
    this.side = towards < 0 ? -1 : 1;
    this.sighting = sighting;
  }

  private follow(palm: Palm, dt: number): void {
    if (palm.sighting !== this.sighting) this.chooseSide(palm);
    this.position.lerp(palm.position, 1 - Math.exp(-FOLLOW_RATE * dt));
    _push.subVectors(palm.position, this.felt).multiplyScalar(FEEL_RATE * FEEL_RATE);
    _push.addScaledVector(this.velocity, -2 * FEEL_RATE);
    this.velocity.addScaledVector(_push, dt);
    this.felt.addScaledVector(this.velocity, dt);
    _push.multiplyScalar(PUSH_SHARE).clampLength(0, STRONGEST_PUSH * GRAVITY);
    _pull.copy(palm.facing).multiplyScalar(this.side);
    this.turning.lerp(_pull, 1 - Math.exp(-TURN_RATE * dt));
    if (this.turning.lengthSq() > 1e-4) this.normal.copy(this.turning).normalize();
    this.edge = Math.min(BIGGEST_EDGE, Math.max(SMALLEST_EDGE, palm.size * EDGE));
  }

  /** The water weighs, and it stays behind when the hand is pushed. */
  private swing(dt: number, weight: number): void {
    const { offset, offsetVelocity, normal, edge } = this;
    _pull.set(0, -GRAVITY, 0).sub(_push).multiplyScalar(weight);
    const press = this.pressOnPalm();
    offsetVelocity.addScaledVector(_pull.addScaledVector(normal, press), dt);
    offsetVelocity.addScaledVector(offset, (-2 * DEPTH * Math.max(0, press) * dt) / edge);
    offsetVelocity.multiplyScalar(Math.exp(-SWING_DAMPING * dt));
    offset.addScaledVector(offsetVelocity, dt);
    // The hand turned since the last step: along the palm means something else now.
    offset.addScaledVector(normal, -offset.dot(normal));
    offsetVelocity.addScaledVector(normal, -offsetVelocity.dot(normal));
    const far = offset.length();
    if (far > 1e-4) this.towardsEdge.copy(offset).divideScalar(far);
    if (far <= FARTHEST * edge) return;
    offset.multiplyScalar((FARTHEST * edge) / far);
    offsetVelocity.addScaledVector(this.towardsEdge, -Math.max(0, offsetVelocity.dot(this.towardsEdge)));
  }

  /** How hard the water is pushed into the palm. Negative, it is pushed off it. */
  private pressOnPalm(): number {
    return -_pull.dot(this.normal);
  }

  private letGo(palm: Palm, dt: number): void {
    const { offset, edge, towardsEdge } = this;
    const past = (offset.length() + this.reach) / edge - 1;
    let flow = past > 0 ? FLOW * past ** FLOW_CURVE : 0;
    if (!this.holds) flow = Math.max(flow, FALLS_THROUGH);
    _pull.set(0, -GRAVITY, 0).sub(_push);
    this.comesOff = this.pressOnPalm() < COMES_OFF_BELOW * GRAVITY;

    const leaksForS = this.ageS - HOLDS_S;
    let leak = leaksForS > 0 ? LEAK + LEAK_GROWS * leaksForS : 0;
    // Drops from the middle of a hand that pours over its edge look like somebody else's: they go with the thread.
    if (flow >= THREAD_FLOW) {
      flow += leak;
      leak = 0;
    }
    if (this.comesOff) this.spilt = this.volume;
    else if (flow > 0) this.spilt = this.takeOut(flow * dt);
    this.volume -= this.spilt;
    if (leak > 0) this.leaked = this.takeOut(leak * dt);
    this.volume -= this.leaked;

    // Only what goes straight to the fingers runs over them. The rest falls next to them.
    const reach = palm.fingers.length();
    const along = reach > 0 ? Math.max(0, towardsEdge.dot(palm.fingers) / reach) : 0;
    this.lip = Math.max(edge, reach * along ** 3);
    if (this.volume <= 0) this.palm = null;
  }

  /** As much as there is, and all of it if what would be left is not worth waiting for. */
  private takeOut(volume: number): number {
    return this.volume - volume < LAST_DROPS ? this.volume : volume;
  }
}
