/**
 * What the start screen says while the camera and the hand detector get ready, as data
 * (no DOM): `main.ts` only paints it.
 */
import { t, type Lang, type UIKey } from './i18n';

/** How far the hand detector is. */
export type DetectorProgress =
  | { readonly phase: 'connecting' }
  | {
      readonly phase: 'downloading';
      readonly receivedBytes: number;
      /** `null` when it is not known: see `DownloadMeter`. */
      readonly totalBytes: number | null;
    }
  | { readonly phase: 'starting' }
  | { readonly phase: 'ready' };

export interface StartState {
  /** The browser is asking for permission or opening the camera. */
  readonly openingCamera: boolean;
  /** `null` until someone shows interest in playing: nothing is downloaded before. */
  readonly detector: DetectorProgress | null;
  /**
   * Two failures and not one: the camera and the detector get ready at the same time, and
   * what happens to one must not hide or clear what happened to the other.
   */
  readonly cameraFailure: UIKey | null;
  readonly detectorFailure: UIKey | null;
}

export const IDLE_START: StartState = {
  openingCamera: false,
  detector: null,
  cameraFailure: null,
  detectorFailure: null,
};

export interface StartStatusView {
  readonly text: string;
  readonly isError: boolean;
  /** How full the bar is, 0..1, or `null` when there is no honest number for it. */
  readonly fraction: number | null;
}

/**
 * A failure hides everything else. The camera goes before the detector, in failures because
 * only the person can solve that one, and in progress because the browser may be waiting for
 * an answer. The bar keeps showing the download meanwhile.
 */
export function describeStart(
  state: StartState,
  lang: Lang,
  /** For a detector that is not the one of the hands. */
  instead: Partial<Record<UIKey, string>> = {},
): StartStatusView {
  const say = (key: UIKey) => instead[key] ?? t(lang, key);
  const failure = state.cameraFailure ?? state.detectorFailure;
  if (failure) return { text: say(failure), isError: true, fraction: null };
  const detector = state.detector
    ? describeDetector(state.detector, lang, say)
    : { text: say('statusIdle'), fraction: null };
  const text = state.openingCamera ? say('statusCam') : detector.text;
  return { text, isError: false, fraction: detector.fraction };
}

function describeDetector(
  progress: DetectorProgress,
  lang: Lang,
  say: (key: UIKey) => string,
): { text: string; fraction: number | null } {
  switch (progress.phase) {
    case 'connecting':
      return { text: say('statusConnecting'), fraction: 0 };
    case 'downloading': {
      const { receivedBytes, totalBytes } = progress;
      if (!totalBytes) {
        const megabytes = (receivedBytes / 1e6).toLocaleString(lang, {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        });
        return { text: `${say('statusDownload')}: ${megabytes} MB`, fraction: null };
      }
      const fraction = receivedBytes / totalBytes;
      // Rounded down: 99.9% is not finished.
      return { text: `${say('statusDownload')}: ${Math.floor(fraction * 100)} %`, fraction };
    }
    case 'starting':
      return { text: say('statusWarmup'), fraction: 1 };
    case 'ready':
      return { text: say('statusReady'), fraction: null };
    default: {
      const unhandled: never = progress;
      throw new Error(`Detector phase without a text: ${JSON.stringify(unhandled)}`);
    }
  }
}

/** Adds up the bytes of several files that arrive at the same time. */
export class DownloadMeter {
  private receivedBytes = 0;
  private readonly expectedBytes: number | null;

  /** One size per file, once decompressed; `undefined` when it is not known. */
  constructor(sizes: readonly (number | undefined)[]) {
    this.expectedBytes = sizes.reduce<number | null>(
      (total, size) => (total === null || size === undefined ? null : total + size),
      0,
    );
  }

  add(bytes: number): DetectorProgress {
    this.receivedBytes += bytes;
    // More bytes than expected means the expected size was wrong. No percentage is
    // better than one stuck at 100% while the download goes on.
    const known = this.expectedBytes !== null && this.receivedBytes <= this.expectedBytes;
    return {
      phase: 'downloading',
      receivedBytes: this.receivedBytes,
      totalBytes: known ? this.expectedBytes : null,
    };
  }
}
