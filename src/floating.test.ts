import { describe, it, expect } from 'vitest';
import { ELEMENTS, MOLECULES, type Molecule } from './chemistry';
import { FloatingMolecules, FORMULA_SIZE, FORMULA_Y, HALO_RADIUS, floatingScale, floatingY, moleculeScale } from './floating';
import { Layout, type FloatingSlot, type Rect } from './layout';
import { BALL_RADIUS } from './structure';
import { SCREENS } from './test-screens';

const slots = (count: number, underCard = false): FloatingSlot[] =>
  Array.from({ length: count }, (_, i) => ({ x: i * 128, y: 0, w: 128, h: 148, cx: i * 128 + 64, cy: 64, scale: 40, underCard }));
const roomsOf = (floating: FloatingMolecules) => floating.items.map((item) => item.slot.x / 128);

describe('FloatingMolecules', () => {
  it('gives each one a room, and the new one takes the room of the oldest', () => {
    const floating = new FloatingMolecules();
    floating.setSlots(slots(2));
    MOLECULES.slice(0, 3).forEach((molecule) => floating.add(molecule));
    expect(floating.items.map((item) => item.molecule)).toEqual(MOLECULES.slice(1, 3));
    expect(roomsOf(floating)).toEqual([1, 0]);
  });

  it('keeps the newest when the screen has fewer rooms', () => {
    const floating = new FloatingMolecules();
    floating.setSlots(slots(4));
    MOLECULES.slice(0, 4).forEach((molecule) => floating.add(molecule));
    floating.setSlots(slots(1));
    expect(floating.items.map((item) => item.molecule)).toEqual([MOLECULES[3]]);
    expect(roomsOf(floating)).toEqual([0]);
    floating.setSlots([]);
    floating.add(MOLECULES[0]);
    expect(floating.items).toEqual([]);
  });

  it('grows and sways without leaving its room', () => {
    const floating = new FloatingMolecules();
    floating.setSlots(slots(1));
    floating.add(MOLECULES[0]);
    const [item] = floating.items;
    expect(floatingScale(item)).toBe(0);
    for (let i = 0; i < 200; i++) {
      floating.update(0.05, true);
      const halo = floatingScale(item) * 1.5;
      expect(floatingScale(item)).toBeLessThanOrEqual(40);
      expect(floatingY(item) - halo).toBeGreaterThanOrEqual(0);
    }
  });

  it('waits for the card to go away when they share the room, also if it was already there', () => {
    const floating = new FloatingMolecules();
    floating.setSlots(slots(1, true));
    floating.add(MOLECULES[0]);
    const [item] = floating.items;
    floating.update(1, true);
    expect(floatingScale(item)).toBe(0);
    floating.update(1, false);
    expect(floatingScale(item)).toBe(40);
    expect(moleculeScale(item)).toBe(40); // water fits as it is
    floating.update(1, true);
    expect(floatingScale(item)).toBe(0);
  });
});

/** What the balls of a molecule cover during a whole turn, as each renderer turns it. */
function turnedBox(molecule: Molecule, renderer: '3D' | '2D'): Rect {
  let left = 0, right = 0, top = 0, bottom = 0;
  for (let degrees = 0; degrees < 360; degrees += 3) {
    const cos = Math.cos(degrees * Math.PI / 180), sin = Math.sin(degrees * Math.PI / 180);
    for (const { symbol, x, y, z = 0 } of molecule.atoms) {
      const r = ELEMENTS[symbol].radius * BALL_RADIUS;
      const [px, py] = renderer === '3D' ? [x * cos + z * sin, y] : [x * cos - y * sin, x * sin + y * cos];
      left = Math.min(left, px - r); right = Math.max(right, px + r);
      top = Math.min(top, py - r); bottom = Math.max(bottom, py + r);
    }
  }
  return { x: left, y: top, w: right - left, h: bottom - top };
}

describe.each(['3D', '2D'] as const)('A floating molecule in %s', (renderer) => {
  const turned = MOLECULES.map((molecule) => ({ molecule, box: turnedBox(molecule, renderer) }));

  it.each(SCREENS)('stays in its room and off its formula while it turns, whichever it is (%i×%i)', (width, height) => {
    const layout = new Layout(1);
    layout.resize(width, height);
    const outside: string[] = [];
    layout.floatingSlots().forEach((slot, room) => {
      for (const { molecule, box } of turned) {
        const floating = new FloatingMolecules();
        floating.setSlots([slot]);
        floating.add(molecule);
        const [item] = floating.items;
        // A whole sway, once it has grown.
        for (let t = 0; t < 6; t += 0.25) {
          floating.update(0.25, false);
          const cy = floatingY(item), scale = moleculeScale(item), around = floatingScale(item);
          const formulaTop = cy + around * (FORMULA_Y - FORMULA_SIZE / 2);
          const inside = slot.cx + box.x * scale >= slot.x && slot.cx + (box.x + box.w) * scale <= slot.x + slot.w
            && cy + box.y * scale >= slot.y && cy - around * HALO_RADIUS >= slot.y
            && cy + (box.y + box.h) * scale <= formulaTop
            && formulaTop + around * FORMULA_SIZE <= slot.y + slot.h;
          if (!inside) { outside.push(`${molecule.formula} in room ${room}`); break; }
        }
      }
    });
    expect(outside).toEqual([]);
  });
});
