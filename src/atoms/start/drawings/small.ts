/** The drawings that are not one of the ways to play: the camera, the candlestick and what the browser asks. */
import type { StartFailureKey } from '../../../media-errors';
import type { Way } from '../steps';
import { INK, picture } from './shapes';

const LID = `<g class="lid"><circle cx="60" cy="54" r="29" fill="#8d9cc8" stroke="${INK}" stroke-width="5"/><path d="M40,40C48,30 72,30 80,40" fill="none" stroke="#c9d5f2" stroke-width="4" stroke-linecap="round" opacity=".8"/>
  <path d="M44,56C52,65 68,65 76,56" fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round"/><path d="M48,63l-3,5M60,66v6M72,63l3,5" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/></g>`;

const CAMERA = `<path d="M46,88H74L86,108C88,113 85,116 80,116H40C35,116 32,113 34,108Z" fill="#56648f" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
  <circle cx="60" cy="52" r="45" fill="url(#s-steel)" stroke="${INK}" stroke-width="5"/><path d="M27,38C33,22 46,14 62,14" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".7"/>
  <circle cx="60" cy="54" r="29" fill="#fff7ea" stroke="${INK}" stroke-width="5"/><circle cx="60" cy="54" r="17" fill="url(#s-iris)"/><circle cx="60" cy="54" r="8" fill="#090d1c"/><circle cx="54" cy="47" r="5" fill="#fff"/>`;

/** The camera sleeps until the browser gives it to the page. */
export const SLEEPING_CAMERA = picture('8 2 104 118', `${CAMERA}${LID}`);

const PADLOCK = `<g transform="translate(92 88)"><path d="M-10,-6V-15A10,10 0 0 1 10,-15V-6" fill="none" stroke="${INK}" stroke-width="12"/><path d="M-10,-6V-15A10,10 0 0 1 10,-15V-6" fill="none" stroke="#dfe6f6" stroke-width="6"/><rect x="-18" y="-8" width="36" height="30" rx="6" fill="#ffb057" stroke="${INK}" stroke-width="4.5"/><path d="M0,4V11" stroke="${INK}" stroke-width="6" stroke-linecap="round"/></g>`;
const PLUG = `<path d="M80,110C96,110 100,102 100,94" fill="none" stroke="${INK}" stroke-width="10" stroke-linecap="round"/><path d="M80,110C96,110 100,102 100,94" fill="none" stroke="#a9b8dc" stroke-width="5" stroke-linecap="round"/><path d="M95,72V62M105,72V62" stroke="#ffb057" stroke-width="4.5" stroke-linecap="round"/><path d="M89,72H111V84C111,90 106,95 100,95C94,95 89,90 89,84Z" fill="#dfe6f6" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"/>`;
const CUT_DOWNLOAD = `<g transform="translate(90 88)" stroke-linejoin="round" stroke-linecap="round"><circle r="24" fill="#ffb057" stroke="${INK}" stroke-width="4.5"/><path d="M0,-13V-5M0,3V12M-8,5L0,13L8,5" fill="none" stroke="${INK}" stroke-width="5"/><path d="M-13,1L-4,-4L4,2L13,-3" fill="none" stroke="#fff7ea" stroke-width="4"/></g>`;
const WINDOWS = `<g stroke="${INK}" stroke-width="4.5">${[[76, 62], [83, 71], [90, 80]].map(([x, y]) => `<rect x="${x - 12}" y="${y}" width="38" height="30" rx="5" fill="#dfe6f6"/><path d="M${x - 12},${y + 9}h38"/>`).join('')}</g>`;
const COVER = `<g stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"><rect x="20" y="42" width="80" height="24" rx="4" transform="rotate(-22 60 54)" fill="#ffb057"/></g><path d="M34,55L42,73M80,36L88,54" stroke="#b3702c" stroke-width="3" stroke-linecap="round"/>`;

const TROUBLES: Readonly<Record<StartFailureKey, string>> = {
  statusErrPermission: LID + PADLOCK,
  statusErrNoCamera: LID + PLUG,
  statusErrModel: LID + CUT_DOWNLOAD,
  statusErrDetector: LID + WINDOWS,
  statusErr: COVER,
};

export function drawTrouble(why: StartFailureKey): string {
  return picture('4 0 116 122', CAMERA + TROUBLES[why]);
}

/** Where the 3D candle would be, in a browser that cannot draw it. */
export const UNLIT_CANDLE = picture('0 0 120 122', `<path d="M60,8C64,22 78,30 78,46A18,18 0 0 1 42,46C42,34 50,32 53,20C56,24 60,18 60,8Z" fill="none" stroke="#8fa0c4" stroke-width="3.5" stroke-dasharray="7 6" stroke-linecap="round"/>
  <path d="M60,78V62" stroke="#8fa0c4" stroke-width="5" stroke-linecap="round"/><path d="M36,80C36,73 84,73 84,80V118H36Z" fill="url(#s-coat)" stroke="${INK}" stroke-width="4"/><ellipse cx="60" cy="80" rx="21" ry="4" fill="#e3ebfa"/>`);

/** Both can be crossed out, for what does not use them. */
const CAMERA_ICON = picture('0 0 28 20', '<rect x="1.5" y="3" width="17" height="14" rx="4"/><path d="M18.5,8.5L26,4.5V15.5L18.5,11.5Z"/><path class="line no" d="M4,19L23,1"/>', 'icon');
export const MICROPHONE_ICON = picture('0 0 20 20', '<rect x="7" y="1.5" width="6" height="10" rx="3"/><path class="line" d="M3.5,9.5a6.5,6.5 0 0 0 13,0M10,16v2.8"/><path class="line no" d="M2,18L18,2"/>', 'icon');
export const BACK_ICON = picture('0 0 20 20', '<path class="line" d="M17,10H3.5M9.5,4L3.5,10L9.5,16"/>', 'icon');

/** What each way to play turns on. The mouse has both of them because it says that it uses neither. */
export function drawNeeds(way: Way, canHear: boolean): string {
  return way === 'mouse' || canHear ? CAMERA_ICON + MICROPHONE_ICON : CAMERA_ICON;
}

const ASKED_CAMERA = '<rect x="80" y="98" width="48" height="36" rx="9"/><path d="M130,112L150,101V131L130,120Z"/>';
const ASKED_MICROPHONE = '<g class="microphone"><rect x="190" y="92" width="18" height="30" rx="9"/><path d="M180,112a19,19 0 0 0 38,0M199,131v9" fill="none" stroke="#34406b" stroke-width="6" stroke-linecap="round"/></g>';

/** Both buttons look the same: which one to press is up to the person. */
export function drawBrowserQuestion(withMicrophone: boolean): string {
  // Alone, the camera goes in the middle.
  const asked = withMicrophone ? ASKED_CAMERA + ASKED_MICROPHONE : `<g transform="translate(42 0)">${ASKED_CAMERA}</g>`;
  return picture('0 0 320 216', `<defs><linearGradient id="q-paper" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#ffe9cd"/></linearGradient></defs>
  <rect x="4" y="4" width="312" height="60" rx="12" fill="#3f4d7c" stroke="${INK}" stroke-width="5"/><circle cx="30" cy="34" r="8" fill="#8fa0d8"/><rect x="52" y="16" width="246" height="36" rx="18" fill="#141c34"/><circle cx="74" cy="34" r="9" fill="#ffb057"/><path d="M96,34H190" stroke="#5f70a8" stroke-width="7" stroke-linecap="round"/>
  <path d="M62,76L74,58L86,76H258C266,76 272,82 272,90V194C272,202 266,208 258,208H54C46,208 40,202 40,194V90C40,82 46,76 54,76Z" fill="url(#q-paper)" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
  <g fill="#34406b">${asked}</g>
  <rect x="60" y="154" width="88" height="36" rx="18" fill="#c5cfe9"/><rect x="164" y="154" width="88" height="36" rx="18" fill="#c5cfe9"/><path d="M84,172H124M188,172H228" stroke="#56648f" stroke-width="7" stroke-linecap="round"/>`);
}

const FRONT = 'M66,36C64,86 84,120 140,122H420C476,120 496,86 494,36A240,16 0 0 1 66,36Z';

/** The candlestick is a button. This is its inside, that goes behind the candle, and `CANDLESTICK` goes in front. */
export const CANDLESTICK_BACK = picture('0 0 560 150', `<ellipse cx="280" cy="20" rx="240" ry="16" fill="#c57a35" stroke="${INK}" stroke-width="5"/><ellipse cx="280" cy="21" rx="218" ry="11.5" fill="#5a2f1a"/><ellipse cx="280" cy="23" rx="140" ry="8.5" fill="#ffb057" opacity=".65"/>`);
/** Its foot goes down to the end of the page, so that the candle is not seen under it. */
export const CANDLESTICK = picture('0 0 560 150', `<defs><radialGradient id="d-brass" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="translate(280 22) scale(290 150)"><stop offset="0" stop-color="#ffe2a4"/><stop offset=".5" stop-color="#ffb65c"/><stop offset=".82" stop-color="#e59442"/><stop offset="1" stop-color="#ad6129"/></radialGradient></defs>
  <path d="M142,118L126,200H434L418,118Z" fill="#4a2a1f" stroke="${INK}" stroke-width="5"/>
  <g fill="none"><ellipse cx="530" cy="30" rx="20" ry="11.5" stroke="${INK}" stroke-width="18"/><ellipse cx="530" cy="30" rx="20" ry="11.5" stroke="#c57a35" stroke-width="9"/><path d="M519,21C530,16.5 543,18 548,26" stroke="#ffdf9c" stroke-width="4" stroke-linecap="round"/></g>
  <path class="brass" d="${FRONT}" fill="url(#d-brass)" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
  <path d="M66,42A240,16 0 0 0 494,42" fill="none" stroke="#8a4b1e" stroke-width="8" opacity=".55"/><path d="M40,20A240,16 0 0 0 520,20V30A240,16 0 0 1 40,30Z" fill="#e59a48" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/><path d="M44,23A240,16 0 0 0 516,23" fill="none" stroke="#fff3cf" stroke-width="5" stroke-linecap="round"/>`);
