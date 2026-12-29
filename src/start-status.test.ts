import { describe, it, expect } from 'vitest';
import {
  describeStart,
  DownloadMeter,
  IDLE_START,
  type DetectorProgress,
  type StartState,
} from './start-status';

const start = (state: Partial<StartState>) => describeStart({ ...IDLE_START, ...state }, 'en');

describe('describeStart', () => {
  it.each<[DetectorProgress, string, number | null]>([
    [{ phase: 'connecting' }, 'Connecting…', 0],
    [{ phase: 'downloading', receivedBytes: 1, totalBytes: 1000 }, 'Downloading the hand detector: 0 %', 0.001],
    // Rounded down: 99.9% is not finished.
    [{ phase: 'downloading', receivedBytes: 999, totalBytes: 1000 }, 'Downloading the hand detector: 99 %', 0.999],
    [{ phase: 'downloading', receivedBytes: 8_740_000, totalBytes: null }, 'Downloading the hand detector: 8.7 MB', null],
    [{ phase: 'starting' }, 'Warming up the model…', 1],
    [{ phase: 'ready' }, '✨ Ready — tap to start', null],
  ])('%j', (detector, text, fraction) => {
    expect(start({ detector })).toEqual({ text, fraction, isError: false });
  });

  it('says that nothing loads until someone wants to play', () => {
    expect(start({})).toEqual({ text: 'Nothing loads until you start.', fraction: null, isError: false });
  });

  it('asks for the camera only while it is being asked for, and keeps the bar moving', () => {
    const detector: DetectorProgress = { phase: 'downloading', receivedBytes: 300, totalBytes: 1000 };
    expect(start({ detector, openingCamera: true })).toMatchObject({ text: 'Requesting the camera…', fraction: 0.3 });
    expect(start({ detector, openingCamera: false }).text).toBe('Downloading the hand detector: 30 %');
  });

  it('a failure of the camera stays on screen even if the download goes on, or fails', () => {
    const detector: DetectorProgress = { phase: 'downloading', receivedBytes: 300, totalBytes: 1000 };
    const denied = { text: 'Camera permission denied. Allow access and reload.', fraction: null, isError: true };
    expect(start({ detector, cameraFailure: 'statusErrPermission' })).toEqual(denied);
    expect(start({ cameraFailure: 'statusErrPermission', detectorFailure: 'statusErrModel' })).toEqual(denied);
  });

  it('says it with other words when the detector is another one, and the rest stays the same', () => {
    const instead = { statusDownload: 'Downloading the face detector', statusErrDetector: 'No face detector' };
    const say = (state: Partial<StartState>) => describeStart({ ...IDLE_START, ...state }, 'en', instead).text;
    expect(say({ detector: { phase: 'downloading', receivedBytes: 1, totalBytes: 2 } })).toBe('Downloading the face detector: 50 %');
    expect(say({ detectorFailure: 'statusErrDetector' })).toBe('No face detector');
    expect(say({ detector: { phase: 'starting' } })).toBe('Warming up the model…');
  });

  it('tells a failure of the detector', () => {
    expect(start({ detectorFailure: 'statusErrDetector' })).toMatchObject({ isError: true, fraction: null });
  });

  it('writes the megabytes the way each language does', () => {
    const detector: DetectorProgress = { phase: 'downloading', receivedBytes: 8_740_000, totalBytes: null };
    expect(describeStart({ ...IDLE_START, detector }, 'es').text).toBe('Descargando el detector de manos: 8,7 MB');
  });
});

describe('DownloadMeter', () => {
  it('adds up the files', () => {
    const meter = new DownloadMeter([100, 300]);
    expect(meter.add(50)).toEqual({ phase: 'downloading', receivedBytes: 50, totalBytes: 400 });
    expect(meter.add(350)).toEqual({ phase: 'downloading', receivedBytes: 400, totalBytes: 400 });
  });

  it('has no total as soon as one size is not known', () => {
    expect(new DownloadMeter([100, undefined, 300]).add(10)).toMatchObject({ totalBytes: null });
  });

  it('drops the total when more bytes arrive than expected', () => {
    const meter = new DownloadMeter([100]);
    expect(meter.add(100)).toMatchObject({ totalBytes: 100 });
    expect(meter.add(1)).toMatchObject({ receivedBytes: 101, totalBytes: null });
  });
});
