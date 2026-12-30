/**
 * The start screen as steps, without a screen: one question at a time, and what comes after each
 * thing that the person or the browser does.
 */
import type { StartFailureKey } from '../../media-errors';
import type { StartState } from '../../start-status';
import { PLAY_WITH, type PlayWith } from '../place';

/** With the camera, or without it. */
export const WAYS = [...PLAY_WITH, 'mouse'] as const;
export type Way = (typeof WAYS)[number];

export type Step =
  | { readonly at: 'choosing' }
  /** In which language: the browser only understands the one that it expects. */
  | { readonly at: 'language'; readonly way: PlayWith }
  /** Instead of the language, in a browser that does not understand speech. */
  | { readonly at: 'voiceless'; readonly way: PlayWith }
  | { readonly at: 'waiting'; readonly way: PlayWith }
  | { readonly at: 'failed'; readonly way: PlayWith; readonly why: StartFailureKey }
  | { readonly at: 'playing'; readonly way: Way }
  /** This browser cannot draw in 3D: there is nothing to choose. */
  | { readonly at: 'undrawable' };

export type Move =
  | { readonly type: 'choose'; readonly way: Way }
  /** With everything as the last time. */
  | { readonly type: 'goOn'; readonly way: Way }
  /** They said in which language, or that they will press the atoms. */
  | { readonly type: 'agree' }
  | { readonly type: 'retry' }
  | { readonly type: 'back' }
  | { readonly type: 'fail'; readonly why: StartFailureKey }
  | { readonly type: 'ready' };

/** The same step if that does not mean anything in it: a failure can arrive after they went back. */
export function after(step: Step, move: Move, canHear: boolean): Step {
  // The mouse needs nothing, so it is a way out of everything.
  if (move.type === 'choose' && move.way === 'mouse' && step.at !== 'undrawable' && step.at !== 'playing') {
    return { at: 'playing', way: 'mouse' };
  }
  switch (step.at) {
    case 'choosing':
      if (move.type === 'goOn') {
        return move.way === 'mouse' ? { at: 'playing', way: 'mouse' } : { at: 'waiting', way: move.way };
      }
      if (move.type !== 'choose' || move.way === 'mouse') return step;
      return { at: canHear ? 'language' : 'voiceless', way: move.way };
    case 'language':
    case 'voiceless':
      if (move.type === 'agree') return { at: 'waiting', way: step.way };
      return move.type === 'back' ? { at: 'choosing' } : step;
    case 'waiting':
      if (move.type === 'ready') return { at: 'playing', way: step.way };
      if (move.type === 'fail') return { at: 'failed', way: step.way, why: move.why };
      return move.type === 'back' ? { at: 'choosing' } : step;
    case 'failed':
      if (move.type === 'retry') return { at: 'waiting', way: step.way };
      return move.type === 'back' ? { at: 'choosing' } : step;
    case 'playing':
    case 'undrawable':
      return step;
    default: {
      const unhandled: never = step;
      throw new Error(`A step with nothing after it: ${JSON.stringify(unhandled)}`);
    }
  }
}

/** Whether the camera and the detector are on, or on their way. */
export function isWatching(step: Step): boolean {
  return step.at === 'waiting' || step.at === 'failed' || (step.at === 'playing' && step.way !== 'mouse');
}

/** What is being waited for. */
export type Wait =
  /** The browser is asking the person. What is downloading meanwhile can wait to be told. */
  | { readonly for: 'permission' }
  /** `share` is how much of it there is, 0..1, or `null` if nobody knows how big it is. */
  | { readonly for: 'download'; readonly share: number | null; readonly bytes: number }
  /** Nobody can tell how much is left. `isSlow` says that it is taking more than it usually does. */
  | { readonly for: 'start'; readonly isSlow: boolean };

/** `isSettled` says that the browser has nothing to ask. */
export function waitOf({ openingCamera, detector }: StartState, isSettled: boolean, isSlow: boolean): Wait {
  if (openingCamera && !isSettled) return { for: 'permission' };
  if (detector?.phase === 'downloading') {
    const { receivedBytes: bytes, totalBytes } = detector;
    return { for: 'download', share: totalBytes ? bytes / totalBytes : null, bytes };
  }
  // Before the first byte too: it is what is about to happen.
  if (detector === null || detector.phase === 'connecting') return { for: 'download', share: 0, bytes: 0 };
  return { for: 'start', isSlow };
}
