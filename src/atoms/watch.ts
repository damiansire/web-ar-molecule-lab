/** Watches the person with what they chose to play with, and moves the palm of the experiment. */
import type { DetectorProgress } from '../start-status';
import { followHand } from './follow-hand';
import type { Lab } from './lab';
import type { PlaceFinder, PlayWith } from './place';
import type { Stage } from './stage';

/** Looks at the camera. */
export interface Detector {
  init(onProgress: (progress: DetectorProgress) => void): Promise<void>;
  pump(video: HTMLVideoElement, nowMs: number): void;
  dispose(): void;
  /** How many times it answered. */
  readonly resultCount: number;
}

export interface Sight {
  readonly detector: Detector;
  /** Makes a place out of what the detector sees. */
  readonly finder: PlaceFinder;
  /** Gives the finder the last answer of the detector. */
  readonly update: (cameraAspect: number, nowMs: number) => void;
  /** Whoever is there next can be somebody else. */
  readonly forget: () => void;
}

export class Watch {
  private readonly sights: Readonly<Record<PlayWith, Sight>>;
  private _playWith: PlayWith;
  private answers = 0;

  constructor(sights: Readonly<Record<PlayWith, Sight>>, playWith: PlayWith) {
    this.sights = sights;
    this._playWith = playWith;
  }

  get playWith(): PlayWith {
    return this._playWith;
  }

  /** The one that was chosen: the others are neither downloaded nor running. */
  get detector(): Detector {
    return this.sights[this._playWith].detector;
  }

  /** Stops the detector that there was. Says whether there is a new one, that has to start. */
  choose(playWith: PlayWith): boolean {
    if (playWith === this._playWith) return false;
    this.detector.dispose();
    this._playWith = playWith;
    this.answers = this.detector.resultCount;
    return true;
  }

  forget(): void {
    this.sights[this._playWith].forget();
  }

  /** Call it on every frame. `video` is `null` while the camera gives no image. */
  step(lab: Lab, stage: Stage, video: HTMLVideoElement | null, cameraAspect: number, nowMs: number): void {
    const { detector, finder, update } = this.sights[this._playWith];
    if (video) detector.pump(video, nowMs);
    if (detector.resultCount !== this.answers) {
      this.answers = detector.resultCount;
      update(cameraAspect, nowMs);
    }
    followHand(lab, finder, stage, nowMs);
  }
}
