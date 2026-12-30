/** From the first thing that the person sees to the game: what they choose, and what has to be ready. */
import { followPermission } from '../camera';
import type { PlayWith } from '../place';
import type { PageLang } from '../texts';
import type { Watch } from '../watch';
import { lastTime, rememberGame, rememberSpoken, type LastTime } from './last-time';
import { Preparation, type Lost, type WhatWatches } from './preparation';
import { StartScreen, type Presses, type Screen } from './screen';
import { after, isWatching, waitOf, type Move, type Step, type Way } from './steps';

/** The second tap of a double one is not an answer: what it presses was not there for the first. */
export const DOUBLE_TAP_MS = 500;
/** Longer than this and the person needs to know that it goes on. */
export const SLOW_START_MS = 6000;

export interface StartParts extends WhatWatches {
  readonly watch: Watch;
  /** Without a drawing there is nothing to play. */
  readonly canDraw: boolean;
  /** Whether this browser understands speech, and so whether it is worth asking for the microphone. */
  readonly canHear: boolean;
}

export interface StartEvents {
  readonly onLang: (lang: PageLang) => void;
  /** The last press before the game: a browser only lets a page make sounds after one. */
  readonly onPress: () => void;
  readonly onPlay: (way: Way) => void;
}

export class Start {
  private readonly parts: StartParts;
  private readonly events: StartEvents;
  private readonly preparation: Preparation;
  private readonly screen: Screen;
  private readonly last: LastTime | null;
  private step: Step;
  private lang: PageLang;
  /** What the browser has to expect. The page can be read in another one until they say it. */
  private speaks: PageLang | null = null;
  /** The browser has nothing to ask about the camera. */
  private isSettled = false;
  private arrivedMs = 0;
  private slowStart: ReturnType<typeof setTimeout> | undefined;
  private isSlow = false;

  constructor(
    parts: StartParts, events: StartEvents, lang: PageLang,
    createScreen: (presses: Presses) => Screen = (presses) => new StartScreen(presses, parts.canHear),
  ) {
    this.parts = parts;
    this.events = events;
    this.lang = lang;
    this.step = { at: parts.canDraw ? 'choosing' : 'undrawable' };
    this.last = lastTime(parts.canHear, lang);
    this.preparation = new Preparation(parts, () => this.show());
    this.screen = createScreen({
      choose: (way) => this.move({ type: 'choose', way }),
      goOn: ({ way, speaks }) => {
        if (way !== 'mouse' && parts.canHear) this.speak(speaks);
        this.move({ type: 'goOn', way });
      },
      speak: (spoken) => {
        if (this.isDoubleTap()) return;
        this.speak(spoken);
        this.move({ type: 'agree' });
      },
      agreeWithoutVoice: () => { if (!this.isDoubleTap()) this.move({ type: 'agree' }); },
      retry: () => this.move({ type: 'retry' }),
      back: () => this.move({ type: 'back' }),
      changePageLang: events.onLang,
    });
    // In the whole page: a press on the background or the question of the browser takes the focus out of the start.
    document.addEventListener('keydown', ({ key }) => { if (key === 'Escape') this.move({ type: 'back' }); });
    void followPermission(parts.canHear, (isSettled) => {
      this.isSettled = isSettled;
      this.show();
    });
  }

  /** `lang` is the one of the page. Inside the game there is no other: it is also the one that they speak. */
  paint(lang: PageLang): void {
    this.lang = lang;
    if (this.step.at === 'playing') rememberSpoken(lang);
    this.show();
  }

  /** The camera or the detector stopped on its own before the game started. */
  lose(what: Lost): void {
    this.preparation.lose(what);
  }

  /** Lets go of the camera and the detector, also of the ones that the game is using. */
  release(): void {
    this.preparation.cancel();
  }

  private move(move: Move): void {
    const before = this.step;
    this.step = after(before, move, this.parts.canHear);
    if (this.step === before) return;
    this.arrivedMs = performance.now();
    if (isWatching(before) && !isWatching(this.step)) this.preparation.cancel();
    if (this.step.at === 'waiting') void this.prepare(this.step.way);
    if (this.step.at === 'playing') this.play(this.step.way);
    this.show();
  }

  private isDoubleTap(): boolean {
    return performance.now() - this.arrivedMs < DOUBLE_TAP_MS;
  }

  private speak(lang: PageLang): void {
    this.speaks = lang;
    this.events.onLang(lang);
  }

  private async prepare(way: PlayWith): Promise<void> {
    this.events.onPress();
    this.parts.watch.choose(way);
    if (await this.preparation.start(this.parts.canHear)) {
      this.move({ type: 'ready' });
      return;
    }
    const { cameraFailure, detectorFailure } = this.preparation.state;
    this.move({ type: 'fail', why: cameraFailure ?? detectorFailure ?? 'statusErr' });
  }

  private play(way: Way): void {
    if (way === 'mouse') this.events.onPress();
    rememberGame(way, this.speaks);
    this.screen.leave();
    this.events.onPlay(way);
  }

  private show(): void {
    const { step, lang, last } = this;
    const wait = waitOf(this.preparation.state, this.isSettled, this.isSlow);
    this.timeStart(step.at === 'waiting' && wait.for === 'start');
    if (step.at !== 'playing') this.screen.paint({ step, lang, wait, last });
  }

  /** The last part has no percentage: after a while in it, only the words can say that it goes on. */
  private timeStart(isStarting: boolean): void {
    if (isStarting) {
      this.slowStart ??= setTimeout(() => {
        this.isSlow = true;
        this.show();
      }, SLOW_START_MS);
      return;
    }
    clearTimeout(this.slowStart);
    this.slowStart = undefined;
    this.isSlow = false;
  }
}
