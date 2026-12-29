import {
  HalfFloatType, Object3D, UnsignedByteType, Vector3, type TextureDataType, type WebGLRenderer, type WebGLRenderTarget,
} from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Water } from '../water';
import { WaterView } from './water-view';

const COMPLETE = 1;
const INCOMPLETE = 2;

/** It has every extension, and only draws to the textures that it can. */
function rendererOf(canDrawTo: (type: TextureDataType) => boolean) {
  let current: WebGLRenderTarget | null = null;
  const drawnTo: TextureDataType[] = [];
  const checkFramebufferStatus = vi.fn(() => (current && !canDrawTo(current.texture.type) ? INCOMPLETE : COMPLETE));
  const gl = {
    FRAMEBUFFER_COMPLETE: COMPLETE, getExtension: () => ({}), getParameter: () => 'A graphics card', checkFramebufferStatus,
  };
  const renderer = {
    getContext: () => gl,
    setRenderTarget: (target: WebGLRenderTarget | null) => { current = target; },
    render: () => { if (current) drawnTo.push(current.texture.type); },
  };
  return { renderer: renderer as unknown as WebGLRenderer, drawnTo, checkFramebufferStatus, isOnScreen: () => current === null };
}

const water = new Water(() => {});

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  water.reset();
  water.hold(new Vector3(), {
    position: new Vector3(), present: true, holderY: 0, size: 2, facing: new Vector3(0, 1, 0), fingers: new Vector3(), sighting: 1,
  }, false);
  water.step(0.1);
});

afterEach(() => { vi.restoreAllMocks(); });

describe('WaterView', () => {
  it('draws with all the detail when the card can', () => {
    const { renderer, drawnTo } = rendererOf(() => true);
    new WaterView(new Object3D(), renderer).draw(water, 1);
    expect(drawnTo).toEqual([HalfFloatType]);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('draws with bytes, and says so, when the card has the extensions and still cannot', () => {
    const { renderer, drawnTo } = rendererOf((type) => type !== HalfFloatType);
    new WaterView(new Object3D(), renderer).draw(water, 1);
    expect(drawnTo).toEqual([UnsignedByteType]);
    expect(console.warn).toHaveBeenCalledOnce();
  });

  it('asks the card once, and leaves the screen as the place to draw', () => {
    const { renderer, checkFramebufferStatus, isOnScreen } = rendererOf(() => true);
    const view = new WaterView(new Object3D(), renderer);
    expect(isOnScreen()).toBe(true);
    view.draw(water, 1);
    view.draw(water, 1);
    expect(checkFramebufferStatus).toHaveBeenCalledOnce();
  });
});
