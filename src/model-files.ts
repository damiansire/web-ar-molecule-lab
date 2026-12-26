/**
 * Downloads everything the hand detector needs, before it starts.
 *
 * MediaPipe can fetch these files by itself, but then nobody sees the bytes: the time
 * limit for starting the worker was also counting the download, so on a slow connection
 * it was given up while the files were still on their way. Here the download is watched
 * by lack of progress and not by total time, and the fallback without a worker reuses
 * the same files instead of downloading them again.
 */
import { FilesetResolver } from '@mediapipe/tasks-vision';
import { DetectorDownloadError } from './media-errors';
import { StallWatchdog } from './stall-watchdog';
import { DownloadMeter, type DetectorProgress } from './start-status';

/** Blobs: posting one to a worker does not copy its bytes. */
export interface ModelFiles {
  readonly bundle: Blob;
  readonly wasmLoader: Blob;
  readonly wasmBinary: Blob;
  readonly model: Blob;
}

export interface RemoteFile {
  readonly url: string;
  /** `importScripts`, `import()` and streaming compilation all check it. */
  readonly type: string;
  /** Size once decompressed; `undefined` when it is not known. */
  readonly bytes: number | undefined;
}

export type RemoteFiles = Readonly<Record<keyof ModelFiles, RemoteFile>>;

/**
 * How long the download can go without a single byte before it counts as dead. Long
 * enough for a phone to change networks, short enough to not leave anyone staring.
 */
export const STALL_LIMIT_MS = 20_000;

/**
 * Vendored from npm into public/mediapipe/ by scripts/vendor-mediapipe.mjs and served
 * from 'self'. BASE_URL makes it right both in dev and under the GitHub Pages subpath.
 */
const MEDIAPIPE_URL = `${import.meta.env.BASE_URL}mediapipe`;

/**
 * Size of each file in public/mediapipe/, filled in at build time by vite.config.ts from
 * the installed package. The server sends them compressed, so the response cannot say how
 * much is left.
 */
declare const __MEDIAPIPE_BYTES__: Readonly<Record<string, number>>;

/**
 * The model is data that is not in the npm package, so it still comes from Google (see
 * vite.config.ts). The URL carries its version, which is why the size can be written here.
 */
const MODEL: RemoteFile = {
  url: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
  type: 'application/octet-stream',
  bytes: 7_819_105,
};

/** The files for this browser: MediaPipe itself chooses the WASM with or without SIMD. */
export async function detectorFiles(): Promise<RemoteFiles> {
  const wasm = await FilesetResolver.forVisionTasks(`${MEDIAPIPE_URL}/wasm`);
  const vendored = (url: string, type: string): RemoteFile => ({
    url,
    type,
    bytes: __MEDIAPIPE_BYTES__[url.slice(MEDIAPIPE_URL.length + 1)],
  });
  return {
    bundle: vendored(`${MEDIAPIPE_URL}/vision_bundle.mjs`, 'text/javascript'),
    wasmLoader: vendored(wasm.wasmLoaderPath, 'text/javascript'),
    wasmBinary: vendored(wasm.wasmBinaryPath, 'application/wasm'),
    model: MODEL,
  };
}

export interface DownloadOptions {
  readonly onProgress: (progress: DetectorProgress) => void;
  /** Cancels the download (the tracker was disposed). */
  readonly signal: AbortSignal;
  /** Injectable for tests; the real ones by default. */
  readonly files?: RemoteFiles;
  /** Injectable for tests; the browser's own by default. */
  readonly fetch?: typeof fetch;
}

/** Rejects with a `DetectorDownloadError`, whatever the reason. */
export async function downloadModelFiles({
  onProgress,
  signal,
  files,
  fetch: fetchFile = (input, init) => fetch(input, init),
}: DownloadOptions): Promise<ModelFiles> {
  const abort = new AbortController();
  const cancel = () => abort.abort(new Error('cancelled'));
  if (signal.aborted) cancel();
  signal.addEventListener('abort', cancel);
  const watchdog = new StallWatchdog(STALL_LIMIT_MS, () =>
    abort.abort(new Error(`nothing arrived for ${STALL_LIMIT_MS / 1000} s`)),
  );

  try {
    onProgress({ phase: 'connecting' });
    const remote = files ?? (await detectorFiles());
    const meter = new DownloadMeter(Object.values(remote).map((file) => file.bytes));
    const load = async ({ url, type }: RemoteFile): Promise<Blob> => {
      const response = await fetchFile(url, { signal: abort.signal });
      watchdog.kick();
      if (!response.ok) throw new Error(`${url} answered ${response.status}`);
      return readBody(response, type, (bytes) => {
        watchdog.kick();
        onProgress(meter.add(bytes));
      });
    };
    watchdog.kick();
    const [bundle, wasmLoader, wasmBinary, model] = await Promise.all([
      load(remote.bundle),
      load(remote.wasmLoader),
      load(remote.wasmBinary),
      load(remote.model),
    ]);
    return { bundle, wasmLoader, wasmBinary, model };
  } catch (cause) {
    // One file is enough to fail: the others are not worth the user's data any more.
    abort.abort();
    throw new DetectorDownloadError('The hand detector was not downloaded', { cause });
  } finally {
    watchdog.stop();
    signal.removeEventListener('abort', cancel);
  }
}

async function readBody(
  response: Response,
  type: string,
  onBytes: (bytes: number) => void,
): Promise<Blob> {
  if (!response.body) throw new Error(`${response.url} has no content`);
  const reader = response.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return new Blob(chunks, { type });
    chunks.push(value);
    onBytes(value.byteLength);
  }
}
