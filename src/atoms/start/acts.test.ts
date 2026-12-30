import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Acts } from './acts';
import type { Way } from './steps';

class FakePart {
  readonly style: Record<string, string> = {};
  textContent = '';
  getBoundingClientRect(): void {}
}

/** Gives the same part every time that it is asked for it. */
function fakeDrawing() {
  const parts = new Map<string, FakePart>();
  const querySelector = (selector: string) => {
    const part = parts.get(selector) ?? new FakePart();
    parts.set(selector, part);
    return part;
  };
  return { querySelector, querySelectorAll: (selector: string) => [querySelector(selector)] };
}

let drawings: Record<Way, ReturnType<typeof fakeDrawing>>;
let isStill: boolean;
let acts: Acts;
const eyes = () => drawings.head.querySelector('.gaze').style;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('SVGElement', FakePart);
  drawings = { hand: fakeDrawing(), head: fakeDrawing(), mouse: fakeDrawing() };
  isStill = false;
  acts = new Acts(drawings as unknown as Record<Way, SVGSVGElement>, (symbol) => symbol, () => isStill);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Acts', () => {
  it('the person looks at the drawing that they point at, also in the middle of their own act', () => {
    acts.play('hand');
    const atTheHand = eyes().transform;
    acts.rest();
    acts.play('head');
    expect(eyes().transform).not.toBe(atTheHand);
    vi.advanceTimersByTime(600);
    acts.play('hand');
    expect(eyes().transform).toBe(atTheHand);
  });

  it('for who asked for less motion the eyes get there at once', () => {
    isStill = true;
    acts.play('mouse');
    expect(eyes().transform).toBeTruthy();
    expect(eyes().transition).toMatch(/^transform 0ms/);
  });
});
