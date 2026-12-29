/** Draws the water, in the hand and while it falls. */
import {
  InstancedMesh, Matrix4, Mesh, MeshPhysicalMaterial, Quaternion, SphereGeometry, Vector3, type Object3D,
} from 'three';
import type { Drop, Puddle, Water } from '../water';
import { Pool } from './pool';

const APPEAR_S = 0.22;
const PUDDLE_RADIUS = 0.72;
/** Fast drops look longer. */
const STRETCH_PER_SPEED = 0.07;

const UP = /*@__PURE__*/ new Vector3(0, 1, 0);
const _matrix = /*@__PURE__*/ new Matrix4();
const _turn = /*@__PURE__*/ new Quaternion();
const _size = /*@__PURE__*/ new Vector3();
const _way = /*@__PURE__*/ new Vector3();

export class WaterView {
  private readonly drops: InstancedMesh;
  private readonly puddles: Pool<Mesh>;

  constructor(parent: Object3D, mostDrops: number) {
    const material = new MeshPhysicalMaterial({
      color: '#8fd6ff', roughness: 0.04, clearcoat: 1, transparent: true, opacity: 0.72, envMapIntensity: 1.5,
    });
    this.drops = new InstancedMesh(new SphereGeometry(1, 16, 12), material, mostDrops);
    this.drops.frustumCulled = false;
    parent.add(this.drops);
    const round = new SphereGeometry(1, 48, 32);
    this.puddles = new Pool(parent, () => new Mesh(round, material));
  }

  draw(water: Water): void {
    let shown = 0;
    for (const drop of water.drops) if (drop.alive) this.drops.setMatrixAt(shown++, place(drop));
    this.drops.count = shown;
    this.drops.instanceMatrix.needsUpdate = true;
    for (const puddle of water.puddles) this.drawPuddle(puddle);
    this.puddles.endFrame();
  }

  private drawPuddle({ position, age, left }: Puddle): void {
    const mesh = this.puddles.next();
    const radius = PUDDLE_RADIUS * Math.min(1, age / APPEAR_S) * Math.cbrt(left);
    const wobble = 0.12 * Math.sin(age * 16) * Math.exp(-age * 1.2);
    mesh.position.copy(position);
    mesh.scale.set(radius * (1 + wobble), radius * (0.86 - wobble), radius);
  }
}

function place({ position, velocity, radius }: Drop): Matrix4 {
  const speed = velocity.length();
  const longer = 1 + speed * STRETCH_PER_SPEED;
  _turn.setFromUnitVectors(UP, speed > 0 ? _way.copy(velocity).divideScalar(speed) : UP);
  return _matrix.compose(position, _turn, _size.set(radius / Math.sqrt(longer), radius * longer, radius));
}
