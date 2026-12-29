/** The page: puts together the camera, the hand, the voice, the mouse, the experiment and its drawing. */
import './page.css';
import type { ElementSymbol } from '../chemistry';
import { HandTracker } from '../hands';
import { isAtomSymbol } from './bonding';
import { Camera } from './camera';
import { chosen, remember } from './chosen';
import { find } from './dom';
import { FaceTracker } from './face-tracker';
import { Head } from './head';
import { Hint, type HintKey } from './hint';
import { Lab, type LabEvent } from './lab';
import { Listener, type Hearing } from './listener';
import { NameTag } from './names';
import { Palms } from './palms';
import { PeriodicTable } from './periodic-table';
import { Sounds } from './sounds';
import { pixelsToRoom, stageBeforeCamera, stageFor, USUAL_CAMERA_ASPECT, type Point, type Stage } from './stage';
import type { Lost } from './start/preparation';
import { Start } from './start/start';
import type { Way } from './start/steps';
import { PAGE_LANGS, pageLang, speechLocale, TEXTS, type PageLang } from './texts';
import { LabView } from './view/lab-view';
import { Watch } from './watch';

/** After a pause (another tab, a slow computer) nothing jumps. */
const LONGEST_FRAME_S = 0.05;
const LONGEST_WAIT_S = 1;
/**
 * With the graphics card busy the worker can take a long time to start, and what comes after
 * giving up on it is a game that moves in jumps until the page is loaded again.
 */
const WORKER_START_LIMIT_MS = 45_000;
/**
 * To hold something out is to point at the camera, and that is how MediaPipe loses a hand.
 * With this it saw 99 % of the hardest poses of a drawn hand, against 90 %. With less, it goes on
 * seeing for a while a hand that left.
 */
const TRACKING_CONFIDENCE = 0.35;
/** How long the last thing it heard stays on the screen. */
const HEARD_SHOWN_MS = 3500;
const LONGEST_HEARD = 40;
/** Without a camera this is the palm, until the mouse drags what is in it. */
const PALM_WITHOUT_CAMERA: Point = { x: 0, y: 2 };
/** From the middle of what is in the hand to the mouse. */
const DRAG_REACH = 2;

const stageEl = find('#stage', HTMLElement);
const video = find('#camera', HTMLVideoElement);
const canvas = find('#lab', HTMLCanvasElement);
const resetButton = find('#reset', HTMLButtonElement);
const panelEl = find('#panel', HTMLElement);
const tableEl = find('#table', HTMLElement);
const hintEl = find('#hint', HTMLElement);
const hearingEl = find('#hearing', HTMLElement);
const heardEl = find('#heard', HTMLElement);
const langsEl = find('#langs', HTMLElement);

let lang: PageLang = chosen('lang', PAGE_LANGS) ?? pageLang(navigator.languages);
let stage: Stage = stageBeforeCamera(innerWidth, innerHeight);
let sounds: Sounds | null = null;
/** `null` until the person starts. */
let hint: Hint | null = null;
/** What stopped on its own, and since then the mouse is what is left. */
let lost: Lost | null = null;
let hearing: Hearing = 'off';
/** Where the panel ends, in pixels of the stage. */
const panel = { right: 0, bottom: 0 };

const lab = new Lab(react);
const nameTag = new NameTag(stageEl);
const table = new PeriodicTable(tableEl, callAtom);
const handTracker = new HandTracker({
  workerInitTimeoutMs: WORKER_START_LIMIT_MS, trackingConfidence: TRACKING_CONFIDENCE,
});
const palms = new Palms();
const faceTracker = new FaceTracker(WORKER_START_LIMIT_MS, () => goOnWithout('detectorLost'));
const head = new Head();
const watch = new Watch({
  hand: {
    detector: handTracker,
    finder: palms,
    update: (aspect, nowMs) => palms.update(handTracker.hands, aspect, nowMs),
    // With a hand there is nothing to forget: an empty one gives its turn to the one that reaches out more.
    forget: () => {},
  },
  head: {
    detector: faceTracker,
    finder: head,
    update: (aspect, nowMs) => head.update(faceTracker.face, aspect, nowMs),
    forget: () => {
      faceTracker.forget();
      head.forget();
    },
  },
}, 'hand');
const listener = new Listener({ onElement: callAtom, onHeard: showHeard, onChange: changeHearing });
const camera = new Camera(video, () => goOnWithout('cameraLost'));
const view = createView();
const start = new Start(
  { camera, video, watch, canDraw: view !== null, canHear: Listener.isSupported },
  { onLang: changeLang, onPress: openSound, onPlay: play },
  lang,
);

function react(event: LabEvent): void {
  view?.react(event);
  sounds?.play(event);
  hint?.learn(event);
}

/** Named or pressed. */
function callAtom(symbol: ElementSymbol): void {
  if (!hint) return;
  table.flash(symbol);
  hint.understand();
  if (isAtomSymbol(symbol)) lab.hand.name(symbol);
  else hint.askForMissing();
}

function createView(): LabView | null {
  try {
    return new LabView(canvas);
  } catch (err) {
    console.error(err);
    return null;
  }
}

// --- What the person reads ---------------------------------------------------

function paintTexts(): void {
  const texts = TEXTS[lang];
  document.documentElement.lang = lang;
  document.title = texts.title;
  resetButton.textContent = texts.reset;
  tableEl.setAttribute('aria-label', texts.table);
  table.paint(lang);
  for (const button of langButtons) button.setAttribute('aria-pressed', String(button.lang === lang));
  start.paint(lang);
  paintHint();
  paintHearing();
}

/** They stay the same ones, so that the keyboard does not lose its place when one is pressed. */
const langButtons = PAGE_LANGS.map((each) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.lang = each;
  button.textContent = each.toUpperCase();
  button.addEventListener('click', () => changeLang(each));
  langsEl.append(button);
  return button;
});

function changeLang(choice: PageLang): void {
  lang = choice;
  remember('lang', choice);
  paintTexts();
  if (hearing === 'off') return;
  // Also after it gave up: it is a way to try again.
  hint?.listenAgain();
  listen();
}

function hintNow(): string {
  if (lost) return TEXTS[lang][lost];
  const key: HintKey | null = hint?.current ?? null;
  if (!key) return '';
  const { hints, headHints } = TEXTS[lang];
  return (hint?.withCamera && watch.playWith === 'head' && headHints[key]) || hints[key];
}

function paintHint(): void {
  const text = hintNow();
  if (hintEl.textContent === text) return;
  hintEl.textContent = text;
  measurePanel();
}

function measurePanel(): void {
  const { left, top } = stageEl.getBoundingClientRect();
  const { right, bottom } = panelEl.getBoundingClientRect();
  panel.right = right - left;
  panel.bottom = bottom - top;
}

// --- The voice ---------------------------------------------------------------

let forgetHeard: ReturnType<typeof setTimeout> | undefined;

function changeHearing(now: Hearing): void {
  hearing = now;
  if (hint) hint.canSpeak = now === 'listening' || now === 'off';
  paintHearing();
}

function paintHearing(): void {
  clearTimeout(forgetHeard);
  hearingEl.hidden = hearing === 'off';
  hearingEl.classList.remove('heard');
  hearingEl.classList.toggle('deaf', hearing !== 'listening');
  heardEl.textContent = hearing === 'off' ? '' : TEXTS[lang].hearing[hearing];
  measurePanel();
}

/** What it heard, right or wrong: it is how the person knows whether to say it again. */
function showHeard(text: string): void {
  if (!text) return;
  hint?.hear();
  paintHearing();
  hearingEl.classList.add('heard');
  heardEl.textContent = `«${text.length > LONGEST_HEARD ? `…${text.slice(-LONGEST_HEARD)}` : text}»`;
  forgetHeard = setTimeout(paintHearing, HEARD_SHOWN_MS);
}

function listen(): void {
  if (hint?.withCamera && !document.hidden) listener.start(speechLocale(lang, navigator.languages));
}

// Nobody expects a page that is not in sight to go on listening.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) listener.stop();
  else listen();
});

// --- Playing -----------------------------------------------------------------

function openSound(): void {
  sounds ??= new Sounds(new AudioContext());
}

function play(way: Way): void {
  if (hint) return;
  const withCamera = way !== 'mouse';
  hint = new Hint(withCamera);
  lost = null;
  document.body.classList.add('playing');
  document.body.classList.toggle('with-camera', withCamera);
  fitStage();
  lab.isOverHead = way === 'head';
  lab.reset();
  if (withCamera) listen();
  else playWithMouse(hint);
}

function goOnWithout(what: Lost): void {
  if (!hint) {
    start.lose(what);
    return;
  }
  lost = what;
  document.body.classList.remove('with-camera');
  start.release();
  playWithMouse(hint);
}

function playWithMouse(hint: Hint): void {
  hint.withCamera = false;
  lab.isOverHead = false;
  listener.stop();
  const { palm } = lab.hand;
  // After losing the camera, what was in the hand stays where it was.
  if (!lab.hand.body) palm.position.set(PALM_WITHOUT_CAMERA.x, PALM_WITHOUT_CAMERA.y, 0);
  lab.hand.restPalm();
}

resetButton.addEventListener('click', () => {
  lab.reset();
  watch.forget();
  if (hint && !hint.withCamera) playWithMouse(hint);
});

// --- The mouse ---------------------------------------------------------------

const mouse: Point = { x: 0, y: 0 };
let isDragging = false;

function followMouse(event: PointerEvent): void {
  const box = stageEl.getBoundingClientRect();
  pixelsToRoom(stage, event.clientX - box.left, event.clientY - box.top, mouse);
  const { palm } = lab.hand;
  if (isDragging) palm.position.set(mouse.x, mouse.y, 0);
  const isNear = lab.isHandBusy && Math.hypot(mouse.x - palm.position.x, mouse.y - palm.position.y) < DRAG_REACH;
  stageEl.style.cursor = isDragging ? 'grabbing' : isNear && !hint?.withCamera ? 'grab' : 'default';
}

stageEl.addEventListener('pointerdown', (event) => {
  if (!event.isPrimary || event.button !== 0) return;
  followMouse(event);
  if (stageEl.style.cursor !== 'grab') return;
  isDragging = true;
  stageEl.setPointerCapture(event.pointerId);
  followMouse(event);
});
stageEl.addEventListener('pointermove', (event) => { if (event.isPrimary) followMouse(event); });
for (const type of ['pointerup', 'pointercancel'] as const) {
  stageEl.addEventListener(type, (event) => {
    if (!event.isPrimary) return;
    isDragging = false;
    followMouse(event);
  });
}

// --- Every frame -------------------------------------------------------------

function fitStage(): void {
  stage = hint
    ? stageFor(innerWidth, innerHeight, camera.aspect ?? USUAL_CAMERA_ASPECT)
    : stageBeforeCamera(innerWidth, innerHeight);
  stageEl.style.width = `${stage.width}px`;
  stageEl.style.height = `${stage.height}px`;
  // For what stands next to the candle before the game: a hundredth of the room.
  document.body.style.setProperty('--c', `${stage.height / 100}px`);
  stageEl.classList.toggle('framed', stage.width < innerWidth - 1);
  view?.resize(stage);
  measurePanel();
}

let lastFrameMs = performance.now();

function frame(nowMs: number): void {
  requestAnimationFrame(frame);
  const passedS = Math.max(0, nowMs - lastFrameMs) / 1000;
  const dt = Math.min(LONGEST_FRAME_S, passedS);
  lastFrameMs = nowMs;
  if (hint?.withCamera) {
    watch.step(lab, stage, camera.isLive ? video : null, camera.aspect ?? USUAL_CAMERA_ASPECT, nowMs);
  }
  if (dt > 0) lab.step(dt);
  if (hint) {
    hint.hasHand = lab.hand.palm.present;
    hint.isWaitingForHand = lab.hand.isWaitingForHand;
    hint.hasGas = lab.hasGas;
    hint.holdsWater = lab.water.isHeld;
    // The person waits in real time, also when the drawing cannot keep up. Another tab does not count.
    hint.step(Math.min(LONGEST_WAIT_S, passedS));
    paintHint();
  }
  view?.draw(lab, dt);
  nameTag.draw(lab.hand.body, stage, panel, lang);
}

addEventListener('resize', fitStage);
video.addEventListener('resize', fitStage);
addEventListener('pagehide', () => {
  listener.stop();
  start.release();
});
// Coming back with the browser's own arrow shows the page as it was, without its camera.
addEventListener('pageshow', (event) => { if (event.persisted) location.reload(); });

fitStage();
paintTexts();
requestAnimationFrame(frame);
