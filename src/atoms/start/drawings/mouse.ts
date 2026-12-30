/** Oxygen that is carried with the mouse, or with a finger where there is no mouse. */
import { ELEMENTS } from '../../../chemistry';
import { INK, limb, molecule, picture, tile, type DrawnAtom, type Knot, type Spot } from './shapes';

export const MOUSE_ATOMS: readonly DrawnAtom[] = [
  { symbol: 'O', x: -52, y: 0, radius: 44 },
  { symbol: 'O', x: 52, y: 0, radius: 44 },
];
/** Where the arrow waits, on the molecule, and where the oxygen of the table is. */
export const ARROW: Spot = [212, 226];
export const OXYGEN_TILE: Spot = [364, 74];
/** The same tile seen from the molecule, that is turned. */
export const MOUSE_WORD: Spot = [246, -100];

const SHELL = 'M0,-84C46,-84 66,-44 68,4C70,58 42,90 0,90C-42,90 -70,58 -68,4C-66,-44 -46,-84 0,-84Z';
/** It leaves by the right: near the tiles it would look like the cable of a keyboard. */
const CABLE: readonly Knot[] = [
  [292, 294, 6], [284, 256, 5.5], [314, 226, 5.5], [356, 244, 5.5], [392, 268, 5], [440, 250, 4.5], [490, 262, 4],
];
const INDEX = limb([[356, 392, 33], [310, 338, 31], [266, 288, 27], [228, 243, 22]]);
const THUMB = limb([[404, 352, 28], [372, 316, 25], [334, 296, 20]]);
const FIST = 'M326,350C340,316 396,308 426,338C452,366 448,404 424,426C398,448 356,440 336,414C320,394 316,370 326,350Z';
const SLEEVE = 'M400,438L446,376L540,462L494,524Z';
/** The other three, folded under the hand. */
const KNUCKLES: readonly Spot[] = [[334, 382], [350, 408], [376, 426]];

const DEVICE = `<g class="device">
  <ellipse cx="330" cy="404" rx="108" ry="58" fill="url(#m-shadow)"/><path d="${limb(CABLE, 40)}" fill="url(#m-cable)"/>
  <g transform="translate(322 366) rotate(-24)">
    <path d="${SHELL}" transform="translate(6 17)" fill="url(#m-side)" stroke="${INK}" stroke-width="7"/><path d="${SHELL}" fill="url(#m-shell)" stroke="${INK}" stroke-width="5"/>
    <path class="press" d="M-2,-82C-46,-82 -64,-46 -66,-6C-44,-16 -22,-19 -2,-19Z" fill="#ffb057"/>
    <path d="M0,-82V-18M-67,-6C-40,-19 40,-19 67,-6" fill="none" stroke="#6c7aa6" stroke-width="4" stroke-linecap="round"/><path d="${SHELL}" fill="url(#m-warm)" opacity=".8"/>
    <rect x="-10" y="-66" width="20" height="38" rx="10" fill="${INK}"/><rect x="-6" y="-61" width="12" height="28" rx="6" fill="#ffb057"/>
    <path d="M-44,34C-34,60 -12,70 6,71" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".75"/>
  </g></g>`;

const FINGER = `<g class="finger">
  <g fill="${INK}" stroke="${INK}" stroke-width="10" stroke-linejoin="round">${[INDEX, THUMB, FIST, SLEEVE].map((shape) => `<path d="${shape}"/>`).join('')}${KNUCKLES.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="21"/>`).join('')}</g>
  <path d="${SLEEVE}" fill="url(#s-coat)"/><path d="M400,438L446,376L462,390L416,453Z" fill="#e3ebfa" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
  <path d="${THUMB}" fill="url(#m-skin)" stroke="#6d3a36" stroke-width="3"/><path d="${FIST}" fill="url(#m-skin)"/>
  ${KNUCKLES.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="21" fill="url(#m-skin)" stroke="#6d3a36" stroke-width="3"/>`).join('')}
  <path d="${INDEX}" fill="url(#m-skin)"/><ellipse cx="230" cy="246" rx="9" ry="13" transform="rotate(-40 230 246)" fill="#ffe6c2" opacity=".6"/>
  <path d="M272,310Q282,296 296,290" fill="none" stroke="#8a4d40" stroke-width="3.5" stroke-linecap="round" opacity=".7"/></g>`;

export function drawMouse(): string {
  const [x, y] = ARROW;
  return picture('0 8 470 470', `<defs>
    <linearGradient id="m-shell" x1="0" y1=".7" x2="1" y2=".2"><stop offset="0" stop-color="#fff1dc"/><stop offset=".35" stop-color="#dfe6f6"/><stop offset="1" stop-color="#7d8cb8"/></linearGradient>
    <linearGradient id="m-side" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#e8903f"/><stop offset=".35" stop-color="#5b6894"/><stop offset="1" stop-color="#2c365a"/></linearGradient>
    <linearGradient id="m-skin" gradientUnits="userSpaceOnUse" x1="230" y1="330" x2="400" y2="250"><stop offset="0" stop-color="#ffc98f"/><stop offset=".5" stop-color="#d69468"/><stop offset="1" stop-color="#8f5b52"/></linearGradient>
    <radialGradient id="m-shadow"><stop offset="0" stop-color="#04060d" stop-opacity=".75"/><stop offset="1" stop-color="#04060d" stop-opacity="0"/></radialGradient>
    <radialGradient id="m-glow"><stop offset=".3" stop-color="${ELEMENTS.O.color}" stop-opacity=".42"/><stop offset="1" stop-color="${ELEMENTS.O.color}" stop-opacity="0"/></radialGradient>
    <radialGradient id="m-warm" gradientUnits="userSpaceOnUse" cx="-110" cy="60" r="170"><stop offset="0" stop-color="#ffa646" stop-opacity=".85"/><stop offset="1" stop-color="#ffa646" stop-opacity="0"/></radialGradient>
    <linearGradient id="m-cable" gradientUnits="userSpaceOnUse" x1="290" y1="0" x2="486" y2="0"><stop offset="0" stop-color="#a9b8dc"/><stop offset=".6" stop-color="#5b6894"/><stop offset="1" stop-color="#5b6894" stop-opacity="0"/></linearGradient>
  </defs>
  <g opacity=".55">${tile('C', [276, 74], 'tile')}</g><circle cx="${OXYGEN_TILE[0]}" cy="${OXYGEN_TILE[1]}" r="82" fill="url(#m-glow)"/>${tile('O', OXYGEN_TILE, 'tile')}
  ${DEVICE}
  <g class="carried"><g transform="translate(160 226) rotate(-12)">${molecule(MOUSE_ATOMS, true)}</g></g>
  <g class="pointer">${FINGER}<g transform="translate(${x} ${y})"><circle class="click" r="32" fill="none" stroke="#ffe9b0" stroke-width="6"/>
    <path class="arrow" d="M0,0V74L18,58L31,88L47,81L34,52L58,50Z" fill="#fff" stroke="${INK}" stroke-width="6" stroke-linejoin="round" paint-order="stroke"/></g></g>`);
}
