import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lastTime, rememberGame } from './last-time';

describe('the last time', () => {
  let saved: Map<string, string>;

  beforeEach(() => {
    saved = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => void saved.set(key, value),
    });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('there was none for who comes for the first time', () => {
    expect(lastTime(true, 'es')).toBeNull();
  });

  it('is what they played with and what they spoke, whatever language the page is in', () => {
    rememberGame('head', 'es');
    saved.set('atoms:lang', 'en');
    expect(lastTime(true, 'en')).toEqual({ way: 'head', speaks: 'es' });
  });

  it('playing with the mouse does not forget the language', () => {
    rememberGame('hand', 'es');
    rememberGame('mouse', null);
    expect(lastTime(true, 'en')).toEqual({ way: 'mouse', speaks: 'es' });
  });

  it('counts for who played before the start asked for the language', () => {
    saved.set('atoms:play-with', 'head');
    expect(lastTime(true, 'en')).toBeNull();
    saved.set('atoms:lang', 'es');
    expect(lastTime(true, 'en')).toEqual({ way: 'head', speaks: 'es' });
  });

  it('does not need the language where nobody is going to speak', () => {
    saved.set('atoms:play-with', 'hand');
    expect(lastTime(false, 'en')).toEqual({ way: 'hand', speaks: 'en' });
    saved.set('atoms:play-with', 'mouse');
    expect(lastTime(true, 'en')).toEqual({ way: 'mouse', speaks: 'en' });
  });
});
