import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DetectorDownloadError } from './media-errors';
import {
  detectorFiles,
  downloadModelFiles,
  STALL_LIMIT_MS,
  type ModelFiles,
  type RemoteFiles,
} from './model-files';
import type { DetectorProgress } from './start-status';

const FILES: RemoteFiles = {
  bundle: { url: '/bundle.mjs', type: 'text/javascript', bytes: 100 },
  wasmLoader: { url: '/loader.js', type: 'text/javascript', bytes: 200 },
  wasmBinary: { url: '/binary.wasm', type: 'application/wasm', bytes: 300 },
  model: { url: '/model.task', type: 'application/octet-stream', bytes: 1000 },
};

/** One file on the fake network: the test decides when each byte arrives. */
interface Transfer {
  readonly url: string;
  readonly signal: AbortSignal;
  respond(init?: ResponseInit): void;
  send(bytes: number): void;
  end(): void;
  cut(): void;
}

function fakeNetwork() {
  const transfers: Transfer[] = [];
  const fetchFile = (input: RequestInfo | URL, init?: RequestInit) =>
    new Promise<Response>((resolve, reject) => {
      const signal = init?.signal;
      if (!signal) throw new Error('the download must be cancellable');
      let controller!: ReadableStreamDefaultController<Uint8Array<ArrayBuffer>>;
      const body = new ReadableStream<Uint8Array<ArrayBuffer>>({
        start: (c) => void (controller = c),
      });
      const fail = (reason: unknown) => {
        reject(reason);
        controller.error(reason);
      };
      signal.addEventListener('abort', () => fail(signal.reason));
      transfers.push({
        url: String(input),
        signal,
        respond: (responseInit) => resolve(new Response(body, responseInit)),
        send: (bytes) => controller.enqueue(new Uint8Array(bytes)),
        end: () => controller.close(),
        cut: () => fail(new TypeError('network error')),
      });
    });
  const find = (part: string): Transfer => {
    const found = transfers.find((transfer) => transfer.url.endsWith(part));
    if (!found) throw new Error(`nobody asked for ${part}`);
    return found;
  };
  return { fetchFile, transfers, find };
}

/** Starts a download and keeps its outcome, so that a rejection always has an owner. */
function start(network: ReturnType<typeof fakeNetwork>) {
  const progress: DetectorProgress[] = [];
  const cancel = new AbortController();
  let outcome: ModelFiles | DetectorDownloadError | null = null;
  const settled = downloadModelFiles({
    onProgress: (p) => progress.push(p),
    signal: cancel.signal,
    fetch: network.fetchFile,
    files: FILES,
  }).then(
    (files) => void (outcome = files),
    (err) => void (outcome = err),
  );
  return { progress, cancel, settled, outcome: () => outcome };
}

const seconds = (n: number) => vi.advanceTimersByTimeAsync(n * 1000);

describe('downloadModelFiles', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('a slow download that keeps moving always gets there', async () => {
    const network = fakeNetwork();
    const download = start(network);
    for (const transfer of network.transfers) transfer.respond();
    // One small piece every 19 seconds, for more than half an hour.
    for (let i = 0; i < 100; i++) {
      await seconds(19);
      network.find('.task').send(10);
    }
    network.find('.mjs').send(100);
    network.find('.js').send(200);
    network.find('.wasm').send(300);
    for (const transfer of network.transfers) transfer.end();
    await download.settled;

    const files = download.outcome();
    if (files === null || files instanceof Error) throw new Error('should have finished');
    expect(files.model.size).toBe(1000);
    expect(files.bundle.type).toBe('text/javascript');
    expect(files.wasmLoader.type).toBe('text/javascript');
    expect(files.wasmBinary.type).toBe('application/wasm');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('knows the total from the first byte', async () => {
    const network = fakeNetwork();
    const download = start(network);
    network.find('.wasm').respond();
    await seconds(0);
    network.find('.wasm').send(50);
    await seconds(0);
    expect(download.progress).toEqual([
      { phase: 'connecting' },
      { phase: 'downloading', receivedBytes: 50, totalBytes: 1600 },
    ]);
  });

  it('gives up when nothing arrives for a while, and stops every transfer', async () => {
    const network = fakeNetwork();
    const download = start(network);
    for (const transfer of network.transfers) transfer.respond();
    await seconds(5);
    network.find('.wasm').send(100);

    await seconds(STALL_LIMIT_MS / 1000 - 1);
    expect(download.outcome()).toBeNull();
    await seconds(1);
    expect(download.outcome()).toBeInstanceOf(DetectorDownloadError);
    expect(network.transfers.map((transfer) => transfer.signal.aborted)).toEqual(Array(4).fill(true));
  });

  it('also gives up when the servers never answer', async () => {
    const download = start(fakeNetwork());
    await seconds(STALL_LIMIT_MS / 1000);
    expect(download.outcome()).toBeInstanceOf(DetectorDownloadError);
  });

  it('a connection cut halfway fails at once and stops the other files', async () => {
    const network = fakeNetwork();
    const download = start(network);
    for (const transfer of network.transfers) transfer.respond();
    network.find('.task').send(500);
    await seconds(1);
    network.find('.task').cut();
    await seconds(0);
    expect(download.outcome()).toBeInstanceOf(DetectorDownloadError);
    expect(network.find('.wasm').signal.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps the reason when the server refuses a file', async () => {
    const network = fakeNetwork();
    const download = start(network);
    network.find('.task').respond({ status: 503 });
    await seconds(0);
    expect(download.outcome()).toMatchObject({ cause: new Error('/model.task answered 503') });
  });

  it('cancelling stops the transfers and leaves no timer behind', async () => {
    const network = fakeNetwork();
    const download = start(network);
    for (const transfer of network.transfers) transfer.respond();
    await seconds(1);
    download.cancel.abort();
    await seconds(0);
    expect(download.outcome()).toBeInstanceOf(DetectorDownloadError);
    expect(network.transfers.every((transfer) => transfer.signal.aborted)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('detectorFiles', () => {
  it('asks for files that the package has, with their size', async () => {
    const files = await detectorFiles();
    expect(files.bundle.url).toMatch(/\/mediapipe\/vision_bundle\.mjs$/);
    expect(files.wasmLoader.url).toMatch(/\/mediapipe\/wasm\/\w+\.js$/);
    expect(files.wasmBinary.url).toMatch(/\/mediapipe\/wasm\/\w+\.wasm$/);
    // Without a size there is no percentage: it means the package changed its file names.
    for (const { bytes } of Object.values(files)) expect(bytes).toBeGreaterThan(100_000);
  });
});
