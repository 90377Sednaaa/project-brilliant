import type { ArrowBrush, Color } from './types.js';

export interface BoardArrowInput {
  orig: string;
  dest: string;
  brush?: ArrowBrush;
}

export interface BoardArrowGeometry {
  brush: ArrowBrush;
  shaftPath: string;
  headPath: string;
}

/**
 * Default hue for the best-move arrow. At 50.6% saturation and 50.8% lightness
 * this produces the original flat green `#79c142`.
 */
export const DEFAULT_ARROW_HUE = 94;

/** Default opacity for right-click red square highlights. */
export const DEFAULT_HIGHLIGHT_OPACITY = 0.42;
export const MIN_HIGHLIGHT_OPACITY = 0.1;
export const MAX_HIGHLIGHT_OPACITY = 0.9;

/** Default opacity for board arrows. */
export const DEFAULT_ARROW_OPACITY = 0.6;
export const MIN_ARROW_OPACITY = 0.2;
export const MAX_ARROW_OPACITY = 1;

const BEST_ARROW_SATURATION = 50.6;
const BEST_ARROW_LIGHTNESS = 50.8;

const FIXED_ARROW_COLORS: Record<Exclude<ArrowBrush, 'best'>, string> = {
  whatif: '#27c6bb',
  threat: '#e85b52',
};

/** Clamp and wrap any numeric hue into an integer 0–359. */
export function normalizeArrowHue(hue: number): number {
  if (!Number.isFinite(hue)) return DEFAULT_ARROW_HUE;
  return ((Math.round(hue) % 360) + 360) % 360;
}

/** Clamp a highlight opacity to 0.10–0.90, rounded to two decimals. */
export function normalizeHighlightOpacity(opacity: number): number {
  if (!Number.isFinite(opacity)) return DEFAULT_HIGHLIGHT_OPACITY;
  const clamped = Math.min(MAX_HIGHLIGHT_OPACITY, Math.max(MIN_HIGHLIGHT_OPACITY, opacity));
  return Math.round(clamped * 100) / 100;
}

/** Clamp an arrow opacity to 0.20–1.00, rounded to two decimals. */
export function normalizeArrowOpacity(opacity: number): number {
  if (!Number.isFinite(opacity)) return DEFAULT_ARROW_OPACITY;
  const clamped = Math.min(MAX_ARROW_OPACITY, Math.max(MIN_ARROW_OPACITY, opacity));
  return Math.round(clamped * 100) / 100;
}

function hueToHex(hue: number, saturation: number, lightness: number): string {
  const h = ((hue % 360) + 360) % 360;
  const s = saturation / 100;
  const l = lightness / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;

  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) {
    [r, g, b] = [c, x, 0];
  } else if (h < 120) {
    [r, g, b] = [x, c, 0];
  } else if (h < 180) {
    [r, g, b] = [0, c, x];
  } else if (h < 240) {
    [r, g, b] = [0, x, c];
  } else if (h < 300) {
    [r, g, b] = [x, 0, c];
  } else {
    [r, g, b] = [c, 0, x];
  }

  const channel = (value: number) =>
    Math.round((value + m) * 255)
      .toString(16)
      .padStart(2, '0');

  return `#${channel(r)}${channel(g)}${channel(b)}`;
}

/**
 * Resolve a board-arrow brush to a flat hex color. The best-move arrow follows
 * the user's hue preference; What-If replies and threats keep their semantic
 * cyan/red colors so branches remain easy to tell apart.
 */
export function arrowColorForHue(hue: number, brush: ArrowBrush = 'best'): string {
  if (brush !== 'best') return FIXED_ARROW_COLORS[brush];
  return hueToHex(normalizeArrowHue(hue), BEST_ARROW_SATURATION, BEST_ARROW_LIGHTNESS);
}

interface SquareCoords {
  file: number;
  rank: number;
  x: number;
  y: number;
}

function sqToCoords(sq: string, orientation: Color): SquareCoords | null {
  const clean = sq.trim().toLowerCase();
  if (clean.length !== 2) return null;
  const file = clean.charCodeAt(0) - 97;
  const rank = Number(clean[1]) - 1;
  if (!Number.isInteger(rank) || file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  const col = orientation === 'white' ? file : 7 - file;
  const row = orientation === 'white' ? 7 - rank : rank;
  return { file, rank, x: (col + 0.5) * 100, y: (row + 0.5) * 100 };
}

/** Center point (in the 800x800 board space) of an algebraic square. */
export function squareToBoardPoint(
  square: string,
  orientation: Color
): { x: number; y: number } | null {
  const coords = sqToCoords(square, orientation);
  return coords ? { x: coords.x, y: coords.y } : null;
}

/**
 * Flat 2D vector arrow geometry inside an 800x800 board.
 * Straight moves use a flat-tailed shaft with miter corners and a clean
 * triangular head. Knight moves travel along the two-square axis first, then
 * bend 90° into a crisp L along the one-square axis. Start and tip sit exactly
 * on square centers so arrows stay locked to the pieces in both board
 * orientations.
 */
export function buildBoardArrowGeometry(
  arrow: BoardArrowInput,
  orientation: Color
): BoardArrowGeometry | null {
  const from = sqToCoords(arrow.orig, orientation);
  const to = sqToCoords(arrow.dest, orientation);
  if (!from || !to || arrow.orig.trim().toLowerCase() === arrow.dest.trim().toLowerCase()) return null;

  const brush = arrow.brush ?? 'best';
  const df = Math.abs(to.file - from.file);
  const dr = Math.abs(to.rank - from.rank);
  const isKnight = (df === 1 && dr === 2) || (df === 2 && dr === 1);

  const headLength = 36;
  const headHalf = 21.5;

  if (isKnight) {
    // Two-square leg first, then the one-square leg — a crisp, mitered L bend.
    const horizontalFirst = df === 2;
    const elbowX = horizontalFirst ? to.x : from.x;
    const elbowY = horizontalFirst ? from.y : to.y;

    const dx2 = to.x - elbowX;
    const dy2 = to.y - elbowY;
    const len2 = Math.hypot(dx2, dy2) || 1;
    const ux = dx2 / len2;
    const uy = dy2 / len2;
    const px = -uy;
    const py = ux;

    const tipX = to.x;
    const tipY = to.y;
    const neckX = tipX - ux * headLength;
    const neckY = tipY - uy * headLength;

    const shaftPath = `M ${from.x.toFixed(1)} ${from.y.toFixed(1)} L ${elbowX.toFixed(1)} ${elbowY.toFixed(1)} L ${neckX.toFixed(1)} ${neckY.toFixed(1)}`;
    const headPath = [
      `M ${tipX.toFixed(1)} ${tipY.toFixed(1)}`,
      `L ${(neckX + px * headHalf).toFixed(1)} ${(neckY + py * headHalf).toFixed(1)}`,
      `L ${(neckX - px * headHalf).toFixed(1)} ${(neckY - py * headHalf).toFixed(1)}`,
      'Z',
    ].join(' ');

    return { brush, shaftPath, headPath };
  }

  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len < 30) return null;

  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;

  const tipX = to.x;
  const tipY = to.y;
  const neckX = tipX - ux * headLength;
  const neckY = tipY - uy * headLength;

  const shaftPath = `M ${from.x.toFixed(1)} ${from.y.toFixed(1)} L ${neckX.toFixed(1)} ${neckY.toFixed(1)}`;
  const headPath = [
    `M ${tipX.toFixed(1)} ${tipY.toFixed(1)}`,
    `L ${(neckX + px * headHalf).toFixed(1)} ${(neckY + py * headHalf).toFixed(1)}`,
    `L ${(neckX - px * headHalf).toFixed(1)} ${(neckY - py * headHalf).toFixed(1)}`,
    'Z',
  ].join(' ');

  return { brush, shaftPath, headPath };
}
