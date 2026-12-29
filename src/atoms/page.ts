/** The page: puts together the camera, the hand, the voice, the mouse, the experiment and its drawing. */
import './page.css';
import type { ElementSymbol } from '../chemistry';
import { HandTracker } from '../hands';
import { StartFlow } from '../start-flow';
import { describeStart, type DetectorProgress } from '../start-status';
import { isAtomSymbol } from './bonding';
import { Camera } from './camera';
import { chosenLang, rememberLang } from './chosen-lang';
import { followHand } from './follow-hand';
import { Hint, type HintKey } from './hint';
import { Lab, type LabEvent } from './lab';
import { Listener, type Hearing } from './listener';
import { NameTag } from './names';
import { Palms } from './palms';
import { PeriodicTable } from './periodic-table';
import { Sounds } from './sounds';
import { pixelsToRoom, stageFor, USUAL_CAMERA_ASPECT, type Point, type Stage } from './stage';
import { LANG_NAMES, PAGE_LANGS, pageLang, speechLocale, TEXTS, type PageLang } from './texts';
import { LabView } from './view/lab-view';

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
/** If the first answer of the detector takes longer, the game starts without it. */
const LONGEST_WARM_UP_MS = 15_000;
const WARM_UP_STEP_MS = 50;
/** How long the last thing it heard stays on the screen. */
const HEARD_SHOWN_MS = 3500;
const LONGEST_HEARD = 40;
/** Without a camera this is the palm, until the mouse drags what is in it. */
const PALM_WITHOUT_CAMERA: Point = { x: 0, y: 2 };
/** From the middle of what is in the hand to the mouse. */
const DRAG_REACH = 2;

function find<T extends Element>(selector: string, type: new () => T): T {
  const element = document.querySelector(selector);
  if (!(element instanceof type)) throw new Error(`The page has no ${selector}`);
  return element;
}

const stageEl = find('#stage', HTMLElement);
const video = find('#camera', HTMLVideoElement);
const canvas = find('#lab', HTMLCanvasElement);
const startEl = find('#start', HTMLElement);
const startButton = find('#start-camera', HTMLButtonElement);
const mouseButton = find('#start-mouse', HTMLButtonElement);
const statusEl = find('#status', HTMLElement);
const progressEl = find('#progress', HTMLProgressElement);
const resetButton = find('#reset', HTMLButtonElement);
const panelEl = find('#panel', HTMLElement);
const tableEl = find('#table', HTMLElement);
const hintEl = find('#hint', HTMLElement);
const hearingEl = find('#hearing', HTMLElement);
const heardEl = find('#heard', HTMLElement);
const langsEl = find('#langs', HTMLElement);
const startLangsEl = find('#start-langs', HTMLElement);

let lang: PageLang = chosenLang() ?? pageLang(navigator.languages);
let stage: Stage = stageFor(innerWidth, innerHeight, USUAL_CAMERA_ASPECT);
let sounds: Sounds | null = null;
/** `null` until the person starts. */
let hint: Hint | null = null;
let cameraWasLost = false;
let hearing: Hearing = 'off';
/** Where the panel ends, in pixels of the stage. */
const panel = { right: 0, bottom: 0 };

const lab = new Lab(react);
const nameTag = new NameTag(stageEl);
const table = new PeriodicTable(tableEl, callAtom);
const tracker = new HandTracker({
  workerInitTimeoutMs: WORKER_START_LIMIT_MS, trackingConfidence: TRACKING_CONFIDENCE,
});
const palms = new Palms();
const listener = new Listener({ onElement: callAtom, onHeard: showHeard, onChange: changeHearing });
const camera = new Camera(video, () => {
  cameraWasLost = true;
  document.body.classList.remove('with-camera');
  if (!hint) return;
  tracker.dispose();
  playWithMouse(hint);
});
const startFlow = new StartFlow(prepareHands, paintStart);
const view = createView();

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
    return new LabView(canvas, lab);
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
  find('#title', HTMLElement).textContent = texts.title;
  find('#lead', HTMLElement).textContent = texts.lead;
  find('#privacy', HTMLElement).textContent = texts.privacy;
  find('#speak-in', HTMLElement).textContent = texts.speakIn;
  startButton.textContent = texts.start;
  mouseButton.textContent = texts.mouse;
  resetButton.textContent = texts.reset;
  tableEl.setAttribute('aria-label', texts.table);
  table.paint(lang);
  for (const button of langButtons) button.setAttribute('aria-pressed', String(button.lang === lang));
  paintStart();
  paintHint();
  paintHearing();
}

/** They stay the same ones, so that the keyboard does not lose its place when one is pressed. */
const langButtons = PAGE_LANGS.flatMap((each) => [
  langButton(startLangsEl, each, LANG_NAMES[each]),
  langButton(langsEl, each, each.toUpperCase()),
]);

function langButton(parent: HTMLElement, choice: PageLang, text: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.lang = choice;
  button.textContent = text;
  button.addEventListener('click', () => {
    lang = choice;
    rememberLang(choice);
    paintTexts();
    if (hearing === 'off') return;
    // Also after it gave up: it is a way to try again.
    hint?.listenAgain();
    listen();
  });
  parent.append(button);
  return button;
}

function paintStart(): void {
  if (!view) {
    statusEl.textContent = TEXTS[lang].noWebGL;
    statusEl.classList.add('error');
    startButton.disabled = mouseButton.disabled = true;
    return;
  }
  const { text, isError, fraction } = describeStart(startFlow.state, lang);
  statusEl.textContent = text;
  statusEl.classList.toggle('error', isError);
  progressEl.hidden = fraction === null;
  progressEl.value = fraction ?? 0;
}

function hintNow(): string {
  if (cameraWasLost) return TEXTS[lang].cameraLost;
  const key: HintKey | null = hint?.current ?? null;
  return key ? TEXTS[lang].hints[key] : '';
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

// --- Starting ----------------------------------------------------------------

startButton.addEventListener('click', async () => {
  startButton.disabled = true;
  cameraWasLost = false;
  openSound();
  const playing = await startFlow.start(() => camera.open(Listener.isSupported), () => play(true));
  if (playing) return;
  camera.close();
  startButton.disabled = false;
});

mouseButton.addEventListener('click', () => {
  openSound();
  // The camera or the detector may still be on their way.
  tracker.dispose();
  camera.close();
  play(false);
});

/**
 * The detector says that it is ready, and then its first answer takes seconds while the
 * graphics card prepares. That wait goes here and not with the hands already in the air.
 */
async function prepareHands(onProgress: (progress: DetectorProgress) => void): Promise<void> {
  await tracker.init((progress) => { if (progress.phase !== 'ready') onProgress(progress); });
  const answersBefore = tracker.resultCount;
  let waitedMs = 0;
  // Without a time limit while there is no image: the person may be answering about the camera.
  // If they say no, it stays ready for the next time that they press.
  while (!hint && tracker.resultCount === answersBefore && waitedMs < LONGEST_WARM_UP_MS) {
    if (cameraWasLost) {
      // The next try starts another one.
      tracker.dispose();
      throw new Error('The camera stopped before the game started');
    }
    if (camera.isLive) {
      tracker.pump(video, performance.now());
      waitedMs += WARM_UP_STEP_MS;
    }
    await new Promise((resolve) => setTimeout(resolve, WARM_UP_STEP_MS));
  }
  onProgress({ phase: 'ready' });
}

function openSound(): void {
  sounds ??= new Sounds(new AudioContext());
}

function play(withCamera: boolean): void {
  if (hint) return;
  hint = new Hint(withCamera);
  cameraWasLost = false;
  document.body.classList.add('playing');
  document.body.classList.toggle('with-camera', withCamera);
  startEl.inert = true;
  fitStage();
  lab.reset();
  if (withCamera) listen();
  else playWithMouse(hint);
}

function playWithMouse(hint: Hint): void {
  hint.withCamera = false;
  listener.stop();
  const { palm } = lab.hand;
  // After losing the camera, what was in the hand stays where it was.
  if (!lab.hand.body) palm.position.set(PALM_WITHOUT_CAMERA.x, PALM_WITHOUT_CAMERA.y, 0);
  lab.hand.restPalm();
}

resetButton.addEventListener('click', () => {
  lab.reset();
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
  stage = stageFor(innerWidth, innerHeight, camera.aspect ?? USUAL_CAMERA_ASPECT);
  stageEl.style.width = `${stage.width}px`;
  stageEl.style.height = `${stage.height}px`;
  stageEl.classList.toggle('framed', stage.width < innerWidth - 1);
  view?.resize(stage);
  measurePanel();
}

let lastFrameMs = performance.now();
let lastResult = 0;

function frame(nowMs: number): void {
  requestAnimationFrame(frame);
  const passedS = Math.max(0, nowMs - lastFrameMs) / 1000;
  const dt = Math.min(LONGEST_FRAME_S, passedS);
  lastFrameMs = nowMs;
  if (hint?.withCamera) watchHands(nowMs);
  if (dt > 0) lab.step(dt);
  if (hint) {
    hint.hasHand = lab.hand.palm.present;
    hint.isWaitingForHand = lab.hand.isWaitingForHand;
    hint.hasGas = lab.hasGas;
    // The person waits in real time, also when the drawing cannot keep up. Another tab does not count.
    hint.step(Math.min(LONGEST_WAIT_S, passedS));
    paintHint();
  }
  view?.draw(lab, dt);
  nameTag.draw(lab.hand.body, stage, panel, lang);
}

function watchHands(nowMs: number): void {
  if (camera.isLive) tracker.pump(video, nowMs);
  if (tracker.resultCount !== lastResult) {
    lastResult = tracker.resultCount;
    palms.update(tracker.hands, camera.aspect ?? USUAL_CAMERA_ASPECT, nowMs);
  }
  followHand(lab, palms, stage, nowMs);
}

addEventListener('resize', fitStage);
video.addEventListener('resize', fitStage);
addEventListener('pagehide', () => {
  listener.stop();
  camera.close();
  tracker.dispose();
});
// Coming back with the browser's own arrow shows the page as it was, without its camera.
addEventListener('pageshow', (event) => { if (event.persisted) location.reload(); });

fitStage();
paintTexts();
requestAnimationFrame(frame);
