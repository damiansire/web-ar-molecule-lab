/** A place of the camera where atoms can appear: a palm, or over a head. */
import type { Point } from './stage';

/** What the person plays with. */
export const PLAY_WITH = ['hand', 'head'] as const;
export type PlayWith = (typeof PLAY_WITH)[number];

export interface Direction {
  x: number;
  y: number;
  z: number;
}

/** In coordinates of the camera: 0..1, not mirrored. */
export interface PlaceInView {
  present: boolean;
  x: number;
  y: number;
  /** In heights of the camera. */
  size: number;
  /** How high whoever has it is. Over a head the place slides, and says little about the head. */
  holderY: number;
  /** Which way it looks, as the person sees it in the mirror: x to the right, y up and z to them. */
  readonly facing: Direction;
  /** From the place to the tips of the fingers, the same way, in heights of the camera. */
  readonly fingers: Direction;
  /**
   * Another number each time that somebody else can be here. What was known about the one before, as
   * which of its sides is the palm, says nothing about this one.
   */
  sighting: number;
}

export interface PlaceFinder {
  /** Lets go of what is not seen any more, also if the detector stopped answering. */
  forgetLost(nowMs: number): void;
  /** Where the atoms go now. `isBusy` says that there is already something there. */
  pick(isBusy: boolean, nowMs: number): PlaceInView | null;
}

/** With no answers at all from the detector, nothing is where it was any more. */
export const LOST_WITHOUT_ANSWERS_MS = 3000;

// Smoothing: what is still is steadied and what is fast is followed (one euro filter).
const STEADY_HZ = 2.2;
const HZ_PER_SPEED = 14;

export function follow(place: Point, x: number, y: number, seconds: number): void {
  const speed = Math.hypot(x - place.x, y - place.y) / seconds;
  const weight = 1 - Math.exp(-2 * Math.PI * (STEADY_HZ + HZ_PER_SPEED * speed) * seconds);
  place.x += (x - place.x) * weight;
  place.y += (y - place.y) * weight;
}

/** The same direction with length 1, or `null` if it has none. */
export function unit({ x, y, z }: Direction): Direction | null {
  const length = Math.hypot(x, y, z);
  return length < 1e-6 ? null : { x: x / length, y: y / length, z: z / length };
}
