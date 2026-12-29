/** The page: puts together the camera, the hand, the voice, the mouse, the experiment and its drawing. */
import './page.css';
import type { ElementSymbol } from '../chemistry';
import { HandTracker } from '../hands';
import { DetectorStartError } from '../media-errors';
import { StartFlow } from '../start-flow';
import { describeStart, type DetectorProgress } from '../start-status';
import { isAtomSymbol } from './bonding';
import { Camera } from './camera';
import { chosen, remember } from './chosen';
import { FaceTracker } from './face-tracker';
import { Head } from './head';
import { Hint, type HintKey } from './hint';
import { Lab, type LabEvent } from './lab';
import { Listener, type Hearing } from './listener';
import { NameTag } from './names';
import { Palms } from './palms';
import { PeriodicTable } from './periodic-table';
import { PLAY_WITH } from './place';
import { Sounds } from './sounds';
import { pixelsToRoom, stageFor, USUAL_CAMERA_ASPECT, type Point, type Stage } from './stage';
import { LANG_NAMES, PAGE_LANGS, pageLang, speechLocale, TEXTS, type PageLang } from './texts';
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
const startWithEl = find('#start-with', HTMLElement);

let lang: PageLang = chosen('lang', PAGE_LANGS) ?? pageLang(navigator.languages);
let stage: Stage = stageFor(innerWidth, innerHeight, USUAL_CAMERA_ASPECT);
let sounds: Sounds | null = null;
/** `null` until the person starts. */
let hint: Hint | null = null;
/** What stopped on its own, and since then the mouse is what is left. */
let lost: 'cameraLost' | 'detectorLost' | null = null;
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
}, chosen('play-with', PLAY_WITH) ?? 'hand');
const listener = new Listener({ onElement: callAtom, onHeard: showHeard, onChange: changeHearing });
const camera = new Camera(video, () => goOnWithout('cameraLost'));
let startFlow = new StartFlow(prepareDetector, paintStart);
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
  find('#lead', HTMLElement).textContent = texts.lead[watch.playWith];
  find('#play-with', HTMLElement).textContent = texts.playWith;
  find('#privacy', HTMLElement).textContent = texts.privacy;
  find('#speak-in', HTMLElement).textContent = texts.speakIn;
  startButton.textContent = texts.start;
  mouseButton.textContent = texts.mouse;
  resetButton.textContent = texts.reset;
  tableEl.setAttribute('aria-label', texts.table);
  table.paint(lang);
  for (const button of langButtons) button.setAttribute('aria-pressed', String(button.lang === lang));
  PLAY_WITH.forEach((each, i) => {
    withButtons[i].textContent = texts.playWithNames[each];
    withButtons[i].setAttribute('aria-pressed', String(each === watch.playWith));
  });
  paintStart();
  paintHint();
  paintHearing();
}

/** They stay the same ones, so that the keyboard does not lose its place when one is pressed. */
const langButtons = PAGE_LANGS.flatMap((each) => [
  langButton(startLangsEl, each, LANG_NAMES[each]),
  langButton(langsEl, each, each.toUpperCase()),
]);

const withButtons = PLAY_WITH.map((each) => optionButton(startWithEl, () => {
  if (!watch.choose(each)) return;
  remember('play-with', each);
  // What it knew was about the other detector.
  startFlow = new StartFlow(prepareDetector, paintStart);
  paintTexts();
}));

function langButton(parent: HTMLElement, choice: PageLang, text: string): HTMLButtonElement {
  const button = optionButton(parent, () => {
    lang = choice;
    remember('lang', choice);
    paintTexts();
    if (hearing === 'off') return;
    // Also after it gave up: it is a way to try again.
    hint?.listenAgain();
    listen();
  });
  button.lang = choice;
  button.textContent = text;
  return button;
}

function optionButton(parent: HTMLElement, choose: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.addEventListener('click', choose);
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
  const { text, isError, fraction } = describeStart(startFlow.state, lang, watch.playWith === 'head' ? TEXTS[lang].headStart : {});
  statusEl.textContent = text;
  statusEl.classList.toggle('error', isError);
  progressEl.hidden = fraction === null;
  progressEl.value = fraction ?? 0;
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

// --- Starting ----------------------------------------------------------------

function letChoose(canChoose: boolean): void {
  for (const button of [startButton, ...withButtons]) button.disabled = !canChoose;
}

startButton.addEventListener('click', async () => {
  letChoose(false);
  lost = null;
  openSound();
  const playing = await startFlow.start(() => camera.open(Listener.isSupported), () => play(true));
  if (playing) return;
  camera.close();
  letChoose(true);
});

mouseButton.addEventListener('click', () => {
  openSound();
  // The camera or the detector may still be on their way.
  watch.detector.dispose();
  camera.close();
  play(false);
});

/**
 * The detector says that it is ready, and then its first answer takes seconds while the
 * graphics card prepares. That wait goes here and not with the hands already in the air.
 */
async function prepareDetector(onProgress: (progress: DetectorProgress) => void): Promise<void> {
  const { detector } = watch;
  // What stopped before says nothing about the one that starts now.
  lost = null;
  await detector.init((progress) => { if (progress.phase !== 'ready') onProgress(progress); });
  const answersBefore = detector.resultCount;
  let waitedMs = 0;
  // Without a time limit while there is no image: the person may be answering about the camera.
  // If they say no, it stays ready for the next time that they press.
  while (
    !lost && !hint && watch.detector === detector && detector.resultCount === answersBefore && waitedMs < LONGEST_WARM_UP_MS
  ) {
    if (camera.isLive) {
      detector.pump(video, performance.now());
      waitedMs += WARM_UP_STEP_MS;
    }
    await new Promise((resolve) => setTimeout(resolve, WARM_UP_STEP_MS));
  }
  if (lost) {
    // The next try starts another one.
    detector.dispose();
    const reason = 'It stopped before the game started';
    throw lost === 'detectorLost' ? new DetectorStartError(reason) : new Error(reason);
  }
  onProgress({ phase: 'ready' });
}

function openSound(): void {
  sounds ??= new Sounds(new AudioContext());
}

function play(withCamera: boolean): void {
  if (hint) return;
  hint = new Hint(withCamera);
  lost = null;
  document.body.classList.add('playing');
  document.body.classList.toggle('with-camera', withCamera);
  startEl.inert = true;
  fitStage();
  lab.isOverHead = withCamera && watch.playWith === 'head';
  lab.reset();
  if (withCamera) listen();
  else playWithMouse(hint);
}

function goOnWithout(what: NonNullable<typeof lost>): void {
  lost = what;
  document.body.classList.remove('with-camera');
  if (!hint) return;
  camera.close();
  watch.detector.dispose();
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
  stage = stageFor(innerWidth, innerHeight, camera.aspect ?? USUAL_CAMERA_ASPECT);
  stageEl.style.width = `${stage.width}px`;
  stageEl.style.height = `${stage.height}px`;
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
  camera.close();
  watch.detector.dispose();
});
// Coming back with the browser's own arrow shows the page as it was, without its camera.
addEventListener('pageshow', (event) => { if (event.persisted) location.reload(); });

fitStage();
paintTexts();
requestAnimationFrame(frame);
