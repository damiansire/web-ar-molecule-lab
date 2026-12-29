/** Draws the candle and lights the room with its flame. */
import {
  CylinderGeometry, DoubleSide, Group, LatheGeometry, Mesh, MeshStandardMaterial, PlaneGeometry, PointLight,
  ShaderMaterial, Vector2, type Object3D, type Sprite,
} from 'three';
import { CANDLE, FLOOR_Y } from '../stage';
import { createGlow } from './light';

const FLAME_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FLAME_FRAGMENT = /* glsl */ `
  uniform float time;
  uniform float strength;
  varying vec2 vUv;

  float random(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 cell = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(random(cell), random(cell + vec2(1.0, 0.0)), f.x),
      mix(random(cell + vec2(0.0, 1.0)), random(cell + vec2(1.0, 1.0)), f.x), f.y);
  }

  void main() {
    float y = vUv.y;
    float x = vUv.x * 2.0 - 1.0;
    // Still at the wick, restless at the tip, and more so the bigger it is.
    x += (noise(vec2(y * 2.5 - time * 2.6, time * 0.5)) - 0.5) * y * (0.5 + 0.35 * strength);
    float width = 1.25 * pow(max(y, 0.0), 0.5) * pow(max(1.0 - y, 0.0), 0.8);
    float edge = abs(x) / max(width, 0.001);
    float shape = (1.0 - smoothstep(0.6, 1.0, edge)) * smoothstep(0.0, 0.04, y);
    float core = (1.0 - smoothstep(0.05, 0.85, edge)) * (1.0 - smoothstep(0.15, 1.0, y));
    vec3 color = mix(vec3(1.0, 0.42, 0.08), vec3(1.0, 0.8, 0.28), core);
    color = mix(color, vec3(1.0, 0.97, 0.85), core * core);
    color = mix(vec3(0.25, 0.45, 1.0), color, smoothstep(0.02, 0.2, y));
    gl_FragColor = vec4(color, shape * (0.55 + 0.45 * core));
  }
`;

const FLAME_HEIGHT = 1.5;

export class CandleView {
  private readonly flame: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly light = new PointLight('#ffb057', 0, 14, 1.4);
  private readonly glow: Sprite;
  private readonly wax: MeshStandardMaterial;
  private time = 0;

  constructor(parent: Object3D) {
    const group = new Group();
    group.position.set(CANDLE.x, CANDLE.waxTop, 0);
    parent.add(group);

    this.wax = new MeshStandardMaterial({ color: '#f3e6cf', roughness: 0.55, emissive: '#ff8a2b', side: DoubleSide });
    group.add(new Mesh(new LatheGeometry(waxProfile(), 48), this.wax));

    const wick = new Mesh(
      new CylinderGeometry(0.03, 0.035, 0.28, 8),
      new MeshStandardMaterial({ color: '#2b211b', roughness: 1 }),
    );
    wick.position.y = 0.06;
    group.add(wick);

    // It grows from the wick and not from its middle.
    const plane = new PlaneGeometry(1, FLAME_HEIGHT).translate(0, FLAME_HEIGHT / 2, 0);
    this.flame = new Mesh(plane, new ShaderMaterial({
      vertexShader: FLAME_VERTEX,
      fragmentShader: FLAME_FRAGMENT,
      uniforms: { time: { value: 0 }, strength: { value: 1 } },
      transparent: true,
      depthWrite: false,
    }));
    this.flame.position.set(0, 0.08, 0.02);
    this.glow = createGlow('#ff9d42');
    this.light.position.set(0, 1, 1.2);
    group.add(this.flame, this.glow, this.light);
  }

  draw(flame: number, dt: number): void {
    this.time += dt;
    const flicker = 1 + 0.06 * Math.sin(this.time * 11) + 0.05 * Math.sin(this.time * 17.3);
    this.flame.visible = this.glow.visible = flame > 0;
    this.flame.scale.set(0.55 + 0.45 * flame, flame * (1 + 0.04 * Math.sin(this.time * 13)), 1);
    this.flame.material.uniforms.time.value = this.time;
    this.flame.material.uniforms.strength.value = flame;
    this.glow.position.y = 0.3 + 0.5 * flame;
    this.glow.scale.setScalar((2.5 + 3.6 * flame) * flicker);
    this.glow.material.opacity = Math.min(0.75, 0.42 * flame) * flicker;
    this.light.intensity = 26 * flame * flicker;
    this.wax.emissiveIntensity = 0.16 * flame * flicker;
  }
}

/** Half of the outline of the candle, from the floor to the dip where the wax is melted. */
function waxProfile(): Vector2[] {
  const r = CANDLE.waxRadius;
  const bottom = FLOOR_Y - CANDLE.waxTop - 0.4;
  return [
    new Vector2(r, bottom), new Vector2(r, -0.12), new Vector2(r * 0.98, -0.04), new Vector2(r * 0.92, 0),
    new Vector2(r * 0.84, -0.02), new Vector2(r * 0.7, -0.1), new Vector2(r * 0.35, -0.13), new Vector2(0, -0.13),
  ];
}
