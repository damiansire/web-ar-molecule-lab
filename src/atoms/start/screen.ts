/** Draws the step of the start where the person is, and tells what they press. */
import './start.css';
import { ELEMENTS, localizedName } from '../../chemistry';
import type { AtomSymbol } from '../bonding';
import { find } from '../dom';
import type { PlayWith } from '../place';
import { LANG_NAMES, PAGE_LANGS, TEXTS, type PageLang } from '../texts';
import { Acts } from './acts';
import { drawHand } from './drawings/hand';
import { drawHead } from './drawings/head';
import { drawMouse } from './drawings/mouse';
import { SHARED_COLORS } from './drawings/shapes';
import {
  BACK_ICON, CANDLESTICK, CANDLESTICK_BACK, drawBrowserQuestion, drawNeeds, drawTrouble, SLEEPING_CAMERA,
  UNLIT_CANDLE,
} from './drawings/small';
import type { LastTime } from './last-time';
import { WAYS, type Step, type Wait, type Way } from './steps';
import { SPOKEN, startTexts, type Message, type Reader, type StartTexts } from './texts';

export interface Shown {
  readonly step: Step;
  /** Of the page. */
  readonly lang: PageLang;
  readonly wait: Wait;
  /** `null` for who comes for the first time. */
  readonly last: LastTime | null;
}

export interface Presses {
  readonly choose: (way: Way) => void;
  readonly goOn: (last: LastTime) => void;
  readonly speak: (lang: PageLang) => void;
  readonly agreeWithoutVoice: () => void;
  readonly retry: () => void;
  readonly back: () => void;
  readonly changePageLang: (lang: PageLang) => void;
}

/** What the start needs from whatever shows it. */
export interface Screen {
  paint(shown: Shown): void;
  /** The game is on: nothing of the start is seen or heard any more. */
  leave(): void;
}

const DRAW: Readonly<Record<Way, () => string>> = { hand: drawHand, head: drawHead, mouse: drawMouse };
const NEXT: Readonly<Record<string, 1 | -1>> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

export class StartScreen implements Screen {
  private readonly presses: Presses;
  private readonly root = find('#start', HTMLElement);
  private readonly welcome = this.part('#welcome');
  private readonly title = this.part('#title');
  private readonly lead = this.part('#lead');
  private readonly ways = this.part('#ways');
  private readonly asLastTime = this.part('#as-last-time');
  private readonly goOn = this.button('#go-on');
  private readonly talk = this.part('#talk');
  private readonly question = this.part('#question');
  private readonly note = this.part('#note');
  private readonly progress = find('#progress', HTMLProgressElement);
  private readonly spoken = this.part('#spoken');
  private readonly agree = this.button('#agree');
  private readonly privacy = this.part('#privacy');
  private readonly browserQuestion = this.part('#browser-question');
  private readonly lesson = this.part('#lesson');
  private readonly retry = this.button('#retry');
  /** The way out of a wait or of a failure. The drawing that is chosen at first is in `wayButtons`. */
  private readonly mouseInstead = this.button('#start-mouse');
  private readonly trouble = this.part('#trouble');
  private readonly back = this.button('#back');
  private readonly langs = this.part('#start-langs');
  private readonly status = this.part('#status');
  private readonly wayButtons: Readonly<Record<Way, HTMLButtonElement>>;
  private readonly langButtons: readonly HTMLButtonElement[];
  private readonly acts: Acts;
  private readonly reader: Reader;
  private shown: Shown | null = null;
  private isTeaching = false;

  /** `canHear` says whether this browser understands speech. */
  constructor(presses: Presses, canHear: boolean) {
    this.presses = presses;
    this.reader = { isTouch: matchMedia('(pointer: coarse)').matches, canHear };
    this.root.insertAdjacentHTML('afterbegin', SHARED_COLORS);
    this.root.classList.toggle('touch', this.reader.isTouch);
    this.privacy.classList.toggle('without-voice', !canHear);
    this.wayButtons = {
      hand: this.addWay('hand'), head: this.addWay('head'), mouse: this.addWay('mouse'),
    };
    this.langButtons = PAGE_LANGS.map((lang) => this.addLang(lang));
    for (const lang of PAGE_LANGS) this.addSpoken(lang);
    find('#candlestick-back', HTMLElement).innerHTML = CANDLESTICK_BACK;
    this.goOn.insertAdjacentHTML('afterbegin', CANDLESTICK);
    this.back.insertAdjacentHTML('afterbegin', BACK_ICON);
    this.browserQuestion.innerHTML = drawBrowserQuestion(canHear);
    for (const camera of this.root.querySelectorAll('.camera')) camera.innerHTML = SLEEPING_CAMERA;

    const drawingOf = (way: Way) => find('svg', SVGSVGElement, this.wayButtons[way]);
    const prefersStill = matchMedia('(prefers-reduced-motion: reduce)');
    const say = (symbol: AtomSymbol) => {
      const lang = this.shown?.lang ?? 'en';
      return SPOKEN[lang].quoted(localizedName(ELEMENTS[symbol], lang).toLowerCase());
    };
    this.acts = new Acts(
      { hand: drawingOf('hand'), head: drawingOf('head'), mouse: drawingOf('mouse') },
      canHear ? say : null, () => prefersStill.matches,
    );
    this.goOn.addEventListener('click', () => { if (this.shown?.last) presses.goOn(this.shown.last); });
    this.agree.addEventListener('click', presses.agreeWithoutVoice);
    this.retry.addEventListener('click', presses.retry);
    this.mouseInstead.addEventListener('click', () => presses.choose('mouse'));
    this.back.addEventListener('click', presses.back);
    this.root.addEventListener('keydown', (event) => this.moveInRow(event));
  }

  paint(shown: Shown): void {
    const before = this.shown?.step;
    const { step, lang, last } = shown;
    this.shown = shown;
    this.root.dataset.step = step.at;
    if (before !== step) this.stopActing();
    this.paintTexts(startTexts(lang, this.reader), shown);

    const isChoosing = step.at === 'choosing';
    this.welcome.hidden = !isChoosing;
    this.talk.hidden = isChoosing;
    this.asLastTime.hidden = !isChoosing || !last;
    document.body.classList.toggle('as-last-time', isChoosing && last !== null);
    this.ways.inert = !isChoosing;
    for (const way of WAYS) this.wayButtons[way].classList.toggle('chosen', 'way' in step && step.way === way);
    // Later the language is the one that they said that they would speak.
    this.langs.hidden = !(isChoosing || step.at === 'voiceless' || step.at === 'undrawable');
    this.back.hidden = isChoosing || step.at === 'undrawable';
    this.spoken.hidden = step.at !== 'language';
    this.agree.hidden = step.at !== 'voiceless';
    this.privacy.hidden = step.at !== 'language' && step.at !== 'voiceless';
    this.retry.hidden = step.at !== 'failed';
    this.mouseInstead.hidden = step.at !== 'waiting' && step.at !== 'failed';
    if (step.at !== 'waiting') this.progress.hidden = this.lesson.hidden = this.browserQuestion.hidden = true;

    if (before !== step) this.arrive(before, step);
  }

  leave(): void {
    this.stopActing();
    this.root.inert = true;
    document.body.classList.remove('as-last-time');
  }

  private paintTexts(texts: StartTexts, { step, lang, wait, last }: Shown): void {
    this.paintTitle(TEXTS[lang].title);
    write(this.lead, texts.lead);
    this.ways.setAttribute('aria-label', texts.choose);
    for (const way of WAYS) {
      write(find('.way-name', HTMLElement, this.wayButtons[way]), texts.ways[way]);
      write(find('.way-needs span', HTMLElement, this.wayButtons[way]), texts.uses[way]);
    }
    this.langButtons.forEach((button) => button.setAttribute('aria-pressed', String(button.lang === lang)));
    if (last) this.paintLastTime(texts, last);
    write(this.agree, texts.agreeWithoutVoice);
    write(this.retry, texts.retry);
    write(this.mouseInstead, texts.playWithMouse);
    write(find('span', HTMLElement, this.back), texts.back);
    for (const [part, { title, text }] of [['#privacy-video', texts.video], ['#privacy-voice', texts.voice]] as const) {
      write(this.part(`${part} strong`), title);
      write(this.part(`${part} span`), text);
    }

    const { title, text } = messageOf(step, wait, lang, texts);
    write(this.question, title);
    write(this.note, text);
    // The focus reads the title. This is what changes later without anybody touching anything.
    write(this.status, step.at === 'waiting' ? text : '');
    if (step.at === 'waiting') this.paintWait(texts, step.way, wait);
  }

  /** The oxygen of the molecule is a letter of its name. */
  private paintTitle(title: string): void {
    if (this.title.getAttribute('aria-label') === title) return;
    const at = title.toLowerCase().indexOf('mol') + 1;
    const ball = document.createElement('span');
    ball.className = 'ball';
    ball.textContent = title[at];
    this.title.setAttribute('aria-label', title);
    this.title.replaceChildren(title.slice(0, at), ball, title.slice(at + 1));
  }

  private paintLastTime(texts: StartTexts, { way, speaks }: LastTime): void {
    write(find('strong', HTMLElement, this.goOn), texts.goOn[way]);
    const how = this.reader.canHear ? texts.speaking[speaks] : texts.pressing;
    write(find('small', HTMLElement, this.goOn), way === 'mouse' ? texts.uses.mouse : how);
    const promise = this.part('#promise');
    promise.hidden = way === 'mouse';
    write(find('p', HTMLElement, promise), texts.promise);
  }

  private paintWait(texts: StartTexts, way: PlayWith, wait: Wait): void {
    const isAsking = wait.for === 'permission';
    this.browserQuestion.hidden = !isAsking;
    this.progress.hidden = this.lesson.hidden = isAsking;
    if (isAsking) return;

    // Without a value the bar says that it does not know, and it moves: full and still it would look stuck.
    const share = wait.for === 'download' ? wait.share : null;
    if (share === null) this.progress.removeAttribute('value');
    else this.progress.value = share;
    this.progress.setAttribute('aria-label', texts.download[way]);
    write(this.part('#lesson h3'), texts.soon);
    const lines = this.lesson.querySelectorAll('li');
    lines.forEach((line, i) => write(line, texts.lesson[way][i]));
    if (this.isTeaching) return;
    this.isTeaching = true;
    this.acts.teach(way, (moment) => lines.forEach((line, i) => line.classList.toggle('now', i === moment)));
  }

  /** The keyboard and whoever listens to the page go where the new step begins. */
  private arrive(before: Step | undefined, step: Step): void {
    this.trouble.innerHTML = step.at === 'failed' ? drawTrouble(step.why) : step.at === 'undrawable' ? UNLIT_CANDLE : '';
    if (step.at === 'failed') this.retry.focus();
    else if (step.at !== 'choosing') this.question.focus();
    else if (before && 'way' in before) this.wayButtons[before.way].focus();
    else if (this.shown?.last) this.goOn.focus();
  }

  private stopActing(): void {
    this.isTeaching = false;
    this.acts.rest();
    for (const line of this.lesson.querySelectorAll('li')) line.classList.remove('now');
  }

  /** The arrows go from one choice to the next one. */
  private moveInRow(event: KeyboardEvent): void {
    const by = NEXT[event.key];
    if (!by || !(document.activeElement instanceof HTMLButtonElement)) return;
    const { parentElement } = document.activeElement;
    const row = [...parentElement?.querySelectorAll<HTMLButtonElement>(':scope > button:not([hidden])') ?? []];
    if (row.length < 2) return;
    event.preventDefault();
    row[(row.indexOf(document.activeElement) + by + row.length) % row.length].focus();
  }

  private addWay(way: Way): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `way ${way}`;
    button.innerHTML = `<span class="drawing">${DRAW[way]()}</span><strong class="way-name"></strong>
      <small class="way-needs">${drawNeeds(way, this.reader.canHear)}<span></span></small>`;
    button.addEventListener('click', () => this.presses.choose(way));
    button.addEventListener('pointerenter', () => this.act(way));
    // Only for who goes with the keyboard: a press moves the focus too.
    button.addEventListener('focus', () => { if (button.matches(':focus-visible')) this.act(way); });
    this.ways.append(button);
    return button;
  }

  private act(way: Way): void {
    if (this.shown?.step.at === 'choosing') this.acts.play(way);
  }

  private addLang(lang: PageLang): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.lang = lang;
    button.textContent = LANG_NAMES[lang];
    button.addEventListener('click', () => this.presses.changePageLang(lang));
    this.langs.append(button);
    return button;
  }

  private addSpoken(lang: PageLang): void {
    const button = document.createElement('button');
    button.type = 'button';
    button.lang = lang;
    button.setAttribute('aria-describedby', 'privacy-video privacy-voice');
    const [initial, ...rest] = localizedName(ELEMENTS.O, lang).toLowerCase();
    button.innerHTML = `<strong aria-hidden="true"><span class="ball">${initial}</span>${rest.join('')}</strong>
      <span>${SPOKEN[lang].promise}</span>`;
    button.addEventListener('click', () => this.presses.speak(lang));
    this.spoken.append(button);
  }

  private part(selector: string): HTMLElement {
    return find(selector, HTMLElement, this.root);
  }

  private button(selector: string): HTMLButtonElement {
    return find(selector, HTMLButtonElement, this.root);
  }
}

/** Only if it changes: some screen readers read again what is written again. */
function write(element: Element, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

function messageOf(step: Step, wait: Wait, lang: PageLang, texts: StartTexts): Message {
  switch (step.at) {
    case 'language':
      return texts.language;
    case 'voiceless':
      return texts.voiceless;
    case 'waiting':
      return waitingFor(wait, step.way, lang, texts);
    case 'failed':
      return texts.failures[step.why];
    case 'undrawable':
      return texts.undrawable;
    case 'choosing':
    case 'playing':
      return { title: '', text: '' };
    default: {
      const unhandled: never = step;
      throw new Error(`A step with nothing to say: ${JSON.stringify(unhandled)}`);
    }
  }
}

function waitingFor(wait: Wait, way: PlayWith, lang: PageLang, texts: StartTexts): Message {
  if (wait.for === 'permission') return texts.permission;
  if (wait.for === 'start') return wait.isSlow ? { ...texts.starting, text: texts.slow } : texts.starting;
  const megabytes = (wait.bytes / 1e6).toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  // Rounded down: 99.9 % is not finished.
  const percent = (share: number) => (Math.floor(share * 100) / 100).toLocaleString(lang, { style: 'percent' });
  return { title: wait.share === null ? `${megabytes} MB` : percent(wait.share), text: texts.download[way] };
}
