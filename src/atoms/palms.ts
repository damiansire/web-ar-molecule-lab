/**
 * From the hands that the detector sees to the palm where the atoms appear. Everything is in
 * camera coordinates (0..1, not mirrored).
 */
import type { Hand } from '../hands';

const WRIST = 0;
const INDEX_KNUCKLE = 5;
const MIDDLE_KNUCKLE = 9;
const LITTLE_KNUCKLE = 17;
const KNUCKLES = [5, 9, 13, 17];
const FINGERTIPS = [4, 8, 12, 16, 20];
/** Of the way from the wrist to the knuckles. */
const PALM_CENTRE = 0.6;
/** The detector guesses depth much worse than the rest. */
const DEPTH_TRUST = 0.5;

/**
 * The detector loses hands that move fast for a moment. Both have to go by: on a slow
 * computer a single answer without the hand can come later than this.
 */
export const LOST_AFTER_MS = 300;
const LOST_AFTER_ANSWERS = 2;
/** With no answers at all, the hand is not where it was any more. */
export const LOST_WITHOUT_ANSWERS_MS = 3000;
/** A hand that shows up farther than this from where another was is a new one. */
const NEW_HAND = 0.3;
/** A hand that shows up is one that was lost a moment before, the closest, rather than a new one. */
const COMES_BACK = 0.01;
/** More than any distance in the camera. */
const FAR = 2;
/** Two hands this close, in sizes of the hand, are the same one detected twice. */
const SAME_HAND = 0.35;

/** An empty hand gives its turn to another only if that one reaches out clearly more. */
const REACHES_MORE = 1.25;
/** What is in a hand that gets lost waits this long for it before it goes to the other one. */
export const PASSES_AFTER_MS = 900;
const SPAN_STEADINESS = 0.3;
/** How much of the way to what the detector says now, in each of its answers. */
const TURN_STEADINESS = 0.5;

// Smoothing: a still hand is steadied and a fast one is followed (one euro filter).
const STEADY_HZ = 2.2;
const HZ_PER_SPEED = 14;

export interface PalmInView {
  present: boolean;
  /** The middle of the palm. */
  x: number;
  y: number;
  /** From there to the tips of the fingers, in heights of the camera: how much it reaches out. */
  span: number;
  /** Of the palm, in heights of the camera. */
  size: number;
  /** Which way the palm looks, as the person sees it in the mirror: x to the right, y up and z to them. */
  readonly facing: Direction;
}

export interface Direction {
  x: number;
  y: number;
  z: number;
}

interface Tracked extends PalmInView {
  lastSeenMs: number;
  /** Answers of the detector in a row without this hand. */
  missedAnswers: number;
}

export interface PalmReading {
  readonly x: number;
  readonly y: number;
  readonly span: number;
  /** In heights of the camera. */
  readonly size: number;
  /** Of length 1, or `null` if it cannot be told. The palm or the back: they are the same here. */
  readonly facing: Direction | null;
}

/** `cameraAspect` puts x and y in the same unit. */
export function readPalm({ landmarks }: Hand, cameraAspect: number): PalmReading {
  const distance = (one: number, other: number) => Math.hypot(
    (landmarks[one].x - landmarks[other].x) * cameraAspect,
    landmarks[one].y - landmarks[other].y,
    (landmarks[one].z - landmarks[other].z) * cameraAspect,
  );
  const mean = (points: readonly number[], axis: 'x' | 'y' | 'z') =>
    points.reduce((sum, point) => sum + landmarks[point][axis], 0) / points.length;
  const centre = (axis: 'x' | 'y' | 'z') =>
    landmarks[WRIST][axis] + (mean(KNUCKLES, axis) - landmarks[WRIST][axis]) * PALM_CENTRE;
  const [x, y, z] = [centre('x'), centre('y'), centre('z')];
  const span = FINGERTIPS.reduce((sum, tip) => sum + Math.hypot(
    (landmarks[tip].x - x) * cameraAspect,
    landmarks[tip].y - y,
    (landmarks[tip].z - z) * cameraAspect * DEPTH_TRUST,
  ), 0) / FINGERTIPS.length;
  // The longest of the two: whichever way the hand turns, one of them is in sight.
  const size = Math.max(distance(WRIST, MIDDLE_KNUCKLE), distance(INDEX_KNUCKLE, LITTLE_KNUCKLE) * 1.3, 1e-6);
  return { x, y, span, size, facing: facingOf(landmarks, cameraAspect) };
}

/** At a right angle to the two sides of the palm, that go from the wrist to its outer knuckles. */
function facingOf(landmarks: Hand['landmarks'], cameraAspect: number): Direction | null {
  // The mirror changes the sign of x, and the room looks up and to the person: of y and z too.
  // With all three changed in both sides, their product is the same as without changing any.
  const side = (knuckle: number): Direction => ({
    x: (landmarks[knuckle].x - landmarks[WRIST].x) * cameraAspect,
    y: landmarks[knuckle].y - landmarks[WRIST].y,
    z: (landmarks[knuckle].z - landmarks[WRIST].z) * cameraAspect,
  });
  const a = side(INDEX_KNUCKLE);
  const b = side(LITTLE_KNUCKLE);
  return unit({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
}

function unit({ x, y, z }: Direction): Direction | null {
  const length = Math.hypot(x, y, z);
  return length < 1e-6 ? null : { x: x / length, y: y / length, z: z / length };
}

export class Palms {
  private readonly tracked: readonly [Tracked, Tracked] = [newPalm(), newPalm()];
  private inUse: Tracked | null = null;

  get all(): readonly PalmInView[] {
    return this.tracked;
  }

  /** Call it once for each answer of the detector. */
  update(hands: readonly Hand[], cameraAspect: number, nowMs: number): void {
    const seen = hands.map((hand) => readPalm(hand, cameraAspect));
    if (seen.length === 2 && isSameHand(seen[0], seen[1], cameraAspect)) seen.pop();
    // The detector mixes up left and right, so who is who depends on where each hand was.
    const [first, second] = this.tracked;
    const straight = cost(first, seen[0], nowMs) + cost(second, seen[1], nowMs);
    const crossed = cost(first, seen[1], nowMs) + cost(second, seen[0], nowMs);
    const swap = crossed < straight;
    follow(first, seen[swap ? 1 : 0], nowMs);
    follow(second, seen[swap ? 0 : 1], nowMs);
  }

  /** Lets go of the hands that are not seen any more, also if the detector stopped answering. */
  forgetLost(nowMs: number): void {
    for (const palm of this.tracked) {
      const unseenMs = nowMs - palm.lastSeenMs;
      const missed = palm.missedAnswers >= LOST_AFTER_ANSWERS && unseenMs >= LOST_AFTER_MS;
      if (missed || unseenMs >= LOST_WITHOUT_ANSWERS_MS) palm.present = false;
    }
  }

  /**
   * The palm where the atoms go. The one that already has something keeps it; if none has,
   * it is the one that reaches out the most, and not a hand that rests on the desk.
   */
  pick(hasSomething: boolean, nowMs: number): PalmInView | null {
    const { inUse } = this;
    if (hasSomething && inUse && nowMs - inUse.lastSeenMs < PASSES_AFTER_MS) return inUse.present ? inUse : null;
    let best = inUse?.present ? inUse : null;
    for (const palm of this.tracked) {
      if (palm.present && (!best || palm.span > best.span * REACHES_MORE)) best = palm;
    }
    this.inUse = best;
    return best;
  }
}

function newPalm(): Tracked {
  return {
    present: false, x: 0, y: 0, span: 0, size: 0, facing: { x: 0, y: 0, z: 1 },
    lastSeenMs: -Infinity, missedAnswers: 0,
  };
}

function isSameHand(one: PalmReading, other: PalmReading, cameraAspect: number): boolean {
  const apart = Math.hypot((one.x - other.x) * cameraAspect, one.y - other.y);
  return apart < SAME_HAND * Math.max(one.size, other.size);
}

/** What it costs that this palm is that one. */
function cost(palm: Tracked, reading: PalmReading | undefined, nowMs: number): number {
  if (!reading) return 0;
  const distance = Math.hypot(palm.x - reading.x, palm.y - reading.y);
  if (palm.present) return distance;
  return NEW_HAND + COMES_BACK * (nowMs - palm.lastSeenMs < PASSES_AFTER_MS ? distance : FAR);
}

function follow(palm: Tracked, reading: PalmReading | undefined, nowMs: number): void {
  if (!reading) {
    palm.missedAnswers++;
    return;
  }
  if (palm.present) {
    const seconds = Math.max(1e-3, (nowMs - palm.lastSeenMs) / 1000);
    const speed = Math.hypot(reading.x - palm.x, reading.y - palm.y) / seconds;
    const weight = 1 - Math.exp(-2 * Math.PI * (STEADY_HZ + HZ_PER_SPEED * speed) * seconds);
    palm.x += (reading.x - palm.x) * weight;
    palm.y += (reading.y - palm.y) * weight;
    palm.span += (reading.span - palm.span) * SPAN_STEADINESS;
    palm.size += (reading.size - palm.size) * SPAN_STEADINESS;
    turn(palm.facing, reading.facing, TURN_STEADINESS);
  } else {
    palm.x = reading.x;
    palm.y = reading.y;
    palm.span = reading.span;
    palm.size = reading.size;
    turn(palm.facing, reading.facing, 1);
  }
  palm.present = true;
  palm.lastSeenMs = nowMs;
  palm.missedAnswers = 0;
}

/** The palm and the back look opposite ways: of the two, the one closest to where it was. */
function turn(facing: Direction, to: Direction | null, share: number): void {
  if (!to) return;
  const sign = facing.x * to.x + facing.y * to.y + facing.z * to.z < 0 ? -1 : 1;
  const next = unit({
    x: facing.x + (sign * to.x - facing.x) * share,
    y: facing.y + (sign * to.y - facing.y) * share,
    z: facing.z + (sign * to.z - facing.z) * share,
  });
  if (next) Object.assign(facing, next);
}
