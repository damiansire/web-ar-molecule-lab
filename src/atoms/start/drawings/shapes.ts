/** What the drawings of the start screen are made of, as SVG text: there are no image files. */
import { ELEMENTS } from '../../../chemistry';
import type { AtomSymbol } from '../../bonding';

export const INK = '#1b1226';

/** A point of a line and how thick the line is there. */
export type Knot = readonly [x: number, y: number, radius: number];
export type Spot = readonly [x: number, y: number];

export function round(value: number): number {
  return Math.round(value * 10) / 10;
}

/** The detail that varies comes from a seed, so that the drawing is the same every time. */
export function seeded(seed: number): () => number {
  let state = seed;
  return () => ((state = (state * 16807) % 2147483647) - 1) / 2147483646;
}

/** Somewhere in a smooth line that goes through all the knots. `share` goes from 0 to 1. */
export function along(knots: readonly Knot[], share: number): Knot {
  const last = knots.length - 1;
  const at = Math.min(last - 1e-6, Math.max(0, share * last));
  const i = Math.floor(at);
  const t = at - i;
  const knot = (k: number) => knots[Math.min(last, Math.max(0, k))];
  const [a, b, c, d] = [knot(i - 1), knot(i), knot(i + 1), knot(i + 2)];
  const mix = (k: 0 | 1 | 2) => 0.5 * (
    2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t
    + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t
  );
  return [mix(0), mix(1), mix(2)];
}

function heading(knots: readonly Knot[], share: number): number {
  const [ax, ay] = along(knots, Math.max(0, share - 0.01));
  const [bx, by] = along(knots, Math.min(1, share + 0.01));
  return Math.atan2(by - ay, bx - ax);
}

function polyline(points: readonly Spot[]): string {
  return `M${points.map(([x, y]) => `${round(x)},${round(y)}`).join('L')}`;
}

/** The outline of a finger or a cable: a line that gets thinner and ends round. */
export function limb(knots: readonly Knot[], steps = 26): string {
  const left: Spot[] = [];
  const right: Spot[] = [];
  for (let i = 0; i <= steps; i++) {
    const [x, y, r] = along(knots, i / steps);
    const angle = heading(knots, i / steps);
    left.push([x + Math.sin(angle) * r, y - Math.cos(angle) * r]);
    right.push([x - Math.sin(angle) * r, y + Math.cos(angle) * r]);
  }
  const [x, y, r] = knots[knots.length - 1];
  const end = heading(knots, 1) - Math.PI / 2;
  const tip = Array.from({ length: 9 }, (_, i): Spot => {
    const angle = end + (Math.PI * (i + 1)) / 10;
    return [x + Math.cos(angle) * r, y + Math.sin(angle) * r];
  });
  return `${polyline([...left, ...tip, ...right.reverse()])}Z`;
}

/** A line inside the left edge of a limb: the light of the night on it. */
export function edge(knots: readonly Knot[], from: number, to: number, inset: number): string {
  return polyline(Array.from({ length: 13 }, (_, i): Spot => {
    const share = from + ((to - from) * i) / 12;
    const [x, y, r] = along(knots, share);
    const angle = heading(knots, share);
    return [x + Math.sin(angle) * (r - inset), y - Math.cos(angle) * (r - inset)];
  }));
}

/** The fold of a joint, across a limb. */
export function crease(knots: readonly Knot[], share: number, bend: number): string {
  const [x, y, r] = along(knots, share);
  const angle = heading(knots, share);
  const [dx, dy] = [Math.sin(angle) * r * 0.62, -Math.cos(angle) * r * 0.62];
  const [cx, cy] = [x - Math.cos(angle) * bend, y - Math.sin(angle) * bend];
  return `<path d="M${round(x + dx)},${round(y + dy)}Q${round(cx)},${round(cy)} ${round(x - dx)},${round(y - dy)}"/>`;
}

/** Where it is in its molecule. */
export interface DrawnAtom {
  readonly symbol: AtomSymbol;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
}

function atom({ symbol, x, y, radius: r }: DrawnAtom, index: number): string {
  const at = (share: number) => round(r * share);
  return `<g transform="translate(${x} ${y})"><g class="atom" data-index="${index}">
    <circle r="${r}" fill="url(#s-ball-${symbol})"/>
    <path d="M${at(-0.62)},${at(0.72)}A${at(0.95)},${at(0.95)} 0 0 0 ${at(0.92)},${at(0.2)}A${at(1.12)},${at(1.12)} 0 0 1 ${at(-0.62)},${at(0.72)}Z" fill="#ffd9a0" opacity=".55"/>
    <ellipse rx="${at(0.3)}" ry="${at(0.18)}" transform="translate(${at(-0.36)} ${at(-0.5)}) rotate(-32)" fill="#fff" opacity=".85"/>
    <circle cx="${at(-0.66)}" cy="${at(-0.2)}" r="${at(0.07)}" fill="#fff" opacity=".7"/>
    <text y="${at(0.34)}" font-size="${at(0.98)}" text-anchor="middle" font-weight="800" fill="#190c14">${symbol}</text>
  </g></g>`;
}

function bond(from: DrawnAtom, to: DrawnAtom, index: number, isDouble: boolean): string {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const [nx, ny] = [-(to.y - from.y) / length, (to.x - from.x) / length];
  const width = isDouble ? 9 : 14;
  const sticks = (isDouble ? [-9, 9] : [0]).map((aside) => {
    const line = `x1="${round(from.x + nx * aside)}" y1="${round(from.y + ny * aside)}" x2="${round(to.x + nx * aside)}" y2="${round(to.y + ny * aside)}"`;
    return `<line ${line} stroke="#8693ad" stroke-width="${width}"/><line ${line} stroke="#f4f7fc" stroke-width="${round(width * 0.55)}" transform="translate(-1 -1.5)"/>`;
  });
  return `<g class="bond" data-index="${index}">${sticks.join('')}</g>`;
}

/** The first atom is the one that the others hook on to. */
export function molecule([first, ...others]: readonly DrawnAtom[], isDouble: boolean): string {
  return `<g class="mol"><circle class="shine" r="125" fill="url(#s-shine)"/>
    ${others.map((other, i) => bond(first, other, i + 1, isDouble)).join('')}
    ${others.map((other, i) => atom(other, i + 1)).join('')}${atom(first, 0)}</g>`;
}

/** What is being said: its text changes. `tail` points at whoever says it, if they are in the drawing. */
export function bubble(x: number, y: number, width: number, tail = ''): string {
  const height = 62;
  const shape = `<rect width="${width}" height="${height}" rx="${height / 2}"/>${tail && `<path d="${tail}"/>`}`;
  return `<g transform="translate(${x} ${y})"><g class="bubble">
    <g fill="#b98a5a" transform="translate(0 6)">${shape}</g><g fill="#fff6e6">${shape}</g>
    <text class="word" x="${width / 2}" y="41" text-anchor="middle" font-size="28" font-weight="800" fill="#24162f"></text>
  </g></g>`;
}

const TILE_EDGES: Readonly<Record<AtomSymbol, string>> = { H: '#2b6f9e', C: '#45536e', O: '#9c2f45' };

/** An element of the periodic table, as in the game. */
export function tile(symbol: AtomSymbol, [x, y]: Spot, className: string): string {
  return `<g transform="translate(${x} ${y})"><g class="${className}" data-symbol="${symbol}">
    <rect x="-36" y="-29" width="72" height="72" rx="13" fill="${TILE_EDGES[symbol]}"/>
    <rect x="-36" y="-36" width="72" height="72" rx="13" fill="${ELEMENTS[symbol].color}" stroke="#fff" stroke-opacity=".55" stroke-width="3"/>
    <text y="13" text-anchor="middle" font-size="38" font-weight="800" fill="#180d16">${symbol}</text></g></g>`;
}

/** Instead of what is said: each one shows up when it is its turn to be pressed. */
export function calledTiles(atoms: readonly DrawnAtom[], spot: Spot): string {
  return [...new Set(atoms.map(({ symbol }) => symbol))].map((symbol) => tile(symbol, spot, 'called-tile')).join('');
}

/** `box` is the part of the drawing that is seen whole: what sticks out of it is drawn too. */
export function picture(box: string, inside: string, className = ''): string {
  return `<svg${className && ` class="${className}"`} viewBox="${box}" aria-hidden="true" focusable="false">${inside}</svg>`;
}

function ball(symbol: AtomSymbol, light: string, shade: string, dark: string): string {
  return `<radialGradient id="s-ball-${symbol}" cx=".36" cy=".3" r=".78"><stop offset="0" stop-color="${light}"/><stop offset=".3" stop-color="${ELEMENTS[symbol].color}"/><stop offset=".72" stop-color="${shade}"/><stop offset="1" stop-color="${dark}"/></radialGradient>`;
}

/** The colors that more than one drawing uses. It has to be in the page before any of them. */
export const SHARED_COLORS = `<svg class="shared-colors" width="0" height="0" aria-hidden="true"><defs>
  ${ball('O', '#ffd0c4', '#e04452', '#8c1f3d')}${ball('H', '#eafaff', '#3fa3dc', '#205a96')}${ball('C', '#eef3fa', '#64748b', '#2f3a52')}
  <radialGradient id="s-shine"><stop offset="0" stop-color="#ffd9a0" stop-opacity=".42"/><stop offset=".45" stop-color="#ffb98a" stop-opacity=".14"/><stop offset="1" stop-color="#ffb98a" stop-opacity="0"/></radialGradient>
  <linearGradient id="s-coat" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c9d5ee"/><stop offset=".5" stop-color="#93a3c9"/><stop offset="1" stop-color="#56648f"/></linearGradient>
  <linearGradient id="s-teal" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3fa7a4"/><stop offset="1" stop-color="#1b5a6b"/></linearGradient>
  <linearGradient id="s-brass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe0a0"/><stop offset=".5" stop-color="#e09a42"/><stop offset="1" stop-color="#8a4b1e"/></linearGradient>
  <linearGradient id="s-steel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c4d0ee"/><stop offset=".5" stop-color="#7787b4"/><stop offset="1" stop-color="#3b4670"/></linearGradient>
  <radialGradient id="s-iris"><stop offset="0" stop-color="#0c1530"/><stop offset=".45" stop-color="#123a63"/><stop offset="1" stop-color="#57c1ea"/></radialGradient>
</defs></svg>`;
