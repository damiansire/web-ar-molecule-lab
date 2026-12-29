/**
 * Looks for a face in the camera, in a worker so that the drawing does not wait for it. The
 * hands have their own (`hands.ts`), which the published game uses too: this one can go away
 * without touching it.
 */
import { WORKER_RESULT_TIMEOUT_MS } from '../hands';
import { DetectorStartError } from '../media-errors';
import { detectorFiles, downloadModelFiles, type ModelFiles, type RemoteFile } from '../model-files';
import type { DetectorProgress } from '../start-status';
import type { Point } from './stage';
import type { Face, FromFaceWorker, Look, Strip, ToFaceWorker } from './face-worker-protocol';

/**
 * The light one. The one with 478 points took more than twice as long for each look, and the
 * drawing noticed. The URL carries its version, which is why the size can be written here.
 */
const MODEL: RemoteFile = {
  url: 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',
  type: 'application/octet-stream',
  bytes: 229_746,
};

/** The detector looks at 128 × 128 points: more than this would be thrown away. */
const LOOKED_SIZE = 256;
const SHORTEST_BETWEEN_LOOKS_MS = 33;
/**
 * It looks at a square as high as the camera, and not at the whole image: there a face is almost
 * twice as big, and it is seen from farther away. Without a face it looks in these places in turn.
 */
const SEARCH = [0.5, 0.2, 0.8];
/** Whoever bends down can leave the camera for a moment: nobody else is followed before this. */
export const FORGETS_FACE_MS = 1500;
/** In sizes of the face. One farther than this from where it was, between two looks, is somebody else. */
const LONGEST_JUMP = 1.1;
/**
 * Who comes back can find that it follows a picture on the wall: a face this many times bigger, for
 * this long, is who plays.
 */
const CLEARLY_BIGGER = 1.6;
export const TAKES_OVER_MS = 1500;
/** To find that one, while it follows a face smaller than this it looks around in one look of each few. */
const SMALL_FACE = 0.15;
const LOOKS_AROUND_EVERY = 4;
/** Enough looks to have been all around. */
const RIVAL_LOST_AFTER = LOOKS_AROUND_EVERY * SEARCH.length;

/** Its first answer can take many seconds. After this long without any, there will be none. */
export const LONGEST_SILENCE_MS = 25_000;

/** Injectable for tests; the real ones by default. */
export interface FaceTrackerDeps {
  createWorker?: () => Worker;
  downloadFiles?: (onProgress: (progress: DetectorProgress) => void, signal: AbortSignal) => Promise<ModelFiles>;
  grab?: (video: HTMLVideoElement, strip: Strip) => ImageBitmap | null;
}

export class FaceTracker {
  private readonly startLimitMs: number;
  private readonly onLost: () => void;
  private readonly createWorker: () => Worker;
  private readonly downloadFiles: NonNullable<FaceTrackerDeps['downloadFiles']>;
  private readonly grab: NonNullable<FaceTrackerDeps['grab']>;
  private loading: AbortController | null = null;
  private worker: Worker | null = null;
  private lastVideoTime = -1;
  private lastLookMs = -Infinity;
  private nowMs = 0;
  /** What it was looking at until then does not count. */
  private forgotMs = -Infinity;
  /** The last look that was sent, while there is no answer to it. */
  private pending: Look | null = null;
  /** Waiting for an answer, without the time that the page was asleep. `null` if it is not waiting. */
  private silentMs: number | null = null;
  private cameraAspect = 1;
  private _face: Face | null = null;
  /** The last one that was seen, to go on with the same person. */
  private known: { readonly face: Face; readonly seenMs: number } | null = null;
  /** Another face, much bigger than that one. */
  private rival: { readonly sinceMs: number; missedLooks: number } | null = null;
  /** Since it forgot whom it was following. */
  private looks = 0;
  /** How many times it answered, to know when there is something new. */
  resultCount = 0;

  /**
   * `startLimitMs` is what the worker has to start, once its files are here. `onLost` is called if
   * it breaks after that: it does not see anything any more.
   */
  constructor(startLimitMs: number, onLost: () => void, deps: FaceTrackerDeps = {}) {
    this.startLimitMs = startLimitMs;
    this.onLost = onLost;
    this.createWorker = deps.createWorker ?? (() => new Worker(`${import.meta.env.BASE_URL}face-worker.js`));
    this.downloadFiles = deps.downloadFiles ?? downloadFaceFiles;
    this.grab = deps.grab ?? smallSquare();
  }

  /** Of the person who plays, in its last answer, or `null` if it did not see them. */
  get face(): Face | null {
    return this._face;
  }

  /** Resolves when it can look at the camera. After a failure it can be called again. */
  async init(onProgress: (progress: DetectorProgress) => void): Promise<void> {
    this.dispose();
    const loading = new AbortController();
    this.loading = loading;
    const files = await this.downloadFiles(onProgress, loading.signal);
    loading.signal.throwIfAborted();
    onProgress({ phase: 'starting' });
    const worker = this.createWorker();
    try {
      await ready(worker, files, this.startLimitMs, loading.signal);
    } catch (cause) {
      worker.terminate();
      throw new DetectorStartError('The face detector did not start', { cause });
    }
    worker.addEventListener('message', ({ data }: MessageEvent<FromFaceWorker>) => {
      // What it said before it was stopped can still arrive.
      if (this.worker !== worker) return;
      if (data.type === 'error') this.lose(data.message);
      if (data.type !== 'result') return;
      const { faces, look } = data;
      // An answer can come after another look was sent: each one is about its own part of the camera.
      if (look.timestamp > this.forgotMs) this.see(faces.map((face) => inCamera(face, look.strip)), look.strip);
      if (look.timestamp === this.pending?.timestamp) this.pending = null;
      this.silentMs = null;
      this.resultCount++;
    });
    worker.addEventListener('error', (event) => {
      if (this.worker === worker) this.lose(event.message);
    });
    this.worker = worker;
    onProgress({ phase: 'ready' });
  }

  /** Never waits: if the worker is still with the frame before, this one is skipped. */
  pump(video: HTMLVideoElement, nowMs: number): void {
    if (this.silentMs !== null) this.silentMs += Math.min(nowMs - this.nowMs, WORKER_RESULT_TIMEOUT_MS);
    this.nowMs = nowMs;
    const sinceLookMs = nowMs - this.lastLookMs;
    if (!this.worker || sinceLookMs < SHORTEST_BETWEEN_LOOKS_MS || video.currentTime === this.lastVideoTime) return;
    // An answer that takes this long is not coming.
    if (this.pending && sinceLookMs < WORKER_RESULT_TIMEOUT_MS) return;
    if (this.silentMs !== null && this.silentMs > LONGEST_SILENCE_MS) {
      this.lose('it does not answer');
      return;
    }
    this.forgetGone(nowMs);
    const cameraAspect = video.videoWidth / video.videoHeight;
    const strip = stripAt(this.whereToLook(), cameraAspect);
    const bitmap = this.grab(video, strip);
    if (!bitmap) return;
    this.cameraAspect = cameraAspect;
    this.silentMs ??= 0;
    this.lastVideoTime = video.currentTime;
    this.lastLookMs = nowMs;
    this.looks++;
    this.pending = { timestamp: Math.round(nowMs), strip };
    post(this.worker, { type: 'frame', bitmap, ...this.pending }, [bitmap]);
  }

  dispose(): void {
    this.loading?.abort();
    this.worker?.terminate();
    this.worker = null;
    this.pending = this.silentMs = null;
    this.letGo();
  }

  /** The next one that it follows is the biggest that it sees from now on. */
  forget(): void {
    this.letGo();
    // Rounded as the timestamps, or an answer about before could seem to be about later.
    this.forgotMs = Math.round(this.nowMs);
  }

  private letGo(): void {
    this._face = this.known = this.rival = null;
    this.looks = 0;
  }

  private lose(reason: string): void {
    console.error('The face detector stopped:', reason);
    this.dispose();
    this.onLost();
  }

  private whereToLook(): number {
    const { known } = this;
    const looksAround = known && this.sizeOf(known.face) < SMALL_FACE && this.looks % LOOKS_AROUND_EVERY === 0;
    return known && !looksAround ? eyesOf(known.face).x : SEARCH[this.looks % SEARCH.length];
  }

  private forgetGone(nowMs: number): void {
    if (this.known && nowMs - this.known.seenMs > FORGETS_FACE_MS) this.letGo();
  }

  private see(faces: readonly Face[], strip: Strip): void {
    const biggest = [...faces].sort((a, b) => this.sizeOf(b) - this.sizeOf(a)).at(0) ?? null;
    if (!this.known || (biggest && this.takesOver(biggest, this.known.face))) {
      // Who plays is closer than who looks on.
      this.follow(biggest);
      return;
    }
    const same = this.closestTo(this.known.face, faces);
    // It was looking around: that it did not see it says nothing.
    if (same || isInside(this.known.face, strip)) this.follow(same);
  }

  private follow(face: Face | null): void {
    this._face = face;
    // Since the answer and not since the frame: a slow detector does not make anybody leave.
    if (face) this.known = { face, seenMs: this.nowMs };
  }

  private takesOver(biggest: Face, known: Face): boolean {
    if (this.sizeOf(biggest) > this.sizeOf(known) * CLEARLY_BIGGER) {
      this.rival = { sinceMs: this.rival?.sinceMs ?? this.nowMs, missedLooks: 0 };
    } else if (this.rival && ++this.rival.missedLooks > RIVAL_LOST_AFTER) this.rival = null;
    if (!this.rival || this.rival.missedLooks > 0 || this.nowMs - this.rival.sinceMs <= TAKES_OVER_MS) return false;
    this.rival = null;
    return true;
  }

  private closestTo(known: Face, faces: readonly Face[]): Face | null {
    const longest = LONGEST_JUMP * this.sizeOf(known);
    const jump = (face: Face) => this.distance(eyesOf(face), eyesOf(known));
    return faces.filter((face) => jump(face) < longest).sort((a, b) => jump(a) - jump(b)).at(0) ?? null;
  }

  /** From ear to ear, or what it would be from the front: a face that turns does not get smaller. */
  private sizeOf(face: Face): number {
    return Math.max(this.distance(face[4], face[5]), this.distance(eyesOf(face), face[3]) * EARS_PER_MOUTH);
  }

  /** In heights of the camera. */
  private distance(one: Point, other: Point): number {
    return Math.hypot((one.x - other.x) * this.cameraAspect, one.y - other.y);
  }
}

/** Between the ears there is about this many times what there is from the eyes to the mouth. */
const EARS_PER_MOUTH = 2;

function eyesOf([eye, otherEye]: Face): Point {
  return { x: (eye.x + otherEye.x) / 2, y: (eye.y + otherEye.y) / 2 };
}

/** The square with its middle there, or as close as the sides of the camera let it. */
function stripAt(x: number, cameraAspect: number): Strip {
  const width = Math.min(1, 1 / cameraAspect);
  return { left: Math.min(1 - width, Math.max(0, x - width / 2)), width };
}

/**
 * With its ears: one that is cut by the side of the strip may not be found. The side of the camera
 * does not count, because there is nothing else to see there.
 */
function isInside(face: Face, { left, width }: Strip): boolean {
  return face.every(({ x }) => Math.max(0, x) >= left && Math.min(1, x) <= left + width);
}

function inCamera(face: Face, { left, width }: Strip): Face {
  return face.map(({ x, y }) => ({ x: left + x * width, y }));
}

async function downloadFaceFiles(
  onProgress: (progress: DetectorProgress) => void, signal: AbortSignal,
): Promise<ModelFiles> {
  return downloadModelFiles({ onProgress, signal, files: { ...(await detectorFiles()), model: MODEL } });
}

function post(worker: Worker, message: ToFaceWorker, transfer: Transferable[] = []): void {
  worker.postMessage(message, transfer);
}

function ready(worker: Worker, files: ModelFiles, limitMs: number, signal: AbortSignal): Promise<void> {
  const settled = new AbortController();
  return new Promise<void>((resolve, reject) => {
    const fail = (reason: string) => reject(new Error(reason));
    const timer = setTimeout(() => fail(`it did not start in ${limitMs} ms`), limitMs);
    const until = { signal: settled.signal };
    settled.signal.addEventListener('abort', () => clearTimeout(timer));
    signal.addEventListener('abort', () => fail('disposed'), until);
    worker.addEventListener('error', (event) => fail(event.message ?? 'its script did not load'), until);
    worker.addEventListener('message', ({ data }: MessageEvent<FromFaceWorker>) => {
      if (data.type === 'ready') resolve();
      if (data.type === 'error') fail(data.message);
    }, until);
    post(worker, { type: 'init', files });
  }).finally(() => settled.abort());
}

/** That part of the video, made small on the way. `null` until the video has a size. */
function smallSquare(): NonNullable<FaceTrackerDeps['grab']> {
  let canvas: OffscreenCanvas | null = null;
  return (video, { left, width }) => {
    const { videoWidth, videoHeight } = video;
    if (!videoWidth || !videoHeight) return null;
    // All of its height: only a camera that is higher than wide gives something that is not a square.
    const height = Math.round((LOOKED_SIZE * videoHeight) / (videoWidth * width));
    if (canvas?.height !== height) canvas = new OffscreenCanvas(LOOKED_SIZE, height);
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.drawImage(video, left * videoWidth, 0, width * videoWidth, videoHeight, 0, 0, LOOKED_SIZE, height);
    return canvas.transferToImageBitmap();
  };
}
