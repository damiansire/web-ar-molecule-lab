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
  | { readonly type: 'poured' }
  /** A gas went into the flame. */
  | { readonly type: 'gas'; readonly formula: GasFormula; readonly from: Vector3 }
  | { readonly type: 'candle'; readonly state: CandleState };

export type GasFormula = 'O₂' | 'CO₂';

/** Time to see the whole molecule and read its name. */
export const SHOWN_S = 1;
/** From the flame to the nearest atom: what a palm next to the candle has in it is near. */
const NEAR_FLAME = 3;
/** What a gas takes from the hand to the flame. */
export const GAS_TRAVEL_S = 0.45;

const _centre = /*@__PURE__*/ new Vector3();

export class Lab {
  readonly hand: InHand;
  readonly candle: Candle;
  readonly water: Water;
  private readonly onEvent: (event: LabEvent) => void;
  private readonly gases: { readonly formula: GasFormula; leftS: number }[] = [];

  constructor(onEvent: (event: LabEvent) => void) {
    this.onEvent = onEvent;
    this.hand = new InHand(onEvent);
    this.candle = new Candle((state) => onEvent({ type: 'candle', state }));
    this.water = new Water(() => this.candle.putOut());
  }

  /** Something is in the palm, or about to fall from it: another hand must not take it away. */
  get isHandBusy(): boolean {
    return this.hand.body !== null || this.water.puddles.length > 0;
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
    const { body } = this.hand;
    if (body && this.canAct(body)) this.act(body);
  }

  private canAct({ molecule, sinceBond, atoms }: Body): boolean {
    if (!molecule || sinceBond < SHOWN_S) return false;
    if (molecule.formula === WATER) return true;
    if (!isGas(molecule.formula) || this.candle.state === 'out') return false;
    return atoms.some(({ position }) =>
      Math.hypot(position.x - CANDLE.x, position.y - CANDLE.flameY) < NEAR_FLAME);
  }

  private act(body: Body): void {
    const formula = body.molecule?.formula;
    centreOf(body, _centre);
    this.hand.takeOut();
    if (formula === WATER) {
      this.water.hold(_centre, this.hand.palm);
      this.onEvent({ type: 'poured' });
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

export function isGas(formula: string): formula is GasFormula {
  return formula === 'O₂' || formula === 'CO₂';
}
