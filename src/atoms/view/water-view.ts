/** Draws the water of the room as one surface, whatever it is made of. */
import {
  AddEquation, BufferAttribute, Camera, CustomBlending, DynamicDrawUsage, HalfFloatType, InstancedBufferAttribute,
  InstancedBufferGeometry, LinearFilter, Mesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, RedFormat, Scene,
  ShaderMaterial, UnsignedByteType, Vector2, Vector3, Vector4, WebGLRenderTarget, type Object3D, type TextureDataType,
  type WebGLRenderer,
} from 'three';
import type { HandBowl } from '../hand-bowl';
import { CANDLE, ROOM_HEIGHT, type Stage } from '../stage';
import { MOLECULE_ROOM, roundRadius, type Drop, type Piece } from '../stream';
import type { Water } from '../water';
import { FIELD_FRAGMENT, FIELD_VERTEX, SHARPNESS, WATER_FRAGMENT, WATER_VERTEX } from './water-shaders';

/** The field is this high on any screen: what it costs does not grow with the window. */
const FIELD_HEIGHT = 384;
const FIELD_HEIGHT_WITHOUT_CARD = 192;
/** How the browsers call what draws with the processor when there is no graphics card. */
const WITHOUT_CARD = /swiftshader|llvmpipe|softpipe|basic render|software/i;
const MOST_SHAPES = 360;
/** Around what is drawn, for what melts into it. */
const MARGIN = 0.12;
/** Where the thread joins two pieces, of its radius. */
const JOINT = 0.6;

const APPEARS_S = 0.3;
/** How far the water of one molecule reaches in the palm, of the way to its edge. */
const POOL = 0.74;
/** The water in the palm is one big ball and two rings of smaller ones, as parts of how far it reaches. */
const RINGS = [{ balls: 1, at: 0, radius: 0.85 }, { balls: 6, at: 0.44, radius: 0.4 }, { balls: 12, at: 0.75, radius: 0.24 }] as const;

const STRETCH_PER_SPEED = 0.028;

const _along = /*@__PURE__*/ new Vector3();
const _across = /*@__PURE__*/ new Vector3();
const _ball = /*@__PURE__*/ new Vector3();
const UP = /*@__PURE__*/ new Vector3(0, 1, 0);
const TO_THE_PERSON = /*@__PURE__*/ new Vector3(0, 0, 1);

export class WaterView {
  private readonly renderer: WebGLRenderer;
  private readonly field: WebGLRenderTarget;
  private readonly fieldScene = new Scene();
  private readonly fieldCamera = new Camera();
  private readonly shapes = new InstancedBufferGeometry();
  private readonly ends = new Float32Array(MOST_SHAPES * 4);
  private readonly sizes = new Float32Array(MOST_SHAPES * 4);
  private readonly endsAttribute = new InstancedBufferAttribute(this.ends, 4);
  private readonly sizesAttribute = new InstancedBufferAttribute(this.sizes, 4);
  private readonly surface: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly halfRoom = new Vector2(1, ROOM_HEIGHT / 2);
  private readonly bounds = new Vector4();
  private readonly flame = new Vector4(CANDLE.x, CANDLE.flameY, 0, 0);
  private readonly fieldHeight: number;
  private count = 0;

  constructor(parent: Object3D, renderer: WebGLRenderer) {
    this.renderer = renderer;
    const fieldHeight = WITHOUT_CARD.test(cardName(renderer.getContext())) ? FIELD_HEIGHT_WITHOUT_CARD : FIELD_HEIGHT;
    this.fieldHeight = fieldHeight;
    const { field, one } = createField(renderer, fieldHeight);
    this.field = field;
    const defines = { SHARPNESS: SHARPNESS.toFixed(1), ONE: one.toFixed(4) };

    const quad = new PlaneGeometry(1, 1);
    this.shapes.index = quad.index;
    this.shapes.setAttribute('position', quad.getAttribute('position') as BufferAttribute);
    this.endsAttribute.setUsage(DynamicDrawUsage);
    this.sizesAttribute.setUsage(DynamicDrawUsage);
    this.shapes.setAttribute('ends', this.endsAttribute);
    this.shapes.setAttribute('sizes', this.sizesAttribute);
    const adds = new Mesh(this.shapes, new ShaderMaterial({
      vertexShader: FIELD_VERTEX,
      fragmentShader: FIELD_FRAGMENT,
      defines,
      uniforms: { halfRoom: { value: this.halfRoom } },
      blending: CustomBlending,
      blendEquation: AddEquation,
      blendSrc: OneFactor,
      blendDst: OneFactor,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }));
    adds.frustumCulled = false;
    this.fieldScene.add(adds);

    this.surface = new Mesh(quad, new ShaderMaterial({
      vertexShader: WATER_VERTEX,
      fragmentShader: WATER_FRAGMENT,
      defines,
      uniforms: {
        field: { value: this.field.texture },
        fieldSize: { value: new Vector2(1, fieldHeight) },
        halfRoom: { value: this.halfRoom },
        pixel: { value: 0.01 },
        bounds: { value: this.bounds },
        flame: { value: this.flame },
      },
      blending: CustomBlending,
      blendEquation: AddEquation,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    }));
    this.surface.frustumCulled = false;
    this.surface.visible = false;
    parent.add(this.surface);
  }

  resize(stage: Stage, pixelRatio: number): void {
    const width = Math.round((this.fieldHeight * stage.width) / stage.height);
    this.field.setSize(width, this.fieldHeight);
    this.surface.material.uniforms.fieldSize.value.set(width, this.fieldHeight);
    this.surface.material.uniforms.pixel.value = ROOM_HEIGHT / (stage.height * pixelRatio);
    this.halfRoom.x = stage.halfWidth;
  }

  /** Call it before drawing the scene: the surface needs the field of this frame. */
  draw(water: Water, flame: number): void {
    this.count = 0;
    this.bounds.set(Infinity, Infinity, -Infinity, -Infinity);
    if (water.isInHand) this.addPool(water.bowl);
    this.addHanging(water);
    for (const piece of water.stream.pieces) if (piece.alive) this.addPiece(piece, water);
    for (const drop of water.stream.drops) if (drop.alive) this.addDrop(drop, drop.radius);
    if (water.onWax > 0.03) this.addOnWax(water.onWax);

    this.surface.visible = this.count > 0;
    if (this.count === 0) return;
    this.flame.z = flame;
    this.shapes.instanceCount = this.count;
    this.endsAttribute.needsUpdate = this.sizesAttribute.needsUpdate = true;
    this.renderer.setRenderTarget(this.field);
    this.renderer.render(this.fieldScene, this.fieldCamera);
    this.renderer.setRenderTarget(null);
  }

  private add(ax: number, ay: number, bx: number, by: number, ra: number, rb: number, joinA: number, joinB: number): void {
    if (this.count === MOST_SHAPES) return;
    const i = this.count++ * 4;
    const { ends, sizes, bounds } = this;
    ends[i] = ax;
    ends[i + 1] = ay;
    ends[i + 2] = bx;
    ends[i + 3] = by;
    sizes[i] = ra;
    sizes[i + 1] = rb;
    sizes[i + 2] = joinA;
    sizes[i + 3] = joinB;
    const around = Math.max(ra, rb) + MARGIN;
    bounds.x = Math.min(bounds.x, ax - around, bx - around);
    bounds.y = Math.min(bounds.y, ay - around, by - around);
    bounds.z = Math.max(bounds.z, ax + around, bx + around);
    bounds.w = Math.max(bounds.w, ay + around, by + around);
  }

  /** Balls lying on the palm, thicker on the side where the water gathers. */
  private addPool(bowl: HandBowl): void {
    const { position, offset, normal, towardsEdge, ageS, restless, edge } = bowl;
    const appears = Math.min(1, ageS / APPEARS_S);
    const grown = appears * (1 + 0.25 * Math.sin(appears * Math.PI));
    // It is made as a ball in the air, and then it spreads over the palm.
    const spread = smooth((ageS - 0.35) / 0.4);
    // It is flat in the palm, so it gets smaller slower than what is left.
    const reach = POOL * edge * Math.cbrt(bowl.volume) * grown;
    _along.crossVectors(normal, Math.abs(normal.y) < 0.9 ? UP : TO_THE_PERSON).normalize();
    _across.crossVectors(normal, _along);
    const lean = offset.length() / edge;
    for (let ring = 0; ring < RINGS.length; ring++) {
      const { balls, at, radius: big } = RINGS[ring];
      for (let i = 0; i < balls; i++) {
        const angle = ((i + ring * 0.5) / balls) * Math.PI * 2;
        const shake = 1 + (0.03 + 0.13 * restless) * Math.sin(ageS * 13 + angle * 2 + ring * 1.7);
        const far = at * reach * (0.55 + 0.45 * spread) * shake;
        _ball.copy(_along).multiplyScalar(Math.cos(angle) * far).addScaledVector(_across, Math.sin(angle) * far);
        const thick = 1 + 0.45 * lean * (_ball.dot(towardsEdge) / Math.max(reach, 1e-3));
        const radius = Math.max(0.02, big * reach * thick * (1.15 - 0.15 * spread));
        _ball.add(position).add(offset).addScaledVector(normal, radius * 0.45 + (1 - spread) * 0.3);
        this.add(_ball.x, _ball.y, _ball.x, _ball.y, radius, radius, 0, 0);
      }
    }
  }

  /** The drop that grows at the edge until it falls. */
  private addHanging({ hanging, hangsX, hangsY, stream }: Water): void {
    if (hanging < 0.002 || stream.newest) return;
    const radius = roundRadius(hanging * MOLECULE_ROOM);
    this.add(hangsX, hangsY - radius * 0.6, hangsX, hangsY + radius * 0.4, radius, radius * 0.7, 0, 0);
  }

  private addPiece(piece: Piece, { bowl, stream }: Water): void {
    const { behind, ahead, x, y, radius } = piece;
    if (behind) {
      const joinA = ahead ? radius * JOINT : 0;
      const joinB = behind.behind || behind === stream.newest ? behind.radius * JOINT : 0;
      this.add(x, y, behind.x, behind.y, radius, behind.radius, joinA, joinB);
    }
    if (piece === stream.newest && !bowl.isEmpty) {
      const { position, offset, towardsEdge, reach, edge } = bowl;
      const from = Math.min(edge * 0.9, offset.length() + reach * 0.4);
      const root = Math.min(0.24, reach * 0.4);
      this.add(x, y, position.x + towardsEdge.x * from, position.y + towardsEdge.y * from, radius, root, ahead ? radius * JOINT : 0, 0);
    } else if (!behind && !ahead) this.addDrop(piece, radius);
  }

  /** Alone it is round, trembles from the break, and looks longer the faster it goes. */
  private addDrop({ x, y, vx, vy, ageS }: Piece | Drop, radius: number): void {
    const speed = Math.hypot(vx, vy);
    const longer = 0.08 + STRETCH_PER_SPEED * speed + 0.12 * Math.sin(ageS * 26) * Math.exp(-ageS * 3);
    const half = (radius * Math.max(0, longer)) / Math.max(speed, 1e-3);
    const thin = radius / Math.sqrt(1 + 0.9 * Math.max(0, longer));
    this.add(x + vx * half, y + vy * half, x - vx * half, y - vy * half, thin, thin * 0.8, 0, 0);
  }

  private addOnWax(onWax: number): void {
    const wide = CANDLE.waxRadius * (0.35 + 0.5 * onWax);
    const thick = 0.05 + 0.07 * onWax;
    this.add(CANDLE.x - wide, CANDLE.waxTop, CANDLE.x + wide, CANDLE.waxTop, thick, thick, 0, 0);
  }
}

/**
 * The field, and how much the outline of the water is in it. The sum goes far over the outline: half
 * floats have room for all of it, and bytes only for what is near.
 */
function createField(renderer: WebGLRenderer, height: number): { field: WebGLRenderTarget; one: number } {
  const detailed = fieldOf(HalfFloatType, height);
  if (canDrawTo(renderer, detailed)) return { field: detailed, one: 1 };
  detailed.dispose();
  console.warn('This graphics card cannot draw to half float textures (R16F): the water has less detail.');
  return { field: fieldOf(UnsignedByteType, height), one: 0.25 };
}

function fieldOf(type: TextureDataType, height: number): WebGLRenderTarget {
  return new WebGLRenderTarget(1, height, {
    format: RedFormat, type, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false,
  });
}

/** It asks the card about that very texture: what an extension promises is not always what a card does. */
function canDrawTo(renderer: WebGLRenderer, target: WebGLRenderTarget): boolean {
  renderer.setRenderTarget(target);
  const gl = renderer.getContext();
  const isComplete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  renderer.setRenderTarget(null);
  return isComplete;
}

function cardName(gl: WebGLRenderingContext | WebGL2RenderingContext): string {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
}

function smooth(share: number): number {
  const clamped = Math.min(1, Math.max(0, share));
  return clamped * clamped * (3 - 2 * clamped);
}
