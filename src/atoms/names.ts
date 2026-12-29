/** The name of what is in the hand, next to it. */
import { ELEMENTS, localizedName } from '../chemistry';
import type { Body } from './body';
import { roomToPixels, type Point, type Stage } from './stage';
import type { PageLang } from './texts';

/** From the atoms to the name. */
const GAP = 0.45;
/** Higher than this a name over the atoms would be under the texts of the page. */
const HIGHEST = 3.6;

/** From the name to the sides of the room, in pixels. */
const MARGIN = 8;
/** A name has to fit between the atoms and the panel, in pixels. */
const NAME_HEIGHT = 48;

const _at: Point = { x: 0, y: 0 };

/** What to call it, or `null` if there is nothing to say: half a molecule has no name. */
export function nameOf(body: Body, lang: PageLang): string | null {
  if (body.molecule) return localizedName(body.molecule, lang);
  return body.atoms.length === 1 ? localizedName(ELEMENTS[body.atoms[0].symbol], lang) : null;
}

/** The corner of the stage with the table and the hints, in pixels: a name on it would hide them. */
export interface Panel {
  readonly right: number;
  readonly bottom: number;
}

export class NameTag {
  private readonly element = document.createElement('div');
  private name: string | null = null;
  private halfWidth = 0;

  constructor(parent: HTMLElement) {
    this.element.className = 'name';
    this.element.hidden = true;
    parent.append(this.element);
  }

  draw(body: Body | null, stage: Stage, panel: Panel, lang: PageLang): void {
    const name = body && nameOf(body, lang);
    if (name !== this.name) {
      this.name = name;
      this.element.hidden = name === null;
      this.element.classList.toggle('made', !!body?.molecule);
      this.element.replaceChildren(textIn('strong', name ?? ''), textIn('span', body?.molecule?.formula ?? ''));
      this.halfWidth = this.element.offsetWidth / 2;
    }
    if (body && name !== null) place(this.element, this.halfWidth, body, stage, panel);
  }
}

/** Over the atoms, or under them if there is no room, and always whole. */
function place(element: HTMLElement, halfWidth: number, { atoms }: Body, stage: Stage, panel: Panel): void {
  let left = Infinity;
  let right = -Infinity;
  let top = -Infinity;
  let bottom = Infinity;
  for (const { position, radius } of atoms) {
    left = Math.min(left, position.x);
    right = Math.max(right, position.x);
    top = Math.max(top, position.y + radius);
    bottom = Math.min(bottom, position.y - radius);
  }
  roomToPixels(stage, (left + right) / 2, top + GAP, _at);
  const x = Math.max(halfWidth + MARGIN, Math.min(stage.width - halfWidth - MARGIN, _at.x));
  const isOnPanel = x - halfWidth < panel.right && _at.y - NAME_HEIGHT < panel.bottom;
  const over = top + GAP < HIGHEST && !isOnPanel;
  if (!over) roomToPixels(stage, 0, bottom - GAP, _at);
  element.style.transform =
    `translate(${x.toFixed(1)}px, ${_at.y.toFixed(1)}px) translate(-50%, ${over ? '-100%' : '0'})`;
}

function textIn(element: 'strong' | 'span', text: string): HTMLElement {
  const node = document.createElement(element);
  node.textContent = text;
  return node;
}
