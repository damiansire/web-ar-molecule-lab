/** The card that the person sees first: what to play with, in which language, and how far it is from starting. */
import { describeStart } from '../../start-status';
import { chosen, remember } from '../chosen';
import { find } from '../dom';
import { PLAY_WITH, type PlayWith } from '../place';
import { LANG_NAMES, PAGE_LANGS, TEXTS, type PageLang } from '../texts';
import type { Watch } from '../watch';
import { Preparation, type Lost, type WhatWatches } from './preparation';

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
  readonly onPlay: (withCamera: boolean) => void;
}

/** What they played with the last time, or the hand. */
export function lastPlayedWith(): PlayWith {
  return chosen('play-with', PLAY_WITH) ?? 'hand';
}

export class Start {
  private readonly parts: StartParts;
  private readonly events: StartEvents;
  private readonly preparation: Preparation;
  private readonly root = find('#start', HTMLElement);
  private readonly title = find('#title', HTMLElement);
  private readonly lead = find('#lead', HTMLElement);
  private readonly playWithLabel = find('#play-with', HTMLElement);
  private readonly speakInLabel = find('#speak-in', HTMLElement);
  private readonly privacy = find('#privacy', HTMLElement);
  private readonly cameraButton = find('#start-camera', HTMLButtonElement);
  private readonly mouseButton = find('#start-mouse', HTMLButtonElement);
  private readonly status = find('#status', HTMLElement);
  private readonly progress = find('#progress', HTMLProgressElement);
  /** They stay the same ones, so that the keyboard does not lose its place when one is pressed. */
  private readonly withButtons = PLAY_WITH.map((each) => optionButton('#start-with', () => this.choose(each)));
  private readonly langButtons = PAGE_LANGS.map((each) => optionButton('#start-langs', () => this.events.onLang(each)));
  private lang: PageLang;

  constructor(parts: StartParts, events: StartEvents, lang: PageLang) {
    this.parts = parts;
    this.events = events;
    this.lang = lang;
    this.preparation = new Preparation(parts, () => this.paintStatus());
    this.cameraButton.addEventListener('click', () => void this.playWithCamera());
    this.mouseButton.addEventListener('click', () => this.playWithMouse());
  }

  paint(lang: PageLang): void {
    this.lang = lang;
    const texts = TEXTS[lang];
    const { playWith } = this.parts.watch;
    this.title.textContent = texts.title;
    this.lead.textContent = texts.lead[playWith];
    this.playWithLabel.textContent = texts.playWith;
    this.speakInLabel.textContent = texts.speakIn;
    this.privacy.textContent = texts.privacy;
    this.cameraButton.textContent = texts.start;
    this.mouseButton.textContent = texts.mouse;
    this.langButtons.forEach((button, i) => {
      button.lang = PAGE_LANGS[i];
      button.textContent = LANG_NAMES[PAGE_LANGS[i]];
      button.setAttribute('aria-pressed', String(PAGE_LANGS[i] === lang));
    });
    this.withButtons.forEach((button, i) => {
      button.textContent = texts.playWithNames[PLAY_WITH[i]];
      button.setAttribute('aria-pressed', String(PLAY_WITH[i] === playWith));
    });
    this.paintStatus();
  }

  /** The camera or the detector stopped on its own before the game started. */
  lose(what: Lost): void {
    this.preparation.lose(what);
  }

  /** Lets go of the camera and the detector, also of the ones that the game is using. */
  release(): void {
    this.preparation.cancel();
  }

  private choose(playWith: PlayWith): void {
    if (playWith === this.parts.watch.playWith) return;
    // What it knew was about the other detector.
    this.preparation.cancel();
    this.parts.watch.choose(playWith);
    remember('play-with', playWith);
    this.paint(this.lang);
  }

  private async playWithCamera(): Promise<void> {
    this.letChoose(false);
    this.events.onPress();
    if (await this.preparation.start(this.parts.canHear)) this.play(true);
    else this.letChoose(true);
  }

  private playWithMouse(): void {
    this.events.onPress();
    // The camera or the detector may still be on their way.
    this.preparation.cancel();
    this.play(false);
  }

  private play(withCamera: boolean): void {
    this.root.inert = true;
    this.events.onPlay(withCamera);
  }

  private letChoose(canChoose: boolean): void {
    for (const button of [this.cameraButton, ...this.withButtons]) button.disabled = !canChoose;
  }

  private paintStatus(): void {
    if (!this.parts.canDraw) {
      this.status.textContent = TEXTS[this.lang].noWebGL;
      this.status.classList.add('error');
      this.cameraButton.disabled = this.mouseButton.disabled = true;
      return;
    }
    const instead = this.parts.watch.playWith === 'head' ? TEXTS[this.lang].headStart : {};
    const { text, isError, fraction } = describeStart(this.preparation.state, this.lang, instead);
    this.status.textContent = text;
    this.status.classList.toggle('error', isError);
    this.progress.hidden = fraction === null;
    this.progress.value = fraction ?? 0;
  }
}

function optionButton(parent: string, choose: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.addEventListener('click', choose);
  find(parent, HTMLElement).append(button);
  return button;
}
