import { beforeEach, describe, expect, it } from 'vitest';
import type { Face } from './face-worker-protocol';
import { Head, HEAD_LOST_AFTER_MS } from './head';
import { LOST_WITHOUT_ANSWERS_MS } from './place';

const FRAME_MS = 60;

/** A face with its eyes around (x, y) and its mouth `size` below, tilted to the right of the camera. */
function face(x: number, y: number, tilt = 0, size = 0.1): Face {
  const at = (across: number, down: number) => ({
    x: x + across * Math.cos(tilt) - down * Math.sin(tilt), y: y + across * Math.sin(tilt) + down * Math.cos(tilt),
  });
  return [at(-0.05, 0), at(0.05, 0), at(0, size / 2), at(0, size), at(-0.1, 0), at(0.1, 0)];
}

let head: Head;
beforeEach(() => { head = new Head(); });

describe('Head', () => {
  it('the place is over the hair, in the middle', () => {
    head.update(face(0.4, 0.5), 1, 0);
    const place = head.pick();
    expect(place?.x).toBeCloseTo(0.4);
    expect(place?.y).toBeCloseTo(0.25);
  });

  it('goes to the side to which the head leans', () => {
    head.update(face(0.4, 0.6, 0.5), 1, 0);
    expect(head.pick()?.x).toBeGreaterThan(0.45);
    // In the mirror it is the other side.
    expect(head.pick()?.facing.x).toBeLessThan(-0.3);
  });

  it('stays in sight when the head is at the top of the camera', () => {
    head.update(face(0.5, 0.1), 1, 0);
    expect(head.pick()?.y).toBeCloseTo(0.22);
  });

  // At a desk the face is almost half of the image, and the hair is out of it.
  it('close to the camera, what is over the head goes down with it from the first moment', () => {
    head.update(face(0.5, 0.42, 0, 0.18), 1, 0);
    expect(head.pick()?.y).toBeCloseTo(0.22);
    let now = 0;
    for (let y = 0.42; y < 0.6; y += 0.02) head.update(face(0.5, y, 0, 0.18), 1, now += FRAME_MS);
    for (let i = 0; i < 5; i++) head.update(face(0.5, 0.6, 0, 0.18), 1, now += FRAME_MS);
    expect(head.pick()?.y).toBeCloseTo(0.4, 1);
    // The head went down as much as the eyes, wherever the place is.
    expect(head.pick()?.holderY).toBeCloseTo(0.6);
    // And whoever stays there has it over the hair a few seconds later.
    for (let i = 0; i < 100; i++) head.update(face(0.5, 0.75, 0, 0.18), 1, now += FRAME_MS);
    expect(head.pick()?.y).toBeCloseTo(0.3, 1);
  });

  it('who stood up at the desk and sits down has it over the hair soon, and has not bent', () => {
    head.update(face(0.5, 0.42, 0, 0.18), 1, 0);
    const sitting = head.pick()!.holderY;
    let now = 0;
    // The eyes are almost at the top of the camera.
    for (let i = 0; i < 50; i++) head.update(face(0.5, 0.15, 0, 0.18), 1, now += FRAME_MS);
    expect(sitting - head.pick()!.holderY).toBeLessThan(0.05);
    for (let i = 0; i < 100; i++) head.update(face(0.5, 0.42, 0, 0.18), 1, now += FRAME_MS);
    expect(head.pick()?.y).toBeCloseTo(0.22);
  });

  it('a head that is lost for a moment is still there, and then it is not', () => {
    head.update(face(0.5, 0.5), 1, 0);
    head.update(null, 1, FRAME_MS);
    head.forgetLost(FRAME_MS);
    expect(head.pick()).not.toBeNull();
    head.forgetLost(HEAD_LOST_AFTER_MS);
    expect(head.pick()).toBeNull();
  });

  it('forgets the one that there was at once', () => {
    head.update(face(0.5, 0.42, 0, 0.18), 1, 0);
    head.forget();
    expect(head.pick()).toBeNull();
    // Nor does the next one start as low as that one was.
    head.update(face(0.5, 0.6), 1, FRAME_MS);
    expect(head.pick()?.y).toBeCloseTo(0.35);
  });

  it('a detector that is slow to answer does not lose it, and one that died does', () => {
    head.update(face(0.5, 0.5), 1, 0);
    head.forgetLost(HEAD_LOST_AFTER_MS * 2);
    expect(head.pick()).not.toBeNull();
    head.forgetLost(LOST_WITHOUT_ANSWERS_MS);
    expect(head.pick()).toBeNull();
  });
});
