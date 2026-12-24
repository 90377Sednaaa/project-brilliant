import type { AnalyzedMove, Color, GameReviewSummary, ImportedGame } from '@project-brilliant/chess-core';

export type PhaseKey = 'opening' | 'middlegame' | 'endgame';

export interface PhaseAccuracyRow {
  white: Record<PhaseKey, number | null>;
  black: Record<PhaseKey, number | null>;
}

function nonKingPieceCount(fen: string): number {
  const placement = fen.split(' ')[0] ?? '';
  let count = 0;
  for (const ch of placement) {
    if (/[prnbqPRNBQ]/.test(ch)) count += 1;
  }
  return count;
}

/**
 * Splits a reviewed game into opening / middlegame / endgame and averages each
 * player's per-move accuracy inside each phase.
 *
 * - Opening: through the last book move, but at least the first 10 full moves (20 plies).
 * - Endgame: from the first position with 10 or fewer non-king pieces.
 * - Middlegame: everything between.
 */
export function computePhaseAccuracy(game: ImportedGame, review: GameReviewSummary): PhaseAccuracyRow {
  const moves = review.moves;
  const total = moves.length;
  if (total === 0) {
    return {
      white: { opening: null, middlegame: null, endgame: null },
      black: { opening: null, middlegame: null, endgame: null },
    };
  }

  let lastBookPly = 0;
  for (const m of moves) {
    if (m.classification === 'book') lastBookPly = Math.max(lastBookPly, m.ply);
  }
  const openingEnd = Math.min(total, Math.max(20, lastBookPly));

  let endgameStart = total + 1;
  for (const gm of game.moves) {
    if (gm.ply <= openingEnd) continue;
    if (nonKingPieceCount(gm.fenAfter) <= 10) {
      endgameStart = gm.ply;
      break;
    }
  }

  const buckets: Record<Color, Record<PhaseKey, number[]>> = {
    white: { opening: [], middlegame: [], endgame: [] },
    black: { opening: [], middlegame: [], endgame: [] },
  };

  for (const m of moves) {
    if (m.classification === 'book') continue;
    const phase: PhaseKey =
      m.ply <= openingEnd ? 'opening' : endgameStart <= total && m.ply >= endgameStart ? 'endgame' : 'middlegame';
    buckets[m.color][phase].push(m.moveAccuracy);
  }

  const avg = (arr: number[]): number | null => {
    if (arr.length === 0) return null;
    const sum = arr.reduce((a, b) => a + b, 0);
    return Math.round((sum / arr.length) * 10) / 10;
  };

  return {
    white: {
      opening: avg(buckets.white.opening),
      middlegame: avg(buckets.white.middlegame),
      endgame: avg(buckets.white.endgame),
    },
    black: {
      opening: avg(buckets.black.opening),
      middlegame: avg(buckets.black.middlegame),
      endgame: avg(buckets.black.endgame),
    },
  };
}

/** Ordered key moments for guided review (falls back to notable mistakes when none flagged). */
export function getKeyMoments(review: GameReviewSummary): AnalyzedMove[] {
  const byPly = new Map(review.moves.map((m) => [m.ply, m]));
  const ordered: AnalyzedMove[] = [];
  for (const ply of review.keyMomentPlies) {
    const m = byPly.get(ply);
    if (m) ordered.push(m);
  }
  if (ordered.length > 0) return ordered;
  return review.moves
    .filter(
      (m) =>
        m.classification === 'blunder' ||
        m.classification === 'mistake' ||
        m.classification === 'miss' ||
        m.classification === 'brilliant' ||
        m.classification === 'great'
    )
    .slice(0, 8);
}

export function isRetryableClassification(c: AnalyzedMove['classification']): boolean {
  return c === 'inaccuracy' || c === 'mistake' || c === 'miss' || c === 'blunder';
}
