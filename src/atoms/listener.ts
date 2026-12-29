/** Hears the names of the elements, with the speech recognition of the browser. */
import type { ElementSymbol } from '../chemistry';
import { getCtor, type SpeechRecognitionCtor, type SpeechRecognitionLike } from '../voice';
import { elementsHeard } from './near-name';

export type Hearing =
  | 'off'
  | 'listening'
  /** There is none, or the person said no. */
  | 'noMicrophone'
  /** This browser does not understand speech. */
  | 'unavailable'
  /** The service that understands it cannot be reached. It may come back. */
  | 'noService';

/** The wait after a failure. After a silence it goes on at once: what is said meanwhile is lost. */
const RESTART_MS = 250;
/** One that ends sooner than this without a word did not get to listen: it failed in silence. */
const SHORTEST_MS = 1000;
/** Each failure in a row waits longer than the one before, up to this. */
const LONGEST_RESTART_MS = 10_000;
/** Failures in a row before it tells the person and gives up. */
export const MOST_FAILURES = 4;
/** Without its service it tells them, and goes on trying for some minutes. */
export const CUTS_TO_TELL = 4;
export const MOST_CUTS = 40;
/** Edge can notice every word and still write none of them: that many in a row and it is no use. */
export const MOST_BLANKS = 2;

/** While it makes up its mind the browser can take a name away and write it again: the final text takes up to two seconds. */
const COMES_BACK_MS = 2000;

/** How many times an element counted already. */
interface Taken {
  times: number;
  /** Since when it is in the text fewer times than that, and how few. */
  missing: { readonly sinceMs: number; fewest: number } | null;
}

/**
 * The browser repeats everything it heard, and changes it, while it makes up its mind. Here
 * each name counts once, and as soon as it shows up: waiting for the final text takes a second.
 * Each element is counted apart: a correction moves the names from their place in the text.
 */
export class NamedOnce {
  private readonly taken = new Map<ElementSymbol, Taken>();

  /**
   * What is new in `transcript`, which is everything heard since the recognition started.
   * `settled` says that it will not change any more.
   */
  take(transcript: string, settled: boolean, nowMs: number): ElementSymbol[] {
    const named = elementsHeard(transcript);
    for (const symbol of named) if (!this.taken.has(symbol)) this.taken.set(symbol, { times: 0, missing: null });
    for (const taken of this.taken.values()) {
      // Gone for good: the next one is a new one and not that one coming back.
      if (taken.missing && nowMs - taken.missing.sinceMs > COMES_BACK_MS) taken.times = taken.missing.fewest;
    }
    const seen = new Map<ElementSymbol, number>();
    const fresh = named.filter((symbol) => {
      const times = (seen.get(symbol) ?? 0) + 1;
      seen.set(symbol, times);
      return times > (this.taken.get(symbol)?.times ?? 0);
    });
    for (const [symbol, taken] of this.taken) count(taken, seen.get(symbol) ?? 0, settled, nowMs);
    return fresh;
  }
}

function count(taken: Taken, times: number, settled: boolean, nowMs: number): void {
  if (settled || times >= taken.times) {
    taken.times = times;
    taken.missing = null;
    return;
  }
  taken.missing ??= { sinceMs: nowMs, fewest: times };
  taken.missing.fewest = Math.min(taken.missing.fewest, times);
}

export interface ListenerEvents {
  readonly onElement: (symbol: ElementSymbol) => void;
  /** The last thing it heard, whether it means something or not. */
  readonly onHeard: (text: string) => void;
  readonly onChange: (hearing: Hearing) => void;
}

export class Listener {
  private readonly events: ListenerEvents;
  private recognition: SpeechRecognitionLike | null = null;
  private restart: ReturnType<typeof setTimeout> | undefined;
  /** In a row, until it hears something or waits in silence. */
  private failures = 0;
  /** The same, only for the service that cannot be reached: that is no fault of the browser. */
  private cuts = 0;
  private hearing: Hearing = 'off';

  static get isSupported(): boolean {
    return getCtor() !== null;
  }

  constructor(events: ListenerEvents) {
    this.events = events;
  }

  /** `locale` is the language it expects, like `es-ES`. Starting again changes it. */
  start(locale: string): void {
    this.hangUp();
    this.forgive();
    const Recognition = getCtor();
    if (!Recognition) {
      this.tell('unavailable');
      return;
    }
    this.tell('listening');
    this.listen(Recognition, locale);
  }

  stop(): void {
    this.hangUp();
    this.tell('off');
  }

  private forgive(): void {
    this.failures = this.cuts = 0;
  }

  private tell(hearing: Hearing): void {
    if (hearing === this.hearing) return;
    this.hearing = hearing;
    this.events.onChange(hearing);
  }

  private hangUp(): void {
    clearTimeout(this.restart);
    const { recognition } = this;
    this.recognition = null;
    recognition?.abort();
  }

  private giveUp(because: Hearing): void {
    this.hangUp();
    this.tell(because);
  }

  private listen(Recognition: SpeechRecognitionCtor, locale: string): void {
    const recognition = new Recognition();
    recognition.lang = locale;
    recognition.continuous = true;
    recognition.interimResults = true;
    const names = new NamedOnce();
    const startedAt = performance.now();
    let heard = false;
    let failure: Hearing | null = null;
    recognition.onresult = ({ results }) => {
      if (this.recognition !== recognition) return;
      const parts = Array.from(results);
      if (parts.every((part) => !part[0].transcript.trim())) {
        if (parts.filter(({ isFinal }) => isFinal).length >= MOST_BLANKS) this.giveUp('unavailable');
        return;
      }
      this.forgive();
      this.tell('listening');
      heard = true;
      this.events.onHeard(parts.at(-1)?.[0].transcript.trim() ?? '');
      // All of them and not only the last one: the browser moves words from one to another.
      const transcript = parts.map((part) => part[0].transcript).join(' ');
      names.take(transcript, parts.every(({ isFinal }) => isFinal), performance.now())
        .forEach((symbol) => this.events.onElement(symbol));
    };
    recognition.onerror = (event) => {
      failure = failureOf(event);
      if (failure) console.warn('Speech recognition failed:', event);
    };
    recognition.onend = () => {
      if (this.recognition !== recognition) return;
      if (!heard && performance.now() - startedAt < SHORTEST_MS) failure ??= 'unavailable';
      this.goOn(failure, Recognition, locale);
    };
    this.recognition = recognition;
    try {
      recognition.start();
    } catch (err) {
      console.warn('Speech recognition did not start:', err);
      recognition.onend = null;
      this.goOn('unavailable', Recognition, locale);
    }
  }

  /** Listens again after the browser hung up, or gives up. `failure` is why, or `null` after a silence. */
  private goOn(failure: Hearing | null, Recognition: SpeechRecognitionCtor, locale: string): void {
    if (!failure) {
      this.forgive();
      this.tell('listening');
    } else if (failure === 'noService') this.cuts++;
    else this.failures++;
    if (failure && (failure === 'noMicrophone' || this.failures >= MOST_FAILURES || this.cuts >= MOST_CUTS)) {
      this.giveUp(failure);
      return;
    }
    if (this.cuts >= CUTS_TO_TELL) this.tell('noService');
    const tries = this.failures + this.cuts;
    const waitMs = tries === 0 ? 0 : Math.min(LONGEST_RESTART_MS, RESTART_MS * 2 ** tries);
    this.restart = setTimeout(() => this.listen(Recognition, locale), waitMs);
  }
}

/** `null` for what is not a failure: a silence, or that we hung up. */
function failureOf(event: unknown): Hearing | null {
  const code = typeof event === 'object' && event !== null && 'error' in event ? event.error : undefined;
  if (code === 'no-speech' || code === 'aborted') return null;
  if (code === 'network') return 'noService';
  return code === 'not-allowed' || code === 'audio-capture' ? 'noMicrophone' : 'unavailable';
}
