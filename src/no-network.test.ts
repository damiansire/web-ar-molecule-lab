import { beforeEach, describe, expect, it, vi } from 'vitest';
import faceWorker from '../public/face-worker.js?raw';
import handsWorker from '../public/hands-worker.js?raw';
import noNetwork from '../public/no-network.js?raw';

const PAGE = 'https://example.org/web-ar-molecule-lab/hands-worker.js';
type Fetch = (resource: unknown, options?: unknown) => Promise<unknown>;
let real: ReturnType<typeof vi.fn<Fetch>>;
let worker: { fetch: Fetch; location: { href: string } };

beforeEach(() => {
  real = vi.fn<Fetch>(async () => 'answer');
  worker = { fetch: real, location: { href: PAGE } };
  new Function('self', noNetwork)(worker);
});

describe('a worker without network', () => {
  it.each([
    'https://odml.pa.googleapis.com/v1/log',
    'https://example.org/web-ar-molecule-lab/anything',
    'anything',
    { url: 'https://odml.pa.googleapis.com/v1/log' },
  ])('cannot call %j', async (resource) => {
    await expect(worker.fetch(resource, { method: 'POST' })).rejects.toThrow('do not use the network');
    expect(real).not.toHaveBeenCalled();
  });

  it.each(['blob:https://example.org/1234', 'data:application/wasm;base64,AA=='])('reads what it already has: %s', async (resource) => {
    await expect(worker.fetch(resource)).resolves.toBe('answer');
    expect(real).toHaveBeenCalledOnce();
  });

  it.each([['hands', handsWorker], ['face', faceWorker]])('is what the %s detector runs in, before anything else', (_, source) => {
    const code = source.replace(/^\s*\/\*[\s\S]*?\*\/\s*/, '');
    expect(code.startsWith("importScripts('no-network.js');")).toBe(true);
  });
});
