import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { makeUci } from 'chessops/util';
import {
  getOpeningIndex,
  matchOpening,
  normalizeFenToEpd,
  type OpeningIndex,
} from './openings.js';
import type { OpeningMatch } from './types.js';

export type ExplorerDatabase = 'masters' | 'lichess' | 'eco';

export interface ExplorerMoveStat {
  uci: string;
  san: string;
  white: number;
  draws: number;
  black: number;
  total: number;
  averageRating?: number;
  opening?: { eco: string; name: string };
  variationsCount?: number;
}

export interface ExplorerTopGame {
  id: string;
  white: { name: string; rating?: number };
  black: { name: string; rating?: number };
  winner: 'white' | 'black' | null;
  year?: number;
  month?: string;
}

export interface ExplorerResponse {
  white: number;
  draws: number;
  black: number;
  opening: { eco: string; name: string } | null;
  moves: ExplorerMoveStat[];
  topGames: ExplorerTopGame[];
}

function normalizeCastlingUci(rawUci: string): string {
  const map: Record<string, string> = {
    e1h1: 'e1g1',
    e1a1: 'e1c1',
    e8h8: 'e8g8',
    e8a8: 'e8c8',
  };
  const base = rawUci.slice(0, 4);
  return map[base] ? `${map[base]}${rawUci.slice(4)}` : rawUci;
}

function findDescendantOpening(
  index: OpeningIndex,
  epd: string,
  maxDepth = 8
): { eco: string; name: string } | undefined {
  let currentEpd = epd;
  const visited = new Set<string>();

  for (let d = 0; d < maxDepth; d++) {
    const direct = index.byEpd.get(currentEpd);
    if (direct) return { eco: direct.eco, name: direct.name };
    if (visited.has(currentEpd)) break;
    visited.add(currentEpd);

    const edges = index.continuations.get(currentEpd);
    if (!edges || edges.size === 0) break;

    let bestEdge: { nextEpd: string; variationsCount: number } | undefined;
    for (const edge of edges.values()) {
      if (!bestEdge || edge.variationsCount > bestEdge.variationsCount) {
        bestEdge = edge;
      }
    }
    if (!bestEdge) break;
    currentEpd = bestEdge.nextEpd;
  }

  return undefined;
}

/**
 * Looks up the current position in the transposition-aware offline CC0 ECO EPD index
 * and returns the deepest named opening plus all known book continuations sorted by frequency.
 */
export function getOfflineOpeningContinuations(
  sanMoves: readonly string[],
  currentFen: string
): { opening: OpeningMatch | null; moves: ExplorerMoveStat[] } {
  const index = getOpeningIndex();
  const currentEpd = normalizeFenToEpd(currentFen);

  const directHit = index.byEpd.get(currentEpd);
  const bestOpening: OpeningMatch | null = directHit
    ? { eco: directHit.eco, name: directHit.name, ply: sanMoves.length }
    : matchOpening([...sanMoves]);

  const edges = index.continuations.get(currentEpd);
  if (!edges || edges.size === 0) {
    return { opening: bestOpening, moves: [] };
  }

  const setupRes = parseFen(currentFen);
  const posRes = setupRes.isOk ? Chess.fromSetup(setupRes.value) : null;
  const pos = posRes && posRes.isOk ? posRes.value : null;

  const continuations: ExplorerMoveStat[] = [];
  for (const edge of edges.values()) {
    let uci = '';
    if (pos) {
      const move = parseSan(pos, edge.san);
      if (move && pos.isLegal(move)) {
        uci = normalizeCastlingUci(makeUci(move));
      } else {
        continue;
      }
    }
    const directNext = index.byEpd.get(edge.nextEpd);
    const labelOpening = directNext
      ? { eco: directNext.eco, name: directNext.name }
      : findDescendantOpening(index, edge.nextEpd);

    continuations.push({
      uci,
      san: edge.san,
      white: 0,
      draws: 0,
      black: 0,
      total: edge.variationsCount,
      variationsCount: edge.variationsCount,
      opening: labelOpening,
    });
  }

  continuations.sort(
    (a, b) => (b.variationsCount ?? 0) - (a.variationsCount ?? 0) || a.san.localeCompare(b.san)
  );
  return { opening: bestOpening, moves: continuations };
}
