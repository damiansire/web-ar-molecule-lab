/** The candle: it burns, grows with oxygen, goes out, and lights itself again to try once more. */

export const RELIGHT_S = 4;
export const FED_S = 4;
const FED_FLAME = 2.4;
const CHANGE_RATE = 7;

export type CandleState = 'burning' | 'fed' | 'out';

export class Candle {
  private _state: CandleState = 'burning';
  private untilChange = 0;
  private _flame = 1;
  private readonly onChange: (state: CandleState) => void;

  constructor(onChange: (state: CandleState) => void) {
    this.onChange = onChange;
  }

  get state(): CandleState {
    return this._state;
  }

  /** Size of the flame that shows: 0 when it is out, 1 when it just burns. */
  get flame(): number {
    return this._flame;
  }

  /** Oxygen on the flame. */
  feed(): void {
    if (this._state !== 'out') this.change('fed', FED_S);
  }

  /** Water or carbon dioxide on the flame. */
  putOut(): void {
    if (this._state !== 'out') this.change('out', RELIGHT_S);
  }

  relight(): void {
    if (this._state !== 'burning') this.change('burning', 0);
  }

  step(dt: number): void {
    if (this._state !== 'burning') {
      this.untilChange -= dt;
      if (this.untilChange <= 0) this.relight();
    }
    const size = this._state === 'out' ? 0 : this._state === 'fed' ? FED_FLAME : 1;
    this._flame += (size - this._flame) * (1 - Math.exp(-CHANGE_RATE * dt));
    if (this._state === 'out' && this._flame < 0.02) this._flame = 0;
  }

  private change(state: CandleState, forSeconds: number): void {
    this._state = state;
    this.untilChange = forSeconds;
    this.onChange(state);
  }
}
