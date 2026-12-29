import { describe, expect, it } from 'vitest';
import { Stream } from './stream';

const STEP_S = 1 / 120;
const ROOM = 0.01;

describe('Stream', () => {
  // A thread that just left the hand has no front end yet, and then only its last piece could pull.
  it.each([['just left the hand', 0], ['has been falling for a while', 1]])('two pieces that came apart do not pull each other: a thread that %s', (_, ageS) => {
    const stream = new Stream();
    const first = stream.addToThread(0, 0, 0, 0, ROOM);
    const last = stream.addToThread(1.5, 0, 0, 0, ROOM);
    first.ageS = ageS;
    stream.cut();
    expect(last.ahead).toBe(first);
    stream.step(STEP_S, 0, 0);
    expect(last.ahead).toBeNull();
    expect(first.vx).toBe(0);
    expect(last.vx).toBe(0);
  });

  it('the end of a thread is drawn to the rest of it', () => {
    const stream = new Stream();
    const first = stream.addToThread(0, 0, 0, 0, ROOM);
    const last = stream.addToThread(0.5, 0, 0, 0, ROOM);
    stream.cut();
    stream.step(STEP_S, 0, 0);
    expect(last.ahead).toBe(first);
    expect(last.vx).toBeLessThan(0);
  });
});
