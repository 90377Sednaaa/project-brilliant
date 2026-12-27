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
  outlinePath: string;
  originPoint: { x: number; y: number };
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

const FIXED_ARROW_COLORS: Record<Exclude<ArrowBrush, 'best' | 'user'>, string> = {
  whatif: '#27c6bb',
  threat: '#e85b52',
  'mod-green': '#81b64c',
  'mod-red': '#eb6150',
  'mod-blue': '#48c1f9',
  'mod-orange': '#ffaa00',
};

/** Clamp and wrap any numeric hue into an integer 0–359. */
export function normalizeArrowHue(hue: number): number {
  if (!Number.isFinite(hue)) return DEFAULT_ARROW_HUE;
  return ((Math.round(hue) % 360) + 360) % 360;
}

/** Flat red used for right-click tile highlights (matches the check tile family). */
export const HIGHLIGHT_RED_HEX = '#e5483d';

export type HighlightColor = 'red' | 'orange' | 'blue' | 'green';

const HIGHLIGHT_COLORS: Record<HighlightColor, string> = {
  red: HIGHLIGHT_RED_HEX,
  orange: '#ffaa00',
  blue: '#48c1f9',
  green: '#81b64c',
};

/** Resolve a square-highlight color key to its flat hex value. */
export function highlightColorForKey(color: HighlightColor): string {
  return HIGHLIGHT_COLORS[color];
}

/** Clamp a highlight opacity to 0.10–0.90, rounded to two decimals. */
export function normalizeHighlightOpacity(opacity: number): number {
  if (!Number.isFinite(opacity)) return DEFAULT_HIGHLIGHT_OPACITY;
  const clamped = Math.min(MAX_HIGHLIGHT_OPACITY, Math.max(MIN_HIGHLIGHT_OPACITY, opacity));
  return Math.round(clamped * 100) / 100;
}

/**
 * Map the user's 0.10–0.90 red-tile intensity slider onto an actual fill alpha of
 * 0.72–1.00. Low alpha red blended over green squares turns muddy brown; keeping
 * alpha at 0.72+ ensures the highlighted tile always reads clearly red.
 */
export function highlightAlphaForOpacity(opacity: number): number {
  const norm = normalizeHighlightOpacity(opacity);
  const t = (norm - MIN_HIGHLIGHT_OPACITY) / (MAX_HIGHLIGHT_OPACITY - MIN_HIGHLIGHT_OPACITY);
  return Math.round((0.72 + t * 0.28) * 100) / 100;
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
  if (brush !== 'best' && brush !== 'user') return FIXED_ARROW_COLORS[brush];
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
  const headHalf = 26;
  const shaftHalf = 11;
  const fmt = (n: number) => n.toFixed(1);

  if (isKnight) {
    // Two-square leg first, then the one-square leg — a crisp, mitered L bend.
    const horizontalFirst = df === 2;
    const elbowX = horizontalFirst ? to.x : from.x;
    const elbowY = horizontalFirst ? from.y : to.y;

    const dx1 = elbowX - from.x;
    const dy1 = elbowY - from.y;
    const len1 = Math.hypot(dx1, dy1) || 1;
    const u1x = dx1 / len1;
    const u1y = dy1 / len1;
    const p1x = -u1y;
    const p1y = u1x;

    const dx2 = to.x - elbowX;
    const dy2 = to.y - elbowY;
    const len2 = Math.hypot(dx2, dy2) || 1;
    const ux = dx2 / len2;
    const uy = dy2 / len2;
    const px = -uy;
    const py = ux;

    const startOffset = 36;
    const startX = from.x + u1x * startOffset;
    const startY = from.y + u1y * startOffset;
    const originPoint = { x: startX, y: startY };

    const tipX = to.x;
    const tipY = to.y;
    const neckX = tipX - ux * headLength;
    const neckY = tipY - uy * headLength;

    const shaftPath = `M ${fmt(startX)} ${fmt(startY)} L ${fmt(elbowX)} ${fmt(elbowY)} L ${fmt(neckX)} ${fmt(neckY)}`;
    const headPath = [
      `M ${fmt(tipX)} ${fmt(tipY)}`,
      `L ${fmt(neckX + px * headHalf)} ${fmt(neckY + py * headHalf)}`,
      `L ${fmt(neckX - px * headHalf)} ${fmt(neckY - py * headHalf)}`,
      'Z',
    ].join(' ');
    // Exact 90-degree miter offset at the elbow: (p1 + p2) * shaftHalf
    const mx = (p1x + px) * shaftHalf;
    const my = (p1y + py) * shaftHalf;
    const outlinePath = [
      `M ${fmt(startX + p1x * shaftHalf)} ${fmt(startY + p1y * shaftHalf)}`,
      `L ${fmt(elbowX + mx)} ${fmt(elbowY + my)}`,
      `L ${fmt(neckX + px * shaftHalf)} ${fmt(neckY + py * shaftHalf)}`,
      `L ${fmt(neckX + px * headHalf)} ${fmt(neckY + py * headHalf)}`,
      `L ${fmt(tipX)} ${fmt(tipY)}`,
      `L ${fmt(neckX - px * headHalf)} ${fmt(neckY - py * headHalf)}`,
      `L ${fmt(neckX - px * shaftHalf)} ${fmt(neckY - py * shaftHalf)}`,
      `L ${fmt(elbowX - mx)} ${fmt(elbowY - my)}`,
      `L ${fmt(startX - p1x * shaftHalf)} ${fmt(startY - p1y * shaftHalf)}`,
      'Z',
    ].join(' ');

    return { brush, shaftPath, headPath, outlinePath, originPoint };
  }

  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len < 30) return null;

  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;

  const startOffset = Math.min(36, Math.max(0, len - headLength - 8));
  const startX = from.x + ux * startOffset;
  const startY = from.y + uy * startOffset;
  const originPoint = { x: startX, y: startY };

  const tipX = to.x;
  const tipY = to.y;
  const neckX = tipX - ux * headLength;
  const neckY = tipY - uy * headLength;

  const shaftPath = `M ${fmt(startX)} ${fmt(startY)} L ${fmt(neckX)} ${fmt(neckY)}`;
  const headPath = [
    `M ${fmt(tipX)} ${fmt(tipY)}`,
    `L ${fmt(neckX + px * headHalf)} ${fmt(neckY + py * headHalf)}`,
    `L ${fmt(neckX - px * headHalf)} ${fmt(neckY - py * headHalf)}`,
    'Z',
  ].join(' ');
  const outlinePath = [
    `M ${fmt(startX + px * shaftHalf)} ${fmt(startY + py * shaftHalf)}`,
    `L ${fmt(neckX + px * shaftHalf)} ${fmt(neckY + py * shaftHalf)}`,
    `L ${fmt(neckX + px * headHalf)} ${fmt(neckY + py * headHalf)}`,
    `L ${fmt(tipX)} ${fmt(tipY)}`,
    `L ${fmt(neckX - px * headHalf)} ${fmt(neckY - py * headHalf)}`,
    `L ${fmt(neckX - px * shaftHalf)} ${fmt(neckY - py * shaftHalf)}`,
    `L ${fmt(startX - px * shaftHalf)} ${fmt(startY - py * shaftHalf)}`,
    'Z',
  ].join(' ');

  return { brush, shaftPath, headPath, outlinePath, originPoint };
}
