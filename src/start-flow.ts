/**
 * Gets the hand detector and the camera ready, and keeps what the start screen has to say
 * about them. No DOM: `main.ts` paints the state every time it changes.
 */
import { startFailureKey } from './media-errors';
import { IDLE_START, type DetectorProgress, type StartState } from './start-status';

type InitDetector = (onProgress: (progress: DetectorProgress) => void) => Promise<void>;

export class StartFlow {
  private readonly initDetector: InitDetector;
  private readonly onChange: () => void;
  private _state: StartState = IDLE_START;
  private detectorReady: Promise<void> | null = null;

  constructor(initDetector: InitDetector, onChange: () => void) {
    this.initDetector = initDetector;
    this.onChange = onChange;
  }

  get state(): StartState {
    return this._state;
  }

  /** Starts the detector, unless it already is ready or on its way. */
  preloadDetector(): Promise<void> {
    if (this.detectorReady) return this.detectorReady;
    this.update({ detectorFailure: null });
    const ready = this.initDetector((detector) => this.update({ detector }));
    this.detectorReady = ready;
    // Nobody may be waiting for it yet (it starts on hover), so the failure is told here.
    // Forgetting it lets the next click try again.
    ready.catch((err) => {
      console.error(err);
      this.detectorReady = null;
      this.update({ detector: null, detectorFailure: startFailureKey(err) });
    });
    return ready;
  }

  /**
   * From the press of the button to the game: `play` runs when the camera and the detector
   * are ready. Resolves to whether it got there; if not, the state says why.
   */
  async start(openCamera: () => Promise<void>, play: () => void): Promise<boolean> {
    this.update({ openingCamera: true, cameraFailure: null });
    // While the person answers about the camera. After a failed download this is also what
    // takes its error off the screen.
    void this.preloadDetector();
    try {
      await openCamera();
      this.update({ openingCamera: false });
      const detectorStarted = await this.preloadDetector().then(() => true, () => false);
      if (detectorStarted) play();
      return detectorStarted;
    } catch (err) {
      console.error(err);
      this.update({ openingCamera: false, cameraFailure: startFailureKey(err) });
      return false;
    }
  }

  private update(change: Partial<StartState>): void {
    this._state = { ...this._state, ...change };
    this.onChange();
  }
}
