/** An open hand with water in its palm. */
import {
  along, bubble, calledTiles, crease, edge, INK, limb, molecule, picture, round, type DrawnAtom, type Knot, type Spot,
} from './shapes';

export const HAND_ATOMS: readonly DrawnAtom[] = [
  { symbol: 'O', x: 0, y: 0, radius: 50 },
  { symbol: 'H', x: -76, y: 42, radius: 33 },
  { symbol: 'H', x: 76, y: 42, radius: 33 },
];
/** The middle of what is said, seen from the molecule. */
export const HAND_WORD: Spot = [228, -145];

const FINGERS: readonly (readonly Knot[])[] = [
  [[206, 240, 27], [184, 200, 26], [167, 166, 24], [156, 132, 20]],
  [[242, 220, 29], [230, 170, 28.5], [223, 126, 26], [220, 84, 21.5]],
  [[284, 212, 30], [285, 158, 29.5], [288, 110, 27], [294, 64, 22.5]],
  [[322, 228, 29], [335, 178, 28.5], [348, 138, 26], [363, 98, 21.5]],
];
const THUMB: readonly Knot[] = [[298, 352, 42], [346, 306, 36], [392, 268, 30], [428, 222, 23]];
const PALM = 'M212,398C200,356 168,326 168,274C166,242 172,222 182,212C200,196 214,204 222,196C236,182 254,186 262,184C278,176 296,178 304,184C322,180 346,192 347,214C350,240 346,256 356,268C376,284 372,304 358,322C340,346 330,366 328,398Z';
const SLEEVE = 'M184,424C176,470 158,520 140,570L392,570C382,520 366,470 358,424Z';

/** The candle is on the right of this hand, so each finger is dark on its left and warm on its right. */
function roundness(knots: readonly Knot[], id: string): string {
  const [ax, ay] = knots[0];
  const [bx, by] = knots[knots.length - 1];
  const length = Math.hypot(bx - ax, by - ay);
  const [nx, ny] = [(-(by - ay) / length) * 24, ((bx - ax) / length) * 24];
  const [x, y] = [(ax + bx) / 2, (ay + by) / 2];
  return `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${round(x - nx)}" y1="${round(y - ny)}" x2="${round(x + nx)}" y2="${round(y + ny)}"><stop offset="0" stop-color="#8c5a52"/><stop offset=".22" stop-color="#b87a5c"/><stop offset=".62" stop-color="#e0a274"/><stop offset=".9" stop-color="#ffd3a0"/><stop offset="1" stop-color="#e9a873"/></linearGradient>`;
}

function fingertip(knots: readonly Knot[]): string {
  const [x, y, r] = along(knots, 0.93);
  return `<ellipse cx="${round(x + r * 0.24)}" cy="${round(y)}" rx="${round(r * 0.42)}" ry="${round(r * 0.62)}" fill="#ffe6c2" opacity=".5"/>`;
}

export function drawHand(): string {
  const outline = [...FINGERS.map((finger) => limb(finger)), limb(THUMB), PALM];
  const paths = (shapes: readonly string[]) => shapes.map((shape) => `<path d="${shape}"/>`).join('');
  return picture('55 20 470 470', `<defs>
    ${FINGERS.map((finger, i) => roundness(finger, `h-finger-${i}`)).join('')}${roundness(THUMB, 'h-thumb')}
    <radialGradient id="h-palm" gradientUnits="userSpaceOnUse" cx="318" cy="318" r="196"><stop offset="0" stop-color="#ffcf9c"/><stop offset=".45" stop-color="#dd9d70"/><stop offset="1" stop-color="#8f5b52"/></radialGradient>
    <radialGradient id="h-hollow"><stop offset="0" stop-color="#6d3a3c" stop-opacity=".62"/><stop offset="1" stop-color="#6d3a3c" stop-opacity="0"/></radialGradient>
    <radialGradient id="h-mound"><stop offset="0" stop-color="#ffdcae" stop-opacity=".7"/><stop offset="1" stop-color="#ffe0b4" stop-opacity="0"/></radialGradient>
    <radialGradient id="h-warm" gradientUnits="userSpaceOnUse" cx="470" cy="430" r="330"><stop offset="0" stop-color="#ffa646" stop-opacity=".8"/><stop offset="1" stop-color="#ffa646" stop-opacity="0"/></radialGradient>
    <linearGradient id="h-root-fade" gradientUnits="userSpaceOnUse" x1="322" y1="330" x2="372" y2="284"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#fff"/></linearGradient>
    <mask id="h-root" maskUnits="userSpaceOnUse" x="200" y="150" width="300" height="300"><rect x="200" y="150" width="300" height="300" fill="url(#h-root-fade)"/></mask>
    <linearGradient id="h-dusk" gradientUnits="userSpaceOnUse" x1="0" y1="420" x2="0" y2="500"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient>
    <mask id="h-away" maskUnits="userSpaceOnUse" x="-60" y="-60" width="720" height="640"><rect x="-60" y="-60" width="720" height="640" fill="url(#h-dusk)"/></mask>
    <clipPath id="h-skin">${paths([PALM, limb(THUMB)])}</clipPath>
    <clipPath id="h-whole">${paths([...outline, SLEEVE])}</clipPath>
  </defs>
  <g mask="url(#h-away)"><g class="lean"><g transform="rotate(-7 270 400)">
    <path d="${SLEEVE}" fill="url(#s-coat)" stroke="${INK}" stroke-width="9" paint-order="stroke" stroke-linejoin="round"/>
    <ellipse cx="271" cy="422" rx="88" ry="22" fill="#34406b" stroke="${INK}" stroke-width="4"/>
    <path d="M206,378H336L340,424C310,436 232,436 202,424Z" fill="url(#s-teal)" stroke="${INK}" stroke-width="4"/>
    <g stroke="#12404f" stroke-width="4" stroke-linecap="round" opacity=".75"><path d="M226,392V424M248,392V429M270,392V431M292,392V429M314,392V424"/></g>
    <path d="M184,424C200,446 342,446 358,424L362,444C340,468 202,468 179,444Z" fill="#e3ebfa" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
    <g fill="${INK}" stroke="${INK}" stroke-width="10" stroke-linejoin="round">${paths(outline)}</g>
    ${FINGERS.map((finger, i) => `<path d="${limb(finger)}" fill="url(#h-finger-${i})" stroke="#6d3a36" stroke-width="2.5"/>${fingertip(finger)}`).join('')}
    <g fill="none" stroke="#8a4d40" stroke-width="3.5" stroke-linecap="round" opacity=".7">${FINGERS.map((finger) => crease(finger, 0.62, 5)).join('')}</g>
    <path d="${PALM}" fill="url(#h-palm)"/><path d="${limb(THUMB)}" fill="url(#h-palm)"/><path d="${limb(THUMB)}" fill="url(#h-thumb)" mask="url(#h-root)"/>
    <g clip-path="url(#h-skin)"><ellipse cx="322" cy="322" rx="74" ry="72" fill="url(#h-mound)"/></g>${fingertip(THUMB)}
    <g fill="none" stroke="#8a4d40" stroke-width="4" stroke-linecap="round" opacity=".8">${crease(THUMB, 0.72, 4)}<path d="M338,252C300,262 268,300 270,362"/><path d="M178,268C216,276 262,262 300,232"/></g>
    <ellipse cx="258" cy="280" rx="78" ry="62" fill="url(#h-hollow)"/>
    <g clip-path="url(#h-whole)" opacity=".8"><rect x="100" y="0" width="400" height="580" fill="url(#h-warm)"/></g>
    <g fill="none" stroke="#b7c9ff" stroke-width="5" stroke-linecap="round" opacity=".5"><path d="M174,276C173,252 176,238 180,226"/>${paths(FINGERS.map((finger) => edge(finger, 0.42, 0.97, 6)))}</g>
    <g transform="translate(262 264)">${molecule(HAND_ATOMS, false)}</g>
  </g></g></g>
  ${bubble(384, 90, 212)}${calledTiles(HAND_ATOMS, [474, 121])}`);
}
