/**
 * Water in the air. What is poured is a thread of pieces that fall on their own and are drawn
 * joined: they speed up, the thread stretches and gets thinner, and where it is thinnest it breaks
 * into drops. Nothing here pushes anything else, so it costs next to nothing.
 *
 * It is flat: the hand, the candle and the water are all at the same distance from the camera.
 */
import { GRAVITY } from './hand-bowl';

const MAX_PIECES = 160;
const MAX_DROPS = 150;

/** How much room the water of one molecule takes. */
export const MOLECULE_ROOM = 0.85;

/** A thread swells and narrows as it falls, more and more. Thin ones break first. */
const RIPPLE = 0.24;
const RIPPLE_RATE = 2.6;
const RIPPLE_RADIUS = 0.16;
/** About this many pieces from one swelling to the next. */
const PIECES_PER_SWELLING = 5;
const THINNEST = 0.036;
const FATTEST = 0.36;
const LONGEST_JOINT = 1.1;
/** The end of a broken thread rounds itself up. */
const ROUNDS_UP = 60;
const ROUND_END = 0.6;

export interface Piece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** In units of the room, cubed. */
  room: number;
  /** Where it is in the swelling of the thread, -1..1. */
  swell: number;
  ageS: number;
  radius: number;
  /** How far it still has to run over the hand before it falls, 0 once it is in the air, and which way that is. */
  distanceToLip: number;
  slideX: number;
  slideY: number;
  slideSpeed: number;
  slope: number;
  alive: boolean;
  /** The pieces that it is joined to: the one that left before it and the one that left after. */
  ahead: Piece | null;
  behind: Piece | null;
}

export interface Drop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  ageS: number;
  /** It runs down the side of the candle instead of falling. */
  runs: boolean;
  alive: boolean;
}

export class Stream {
  readonly pieces: readonly Piece[] = Array.from({ length: MAX_PIECES }, newPiece);
  readonly drops: readonly Drop[] = Array.from({ length: MAX_DROPS }, newDrop);
  /** The last piece that left the hand, while more water comes after it. */
  newest: Piece | null = null;
  private nextPiece = 0;
  private nextDrop = 0;
  private swelling = 0;

  reset(): void {
    for (const piece of this.pieces) this.remove(piece);
    for (const drop of this.drops) drop.alive = false;
    this.newest = null;
  }

  /** The water stopped leaving the hand: what comes later is another thread. */
  cut(): void {
    this.newest = null;
  }

  /** One more piece of the thread that is leaving the hand. */
  addToThread(x: number, y: number, vx: number, vy: number, room: number): Piece {
    const { newest } = this;
    const piece = this.add(x, y, vx, vy, room);
    // The oldest one of all makes room for it, and it could be that one.
    if (newest?.alive) {
      piece.ahead = newest;
      newest.behind = piece;
    }
    this.newest = piece;
    return piece;
  }

  /** A drop big enough to melt into others. */
  add(x: number, y: number, vx: number, vy: number, room: number): Piece {
    const piece = this.pieces[this.nextPiece];
    this.nextPiece = (this.nextPiece + 1) % MAX_PIECES;
    this.remove(piece);
    this.swelling += ((Math.PI * 2) / PIECES_PER_SWELLING) * (0.6 + 0.8 * Math.random());
    piece.x = x;
    piece.y = y;
    piece.vx = vx;
    piece.vy = vy;
    piece.room = room;
    piece.swell = Math.sin(this.swelling);
    piece.ageS = 0;
    piece.distanceToLip = 0;
    piece.radius = roundRadius(room);
    piece.alive = true;
    return piece;
  }

  addDrop(x: number, y: number, vx: number, vy: number, radius: number): Drop {
    const drop = this.drops[this.nextDrop];
    this.nextDrop = (this.nextDrop + 1) % MAX_DROPS;
    drop.x = x;
    drop.y = y;
    drop.vx = vx;
    drop.vy = vy;
    drop.radius = radius;
    drop.ageS = 0;
    drop.runs = false;
    drop.alive = true;
    return drop;
  }

  remove(piece: Piece): void {
    piece.alive = false;
    if (piece.ahead) piece.ahead.behind = null;
    if (piece.behind) piece.behind.ahead = null;
    piece.ahead = piece.behind = null;
    if (this.newest === piece) this.newest = null;
  }

  /** `handVx` and `handVy`: what slides over the hand goes with it. */
  step(dt: number, handVx: number, handVy: number): void {
    for (const piece of this.pieces) {
      if (!piece.alive) continue;
      piece.ageS += dt;
      if (piece.distanceToLip > 0) slide(piece, dt, handVx, handVy);
      else {
        piece.vy -= GRAVITY * dt;
        piece.x += piece.vx * dt;
        piece.y += piece.vy * dt;
      }
    }
    for (const piece of this.pieces) if (piece.alive) shape(piece);
    // After all the joints that break have broken: an end does not pull what came apart from it.
    for (const piece of this.pieces) if (piece.alive) this.closeEnd(piece, dt);
    for (const drop of this.drops) {
      if (!drop.alive) continue;
      drop.ageS += dt;
      if (!drop.runs) drop.vy -= GRAVITY * dt;
      drop.x += drop.vx * dt;
      drop.y += drop.vy * dt;
    }
  }

  /** The end of a thread is thicker than the rest, and goes back to it. */
  private closeEnd(piece: Piece, dt: number): void {
    const { ahead, behind } = piece;
    if (ahead && behind) return;
    piece.radius = Math.max(piece.radius, Math.min(FATTEST, ROUND_END * roundRadius(piece.room)));
    // While it is still joined to the hand it is not an end.
    if (behind && piece.ageS > 0.12) this.roundUp(piece, behind, dt);
    else if (ahead && piece !== this.newest) this.roundUp(piece, ahead, dt);
  }

  private roundUp(end: Piece, next: Piece, dt: number): void {
    const total = end.room + next.room;
    const distance = Math.hypot(next.x - end.x, next.y - end.y);
    if (distance < 0.6 * Math.max(end.radius, next.radius, roundRadius(end.room))) {
      next.x += ((end.x - next.x) * end.room) / total;
      next.y += ((end.y - next.y) * end.room) / total;
      next.vx += ((end.vx - next.vx) * end.room) / total;
      next.vy += ((end.vy - next.vy) * end.room) / total;
      next.room = total;
      next.swell = Math.max(next.swell, end.swell);
      this.remove(end);
      return;
    }
    const pull = (ROUNDS_UP * dt) / distance;
    const dx = next.x - end.x;
    const dy = next.y - end.y;
    end.vx += (dx * pull * next.room) / total;
    end.vy += (dy * pull * next.room) / total;
    next.vx -= (dx * pull * end.room) / total;
    next.vy -= (dy * pull * end.room) / total;
  }
}

/** How thick it is, and whether it is still joined to the one that left before. */
function shape(piece: Piece): void {
  const { ahead, behind } = piece;
  if (!ahead && !behind) {
    piece.radius = roundRadius(piece.room);
    return;
  }
  const toAhead = ahead ? Math.hypot(ahead.x - piece.x, ahead.y - piece.y) : 0;
  const toBehind = behind ? Math.hypot(behind.x - piece.x, behind.y - piece.y) : 0;
  const length = ahead && behind ? (toAhead + toBehind) / 2 : toAhead + toBehind;
  const even = Math.sqrt(piece.room / (Math.PI * Math.max(length, 1e-3)));
  const ripple = RIPPLE * Math.exp(piece.ageS * RIPPLE_RATE * (RIPPLE_RADIUS / Math.max(0.06, even)));
  const swollen = Math.max(0, 1 + piece.swell * Math.min(1.4, ripple));
  piece.radius = Math.min(FATTEST, even * Math.sqrt(swollen));
  if (ahead && (piece.radius < THINNEST || toAhead > LONGEST_JOINT)) {
    ahead.behind = null;
    piece.ahead = null;
  }
}

/** Over the hand, down its slope, until the hand ends. */
function slide(piece: Piece, dt: number, handVx: number, handVy: number): void {
  piece.slideSpeed += GRAVITY * piece.slope * dt;
  const advance = Math.max(0.5, piece.slideSpeed) * dt;
  piece.distanceToLip -= advance;
  piece.x += piece.slideX * advance + handVx * dt;
  piece.y += piece.slideY * advance + handVy * dt;
  piece.vx = piece.slideX * piece.slideSpeed + handVx;
  piece.vy = piece.slideY * piece.slideSpeed + handVy;
}

export function roundRadius(room: number): number {
  return Math.cbrt((3 * room) / (4 * Math.PI));
}

function newPiece(): Piece {
  return {
    x: 0, y: 0, vx: 0, vy: 0, room: 0, swell: 0, ageS: 0, radius: 0, distanceToLip: 0, slideX: 0, slideY: 0,
    slideSpeed: 0, slope: 0, alive: false, ahead: null, behind: null,
  };
}

function newDrop(): Drop {
  return { x: 0, y: 0, vx: 0, vy: 0, radius: 0, ageS: 0, runs: false, alive: false };
}
