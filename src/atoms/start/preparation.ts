/**
 * Gets the camera and the detector ready, and lets go of both if the person changes their mind:
 * nothing that was cancelled can start the game, nor say that it failed.
 */
import { DetectorStartError, startFailureKey } from '../../media-errors';
import { StartFlow } from '../../start-flow';
import type { DetectorProgress, StartState } from '../../start-status';
import type { Camera } from '../camera';
import type { Detector } from '../watch';

/** If the first answer of the detector takes longer, the game starts without it. */
export const LONGEST_WARM_UP_MS = 15_000;
const WARM_UP_STEP_MS = 50;

/** What stopped on its own. */
export type Lost = 'cameraLost' | 'detectorLost';

export interface WhatWatches {
  readonly camera: Pick<Camera, 'open' | 'close' | 'isLive'>;
  readonly video: HTMLVideoElement;
  /** Of what the person plays with: it changes when they choose another thing. */
  readonly watch: { readonly detector: Detector };
}

export class Preparation {
  private readonly parts: WhatWatches;
  private readonly onChange: () => void;
  private flow: StartFlow;
  private lost: Lost | null = null;

  constructor(parts: WhatWatches, onChange: () => void) {
    this.parts = parts;
    this.onChange = onChange;
    this.flow = this.createFlow();
  }

  get state(): StartState {
    return this.flow.state;
  }

  /**
   * Resolves to whether both got ready; if not, the state says why, and it can be called again
   * without losing what was downloaded. It never resolves once it is cancelled.
   */
  async start(withMicrophone: boolean): Promise<boolean> {
    const { flow, parts: { camera } } = this;
    this.lost = null;
    const isReady = await flow.start(() => this.whileWanted(flow, camera.open(withMicrophone)), () => {});
    if (!isReady) camera.close();
    return isReady;
  }

  /** Turns off the camera and stops the download or the detector, whatever they were doing. */
  cancel(): void {
    this.flow = this.createFlow();
    this.parts.camera.close();
    this.parts.watch.detector.dispose();
  }

  /** It stopped before the game started. */
  lose(what: Lost): void {
    this.lost = what;
  }

  private createFlow(): StartFlow {
    const flow: StartFlow = new StartFlow(
      (onProgress) => this.whileWanted(flow, this.prepareDetector(flow, onProgress)),
      () => { if (flow === this.flow) this.onChange(); },
    );
    return flow;
  }

  private whileWanted(flow: StartFlow, work: Promise<void>): Promise<void> {
    return new Promise((resolve, reject) => {
      work.then(
        () => { if (flow === this.flow) resolve(); },
        (err: unknown) => { if (flow === this.flow) reject(err); },
      );
    });
  }

  /**
   * The detector says that it is ready, and then its first answer takes seconds while the
   * graphics card prepares. That wait goes here and not with the hands already in the air.
   */
  private async prepareDetector(flow: StartFlow, onProgress: (progress: DetectorProgress) => void): Promise<void> {
    const { camera, video, watch: { detector } } = this.parts;
    // What stopped before says nothing about the one that starts now.
    this.lost = null;
    try {
      await detector.init((progress) => { if (progress.phase !== 'ready') onProgress(progress); });
    } catch (cause) {
      // Without a reason of its own the person would be told to look at the camera.
      if (startFailureKey(cause) !== 'statusErr') throw cause;
      throw new DetectorStartError('The detector failed without saying why', { cause });
    }
    const answersBefore = detector.resultCount;
    let waitedMs = 0;
    // Without a time limit while there is no image: the person may be answering about the camera.
    // If they say no, it stays ready for the next time that they press.
    while (
      flow === this.flow && !this.lost && detector.resultCount === answersBefore && waitedMs < LONGEST_WARM_UP_MS
    ) {
      if (camera.isLive) {
        detector.pump(video, performance.now());
        waitedMs += WARM_UP_STEP_MS;
      }
      await new Promise((resolve) => setTimeout(resolve, WARM_UP_STEP_MS));
    }
    // The detector belongs to another try by now.
    if (flow !== this.flow) return;
    if (this.lost) {
      // The next try starts another one.
      detector.dispose();
      const reason = 'It stopped before the game started';
      throw this.lost === 'detectorLost' ? new DetectorStartError(reason) : new Error(reason);
    }
    onProgress({ phase: 'ready' });
  }
}
