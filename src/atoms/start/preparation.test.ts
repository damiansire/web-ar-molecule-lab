import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DetectorProgress } from '../../start-status';
import { Preparation } from './preparation';

/** Lets everything that is already decided happen, also what waits a step of the warm-up. */
const settle = () => vi.advanceTimersByTimeAsync(200);

function setup() {
  let answer: { allow: () => void; deny: () => void } | null = null;
  const camera = {
    isLive: false,
    open: vi.fn(() => new Promise<void>((resolve, reject) => {
      answer = {
        allow: () => { camera.isLive = true; resolve(); },
        deny: () => reject(new DOMException('denied', 'NotAllowedError')),
      };
    })),
    close: vi.fn(() => { camera.isLive = false; }),
  };
  const detector = {
    resultCount: 0,
    init: vi.fn(async (onProgress: (progress: DetectorProgress) => void) => onProgress({ phase: 'starting' })),
    pump: vi.fn(() => { detector.resultCount++; }),
    dispose: vi.fn(),
  };
  const onChange = vi.fn();
  const preparation = new Preparation({ camera, video: {} as HTMLVideoElement, watch: { detector } }, onChange);
  return {
    camera, detector, onChange, preparation,
    allow: () => answer?.allow(),
    deny: () => answer?.deny(),
  };
}

describe('Preparation', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('is ready once the detector answered about an image of the camera', async () => {
    const { preparation, detector, allow } = setup();
    const ready = preparation.start(true);
    await settle();
    expect(detector.pump).not.toHaveBeenCalled();
    allow();
    await settle();
    expect(detector.pump).toHaveBeenCalledOnce();
    expect(await ready).toBe(true);
  });

  it('after a no it closes the camera, and trying again does not start the detector again', async () => {
    const { preparation, camera, detector, allow, deny } = setup();
    const first = preparation.start(true);
    deny();
    expect(await first).toBe(false);
    expect(preparation.state.cameraFailure).toBe('statusErrPermission');
    expect(camera.close).toHaveBeenCalledOnce();

    const second = preparation.start(true);
    allow();
    await settle();
    expect(await second).toBe(true);
    expect(detector.init).toHaveBeenCalledOnce();
  });

  it('cancelled, it turns everything off and says nothing more, whatever the person answers later', async () => {
    const { preparation, camera, detector, onChange, allow } = setup();
    const done = vi.fn();
    void preparation.start(true).then(done);
    await settle();
    preparation.cancel();
    expect(camera.close).toHaveBeenCalledOnce();
    expect(detector.dispose).toHaveBeenCalledOnce();
    expect(preparation.state.openingCamera).toBe(false);

    onChange.mockClear();
    allow();
    await settle();
    expect(done).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
    expect(detector.pump).not.toHaveBeenCalled();
    expect(console.error).not.toHaveBeenCalled();
  });

  it('starts again after it was cancelled', async () => {
    const { preparation, detector, allow } = setup();
    void preparation.start(true);
    preparation.cancel();
    const ready = preparation.start(true);
    allow();
    await settle();
    expect(await ready).toBe(true);
    expect(detector.init).toHaveBeenCalledTimes(2);
  });

  it('does not blame the camera for a detector that fails without saying why', async () => {
    const { preparation, detector, allow } = setup();
    detector.init.mockRejectedValue(new Error('no worker'));
    const ready = preparation.start(true);
    allow();
    await settle();
    expect(await ready).toBe(false);
    expect(preparation.state).toMatchObject({ cameraFailure: null, detectorFailure: 'statusErrDetector' });
  });

  it('a wait that was cancelled does not touch the detector of the next try', async () => {
    const { preparation, detector, allow } = setup();
    void preparation.start(true);
    await settle();
    preparation.cancel();
    detector.init.mockImplementation(() => new Promise(() => {}));
    void preparation.start(true);
    allow();
    // The first try is still in the middle of a step of its warm-up.
    preparation.lose('cameraLost');
    await settle();
    expect(detector.dispose).toHaveBeenCalledOnce();
  });

  it('what stops before the game is a failure, and the next try starts it again', async () => {
    const { preparation, camera, detector, allow } = setup();
    detector.pump.mockImplementation(() => {});
    const ready = preparation.start(true);
    allow();
    await settle();
    preparation.lose('detectorLost');
    await settle();
    expect(await ready).toBe(false);
    expect(preparation.state.detectorFailure).toBe('statusErrDetector');
    expect(detector.dispose).toHaveBeenCalledOnce();
    expect(camera.close).toHaveBeenCalledOnce();
  });
});
