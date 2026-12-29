import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Lab } from './lab';
import type { PlaceInView } from './place';
import { stageFor, USUAL_CAMERA_ASPECT } from './stage';
import { Watch } from './watch';

const stage = stageFor(1600, 900, USUAL_CAMERA_ASPECT);
const video = {} as HTMLVideoElement;

function fakeSight(x: number, holderY = 0.5) {
  const place: PlaceInView = {
    present: true, x, y: 0.5, holderY, size: 0.2, facing: { x: 0, y: 0, z: 1 }, fingers: { x: 0, y: 0, z: 0 }, sighting: 1,
  };
  const detector = { init: vi.fn(async () => {}), pump: vi.fn(), dispose: vi.fn(), resultCount: 0 };
  return { detector, update: vi.fn(), forget: vi.fn(), finder: { forgetLost: vi.fn(), pick: () => place } };
}

let hand: ReturnType<typeof fakeSight>;
let head: ReturnType<typeof fakeSight>;
let watch: Watch;
let lab: Lab;

beforeEach(() => {
  hand = fakeSight(0.5);
  head = fakeSight(0.2);
  watch = new Watch({ hand, head }, 'hand');
  lab = new Lab(() => {});
});

describe('Watch', () => {
  it('only the detector that was chosen looks at the camera, and the palm goes where it says', () => {
    watch.step(lab, stage, video, USUAL_CAMERA_ASPECT, 0);
    expect(lab.hand.palm.position.x).toBeCloseTo(0);
    expect(watch.choose('head')).toBe(true);
    watch.step(lab, stage, video, USUAL_CAMERA_ASPECT, 100);
    expect(lab.hand.palm.position.x).toBeGreaterThan(3);
    expect(hand.detector.pump).toHaveBeenCalledOnce();
    expect(head.detector.pump).toHaveBeenCalledOnce();
  });

  it('choosing another one stops the one that there was, and choosing the same one does nothing', () => {
    expect(watch.choose('hand')).toBe(false);
    expect(hand.detector.dispose).not.toHaveBeenCalled();
    watch.choose('head');
    expect(hand.detector.dispose).toHaveBeenCalledOnce();
    expect(watch.detector).toBe(head.detector);
  });

  it('tells how high whoever has it is, and not only where the atoms go', () => {
    const low = fakeSight(0.5, 0.9);
    new Watch({ hand, head: low }, 'head').step(lab, stage, video, USUAL_CAMERA_ASPECT, 0);
    expect(lab.hand.palm.position.y).toBeCloseTo(0);
    expect(lab.hand.palm.holderY).toBeLessThan(-3);
  });

  it('forgets who was there only in what is being used', () => {
    watch.choose('head');
    watch.forget();
    expect(head.forget).toHaveBeenCalledOnce();
    expect(hand.forget).not.toHaveBeenCalled();
  });

  it('each answer counts once, and none from before it was chosen', () => {
    head.detector.resultCount = 7;
    watch.choose('head');
    watch.step(lab, stage, video, USUAL_CAMERA_ASPECT, 0);
    expect(head.update).not.toHaveBeenCalled();
    head.detector.resultCount = 8;
    watch.step(lab, stage, video, USUAL_CAMERA_ASPECT, 100);
    watch.step(lab, stage, null, USUAL_CAMERA_ASPECT, 200);
    expect(head.update).toHaveBeenCalledOnce();
    expect(head.detector.pump).toHaveBeenCalledTimes(2);
  });
});
