/**
 * Geometría de la UI (paleta de átomos, cuenco, botones Mezclar/Vaciar,
 * estante de inventario): derivada solo del tamaño del canvas (+ DPR) y del
 * inventario. Sin DOM ni estado de juego (manos, cuenco, voz).
 *
 * Every piece of the game screen has its own region here, also the two that are DOM (the
 * language selector and the card of a discovery), and no region covers another one at any
 * size. What is drawn and what can be grabbed or clicked read the same rectangles.
 */
import { ELEMENT_ORDER, type ElementSymbol } from './chemistry';

export interface Tile { symbol: ElementSymbol; x: number; y: number; size: number; }
export interface Rect { x: number; y: number; w: number; h: number; }
export interface CauldronGeo { cx: number; cy: number; r: number; }
export interface ShelfCell extends Rect { formula: string; }
/** Room of a floating molecule: its center and scale leave space for the formula below. */
export interface FloatingSlot extends Rect {
  cx: number; cy: number; scale: number;
  /** The card of a discovery uses this same room while it is on screen. */
  underCard: boolean;
}

const SHELF_MAX = 12; // celdas visibles del estante (las más recientes)

// CSS pixels, like every number inside `arrange`.
const EDGE = 16;
const TILE_MAX = 116;
/** Gap between atoms, relative to their size. */
const TILE_GAP = 0.24;
/** Under this size an atom is hard to hold a fingertip on, so a tall screen uses two rows. */
const TILE_COMFORTABLE = 56;
/** The same for a screen that is not tall, which has less height to give. */
const TILE_MIN = 44;
const CELL_MAX = 64;
const CELL_COMFORTABLE = 44;
const CELL_MIN = 32;
const BUTTON_GAP = 14;
/** With less than this radius, a wide screen puts the buttons beside the cauldron. */
const CAULDRON_COMFORTABLE = 100;
/** With less height than this between atoms and shelf, not even a card fits over the cauldron. */
const BAND_MIN = 250;
const FLOATING = { w: 128, h: 148, centerY: 64, scale: 40 };

interface Arrangement {
  hint: Rect;
  languageBar: Rect;
  tiles: Tile[];
  cauldron: CauldronGeo;
  mixButton: Rect;
  clearButton: Rect;
  infoCard: Rect;
  floatingSlots: FloatingSlot[];
  shelfLabel: Rect;
  /** Where each visible product goes, in order. */
  shelfCells: Rect[];
}

export class Layout {
  private readonly dpr: number;
  private arrangement: Arrangement;
  private shelfCache: ShelfCell[] | null = null;

  constructor(dpr: number) {
    this.dpr = dpr;
    this.arrangement = arrange(0, 0);
  }

  /** Llamar en cada resize del canvas (en device px): recalcula TODA la geometría. */
  resize(width: number, height: number) {
    this.arrangement = scale(arrange(width / this.dpr, height / this.dpr), this.dpr);
    this.shelfCache = null;
  }

  /** El estante cambia con el inventario, no con el tamaño del canvas. */
  invalidateShelf() {
    this.shelfCache = null;
  }

  /** What can be said (voice) or pressed (keyboard), left of the language selector. */
  hint(): Rect { return this.arrangement.hint; }

  languageBar(): Rect { return this.arrangement.languageBar; }

  tiles(): Tile[] { return this.arrangement.tiles; }

  /** Cuenco central (círculo). */
  cauldron(): CauldronGeo { return this.arrangement.cauldron; }

  mixButton(): Rect { return this.arrangement.mixButton; }

  clearButton(): Rect { return this.arrangement.clearButton; }

  /** Room for the card of the last discovery. */
  infoCard(): Rect { return this.arrangement.infoCard; }

  /** Room for each molecule that floats after a mix, the closest to the cauldron first. */
  floatingSlots(): FloatingSlot[] { return this.arrangement.floatingSlots; }

  shelfLabel(): Rect { return this.arrangement.shelfLabel; }

  /** Room of the whole shelf, for the text it has while it is empty. */
  emptyShelf(): Rect {
    const cells = this.arrangement.shelfCells;
    const first = cells[0], last = cells[cells.length - 1];
    return { x: first.x, y: first.y, w: this.arrangement.shelfLabel.w, h: last.y + last.h - first.y };
  }

  /** Celdas del estante (los últimos productos descubiertos). */
  shelf(invList: string[]): ShelfCell[] {
    if (this.shelfCache) return this.shelfCache;
    const cells = this.arrangement.shelfCells;
    return (this.shelfCache = invList.slice(-cells.length).map((formula, i) => ({ formula, ...cells[i] })));
  }
}

/** From top to bottom: hint and selector, atoms, cauldron with its buttons, and shelf. */
function arrange(width: number, height: number): Arrangement {
  const innerW = width - 2 * EDGE;

  const selectorW = width >= 768 ? 276 : 160;
  const languageBar = { x: width - EDGE - selectorW, y: 10, w: selectorW, h: 40 };
  const hint = { x: EDGE, y: 8, w: innerW - selectorW - 12, h: 44 };

  const tiles = arrangeTiles(width, height, 62);
  const lastTile = tiles[tiles.length - 1];

  const shelfCells = arrangeShelf(width, height);
  const shelfLabel = { x: EDGE, y: shelfCells[0].y - 25, w: innerW, h: 18 };

  const top = lastTile.y + lastTile.size + 14;
  const middle = { x: EDGE, y: top, w: innerW, h: shelfLabel.y - 10 - top };
  const center = arrangeCauldron(middle, width, height);
  const { cx, cy } = center.cauldron;
  const distance = (slot: FloatingSlot) => Math.hypot(slot.cx - cx, slot.cy - cy);
  center.floatingSlots.sort((a, b) => distance(a) - distance(b));
  return { hint, languageBar, tiles, ...center, shelfLabel, shelfCells };
}

function arrangeTiles(width: number, height: number, y: number): Tile[] {
  const sizeFor = (columns: number) => (width - 2 * EDGE) / (columns + (columns - 1) * TILE_GAP);
  const count = ELEMENT_ORDER.length;
  const inOneRow = Math.min(sizeFor(count), TILE_MAX, height * 0.18);
  const inTwoRows = Math.min(sizeFor(Math.ceil(count / 2)), TILE_MAX, height * 0.125);
  const twoRows = inOneRow < (height > width ? TILE_COMFORTABLE : TILE_MIN) && inTwoRows > inOneRow;
  const columns = twoRows ? Math.ceil(count / 2) : count;
  const size = Math.max(0, twoRows ? inTwoRows : inOneRow);
  const step = size * (1 + TILE_GAP);
  return ELEMENT_ORDER.map((symbol, i) => {
    const row = Math.floor(i / columns);
    const inRow = Math.min(columns, count - row * columns);
    const startX = (width - (inRow * step - size * TILE_GAP)) / 2;
    return { symbol, x: startX + (i % columns) * step, y: y + row * step, size };
  });
}

function arrangeShelf(width: number, height: number): Rect[] {
  const cellFor = (columns: number, gap: number, maxHeight: number) =>
    Math.max(0, Math.min((width - 2 * EDGE - (columns - 1) * gap) / columns, CELL_MAX, maxHeight));
  const inOneRow = cellFor(SHELF_MAX, 10, height * 0.13) >= (height > width ? CELL_COMFORTABLE : CELL_MIN);
  const columns = inOneRow ? SHELF_MAX : SHELF_MAX / 2;
  // A short phone only has room for the last six.
  const rows = inOneRow || height < 700 ? 1 : 2;
  const gap = inOneRow ? 10 : 8;
  const size = cellFor(columns, gap, height * (inOneRow ? 0.13 : 0.115));
  const y = height - EDGE - rows * size - (rows - 1) * gap;
  return Array.from({ length: columns * rows }, (_, i) => ({
    x: EDGE + (i % columns) * (size + gap),
    y: y + Math.floor(i / columns) * (size + gap),
    w: size,
    h: size,
  }));
}

type Middle = Pick<Arrangement, 'cauldron' | 'mixButton' | 'clearButton' | 'infoCard' | 'floatingSlots'>;

/** The cauldron, its two buttons and what appears after a mix, inside `area`. */
function arrangeCauldron(area: Rect, width: number, height: number): Middle {
  const cx = area.x + area.w / 2;
  const bottom = area.y + area.h;
  const buttonsW = Math.min(area.w, 384);
  const underCauldron = (y: number, h: number) => {
    const mixW = (buttonsW - BUTTON_GAP) * 0.6;
    const x = cx - buttonsW / 2;
    return {
      mixButton: { x, y, w: mixW, h },
      clearButton: { x: x + mixW + BUTTON_GAP, y, w: buttonsW - BUTTON_GAP - mixW, h },
    };
  };

  // Desktop and tablet: what appears goes beside the cauldron.
  const stackedRadius = Math.min(area.w * 0.175, height * 0.26, 230, (area.h - 30 - 64) / 2);
  const halfColumn = Math.max(stackedRadius, buttonsW / 2) + 20;
  if (stackedRadius >= CAULDRON_COMFORTABLE && area.w / 2 - halfColumn >= 240) {
    const r = stackedRadius;
    const cy = Math.min(Math.max(height / 2, area.y + r), bottom - 64 - 30 - r);
    return {
      cauldron: { cx, cy, r },
      ...underCauldron(cy + r + 30, 64),
      ...besideCauldron(area, cx - halfColumn, cx + halfColumn),
    };
  }

  // Phone on its side or with its screen split in two: there is no height for the buttons
  // below, so they go on the left.
  if (width > height || area.h < BAND_MIN) {
    const r = Math.max(0, Math.min(area.h / 2, area.w * 0.15));
    const cy = area.y + area.h / 2;
    const h = Math.max(0, Math.min((area.h - BUTTON_GAP) / 2, 64));
    const w = Math.min(170, area.w / 2 - r - 24);
    const x = cx - r - 24 - w;
    return {
      cauldron: { cx, cy, r },
      mixButton: { x, y: cy - BUTTON_GAP / 2 - h, w, h },
      clearButton: { x, y: cy + BUTTON_GAP / 2, w, h },
      ...besideCauldron(area, x - 12, cx + r + 20),
    };
  }

  // Portrait: what appears goes in a band between the atoms and the cauldron, which gives
  // up part of its size for it on a short screen.
  const buttonH = area.h < 300 ? 48 : 64;
  const below = 18 + buttonH;
  const besideBand = (area.h - 168 - below) / 2;
  const r = Math.max(0, Math.min(area.w * 0.27, Math.max(area.w * 0.2, besideBand), (area.h - below) / 2));
  const spare = area.h - 2 * r - below;
  const bandH = Math.max(0, Math.min(spare - 12, 240));
  const cy = area.y + spare - Math.max(0, spare - 12 - bandH) / 2 + r;
  return {
    cauldron: { cx, cy, r },
    ...underCauldron(cy + r + 18, buttonH),
    ...cardAndFloating({ ...area, h: bandH }, []),
  };
}

function besideCauldron(area: Rect, leftEnd: number, rightStart: number): Pick<Middle, 'infoCard' | 'floatingSlots'> {
  const right = { ...area, x: rightStart, w: area.x + area.w - rightStart };
  return cardAndFloating(right, slotsIn({ ...area, w: leftEnd - area.x }));
}

/** The card on the right of `area` and floating molecules in the rest of it. */
function cardAndFloating(area: Rect, otherSlots: FloatingSlot[]): Pick<Middle, 'infoCard' | 'floatingSlots'> {
  const w = Math.min(352, area.w);
  const infoCard = { ...area, x: area.x + area.w - w, w };
  const slots = [...otherSlots, ...slotsIn({ ...area, w: area.w - w - 12 })];
  if (slots.length > 0) return { infoCard, floatingSlots: slots };
  // Without room for both, they take turns: the molecules wait until the card goes away.
  return { infoCard, floatingSlots: slotsIn(infoCard).map((slot) => ({ ...slot, underCard: true })) };
}

/** As many rooms for a floating molecule as fit in `area`, spread over it. */
function slotsIn(area: Rect): FloatingSlot[] {
  const size = [1, 0.7].find((k) => area.w >= FLOATING.w * k && area.h >= FLOATING.h * k);
  if (size === undefined) return [];
  const w = FLOATING.w * size, h = FLOATING.h * size;
  const columns = Math.floor(area.w / w), rows = Math.floor(area.h / h);
  const cellW = area.w / columns, cellH = area.h / rows;
  return Array.from({ length: columns * rows }, (_, i) => {
    const x = area.x + ((i % columns) + 0.5) * cellW - w / 2;
    const y = area.y + (Math.floor(i / columns) + 0.5) * cellH - h / 2;
    return { x, y, w, h, cx: x + w / 2, cy: y + FLOATING.centerY * size, scale: FLOATING.scale * size, underCard: false };
  });
}

/** From CSS pixels to the device pixels of the canvas. */
function scale(a: Arrangement, k: number): Arrangement {
  const rect = (r: Rect): Rect => ({ x: r.x * k, y: r.y * k, w: r.w * k, h: r.h * k });
  return {
    hint: rect(a.hint),
    languageBar: rect(a.languageBar),
    tiles: a.tiles.map((tile) => ({ symbol: tile.symbol, x: tile.x * k, y: tile.y * k, size: tile.size * k })),
    cauldron: { cx: a.cauldron.cx * k, cy: a.cauldron.cy * k, r: a.cauldron.r * k },
    mixButton: rect(a.mixButton),
    clearButton: rect(a.clearButton),
    infoCard: rect(a.infoCard),
    floatingSlots: a.floatingSlots.map((slot) => ({
      ...slot, ...rect(slot), cx: slot.cx * k, cy: slot.cy * k, scale: slot.scale * k,
    })),
    shelfLabel: rect(a.shelfLabel),
    shelfCells: a.shelfCells.map(rect),
  };
}

/** Hit-testing puro, sin estado: ¿qué tile de la paleta cubre (px,py)? */
export function tileUnder(px: number, py: number, tiles: Tile[]): Tile | null {
  return tiles.find((t) => px >= t.x && px <= t.x + t.size && py >= t.y && py <= t.y + t.size) ?? null;
}

/** Hit-testing puro: ¿(px,py) cae dentro de un rectángulo? */
export function inRect(px: number, py: number, r: Rect): boolean {
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}
