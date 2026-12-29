/** From the face that the detector sees to the place over the head where the atoms appear. */
import type { Face } from './face-worker-protocol';
import { follow, LOST_WITHOUT_ANSWERS_MS, unit, type PlaceFinder, type PlaceInView } from './place';

/** Points of the face, by their place in `Face`. */
const EYES = [0, 1] as const;
const MOUTH = 3;
/**
 * In distances from the mouth to the eyes. Measured on portraits of three people at several sizes
 * and tilts: this far over the eyes is over the hair of almost everyone.
 */
const OVER_THE_EYES = 2.5;
/** From the top of the camera: any higher, and half of the molecule would be out of sight. */
const HIGHEST = 0.22;
/**
 * Distances a second. At a desk the hair is out of the camera and there is no place over it, so the
 * place is lower. When the head goes down it goes down with it, and then it goes back to where it
 * should be. Otherwise it would wait at the top until the face was out of sight.
 */
const RISES = 0.3;
/** In the same distances: the ring over the head is about as wide as it. */
const PLACE_SIZE = 2.1;
/** How much the ring over the head shows its inside. With 0 it would be a line. */
const RING_TILT = 0.4;
/** It loses a head that turns fast for a moment. */
export const HEAD_LOST_AFTER_MS = 500;

export class Head implements PlaceFinder {
  private readonly place: PlaceInView = { present: false, x: 0, y: 0, size: 0, holderY: 0, facing: { x: 0, y: 1, z: 0 }, fingers: { x: 0, y: 0, z: 0 }, sighting: 0 };
  private lastSeenMs = -Infinity;
  /** How far over the eyes it is now, in distances from the mouth to the eyes. */
  private overTheEyes = OVER_THE_EYES;
  private isMissing = false;

  /** Call it once for each answer of the detector. `cameraAspect` puts x and y in the same unit. */
  update(face: Face | null, cameraAspect: number, nowMs: number): void {
    this.isMissing = face === null;
    if (!face) return;
    const { place } = this;
    const eyesX = (face[EYES[0]].x + face[EYES[1]].x) / 2;
    const eyesY = (face[EYES[0]].y + face[EYES[1]].y) / 2;
    const upX = (eyesX - face[MOUTH].x) * cameraAspect;
    const upY = eyesY - face[MOUTH].y;
    const length = Math.hypot(upX, upY);
    const seconds = Math.max(1e-3, (nowMs - this.lastSeenMs) / 1000);
    const free = upY < 0 ? Math.max(0, (HIGHEST - eyesY) / upY) : OVER_THE_EYES;
    this.overTheEyes = Math.min(this.overTheEyes + RISES * seconds, OVER_THE_EYES, free);
    const x = eyesX + (upX / cameraAspect) * this.overTheEyes;
    const y = Math.max(HIGHEST, eyesY + upY * this.overTheEyes);
    if (place.present) follow(place, x, y, seconds);
    else Object.assign(place, { x, y });
    place.size = length * PLACE_SIZE;
    // Whoever stands so close that there is no place over them is not that tall for the candle: when
    // they sit down they have not bent.
    place.holderY = Math.max(eyesY, HIGHEST + length);
    // The mirror changes the sign of x, and y grows downwards in the camera.
    Object.assign(place.facing, unit({ x: -upX, y: -upY, z: length * RING_TILT }) ?? {});
    place.present = true;
    this.lastSeenMs = nowMs;
  }

  forgetLost(nowMs: number): void {
    const unseenMs = nowMs - this.lastSeenMs;
    if ((this.isMissing && unseenMs >= HEAD_LOST_AFTER_MS) || unseenMs >= LOST_WITHOUT_ANSWERS_MS) this.place.present = false;
  }

  /** Whoever is there next is somebody else. */
  forget(): void {
    this.place.present = false;
    this.lastSeenMs = -Infinity;
    this.overTheEyes = OVER_THE_EYES;
  }

  pick(): PlaceInView | null {
    return this.place.present ? this.place : null;
  }
}
