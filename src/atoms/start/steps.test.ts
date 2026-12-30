import { describe, expect, it } from 'vitest';
import { IDLE_START, type StartState } from '../../start-status';
import { after, isWatching, waitOf, type Move, type Step } from './steps';

const CHOOSING: Step = { at: 'choosing' };
const BACK: Move = { type: 'back' };

/** Where all those moves lead, one after the other. */
function follow(moves: readonly Move[], canHear = true, from = CHOOSING): Step {
  return moves.reduce((step, move) => after(step, move, canHear), from);
}

describe('the steps of the start', () => {
  it('with the camera it asks for the language, and then waits until it can play', () => {
    const language = follow([{ type: 'choose', way: 'head' }]);
    expect(language).toEqual({ at: 'language', way: 'head' });
    const waiting = follow([{ type: 'agree' }], true, language);
    expect(waiting).toEqual({ at: 'waiting', way: 'head' });
    expect(follow([{ type: 'ready' }], true, waiting)).toEqual({ at: 'playing', way: 'head' });
  });

  it('a browser that does not understand speech is not asked for a language', () => {
    const step = follow([{ type: 'choose', way: 'hand' }], false);
    expect(step).toEqual({ at: 'voiceless', way: 'hand' });
    expect(follow([{ type: 'agree' }], false, step)).toEqual({ at: 'waiting', way: 'hand' });
  });

  it('as the last time, it goes straight to what is left', () => {
    expect(follow([{ type: 'goOn', way: 'head' }])).toEqual({ at: 'waiting', way: 'head' });
    expect(follow([{ type: 'goOn', way: 'mouse' }])).toEqual({ at: 'playing', way: 'mouse' });
  });

  it('the mouse plays at once from any step, and back is always the first one', () => {
    const steps: Step[] = [
      CHOOSING, { at: 'language', way: 'hand' }, { at: 'voiceless', way: 'hand' }, { at: 'waiting', way: 'hand' },
      { at: 'failed', way: 'hand', why: 'statusErrPermission' },
    ];
    for (const step of steps) {
      expect(after(step, { type: 'choose', way: 'mouse' }, true)).toEqual({ at: 'playing', way: 'mouse' });
      expect(after(step, BACK, true)).toEqual(CHOOSING);
    }
  });

  it('a failure says why, and trying again waits again', () => {
    const failed = follow([{ type: 'fail', why: 'statusErrNoCamera' }], true, { at: 'waiting', way: 'head' });
    expect(failed).toEqual({ at: 'failed', way: 'head', why: 'statusErrNoCamera' });
    expect(follow([{ type: 'retry' }], true, failed)).toEqual({ at: 'waiting', way: 'head' });
  });

  it('what arrives late changes nothing', () => {
    expect(follow([{ type: 'fail', why: 'statusErr' }])).toBe(CHOOSING);
    expect(follow([{ type: 'ready' }])).toBe(CHOOSING);
    const playing: Step = { at: 'playing', way: 'mouse' };
    expect(follow([{ type: 'ready' }, BACK, { type: 'choose', way: 'hand' }], true, playing)).toBe(playing);
  });

  it('without 3D there is nothing to choose', () => {
    const undrawable: Step = { at: 'undrawable' };
    expect(follow([{ type: 'choose', way: 'mouse' }, { type: 'goOn', way: 'hand' }], true, undrawable)).toBe(undrawable);
  });

  it('knows when the camera and the detector have to be off', () => {
    expect(isWatching({ at: 'waiting', way: 'hand' })).toBe(true);
    expect(isWatching({ at: 'playing', way: 'head' })).toBe(true);
    expect(isWatching({ at: 'playing', way: 'mouse' })).toBe(false);
    expect(isWatching({ at: 'language', way: 'hand' })).toBe(false);
  });
});

describe('what is being waited for', () => {
  const opening: StartState = { ...IDLE_START, openingCamera: true };
  const downloading = { phase: 'downloading', receivedBytes: 420, totalBytes: 1000 } as const;

  it('is the answer of the person, also while the download goes on', () => {
    expect(waitOf({ ...opening, detector: downloading }, false, false)).toEqual({ for: 'permission' });
    expect(waitOf(opening, false, false)).toEqual({ for: 'permission' });
  });

  it('is not the permission when the browser has nothing to ask', () => {
    expect(waitOf({ ...opening, detector: downloading }, true, false)).toMatchObject({ for: 'download', share: 0.42 });
  });

  it('is the download with its size or without it, and then the detector', () => {
    const connecting: StartState = { ...IDLE_START, detector: { phase: 'connecting' } };
    expect(waitOf(connecting, true, false)).toMatchObject({ for: 'download', share: 0 });
    expect(waitOf({ ...IDLE_START, detector: { ...downloading, totalBytes: null } }, true, false))
      .toEqual({ for: 'download', share: null, bytes: 420 });
    expect(waitOf({ ...IDLE_START, detector: { phase: 'starting' } }, true, false)).toEqual({ for: 'start', isSlow: false });
    expect(waitOf({ ...opening, detector: { phase: 'ready' } }, true, false)).toEqual({ for: 'start', isSlow: false });
  });
});
