/** Hands for the tests, as the detector gives them. */
import type { Hand } from '../hands';

/** From the palm to the tips of the fingers. */
export const OPEN = 0.2;
export const CLOSED = 0.05;

/** A hand 0.2 high with its palm at (x, y). `reach` is from the palm to the tips of the fingers. */
export function hand(x: number, y: number, reach = OPEN, handedness = 'Left'): Hand {
  const at = (dy: number) => ({ x, y: y + dy, z: 0, visibility: 0 });
  const landmarks = Array.from({ length: 21 }, () => at(-0.08));
  landmarks[0] = at(0.12);
  for (const tip of [4, 8, 12, 16, 20]) landmarks[tip] = at(-reach);
  return { handedness, landmarks };
}

/** The same hand, open and turned on its wrist: with 0 it looks at the camera and with 90 it is seen from its side. */
export function turnedHand(x: number, y: number, degrees: number): Hand {
  const { handedness, landmarks } = hand(x, y);
  const angle = (degrees * Math.PI) / 180;
  const across = (offset: number) => ({ x: x + offset * Math.cos(angle), z: offset * Math.sin(angle) });
  Object.assign(landmarks[5], across(-0.06));
  Object.assign(landmarks[17], across(0.06));
  return { handedness, landmarks };
}
