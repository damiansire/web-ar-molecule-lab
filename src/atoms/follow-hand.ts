/** Puts the palm of the experiment where the camera sees the hand that is in use, or over the head. */
import type { Lab } from './lab';
import type { PlaceFinder } from './place';
import { cameraLengthToRoom, cameraToRoom, type Point, type Stage } from './stage';

const _palmAt: Point = { x: 0, y: 0 };

/** Call it on every frame, after the last answer of the detector went to `finder`. */
export function followHand(lab: Lab, finder: PlaceFinder, stage: Stage, nowMs: number): void {
  finder.forgetLost(nowMs);
  const seen = finder.pick(lab.isHandBusy, nowMs);
  const { palm } = lab.hand;
  palm.present = seen !== null;
  if (!seen) return;
  cameraToRoom(stage, seen.x, seen.y, _palmAt);
  palm.position.set(_palmAt.x, _palmAt.y, 0);
  cameraToRoom(stage, seen.x, seen.holderY, _palmAt);
  palm.holderY = _palmAt.y;
  palm.size = cameraLengthToRoom(stage, seen.size);
  palm.sighting = seen.sighting;
  palm.facing.copy(seen.facing);
  palm.fingers.copy(seen.fingers).multiplyScalar(cameraLengthToRoom(stage, 1));
}
