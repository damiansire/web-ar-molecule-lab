/**
 * The whole experiment without a screen: the hand, the candle, the water, and what each
 * molecule does a moment after it is made.
 */
import { Vector3 } from 'three';
import { centreOf, type Body } from './body';
import { Candle, type CandleState } from './candle';
import { InHand, WATER, type HandEvent } from './in-hand';
import { CANDLE } from './stage';
import { Water } from './water';

export type LabEvent =
  | HandEvent
  /** The molecule turned into water, that is still in the hand. */
  | { readonly type: 'becameWater' }
  /** Water starts to pour from the hand. `wasTilted`: it was quiet there, and turning the hand did it. */
  | { readonly type: 'spilled'; readonly wasTilted: boolean }
  /** A gas went into the flame. */
  | { readonly type: 'gas'; readonly formula: GasFormula; readonly from: Vector3 }
  | { readonly type: 'candle'; readonly state: CandleState };

export type GasFormula = 'O₂' | 'CO₂';

/** Time to see the whole molecule and read its name. */
export const SHOWN_S = 1;
/** From the flame to the nearest atom: what a palm next to the candle has in it is near. */
const NEAR_FLAME = 3;
/**
 * Over a head it has to go down: a low chair or a high camera would be enough to be near all the
 * time. And the head has to be more or less over the candle, not lower than what the camera sees.
 */
const BESIDE_CANDLE = 3;
/** About an eighth of what the camera sees, from top to bottom. */
export const BEND = 1.2;
/** What a gas takes from the hand to the flame. */
export const GAS_TRAVEL_S = 0.45;

const _centre = /*@__PURE__*/ new Vector3();

export class Lab {
  readonly hand: InHand;
  readonly candle: Candle;
  readonly water: Water;
  /** What is made is over a head and not in a hand: the person bends down to bring it to the candle. */
  isOverHead = false;
  /** Where the head was at its highest since it has something: who sat down before that has not bent. */
  private highestY = -Infinity;
  private readonly onEvent: (event: LabEvent) => void;
  private readonly gases: { readonly formula: GasFormula; leftS: number }[] = [];

  constructor(onEvent: (event: LabEvent) => void) {
    this.onEvent = onEvent;
    this.hand = new InHand((event) => {
      if (event.type === 'appeared' && event.body === this.hand.body) {
        this.highestY = -Infinity;
        this.water.giveWay();
      }
      onEvent(event);
    });
    this.candle = new Candle((state) => onEvent({ type: 'candle', state }));
    this.water = new Water(() => this.candle.putOut(), (wasTilted) => onEvent({ type: 'spilled', wasTilted }));
  }

  /** Something is in the palm, or about to fall from it: another hand must not take it away. */
  get isHandBusy(): boolean {
    return this.hand.body !== null || this.water.isInHand;
  }

  get hasGas(): boolean {
    const formula = this.hand.body?.molecule?.formula;
    return formula !== undefined && isGas(formula);
  }

  reset(): void {
    this.hand.reset();
    this.water.reset();
    this.gases.length = 0;
    this.candle.relight();
  }

  step(dt: number): void {
    this.hand.step(dt);
    this.water.step(dt);
    this.candle.step(dt);
    this.moveGases(dt);
    const { palm } = this.hand;
    if (palm.present) this.highestY = Math.max(this.highestY, palm.holderY);
    const { body } = this.hand;
    if (body && this.canAct(body)) this.act(body);
  }

  private canAct(body: Body): boolean {
    const { molecule, sinceBond } = body;
    if (!molecule || sinceBond < SHOWN_S) return false;
    if (molecule.formula === WATER) return true;
    if (!isGas(molecule.formula) || this.candle.state === 'out') return false;
    return this.isOverHead ? this.isBentToFlame() : body.atoms.some(({ position }) => toFlame(position) < NEAR_FLAME);
  }

  /** By where the head is and not by its atoms: which of them is lower is a matter of luck. */
  private isBentToFlame(): boolean {
    const { position, holderY } = this.hand.palm;
    return Math.abs(position.x - CANDLE.x) < BESIDE_CANDLE && this.highestY - holderY > BEND;
  }

  private act(body: Body): void {
    const formula = body.molecule?.formula;
    centreOf(body, _centre);
    this.hand.takeOut();
    if (formula === WATER) {
      this.water.hold(_centre, this.hand.palm, this.isOverHead);
      this.onEvent({ type: 'becameWater' });
    } else if (formula !== undefined && isGas(formula)) {
      this.gases.push({ formula, leftS: GAS_TRAVEL_S });
      this.onEvent({ type: 'gas', formula, from: _centre.clone() });
    }
  }

  private moveGases(dt: number): void {
    for (const gas of this.gases) gas.leftS -= dt;
    // They all take the same time, so the first one to leave is the first one to arrive.
    if (this.gases.length === 0 || this.gases[0].leftS > 0) return;
    if (this.gases.shift()?.formula === 'O₂') this.candle.feed();
    else this.candle.putOut();
  }
}

function toFlame({ x, y }: Vector3): number {
  return Math.hypot(x - CANDLE.x, y - CANDLE.flameY);
}

export function isGas(formula: string): formula is GasFormula {
  return formula === 'O₂' || formula === 'CO₂';
}
