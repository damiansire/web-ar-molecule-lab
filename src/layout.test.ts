import { describe, it, expect } from 'vitest';
import { Layout, tileUnder, inRect, type Rect } from './layout';
import { ELEMENT_ORDER } from './chemistry';
import { SCREENS } from './test-screens';

describe('Layout', () => {
  it('tiles(): una por elemento, en el orden del catálogo, dentro del ancho del canvas', () => {
    const layout = new Layout(1);
    layout.resize(1000, 800);
    const tiles = layout.tiles();
    expect(tiles.map((t) => t.symbol)).toEqual(ELEMENT_ORDER);
    for (const t of tiles) {
      expect(t.x).toBeGreaterThanOrEqual(0);
      expect(t.x + t.size).toBeLessThanOrEqual(1000 + 1); // +1 tolerancia de redondeo
    }
  });

  it('cauldron(): centrado horizontalmente y dentro del canvas', () => {
    const layout = new Layout(1);
    layout.resize(1000, 800);
    const c = layout.cauldron();
    expect(c.cx).toBe(500);
    expect(c.r).toBeGreaterThan(0);
  });

  it('mixButton/clearButton: quedan pegados debajo del cuenco, uno a cada lado', () => {
    const layout = new Layout(1);
    layout.resize(1000, 800);
    const c = layout.cauldron();
    const mix = layout.mixButton();
    const clear = layout.clearButton();
    expect(mix.y).toBeCloseTo(c.cy + c.r + 30, 5);
    expect(clear.y).toBeCloseTo(mix.y, 5);
    expect(mix.x + mix.w).toBeLessThanOrEqual(clear.x + 1); // mix a la izquierda, clear a la derecha
  });

  it('shelf(): recorta al máximo visible y conserva el orden (los más recientes)', () => {
    const layout = new Layout(1);
    layout.resize(1000, 800);
    const many = Array.from({ length: 20 }, (_, i) => `M${i}`);
    const cells = layout.shelf(many);
    expect(cells).toHaveLength(12);
    expect(cells[0].formula).toBe('M8'); // slice(-12) de 20 empieza en el índice 8
    expect(cells.at(-1)?.formula).toBe('M19');
  });

  it('resize(): invalida toda la geometría cacheada (no arrastra el tamaño viejo)', () => {
    const layout = new Layout(1);
    layout.resize(1000, 800);
    const before = layout.cauldron();
    layout.resize(2000, 800);
    const after = layout.cauldron();
    expect(after.cx).not.toBe(before.cx);
  });

  it('invalidateShelf(): recalcula el estante sin tocar el resto de la geometría', () => {
    const layout = new Layout(1);
    layout.resize(1000, 800);
    const cauldronBefore = layout.cauldron();
    layout.shelf(['A']);
    layout.invalidateShelf();
    const cells = layout.shelf(['A', 'B']);
    expect(cells).toHaveLength(2);
    expect(layout.cauldron()).toBe(cauldronBefore); // misma referencia: no se invalidó
  });
});

const DISCOVERED = Array.from({ length: 23 }, (_, i) => `M${i}`);

type Named = Rect & { name: string };

function screen(width: number, height: number, dpr = 1): Layout {
  const layout = new Layout(dpr);
  layout.resize(width * dpr, height * dpr);
  return layout;
}

/** What can be grabbed or pressed on the canvas. */
function targets(layout: Layout): Named[] {
  return [
    ...layout.tiles().map((tile) => ({ name: tile.symbol, x: tile.x, y: tile.y, w: tile.size, h: tile.size })),
    { name: 'mix', ...layout.mixButton() },
    { name: 'empty', ...layout.clearButton() },
    ...layout.shelf(DISCOVERED).map((cell) => ({ name: cell.formula, ...cell })),
  ];
}

const covers = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

function coveredPairs(rects: Named[]): string[] {
  return rects.flatMap((a, i) =>
    rects.slice(i + 1).filter((b) => covers(a, b)).map((b) => `${a.name} and ${b.name}`));
}

function overCauldron(layout: Layout, rects: Named[]): string[] {
  const { cx, cy, r } = layout.cauldron();
  return rects.filter((rect) => {
    const dx = Math.max(rect.x - cx, 0, cx - rect.x - rect.w);
    const dy = Math.max(rect.y - cy, 0, cy - rect.y - rect.h);
    return Math.hypot(dx, dy) < r;
  }).map((rect) => rect.name);
}

describe.each(SCREENS)('Layout at %i×%i', (width, height) => {
  it('no atom, button or product covers another one or the cauldron, or leaves the screen', () => {
    const layout = screen(width, height);
    const rects = targets(layout);
    expect(coveredPairs(rects)).toEqual([]);
    expect(overCauldron(layout, rects)).toEqual([]);
    const outside = rects.filter((r) => r.x < 0 || r.y < 0 || r.x + r.w > width || r.y + r.h > height);
    expect(outside.map((r) => r.name)).toEqual([]);
  });

  it('the hint, the language selector, the shelf label and the card have their own room', () => {
    const layout = screen(width, height);
    const rects = [
      ...targets(layout),
      { name: 'hint', ...layout.hint() },
      { name: 'selector', ...layout.languageBar() },
      { name: 'shelf label', ...layout.shelfLabel() },
      { name: 'card', ...layout.infoCard() },
    ];
    expect(coveredPairs(rects)).toEqual([]);
    expect(overCauldron(layout, rects)).toEqual([]);
  });

  it('a floating molecule shares its room with nothing but the card, and then it says so', () => {
    const layout = screen(width, height);
    for (const slot of layout.floatingSlots()) expect(slot.underCard).toBe(covers(slot, layout.infoCard()));
    const rooms = layout.floatingSlots().map((slot, i) => ({ name: `room ${i}`, ...slot }));
    expect(coveredPairs(rooms)).toEqual([]);
    expect(overCauldron(layout, rooms)).toEqual([]);
    const fixed = [...targets(layout), { name: 'shelf label', ...layout.shelfLabel() }];
    expect(rooms.filter((room) => fixed.some((rect) => covers(room, rect)))).toEqual([]);
  });

  it('is the same on a dense screen, only with more pixels', () => {
    const [one, two] = [screen(width, height), screen(width, height, 2)];
    const doubled = targets(one).map(({ name, x, y, w, h }) => ({ name, x: x * 2, y: y * 2, w: w * 2, h: h * 2 }));
    targets(two).forEach((rect, i) => {
      expect(rect.x).toBeCloseTo(doubled[i].x);
      expect(rect.y).toBeCloseTo(doubled[i].y);
      expect(rect.w).toBeCloseTo(doubled[i].w);
    });
  });
});

describe('Layout on a phone', () => {
  it.each([[360, 780], [412, 839], [839, 412]])('atoms are big enough for a fingertip at %i×%i', (width, height) => {
    for (const { size } of screen(width, height).tiles()) expect(size).toBeGreaterThanOrEqual(54);
  });

  // Split in two, the window is almost square and there is no height for one thing under the other.
  it.each([[360, 363], [363, 360], [412, 380]])('it can be played with the screen split in two (%i×%i)', (width, height) => {
    const layout = screen(width, height);
    for (const { size } of layout.tiles()) expect(size).toBeGreaterThanOrEqual(44);
    expect(layout.cauldron().r).toBeGreaterThanOrEqual(40);
    for (const { w, h } of [layout.mixButton(), layout.clearButton()]) {
      expect(w).toBeGreaterThanOrEqual(80);
      expect(h).toBeGreaterThanOrEqual(36);
    }
    for (const { w } of layout.shelf(DISCOVERED)) expect(w).toBeGreaterThanOrEqual(40);
  });

  it('turning it in the middle of a game gives the same as starting it that way', () => {
    const turned = screen(412, 839);
    turned.shelf(DISCOVERED);
    turned.resize(839, 412);
    expect(targets(turned)).toEqual(targets(screen(839, 412)));
  });
});

describe('tileUnder / inRect (hit-testing puro)', () => {
  const tiles = [{ symbol: 'H' as const, x: 0, y: 0, size: 10 }, { symbol: 'O' as const, x: 20, y: 0, size: 10 }];

  it('tileUnder encuentra el tile que cubre el punto', () => {
    expect(tileUnder(5, 5, tiles)?.symbol).toBe('H');
    expect(tileUnder(25, 5, tiles)?.symbol).toBe('O');
    expect(tileUnder(15, 5, tiles)).toBeNull(); // hueco entre tiles
  });

  it('inRect respeta los bordes inclusive', () => {
    const r = { x: 0, y: 0, w: 10, h: 10 };
    expect(inRect(0, 0, r)).toBe(true);
    expect(inRect(10, 10, r)).toBe(true);
    expect(inRect(11, 5, r)).toBe(false);
  });
});
