import { describe, expect, it } from 'vitest';
import css from './start.css?raw';

/** Each rule with its own selector, also the ones inside an `@media`. */
const RULES = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{};]+)\{([^{}]*)\}/g)]
  .map(([, selector, body]) => ({ selector: selector.trim(), body }));

describe('the styles of the start', () => {
  it('every letter grows with the zoom of the browser, that does not change what fits in the window', () => {
    const sizes = RULES.flatMap(({ selector, body }) =>
      [...body.matchAll(/font-size:\s*([^;]+);/g)].map(([, size]) => `${selector}: ${size}`));
    expect(sizes.length).toBeGreaterThan(10);
    // Relative to another one, or with a smallest size that the zoom does change.
    expect(sizes.filter((size) => !/: ([\d.]+r?em|(max|clamp)\([\d.]+rem,.*)$/.test(size))).toEqual([]);
  });

  it('what the candlestick says and the note about privacy never step on each other', () => {
    const roomsOf = (selector: string, property: string) => {
      const body = RULES.find((rule) => rule.selector.split(/,\s*/).includes(selector) && rule.body.includes(`${property}:`))?.body;
      return Number(new RegExp(`${property}:[^;]*?([\\d.]+) \\* var\\(--c\\)`).exec(body ?? '')?.[1]);
    };
    // The candlestick is in the middle, and it is measured with the room. In a window that is almost
    // square, a note measured only with the window would start on it, and take its presses.
    expect(roomsOf('#promise', 'left')).toBeGreaterThan(roomsOf('#go-on', 'width') / 2);
  });

  it('nothing goes on moving behind the game', () => {
    const endless = RULES.filter(({ body }) => /animation:[^;]*infinite/.test(body)).map(({ selector }) => selector);
    expect(endless.length).toBeGreaterThan(0);
    expect(endless.filter((selector) => !selector.includes('body:not(.playing)'))).toEqual([]);
  });
});
