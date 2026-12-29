import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SpeechEventLike } from '../voice';
import { CUTS_TO_TELL, Listener, MOST_BLANKS, MOST_CUTS, MOST_FAILURES, NamedOnce } from './listener';

describe('NamedOnce', () => {
  it('counts a name as soon as it shows up, and only once', () => {
    const names = new NamedOnce();
    expect(names.take('hidro', false, 0)).toEqual([]);
    expect(names.take('hidrógeno', false, 0)).toEqual(['H']);
    expect(names.take('hidrógeno', false, 0)).toEqual([]);
    expect(names.take('Hidrógeno.', true, 0)).toEqual([]);
  });

  it('counts each time that the same atom is named', () => {
    const names = new NamedOnce();
    expect(names.take('oxígeno hidrógeno', false, 0)).toEqual(['O', 'H']);
    expect(names.take('oxígeno hidrógeno hidrógeno', true, 0)).toEqual(['H']);
    expect(names.take('oxígeno hidrógeno hidrógeno hidrógeno', false, 0)).toEqual(['H']);
  });

  it('a name that goes away and comes back is the same one', () => {
    const names = new NamedOnce();
    names.take('carbono', false, 0);
    expect(names.take('car bono', false, 0)).toEqual([]);
    expect(names.take('carbono', false, 0)).toEqual([]);
  });

  it('also if it only comes back with the final text', () => {
    const names = new NamedOnce();
    names.take('hidrógeno', false, 0);
    names.take('hidro geno', false, 300);
    expect(names.take('hidrógeno', true, 1900)).toEqual([]);
  });

  it('a name that was a mistake does not swallow the next one', () => {
    const names = new NamedOnce();
    expect(names.take('oxígeno carbono', false, 0)).toEqual(['O', 'C']);
    names.take('oxígeno', true, 0);
    expect(names.take('oxígeno hidrógeno', false, 0)).toEqual(['H']);
  });

  it('nor does one that the browser took back for good', () => {
    const names = new NamedOnce();
    names.take('oxígeno hidrógeno', false, 0);
    expect(names.take('oxígeno y ajeno', false, 300)).toEqual([]);
    expect(names.take('oxígeno y ajeno', false, 1200)).toEqual([]);
    expect(names.take('oxígeno y ajeno carbono', false, 2500)).toEqual(['C']);
  });

  it('when the browser corrects itself, what was really said shows up too', () => {
    const names = new NamedOnce();
    names.take('oxígeno', false, 0);
    expect(names.take('hidrógeno oxígeno', false, 100)).toEqual(['H']);
    expect(names.take('hidrógeno oxígeno', true, 900)).toEqual([]);
    names.take('hidrógeno oxígeno carbono', false, 1000);
    expect(names.take('hidrógeno oxígeno hidrógeno', true, 1100)).toEqual(['H']);
  });

  it('understands plurals, and English', () => {
    expect(new NamedOnce().take('phosphorus', true, 0)).toEqual(['P']);
    expect(new NamedOnce().take('hidrógenos', true, 0)).toEqual(['H']);
    expect(new NamedOnce().take('two hydrogens and oxygen', true, 0)).toEqual(['H', 'O']);
  });
});

class FakeRecognition {
  static all: FakeRecognition[] = [];
  lang = '';
  onresult: ((event: SpeechEventLike) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  onend: (() => void) | null = null;
  aborted = false;
  constructor() { FakeRecognition.all.push(this); }
  start() {}
  abort() { this.aborted = true; }

  /** Each part is a text and whether it is final. */
  hear(...parts: [text: string, isFinal: boolean][]) {
    this.onresult?.({ results: parts.map(([transcript, isFinal]) => ({ 0: { transcript }, length: 1, isFinal })) });
  }

  fail(error: string) {
    this.onerror?.({ error });
    this.onend?.();
  }
}

describe('Listener', () => {
  const onElement = vi.fn();
  const onHeard = vi.fn();
  const onChange = vi.fn();
  let listener: Listener;
  const latest = () => FakeRecognition.all.at(-1)!;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    FakeRecognition.all = [];
    vi.stubGlobal('window', { SpeechRecognition: FakeRecognition });
    listener = new Listener({ onElement, onHeard, onChange });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    for (const mock of [onElement, onHeard, onChange]) mock.mockReset();
  });

  it('a word that moves from one part of the text to another counts once', () => {
    listener.start('es-ES');
    latest().hear(['oxígeno', false], [' hidrógeno', false]);
    latest().hear(['oxígeno hidrógeno', true]);
    expect(onElement.mock.calls.map(([symbol]) => symbol)).toEqual(['O', 'H']);
    expect(onHeard).toHaveBeenLastCalledWith('oxígeno hidrógeno');
  });

  it('goes on after a silence, and counts again from the start', () => {
    listener.start('es-ES');
    latest().hear(['oxígeno', true]);
    latest().fail('no-speech');
    vi.advanceTimersByTime(0);
    expect(FakeRecognition.all).toHaveLength(2);
    latest().hear(['oxígeno', true]);
    expect(onElement).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenLastCalledWith('listening');
  });

  it('without permission it says so and does not insist', () => {
    listener.start('es-ES');
    latest().fail('not-allowed');
    vi.advanceTimersByTime(60_000);
    expect(onChange).toHaveBeenLastCalledWith('noMicrophone');
    expect(FakeRecognition.all).toHaveLength(1);
  });

  it.each([['with an error', 'language-not-supported'], ['in silence', null]])(
    'gives up on a browser that fails %s, after some tries', (_, error) => {
      listener.start('es-ES');
      for (let i = 0; i < MOST_FAILURES; i++) {
        if (error) latest().fail(error);
        else latest().onend?.();
        // Just until the next one starts: one that lasts did not fail.
        vi.advanceTimersToNextTimer();
      }
      expect(onChange).toHaveBeenLastCalledWith('unavailable');
      expect(FakeRecognition.all).toHaveLength(MOST_FAILURES);
    },
  );

  it('when the service cannot be reached it says so, goes on trying, and notices that it is back', () => {
    listener.start('es-ES');
    for (let i = 0; i < CUTS_TO_TELL * 2; i++) {
      latest().fail('network');
      vi.advanceTimersToNextTimer();
    }
    expect(onChange).toHaveBeenLastCalledWith('noService');
    latest().hear(['oxígeno', true]);
    expect(onChange).toHaveBeenLastCalledWith('listening');
    expect(onElement).toHaveBeenLastCalledWith('O');
  });

  it('one failure of another kind after some cuts is not the end', () => {
    listener.start('es-ES');
    for (let i = 0; i < CUTS_TO_TELL; i++) {
      latest().fail('network');
      vi.advanceTimersToNextTimer();
    }
    latest().onend?.();
    vi.advanceTimersToNextTimer();
    expect(FakeRecognition.all).toHaveLength(CUTS_TO_TELL + 2);
    expect(onChange).toHaveBeenLastCalledWith('noService');
  });

  it('but not for ever', () => {
    listener.start('es-ES');
    for (let i = 0; i < MOST_CUTS * 2; i++) {
      latest().fail('network');
      vi.advanceTimersByTime(60_000);
    }
    expect(FakeRecognition.all).toHaveLength(MOST_CUTS);
    expect(onChange).toHaveBeenLastCalledWith('noService');
  });

  it('gives up on a browser that refuses to start', () => {
    vi.spyOn(FakeRecognition.prototype, 'start').mockImplementation(() => { throw new Error('refused'); });
    listener.start('es-ES');
    vi.advanceTimersByTime(60_000);
    expect(FakeRecognition.all).toHaveLength(MOST_FAILURES);
    expect(onChange).toHaveBeenLastCalledWith('unavailable');
  });

  it('gives up on a browser that notices the words and writes none', () => {
    listener.start('es-ES');
    latest().hear(...Array.from({ length: MOST_BLANKS - 1 }, (): [string, boolean] => ['', true]));
    expect(onChange).toHaveBeenLastCalledWith('listening');
    latest().hear(...Array.from({ length: MOST_BLANKS }, (): [string, boolean] => ['', true]));
    expect(onChange).toHaveBeenLastCalledWith('unavailable');
    expect(latest().aborted).toBe(true);
    expect(onHeard).not.toHaveBeenCalled();
  });

  it('says that it cannot in a browser without speech recognition', () => {
    vi.stubGlobal('window', {});
    listener.start('es-ES');
    expect(onChange).toHaveBeenLastCalledWith('unavailable');
  });

  it('after stopping it neither hears nor starts again', () => {
    listener.start('es-ES');
    const recognition = latest();
    listener.stop();
    expect(recognition.aborted).toBe(true);
    recognition.hear(['oxígeno', true]);
    recognition.onend?.();
    vi.advanceTimersByTime(60_000);
    expect(onElement).not.toHaveBeenCalled();
    expect(FakeRecognition.all).toHaveLength(1);
  });
});
