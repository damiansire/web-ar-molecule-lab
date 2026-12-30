import { expect, it } from 'vitest';
import css from './page.css?raw';

const REM = 16;
/** What the two languages take, with the margin at each side. */
const LANGS_AND_MARGINS = 5.6 * REM + 2 * REM;

it('the control of the language is never on the table: with a finger, its last columns would be out of reach', () => {
  const [, smallestCell, columns, gap] =
    /--cell: clamp\((\d+)px[\s\S]*repeat\((\d+), var\(--cell\)\);\s*gap: (\d+)px/.exec(css)?.map(Number) ?? [];
  const smallestTable = REM + columns * smallestCell + (columns - 1) * gap;
  const [, where = '', langs = ''] = /@media ([^{]+)\{\s*#langs \{([^}]*)\}/.exec(css) ?? [];
  expect(langs).toMatch(/top: auto;\s*bottom: /);
  expect(where).toContain('(max-aspect-ratio: 1/1)');
  // In a wider window even the smallest table ends before the control starts, and a bigger one grows less than it.
  expect(Number(/\(max-width: ([\d.]+)rem\)/.exec(where)?.[1]) * REM).toBeGreaterThan(smallestTable + LANGS_AND_MARGINS);
});
