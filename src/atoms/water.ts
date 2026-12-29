/** Water in the hand, and how it falls. */
import { Vector3 } from 'three';
import type { Palm } from './in-hand';
import { CANDLE, FLOOR_Y } from './stage';

/** How long it stays in the hand before it falls: enough to see that it is water. */
export const IN_HAND_S = 0.8;
const POUR_S = 0.7;
const GRAVITY = 22;
const DROPS_PER_POUR = 46;
const MAX_DROPS = DROPS_PER_POUR * 4;
const HAND_FOLLOW_RATE = 18;
const SPLASH_KEEPS = 0.22;

export interface Drop {
  readonly position: Vector3;
  readonly velocity: Vector3;
  radius: number;
  /** Drops that already splashed only fall. */
  splashed: boolean;
  alive: boolean;
}

/** The water that is still together. */
export interface Puddle {
  readonly position: Vector3;
  /** The hand that has it: it falls from wherever that hand is. */
  readonly palm: Palm;
  age: number;
  poured: number;
  /** How much is still in it, 1..0. */
  left: number;
}

export class Water {
  readonly drops: readonly Drop[] = Array.from({ length: MAX_DROPS }, () => ({
    position: new Vector3(), velocity: new Vector3(), radius: 0, splashed: false, alive: false,
  }));
  readonly puddles: Puddle[] = [];
  private readonly onCandle: () => void;
  private nextDrop = 0;

  /** `onCandle` is called for every drop that falls on the wick. */
  constructor(onCandle: () => void) {
    this.onCandle = onCandle;
  }

  hold(at: Vector3, palm: Palm): void {
    this.puddles.push({ position: at.clone(), palm, age: 0, poured: 0, left: 1 });
  }

  reset(): void {
    this.puddles.length = 0;
    this.drops.forEach((drop) => { drop.alive = false; });
  }

  step(dt: number): void {
    for (const puddle of this.puddles) this.pour(puddle, dt);
    if (this.puddles.length > 0 && this.puddles[0].poured === DROPS_PER_POUR) this.puddles.shift();
    for (const drop of this.drops) if (drop.alive) this.fall(drop, dt);
  }

  private pour(puddle: Puddle, dt: number): void {
    puddle.age += dt;
    if (puddle.palm.present) puddle.position.lerp(puddle.palm.position, 1 - Math.exp(-HAND_FOLLOW_RATE * dt));
    const due = Math.min(1, Math.max(0, (puddle.age - IN_HAND_S) / POUR_S)) * DROPS_PER_POUR;
    for (; puddle.poured < Math.floor(due); puddle.poured++) {
      const drop = this.drops[this.nextDrop];
      this.nextDrop = (this.nextDrop + 1) % this.drops.length;
      drop.position.copy(puddle.position);
      drop.position.x += (Math.random() - 0.5) * 0.7;
      drop.position.y -= Math.random() * 0.3;
      drop.position.z += (Math.random() - 0.5) * 0.4;
      drop.velocity.set((Math.random() - 0.5) * 0.8, -1 - Math.random(), 0);
      drop.radius = 0.09 + Math.random() * 0.13;
      drop.splashed = false;
      drop.alive = true;
    }
    puddle.left = 1 - puddle.poured / DROPS_PER_POUR;
  }

  private fall(drop: Drop, dt: number): void {
    const { position } = drop;
    const wasAbove = position.y > CANDLE.waxTop;
    drop.velocity.y -= GRAVITY * dt;
    position.addScaledVector(drop.velocity, dt);
    if (position.y < FLOOR_Y - 0.5) drop.alive = false;
    // It only hits the candle from above: poured lower than that, it falls past it.
    if (drop.splashed || !wasAbove || position.y > CANDLE.waxTop) return;
    if (Math.abs(position.x - CANDLE.x) > CANDLE.waxRadius + drop.radius) return;
    drop.splashed = true;
    position.y = CANDLE.waxTop;
    drop.radius *= 0.6;
    drop.velocity.set((Math.random() - 0.5) * 6, -drop.velocity.y * SPLASH_KEEPS * (0.5 + Math.random()), 0);
    this.onCandle();
  }
}
