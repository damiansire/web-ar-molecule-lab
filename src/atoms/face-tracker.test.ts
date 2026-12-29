import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WORKER_RESULT_TIMEOUT_MS } from '../hands';
import type { ModelFiles } from '../model-files';
import { FaceTracker, FORGETS_FACE_MS, LONGEST_SILENCE_MS, TAKES_OVER_MS } from './face-tracker';
import type { Face, FromFaceWorker, Look, ToFaceWorker } from './face-worker-protocol';

const LIMIT_MS = 5000;
const LOOK_MS = 50;
const FILES = {} as ModelFiles;
/** Twice as wide as high: a square is half of its width. */
const CAMERA = { videoWidth: 1000, videoHeight: 500 };

/** A face with its eyes around x, and `size` from ear to ear, both in widths of the camera. */
function face(x: number, size = 0.1): Face {
  const at = (side: number, down = 0) => ({ x: x + side * size, y: 0.5 + down * size * 2 });
  return [at(-0.25), at(0.25), at(0, 0.2), at(0, 0.45), at(-0.5), at(0.5)];
}

/** As the real one: it answers in order, and only about the part of the camera of each frame. */
class FakeWorker extends EventTarget {
  posted: ToFaceWorker['type'][] = [];
  looks: Look[] = [];
  terminated = false;
  postMessage(message: ToFaceWorker) {
    this.posted.push(message.type);
    if (message.type === 'frame') this.looks.push({ timestamp: message.timestamp, strip: message.strip });
  }
  terminate() { this.terminated = true; }
  say(data: FromFaceWorker) { this.dispatchEvent(new MessageEvent('message', { data })); }

  /** Answers the first frame that has no answer yet, with these faces in front of the camera. */
  see(...faces: Face[]) {
    const look = this.looks.shift();
    if (!look) throw new Error('It has no frame to look at');
    const { left, width } = look.strip;
    const inside = faces.filter((each) => each.slice(0, 4).every(({ x }) => x >= left && x <= left + width));
    this.say({ type: 'result', look, faces: inside.map((each) => each.map(({ x, y }) => ({ x: (x - left) / width, y }))) });
  }
}

let workers: FakeWorker[];
let tracker: FaceTracker;
let nowMs: number;
let video: { currentTime: number; videoWidth: number; videoHeight: number };
const onLost = vi.fn();

const look = (afterMs = LOOK_MS) => {
  nowMs += afterMs;
  video.currentTime += afterMs / 1000;
  tracker.pump(video as HTMLVideoElement, nowMs);
};
/** Looks for this long at the same faces. */
const watch = (worker: FakeWorker, ms: number, ...faces: Face[]) => {
  for (let passed = 0; passed < ms; passed += LOOK_MS) {
    look();
    worker.see(...faces);
  }
};
const start = async () => {
  const ready = tracker.init(() => {});
  await vi.advanceTimersByTimeAsync(0);
  return { ready, worker: workers.at(-1)! };
};
const started = async () => {
  const { ready, worker } = await start();
  worker.say({ type: 'ready' });
  await ready;
  return worker;
};
/** Where the face that it follows is. */
const seenAt = () => tracker.face && (tracker.face[0].x + tracker.face[1].x) / 2;

beforeEach(() => {
  vi.useFakeTimers();
  workers = [];
  // With decimals, as the clock of the page.
  nowMs = 1000.75;
  video = { currentTime: 0, ...CAMERA };
  tracker = new FaceTracker(LIMIT_MS, onLost, {
    createWorker: () => {
      workers.push(new FakeWorker());
      return workers.at(-1) as unknown as Worker;
    },
    downloadFiles: async () => FILES,
    grab: ({ videoWidth }) => (videoWidth ? ({}) as ImageBitmap : null),
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  onLost.mockClear();
});

describe('looking for a face', () => {
  it('sends one frame at a time, and goes on if an answer never comes', async () => {
    const worker = await started();
    look();
    look();
    expect(worker.posted).toEqual(['init', 'frame']);
    worker.see();
    expect(tracker.resultCount).toBe(1);
    look();
    look(WORKER_RESULT_TIMEOUT_MS);
    expect(worker.posted).toEqual(['init', 'frame', 'frame', 'frame']);
  });

  it.each([0.1, 0.3, 0.5, 0.7, 0.9])('finds one at %d, and says where it is in the whole camera', async (x) => {
    const worker = await started();
    watch(worker, LOOK_MS * 3, face(x));
    expect(seenAt()).toBeCloseTo(x);
    watch(worker, 500, face(x));
    expect(seenAt()).toBeCloseTo(x);
  });

  it('with several frames on their way, a face that is still is still', async () => {
    const worker = await started();
    // The first answer takes so long that others are sent without it, and from then on they queue up.
    look();
    look(WORKER_RESULT_TIMEOUT_MS);
    look(WORKER_RESULT_TIMEOUT_MS);
    for (let i = 0; i < 20; i++) {
      worker.see(face(0.65));
      if (tracker.face) expect(seenAt()).toBeCloseTo(0.65);
      look();
    }
    expect(seenAt()).toBeCloseTo(0.65);
    // And the queue is gone.
    expect(worker.looks).toHaveLength(1);
  });
});

describe('following somebody', () => {
  it('an answer that comes late is still about somebody who is there', async () => {
    const worker = await started();
    look();
    look(FORGETS_FACE_MS + 300);
    worker.see(face(0.4));
    look();
    look();
    // It looks around the face, and not all over again.
    expect(worker.looks.at(-1)?.strip.left).toBeCloseTo(0.15);
  });

  it('starts with who is closest, and does not change to who comes in at the same distance', async () => {
    const worker = await started();
    watch(worker, LOOK_MS, face(0.4, 0.05), face(0.6, 0.1));
    expect(seenAt()).toBeCloseTo(0.6);
    watch(worker, TAKES_OVER_MS * 2, face(0.4, 0.13), face(0.6, 0.1));
    expect(seenAt()).toBeCloseTo(0.6);
  });

  it('keeps up with a head that moves fast', async () => {
    const worker = await started();
    for (let x = 0.3; x < 0.7; x += 0.06) watch(worker, LOOK_MS, face(x));
    expect(seenAt()).toBeCloseTo(0.66);
  });

  it('who is shoulder to shoulder does not get it when the other one is covered for a moment', async () => {
    const worker = await started();
    watch(worker, LOOK_MS, face(0.5));
    watch(worker, FORGETS_FACE_MS - LOOK_MS * 2, face(0.66));
    expect(tracker.face).toBeNull();
    watch(worker, LOOK_MS, face(0.5), face(0.66));
    expect(seenAt()).toBeCloseTo(0.5);
  });

  it.each([0.04, 0.96])('who leaves by the side is not there any more, also with an ear out of the camera (%d)', async (x) => {
    const worker = await started();
    // The detector guesses where the ear is, a bit out of the image.
    watch(worker, LOOK_MS * 4, face(x));
    expect(seenAt()).toBeCloseTo(x);
    watch(worker, LOOK_MS);
    expect(tracker.face).toBeNull();
  });

  it('follows somebody else when the one who was playing is gone', async () => {
    const worker = await started();
    watch(worker, LOOK_MS, face(0.5));
    watch(worker, FORGETS_FACE_MS + LOOK_MS * 5, face(0.7));
    expect(seenAt()).toBeCloseTo(0.7);
  });

  it('who comes back takes it from a small face on the wall', async () => {
    const worker = await started();
    watch(worker, LOOK_MS, face(0.7, 0.04));
    watch(worker, TAKES_OVER_MS - LOOK_MS * 2, face(0.7, 0.04), face(0.5, 0.12));
    expect(seenAt()).toBeCloseTo(0.7);
    watch(worker, 1000, face(0.7, 0.04), face(0.5, 0.12));
    expect(seenAt()).toBeCloseTo(0.5);
  });

  it.each([0.15, 0.85])('also from the other end of the camera, and the small one is not lost meanwhile (%d)', async (x) => {
    const worker = await started();
    watch(worker, LOOK_MS * 4, face(1 - x, 0.04));
    for (let i = 0; i < 40; i++) {
      watch(worker, LOOK_MS, face(1 - x, 0.04));
      expect(seenAt()).toBeCloseTo(1 - x);
    }
    watch(worker, TAKES_OVER_MS + 1200, face(1 - x, 0.04), face(x, 0.12));
    expect(seenAt()).toBeCloseTo(x);
  });

  it('starting over is starting with the biggest one', async () => {
    const worker = await started();
    watch(worker, LOOK_MS, face(0.6, 0.09));
    watch(worker, LOOK_MS, face(0.6, 0.09), face(0.4, 0.1));
    tracker.forget();
    watch(worker, LOOK_MS * 3, face(0.6, 0.09), face(0.4, 0.1));
    expect(seenAt()).toBeCloseTo(0.4);
  });
});

describe('starting over with a frame on its way', () => {
  it('does not go back to who was there because of an answer about before', async () => {
    const worker = await started();
    watch(worker, LOOK_MS, face(0.7, 0.09));
    look();
    tracker.forget();
    // Of the strip around the first one, where the second one is not seen.
    worker.see(face(0.7, 0.09), face(0.35, 0.1));
    expect(tracker.face).toBeNull();
    look();
    worker.see(face(0.7, 0.09), face(0.35, 0.1));
    expect(seenAt()).toBeCloseTo(0.35);
  });
});

describe('starting and stopping', () => {
  it.each([
    ['says that it cannot', (worker: FakeWorker) => worker.say({ type: 'error', message: 'no WebGL' })],
    ['hangs', () => vi.advanceTimersByTime(LIMIT_MS)],
  ])('a worker that %s is stopped, and the next try starts another one', async (_, break_) => {
    const { ready, worker } = await start();
    const failed = expect(ready).rejects.toThrow('did not start');
    break_(worker);
    await failed;
    expect(worker.terminated).toBe(true);
    expect((await started()).terminated).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    expect(onLost).not.toHaveBeenCalled();
  });

  it('starting again stops the worker that there was', async () => {
    const first = await started();
    await started();
    expect(first.terminated).toBe(true);
  });

  it.each([
    ['breaks', (worker: FakeWorker) => worker.dispatchEvent(new Event('error'))],
    ['cannot read the frames', (worker: FakeWorker) => worker.say({ type: 'error', message: 'context lost' })],
    ['does not answer any more', () => {
      for (let passed = 0; passed <= LONGEST_SILENCE_MS + WORKER_RESULT_TIMEOUT_MS; passed += WORKER_RESULT_TIMEOUT_MS) look(WORKER_RESULT_TIMEOUT_MS);
    }],
  ])('says so if while playing it %s', async (_, break_) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const worker = await started();
    watch(worker, LOOK_MS, face(0.5));
    break_(worker);
    expect(onLost).toHaveBeenCalledOnce();
    expect(worker.terminated).toBe(true);
    expect(tracker.face).toBeNull();
  });

  it('a camera that gives no image for a while is not a silence, and does not lose the face', async () => {
    const worker = await started();
    look();
    // The answer comes when the video has no size: the camera is changing it.
    Object.assign(video, { videoWidth: 0, videoHeight: 0 });
    look(WORKER_RESULT_TIMEOUT_MS);
    worker.see(face(0.5));
    expect(seenAt()).toBeCloseTo(0.5);
    for (let passed = 0; passed <= LONGEST_SILENCE_MS * 2; passed += 1000) look(1000);
    expect(onLost).not.toHaveBeenCalled();
    Object.assign(video, CAMERA);
    look();
    worker.see(face(0.5));
    expect(seenAt()).toBeCloseTo(0.5);
  });

  it('a pause with a frame on its way is not a silence either', async () => {
    const worker = await started();
    look();
    // The computer slept, and the page wakes up before the answer arrives.
    look(LONGEST_SILENCE_MS * 2);
    worker.see(face(0.5));
    expect(onLost).not.toHaveBeenCalled();
    expect(seenAt()).toBeCloseTo(0.5);
  });

  it('what happens to a worker that was stopped does not matter', async () => {
    const first = await started();
    await started();
    first.dispatchEvent(new Event('error'));
    first.say({ type: 'error', message: 'late' });
    expect(onLost).not.toHaveBeenCalled();
    expect(workers.at(-1)?.terminated).toBe(false);
  });

  it('a pause is not a silence', async () => {
    const worker = await started();
    watch(worker, LOOK_MS, face(0.5));
    // Another tab for a while: nobody asked for anything.
    look(LONGEST_SILENCE_MS * 2);
    worker.see(face(0.5));
    look();
    expect(onLost).not.toHaveBeenCalled();
  });

  it('disposing while it downloads starts nothing, and while it starts stops it', async () => {
    const downloading = expect(tracker.init(() => {})).rejects.toThrow();
    tracker.dispose();
    await downloading;
    expect(workers).toHaveLength(0);
    const { ready, worker } = await start();
    const failed = expect(ready).rejects.toThrow();
    tracker.dispose();
    await failed;
    expect(worker.terminated).toBe(true);
  });
});
