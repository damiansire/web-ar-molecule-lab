/** Someone from the laboratory with carbon dioxide over the head. */
import { bubble, calledTiles, INK, molecule, picture, round, seeded, type DrawnAtom, type Spot } from './shapes';

export const HEAD_ATOMS: readonly DrawnAtom[] = [
  { symbol: 'C', x: 0, y: 0, radius: 38 },
  { symbol: 'O', x: -80, y: 0, radius: 36 },
  { symbol: 'O', x: 80, y: 0, radius: 36 },
];
/** The middle of what is said, seen from the molecule. */
export const HEAD_WORD: Spot = [222, 215];

type Curl = readonly [x: number, y: number, radius: number];

const FACE = 'M201,232C196,174 230,146 280,146C330,146 364,174 359,232C358,288 326,338 280,340C234,338 202,288 201,232Z';
const COAT = 'M236,364C190,378 142,390 122,452C108,498 106,550 106,600L454,600C454,550 452,498 438,452C418,390 370,378 324,364Z';
const FRINGE: readonly Curl[] = [
  [206, 190, 24], [218, 164, 25], [244, 146, 27], [280, 138, 29], [316, 146, 27], [342, 164, 25], [354, 190, 24],
  [262, 158, 17], [302, 160, 16],
];
/** Over the ends of the strap of the goggles. */
const TEMPLES: readonly Curl[] = [
  [160, 190, 17], [166, 212, 16], [150, 206, 15], [400, 190, 17], [394, 212, 16], [410, 206, 15],
];

function crown(): readonly Curl[] {
  const random = seeded(41);
  const around = Array.from({ length: 16 }, (_, i): Curl => {
    const angle = ((150 + 16 * i) * Math.PI) / 180;
    return [280 + Math.cos(angle) * 102, 216 + Math.sin(angle) * 88, 32 + random() * 11];
  });
  return [...around, [176, 288, 25], [384, 288, 25], [190, 312, 17], [370, 312, 17]];
}

/** One outline for all of them, and a turn of lighter hair in each. `inside` hides the outline where they are not on the edge. */
function hair(curls: readonly Curl[], seed: number, outline: number, light: string, inside = ''): string {
  const random = seeded(seed);
  const circles = curls.map(([x, y, r]) => `<circle cx="${round(x)}" cy="${round(y)}" r="${round(r)}"/>`).join('');
  const turns = curls.map(([x, y, r]) => {
    const angle = random() * 360;
    const k = r * (0.5 + random() * 0.12);
    return `<path transform="translate(${round(x)} ${round(y)}) rotate(${round(angle)})" d="M${round(k)},0A${round(k)},${round(k)} 0 1 1 ${round(-k * 0.5)},${round(-k * 0.86)}"/>`;
  }).join('');
  return `<g fill="${INK}" stroke="${INK}" stroke-width="${outline}">${circles}</g><g fill="url(#f-hair)">${circles}${inside}</g>
    <g fill="none" stroke="${light}" stroke-width="5" stroke-linecap="round" opacity=".55">${turns}</g>`;
}

/** `side` is -1 for the one on the left, and 1. */
function eye(x: number, side: -1 | 1): string {
  return `<g transform="translate(${x} 252)"><g class="eye">
    <ellipse rx="19" ry="21" fill="#fff7ea" stroke="#4c2734" stroke-width="2.5"/><ellipse cy="-13" rx="17" ry="8" fill="#b98f86" opacity=".45"/>
    <g class="gaze"><circle r="12.5" fill="#6b3a24" stroke="#2c1420" stroke-width="2.5"/><circle r="6.5" fill="#1c0e18"/><circle cx="-4.5" cy="-5" r="4.2" fill="#fff"/><circle cx="4.5" cy="6" r="2.6" fill="#ffc069"/></g>
    <path d="M-21,-6C-15,-25 13,-26 21,-7" fill="none" stroke="#2c1733" stroke-width="6" stroke-linecap="round"/><path d="M${20 * side},-9l${8 * side},-5" stroke="#2c1733" stroke-width="4.5" stroke-linecap="round"/>
  </g></g>`;
}

const GOGGLES = `<g transform="translate(0 -14)">
  <g fill="none" stroke-linecap="round"><path d="M160,214C196,176 364,176 400,214" stroke="${INK}" stroke-width="22"/><path d="M160,214C196,176 364,176 400,214" stroke="#7b4630" stroke-width="13"/><path d="M168,202C200,172 360,172 392,202" stroke="#a96a45" stroke-width="3" opacity=".8"/></g>
  <g stroke="${INK}" stroke-width="5"><path d="M268,172H292V188H268Z" fill="url(#s-brass)"/>${[243, 317].map((x) => `<circle cx="${x}" cy="178" r="30" fill="url(#s-brass)"/><circle cx="${x}" cy="178" r="20" fill="url(#f-glass)"/>`).join('')}</g>
  <path d="M233,176L243,165M307,176L317,165" stroke="#e9ffff" stroke-width="5" stroke-linecap="round" opacity=".8"/>
  <path d="M236,193Q245,197 254,190M310,193Q319,197 328,190" fill="none" stroke="#ffc069" stroke-width="5" stroke-linecap="round" opacity=".8"/></g>`;

export function drawHead(): string {
  return picture('45 8 470 470', `<defs>
    <radialGradient id="f-skin" gradientUnits="userSpaceOnUse" cx="262" cy="222" r="130"><stop offset="0" stop-color="#e5a57a"/><stop offset=".6" stop-color="#c98662"/><stop offset="1" stop-color="#8f5550"/></radialGradient>
    <linearGradient id="f-hair" gradientUnits="userSpaceOnUse" x1="180" y1="90" x2="360" y2="330"><stop offset="0" stop-color="#7a63b8"/><stop offset=".45" stop-color="#503a80"/><stop offset="1" stop-color="#2f1f4c"/></linearGradient>
    <radialGradient id="f-warm" gradientUnits="userSpaceOnUse" cx="280" cy="410" r="250"><stop offset="0" stop-color="#ffb04d" stop-opacity=".95"/><stop offset=".45" stop-color="#ff9a3d" stop-opacity=".5"/><stop offset="1" stop-color="#ff9a3d" stop-opacity="0"/></radialGradient>
    <radialGradient id="f-chest" gradientUnits="userSpaceOnUse" cx="280" cy="480" r="150"><stop offset="0" stop-color="#ffb04d" stop-opacity=".8"/><stop offset="1" stop-color="#ff9a3d" stop-opacity="0"/></radialGradient>
    <radialGradient id="f-cheek"><stop offset="0" stop-color="#ff7d5a" stop-opacity=".65"/><stop offset="1" stop-color="#ff7d5a" stop-opacity="0"/></radialGradient>
    <linearGradient id="f-glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8fe3ea"/><stop offset=".5" stop-color="#2c7690"/><stop offset="1" stop-color="#143451"/></linearGradient>
    <linearGradient id="f-dusk" gradientUnits="userSpaceOnUse" x1="0" y1="405" x2="0" y2="476"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient>
    <mask id="f-away" maskUnits="userSpaceOnUse" x="0" y="0" width="560" height="620"><rect width="560" height="620" fill="url(#f-dusk)"/></mask>
    <clipPath id="f-face"><path d="${FACE}"/></clipPath>
  </defs>
  <g mask="url(#f-away)">
    <path d="${COAT}" fill="url(#s-coat)" stroke="${INK}" stroke-width="6"/>
    <g stroke="${INK}" stroke-width="4" stroke-linejoin="round"><path d="M242,362L280,520L318,362Z" fill="url(#s-teal)"/><path d="M236,360C214,372 206,384 202,398L244,446L230,466L278,560L262,440Z" fill="#dbe5f8"/><path d="M324,360C346,372 354,384 358,398L316,446L330,466L282,560L298,440Z" fill="#a9b8dc"/></g>
    <path d="${COAT}" fill="url(#f-chest)" opacity=".8"/>
  </g>
  <g class="bow">${hair(crown(), 7, 10, '#8f78cf', '<ellipse cx="280" cy="228" rx="112" ry="92"/>')}</g>
  <g>
    <path d="M250,300H310V366C300,384 260,384 250,366Z" fill="#8f5046" stroke="${INK}" stroke-width="4"/>
    <path d="M232,352C250,342 310,342 328,352C334,366 332,380 322,388C300,398 260,398 238,388C228,380 226,366 232,352Z" fill="url(#s-teal)" stroke="${INK}" stroke-width="4"/><path d="M236,368C262,378 298,378 324,368" fill="none" stroke="#12404f" stroke-width="4" stroke-linecap="round"/>
    <path d="M250,328C262,346 298,346 310,328L310,344C300,356 260,356 250,344Z" fill="#5f2f38" opacity=".55"/>
  </g>
  <g class="bow">
    <g fill="#c07c5c" stroke="${INK}" stroke-width="5"><ellipse cx="197" cy="256" rx="17" ry="23"/><ellipse cx="363" cy="256" rx="17" ry="23"/></g><path d="M192,247q8,7 3,18M368,247q-8,7 -3,18" fill="none" stroke="#7d4038" stroke-width="4" stroke-linecap="round"/>
    <path d="${FACE}" fill="url(#f-skin)" stroke="${INK}" stroke-width="5"/><path d="${FACE}" fill="url(#f-warm)" opacity=".8"/>
    <g clip-path="url(#f-face)"><g class="features">
      <circle cx="226" cy="290" r="28" fill="url(#f-cheek)"/><circle cx="334" cy="290" r="28" fill="url(#f-cheek)"/>
      <g fill="#8c4a38" opacity=".7">${[[222, 284], [232, 290], [240, 282], [338, 284], [328, 290], [320, 282]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.6"/>`).join('')}</g>
      ${eye(244, -1)}${eye(316, 1)}
      <path d="M220,222Q238,208 260,217M300,217Q322,208 340,222" fill="none" stroke="#33204c" stroke-width="9" stroke-linecap="round"/>
      <ellipse cx="280" cy="276" rx="13" ry="10" fill="#eeb083"/><path d="M268,278Q280,291 292,278" fill="none" stroke="#8a4a3c" stroke-width="4" stroke-linecap="round"/>
      <g transform="translate(280 306) scale(.92)"><g class="mouth"><path d="M-27,-5C-14,3 14,3 27,-5C24,18 12,25 0,25C-12,25 -24,18 -27,-5Z" fill="#54182a" stroke="#4c2734" stroke-width="4" stroke-linejoin="round"/><path d="M-21,-1C-10,4 10,4 21,-1L19,6C8,10 -8,10 -19,6Z" fill="#fff7ea"/><path d="M-13,20C-8,11 8,11 13,20C6,25 -6,25 -13,20Z" fill="#ee7d7d"/></g></g>
    </g></g>
    <g class="fringe">${hair(FRINGE, 23, 7, '#9a84da')}${GOGGLES}${hair(TEMPLES, 5, 5, '#8f78cf')}</g>
    <path d="M160,236C146,214 148,190 166,176M172,164C170,142 186,124 206,126M214,116C226,100 250,96 264,106" fill="none" stroke="#a9c0ff" stroke-width="4.5" stroke-linecap="round" opacity=".55"/>
    <g transform="translate(280 52)">${molecule(HEAD_ATOMS, true)}</g>
  </g>
  ${bubble(404, 236, 196, 'M34,52L-48,64L16,26Z')}${calledTiles(HEAD_ATOMS, [470, 267])}`);
}
