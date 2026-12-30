import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DetectorProgress } from '../../start-status';
import { Watch } from '../watch';
import { lastTime } from './last-time';
import type { Presses, Shown } from './screen';
import { DOUBLE_TAP_MS, SLOW_START_MS, Start } from './start';

const noFinder = { forgetLost: () => {}, pick: () => null };

/** The real start with a camera, a detector and a screen that are not. */
function open({ canHear = true, saved = {} }: { canHear?: boolean; saved?: Record<string, string> } = {}) {
  const storage = new Map(Object.entries(saved));
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, value),
  });
  const page = new EventTarget();
  vi.stubGlobal('document', page);
  const camera = { isLive: true, open: vi.fn(async () => {}), close: vi.fn() };
  const detector = {
    resultCount: 0,
    init: vi.fn(async (onProgress: (progress: DetectorProgress) => void) => onProgress({ phase: 'starting' })),
    pump: vi.fn(() => { detector.resultCount++; }),
    dispose: vi.fn(),
  };
  const sight = { detector, finder: noFinder, update: () => {}, forget: () => {} };
  const onPlay = vi.fn();
  const screen: { presses: Presses | null; shown: Shown | null } = { presses: null, shown: null };
  const start: Start = new Start(
    { camera, video: {} as HTMLVideoElement, watch: new Watch({ hand: sight, head: sight }, 'hand'), canDraw: true, canHear },
    { onLang: (lang) => start.paint(lang), onPress: () => {}, onPlay },
    'es',
    (presses) => {
      screen.presses = presses;
      return { paint: (shown) => { screen.shown = shown; }, leave: () => {} };
    },
  );
  start.paint('es');
  const { presses } = screen;
  if (!presses) throw new Error('The start did not create its screen');
  /** With the focus nowhere, as after a press on the background: only the page hears it. */
  const pressEscape = () => page.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }));
  return { start, camera, detector, onPlay, presses, pressEscape, shown: () => screen.shown };
}

/** Longer than a double tap. */
const settle = () => vi.advanceTimersByTimeAsync(DOUBLE_TAP_MS + 100);

describe('Start', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Here there is no browser to say if it is going to ask for the camera.
    vi.spyOn(console, 'info').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('whoever corrects the language inside the game finds it corrected the next time', async () => {
    const { start, presses, onPlay } = open();
    presses.choose('hand');
    await settle();
    presses.speak('es');
    await settle();
    expect(onPlay).toHaveBeenCalledExactlyOnceWith('hand');
    start.paint('en');
    expect(lastTime(true, 'en')).toEqual({ way: 'hand', speaks: 'en' });
  });

  it('reading the page in another language before playing says nothing about what they speak', () => {
    const { start } = open({ saved: { 'atoms:play-with': 'hand', 'atoms:speaks': 'es' } });
    start.paint('en');
    expect(lastTime(true, 'en')).toEqual({ way: 'hand', speaks: 'es' });
  });

  it('the second tap of a double one does not choose a language', async () => {
    const { presses, camera, shown } = open();
    presses.choose('head');
    await vi.advanceTimersByTimeAsync(250);
    presses.speak('en');
    expect(shown()?.step).toEqual({ at: 'language', way: 'head' });
    expect(shown()?.lang).toBe('es');
    expect(camera.open).not.toHaveBeenCalled();
    await settle();
    presses.speak('en');
    expect(camera.open).toHaveBeenCalledOnce();
  });

  it('nor accepts to go on without voice', async () => {
    const { presses, camera } = open({ canHear: false });
    presses.choose('hand');
    presses.agreeWithoutVoice();
    expect(camera.open).not.toHaveBeenCalled();
    await settle();
    presses.agreeWithoutVoice();
    expect(camera.open).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('says that it is slow when it takes long to start, and not the next time', async () => {
    const { presses, detector, shown } = open();
    detector.pump.mockImplementation(() => {});
    presses.choose('hand');
    await settle();
    presses.speak('es');
    await vi.advanceTimersByTimeAsync(SLOW_START_MS - 500);
    expect(shown()?.wait).toEqual({ for: 'start', isSlow: false });
    await vi.advanceTimersByTimeAsync(1000);
    expect(shown()?.wait).toEqual({ for: 'start', isSlow: true });

    presses.back();
    presses.choose('hand');
    await settle();
    presses.speak('es');
    await vi.advanceTimersByTimeAsync(1000);
    expect(shown()?.wait).toEqual({ for: 'start', isSlow: false });
  });

  it('Escape goes back wherever the focus is', async () => {
    const { presses, pressEscape, camera, detector, shown } = open();
    detector.pump.mockImplementation(() => {});
    presses.choose('hand');
    pressEscape();
    expect(shown()?.step).toEqual({ at: 'choosing' });
    presses.choose('head');
    await settle();
    presses.speak('es');
    await settle();
    expect(shown()?.step.at).toBe('waiting');
    pressEscape();
    expect(shown()?.step).toEqual({ at: 'choosing' });
    expect(camera.close).toHaveBeenCalledOnce();
  });

  it('Escape does nothing once they are playing', async () => {
    const { presses, pressEscape, camera, detector, onPlay } = open();
    presses.choose('hand');
    await settle();
    presses.speak('es');
    await settle();
    expect(onPlay).toHaveBeenCalledOnce();
    pressEscape();
    await settle();
    expect(camera.close).not.toHaveBeenCalled();
    expect(detector.dispose).not.toHaveBeenCalled();
    expect(onPlay).toHaveBeenCalledOnce();
  });

  it('the mouse, or going back, turns off what was getting ready', async () => {
    for (const leave of ['back', 'mouse'] as const) {
      const { presses, camera, detector, onPlay } = open();
      detector.pump.mockImplementation(() => {});
      presses.choose('hand');
      await settle();
      presses.speak('es');
      await settle();
      expect(camera.close).not.toHaveBeenCalled();
      if (leave === 'back') presses.back();
      else presses.choose('mouse');
      expect(camera.close).toHaveBeenCalledOnce();
      expect(detector.dispose).toHaveBeenCalledOnce();
      await vi.advanceTimersByTimeAsync(20_000);
      expect(onPlay.mock.calls).toEqual(leave === 'back' ? [] : [['mouse']]);
    }
  });
});
