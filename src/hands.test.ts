import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import type { HandLandmarker } from '@mediapipe/tasks-vision';
import {
  HandTracker,
  isWorkerBackpressureStale,
  WORKER_INIT_TIMEOUT_MS,
  WORKER_RESULT_TIMEOUT_MS,
  resolveHandSlots,
  type Hand,
  type HandTrackerDeps,
} from './hands';
import type { MainToWorkerMessage, WorkerToMainMessage } from './hands-worker-protocol';
import { DetectorDownloadError, DetectorStartError } from './media-errors';
import type { downloadModelFiles, ModelFiles } from './model-files';
import type { DetectorProgress } from './start-status';

/** Construye una detección de MediaPipe con la punta del índice en (tipX, tipY) normalizados. */
function hand(handedness: string, tipX: number, tipY: number): Hand {
  const landmarks = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0, visibility: 0 }));
  landmarks[8] = { x: tipX, y: tipY, z: 0, visibility: 0 };
  return { handedness, landmarks };
}

describe('resolveHandSlots', () => {
  const W = 1000;
  const H = 800;

  it('sin detecciones, los dos slots quedan ausentes', () => {
    const r = resolveHandSlots([], W, H);
    expect(r.Left.present).toBe(false);
    expect(r.Right.present).toBe(false);
  });

  it('asigna cada mano a su slot y espeja X (video en espejo)', () => {
    const r = resolveHandSlots([hand('Left', 0.2, 0.5), hand('Right', 0.8, 0.25)], W, H);
    expect(r.Left).toEqual({ present: true, x: (1 - 0.2) * W, y: 0.5 * H });
    expect(r.Right).toEqual({ present: true, x: (1 - 0.8) * W, y: 0.25 * H });
  });

  it('una mano con handedness desconocida cae en Left', () => {
    const r = resolveHandSlots([hand('Unknown', 0.5, 0.5)], W, H);
    expect(r.Left.present).toBe(true);
    expect(r.Right.present).toBe(false);
  });

  it('dos detecciones con la misma lateralidad no pisan el mismo slot: la segunda va al otro', () => {
    const r = resolveHandSlots([hand('Left', 0.1, 0.1), hand('Left', 0.9, 0.9)], W, H);
    expect(r.Left).toEqual({ present: true, x: (1 - 0.1) * W, y: 0.1 * H });
    expect(r.Right).toEqual({ present: true, x: (1 - 0.9) * W, y: 0.9 * H });
  });

  it('con los dos slots ya ocupados, una tercera detección se descarta (no rompe nada)', () => {
    const r = resolveHandSlots(
      [hand('Left', 0.1, 0.1), hand('Left', 0.9, 0.9), hand('Left', 0.5, 0.5)],
      W,
      H,
    );
    expect(r.Left.present).toBe(true);
    expect(r.Right.present).toBe(true);
    // La tercera ("Left" de nuevo, ambos slots ocupados) no pisa ninguna de las dos.
    expect(r.Left.x).toBe((1 - 0.1) * W);
    expect(r.Right.x).toBe((1 - 0.9) * W);
  });
});

/**
 * Watchdog del back-pressure del worker: si un frame quedó "en vuelo" (busy) y
 * el worker murió o perdió el `result`, el tracking NO debe congelarse para
 * siempre. `isWorkerBackpressureStale` decide cuándo soltar `busy`.
 */
describe('isWorkerBackpressureStale', () => {
  it('no suelta el back-pressure si no hay frame en vuelo', () => {
    expect(isWorkerBackpressureStale(false, 1e9, 0)).toBe(false);
  });

  it('mantiene el back-pressure mientras el frame está dentro del timeout', () => {
    const lastPostAt = 1000;
    const now = lastPostAt + WORKER_RESULT_TIMEOUT_MS - 1;
    expect(isWorkerBackpressureStale(true, now, lastPostAt)).toBe(false);
  });

  it('suelta el back-pressure cuando se vence el timeout (worker muerto/result perdido)', () => {
    const lastPostAt = 1000;
    const now = lastPostAt + WORKER_RESULT_TIMEOUT_MS + 1;
    expect(isWorkerBackpressureStale(true, now, lastPostAt)).toBe(true);
  });

  it('respeta un timeout custom', () => {
    expect(isWorkerBackpressureStale(true, 600, 0, 500)).toBe(true);
    expect(isWorkerBackpressureStale(true, 400, 0, 500)).toBe(false);
  });
});

const FILES: ModelFiles = {
  bundle: new Blob(['bundle']),
  wasmLoader: new Blob(['loader']),
  wasmBinary: new Blob(['wasm']),
  model: new Blob(['model']),
};

/** Only what `HandTracker` uses of a Worker. */
class FakeWorker extends EventTarget {
  readonly posted: MainToWorkerMessage[] = [];
  terminated = false;
  postMessage(message: MainToWorkerMessage) { this.posted.push(message); }
  terminate() { this.terminated = true; }
  answer(data: WorkerToMainMessage) { this.dispatchEvent(new MessageEvent('message', { data })); }
}

/**
 * The time to start the worker used to include the download. On a slow connection the
 * worker was given up with the files on their way, and the page went on downloading them
 * for the detection that freezes it on every frame.
 */
describe('HandTracker.init', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** A tracker whose download stays open until the test finishes it. */
  function setup(deps: Pick<HandTrackerDeps, 'workerInitTimeoutMs' | 'trackingConfidence'> = {}) {
    const workers: FakeWorker[] = [];
    const phases: DetectorProgress['phase'][] = [];
    let finish!: (files: ModelFiles) => void;
    let fail!: (reason: Error) => void;
    const download = vi.fn<typeof downloadModelFiles>(
      () => new Promise((resolve, reject) => { finish = resolve; fail = reject; }),
    );
    const startSync = vi.fn(async (_files: ModelFiles) => ({}) as HandLandmarker);
    const tracker = new HandTracker({
      createWorker: () => {
        const worker = new FakeWorker();
        workers.push(worker);
        return worker as unknown as Worker;
      },
      downloadFiles: download,
      createSyncLandmarker: startSync,
      ...deps,
    });
    return {
      tracker, workers, phases, download, startSync,
      init: () => tracker.init(({ phase }) => phases.push(phase)),
      finish: () => { finish(FILES); return vi.advanceTimersByTimeAsync(0); },
      fail: (reason: Error) => fail(reason),
    };
  }
  const minutes = (n: number) => vi.advanceTimersByTimeAsync(n * 60_000);

  it('a ten minute download still starts the worker, with its whole time', async () => {
    const { init, finish, workers, phases, startSync } = setup();
    const ready = init();
    await minutes(10);
    expect(workers).toHaveLength(0);
    expect(startSync).not.toHaveBeenCalled();

    await finish();
    expect(workers[0].posted).toEqual([{ type: 'init', files: FILES }]);
    await vi.advanceTimersByTimeAsync(WORKER_INIT_TIMEOUT_MS - 1);
    expect(workers[0].terminated).toBe(false);
    workers[0].answer({ type: 'ready' });
    await ready;
    expect(phases).toEqual(['starting', 'ready']);
    expect(startSync).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a worker that hangs leaves its place to the synchronous detection, with the same files', async () => {
    const { init, finish, workers, download, startSync } = setup();
    const ready = init();
    await finish();
    await vi.advanceTimersByTimeAsync(WORKER_INIT_TIMEOUT_MS);
    await ready;
    expect(workers[0].terminated).toBe(true);
    expect(startSync).toHaveBeenCalledWith(FILES, undefined);
    expect(download).toHaveBeenCalledTimes(1);
  });

  it('a page can give the worker more time before giving up on it', async () => {
    const { init, finish, workers } = setup({ workerInitTimeoutMs: WORKER_INIT_TIMEOUT_MS * 3 });
    const ready = init();
    await finish();
    await vi.advanceTimersByTimeAsync(WORKER_INIT_TIMEOUT_MS * 3 - 1);
    expect(workers[0].terminated).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await ready;
    expect(workers[0].terminated).toBe(true);
  });

  it('a page can ask to go on seeing the hands that are hard to see', async () => {
    const { init, finish, workers } = setup({ trackingConfidence: 0.3 });
    void init();
    await finish();
    expect(workers[0].posted).toEqual([{ type: 'init', files: FILES, trackingConfidence: 0.3 }]);
  });

  it('a worker whose script does not load does not wait for the limit', async () => {
    const { init, finish, workers, startSync } = setup();
    const ready = init();
    await finish();
    workers[0].dispatchEvent(new Event('error'));
    await ready; // without moving the clock
    expect(startSync).toHaveBeenCalledTimes(1);
  });

  it('a failed download is told as it is, and the next try downloads again', async () => {
    const { init, fail, finish, workers, download, startSync } = setup();
    const failed = expect(init()).rejects.toBeInstanceOf(DetectorDownloadError);
    fail(new DetectorDownloadError('no connection'));
    await failed;
    expect(workers).toHaveLength(0);
    expect(startSync).not.toHaveBeenCalled();

    const ready = init();
    await finish();
    workers[0].answer({ type: 'ready' });
    await ready;
    expect(download).toHaveBeenCalledTimes(2);
  });

  it('says that the detector did not start when the fallback fails too', async () => {
    const { init, finish, workers, startSync } = setup();
    startSync.mockRejectedValueOnce(new Error('no WebGL'));
    const failed = expect(init()).rejects.toBeInstanceOf(DetectorStartError);
    await finish();
    workers[0].answer({ type: 'error', message: 'no WebGL' });
    await failed;
  });

  it('disposing while it downloads cancels it and starts nothing', async () => {
    const { tracker, init, finish, workers, download } = setup();
    const failed = expect(init()).rejects.toThrow('disposed');
    tracker.dispose();
    expect(download.mock.calls[0][0].signal.aborted).toBe(true);
    await finish(); // even if the last byte had already arrived
    await failed;
    expect(workers).toHaveLength(0);
  });

  it('disposing while the worker starts stops it, without the fallback', async () => {
    const { tracker, init, finish, workers, startSync } = setup();
    const failed = expect(init()).rejects.toThrow('disposed');
    await finish();
    tracker.dispose();
    await failed;
    expect(workers[0].terminated).toBe(true);
    expect(startSync).not.toHaveBeenCalled();
  });

  /** The fallback cannot be cancelled while it starts: `arrive` finishes it after the fact. */
  function holdFallback(startSync: ReturnType<typeof setup>['startSync']) {
    const landmarker = { close: vi.fn() };
    let arrive!: () => Promise<unknown>;
    startSync.mockReturnValueOnce(new Promise((resolve) => {
      arrive = () => {
        resolve(landmarker as unknown as HandLandmarker);
        return vi.advanceTimersByTimeAsync(0);
      };
    }));
    return { landmarker, arrive };
  }

  it('disposing while the fallback starts closes it when it arrives, and is never ready', async () => {
    const { tracker, init, finish, workers, phases, startSync } = setup();
    const { landmarker, arrive } = holdFallback(startSync);
    const failed = expect(init()).rejects.toThrow('disposed');
    await finish();
    workers[0].answer({ type: 'error', message: 'no WebGL' });
    await vi.advanceTimersByTimeAsync(0);
    expect(startSync).toHaveBeenCalledTimes(1);
    tracker.dispose();
    await arrive();
    await failed;
    expect(landmarker.close).toHaveBeenCalledTimes(1);
    expect(phases).toEqual(['starting']);
  });

  it.each([[true, 1], [false, 0]])(
    'after losing the worker, the fallback is closed only if it was disposed (%s)',
    async (disposed, closed) => {
      const { tracker, init, finish, workers, startSync } = setup();
      const ready = init();
      await finish();
      workers[0].answer({ type: 'ready' });
      await ready;
      const { landmarker, arrive } = holdFallback(startSync);
      workers[0].dispatchEvent(new Event('error'));
      expect(startSync).toHaveBeenCalledTimes(1);
      if (disposed) tracker.dispose();
      await arrive();
      expect(landmarker.close).toHaveBeenCalledTimes(closed);
    },
  );
});
