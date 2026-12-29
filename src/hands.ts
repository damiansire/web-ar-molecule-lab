/**
 * Tracking de manos sobre un <video>, desacoplado del render.
 *
 * La detección de MediaPipe es síncrona y bloquea el hilo que la corre, así que
 * la delegamos a un Web Worker (ver hands.worker.ts). El loop principal solo
 * "bombea" frames (createImageBitmap, transferible) cuando el worker está libre
 * y lee el último resultado disponible — nunca espera la inferencia. Si el worker
 * o las APIs necesarias no están disponibles, cae a detección síncrona.
 */
import { HandLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision';
import { isWorkerToMainMessage, type MainToWorkerMessage } from './hands-worker-protocol';
import { DetectorStartError } from './media-errors';
import { downloadModelFiles, type ModelFiles } from './model-files';
import type { DetectorProgress } from './start-status';

// Frame que mandamos al detector: 480px de ancho alcanza para los landmarks y
// abarata el upload + la inferencia (el render usa el video full-res aparte).
const DETECT_WIDTH = 480;

export interface Hand {
  /** 'Left' | 'Right' según MediaPipe (perspectiva de la cámara). */
  handedness: string;
  /** 21 landmarks normalizados (x,y en [0,1] sobre el frame sin espejar). */
  landmarks: NormalizedLandmark[];
}

// No tiene sentido detectar más rápido que esto: el dwell de la UI no lo
// necesita y limita cuántas veces por segundo agarramos un frame.
const MIN_DETECT_INTERVAL_MS = 33; // ~30 Hz

// Si un frame en vuelo no recibe `result` en este lapso, asumimos que el worker
// se perdió el mensaje o murió y reseteamos `busy` para no congelar el tracking.
export const WORKER_RESULT_TIMEOUT_MS = 2000;

// Time the worker has to start the detector (compile the WASM, load the model) before it
// counts as hung and the synchronous fallback takes over. It begins when the files are
// here: the download has no total limit and its own watchdog (see model-files.ts).
export const WORKER_INIT_TIMEOUT_MS = 9000;

/**
 * ¿El back-pressure del worker está vencido? Lógica pura del watchdog: dado que
 * hay un frame en vuelo (`busy`), decide si ya pasó demasiado tiempo desde el
 * último post como para soltar `busy` y no congelar el tracking para siempre.
 */
export function isWorkerBackpressureStale(
  busy: boolean,
  now: number,
  lastPostAt: number,
  timeoutMs: number = WORKER_RESULT_TIMEOUT_MS,
): boolean {
  return busy && now - lastPostAt > timeoutMs;
}

/** Injectable for tests; the real ones by default. */
export interface HandTrackerDeps {
  createWorker?: () => Worker;
  downloadFiles?: typeof downloadModelFiles;
  createSyncLandmarker?: (files: ModelFiles, trackingConfidence?: number) => Promise<HandLandmarker>;
  /** Instead of `WORKER_INIT_TIMEOUT_MS`, for a page that would rather wait than freeze. */
  workerInitTimeoutMs?: number;
  /**
   * How sure it has to be to go on seeing a hand that it already found, 0..1. MediaPipe's own
   * is 0.5, and it loses the ones that point at the camera.
   */
  trackingConfidence?: number;
}

export class HandTracker {
  private readonly createWorker: () => Worker;
  private readonly downloadFiles: typeof downloadModelFiles;
  private readonly createSyncLandmarker: NonNullable<HandTrackerDeps['createSyncLandmarker']>;
  private readonly workerInitTimeoutMs: number;
  private readonly trackingConfidence: number | undefined;
  /** Aborted by `dispose()`: cancels a start in progress, also the one after losing the worker. */
  private loading: AbortController | null = null;
  /** Kept for the synchronous fallback if the worker dies later. */
  private files: ModelFiles | null = null;
  private worker: Worker | null = null;
  private busy = false;
  /** `performance.now()` del último frame posteado al worker (watchdog). */
  private lastPostAt = 0;
  private workerDead = false;
  private lastVideoTime = -1;
  private lastPumpAt = 0;
  private _hands: Hand[] = [];

  // Canvas reusado para bajar el frame a tamaño de detección sin readback caro.
  private grab: OffscreenCanvas | null = null;
  private grabCtx: OffscreenCanvasRenderingContext2D | null = null;

  // Fallback síncrono (solo si el worker no se pudo inicializar).
  private syncLandmarker: HandLandmarker | null = null;
  private syncLastTs = 0;

  /** Contador de detecciones completadas (para medir Hz reales). */
  resultCount = 0;

  constructor(deps: HandTrackerDeps = {}) {
    this.createWorker = deps.createWorker ?? createHandsWorker;
    this.downloadFiles = deps.downloadFiles ?? downloadModelFiles;
    this.createSyncLandmarker = deps.createSyncLandmarker ?? createSyncLandmarker;
    this.workerInitTimeoutMs = deps.workerInitTimeoutMs ?? WORKER_INIT_TIMEOUT_MS;
    this.trackingConfidence = deps.trackingConfidence;
  }

  /** Último resultado de detección (se actualiza async desde el worker). */
  get hands(): Hand[] {
    return this._hands;
  }

  /**
   * Downloads the files, starts the detector and resolves when it can receive frames. A
   * slow or failed download never leads to the synchronous fallback, which freezes the
   * page on every frame: that is only for a worker that does not start with its files.
   * After a failure it can be called again.
   */
  async init(onProgress: (progress: DetectorProgress) => void = () => {}): Promise<void> {
    const loading = new AbortController();
    this.loading = loading;
    const files = await this.downloadFiles({ onProgress, signal: loading.signal });
    throwIfDisposed(loading.signal);
    this.files = files;
    onProgress({ phase: 'starting' });
    try {
      this.worker = await this.startWorker(files, loading.signal);
      this.workerDead = false;
    } catch (err) {
      throwIfDisposed(loading.signal);
      console.warn('Hand worker no disponible; uso detección síncrona.', err);
      await this.initSync(files, loading.signal);
    }
    onProgress({ phase: 'ready' });
  }

  private startWorker(files: ModelFiles, signal: AbortSignal): Promise<Worker> {
    // Created here and not before the download: if its script does not load, the `error`
    // event fires only once, and nobody would be listening yet.
    const worker = this.createWorker();
    return new Promise<Worker>((resolve, reject) => {
      const settle = () => {
        clearTimeout(timer);
        worker.removeEventListener('message', onMsg);
        worker.removeEventListener('error', onErr);
        signal.removeEventListener('abort', onAbort);
      };
      // Un arranque fallido deja un worker a medio inicializar (o realmente colgado):
      // no lo dejamos vivo.
      const fail = (reason: string) => {
        settle();
        worker.terminate();
        reject(new Error(reason));
      };
      const onMsg = (e: MessageEvent) => {
        if (!isWorkerToMainMessage(e.data)) return;
        if (e.data.type === 'error') fail(e.data.message);
        if (e.data.type !== 'ready') return;
        settle();
        this.listenToWorker(worker);
        resolve(worker);
      };
      const onErr = (e: ErrorEvent) => fail(`hand worker failed to start: ${e.message ?? 'its script did not load'}`);
      const onAbort = () => fail('disposed');
      const timer = setTimeout(
        () => fail(`hand worker did not start in ${this.workerInitTimeoutMs} ms`),
        this.workerInitTimeoutMs,
      );
      worker.addEventListener('message', onMsg);
      worker.addEventListener('error', onErr);
      signal.addEventListener('abort', onAbort);
      this.postToWorker(worker, { type: 'init', files, trackingConfidence: this.trackingConfidence });
    });
  }

  private listenToWorker(worker: Worker): void {
    // Recepción continua de resultados.
    worker.addEventListener('message', (e: MessageEvent) => {
      if (!isWorkerToMainMessage(e.data) || e.data.type !== 'result') return;
      this._hands = e.data.hands;
      this.busy = false;
      this.resultCount++;
    });
    // Si el worker muere tras el init (OOM de WASM, crash del delegate GPU),
    // no queremos que `busy` quede `true` para siempre y congele el tracking:
    // lo marcamos muerto y dejamos de bombearle frames. pump() degrada a
    // "no detecta" en vez de trabarse; intentamos un fallback síncrono.
    worker.addEventListener('error', (e: ErrorEvent) => {
      console.warn('Hand worker murió; intento fallback síncrono.', e.message);
      this.handleWorkerLoss();
    });
  }

  /**
   * `postMessage` tipado contra `MainToWorkerMessage` (hands-worker-protocol.ts):
   * evita armar el objeto del mensaje suelto en cada call-site, donde un typo
   * en `type` o un campo faltante no lo agarra el compilador.
   */
  private postToWorker(worker: Worker, msg: MainToWorkerMessage, transfer: Transferable[] = []): void {
    worker.postMessage(msg, transfer);
  }

  /** Limpia el estado del worker perdido y arranca el fallback síncrono. */
  private handleWorkerLoss(): void {
    if (this.workerDead) return;
    this.workerDead = true;
    this.busy = false;
    const w = this.worker;
    this.worker = null;
    if (w) { try { w.terminate(); } catch { /* noop */ } }
    // Re-init síncrono en background; si falla, quedamos sin tracking (mejor que
    // un freeze): el resto del juego (voz, render) sigue vivo.
    if (!this.files || !this.loading) return;
    this.initSync(this.files, this.loading.signal).catch((err) => console.warn('Fallback síncrono falló.', err));
  }

  private async initSync(files: ModelFiles, signal: AbortSignal): Promise<void> {
    let landmarker: HandLandmarker;
    try {
      landmarker = await this.createSyncLandmarker(files, this.trackingConfidence);
    } catch (cause) {
      throw new DetectorStartError('The hand detector did not start', { cause });
    }
    // MediaPipe cannot be cancelled while it starts, so it may arrive after dispose().
    if (signal.aborted) landmarker.close();
    throwIfDisposed(signal);
    this.syncLandmarker = landmarker;
  }

  /**
   * No bloquea: si hay worker libre, le manda el frame actual; si no, detecta
   * de forma síncrona (fallback). Lee el resultado vía `hands`.
   */
  pump(video: HTMLVideoElement, now: number): void {
    if (now - this.lastPumpAt < MIN_DETECT_INTERVAL_MS) return;
    if (video.currentTime === this.lastVideoTime) return;

    if (this.worker) {
      if (this.busy) {
        // Watchdog: si el frame en vuelo no volvió en WORKER_RESULT_TIMEOUT_MS
        // (result perdido, worker trabado/muerto sin disparar 'error'), soltamos
        // el back-pressure para no congelar el tracking de forma permanente.
        if (isWorkerBackpressureStale(this.busy, now, this.lastPostAt)) this.busy = false;
        else return; // backpressure: un frame en vuelo a la vez
      }
      const bitmap = this.grabBitmap(video);
      if (!bitmap) return;
      this.lastVideoTime = video.currentTime;
      this.lastPumpAt = now;
      this.busy = true;
      this.lastPostAt = now;
      this.postToWorker(this.worker, { type: 'frame', bitmap, timestamp: Math.round(now) }, [bitmap]);
      return;
    }

    if (this.syncLandmarker) {
      this.lastVideoTime = video.currentTime;
      this.lastPumpAt = now;
      let ts = Math.round(now);
      if (ts <= this.syncLastTs) ts = this.syncLastTs + 1;
      this.syncLastTs = ts;
      const res = this.syncLandmarker.detectForVideo(video, ts);
      this._hands = res.landmarks.map((landmarks, i) => ({
        handedness: res.handednesses[i]?.[0]?.categoryName ?? 'Unknown',
        landmarks,
      }));
      this.resultCount++;
    }
  }

  /**
   * Baja el frame a DETECT_WIDTH en un canvas reusado y lo entrega como
   * ImageBitmap transferible. drawImage + transferToImageBitmap es síncrono y
   * barato (escala en GPU), a diferencia de createImageBitmap(video) que puede
   * forzar un readback. Devuelve null si el video todavía no tiene tamaño.
   */
  private grabBitmap(video: HTMLVideoElement): ImageBitmap | null {
    const vw = video.videoWidth, vh = video.videoHeight;
    if (!vw || !vh) return null;
    try {
      if (!this.grab) {
        const h = Math.max(1, Math.round(DETECT_WIDTH * (vh / vw)));
        this.grab = new OffscreenCanvas(DETECT_WIDTH, h);
        this.grabCtx = this.grab.getContext('2d');
      }
      if (!this.grabCtx) return null;
      this.grabCtx.drawImage(video, 0, 0, this.grab.width, this.grab.height);
      return this.grab.transferToImageBitmap();
    } catch {
      return null;
    }
  }

  /**
   * Libera el worker. Higiene de teardown: se llama al abortar el arranque o
   * cuando la página se oculta, para no dejar un worker (y su WASM) colgando.
   */
  dispose(): void {
    this.loading?.abort();
    this.files = null;
    this.busy = false;
    const w = this.worker;
    this.worker = null;
    if (w) { try { w.terminate(); } catch { /* noop */ } }
    this.syncLandmarker = null;
  }
}

/**
 * Worker clásico servido desde /public (ver hands-worker.js): corre la
 * inferencia fuera del hilo principal. Clásico —no module— porque MediaPipe
 * usa importScripts para su loader de WASM.
 *
 * BASE_URL, no un path absoluto de raíz: GitHub Pages sirve el proyecto
 * bajo /web-ar-molecule-lab/ (vite.config.ts base), así que
 * '/hands-worker.js' resolvía a la RAÍZ del dominio y daba 404 en
 * producción — degradando en silencio al fallback síncrono (bloqueante)
 * en cada frame, sin que ningún error visible lo delatara.
 */
function createHandsWorker(): Worker {
  return new Worker(`${import.meta.env.BASE_URL}hands-worker.js`);
}

async function createSyncLandmarker(files: ModelFiles, trackingConfidence = 0.5): Promise<HandLandmarker> {
  // MediaPipe asks for its files by URL, so it gets URLs of the blobs.
  const wasmLoaderPath = URL.createObjectURL(files.wasmLoader);
  const wasmBinaryPath = URL.createObjectURL(files.wasmBinary);
  const modelAssetPath = URL.createObjectURL(files.model);
  try {
    return await HandLandmarker.createFromOptions(
      { wasmLoaderPath, wasmBinaryPath },
      {
        baseOptions: { modelAssetPath, delegate: 'GPU' },
        numHands: 2,
        runningMode: 'VIDEO',
        minHandPresenceConfidence: trackingConfidence,
        minTrackingConfidence: trackingConfidence,
      },
    );
  } finally {
    [wasmLoaderPath, wasmBinaryPath, modelAssetPath].forEach((url) => URL.revokeObjectURL(url));
  }
}

/** A disposed tracker must not start a detector that nobody would stop. */
function throwIfDisposed(signal: AbortSignal): void {
  if (signal.aborted) throw new DetectorStartError('The hand tracker was disposed while it loaded');
}

/** Índices de landmarks que usamos (solo la punta del índice por ahora). */
export const LM = {
  INDEX_TIP: 8,
} as const;

// ---------------------------------------------------------------------------
// Slots de mano (Left/Right): resolución de qué mano detectada va a cuál slot
// ---------------------------------------------------------------------------
/**
 * A qué "slot" de la UI (mano izquierda/derecha) se asigna una detección.
 * Vive acá (no en main.ts) porque depende de `Hand`/`LM`, no del estado de
 * juego: es lógica pura de tracking, testeable sin DOM ni cámara.
 */
export type HandSlot = 'Left' | 'Right';
export const HAND_SLOTS: readonly HandSlot[] = ['Left', 'Right'];

/** Posición del índice de una mano en pixels del canvas (espejado en X). */
export interface SlotPosition {
  present: boolean;
  x: number;
  y: number;
}

const ABSENT_SLOT: SlotPosition = { present: false, x: 0, y: 0 };

/**
 * Asigna cada mano detectada a un slot Left/Right y convierte su punta de
 * índice a pixels del canvas (espejado, como el video). MediaPipe puede
 * reportar dos manos con la misma `handedness` (falso positivo del modelo o
 * mano ambigua): si el slot que le toca ya está ocupado, prueba el otro; si
 * los dos ya están ocupados, esa detección se descarta en vez de pisar una
 * mano ya resuelta.
 */
export function resolveHandSlots(
  detected: Hand[],
  canvasWidth: number,
  canvasHeight: number,
): Record<HandSlot, SlotPosition> {
  const result: Record<HandSlot, SlotPosition> = { Left: ABSENT_SLOT, Right: ABSENT_SLOT };
  const used = new Set<HandSlot>();
  for (const hand of detected) {
    let slot: HandSlot = hand.handedness === 'Left' || hand.handedness === 'Right' ? hand.handedness : 'Left';
    if (used.has(slot)) slot = slot === 'Left' ? 'Right' : 'Left';
    if (used.has(slot)) continue;
    used.add(slot);
    const tip = hand.landmarks[LM.INDEX_TIP];
    result[slot] = { present: true, x: (1 - tip.x) * canvasWidth, y: tip.y * canvasHeight };
  }
  return result;
}
