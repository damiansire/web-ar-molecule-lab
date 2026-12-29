/** Puts the palm of the experiment where the camera sees the hand that is in use. */
import type { Lab } from './lab';
import type { Palms } from './palms';
import { cameraLengthToRoom, cameraToRoom, type Point, type Stage } from './stage';

const _palmAt: Point = { x: 0, y: 0 };

/** Call it on every frame, after the last answer of the detector went to `palms`. */
export function followHand(lab: Lab, palms: Palms, stage: Stage, nowMs: number): void {
  palms.forgetLost(nowMs);
  const seen = palms.pick(lab.isHandBusy, nowMs);
  const { palm } = lab.hand;
  palm.present = seen !== null;
  if (!seen) return;
  cameraToRoom(stage, seen.x, seen.y, _palmAt);
  palm.position.set(_palmAt.x, _palmAt.y, 0);
  palm.size = cameraLengthToRoom(stage, seen.size);
  palm.facing.copy(seen.facing);
}
