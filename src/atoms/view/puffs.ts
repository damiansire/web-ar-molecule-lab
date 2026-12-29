/** Sparks, smoke and gas: many soft dots in a single draw. */
import {
  AddEquation, BufferAttribute, BufferGeometry, Color, CustomBlending, OneFactor, OneMinusSrcAlphaFactor, Points,
  ShaderMaterial, Vector3, type Object3D,
} from 'three';

const MAX_PUFFS = 420;

const VERTEX = /* glsl */ `
  attribute vec4 tint;
  attribute vec2 shape;
  uniform float pixelsPerUnit;
  varying vec4 vTint;
  varying float vSolid;
  void main() {
    vTint = tint;
    vSolid = shape.y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = shape.x * pixelsPerUnit;
  }
`;

const FRAGMENT = /* glsl */ `
  varying vec4 vTint;
  varying float vSolid;
  void main() {
    float soft = 1.0 - smoothstep(0.0, 0.5, length(gl_PointCoord - 0.5));
    float alpha = vTint.a * soft * soft;
    gl_FragColor = vec4(vTint.rgb * alpha, alpha * vSolid);
  }
`;

export interface PuffLook {
  readonly color: Color;
  /** 0 only adds light, as a spark; 1 covers what is behind, as smoke. */
  readonly solid: number;
  readonly opacity: number;
  /** How wide it starts and ends, in units of the room. */
  readonly from: number;
  readonly to: number;
  readonly lifeS: number;
}

interface Puff {
  readonly position: Vector3;
  readonly velocity: Vector3;
  look: PuffLook | null;
  /** Where it is pulled, if anywhere. */
  goal: Vector3 | null;
  age: number;
}

export class Puffs {
  private readonly puffs: readonly Puff[] = Array.from({ length: MAX_PUFFS }, () => ({
    position: new Vector3(), velocity: new Vector3(), look: null, goal: null, age: 0,
  }));
  private readonly positions = new BufferAttribute(new Float32Array(MAX_PUFFS * 3), 3);
  private readonly tints = new BufferAttribute(new Float32Array(MAX_PUFFS * 4), 4);
  private readonly shapes = new BufferAttribute(new Float32Array(MAX_PUFFS * 2), 2);
  private readonly material: ShaderMaterial;
  private readonly geometry = new BufferGeometry();
  private next = 0;

  constructor(parent: Object3D) {
    this.geometry.setAttribute('position', this.positions);
    this.geometry.setAttribute('tint', this.tints);
    this.geometry.setAttribute('shape', this.shapes);
    this.material = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { pixelsPerUnit: { value: 1 } },
      blending: CustomBlending,
      blendEquation: AddEquation,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      transparent: true,
      depthWrite: false,
      depthTest: false,
    });
    const points = new Points(this.geometry, this.material);
    points.frustumCulled = false;
    parent.add(points);
  }

  resize(pixelsPerUnit: number): void {
    this.material.uniforms.pixelsPerUnit.value = pixelsPerUnit;
  }

  /** The oldest one makes room for it. */
  add(look: PuffLook, at: Vector3, vx: number, vy: number, goal: Vector3 | null = null): void {
    const puff = this.puffs[this.next];
    this.next = (this.next + 1) % MAX_PUFFS;
    puff.look = look;
    puff.position.copy(at);
    puff.velocity.set(vx, vy, 0);
    puff.goal = goal;
    puff.age = 0;
  }

  burst(look: PuffLook, at: Vector3, count: number, speed: number, goal: Vector3 | null = null): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const fast = speed * (0.4 + 0.6 * Math.random());
      this.add(look, at, Math.cos(angle) * fast, Math.sin(angle) * fast, goal);
    }
  }

  draw(dt: number): void {
    let shown = 0;
    for (const puff of this.puffs) {
      const { look, position, velocity, goal } = puff;
      if (!look) continue;
      puff.age += dt;
      const life = puff.age / look.lifeS;
      if (life >= 1) {
        puff.look = null;
        continue;
      }
      velocity.multiplyScalar(Math.exp(-2.4 * dt));
      if (goal) position.lerp(goal, 1 - Math.exp(-9 * life * dt));
      position.addScaledVector(velocity, dt);
      this.positions.setXYZ(shown, position.x, position.y, position.z);
      // Quick to appear, slow to leave.
      const opacity = look.opacity * Math.min(1, life * 8) * (1 - life);
      this.tints.setXYZW(shown, look.color.r, look.color.g, look.color.b, opacity);
      this.shapes.setXY(shown, look.from + (look.to - look.from) * life, look.solid);
      shown++;
    }
    this.geometry.setDrawRange(0, shown);
    this.positions.needsUpdate = this.tints.needsUpdate = this.shapes.needsUpdate = true;
  }
}
