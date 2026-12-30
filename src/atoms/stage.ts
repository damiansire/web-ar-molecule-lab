/**
 * The room in its own units: how big it is, where each thing goes and where a point of the
 * camera falls in it. The room is always `ROOM_HEIGHT` high, with (0, 0) in the middle and
 * y upwards; how wide it is depends on the window.
 */

export const ROOM_HEIGHT = 10;
export const FLOOR_Y = -ROOM_HEIGHT / 2;

/** Of a normal webcam, until the real one says its own. */
export const USUAL_CAMERA_ASPECT = 16 / 9;

/**
 * How much of the camera can stay out of sight so that it fills the window. Not more: a hand
 * that the person does not see is still a hand where atoms appear.
 */
const LARGEST_CROP = 0.15;

export interface Stage {
  readonly width: number;
  readonly height: number;
  /** Half of the width of the room, in units of the room. */
  readonly halfWidth: number;
  /** Which part of the camera is in sight, 0..1. One of the two is always 1. */
  readonly seenX: number;
  readonly seenY: number;
}

/** The biggest stage that fits in the window without cropping the camera too much. */
export function stageFor(windowWidth: number, windowHeight: number, cameraAspect: number): Stage {
  const narrowest = cameraAspect * (1 - LARGEST_CROP);
  const widest = cameraAspect / (1 - LARGEST_CROP);
  const aspect = Math.min(widest, Math.max(narrowest, windowWidth / windowHeight));
  const height = Math.min(windowHeight, windowWidth / aspect);
  return {
    width: height * aspect,
    height,
    halfWidth: (ROOM_HEIGHT / 2) * aspect,
    seenX: Math.min(1, aspect / cameraAspect),
    seenY: Math.min(1, cameraAspect / aspect),
  };
}

/** In a window taller than this the candle would be bigger than what there is to choose. */
const TALLEST_BEFORE_CAMERA = 1.4;

/** Before the game there is no camera to fit: the window, or the lower part of a tall one. */
export function stageBeforeCamera(windowWidth: number, windowHeight: number): Stage {
  const height = Math.min(windowHeight, windowWidth * TALLEST_BEFORE_CAMERA);
  const width = Math.min(windowWidth, (height * USUAL_CAMERA_ASPECT) / (1 - LARGEST_CROP));
  return { width, height, halfWidth: ((ROOM_HEIGHT / 2) * width) / height, seenX: 1, seenY: 1 };
}

export interface Point {
  x: number;
  y: number;
}

/** From a point of the camera (0..1, not mirrored) to the room, where the person sees a mirror. */
export function cameraToRoom(stage: Stage, x: number, y: number, out: Point): void {
  out.x = -((x - 0.5) / stage.seenX) * 2 * stage.halfWidth;
  out.y = -((y - 0.5) / stage.seenY) * ROOM_HEIGHT;
}

/** From heights of the camera to units of the room. */
export function cameraLengthToRoom(stage: Stage, length: number): number {
  return (length / stage.seenY) * ROOM_HEIGHT;
}

/** From pixels of the stage to the room. */
export function pixelsToRoom(stage: Stage, x: number, y: number, out: Point): void {
  out.x = (x / stage.width - 0.5) * 2 * stage.halfWidth;
  out.y = (0.5 - y / stage.height) * ROOM_HEIGHT;
}

export function roomToPixels(stage: Stage, x: number, y: number, out: Point): void {
  out.x = (x / stage.halfWidth / 2 + 0.5) * stage.width;
  out.y = (0.5 - y / ROOM_HEIGHT) * stage.height;
}

/** In the middle, below the hand: water made in front of the person falls on it. */
export const CANDLE = { x: 0, waxTop: FLOOR_Y + 1.7, waxRadius: 0.5, flameY: FLOOR_Y + 2.5 } as const;
