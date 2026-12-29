/**
 * Atoms held together by bonds, and how they move: each bond is a stick that keeps its
 * length, and everything around an atom pushes the rest away. That push alone gives each
 * molecule its real shape (water bent, carbon dioxide straight, methane in four corners).
 */
import { Vector3 } from 'three';
import { ELEMENTS, type Molecule } from '../chemistry';
import { bondOrder, knownMolecule, VALENCE, type AtomSymbol, type BondOrder } from './bonding';

const RADIUS_SCALE = 1.2;
/** Of the bond that shows between two atoms. */
const VISIBLE_BOND = 0.42;
/** What a new bond takes to pull its two atoms together. */
const CLOSING_S = 0.16;

const SHAPE_STRENGTH = 130;
const FREE_BOND_TURN_RATE = 7;
/** Free bonds stay near the plane of the screen, where they can be counted. */
const FACING_STRENGTH = 30;
const FACING_FREE_BONDS = 1.6;
const BOND_PASSES = 6;

export interface RoomAtom {
  readonly symbol: AtomSymbol;
  readonly radius: number;
  readonly position: Vector3;
  readonly velocity: Vector3;
  /** Unit vectors, one for each bond that is still free. */
  readonly freeBonds: Vector3[];
  /** Unit vectors. Nobody sees them, but they are what bends water. */
  readonly lonePairs: Vector3[];
}

export interface RoomBond {
  readonly a: RoomAtom;
  readonly b: RoomAtom;
  readonly order: BondOrder;
  readonly length: number;
  /** How far apart the atoms were when it closed. */
  readonly startLength: number;
  age: number;
}

export interface Body {
  readonly atoms: RoomAtom[];
  readonly bonds: RoomBond[];
  /** Seconds since it appeared. */
  age: number;
  /** Seconds since its last bond closed. */
  sinceBond: number;
  /** No atom has a free bond left. */
  closed: boolean;
  /** Only for a closed one that the catalogue knows. */
  molecule: Molecule | null;
  /** How much of it is gone, 0..1: what the hand leaves behind shrinks. */
  gone: number;
  /** So that not everything sways at the same time. */
  readonly swayPhase: number;
}

const _before: Vector3[] = [];
/** Everything around an atom: first its bonds, then its free bonds, then its lone pairs. */
const _arms: Vector3[] = [];
const _bonded: RoomAtom[] = [];
const _bondDirections: Vector3[] = [];
const _push = /*@__PURE__*/ new Vector3();
const _apart = /*@__PURE__*/ new Vector3();
const _centre = /*@__PURE__*/ new Vector3();

export function bondLength(a: RoomAtom, b: RoomAtom): number {
  return a.radius + b.radius + VISIBLE_BOND;
}

/** `around` is where its first free bond points, in radians. */
export function createAtomBody(symbol: AtomSymbol, position: Vector3, around = Math.random() * Math.PI * 2): Body {
  const { bonds, lonePairs } = VALENCE[symbol];
  const atom: RoomAtom = {
    symbol,
    radius: ELEMENTS[symbol].radius * RADIUS_SCALE,
    position: position.clone(),
    velocity: new Vector3(),
    freeBonds: Array.from({ length: bonds }, (_, i) => {
      const angle = around + (i / bonds) * Math.PI * 2;
      return new Vector3(Math.cos(angle), Math.sin(angle), i % 2 ? 0.4 : -0.4).normalize();
    }),
    lonePairs: Array.from({ length: lonePairs }, (_, i) => new Vector3(0.1, 0.1, i % 2 ? 1 : -1).normalize()),
  };
  return bodyOf(atom, 0);
}

function bodyOf(atom: RoomAtom, age: number): Body {
  return {
    atoms: [atom],
    bonds: [],
    age,
    sinceBond: Infinity,
    closed: false,
    molecule: null,
    gone: 0,
    swayPhase: Math.random() * Math.PI * 2,
  };
}

function hasFreeBonds(body: Body): boolean {
  return body.atoms.some((atom) => atom.freeBonds.length > 0);
}

export function centreOf(body: Body, out: Vector3): Vector3 {
  out.set(0, 0, 0);
  for (const { position } of body.atoms) out.add(position);
  return out.divideScalar(body.atoms.length);
}

/** Whether bonding `a`, of `body`, with `b`, of `other`, gives something that exists. */
export function canBond(body: Body, a: RoomAtom, other: Body, b: RoomAtom): boolean {
  if (a.freeBonds.length === 0 || b.freeBonds.length === 0) return false;
  // Three oxygens in a row and O=C=C=O fit the count of bonds, but fall apart in an instant.
  if (a.symbol === 'O' && b.symbol === 'O') return !hasOxygen(body, a, 1) && !hasOxygen(other, b, 1);
  if (a.symbol === 'C' && b.symbol === 'C') return !hasOxygen(body, a, 2) || !hasOxygen(other, b, 2);
  if (bondOrder(a.freeBonds.length, b.freeBonds.length) < 2) return true;
  if (a.symbol === 'C' && b.symbol === 'O') return !isNextToCarbonyl(body, a);
  if (a.symbol === 'O' && b.symbol === 'C') return !isNextToCarbonyl(other, b);
  return true;
}

/** Whether this carbon has a double bond with a carbon that already is C=O. */
function isNextToCarbonyl(body: Body, carbon: RoomAtom): boolean {
  for (const { a, b, order } of body.bonds) {
    if (order !== 2 || (a !== carbon && b !== carbon)) continue;
    const next = a === carbon ? b : a;
    if (next.symbol === 'C' && hasOxygen(body, next, 2)) return true;
  }
  return false;
}

function hasOxygen(body: Body, atom: RoomAtom, order: BondOrder): boolean {
  for (const bond of body.bonds) {
    if (bond.order !== order) continue;
    if (bond.a === atom && bond.b.symbol === 'O') return true;
    if (bond.b === atom && bond.a.symbol === 'O') return true;
  }
  return false;
}

/** The atom of `body` where a loose atom goes, or `null` if none of them can take it. */
export function partnerFor(body: Body, loose: Body): RoomAtom | null {
  let partner: RoomAtom | null = null;
  for (const atom of body.atoms) {
    if (!canBond(body, atom, loose, loose.atoms[0])) continue;
    // With the same room for it, the last one: that is how a chain grows.
    if (!partner || atom.freeBonds.length >= partner.freeBonds.length) partner = atom;
  }
  return partner;
}

/**
 * Whether an atom with this symbol fits between the two of a closed pair. Hydrogen that
 * burns gives water, and carbon that burns gives carbon dioxide. So the atoms of a molecule
 * can be named in any order, also the two that are the same first.
 */
export function fitsInside({ closed, atoms, bonds }: Body, symbol: AtomSymbol): boolean {
  return closed && atoms.length === 2 && atoms[0].symbol === atoms[1].symbol
    && VALENCE[symbol].bonds >= 2 * bonds[0].order;
}

/** Undoes the bond of a pair. The first atom stays in `body`, and the other one comes back alone. */
export function splitPair(body: Body): Body {
  const [{ a, b, order }] = body.bonds.splice(0);
  // Up from the bond and not along it: the atom that comes in does not land on the second one.
  _apart.subVectors(b.position, a.position);
  _apart.set(-_apart.y, _apart.x, 0).multiplyScalar(_apart.x < 0 ? -1 : 1).normalize();
  for (const { freeBonds } of [a, b]) {
    for (let i = 0; i < order; i++) freeBonds.push(new Vector3(_apart.x, _apart.y, i % 2 ? 0.4 : -0.4).normalize());
  }
  body.closed = false;
  body.molecule = null;
  const [second] = body.atoms.splice(1);
  return bodyOf(second, body.age);
}

/** Bonds `a`, of `body`, with `b`, of `other`. Everything ends up in `body`. */
export function joinBodies(body: Body, a: RoomAtom, other: Body, b: RoomAtom): RoomBond | null {
  const order = bondOrder(a.freeBonds.length, b.freeBonds.length);
  if (order === 0) return null;
  for (let i = 0; i < order; i++) {
    useFreeBond(a, b);
    useFreeBond(b, a);
  }
  const bond: RoomBond = {
    a, b, order, length: bondLength(a, b), startLength: a.position.distanceTo(b.position), age: 0,
  };
  body.atoms.push(...other.atoms);
  body.bonds.push(...other.bonds, bond);
  body.sinceBond = 0;
  if (!hasFreeBonds(body)) {
    body.closed = true;
    body.molecule = knownMolecule({
      symbols: body.atoms.map(({ symbol }) => symbol),
      bonds: body.bonds.map((each) => ({
        a: body.atoms.indexOf(each.a), b: body.atoms.indexOf(each.b), order: each.order,
      })),
    });
  }
  return bond;
}

/** The free bond that already points at the other atom is the one that closes. */
function useFreeBond(atom: RoomAtom, towards: RoomAtom): void {
  _push.subVectors(towards.position, atom.position);
  let nearest = 0;
  atom.freeBonds.forEach((free, i) => {
    if (free.dot(_push) > atom.freeBonds[nearest].dot(_push)) nearest = i;
  });
  atom.freeBonds.splice(nearest, 1);
}

/** Bends the body towards its shape. It changes speeds; `moveBody` moves the atoms. */
export function shapeBody(body: Body, dt: number, time: number): void {
  const tiltX = 0.4 * Math.sin(time * 0.7 + body.swayPhase);
  const tiltY = 0.25 * Math.sin(time * 0.53 + body.swayPhase * 2);
  centreOf(body, _centre);
  for (const atom of body.atoms) {
    const lean = (atom.position.x - _centre.x) * tiltX + (atom.position.y - _centre.y) * tiltY;
    atom.velocity.z += (lean - atom.position.z) * FACING_STRENGTH * dt;
    const count = collectArms(body, atom);
    const firstLonePair = count - atom.lonePairs.length;
    const firstFree = firstLonePair - atom.freeBonds.length;
    for (let i = 0; i < count; i++) {
      pushFromOtherArms(i, count);
      if (i < firstFree) {
        _bonded[i].velocity.addScaledVector(_push, SHAPE_STRENGTH * dt);
        atom.velocity.addScaledVector(_push, -SHAPE_STRENGTH * dt);
        continue;
      }
      const arm = _arms[i];
      if (i < firstLonePair) {
        _push.z += (arm.x * tiltX + arm.y * tiltY - arm.z) * FACING_FREE_BONDS;
      }
      arm.addScaledVector(_push, FREE_BOND_TURN_RATE * dt).normalize();
    }
  }
}

/** Fills `_arms`, and `_bonded` with the atom at the end of each bond. Returns how many arms. */
function collectArms(body: Body, atom: RoomAtom): number {
  let count = 0;
  for (const { a, b } of body.bonds) {
    if (a !== atom && b !== atom) continue;
    const other = a === atom ? b : a;
    _bonded[count] = other;
    _arms[count] = scratch(_bondDirections, count).subVectors(other.position, atom.position).normalize();
    count++;
  }
  for (const free of atom.freeBonds) _arms[count++] = free;
  for (const pair of atom.lonePairs) _arms[count++] = pair;
  return count;
}

/** Leaves in `_push` where the other arms send this one, always sideways. */
function pushFromOtherArms(index: number, count: number): void {
  const arm = _arms[index];
  _push.set(0, 0, 0);
  for (let i = 0; i < count; i++) {
    if (i === index) continue;
    _apart.subVectors(arm, _arms[i]);
    _push.addScaledVector(_apart, 1 / Math.pow(_apart.lengthSq() + 0.05, 1.5));
  }
  _push.addScaledVector(arm, -_push.dot(arm));
}

function scratch(vectors: Vector3[], index: number): Vector3 {
  return (vectors[index] ??= new Vector3());
}

/** Moves the atoms at their speed and keeps every bond at its length. */
export function moveBody(body: Body, dt: number): void {
  body.atoms.forEach((atom, i) => {
    scratch(_before, i).copy(atom.position);
    atom.position.addScaledVector(atom.velocity, dt);
  });
  for (const bond of body.bonds) bond.age += dt;
  for (let pass = 0; pass < BOND_PASSES; pass++) {
    for (const bond of body.bonds) keepLength(bond, 1 - body.gone);
  }
  body.atoms.forEach((atom, i) => atom.velocity.subVectors(atom.position, _before[i]).divideScalar(dt));
  body.age += dt;
  body.sinceBond += dt;
}

function keepLength({ a, b, length, startLength, age }: RoomBond, size: number): void {
  const closing = Math.min(1, age / CLOSING_S);
  const target = (startLength + (length - startLength) * closing * closing) * size;
  _apart.subVectors(b.position, a.position);
  const distance = _apart.length() || 1e-6;
  _apart.multiplyScalar((distance - target) / distance / 2);
  a.position.add(_apart);
  b.position.sub(_apart);
}
