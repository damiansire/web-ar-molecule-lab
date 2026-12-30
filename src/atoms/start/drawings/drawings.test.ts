import { describe, expect, it } from 'vitest';
import { drawHand, HAND_ATOMS } from './hand';
import { drawHead, HEAD_ATOMS } from './head';
import { drawMouse, MOUSE_ATOMS } from './mouse';
import { SHARED_COLORS } from './shapes';
import {
  CANDLESTICK, CANDLESTICK_BACK, drawBrowserQuestion, drawNeeds, drawTrouble, MICROPHONE_ICON, SLEEPING_CAMERA,
  UNLIT_CANDLE,
} from './small';

/** All that can be in the page at the same time, where an id is of the whole page and not of its drawing. */
const TOGETHER = [
  SHARED_COLORS, drawHand(), drawHead(), drawMouse(), drawBrowserQuestion(true), CANDLESTICK, CANDLESTICK_BACK,
  SLEEPING_CAMERA, UNLIT_CANDLE, drawTrouble('statusErrPermission'),
].join('');

describe('the drawings of the start', () => {
  it('do not take the colors of each other, and none is missing', () => {
    const ids = [...TOGETHER.matchAll(/ id="([^"]+)"/g)].map(([, id]) => id);
    expect(new Set(ids).size).toBe(ids.length);
    const used = new Set([...TOGETHER.matchAll(/url\(#([^)]+)\)/g)].map(([, id]) => id));
    expect([...used].filter((id) => !ids.includes(id))).toEqual([]);
  });

  it('have no style of their own, that the policy of the page could stop', () => {
    expect(TOGETHER).not.toMatch(/ style=|<style/);
  });

  it('there is a microphone next to each way to play that uses it, and crossed out next to the mouse', () => {
    for (const way of ['hand', 'head'] as const) {
      expect(drawNeeds(way, true)).toContain(MICROPHONE_ICON);
      expect(drawNeeds(way, false)).not.toContain(MICROPHONE_ICON);
    }
    for (const canHear of [true, false]) expect(drawNeeds('mouse', canHear)).toContain(MICROPHONE_ICON);
  });

  it('the browser does not ask for a microphone where nobody is going to speak', () => {
    expect(drawBrowserQuestion(true)).toContain('microphone');
    expect(drawBrowserQuestion(false)).not.toContain('microphone');
  });

  it.each([['hand', drawHand, HAND_ATOMS], ['head', drawHead, HEAD_ATOMS]] as const)(
    'the %s has a tile of the table for each atom, for who cannot say them',
    (_, draw, atoms) => {
      for (const { symbol } of atoms) expect(draw()).toContain(`class="called-tile" data-symbol="${symbol}"`);
    },
  );

  it.each([['hand', drawHand, HAND_ATOMS], ['head', drawHead, HEAD_ATOMS], ['mouse', drawMouse, MOUSE_ATOMS]] as const)(
    'the %s has every atom, and a bond for each one that hooks on',
    (_, draw, atoms) => {
      const count = (what: string) => draw().split(`class="${what}" data-index`).length - 1;
      expect(count('atom')).toBe(atoms.length);
      expect(count('bond')).toBe(atoms.length - 1);
    },
  );
});
