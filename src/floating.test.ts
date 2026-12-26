import { describe, it, expect } from 'vitest';
import { MOLECULES } from './chemistry';
import { FloatingMolecules, floatingScale, floatingY } from './floating';
import type { FloatingSlot } from './layout';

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
    floating.update(1, true);
    expect(floatingScale(item)).toBe(0);
  });
});
