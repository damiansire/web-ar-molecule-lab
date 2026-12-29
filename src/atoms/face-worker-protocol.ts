/** The messages of `public/face-worker.js`, which is plain JS and cannot import them. */
import type { ModelFiles } from '../model-files';

/**
 * The points that MediaPipe finds in a face, in this order: an eye, the other one, the tip of the
 * nose, the mouth and the two ears. In 0..1 of the camera and not mirrored.
 */
export type Face = readonly { readonly x: number; readonly y: number }[];

/** A part of the camera, from side to side: 0..1. */
export interface Strip {
  readonly left: number;
  readonly width: number;
}

/** When it looked, and where. */
export interface Look {
  readonly timestamp: number;
  readonly strip: Strip;
}

export type ToFaceWorker =
  | { type: 'init'; files: ModelFiles }
  | ({ type: 'frame'; bitmap: ImageBitmap } & Look);

export type FromFaceWorker =
  | { type: 'ready' }
  /** It cannot start, or it could not read any of the last frames. */
  | { type: 'error'; message: string }
  /** The look is the one of its frame: there can be several on their way. */
  | { type: 'result'; faces: readonly Face[]; look: Look };
