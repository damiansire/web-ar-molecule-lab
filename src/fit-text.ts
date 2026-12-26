/**
 * Makes a text fit its box: smaller, or in several lines. The words change with the
 * language, so no fixed size is right for all of them. Pure: whoever draws measures.
 */
export interface FittedText {
  readonly lines: readonly string[];
  readonly px: number;
  readonly lineHeight: number;
}

const LINE_HEIGHT = 1.25;
const STEP = 0.95;

/** The largest size, from `maxPx` down, at which `text` fits in `w` × `h`. */
export function fitText(
  text: string,
  w: number,
  h: number,
  maxPx: number,
  measure: (text: string, px: number) => number,
): FittedText {
  for (let px = maxPx; ; px *= STEP) {
    const lines = wrap(text, w, (line) => measure(line, px));
    const lineHeight = px * LINE_HEIGHT;
    const fits = lines.length * lineHeight <= h && lines.every((line) => measure(line, px) <= w);
    // Nobody can read a pixel: a box this small is not worth more tries.
    if (fits || px <= 1) return { lines, px, lineHeight };
  }
}

function wrap(text: string, w: number, measure: (line: string) => number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const longer = line ? `${line} ${word}` : word;
    if (line && measure(longer) > w) { lines.push(line); line = word; }
    else line = longer;
  }
  lines.push(line);
  return lines;
}
