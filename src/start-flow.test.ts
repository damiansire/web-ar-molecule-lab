import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { DetectorDownloadError } from './media-errors';
import { StartFlow } from './start-flow';
import { describeStart, type DetectorProgress } from './start-status';

const DOWNLOAD_FAILED = "Couldn't download the hand detector. Check your connection and try again.";
const CAMERA_DENIED = 'Camera permission denied. Allow access and reload.';

/** A promise that the test finishes when it wants. */
function pending() {
  let finish!: () => void;
  let fail!: (reason: unknown) => void;
  const promise = new Promise<void>((resolve, reject) => { finish = resolve; fail = reject; });
  return { promise, finish, fail };
}

/** Lets everything that is already decided happen. */
const settle = () => new Promise((resolve) => setTimeout(resolve));

function setup() {
  const downloads: (ReturnType<typeof pending> & { progress: (progress: DetectorProgress) => void })[] = [];
  const camera = pending();
  const play = vi.fn();
  const flow = new StartFlow((progress) => {
    const download = { ...pending(), progress };
    downloads.push(download);
    progress({ phase: 'connecting' });
    return download.promise;
  }, () => {});
  return {
    flow, downloads, camera, play,
    press: () => flow.start(() => camera.promise, play),
    screen: () => describeStart(flow.state, 'en'),
  };
}
const noConnection = () => new DetectorDownloadError('no connection');
const denied = () => new DOMException('denied', 'NotAllowedError');

describe('StartFlow', () => {
  beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); });
  afterEach(() => { vi.restoreAllMocks(); });

  it('plays when the camera and the detector are ready, with one download', async () => {
    const { flow, downloads, camera, play, press, screen } = setup();
    void flow.preloadDetector(); // on hover
    const started = press();
    expect(screen().text).toBe('Requesting the camera…');
    camera.finish();
    await settle();
    expect(screen().text).toBe('Connecting…');
    expect(play).not.toHaveBeenCalled();
    downloads[0].finish();
    expect(await started).toBe(true);
    expect(play).toHaveBeenCalledTimes(1);
    expect(downloads).toHaveLength(1);
  });

  it('a second download is seen, not the error of the first one', async () => {
    const { flow, downloads, camera, press, screen } = setup();
    void flow.preloadDetector().catch(() => {});
    void press();
    downloads[0].fail(noConnection());
    await settle();
    expect(screen()).toMatchObject({ text: DOWNLOAD_FAILED, isError: true });

    camera.finish();
    await settle();
    expect(downloads).toHaveLength(2);
    downloads[1].progress({ phase: 'downloading', receivedBytes: 300, totalBytes: 1000 });
    expect(screen()).toEqual({ text: 'Downloading the hand detector: 30 %', isError: false, fraction: 0.3 });
  });

  it('so is one that starts without pressing the button (the notice was declined)', async () => {
    const { flow, downloads, screen } = setup();
    flow.preloadDetector().catch(() => {});
    downloads[0].fail(noConnection());
    await settle();
    void flow.preloadDetector();
    expect(screen()).toEqual({ text: 'Connecting…', isError: false, fraction: 0 });
  });

  it('pressing after a failed download downloads again without waiting for the camera', async () => {
    const { flow, downloads, press, screen } = setup();
    flow.preloadDetector().catch(() => {});
    downloads[0].fail(noConnection());
    await settle();
    void press();
    expect(downloads).toHaveLength(2);
    expect(screen()).toMatchObject({ text: 'Requesting the camera…', isError: false });
  });

  it('a denied camera is still what the screen says when the download fails later', async () => {
    const { downloads, camera, play, press, screen } = setup();
    const started = press();
    camera.fail(denied());
    expect(await started).toBe(false);
    expect(screen()).toMatchObject({ text: CAMERA_DENIED, isError: true });
    downloads[0].fail(noConnection());
    await settle();
    expect(screen()).toMatchObject({ text: CAMERA_DENIED, isError: true });
    expect(play).not.toHaveBeenCalled();
  });

  it('pressing again takes the error of the camera off the screen', async () => {
    const { flow, camera, press, screen } = setup();
    const started = press();
    camera.fail(denied());
    await started;
    void flow.start(() => new Promise(() => {}), () => {});
    expect(screen()).toMatchObject({ text: 'Requesting the camera…', isError: false });
  });

  it('does not play when the detector fails, and says so', async () => {
    const { downloads, camera, play, press, screen } = setup();
    const started = press();
    camera.finish();
    await settle();
    downloads[0].fail(noConnection());
    expect(await started).toBe(false);
    expect(play).not.toHaveBeenCalled();
    expect(screen()).toMatchObject({ text: DOWNLOAD_FAILED, isError: true });
  });
});
