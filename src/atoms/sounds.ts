/** Every sound is made here, with no files to download. */
import type { LabEvent } from './lab';
import { IN_HAND_S } from './water';

interface Tone {
  readonly type: OscillatorType;
  readonly from: number;
  readonly to: number;
  readonly volume: number;
  readonly lengthS: number;
}

interface Rush {
  readonly filter: BiquadFilterType;
  readonly from: number;
  readonly to: number;
  readonly volume: number;
  readonly lengthS: number;
  /** How long it takes to reach its volume. */
  readonly swellS: number;
}

/** The loudest moment, a bond that closes a molecule, stays under 1: over it, it would crackle. */
const VOLUME = 1.4;
const BETWEEN_CLICKS_S = 0.07;
const CLICK: Rush = { filter: 'bandpass', from: 3200, to: 2200, volume: 0.9, lengthS: 0.03, swellS: 0.001 };
const CLICK_BODY: Tone = { type: 'triangle', from: 620, to: 240, volume: 0.34, lengthS: 0.09 };
const APPEAR: Tone = { type: 'sine', from: 330, to: 660, volume: 0.2, lengthS: 0.12 };
const THUD: Tone = { type: 'sine', from: 210, to: 80, volume: 0.42, lengthS: 0.16 };
const CHORD = [523.25, 659.25, 783.99, 1046.5];
const POUR: Rush = { filter: 'bandpass', from: 700, to: 1700, volume: 0.4, lengthS: 1.3, swellS: 0.75 };
const HISS: Rush = { filter: 'highpass', from: 2600, to: 5200, volume: 0.3, lengthS: 0.9, swellS: 0.02 };
const WHOOSH: Rush = { filter: 'lowpass', from: 240, to: 950, volume: 0.95, lengthS: 1.1, swellS: 0.3 };
const MATCH: Rush = { filter: 'bandpass', from: 1500, to: 3400, volume: 0.22, lengthS: 0.35, swellS: 0.08 };

export class Sounds {
  private readonly audio: AudioContext;
  private readonly noise: AudioBuffer;
  private readonly out: GainNode;

  /** The browser only lets it sound if it is made after a click. */
  constructor(audio: AudioContext) {
    this.audio = audio;
    this.noise = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
    const samples = this.noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    this.out = audio.createGain();
    this.out.gain.value = VOLUME;
    this.out.connect(audio.destination);
  }

  play(event: LabEvent): void {
    switch (event.type) {
      case 'appeared':
        this.tone(APPEAR, 0);
        break;
      case 'bonded':
        // A double bond clicks twice.
        for (let i = 0; i < event.bond.order; i++) {
          this.rush(CLICK, i * BETWEEN_CLICKS_S);
          this.tone(CLICK_BODY, i * BETWEEN_CLICKS_S);
        }
        break;
      case 'closed':
        CHORD.forEach((from, i) => this.tone(
          { type: 'triangle', from, to: from, volume: 0.17, lengthS: 0.6 }, 0.16 + i * 0.075,
        ));
        break;
      case 'bounced':
        this.tone(THUD, 0);
        break;
      case 'poured':
        // It is heard when it falls, not while it is still in the hand.
        this.rush(POUR, IN_HAND_S - POUR.swellS / 2);
        break;
      case 'candle':
        this.rush(event.state === 'out' ? HISS : event.state === 'fed' ? WHOOSH : MATCH, 0);
        break;
      case 'gas':
        break;
      default: {
        const unhandled: never = event;
        throw new Error(`Event without a sound: ${JSON.stringify(unhandled)}`);
      }
    }
  }

  private tone({ type, from, to, volume, lengthS }: Tone, delayS: number): void {
    const start = this.audio.currentTime + delayS;
    const oscillator = this.audio.createOscillator();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, start);
    oscillator.frequency.exponentialRampToValueAtTime(to, start + lengthS);
    oscillator.connect(this.envelope(volume, start, 0.004, lengthS));
    oscillator.start(start);
    oscillator.stop(start + lengthS);
  }

  private rush({ filter, from, to, volume, lengthS, swellS }: Rush, delayS: number): void {
    const start = this.audio.currentTime + delayS;
    const source = this.audio.createBufferSource();
    source.buffer = this.noise;
    // It starts anywhere in the noise, so it can reach the end of it.
    source.loop = true;
    const shape = this.audio.createBiquadFilter();
    shape.type = filter;
    shape.frequency.setValueAtTime(from, start);
    shape.frequency.exponentialRampToValueAtTime(to, start + lengthS);
    source.connect(shape).connect(this.envelope(volume, start, swellS, lengthS));
    source.start(start, Math.random());
    source.stop(start + lengthS);
  }

  private envelope(volume: number, start: number, swellS: number, lengthS: number): GainNode {
    const gain = this.audio.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + swellS);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + lengthS);
    gain.connect(this.out);
    return gain;
  }
}
