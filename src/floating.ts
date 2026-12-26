/**
 * The last molecules made, floating around the cauldron. Each one appears in a room of its
 * own (see `Layout.floatingSlots`), so it never covers an atom, a button or a text.
 */
import type { Molecule } from './chemistry';
import type { FloatingSlot } from './layout';
import { moleculeReach } from './structure';

const MAX_FLOATING = 10;
const GROW_S = 0.4;

// What goes around each molecule, relative to the scale of its room.
export const HALO_RADIUS = 1.5;
/** From the center of the halo to the middle of the formula. */
export const FORMULA_Y = 1.8;
export const FORMULA_SIZE = 0.4;

export interface FloatingMolecule {
  readonly molecule: Molecule;
  /** Under 1 for the ones that do not fit in their halo at the scale of the others. */
  readonly fit: number;
  slot: FloatingSlot;
  /** Seconds since it could be seen. */
  age: number;
  rot: number;
  readonly rotVel: number;
}

export class FloatingMolecules {
  readonly items: FloatingMolecule[] = [];
  private slots: readonly FloatingSlot[] = [];

  /** The screen changed: everyone gets a new room, and the oldest leave if there are fewer. */
  setSlots(slots: readonly FloatingSlot[]): void {
    this.slots = slots.slice(0, MAX_FLOATING);
    this.items.splice(0, this.items.length - this.slots.length);
    this.items.forEach((item, i) => { item.slot = this.slots[i]; });
  }

  /** Takes a free room, or the one of the oldest. */
  add(molecule: Molecule): void {
    if (this.items.length === this.slots.length) this.items.shift();
    const slot = this.slots.find((candidate) => this.items.every((item) => item.slot !== candidate));
    if (!slot) return;
    const rot = (Math.random() - 0.5) * 0.3;
    const fit = Math.min(1, HALO_RADIUS / moleculeReach(molecule));
    this.items.push({ molecule, fit, slot, age: 0, rot, rotVel: (Math.random() - 0.5) * 0.4 });
  }

  clear(): void {
    this.items.length = 0;
  }

  /** The ones that share their room with the card grow again when it goes away. */
  update(dt: number, cardShown: boolean): void {
    for (const item of this.items) {
      item.age = cardShown && item.slot.underCard ? 0 : item.age + dt;
      item.rot += item.rotVel * dt;
    }
  }
}

/** Of the halo and the formula. It grows when it appears; 0 while it cannot be seen. */
export function floatingScale({ slot, age }: FloatingMolecule): number {
  return slot.scale * Math.min(1, age / GROW_S);
}

/** Of the molecule, which stays inside its halo while it turns. */
export function moleculeScale(item: FloatingMolecule): number {
  return floatingScale(item) * item.fit;
}

/** It sways a little, without leaving its room. */
export function floatingY({ slot, age }: FloatingMolecule): number {
  return slot.cy + Math.sin(age * 1.2) * slot.scale * 0.07;
}
