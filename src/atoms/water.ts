/** The water of the room: in the hand, in the air, on the candle and on the floor. */
import { Vector3 } from 'three';
import { FORMS_S, GRAVITY, HandBowl, THREAD_FLOW } from './hand-bowl';
import type { Palm } from './in-hand';
import { CANDLE, FLOOR_Y } from './stage';
import { MOLECULE_ROOM, Stream, type Drop, type Piece } from './stream';

/** How long it stays in the hand before it can fall: enough to see that it is water. */
export const IN_HAND_S = FORMS_S;
/** Quiet in the hand for this long, it is clear that it does not fall on its own. */
const HELD_AFTER_S = 0.8;
const LONGEST_STEP_S = 1 / 120;
/** The thread is made of one piece this often at most, whatever the speed of the screen. */
const PIECE_S = 1 / 60;
/** And not closer than this, or the thread would bend at every piece. */
const PIECE_LENGTH = 0.085;
/** When the water changes its mind about where to leave, what comes next is another thread. */
const SAME_WAY = 0.4;
/** How much water a drop that hangs needs to fall. */
const DRIP = 0.026;
/** In molecules. Less than this is a drop that got away and not somebody pouring. */
const SPILL = 0.03;
/** How much a palm that looks up can be turned: a jolt also spills, but it is not a tilt. */
const LEVEL = Math.cos((22 * Math.PI) / 180);
/** With nothing falling for this long, what falls next is another spill. */
const SPILL_ENDS_AFTER_S = 0.4;
const LEAVES_SPEED = 0.7;
/** Over a head it has the weight of all the water on top. */
const FALLS_SPEED = 2.6;
/** How thick the hand is, under the water that it holds. */
const UNDER_HAND = 0.3;
/** How high the water is over the palm. */
const POOL_HEIGHT = 0.3;
/** The part of the flame that water has to touch, from its middle to its sides. */
const FLAME_RADIUS = 0.2;

const CURTAIN_THREADS = 5;
const CURTAIN_PIECES = 3;

const DROPS_ON_CANDLE = 2;
const WET_PER_ROOM = 5;
const DRIES_RATE = 1.3;
const RUNS_DOWN_SPEED = 2.6;

const _across = /*@__PURE__*/ new Vector3();

export class Water {
  readonly bowl = new HandBowl();
  readonly stream = new Stream();
  /** How much water there is on top of the candle, 0..1. */
  onWax = 0;
  /** Water that hangs from the edge of the hand and has not fallen yet, in molecules, and from where. */
  hanging = 0;
  hangsX = 0;
  hangsY = 0;
  private readonly onCandle: () => void;
  private readonly onSpill: (wasTilted: boolean) => void;
  /** From the middle of the palm to where the water leaves it, of length 1, and how far that is. */
  private readonly way = new Vector3(0, -1, 0);
  private wayLength = 0;
  private leaking = 0;
  private untilPiece = 0;
  private leaksAt = 0;
  private time = 0;
  /** For how long the hand has had it without spilling it. */
  private quietS = 0;
  /** Before this step, that can take all of it away. */
  private wasHeld = false;
  /** What left the hand since it started to spill, in molecules, and since the last of it. */
  private spilling = 0;
  private sinceSpiltS = Infinity;

  /**
   * `onCandle` is called for all the water that falls on the wick or crosses the flame, and `onSpill`
   * every time that water starts to pour from the hand: `wasTilted` if it was quiet in it until then,
   * and it is its turn that made it fall.
   */
  constructor(onCandle: () => void, onSpill: (wasTilted: boolean) => void = () => {}) {
    this.onCandle = onCandle;
    this.onSpill = onSpill;
  }

  get isInHand(): boolean {
    return !this.bowl.isEmpty;
  }

  /** A hand has it, and it is up to the person when it falls. */
  get isHeld(): boolean {
    return this.isInHand && this.bowl.isHeldByHand && this.bowl.isHandInSight && this.quietS > HELD_AFTER_S;
  }

  /** `isOverHead`: there is no palm to hold it. */
  hold(at: Vector3, palm: Palm, isOverHead: boolean): void {
    this.bowl.fill(at, palm, !isOverHead);
    this.quietS = 0;
  }

  /** Something else needs the hand. */
  giveWay(): void {
    this.bowl.giveWay();
  }

  reset(): void {
    this.bowl.empty();
    this.stream.reset();
    this.onWax = this.hanging = this.leaking = this.quietS = this.spilling = 0;
    this.sinceSpiltS = Infinity;
  }

  step(dt: number): void {
    const steps = Math.max(1, Math.ceil(dt / LONGEST_STEP_S));
    for (let i = 0; i < steps; i++) this.shortStep(dt / steps);
  }

  private shortStep(dt: number): void {
    const { bowl, stream } = this;
    this.time += dt;
    this.wasHeld = this.isHeld;
    bowl.step(dt);
    this.sinceSpiltS += dt;
    if (this.sinceSpiltS > SPILL_ENDS_AFTER_S) this.spilling = 0;
    this.quietS = this.spilling < SPILL && bowl.ageS >= FORMS_S ? this.quietS + dt : 0;
    this.spill(dt);
    this.leak();
    stream.step(dt, bowl.velocity.x, bowl.velocity.y);
    this.onWax *= Math.exp(-DRIES_RATE * dt);
    for (const piece of stream.pieces) {
      if (!piece.alive) continue;
      if (piece.distanceToLip <= 0) this.landPiece(piece, dt);
      // The fingers are in front of the candle, and so is the water that runs over them.
      else if (crossesFlame(piece)) this.onCandle();
    }
    for (const drop of stream.drops) if (drop.alive) this.landDrop(drop, dt);
  }

  private spill(dt: number): void {
    const { bowl, stream } = this;
    if (bowl.spilt === 0) {
      stream.cut();
      if (this.hanging > 0) this.hangFromEdge(0);
      return;
    }
    if (bowl.comesOff) {
      this.hanging += bowl.spilt;
      this.comeOff();
      return;
    }
    if (bowl.isHeldByHand && this.way.dot(bowl.towardsEdge) < SAME_WAY) {
      stream.cut();
      this.letDropGo();
    }
    this.hanging += bowl.spilt;
    this.way.copy(bowl.towardsEdge);
    if (bowl.spilt / dt < THREAD_FLOW && !bowl.isEmpty) {
      stream.cut();
      this.hangFromEdge(0);
      if (this.hanging >= DRIP) this.leaveEdge();
      stream.cut();
      // It prolongs the spill that there was, but drops alone are not one.
      if (this.spilling > 0) this.sinceSpiltS = 0;
      return;
    }
    // Also while the next piece is not due: what is waiting for it shows at the edge.
    this.hangFromEdge(this.wander() * bowl.edge);
    this.untilPiece -= dt;
    if (!bowl.isEmpty && (this.untilPiece > 0 || this.isNear(stream.newest))) return;
    this.untilPiece = PIECE_S;
    this.countSpill();
    this.leaveEdge();
  }

  /** A thread that comes out always from the same point looks like it comes out of a tap. */
  private wander(): number {
    return 0.104 * Math.sin(this.time * 8) + 0.056 * Math.sin(this.time * 17 + 1);
  }

  private isNear(piece: Piece | null): boolean {
    return piece !== null && Math.hypot(piece.x - this.hangsX, piece.y - this.hangsY) < PIECE_LENGTH;
  }

  /** The water at the edge goes with the hand, also when no more comes to it. */
  private hangFromEdge(across: number): void {
    const { way, bowl } = this;
    const { position, normal } = bowl;
    // The hand may have turned since the water got there.
    way.addScaledVector(normal, -way.dot(normal));
    if (way.lengthSq() < 1e-4) way.copy(bowl.towardsEdge);
    way.normalize();
    const reaches = bowl.offset.length() + bowl.reach * 0.75;
    // The rest can go back to the middle, but not the drop that already hangs.
    this.wayLength = Math.min(bowl.edge, bowl.spilt > 0 ? reaches : Math.max(this.wayLength, reaches));
    _across.crossVectors(normal, way).multiplyScalar(across);
    this.hangsX = position.x + way.x * this.wayLength + _across.x;
    this.hangsY = position.y + way.y * this.wayLength + _across.y;
    // With no palm, it falls from under the water and not from its side.
    if (!bowl.isHeldByHand) this.hangsY -= bowl.reach * 0.5;
  }

  /** What hangs falls as it is, because no more water is coming to where it is. */
  private letDropGo(): void {
    if (this.hanging === 0) return;
    const { velocity } = this.bowl;
    this.stream.add(this.hangsX, this.hangsY, velocity.x, velocity.y, this.hanging * MOLECULE_ROOM);
    this.wetWick();
    this.hanging = 0;
  }

  /** Tells it once there is enough of it, and not again until it stops. */
  private countSpill(): void {
    const wasTold = this.spilling >= SPILL;
    this.spilling += this.hanging;
    this.sinceSpiltS = 0;
    if (!wasTold && this.spilling >= SPILL) this.onSpill(this.wasHeld && this.bowl.normal.y < LEVEL);
  }

  /**
   * The water in the hand can cover the wick and leave from an edge that is lower: what falls then
   * comes from in front of the flame, although it never crosses the wax.
   */
  private wetWick(): void {
    const { position, offset, normal } = this.bowl;
    const reach = this.bowl.reachOf(this.bowl.volume + this.hanging);
    const wide = Math.max(POOL_HEIGHT, reach * Math.hypot(normal.y, normal.z));
    const high = Math.max(POOL_HEIGHT, reach * Math.hypot(normal.x, normal.z));
    const y = position.y + offset.y;
    const beside = Math.max(0, Math.abs(position.x + offset.x - CANDLE.x) - FLAME_RADIUS) / wide;
    const above = Math.max(0, y - CANDLE.flameY, CANDLE.waxTop - y) / high;
    if (beside * beside + above * above < 1) this.onCandle();
  }

  /** From where it hangs. */
  private leaveEdge(): void {
    const { bowl, stream } = this;
    const { towardsEdge, velocity } = bowl;
    const slope = Math.max(0, -towardsEdge.y);
    const swing = Math.max(0, bowl.offsetVelocity.dot(towardsEdge));
    const speed = bowl.isHeldByHand ? LEAVES_SPEED + Math.sqrt(GRAVITY * slope * bowl.edge) * 0.55 + swing * 0.5 : 0;
    const lean = bowl.isHeldByHand ? 0 : bowl.normal.x * FALLS_SPEED;
    const vx = velocity.x + towardsEdge.x * speed + lean + (Math.random() - 0.5) * 0.06;
    const vy = velocity.y + towardsEdge.y * speed - (bowl.isHeldByHand ? 0 : FALLS_SPEED);
    const piece = stream.addToThread(this.hangsX, this.hangsY, vx, vy, this.hanging * MOLECULE_ROOM);
    // It runs over the hand if that is downhill. What a jolt throws flies off.
    piece.distanceToLip = bowl.isHeldByHand ? Math.max(0, bowl.lip - this.wayLength) * Math.min(1, Math.max(0, slope - 0.2) * 4) : 0;
    piece.slideX = towardsEdge.x;
    piece.slideY = towardsEdge.y;
    piece.slideSpeed = speed;
    piece.slope = slope;
    if (this.hanging > 0.012 && Math.random() < 0.22) {
      stream.addDrop(this.hangsX, this.hangsY, vx * (0.8 + Math.random() * 0.6) + (Math.random() - 0.5) * 1.6,
        vy + Math.random() * 1.2, 0.025 + Math.random() * 0.03);
    }
    this.wetWick();
    this.hanging = 0;
    if (bowl.isEmpty) stream.cut();
  }

  /** From everywhere under the hand at the same time: a curtain that opens into threads. */
  private comeOff(): void {
    const { bowl, stream, hanging } = this;
    const { position, offset, normal, velocity } = bowl;
    // Of the palm, seen from the camera, only what its turn leaves in sight.
    const wide = 0.9 * bowl.edge * Math.hypot(normal.y, normal.z);
    const room = (hanging * MOLECULE_ROOM) / (CURTAIN_THREADS * CURTAIN_PIECES);
    for (let i = 0; i < CURTAIN_THREADS; i++) {
      stream.cut();
      const across = ((i + 0.5) / CURTAIN_THREADS - 0.5) * 2;
      const x = position.x + offset.x + across * wide;
      const y = position.y + offset.y - 0.1 * (1 - across * across);
      const early = Math.random();
      for (let k = CURTAIN_PIECES - 1; k >= 0; k--) {
        stream.addToThread(x, y - k * 0.1, velocity.x + across * 0.5, velocity.y - k * (0.8 + 1.4 * early) - early, room * (0.6 + 0.8 * Math.random()));
      }
    }
    stream.cut();
    this.countSpill();
    this.wetWick();
    this.hanging = 0;
  }

  /** Between the fingers, under the hand. */
  private leak(): void {
    const { bowl, stream } = this;
    if (bowl.leaked === 0) return;
    if (this.hanging > 0) {
      // The drop that was already there takes it.
      this.hanging += bowl.leaked;
      if (this.hanging >= DRIP || bowl.isEmpty) this.letDropGo();
      return;
    }
    this.leaking += bowl.leaked;
    if (this.leaking < DRIP && !bowl.isEmpty) return;
    const { position, velocity, normal, edge } = bowl;
    this.leaksAt = (this.leaksAt + 0.38 + Math.random() * 0.3) % 1;
    const wide = Math.hypot(normal.y, normal.z);
    const piece = stream.add(position.x + (this.leaksAt - 0.5) * edge * wide, position.y - UNDER_HAND, velocity.x, velocity.y, this.leaking * MOLECULE_ROOM);
    piece.ageS = 1;
    this.wetWick();
    this.leaking = 0;
  }

  private landPiece(piece: Piece, dt: number): void {
    const { stream } = this;
    if (this.fellOnCandle(piece, piece.radius, dt)) {
      this.onCandle();
      this.onWax = Math.min(1, this.onWax + piece.room * WET_PER_ROOM);
      const size = Math.min(1, piece.radius / 0.13);
      for (let i = 0; i < DROPS_ON_CANDLE; i++) this.splash(piece.x, CANDLE.waxTop + 0.04, -piece.vy, size);
      if (Math.random() < 0.55) this.runDown(piece);
      stream.remove(piece);
    } else if (crossesFlame(piece)) {
      this.onCandle();
    } else if (piece.y < FLOOR_Y) {
      if (Math.random() < 0.6) this.splash(piece.x, FLOOR_Y, -piece.vy * 0.8, 0.8);
      stream.remove(piece);
    }
  }

  private fellOnCandle({ x, y, vy }: Piece | Drop, radius: number, dt: number): boolean {
    // Only from above: poured lower than the wick, it falls past the candle.
    return y <= CANDLE.waxTop && y - vy * dt > CANDLE.waxTop && Math.abs(x - CANDLE.x) < CANDLE.waxRadius + radius * 0.7;
  }

  private splash(x: number, y: number, fell: number, size: number): void {
    const away = Math.random() * 2 - 1;
    const up = fell * (0.14 + 0.28 * Math.random()) * (1 - 0.45 * Math.abs(away));
    this.stream.addDrop(x + away * 0.12, y, away * fell * 0.34, up, (0.03 + 0.045 * Math.random()) * size);
  }

  private runDown({ x }: Piece): void {
    const side = (x - CANDLE.x) / CANDLE.waxRadius + (Math.random() - 0.5) * 1.6;
    const at = CANDLE.x + Math.max(-1, Math.min(1, side)) * CANDLE.waxRadius;
    const drop = this.stream.addDrop(at, CANDLE.waxTop, 0, -RUNS_DOWN_SPEED * (0.6 + 0.7 * Math.random()), 0.05 + 0.04 * Math.random());
    drop.runs = true;
  }

  private landDrop(drop: Drop, dt: number): void {
    if (drop.y < FLOOR_Y - 0.3) drop.alive = false;
    if (drop.runs || !this.fellOnCandle(drop, drop.radius, dt)) return;
    this.onCandle();
    drop.alive = false;
  }
}

function crossesFlame({ x, y, radius }: Piece): boolean {
  return y > CANDLE.waxTop && y < CANDLE.flameY && Math.abs(x - CANDLE.x) < FLAME_RADIUS + radius;
}
