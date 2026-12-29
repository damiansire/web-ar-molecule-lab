import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Camera, FIRST_IMAGE_LIMIT_MS } from './camera';

class FakeTrack extends EventTarget {
  live = true;
  stop() { this.live = false; }
}

let track: FakeTrack;
let answer: { allow: () => void; deny: () => void };
let video: { srcObject: unknown; play: () => Promise<void> };
let camera: Camera;
const onLost = vi.fn();

beforeEach(() => {
  track = new FakeTrack();
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
  vi.stubGlobal('navigator', {
    mediaDevices: {
      getUserMedia: () => new Promise((resolve, reject) => {
        answer = { allow: () => resolve(stream), deny: () => reject(new Error('denied')) };
      }),
    },
  });
  video = { srcObject: null, play: async () => {} };
  camera = new Camera(video as unknown as HTMLVideoElement, onLost);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  onLost.mockClear();
});

describe('Camera', () => {
  it('is not left on when it was closed while the browser was asking', async () => {
    const opening = camera.open(false);
    camera.close();
    answer.allow();
    await expect(opening).rejects.toThrow('closed');
    expect(track.live).toBe(false);
    expect(video.srcObject).toBeNull();
  });

  it('can be opened after a refusal', async () => {
    const refused = camera.open(false);
    answer.deny();
    await expect(refused).rejects.toThrow('denied');
    camera.close();
    const opening = camera.open(false);
    answer.allow();
    await opening;
    expect(track.live).toBe(true);
  });

  it('asks for the microphone in the same question, and does not keep it open', async () => {
    const microphone = new FakeTrack();
    const removed: unknown[] = [];
    const asked: MediaStreamConstraints[] = [];
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async (wanted: MediaStreamConstraints) => {
      asked.push(wanted);
      return {
        getTracks: () => [track], getVideoTracks: () => [track], getAudioTracks: () => [microphone],
        removeTrack: (each: unknown) => removed.push(each),
      };
    } } });
    await camera.open(true);
    expect(asked).toHaveLength(1);
    expect(asked[0].audio).toBe(true);
    expect(microphone.live).toBe(false);
    expect(removed).toEqual([microphone]);
    expect(track.live).toBe(true);
  });

  it('without a microphone the camera is enough', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async ({ audio }: MediaStreamConstraints) => {
      if (audio) throw new Error('no microphone');
      return stream;
    } } });
    await camera.open(true);
    expect(video.srcObject).toBe(stream);
  });

  it('closed while the browser was asking, it does not ask again without the microphone', async () => {
    const getUserMedia = vi.spyOn(navigator.mediaDevices, 'getUserMedia');
    const opening = camera.open(true);
    camera.close();
    answer.deny();
    await expect(opening).rejects.toThrow('denied');
    expect(getUserMedia).toHaveBeenCalledOnce();
  });

  it('does not wait for ever for a camera that gives no image', async () => {
    vi.useFakeTimers();
    video.play = () => new Promise(() => {});
    const opening = expect(camera.open(false)).rejects.toThrow('no image');
    answer.allow();
    await vi.advanceTimersByTimeAsync(FIRST_IMAGE_LIMIT_MS);
    await opening;
    vi.useRealTimers();
  });

  it('says so when it stops on its own', async () => {
    const opening = camera.open(false);
    answer.allow();
    await opening;
    track.dispatchEvent(new Event('ended'));
    expect(onLost).toHaveBeenCalledOnce();
    expect(video.srcObject).toBeNull();
  });
});
