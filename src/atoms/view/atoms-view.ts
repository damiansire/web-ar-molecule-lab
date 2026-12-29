/** Draws the atoms, their bonds and the bonds that are still free. */
import {
  CanvasTexture, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial,
  SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, Vector3, type Object3D,
} from 'three';
import { ELEMENTS } from '../../chemistry';
import type { Body, RoomAtom, RoomBond } from '../body';
import type { AtomSymbol } from '../bonding';
import { SHOWN_S } from '../lab';
import { createDrawing, createGlow } from './light';
import { Pool } from './pool';

const BALL = /*@__PURE__*/ new SphereGeometry(1, 48, 32);
const STICK = /*@__PURE__*/ new CylinderGeometry(1, 1, 1, 16);

const BOND_RADIUS = 0.085;
/** From the middle of the bond to each of its sticks, by how many there are. */
const STICK_OFFSETS = { 1: [0], 2: [-0.15, 0.15], 3: [-0.22, 0, 0.22] } as const;
const FREE_BOND_LENGTH = 0.36;
/** In front of the ball, in radii: closer, the ball would cut the letter at the sides of the room. */
const LETTER_DISTANCE = 1.25;
const APPEAR_S = 0.4;
const FLASH_S = 0.45;

const UP = /*@__PURE__*/ new Vector3(0, 1, 0);
const _along = /*@__PURE__*/ new Vector3();
const _aside = /*@__PURE__*/ new Vector3();
const _towardsCamera = /*@__PURE__*/ new Vector3();

export class AtomsView {
  private readonly balls: Record<AtomSymbol, Pool<Mesh>>;
  private readonly letters: Record<AtomSymbol, Pool<Sprite>>;
  private readonly sticks: Pool<Mesh>;
  private readonly tips: Pool<Mesh>;
  private readonly glows: Pool<Sprite>;
  private readonly cameraPosition: Vector3;
  private time = 0;

  constructor(parent: Object3D, cameraPosition: Vector3) {
    this.cameraPosition = cameraPosition;
    const group = new Group();
    parent.add(group);
    const ballsOf = (symbol: AtomSymbol) => {
      const material = new MeshPhysicalMaterial({
        color: ELEMENTS[symbol].color, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1,
      });
      return new Pool(group, () => new Mesh(BALL, material));
    };
    const lettersOf = (symbol: AtomSymbol) => {
      const material = new SpriteMaterial({ map: drawLetter(symbol), depthWrite: false });
      return new Pool(group, () => new Sprite(material));
    };
    this.balls = { H: ballsOf('H'), O: ballsOf('O'), C: ballsOf('C') };
    this.letters = { H: lettersOf('H'), O: lettersOf('O'), C: lettersOf('C') };
    const metal = new MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.35, metalness: 0.2 });
    this.sticks = new Pool(group, () => new Mesh(STICK, metal));
    const shine = new MeshBasicMaterial({ color: '#fff0a8' });
    this.tips = new Pool(group, () => new Mesh(BALL, shine));
    this.glows = new Pool(group, () => createGlow('#ffe9b0'));
  }

  draw(bodies: readonly Body[], dt: number): void {
    this.time += dt;
    for (const body of bodies) {
      const size = appearing(body.age / APPEAR_S) * (1 - body.gone);
      for (const atom of body.atoms) this.drawAtom(atom, size, body);
      for (const bond of body.bonds) this.drawBond(bond, 1 - body.gone);
    }
    for (const symbol of ['H', 'O', 'C'] as const) {
      this.balls[symbol].endFrame();
      this.letters[symbol].endFrame();
    }
    this.sticks.endFrame();
    this.tips.endFrame();
    this.glows.endFrame();
  }

  private drawAtom(atom: RoomAtom, size: number, body: Body): void {
    const { symbol, position } = atom;
    const radius = atom.radius * size;
    const ball = this.balls[symbol].next();
    ball.position.copy(position);
    ball.scale.setScalar(radius);

    const letter = this.letters[symbol].next();
    _towardsCamera.subVectors(this.cameraPosition, position).normalize();
    letter.position.copy(position).addScaledVector(_towardsCamera, radius * LETTER_DISTANCE);
    letter.scale.setScalar(radius * 1.25);

    const news = 1 - body.age / FLASH_S;
    if (news > 0) this.glow(position, atom.radius * 6, news);
    if (body.closed && body.sinceBond < SHOWN_S) {
      this.glow(position, radius * 5, 0.6 * (1 - body.sinceBond / SHOWN_S));
    }
    for (const free of atom.freeBonds) this.drawFreeBond(atom, free, radius, size);
  }

  private drawFreeBond(atom: RoomAtom, direction: Vector3, radius: number, size: number): void {
    const length = FREE_BOND_LENGTH * size;
    const stick = this.sticks.next();
    stick.position.copy(atom.position).addScaledVector(direction, radius + length / 2);
    stick.quaternion.setFromUnitVectors(UP, direction);
    stick.scale.set(BOND_RADIUS * 0.8, length, BOND_RADIUS * 0.8);

    const beat = 0.5 + 0.5 * Math.sin(this.time * 3);
    const tip = this.tips.next();
    tip.position.copy(atom.position).addScaledVector(direction, radius + length);
    tip.scale.setScalar((0.11 + 0.02 * beat) * size);
    this.glow(tip.position, (0.7 + 0.2 * beat) * size, 0.35);
  }

  private drawBond({ a, b, order, age }: RoomBond, size: number): void {
    _along.subVectors(b.position, a.position);
    const length = _along.length() || 1e-6;
    _along.divideScalar(length);
    // Side by side as the camera sees them: one behind the other, a double bond looks single.
    _aside.set(-_along.y, _along.x, 0);
    if (_aside.lengthSq() < 1e-6) _aside.set(1, 0, 0);
    _aside.normalize();
    const flash = Math.max(0, 1 - age / FLASH_S);
    for (const offset of STICK_OFFSETS[order]) {
      const stick = this.sticks.next();
      stick.position.addVectors(a.position, b.position).divideScalar(2).addScaledVector(_aside, offset);
      stick.quaternion.setFromUnitVectors(UP, _along);
      stick.scale.set(BOND_RADIUS * (1 + flash) * size, length, BOND_RADIUS * (1 + flash) * size);
      if (flash > 0) this.glow(stick.position, 1 + 3 * flash, flash);
    }
  }

  private glow(at: Vector3, size: number, strength: number): void {
    const glow = this.glows.next();
    glow.position.copy(at);
    glow.scale.setScalar(size);
    glow.material.opacity = strength;
  }
}

/** From 0 to 1, a little past it and back. */
function appearing(progress: number): number {
  if (progress >= 1) return 1;
  const left = progress - 1;
  return 1 + 2.7 * left * left * left + 1.7 * left * left;
}

function drawLetter(symbol: AtomSymbol): CanvasTexture {
  const { canvas, pencil } = createDrawing(128);
  pencil.font = '800 92px system-ui, sans-serif';
  pencil.textAlign = 'center';
  pencil.textBaseline = 'middle';
  pencil.fillStyle = '#0b1220';
  pencil.fillText(symbol, 64, 70);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
