import { describe, it, expect } from 'vitest';
import { fitText } from './fit-text';

/** Every character is as wide as half its height. */
const measure = (text: string, px: number) => text.length * px * 0.5;

describe('fitText', () => {
  it('leaves alone what already fits', () => {
    expect(fitText('Mix', 100, 30, 20, measure)).toMatchObject({ lines: ['Mix'], px: 20 });
  });

  it('makes one long word smaller, because it cannot be broken', () => {
    const { lines, px } = fitText('Phosphorus', 60, 20, 16, measure);
    expect(lines).toEqual(['Phosphorus']);
    expect(px).toBeLessThan(16);
    expect(measure(lines[0], px)).toBeLessThanOrEqual(60);
  });

  it('prefers several lines to a smaller text when there is height for them', () => {
    expect(fitText('arrows: move', 60, 40, 14, measure)).toMatchObject({ lines: ['arrows:', 'move'], px: 14 });
  });

  it('never leaves its box, whatever the text', () => {
    for (const text of ['🗑 Esvaziar', 'mostrá una mano libre', 'dì: atomo · “metti” · “mescola” · “svuota”']) {
      const { lines, px, lineHeight } = fitText(text, 90, 36, 20, measure);
      expect(lines.join(' ')).toBe(text);
      expect(lines.length * lineHeight).toBeLessThanOrEqual(36);
      for (const line of lines) expect(measure(line, px)).toBeLessThanOrEqual(90);
    }
  });

  it('ends even if there is no room at all', () => {
    expect(fitText('Mix', 0, 0, 20, measure).px).toBeLessThanOrEqual(1);
  });
});
