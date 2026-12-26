import './style.css';
import {
  brew,
  recipeText,
  findMolecule,
  isElement,
  ingredientLabel,
  localizedName,
  localizedDescription,
  allNames,
  ELEMENTS,
  MOLECULES,
  type ElementSymbol,
  type Molecule,
  type Cauldron,
  type IngredientId,
} from './chemistry';
import { HandTracker, resolveHandSlots, HAND_SLOTS, type Hand, type HandSlot } from './hands';
import { ParticleSystem } from './particles';
import { FloatingMolecules, FORMULA_SIZE, FORMULA_Y, HALO_RADIUS, floatingScale, floatingY, moleculeScale } from './floating';
import { HoldButton, type HandsAt } from './hold-button';
import { fitText, type FittedText } from './fit-text';
import { drawAtom, drawMolecule } from './structure';
import { Scene3D } from './render3d';
import { VoiceRecognizer, resolveLang, type ProductLexEntry, type VoiceCommand } from './voice';
import { createInventory } from './inventory';
import { t, LANGS, LANG_LABEL, LANG_FLAG_SVG, LANG_NAME, type Lang } from './i18n';
import { Layout, tileUnder, inRect, type Rect } from './layout';
import { StartFlow } from './start-flow';
import { describeStart } from './start-status';
import { buildFocusSequence, nextFocusIndex, type ManualTarget } from './manual-control';
import { hasConsent, grantConsent } from './privacy-consent';

// ---------------------------------------------------------------------------
// Constantes
// ---------------------------------------------------------------------------
const DWELL_MS = 850;        // agarrar un átomo de la paleta
const DEPOSIT_MS = 320;      // soltar lo que sostenés dentro del cuenco
const MIX_DWELL_MS = 900;    // botón "Mezclar" por dwell
const CLEAR_HOLD_MS = 1800;  // "Empty": twice as long as "Mix", because it loses what was made
const SHELF_DWELL_MS = 750;  // sacar un producto del estante por dwell
const COOLDOWN_MS = 1200;    // entre mezclas
const MAX_COUNT = 6;
const TOAST_MS = 1500;

// Idioma de la UI y del reconocimiento de voz. Por defecto inglés; el jugador lo
// cambia con el selector de banderas (visible siempre, también dentro del juego).
let lang: Lang = 'en';

// ---------------------------------------------------------------------------
// DOM
// ---------------------------------------------------------------------------
const canvas = document.querySelector<HTMLCanvasElement>('#stage')!;
const ctx = canvas.getContext('2d')!;
const scene3dCanvas = document.querySelector<HTMLCanvasElement>('#scene3d')!;
const scene3d = new Scene3D(scene3dCanvas);
// Si WebGL no está disponible, caemos al sprite 2D de siempre (structure.ts)
// en vez de dejar los ingredientes invisibles — ver Scene3D.available.
const use3D = scene3d.available;
const video = document.querySelector<HTMLVideoElement>('#cam')!;
const overlay = document.querySelector<HTMLDivElement>('#overlay')!;
const statusEl = document.querySelector<HTMLParagraphElement>('#status')!;
const loadBarEl = document.querySelector<HTMLDivElement>('#loadBar')!;
const loadBarFillEl = loadBarEl.querySelector('div')!;
const infoEl = document.querySelector<HTMLElement>('#info')!;
const langbarEl = document.querySelector<HTMLDivElement>('#langbar')!;   // persistente in-game: bandera + código
const startBtn = document.querySelector<HTMLButtonElement>('#start')!;
const manualStartBtn = document.querySelector<HTMLButtonElement>('#manualStart')!;

// Density del canvas: usamos el devicePixelRatio real, capeado a 2, para que el
// HUD (texto/vectores rasterizados directo en el canvas) no se vea borroso en
// pantallas HiDPI sin reventar el fill-rate en pantallas 3x.
const DPR = Math.min(window.devicePixelRatio || 1, 2);

// Geometría de la UI (paleta, cuenco, botones, estante): extraída a layout.ts
// (ver Layout ahí para el porqué del cacheo por-resize). `liquidGradientCache`
// se queda acá: depende de `ctx` (2D), es un detalle de render, no de geometría.
const layout = new Layout(DPR);
let liquidGradientCache: CanvasGradient | null = null;
/** Text already fitted to its box; it only changes with the text or the screen. */
const fittedTexts = new Map<string, FittedText>();
const floating = new FloatingMolecules();

/** Puts a DOM element in its region of the layout. */
function place(el: HTMLElement, region: Rect) {
  el.style.left = `${region.x / DPR}px`;
  el.style.top = `${region.y / DPR}px`;
  el.style.width = `${region.w / DPR}px`;
  el.style.height = `${region.h / DPR}px`;
}

function resize() {
  canvas.width = window.innerWidth * DPR;
  canvas.height = window.innerHeight * DPR;
  canvas.style.width = `${window.innerWidth}px`;
  canvas.style.height = `${window.innerHeight}px`;
  // scene3d comparte el mismo sistema de coordenadas (device px) que #stage,
  // así los cx/cy/scale que ya calcula el layout 2D sirven sin conversión.
  scene3d.resize(canvas.width, canvas.height);
  layout.resize(canvas.width, canvas.height);
  place(langbarEl, layout.languageBar());
  place(infoEl, layout.infoCard());
  floating.setSlots(layout.floatingSlots());
  fittedTexts.clear();
  liquidGradientCache = null;
}
window.addEventListener('resize', resize);
resize();

// ---------------------------------------------------------------------------
// Precarga del modelo (perezosa: recién en la primera intención del usuario)
// ---------------------------------------------------------------------------
const tracker = new HandTracker();
const startFlow = new StartFlow((onProgress) => tracker.init(onProgress), paintStart);

function paintStart() {
  const { text, isError, fraction } = describeStart(startFlow.state, lang);
  statusEl.textContent = text;
  statusEl.classList.toggle('error', isError);
  loadBarEl.style.visibility = fraction === null ? 'hidden' : 'visible';
  if (fraction === null) return;
  loadBarFillEl.style.width = `${fraction * 100}%`;
  loadBarEl.setAttribute('aria-valuenow', String(Math.floor(fraction * 100)));
}

// Disparadores de intención: el primero gana (preloadDetector es idempotente).
const preloadDetector = () => startFlow.preloadDetector();
startBtn.addEventListener('pointerenter', preloadDetector, { once: true });
startBtn.addEventListener('pointerdown', preloadDetector, { once: true });
startBtn.addEventListener('focus', preloadDetector, { once: true });

// ---------------------------------------------------------------------------
// Selector de idioma (overlay): cambia el HUD y el locale del reconocedor de voz
// ---------------------------------------------------------------------------
const langsEl = document.querySelector<HTMLDivElement>('#langs');       // overlay: bandera + nombre
const titleEl = document.querySelector<HTMLHeadingElement>('#title');
const leadEl = document.querySelector<HTMLParagraphElement>('.lead');
const privacyEl = document.querySelector<HTMLParagraphElement>('.privacy');

// ---------------------------------------------------------------------------
// Consentimiento GDPR (modal, una sola vez): ver privacy-consent.ts
// ---------------------------------------------------------------------------
const consentEl = document.querySelector<HTMLDivElement>('#consent')!;
const consentTitleEl = document.querySelector<HTMLHeadingElement>('#consentTitle');
const consentBodyEl = document.querySelector<HTMLParagraphElement>('#consentBody');
const consentAcceptBtn = document.querySelector<HTMLButtonElement>('#consentAccept')!;
const consentDeclineBtn = document.querySelector<HTMLButtonElement>('#consentDecline')!;

/**
 * Se resuelve solo si el jugador ya consintió antes (localStorage) o acepta
 * ahora en el modal; `false` si cancela. `start()` no debe pedir cámara/mic
 * sin pasar por acá primero (fail-closed: sin consentimiento, no hay
 * getUserMedia).
 */
function ensureConsent(): Promise<boolean> {
  if (hasConsent()) return Promise.resolve(true);
  return new Promise((resolve) => {
    consentEl.classList.remove('hidden');
    const onAccept = () => {
      detach();
      grantConsent();
      resolve(true);
    };
    const onDecline = () => {
      detach();
      resolve(false);
    };
    function detach() {
      consentEl.classList.add('hidden');
      consentAcceptBtn.removeEventListener('click', onAccept);
      consentDeclineBtn.removeEventListener('click', onDecline);
    }
    consentAcceptBtn.addEventListener('click', onAccept);
    consentDeclineBtn.addEventListener('click', onDecline);
  });
}

/** Aplica un idioma: textos del overlay, botones y —si ya se está jugando— la voz. */
function applyLang(l: Lang) {
  const changed = l !== lang;
  lang = l;
  document.documentElement.lang = l;
  if (titleEl) titleEl.textContent = t(l, 'title');
  if (leadEl) leadEl.textContent = t(l, 'lead');
  startBtn.textContent = t(l, 'start');
  manualStartBtn.textContent = t(l, 'startManual');
  if (privacyEl) privacyEl.textContent = t(l, 'privacy');
  if (consentTitleEl) consentTitleEl.textContent = t(l, 'consentTitle');
  if (consentBodyEl) consentBodyEl.textContent = t(l, 'consentBody');
  consentAcceptBtn.textContent = t(l, 'consentAccept');
  consentDeclineBtn.textContent = t(l, 'consentDecline');
  loadBarEl.setAttribute('aria-label', t(l, 'statusDownload'));
  paintStart();
  renderLangButtons();
  // En vivo, reiniciamos el reconocedor para que escuche en el nuevo idioma.
  if (changed && running && voiceListening) restartVoice();
}

function makeLangButton(l: Lang, full: boolean): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'lang' + (l === lang ? ' active' : '');
  b.setAttribute('aria-pressed', String(l === lang));
  b.title = LANG_NAME[l];
  // Bandera SVG (markup propio, seguro) + nombre nativo o código.
  b.innerHTML = `<span class="flag">${LANG_FLAG_SVG[l]}</span><span class="lang-name">${full ? LANG_NAME[l] : LANG_LABEL[l]}</span>`;
  b.addEventListener('click', () => applyLang(l));
  return b;
}

function renderLangButtons() {
  if (langsEl) langsEl.replaceChildren(...LANGS.map((l) => makeLangButton(l, true)));
  langbarEl.replaceChildren(...LANGS.map((l) => makeLangButton(l, false)));
}

// La pintada inicial del overlay (applyLang) se hace al final del módulo, una vez
// declarado todo el estado (`running`, voz, etc.) que applyLang puede leer.

// ---------------------------------------------------------------------------
// Estado de juego
// ---------------------------------------------------------------------------
let running = false;
// Modo de control manual (teclado + mouse/click, sin cámara ni voz — ver
// manual-control.ts). El foco (índice en la secuencia átomos→estante→botones)
// solo se dibuja/usa cuando el jugador tocó una tecla de navegación al menos
// una vez; `null` = todavía no se activó.
let manualMode = false;
let manualFocusIndex: number | null = null;

interface HandState {
  present: boolean; x: number; y: number;
  /** Lo que sostiene la mano: átomo o producto descubierto (o nada). */
  held: IngredientId | null; count: number;
  /** Progreso de dwell sobre un tile de la paleta. */
  dwellSymbol: ElementSymbol | null; dwellMs: number;
  /** Progreso de dwell para depositar en el cuenco. */
  depositMs: number;
  /** Progreso de dwell sobre el botón Mezclar. */
  mixMs: number;
  /** Producto del estante sobre el que se está haciendo dwell (o null). */
  shelfId: IngredientId | null; shelfMs: number;
}
const makeHand = (): HandState => ({
  present: false, x: 0, y: 0, held: null, count: 0,
  dwellSymbol: null, dwellMs: 0, depositMs: 0, mixMs: 0,
  shelfId: null, shelfMs: 0,
});
// `SlotName`/`SLOTS` son un alias local de `HandSlot`/`HAND_SLOTS` (hands.ts):
// acá se usan para el estado de JUEGO por mano (dwell, held...), no el tracking.
type SlotName = HandSlot;
const SLOTS = HAND_SLOTS;
const hands: Record<SlotName, HandState> = { Left: makeHand(), Right: makeHand() };
const clearHold = new HoldButton(CLEAR_HOLD_MS);

// El cuenco de alquimia: multiset de ingredientes acumulados (átomos y/o productos).
const contents: Cauldron = {};
// Cache de los ids con cantidad > 0. `contents` solo cambia en deposit/clear, así
// que en vez de recorrer Object.keys(...).filter(...) ~3×/frame lo derivamos una
// vez por cambio. Se invalida con invalidateCauldron().
let cauldronIdsCache: string[] | null = null;
function invalidateCauldron() { cauldronIdsCache = null; }
function cauldronIds(): string[] {
  return (cauldronIdsCache ??= Object.keys(contents).filter((k) => (contents[k] ?? 0) > 0));
}

// Snapshot del inventario (inventory.list() copia el array interno). Solo cambia
// en un `mezclar` exitoso (inventory.add); lo cacheamos para no copiar por frame.
let invListCache: string[] | null = null;
function invList(): string[] { return (invListCache ??= inventory.list()); }
function invalidateInventory() { invListCache = null; layout.invalidateShelf(); }

// Texto efímero junto a una mano (lo que acaba de agarrar).
interface Toast { text: string; color: string; x: number; y: number; age: number; }
const toasts: Toast[] = [];

/** What just happened in the cauldron. It takes the place of the text inside it for a moment. */
let notice: { text: string; color: string; age: number } | null = null;

// Inventario persistente de productos descubiertos (fórmulas).
const inventory = createInventory();

let cooldown = 0;

const particles = new ParticleSystem();
let audioCtx: AudioContext | null = null;
let infoTimer: ReturnType<typeof setTimeout> | undefined;

// Voz: nombrar un átomo lo trae a la mano; decir "mezclar" cocina el cuenco.
const voice = new VoiceRecognizer();
let voiceListening = false;

/** Arranca la escucha de voz en el idioma actual. Devuelve si quedó activa. */
function startVoice(): boolean {
  return VoiceRecognizer.supported && voice.start({
    onElement: giveIngredient,
    onProduct: giveIngredient,
    onCommand: handleVoiceCommand,
    getProducts: productLexicon,
  }, resolveLang(lang));
}

/** Reinicia la voz (al cambiar de idioma en vivo) para escuchar en el nuevo locale. */
function restartVoice() {
  voice.stop();
  voiceListening = startVoice();
}

// ---------------------------------------------------------------------------
// Arranque
// ---------------------------------------------------------------------------
startBtn.addEventListener('click', () => start());

let camStream: MediaStream | null = null;

/**
 * Pide cámara y —si el navegador soporta voz— micrófono en UN SOLO prompt, para
 * no encadenar dos permisos (cámara y después el del reconocimiento de voz). Si
 * el micrófono no está disponible/permitido, reintenta solo con la cámara: el
 * juego sigue funcionando por gestos.
 */
async function requestMedia(): Promise<MediaStream> {
  const video = { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 540 }, frameRate: { ideal: 30 } };
  const wantsMic = VoiceRecognizer.supported;
  try {
    return await navigator.mediaDevices.getUserMedia({ video, audio: wantsMic });
  } catch (err) {
    if (!wantsMic) throw err;
    return await navigator.mediaDevices.getUserMedia({ video, audio: false });
  }
}

async function openCamera() {
  const stream = await requestMedia();
  camStream = stream;
  // Solo el video alimenta el tracking; el track de audio (si lo hay) queda
  // abierto únicamente para que el reconocimiento de voz reuse el permiso.
  video.srcObject = stream;
  await video.play();
}

function playWithHands() {
  audioCtx = new AudioContext();
  resetGame();
  overlay.classList.add('hidden');
  running = true;
  lastTime = performance.now();
  requestAnimationFrame(loop);

  // Escucha de voz (el permiso de micrófono ya se pidió junto al de cámara).
  voiceListening = startVoice();
}

async function start() {
  startBtn.disabled = true;
  const playing = (await ensureConsent()) && (await startFlow.start(openCamera, playWithHands));
  if (playing) return;
  stopCamera();
  startBtn.disabled = false;
}

/**
 * Arranca sin cámara/mic: modo de control manual (teclado + mouse/click). No
 * pide ningún permiso — `loop()` ya tolera no tener video (video.readyState
 * nunca llega a 2, tracker.pump no se llama, tracker.hands queda vacío) y el
 * resto del juego (cuenco, mezcla, inventario) es independiente del tracking.
 */
function startManual() {
  manualMode = true;
  audioCtx = new AudioContext();
  resetGame();
  overlay.classList.add('hidden');
  running = true;
  manualFocusIndex = 0;
  lastTime = performance.now();
  requestAnimationFrame(loop);
}
manualStartBtn.addEventListener('click', startManual);

/** Apaga la cámara: detiene todas las pistas del stream y lo descarta. */
function stopCamera() {
  if (camStream) {
    camStream.getTracks().forEach((t) => t.stop());
    camStream = null;
  }
  video.srcObject = null;
}

/** Teardown global: no deja cámara, micrófono, worker ni audio vivos. */
function teardown() {
  running = false;
  manualMode = false;
  manualFocusIndex = null;
  stopCamera();
  voice.stop();
  voiceListening = false;
  tracker.dispose();
  if (audioCtx) { audioCtx.close().catch(() => { /* ya cerrado */ }); audioCtx = null; }
}
window.addEventListener('pagehide', teardown);

function resetGame() {
  floating.clear();
  toasts.length = 0;
  notice = null;
  for (const k of Object.keys(contents)) delete contents[k];
  invalidateCauldron();
  cooldown = 0;
}

// ---------------------------------------------------------------------------
// Loop
// ---------------------------------------------------------------------------
let lastTime = 0;

/** Never negative: the time of a first frame can be from before `lastTime` was set. */
function msSinceLastFrame(now: number): number {
  return clamp(now - lastTime, 0, 100);
}

const SHOW_PERF = import.meta.env.DEV;
let perfFps = 60;
let perfFrameMs = 0;
let perfDetectHz = 0;
let perfLastResultCount = 0;
let perfHzAccum = 0;

function loop(now: number) {
  if (!running) return;
  const dtMs = msSinceLastFrame(now);
  const dt = dtMs / 1000;
  lastTime = now;
  const time = now / 1000;
  const bodyStart = performance.now();

  if (video.readyState >= 2) tracker.pump(video, now);
  syncHands(tracker.hands);

  updateInteraction(dtMs);
  floating.update(dt, !infoEl.classList.contains('hidden'));
  updateToasts(dtMs);
  particles.update(dt);
  if (cooldown > 0) cooldown = Math.max(0, cooldown - dtMs);

  render(time);

  if (SHOW_PERF) {
    perfFps += ((1000 / Math.max(1, dtMs)) - perfFps) * 0.08;
    perfFrameMs += ((performance.now() - bodyStart) - perfFrameMs) * 0.08;
    perfHzAccum += dtMs;
    if (perfHzAccum >= 500) {
      perfDetectHz = (tracker.resultCount - perfLastResultCount) * (1000 / perfHzAccum);
      perfLastResultCount = tracker.resultCount;
      perfHzAccum = 0;
    }
    drawPerfHud();
  }

  requestAnimationFrame(loop);
}

function drawPerfHud() {
  const pad = 10 * DPR;
  ctx.save();
  ctx.font = `600 ${13 * DPR}px ui-monospace, monospace`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const text = `${perfFps.toFixed(0)} fps · frame ${perfFrameMs.toFixed(1)}ms · detect ${perfDetectHz.toFixed(0)}Hz`;
  const w = ctx.measureText(text).width + pad * 2;
  const y = canvas.height - 28 * DPR - pad;
  ctx.fillStyle = 'rgba(2, 6, 23, 0.7)';
  ctx.fillRect(pad, y, w, 24 * DPR);
  ctx.fillStyle = perfFps < 40 ? '#f87171' : perfFps < 55 ? '#fbbf24' : '#4ade80';
  ctx.fillText(text, pad * 2, y + 5 * DPR);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Tracking → slots
// ---------------------------------------------------------------------------
// La resolución de qué mano detectada va a cuál slot (Left/Right) y su punta de
// índice en pixels vive en hands.ts (resolveHandSlots): es tracking puro, no
// estado de juego. Acá solo se vuelca ese resultado sobre `hands` y se resetea
// el dwell de la mano que dejó de estar presente.
function syncHands(detected: Hand[]) {
  const resolved = resolveHandSlots(detected, canvas.width, canvas.height);
  for (const name of SLOTS) {
    const slot = resolved[name];
    const st = hands[name];
    st.present = slot.present;
    if (slot.present) { st.x = slot.x; st.y = slot.y; }
    else resetDwell(st);
  }
}

function resetDwell(st: HandState) {
  st.dwellSymbol = null; st.dwellMs = 0; st.depositMs = 0; st.mixMs = 0;
  st.shelfId = null; st.shelfMs = 0;
}


// ---------------------------------------------------------------------------
// Interacción
// ---------------------------------------------------------------------------
function updateInteraction(dtMs: number) {
  const tiles = layout.tiles();
  const c = layout.cauldron();
  const mix = layout.mixButton();
  const shelf = layout.shelf(invList());

  if (clearHold.update(handsAt(layout.clearButton()), cauldronHasContents(), dtMs)) clearCauldron();

  for (const name of SLOTS) {
    const st = hands[name];
    if (!st.present) { resetDwell(st); continue; }

    // 0) Estante de inventario (abajo): sacar un producto a la mano por dwell.
    //    Solo si la mano está libre (si ya sostiene algo, no interrumpimos).
    if (!st.held) {
      const cellHit = shelf.find((cell) => inRect(st.x, st.y, cell));
      if (cellHit) {
        st.dwellSymbol = null; st.dwellMs = 0; st.depositMs = 0; st.mixMs = 0;
        if (st.shelfId === cellHit.formula) {
          st.shelfMs += dtMs;
          if (st.shelfMs >= SHELF_DWELL_MS) { st.shelfMs = 0; giveIngredient(cellHit.formula); }
        } else { st.shelfId = cellHit.formula; st.shelfMs = 0; }
        continue;
      }
    }
    st.shelfId = null; st.shelfMs = 0;

    // 1) Paleta de átomos (arriba): agarrar/stackear por dwell.
    const over = tileUnder(st.x, st.y, tiles);
    if (over) {
      st.depositMs = 0; st.mixMs = 0;
      if (st.dwellSymbol === over.symbol) {
        st.dwellMs += dtMs;
        if (st.dwellMs >= DWELL_MS) {
          st.dwellMs = 0;
          if (st.held === over.symbol) st.count = Math.min(MAX_COUNT, st.count + 1);
          else { st.held = over.symbol; st.count = 1; }
        }
      } else { st.dwellSymbol = over.symbol; st.dwellMs = 0; }
      continue;
    }
    st.dwellSymbol = null; st.dwellMs = 0;

    // 2) Botón Mezclar (dwell). Solo cuenta si hay algo para mezclar y no estamos
    //    en cooldown; si no, el botón se comporta como deshabilitado (sin spam).
    if (inRect(st.x, st.y, mix)) {
      st.depositMs = 0;
      if (cauldronHasContents() && cooldown === 0) {
        st.mixMs += dtMs;
        if (st.mixMs >= MIX_DWELL_MS) { st.mixMs = 0; mezclar(); }
      } else { st.mixMs = 0; }
      continue;
    }
    st.mixMs = 0;

    // 3) Cuenco: si la mano sostiene algo y lo mete adentro, lo deposita.
    if (st.held && Math.hypot(st.x - c.cx, st.y - c.cy) <= c.r * 1.04) {
      st.depositMs += dtMs;
      if (st.depositMs >= DEPOSIT_MS) { st.depositMs = 0; deposit(st); }
      continue;
    }
    st.depositMs = 0;
  }
}

function handsAt(button: Rect): HandsAt {
  let at: HandsAt = 'unseen';
  for (const name of SLOTS) {
    const { present, x, y } = hands[name];
    if (!present) continue;
    if (inRect(x, y, button)) return 'button';
    at = 'elsewhere';
  }
  return at;
}

/** Mete lo que sostiene la mano en el cuenco y la deja libre. */
function deposit(st: HandState) {
  if (!st.held || st.count <= 0) return;
  const c = layout.cauldron();
  contents[st.held] = (contents[st.held] ?? 0) + st.count;
  invalidateCauldron(); // `contents` cambió → recalcular ids cacheados
  const color = isElement(st.held) ? ELEMENTS[st.held].color : findMolecule(st.held)?.color ?? '#a78bfa';
  particles.burst(c.cx, c.cy, color, 30, 280 * DPR);
  playChime(true);
  st.held = null; st.count = 0;
}

/** ¿El cuenco tiene al menos un ingrediente? */
function cauldronHasContents(): boolean {
  return cauldronIds().length > 0;
}

// ---------------------------------------------------------------------------
// Control manual (teclado + mouse/click) — ver manual-control.ts
// ---------------------------------------------------------------------------
/** Mete 1 unidad de `id` directo en el cuenco (sin pasar por "sostener en la mano"). */
function addToCauldron(id: IngredientId) {
  const c = layout.cauldron();
  contents[id] = (contents[id] ?? 0) + 1;
  invalidateCauldron();
  particles.burst(c.cx, c.cy, ingredientColor(id), 30, 280 * DPR);
  playChime(true);
}

/** Secuencia de foco vigente: átomos de la paleta → estante → Mezclar → Vaciar. */
function manualSequence(): ManualTarget[] {
  return buildFocusSequence(layout.tiles().length, layout.shelf(invList()).length);
}

/** Mueve el foco del modo manual con flechas/Tab (da la vuelta en los bordes). */
function moveManualFocus(direction: 1 | -1) {
  const len = manualSequence().length;
  manualFocusIndex = nextFocusIndex(manualFocusIndex, len, direction);
}

/** Ejecuta la acción del elemento con foco (Enter/click). */
function activateManualTarget(target: ManualTarget) {
  switch (target.kind) {
    case 'atom': {
      const tile = layout.tiles()[target.index];
      if (tile) addToCauldron(tile.symbol);
      return;
    }
    case 'shelf': {
      const cell = layout.shelf(invList())[target.index];
      if (cell) addToCauldron(cell.formula);
      return;
    }
    case 'mix':
      mezclar();
      return;
    case 'clear':
      clearCauldron();
      return;
    default: {
      const _exhaustive: never = target;
      return _exhaustive;
    }
  }
}

/** Activa el elemento con foco actual (no hace nada si todavía no hay foco). */
function activateManualFocus() {
  if (manualFocusIndex === null) return;
  const target = manualSequence()[manualFocusIndex];
  if (target) activateManualTarget(target);
}

/**
 * Teclado: flechas/Tab navegan la secuencia de foco, Enter/Espacio activan,
 * M/C son atajos directos a Mezclar/Vaciar (funcionan aunque no haya foco), y
 * Escape suelta el foco visual. Activo mientras el juego está corriendo,
 * tanto en modo manual como con cámara (bonus de accesibilidad: no hace falta
 * estar en modo manual para usar teclado).
 */
window.addEventListener('keydown', (e) => {
  if (!running) return;
  switch (e.key) {
    case 'ArrowRight': case 'ArrowDown':
      moveManualFocus(1); e.preventDefault(); break;
    case 'ArrowLeft': case 'ArrowUp':
      moveManualFocus(-1); e.preventDefault(); break;
    case 'Tab':
      moveManualFocus(e.shiftKey ? -1 : 1); e.preventDefault(); break;
    case 'Enter': case ' ':
      activateManualFocus(); e.preventDefault(); break;
    case 'Escape':
      manualFocusIndex = null; break;
    case 'm': case 'M':
      mezclar(); break;
    case 'c': case 'C':
      clearCauldron(); break;
    default:
      break;
  }
});

/** Mouse/touch: click directo sobre paleta, estante o botones (sin dwell). */
canvas.addEventListener('click', (e) => {
  if (!running) return;
  const rect = canvas.getBoundingClientRect();
  const px = ((e.clientX - rect.left) / rect.width) * canvas.width;
  const py = ((e.clientY - rect.top) / rect.height) * canvas.height;

  const tiles = layout.tiles();
  const tileIndex = tiles.findIndex((tl) => tileUnder(px, py, [tl]));
  if (tileIndex >= 0) { addToCauldron(tiles[tileIndex].symbol); return; }

  const cells = layout.shelf(invList());
  const cellIndex = cells.findIndex((c) => inRect(px, py, c));
  if (cellIndex >= 0) { addToCauldron(cells[cellIndex].formula); return; }

  if (inRect(px, py, layout.mixButton())) { mezclar(); return; }
  if (inRect(px, py, layout.clearButton())) { clearCauldron(); }
});

/**
 * Resuelve el cuenco con lo que tiene adentro. Los guards viven acá (no en el
 * call-site) para que las dos vías de disparo —dwell del botón y voz "mezclar"—
 * respeten el mismo cooldown y el mismo "no mezclar vacío".
 */
function mezclar() {
  if (cooldown !== 0) return;
  const c = layout.cauldron();
  if (!cauldronHasContents()) {
    showNotice(t(lang, 'emptyCauldron'), '#94a3b8');
    return;
  }
  cooldown = COOLDOWN_MS;
  const product = brew(contents);

  if (!product) {
    particles.burst(c.cx, c.cy, '#64748b', 50, 320 * DPR);
    showNotice(t(lang, 'noReaction'), '#94a3b8');
    playChime(false);
    return; // conservamos el contenido para que puedas ajustar
  }

  particles.burst(c.cx, c.cy, product.color, 180, 660 * DPR);
  playChime(true);
  floating.add(product);
  const isNew = inventory.add(product.formula);
  if (isNew) invalidateInventory(); // el estante/lexicon cacheados cambiaron
  showNotice(`${localizedName(product, lang)}${isNew ? ' ✦' : ''}`, product.color);
  clearContents();
  showInfo(product, isNew);
}

/** Vacía el cuenco con feedback (botón Vaciar). */
function clearCauldron() {
  if (!cauldronHasContents()) return;
  const c = layout.cauldron();
  particles.burst(c.cx, c.cy, '#94a3b8', 24, 240 * DPR);
  showNotice(t(lang, 'emptied'), '#94a3b8');
  clearContents();
  playChime(false);
}

/** Despacha una orden de voz a la acción correspondiente. */
function handleVoiceCommand(c: VoiceCommand) {
  if (c === 'mix') mezclar();
  else if (c === 'clear') clearCauldron();
  else if (c === 'deposit') depositByVoice('any');
  else if (c === 'deposit-left') depositByVoice('Left');
  else if (c === 'deposit-right') depositByVoice('Right');
}

/**
 * Deposita por voz lo que sostiene una mano (o cualquiera) en el cuenco, sin
 * tener que acercarla físicamente. `'any'` vacía las dos manos que tengan algo.
 */
function depositByVoice(which: SlotName | 'any') {
  const slots: SlotName[] = which === 'any' ? ['Right', 'Left'] : [which];
  let did = false;
  for (const n of slots) {
    const st = hands[n];
    if (st.held && st.count > 0) { deposit(st); did = true; }
  }
  if (!did) {
    const where = which === 'Left' ? t(lang, 'handLeft') : which === 'Right' ? t(lang, 'handRight') : t(lang, 'hands');
    showNotice(`${t(lang, 'nothingInHand')} ${where}`, '#94a3b8');
  }
}

function clearContents() {
  for (const k of Object.keys(contents)) delete contents[k];
  invalidateCauldron();
}

function showNotice(text: string, color: string) {
  notice = { text, color, age: 0 };
}

function pushToast(text: string, color: string, px: number, py: number) {
  toasts.push({ text, color, x: px / canvas.width, y: py / canvas.height, age: 0 });
}

// ---------------------------------------------------------------------------
// Traer un ingrediente a la mano (voz o estante)
// ---------------------------------------------------------------------------
/**
 * Pone `id` (átomo o producto descubierto) en una mano libre presente, o suma
 * una unidad si una mano ya lo sostiene. Sirve para la voz y para el estante.
 */
function giveIngredient(id: IngredientId) {
  const color = ingredientColor(id);
  const label = isElement(id) ? ELEMENTS[id].symbol : id;
  const order: SlotName[] = ['Right', 'Left'];
  for (const n of order) {
    const st = hands[n];
    if (st.present && st.held === id) {
      st.count = Math.min(MAX_COUNT, st.count + 1);
      ingredientFeedback(st, color, label);
      return;
    }
  }
  for (const n of order) {
    const st = hands[n];
    if (st.present && st.held === null) {
      st.held = id;
      st.count = 1;
      ingredientFeedback(st, color, label);
      return;
    }
  }
  showNotice(`${label} — ${t(lang, 'freeHand')}`, color);
}

function ingredientFeedback(st: HandState, color: string, label: string) {
  particles.burst(st.x, st.y - 40 * DPR, color, 26, 240 * DPR);
  pushToast(label, color, st.x, st.y - 96 * DPR);
  playChime(true);
}

/** Productos invocables por voz ahora: solo los ya descubiertos (nombres en 4 idiomas). */
function productLexicon(): ProductLexEntry[] {
  const out: ProductLexEntry[] = [];
  for (const formula of invList()) {
    const m = findMolecule(formula);
    if (m) out.push({ id: formula, names: allNames(m) });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Textos efímeros
// ---------------------------------------------------------------------------
function updateToasts(dtMs: number) {
  for (const t of toasts) { t.age += dtMs; t.y -= 0.00006 * dtMs; }
  for (let i = toasts.length - 1; i >= 0; i--) if (toasts[i].age > TOAST_MS) toasts.splice(i, 1);
  if (notice && (notice.age += dtMs) > TOAST_MS) notice = null;
}

// ---------------------------------------------------------------------------
// Panel de info
// ---------------------------------------------------------------------------
function showInfo(m: Molecule, isNew: boolean) {
  const elems = (Object.keys(m.composition) as ElementSymbol[])
    .filter((s) => (m.composition[s] ?? 0) > 0)
    .map((s) => {
      const el = ELEMENTS[s];
      return `<li><b style="color:${el.color}">${el.symbol}</b> ${localizedName(el, lang)} · Z=${el.atomicNumber} · ×${m.composition[s]}</li>`;
    })
    .join('');
  infoEl.innerHTML = `
    <div class="info-card" style="--accent:${m.color}">
      <div class="info-head">
        <span class="info-formula">${m.formula}</span>
        <span class="info-name">${localizedName(m, lang)}${isNew ? '&nbsp;✦' : ''}</span>
      </div>
      <p class="info-desc">${localizedDescription(m, lang)}</p>
      <div class="info-recipe">${recipeText(m.composition)}</div>
      <ul class="info-elements">${elems}</ul>
    </div>`;
  infoEl.classList.remove('hidden');
  clearTimeout(infoTimer);
  infoTimer = setTimeout(() => infoEl.classList.add('hidden'), 7000);
}

// ---------------------------------------------------------------------------
// Audio
// ---------------------------------------------------------------------------
function playChime(success: boolean) {
  if (!audioCtx) return;
  const notes = success ? [523.25, 659.25, 783.99] : [160, 120];
  notes.forEach((freq, i) => {
    const osc = audioCtx!.createOscillator();
    const gain = audioCtx!.createGain();
    osc.type = success ? 'triangle' : 'sawtooth';
    osc.frequency.value = freq;
    const t0 = audioCtx!.currentTime + i * 0.07;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(0.25, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.35);
    osc.connect(gain).connect(audioCtx!.destination);
    osc.start(t0); osc.stop(t0 + 0.4);
  });
}

// ---------------------------------------------------------------------------
// Render
// ---------------------------------------------------------------------------
function render(time: number) {
  if (use3D) scene3d.beginFrame();
  // Modo manual: no hay stream de video que dibujar (drawImage sobre un
  // <video> sin srcObject tira InvalidStateError) — fondo sólido, como idle.
  if (manualMode) { ctx.fillStyle = '#070912'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  else drawVideoMirrored();
  drawCauldron(time);
  drawFloating();
  drawPalette(time);
  drawMixButton();
  drawClearButton();
  drawShelf(time);
  drawVoiceHint();
  drawManualHint();
  drawManualFocus();
  for (const name of SLOTS) drawHand(hands[name], time);
  particles.draw(ctx);
  drawToasts();
  if (use3D) scene3d.endFrame();
}

function drawVideoMirrored() {
  ctx.save();
  ctx.translate(canvas.width, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  ctx.restore();
  ctx.fillStyle = 'rgba(5, 6, 10, 0.42)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

/** Dibuja un ingrediente (átomo o producto) centrado en (x,y). */
function drawIngredient(x: number, y: number, scale: number, id: IngredientId, time: number) {
  if (isElement(id)) {
    if (use3D) scene3d.atom(x, y, scale, id, time); else drawAtom(ctx, x, y, scale, id, time);
    return;
  }
  const m = findMolecule(id);
  if (!m) return;
  if (use3D) scene3d.molecule(x, y, scale, m, time * 0.35); else drawMolecule(ctx, x, y, scale, m);
}

/** Color representativo de un ingrediente. */
function ingredientColor(id: IngredientId): string {
  return isElement(id) ? ELEMENTS[id].color : findMolecule(id)?.color ?? '#a78bfa';
}

function drawCauldron(time: number) {
  const { cx, cy, r } = layout.cauldron();
  const ids = cauldronIds();
  const filled = ids.length > 0;

  // Halo exterior pulsante.
  const pulse = 1 + Math.sin(time * 1.8) * 0.03;
  const glow = ctx.createRadialGradient(cx, cy, r * 0.4, cx, cy, r * 1.5 * pulse);
  glow.addColorStop(0, filled ? 'rgba(167,139,250,0.30)' : 'rgba(99,102,241,0.16)');
  glow.addColorStop(1, 'rgba(15,23,42,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.5 * pulse, 0, Math.PI * 2);
  ctx.fill();

  // "Líquido" del cuenco. El gradiente solo depende de la geometría (cx,cy,r), así
  // que lo construimos una vez y lo reusamos hasta el próximo resize.
  if (!liquidGradientCache) {
    const g = ctx.createRadialGradient(cx, cy - r * 0.2, r * 0.1, cx, cy, r);
    g.addColorStop(0, 'rgba(49, 46, 90, 0.92)');
    g.addColorStop(1, 'rgba(12, 14, 30, 0.92)');
    liquidGradientCache = g;
  }
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = liquidGradientCache;
  ctx.fill();

  // Borde del cuenco.
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.lineWidth = 4 * DPR;
  ctx.strokeStyle = filled ? 'rgba(196,181,253,0.95)' : 'rgba(129,140,248,0.7)';
  ctx.stroke();

  if (!filled) {
    if (notice) { drawNotice(cx, cy, r * 1.6, r * 0.9); return; }
    ctx.fillStyle = 'rgba(214,222,235,0.92)';
    drawText(t(lang, 'cauldron'), cx - r * 0.85, cy - r * 0.25, r * 1.7, r * 0.34, 700, clamp(r * 0.16, 15 * DPR, 26 * DPR));
    ctx.fillStyle = 'rgba(186,200,220,0.95)';
    drawText(t(lang, 'cauldronHint'), cx - r * 0.85, cy + r * 0.05, r * 1.7, r * 0.22, 500, clamp(r * 0.1, 12 * DPR, 15 * DPR));
    return;
  }

  // Ingredientes acumulados, en anillo dentro del cuenco: the text goes inside the ring.
  const ringR = r * 0.74;
  const step = (Math.PI * 2) / ids.length;
  const s = Math.min(r * 0.17, 34 * DPR, ringR * step * 0.4);
  const badgeR = clamp(s * 0.5, 8 * DPR, 13 * DPR);
  ids.forEach((id, i) => {
    const a = -Math.PI / 2 + i * step + time * 0.25;
    const ix = cx + Math.cos(a) * ringR;
    const iy = cy + Math.sin(a) * ringR;
    drawIngredient(ix, iy, s, id, time);
    // Badge de cantidad.
    const n = contents[id] ?? 0;
    if (n > 1) {
      const bx = ix + s * 0.9, by = iy - s * 0.9;
      ctx.beginPath();
      ctx.arc(bx, by, badgeR, 0, Math.PI * 2);
      ctx.fillStyle = '#0f172a'; ctx.fill();
      ctx.lineWidth = 2 * DPR; ctx.strokeStyle = ingredientColor(id); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `800 ${badgeR * 1.15}px system-ui, sans-serif`;
      ctx.fillText(`×${n}`, bx, by);
    }
  });

  // Etiqueta de receta en el centro.
  const textW = r * 0.95, textH = r * 0.62;
  if (notice) { drawNotice(cx, cy, textW, textH); return; }
  const recipe = (name: (id: IngredientId) => string) =>
    ids.map((id) => `${(contents[id] ?? 0) > 1 ? `${contents[id]} ` : ''}${name(id)}`).join(' + ');
  const names = recipe((id) => ingredientLabel(id, lang));
  const readable = fitted(names, textW, textH, 600, 14 * DPR).px >= 9 * DPR;
  ctx.fillStyle = '#e2e8f0';
  drawText(readable ? names : recipe((id) => id), cx - textW / 2, cy - textH / 2, textW, textH, 600, 14 * DPR);
}

/** What just happened, in the middle of the cauldron and instead of its text. */
function drawNotice(cx: number, cy: number, w: number, h: number) {
  if (!notice) return;
  ctx.globalAlpha = Math.max(0, 1 - notice.age / TOAST_MS);
  ctx.fillStyle = notice.color;
  drawText(notice.text, cx - w / 2, cy - h / 2, w, h, 800, 38 * DPR);
  ctx.globalAlpha = 1;
}

function fitted(text: string, w: number, h: number, weight: number, maxPx: number): FittedText {
  const key = `${weight} ${maxPx} ${w} ${h} ${text}`;
  let fit = fittedTexts.get(key);
  if (!fit) {
    fit = fitText(text, w, h, maxPx, (line, px) => {
      ctx.font = canvasFont(weight, px);
      return ctx.measureText(line).width;
    });
    fittedTexts.set(key, fit);
  }
  return fit;
}

/** Draws `text` in the middle of its box, as big as it fits and never over `maxPx`. */
function drawText(
  text: string, x: number, y: number, w: number, h: number,
  weight: number, maxPx: number, align: 'left' | 'center' = 'center',
) {
  const { lines, px, lineHeight } = fitted(text, w, h, weight, maxPx);
  ctx.font = canvasFont(weight, px);
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  const lineX = align === 'left' ? x : x + w / 2;
  const firstY = y + h / 2 - ((lines.length - 1) * lineHeight) / 2;
  lines.forEach((line, i) => ctx.fillText(line, lineX, firstY + i * lineHeight));
}

function canvasFont(weight: number, px: number): string {
  return `${weight} ${px}px system-ui, sans-serif`;
}

function drawButton(rect: Rect, label: string, accent: string, progress: number, enabled: boolean) {
  roundRect(rect.x, rect.y, rect.w, rect.h, 14 * DPR);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.62)';
  ctx.fill();
  if (progress > 0) {
    ctx.save();
    roundRect(rect.x, rect.y, rect.w, rect.h, 14 * DPR);
    ctx.clip();
    ctx.fillStyle = accent + '33';
    ctx.fillRect(rect.x, rect.y, rect.w * Math.min(1, progress), rect.h);
    ctx.restore();
  }
  roundRect(rect.x, rect.y, rect.w, rect.h, 14 * DPR);
  ctx.lineWidth = 2 * DPR;
  ctx.strokeStyle = enabled ? accent : 'rgba(148,163,184,0.5)';
  ctx.stroke();
  ctx.fillStyle = enabled ? '#e5e7eb' : 'rgba(148,163,184,0.7)';
  const pad = 8 * DPR;
  drawText(label, rect.x + pad, rect.y, rect.w - 2 * pad, rect.h, 700, 20 * DPR);
}

function drawMixButton() {
  const rect = layout.mixButton();
  const progress = Math.max(hands.Left.mixMs, hands.Right.mixMs) / MIX_DWELL_MS;
  drawButton(rect, t(lang, 'mix'), '#fbbf24', progress, cauldronHasContents() && cooldown === 0);
}

function drawClearButton() {
  const rect = layout.clearButton();
  drawButton(rect, t(lang, 'empty'), '#f87171', clearHold.progress, cauldronHasContents());
}

function drawFloating() {
  for (const f of floating.items) {
    const { cx } = f.slot;
    const cy = floatingY(f);
    const scale = floatingScale(f);
    if (scale === 0) continue;
    ctx.beginPath();
    ctx.arc(cx, cy, scale * HALO_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = f.molecule.color + '22';
    ctx.fill();
    if (use3D) scene3d.molecule(cx, cy, moleculeScale(f), f.molecule, f.rot);
    else {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(f.rot);
      drawMolecule(ctx, 0, 0, moleculeScale(f), f.molecule);
      ctx.restore();
    }
    ctx.fillStyle = f.molecule.color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = canvasFont(700, scale * FORMULA_SIZE);
    ctx.fillText(f.molecule.formula, cx, cy + scale * FORMULA_Y);
  }
}

function drawPalette(time: number) {
  const tiles = layout.tiles();
  for (const t of tiles) {
    const el = ELEMENTS[t.symbol];
    roundRect(t.x, t.y, t.size, t.size, t.size * 0.18);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.5)';
    ctx.fill();
    ctx.lineWidth = 2 * DPR;
    ctx.strokeStyle = el.color;
    ctx.stroke();
    const acx = t.x + t.size / 2;
    const acy = t.y + t.size * 0.42;
    const ar = t.size * 0.3;
    if (use3D) scene3d.atom(acx, acy, ar, t.symbol, time); else drawAtom(ctx, acx, acy, ar, t.symbol, time);
    ctx.fillStyle = '#cbd5e1';
    const pad = 3 * DPR;
    drawText(localizedName(el, lang), t.x + pad, t.y + t.size * 0.77, t.size - 2 * pad, t.size * 0.22, 600, Math.max(t.size * 0.13, 11 * DPR));
  }
  // Anillo de progreso de dwell sobre el tile en foco.
  for (const name of SLOTS) {
    const st = hands[name];
    if (!st.present || !st.dwellSymbol || st.dwellMs <= 0) continue;
    const t = tiles.find((x) => x.symbol === st.dwellSymbol);
    if (!t) continue;
    const p = Math.min(1, st.dwellMs / DWELL_MS);
    ctx.beginPath();
    ctx.arc(t.x + t.size / 2, t.y + t.size / 2, t.size * 0.6, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2);
    ctx.lineWidth = 5 * DPR;
    ctx.strokeStyle = ELEMENTS[st.dwellSymbol].color;
    ctx.stroke();
  }
}

/**
 * Estante de productos descubiertos (abajo-izquierda). Es interactivo: hacés
 * dwell con una mano libre sobre una celda para sacar ese producto a la mano y
 * volver a usarlo (en el cuenco o como ingrediente de otra receta).
 */
function drawShelf(time: number) {
  const total = invList().length;
  const cells = layout.shelf(invList());
  const label = layout.shelfLabel();
  ctx.fillStyle = 'rgba(226,232,240,0.9)';
  drawText(`${t(lang, 'inventory')} (${total})`, label.x, label.y, label.w, label.h, 700, 14 * DPR, 'left');

  if (cells.length === 0) {
    const shelf = layout.emptyShelf();
    ctx.fillStyle = 'rgba(148,163,184,0.8)';
    drawText(t(lang, 'inventoryEmpty'), shelf.x, shelf.y, shelf.w, Math.min(shelf.h, 40 * DPR), 500, 13 * DPR, 'left');
    return;
  }

  for (const cell of cells) {
    const m = findMolecule(cell.formula);
    if (!m) continue;
    roundRect(cell.x, cell.y, cell.w, cell.h, 12 * DPR);
    ctx.fillStyle = 'rgba(15,23,42,0.58)';
    ctx.fill();
    ctx.lineWidth = 2 * DPR;
    ctx.strokeStyle = m.color + 'aa';
    ctx.stroke();
    const mcx = cell.x + cell.w / 2;
    const mcy = cell.y + cell.h * 0.4;
    const mscale = cell.w * 0.2;
    if (use3D) scene3d.molecule(mcx, mcy, mscale, m, time * 0.35); else drawMolecule(ctx, mcx, mcy, mscale, m);
    ctx.fillStyle = m.color;
    const pad = 3 * DPR;
    drawText(m.formula, cell.x + pad, cell.y + cell.h * 0.7, cell.w - 2 * pad, cell.h * 0.28, 700, 12 * DPR);
  }

  // Anillo de progreso de dwell sobre la celda en foco.
  for (const name of SLOTS) {
    const st = hands[name];
    if (!st.present || !st.shelfId || st.shelfMs <= 0) continue;
    const cell = cells.find((c) => c.formula === st.shelfId);
    if (!cell) continue;
    const p = Math.min(1, st.shelfMs / SHELF_DWELL_MS);
    ctx.beginPath();
    ctx.arc(cell.x + cell.w / 2, cell.y + cell.h / 2, cell.w * 0.62, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2);
    ctx.lineWidth = 4 * DPR;
    ctx.strokeStyle = findMolecule(st.shelfId)?.color ?? '#c4b5fd';
    ctx.stroke();
  }
}

/** Indicador de escucha por voz (esquina superior izquierda). */
function drawVoiceHint() {
  if (!voiceListening) return;
  const { x, y, w, h } = layout.hint();
  const iconW = 26 * DPR;
  ctx.fillStyle = 'rgba(226, 232, 240, 0.9)';
  drawText('🎙', x, y, iconW, h, 400, 20 * DPR, 'left');
  drawText(t(lang, 'voiceHint'), x + iconW, y, w - iconW, h, 600, 14 * DPR, 'left');
}

/** Hint del modo manual: en el lugar del de voz, que en este modo no se activa. */
function drawManualHint() {
  if (!manualMode) return;
  const { x, y, w, h } = layout.hint();
  ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
  drawText(t(lang, 'manualHint'), x, y, w, h, 600, 13 * DPR, 'left');
}

/** Anillo punteado sobre el elemento con foco de teclado (átomo/estante/botón). */
function drawManualFocus() {
  if (manualFocusIndex === null) return;
  const target = manualSequence()[manualFocusIndex];
  if (!target) return;
  const pad = 4 * DPR;
  let rect: Rect | null = null;
  if (target.kind === 'atom') {
    const tile = layout.tiles()[target.index];
    if (tile) rect = { x: tile.x, y: tile.y, w: tile.size, h: tile.size };
  } else if (target.kind === 'shelf') {
    const cell = layout.shelf(invList())[target.index];
    if (cell) rect = cell;
  } else if (target.kind === 'mix') {
    rect = layout.mixButton();
  } else if (target.kind === 'clear') {
    rect = layout.clearButton();
  }
  if (!rect) return;
  roundRect(rect.x - pad, rect.y - pad, rect.w + pad * 2, rect.h + pad * 2, 14 * DPR);
  ctx.save();
  ctx.setLineDash([6 * DPR, 5 * DPR]);
  ctx.lineWidth = 3 * DPR;
  ctx.strokeStyle = '#67e8f9';
  ctx.stroke();
  ctx.restore();
}

function drawHand(st: HandState, time: number) {
  if (!st.present) return;
  ctx.beginPath();
  ctx.arc(st.x, st.y, 9 * DPR, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.fill();
  if (st.held && st.count > 0) {
    const rad = 42 * DPR;
    const cx = st.x;
    const cy = st.y - rad - 26 * DPR;
    drawIngredient(cx, cy, rad, st.held, time);
    if (st.count > 1) {
      const bx = cx + rad * 0.8, by = cy - rad * 0.8;
      ctx.beginPath();
      ctx.arc(bx, by, 16 * DPR, 0, Math.PI * 2);
      ctx.fillStyle = '#0f172a'; ctx.fill();
      ctx.lineWidth = 2 * DPR;
      ctx.strokeStyle = ingredientColor(st.held); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `800 ${18 * DPR}px system-ui, sans-serif`;
      ctx.fillText(`×${st.count}`, bx, by);
    }
  }
  // Anillo de progreso de depósito al estar sobre el cuenco.
  if (st.depositMs > 0) {
    const p = Math.min(1, st.depositMs / DEPOSIT_MS);
    ctx.beginPath();
    ctx.arc(st.x, st.y, 22 * DPR, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2);
    ctx.lineWidth = 4 * DPR;
    ctx.strokeStyle = '#c4b5fd';
    ctx.stroke();
  }
}

function drawToasts() {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const t of toasts) {
    const a = 1 - t.age / TOAST_MS;
    ctx.globalAlpha = Math.max(0, a);
    ctx.fillStyle = t.color;
    ctx.font = `800 ${38 * DPR}px system-ui, sans-serif`;
    ctx.fillText(t.text, t.x * canvas.width, t.y * canvas.height);
  }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function roundRect(x: number, y: number, w: number, h: number, radius: number) {
  const r = Math.min(radius, w / 2, h / 2); // with a larger one, arcTo draws loops at the corners
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---------------------------------------------------------------------------
// Pantalla "viva" detrás del overlay de permisos (idle, sin cámara)
// ---------------------------------------------------------------------------
function renderIdle(time: number) {
  if (use3D) scene3d.beginFrame();
  ctx.fillStyle = '#070912';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  drawCauldron(time);
  drawFloating();
  drawPalette(time);
  if (use3D) scene3d.endFrame();
}
function idleLoop(now: number) {
  if (running) return;
  const dt = msSinceLastFrame(now) / 1000;
  lastTime = now;
  floating.update(dt, false);
  renderIdle(now / 1000);
  requestAnimationFrame(idleLoop);
}

// Pintada inicial del overlay en el idioma por defecto (inglés). Se hace acá, al
// final del módulo, para que `running` y demás estado ya estén inicializados:
// applyLang los lee y, antes, esto tiraba "Cannot access 'running' before init".
applyLang(lang);

// Moléculas de muestra flotando como ambiente.
for (let i = 0; i < 3; i++) {
  floating.add(MOLECULES[(i * 3) % MOLECULES.length]);
}
lastTime = performance.now();
requestAnimationFrame(idleLoop);

// Lectura de métricas para diagnóstico (solo DEV).
if (import.meta.env.DEV) {
  (window as unknown as { __perf: () => unknown }).__perf = () => ({
    fps: +perfFps.toFixed(1),
    frameMs: +perfFrameMs.toFixed(2),
    detectHz: +perfDetectHz.toFixed(1),
    running,
  });
}
