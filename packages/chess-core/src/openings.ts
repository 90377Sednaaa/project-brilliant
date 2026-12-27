import { Chess } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { ECO_OPENINGS } from './data/eco-openings.js';
import type { OpeningMatch } from './types.js';

export interface EcoEntry {
  eco: string;
  name: string;
  canonicalPly: number;
}

export interface OpeningContinuationEdge {
  san: string;
  nextEpd: string;
  variationsCount: number;
}

export interface OpeningIndex {
  byEpd: Map<string, EcoEntry>;
  /** Transposition-aware continuation edges keyed by normalized 4-field EPD. */
  continuations: Map<string, Map<string, OpeningContinuationEdge>>;
}

let cachedIndex: OpeningIndex | null = null;

export function normalizeSanToken(token: string): string {
  const cleaned = token.trim().replace(/[!?+#]+$/g, '');
  if (cleaned === '0-0') return 'O-O';
  if (cleaned === '0-0-0') return 'O-O-O';
  return cleaned;
}

/**
 * Normalizes any FEN to a canonical 4-field EPD (`board turn castling legal-ep`)
 * so transpositions with identical legal state collide reliably.
 */
export function normalizeFenToEpd(fen: string): string {
  const setupRes = parseFen(fen);
  if (setupRes.isErr) {
    return fen.trim().split(/\s+/).slice(0, 4).join(' ');
  }
  const posRes = Chess.fromSetup(setupRes.value);
  if (posRes.isErr) {
    return makeFen(setupRes.value, { epd: true });
  }
  return makeFen(posRes.value.toSetup(), { epd: true });
}

/**
 * Lazily builds and caches the transposition-aware EPD index over the offline CC0 ECO dataset.
 */
export function getOpeningIndex(): OpeningIndex {
  if (cachedIndex) return cachedIndex;

  const byEpd = new Map<string, EcoEntry>();
  const continuations = new Map<string, Map<string, OpeningContinuationEdge>>();

  for (const [eco, name, movesStr] of ECO_OPENINGS) {
    const pos = Chess.default();
    const tokens = movesStr.split(' ').filter(Boolean);
    let ok = true;

    for (let i = 0; i < tokens.length; i++) {
      const san = normalizeSanToken(tokens[i]!);
      const epdBefore = makeFen(pos.toSetup(), { epd: true });
      const move = parseSan(pos, san);
      if (!move || !pos.isLegal(move)) {
        ok = false;
        break;
      }

      pos.play(move);
      const nextEpd = makeFen(pos.toSetup(), { epd: true });

      let edges = continuations.get(epdBefore);
      if (!edges) {
        edges = new Map<string, OpeningContinuationEdge>();
        continuations.set(epdBefore, edges);
      }
      const existingEdge = edges.get(san);
      if (existingEdge) {
        existingEdge.variationsCount += 1;
      } else {
        edges.set(san, { san, nextEpd, variationsCount: 1 });
      }
    }

    if (!ok) continue;
    const epd = makeFen(pos.toSetup(), { epd: true });
    const existing = byEpd.get(epd);
    if (!existing || tokens.length < existing.canonicalPly) {
      byEpd.set(epd, { eco, name, canonicalPly: tokens.length });
    }
  }

  cachedIndex = { byEpd, continuations };
  return cachedIndex;
}

/**
 * O(1)-per-ply backward scan over game FENs (index 0 = initialFen, index i = fenAfter move i).
 * Recognizes transpositions regardless of move order and has no artificial ply ceiling.
 */
export function matchOpeningByFens(fens: readonly string[]): OpeningMatch | null {
  const { byEpd } = getOpeningIndex();
  for (let i = fens.length - 1; i >= 1; i--) {
    const fen = fens[i];
    if (!fen) continue;
    const hit = byEpd.get(normalizeFenToEpd(fen));
    if (hit) {
      return { eco: hit.eco, name: hit.name, ply: i };
    }
  }
  return null;
}

/**
 * Matches a game's SAN move list against the offline CC0 ECO EPD index and returns
 * the deepest known named opening (transposition-aware).
 */
export function matchOpening(sanMoves: string[]): OpeningMatch | null {
  const pos = Chess.default();
  const fens: string[] = [makeFen(pos.toSetup(), { epd: true })];

  for (let i = 0; i < sanMoves.length; i++) {
    const move = parseSan(pos, normalizeSanToken(sanMoves[i] ?? ''));
    if (!move || !pos.isLegal(move)) break;
    pos.play(move);
    fens.push(makeFen(pos.toSetup(), { epd: true }));
  }

  return matchOpeningByFens(fens);
}

/**
 * Returns the maximum ply considered "book theory" for the given FEN sequence.
 * Removes the artificial 16-ply cap by default so deep mainline theory (up to 36 plies) is recognized.
 */
export function getBookPliesByFens(fens: readonly string[], maxBookPly = Infinity): number {
  const match = matchOpeningByFens(fens);
  if (!match) return 0;
  return Math.min(match.ply, maxBookPly);
}

/**
 * Returns the maximum ply considered "book theory" for the given move list.
 * Removes the artificial 16-ply cap by default (pass `maxBookPly` explicitly to cap).
 */
export function getBookPlies(sanMoves: string[], maxBookPly = Infinity): number {
  const match = matchOpening(sanMoves);
  if (!match) return 0;
  return Math.min(match.ply, maxBookPly);
}
