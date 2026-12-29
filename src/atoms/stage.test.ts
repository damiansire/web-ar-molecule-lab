import { describe, expect, it } from 'vitest';
import { cameraToRoom, pixelsToRoom, ROOM_HEIGHT, roomToPixels, stageFor, USUAL_CAMERA_ASPECT } from './stage';

const WINDOWS = [[3396, 1355], [1663, 875], [1920, 1080], [1280, 720], [1024, 768], [900, 900]] as const;

describe('stageFor', () => {
  it.each(WINDOWS)('at %i × %i it fits, and shows almost all of the camera', (width, height) => {
    const stage = stageFor(width, height, USUAL_CAMERA_ASPECT);
    expect(stage.width).toBeLessThanOrEqual(width + 1e-6);
    expect(stage.height).toBeLessThanOrEqual(height + 1e-6);
    expect(Math.min(stage.seenX, stage.seenY)).toBeGreaterThanOrEqual(0.85 - 1e-6);
  });
});

describe('from one place to another', () => {
  const stage = stageFor(3396, 1355, USUAL_CAMERA_ASPECT);
  const point = { x: 0, y: 0 };

  it('the camera is seen as in a mirror', () => {
    cameraToRoom(stage, 0.25, 0.5, point);
    expect(point.x).toBeCloseTo(stage.halfWidth / 2);
    expect(point.y).toBeCloseTo(0);
  });

  it('what the crop leaves out is out of the room', () => {
    cameraToRoom(stage, 0.5, 0, point);
    expect(point.y).toBeGreaterThan(ROOM_HEIGHT / 2);
  });

  it('goes to pixels and back', () => {
    pixelsToRoom(stage, 300, 200, point);
    roomToPixels(stage, point.x, point.y, point);
    expect(point.x).toBeCloseTo(300);
    expect(point.y).toBeCloseTo(200);
  });
});
