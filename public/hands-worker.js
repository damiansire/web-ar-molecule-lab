/*
 * Worker CLÁSICO de detección de manos. Se sirve tal cual desde /public (sin que
 * Vite lo transforme), así funciona igual en `vite dev` y en el build.
 *
 * Por qué clásico y no module worker: MediaPipe carga su loader de WASM con
 * importScripts, que solo existe en classic workers (en module worker da
 * "ModuleFactory not set"). El bundle ESM de MediaPipe se trae con import()
 * dinámico, que sí está permitido dentro de un classic worker.
 *
 * The files of MediaPipe and the model arrive already downloaded in `init` (see
 * `src/model-files.ts`), so this worker never waits for the network and the time limit
 * it is given measures only its own start.
 *
 * Protocolo: ver `src/hands-worker-protocol.ts` (fuente de verdad tipada; este
 * archivo es JS clásico y no puede importarla, pero DEBE mirrorear sus formas):
 *   main → worker: { type:'init', files, trackingConfidence? } | { type:'frame', bitmap, timestamp }
 *   worker → main: { type:'ready' } | { type:'error', message } | { type:'result', hands }
 */
importScripts('no-network.js');

let landmarker = null;
// detectForVideo exige timestamps estrictamente crecientes por instancia.
let lastTs = 0;

self.onmessage = async (e) => {
  const msg = e.data;

  if (msg && msg.type === 'init') {
    // MediaPipe asks for its files by URL, so it gets URLs of the blobs it was given.
    const urls = [];
    const urlOf = (file) => {
      const url = URL.createObjectURL(file);
      urls.push(url);
      return url;
    };
    // MediaPipe's own unless the page asks for another one (see `src/hands.ts`).
    const { trackingConfidence = 0.5 } = msg;
    try {
      const { bundle, wasmLoader, wasmBinary, model } = msg.files;
      const { HandLandmarker } = await import(urlOf(bundle));
      landmarker = await HandLandmarker.createFromOptions(
        { wasmLoaderPath: urlOf(wasmLoader), wasmBinaryPath: urlOf(wasmBinary) },
        {
          baseOptions: { modelAssetPath: urlOf(model), delegate: 'GPU' },
          numHands: 2,
          runningMode: 'VIDEO',
          minHandPresenceConfidence: trackingConfidence,
          minTrackingConfidence: trackingConfidence,
        },
      );
      self.postMessage({ type: 'ready' });
    } catch (err) {
      self.postMessage({ type: 'error', message: String(err) });
    } finally {
      urls.forEach((url) => URL.revokeObjectURL(url));
    }
    return;
  }

  if (msg && msg.type === 'frame') {
    const bitmap = msg.bitmap;
    if (!landmarker) {
      bitmap.close();
      self.postMessage({ type: 'result', hands: [] });
      return;
    }
    let ts = msg.timestamp | 0;
    if (ts <= lastTs) ts = lastTs + 1;
    lastTs = ts;

    let hands = [];
    try {
      const res = landmarker.detectForVideo(bitmap, ts);
      hands = res.landmarks.map((landmarks, i) => ({
        handedness: (res.handednesses[i] && res.handednesses[i][0] && res.handednesses[i][0].categoryName) || 'Unknown',
        landmarks,
      }));
    } catch {
      // Frame problemático: devolvemos vacío en vez de tirar el worker.
    } finally {
      bitmap.close();
    }
    self.postMessage({ type: 'result', hands });
  }
};
