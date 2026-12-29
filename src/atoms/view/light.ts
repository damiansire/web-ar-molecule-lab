/** What shines over the image of the camera. */
import {
  AddEquation, CanvasTexture, CustomBlending, OneFactor, Sprite, SpriteMaterial, SrcAlphaFactor, ZeroFactor,
  type ColorRepresentation, type Texture,
} from 'three';

/**
 * Adds light to the camera behind the canvas instead of covering it: the usual additive
 * blending also makes the canvas opaque there, and the light would come with a dark halo.
 */
export const LIGHT_BLENDING = {
  blending: CustomBlending,
  blendEquation: AddEquation,
  blendSrc: SrcAlphaFactor,
  blendDst: OneFactor,
  blendSrcAlpha: ZeroFactor,
  blendDstAlpha: OneFactor,
  transparent: true,
  depthWrite: false,
} as const;

let glowTexture: Texture | null = null;

export function createGlow(color: ColorRepresentation): Sprite {
  glowTexture ??= drawGlow();
  return new Sprite(new SpriteMaterial({ map: glowTexture, color, ...LIGHT_BLENDING }));
}

function drawGlow(): Texture {
  const { canvas, pencil } = createDrawing(128);
  const gradient = pencil.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
  gradient.addColorStop(0.25, 'rgba(255, 255, 255, 0.5)');
  gradient.addColorStop(0.6, 'rgba(255, 255, 255, 0.12)');
  gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
  pencil.fillStyle = gradient;
  pencil.fillRect(0, 0, 128, 128);
  return new CanvasTexture(canvas);
}

export function createDrawing(size: number): { canvas: HTMLCanvasElement; pencil: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const pencil = canvas.getContext('2d');
  if (!pencil) throw new Error('This browser does not give a 2D canvas');
  return { canvas, pencil };
}
