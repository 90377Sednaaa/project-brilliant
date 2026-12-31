import {
  aggregatePlayerAccuracy,
  formatSanReadable,
  type AnalyzedMove,
  type Color,
  type GameReviewSummary,
  type ImportedGame,
  type MoveClassification,
  type PlayerAccuracyEntry,
} from '@project-brilliant/chess-core';

export type PhaseKey = 'opening' | 'middlegame' | 'endgame';

export interface PhaseAccuracyRow {
  white: Record<PhaseKey, number | null>;
  black: Record<PhaseKey, number | null>;
}

/** Counts major and minor pieces (Q, R, B, N); excludes pawns and kings. */
export function majorMinorPieceCount(fen: string): number {
  const placement = fen.split(' ')[0] ?? '';
  let count = 0;
  for (const ch of placement) {
    if (/[rnbqRNBQ]/.test(ch)) count += 1;
  }
  return count;
}

function countRankPieces(rankStr: string): number {
  let count = 0;
  for (const ch of rankStr) {
    if (/[prnbqkPRNBQK]/.test(ch)) count += 1;
  }
  return count;
}

/** Lichess Divider criterion: fewer than 4 pieces (including king) on rank 1 or rank 8. */
export function isBackrankSparse(fen: string): boolean {
  const ranks = (fen.split(' ')[0] ?? '').split('/');
  if (ranks.length !== 8) return false;
  return countRankPieces(ranks[0] ?? '') < 4 || countRankPieces(ranks[7] ?? '') < 4;
}

/** Maps a phase accuracy [0..100] to a move-classification tier badge for the summary card. */
export function classifyPhaseGrade(accuracy: number | null): MoveClassification | null {
  if (accuracy === null || !Number.isFinite(accuracy)) return null;
  if (accuracy >= 95) return 'brilliant';
  if (accuracy >= 90) return 'best';
  if (accuracy >= 82) return 'excellent';
  if (accuracy >= 72) return 'good';
  if (accuracy >= 58) return 'inaccuracy';
  if (accuracy >= 42) return 'mistake';
  return 'blunder';
}

/**
 * Splits a reviewed game into opening / middlegame / endgame using monotonic
 * Lichess Divider rules (major/minor count excluding pawns & kings + backrank
 * sparsity), anchored at `lastBookPly` with no 20-ply floor.
 *
 * Scores each phase via `aggregatePlayerAccuracy` so phase scores match the
 * game-level volatility-weighted accuracy formula, with a book fallback when
 * the opening consists exclusively of book moves.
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

  let openingEnd = lastBookPly;
  for (const gm of game.moves) {
    if (gm.ply <= lastBookPly) continue;
    if (majorMinorPieceCount(gm.fenAfter) <= 10 || isBackrankSparse(gm.fenAfter)) {
      openingEnd = Math.max(lastBookPly, gm.ply - 1);
      break;
    }
    openingEnd = gm.ply;
  }
  openingEnd = Math.min(total, openingEnd);

  let endgameStart = total + 1;
  for (const gm of game.moves) {
    if (gm.ply <= openingEnd) continue;
    if (majorMinorPieceCount(gm.fenAfter) <= 6) {
      endgameStart = gm.ply;
      break;
    }
  }

  const buckets: Record<Color, Record<PhaseKey, PlayerAccuracyEntry[]>> = {
    white: { opening: [], middlegame: [], endgame: [] },
    black: { opening: [], middlegame: [], endgame: [] },
  };
  const openingBookBuckets: Record<Color, PlayerAccuracyEntry[]> = { white: [], black: [] };

  for (const m of moves) {
    const phase: PhaseKey =
      m.ply <= openingEnd
        ? 'opening'
        : endgameStart <= total && m.ply >= endgameStart
          ? 'endgame'
          : 'middlegame';

    const entry: PlayerAccuracyEntry = {
      accuracy: m.moveAccuracy,
      winProbBeforeWhite: m.winProbBefore,
      isBook: m.classification === 'book',
    };

    if (m.classification === 'book') {
      if (phase === 'opening') openingBookBuckets[m.color].push(entry);
      continue;
    }
    buckets[m.color][phase].push(entry);
  }

  const scorePhase = (color: Color, phase: PhaseKey): number | null => {
    const arr = buckets[color][phase];
    if (arr.length > 0) return aggregatePlayerAccuracy(arr, { totalPlies: total });
    if (phase === 'opening' && openingBookBuckets[color].length > 0) {
      return aggregatePlayerAccuracy(openingBookBuckets[color], { totalPlies: total });
    }
    return null;
  };

  return {
    white: {
      opening: scorePhase('white', 'opening'),
      middlegame: scorePhase('white', 'middlegame'),
      endgame: scorePhase('white', 'endgame'),
    },
    black: {
      opening: scorePhase('black', 'opening'),
      middlegame: scorePhase('black', 'middlegame'),
      endgame: scorePhase('black', 'endgame'),
    },
  };
}

/** Ordered key moments for guided review (falls back to top 8 notable moves by winProbLoss). */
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
    .sort((a, b) => b.winProbLoss - a.winProbLoss)
    .slice(0, 8)
    .sort((a, b) => a.ply - b.ply);
}

export function isRetryableClassification(c: AnalyzedMove['classification']): boolean {
  return c === 'inaccuracy' || c === 'mistake' || c === 'miss' || c === 'blunder';
}

export function formatClassificationHeadline(
  san: string,
  classification: MoveClassification
): string {
  const moveLabel = formatSanReadable(san) || san;
  switch (classification) {
    case 'brilliant':
      return `${moveLabel} is brilliant`;
    case 'great':
      return `${moveLabel} is a great move`;
    case 'tricky':
      return `${moveLabel} is tricky`;
    case 'best':
      return `${moveLabel} is the best move`;
    case 'excellent':
      return `${moveLabel} is excellent`;
    case 'good':
      return `${moveLabel} is good`;
    case 'book':
      return `${moveLabel} is a book move`;
    case 'inaccuracy':
      return `${moveLabel} is an inaccuracy`;
    case 'mistake':
      return `${moveLabel} is a mistake`;
    case 'miss':
      return `${moveLabel} is a miss`;
    case 'blunder':
      return `${moveLabel} is a blunder`;
    default:
      return `${moveLabel} was played`;
  }
}
