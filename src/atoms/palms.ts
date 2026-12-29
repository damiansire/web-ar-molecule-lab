/**
 * From the hands that the detector sees to the palm where the atoms appear. Everything is in
 * camera coordinates (0..1, not mirrored).
 */
import type { Hand } from '../hands';
import { follow as followPoint, LOST_WITHOUT_ANSWERS_MS, unit, type Direction, type PlaceFinder, type PlaceInView } from './place';

const WRIST = 0;
const INDEX_KNUCKLE = 5;
const MIDDLE_KNUCKLE = 9;
const LITTLE_KNUCKLE = 17;
const KNUCKLES = [5, 9, 13, 17];
const FINGERTIPS = [4, 8, 12, 16, 20];
const LONG_FINGERTIPS = [8, 12, 16, 20];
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
/** A hand that shows up farther than this from where another was is a new one. */
const NEW_HAND = 0.3;
/** A hand that shows up is one that was lost a moment before, the closest, rather than a new one. */
const COMES_BACK = 0.01;
/** More than any distance in the camera. */
const FAR = 2;
/** Two hands this close, in sizes of the hand, are the same one detected twice. */
const SAME_HAND = 0.35;
/** A hand that shows up this close to where one was just lost, in sizes of the hand, is that one again. */
const SAME_PLACE = 1;

/** An empty hand gives its turn to another only if that one reaches out clearly more. */
const REACHES_MORE = 1.25;
/** What is in a hand that gets lost waits this long for it before it goes to the other one. */
export const PASSES_AFTER_MS = 900;
const SPAN_STEADINESS = 0.3;
/** How much of the way to what the detector says now, in each of its answers. */
const TURN_STEADINESS = 0.5;
/** Seen from its side, it doubts for a moment between the palm and the back. If it insists, the hand turned over. */
const TURNED_AFTER_MS = 200;
/** On a slow computer two wrong answers take longer than that. */
const TURNED_AFTER_ANSWERS = 3;

/** Its place is the middle of the palm, and its size goes from the wrist to the knuckles. */
export interface PalmInView extends PlaceInView {
  /** From there to the tips of the fingers, in heights of the camera: how much it reaches out. */
  span: number;
}

interface Tracked extends PalmInView {
  lastSeenMs: number;
  /** When it was given up for lost: from then on what it had waits for it. */
  lostMs: number;
  /** Since when the detector sees the other side of the hand, and in how many answers in a row. */
  turnedMs: number;
  turnedAnswers: number;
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
  /** From the middle to the tips of the fingers, as the person sees it in the mirror. */
  readonly fingers: Direction;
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
  const toTips = (axis: 'x' | 'y' | 'z', from: number) => from - mean(LONG_FINGERTIPS, axis);
  const fingers = {
    x: toTips('x', x) * cameraAspect, y: toTips('y', y), z: toTips('z', z) * cameraAspect * DEPTH_TRUST,
  };
  return { x, y, span, size, facing: facingOf(landmarks, cameraAspect), fingers };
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

export class Palms implements PlaceFinder {
  private readonly tracked: readonly [Tracked, Tracked] = [newPalm(), newPalm()];
  private inUse: Tracked | null = null;
  private sightings = 0;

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
    this.follow(first, seen[swap ? 1 : 0], cameraAspect, nowMs);
    this.follow(second, seen[swap ? 0 : 1], cameraAspect, nowMs);
  }

  private follow(palm: Tracked, reading: PalmReading | undefined, cameraAspect: number, nowMs: number): void {
    if (reading && !palm.present && !isBack(palm, reading, cameraAspect, nowMs)) {
      palm.sighting = ++this.sightings;
      if (reading.facing) Object.assign(palm.facing, reading.facing);
    }
    follow(palm, reading, nowMs);
  }

  /** Lets go of the hands that are not seen any more, also if the detector stopped answering. */
  forgetLost(nowMs: number): void {
    for (const palm of this.tracked) {
      const unseenMs = nowMs - palm.lastSeenMs;
      const missed = palm.missedAnswers >= LOST_AFTER_ANSWERS && unseenMs >= LOST_AFTER_MS;
      if (!palm.present || !(missed || unseenMs >= LOST_WITHOUT_ANSWERS_MS)) continue;
      palm.present = false;
      palm.lostMs = nowMs;
      palm.turnedAnswers = 0;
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
    present: false, x: 0, y: 0, holderY: 0, span: 0, size: 0, facing: { x: 0, y: 0, z: 1 }, fingers: { x: 0, y: 0, z: 0 },
    sighting: 0, lastSeenMs: -Infinity, lostMs: -Infinity, turnedMs: 0, turnedAnswers: 0, missedAnswers: 0,
  };
}

function isSameHand(one: PalmReading, other: PalmReading, cameraAspect: number): boolean {
  const apart = Math.hypot((one.x - other.x) * cameraAspect, one.y - other.y);
  return apart < SAME_HAND * Math.max(one.size, other.size);
}

/**
 * The same hand that was lost a moment ago, and not another one: the side of it that had the water
 * still has it, also if it turned over in the meantime.
 */
function isBack(lost: Tracked, reading: PalmReading, cameraAspect: number, nowMs: number): boolean {
  if (nowMs - lost.lostMs >= PASSES_AFTER_MS) return false;
  const apart = Math.hypot((lost.x - reading.x) * cameraAspect, lost.y - reading.y);
  return apart < SAME_PLACE * Math.max(lost.size, reading.size);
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
    followPoint(palm, reading.x, reading.y, seconds);
    palm.span += (reading.span - palm.span) * SPAN_STEADINESS;
    palm.size += (reading.size - palm.size) * SPAN_STEADINESS;
    point(palm.fingers, reading.fingers, SPAN_STEADINESS);
  } else {
    palm.x = reading.x;
    palm.y = reading.y;
    palm.span = reading.span;
    palm.size = reading.size;
    point(palm.fingers, reading.fingers, 1);
  }
  turn(palm, reading.facing, nowMs);
  palm.holderY = palm.y;
  palm.present = true;
  palm.lastSeenMs = nowMs;
  palm.missedAnswers = 0;
}

function point(fingers: Direction, to: Direction, share: number): void {
  fingers.x += (to.x - fingers.x) * share;
  fingers.y += (to.y - fingers.y) * share;
  fingers.z += (to.z - fingers.z) * share;
}

/**
 * Which side of the hand is which depends on whether it is the left or the right one, and it does
 * not change while it is the same hand: what looks the other way is a hand that turned over.
 */
function turn(palm: Tracked, to: Direction | null, nowMs: number): void {
  if (!to) return;
  const { facing } = palm;
  const isOtherSide = facing.x * to.x + facing.y * to.y + facing.z * to.z < 0;
  if (isOtherSide && palm.turnedAnswers === 0) palm.turnedMs = nowMs;
  palm.turnedAnswers = isOtherSide ? palm.turnedAnswers + 1 : 0;
  if (palm.turnedAnswers >= TURNED_AFTER_ANSWERS && nowMs - palm.turnedMs >= TURNED_AFTER_MS) {
    Object.assign(facing, to);
    palm.turnedAnswers = 0;
    return;
  }
  const sign = isOtherSide ? -1 : 1;
  const next = unit({
    x: facing.x + (sign * to.x - facing.x) * TURN_STEADINESS,
    y: facing.y + (sign * to.y - facing.y) * TURN_STEADINESS,
    z: facing.z + (sign * to.z - facing.z) * TURN_STEADINESS,
  });
  if (next) Object.assign(facing, next);
}
