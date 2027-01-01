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

export interface PhaseGradeMeta {
  moveCount: number;
  bookOnly: boolean;
  hasDubiousBook: boolean;
  blunders: number;
  mistakes: number;
  brilliants: number;
}

export interface PhaseDetail extends PhaseGradeMeta {
  accuracy: number | null;
  grade: MoveClassification | null;
}

export interface PhaseBoundaries {
  /** Last ply belonging to the Opening (0 when the game starts directly in middlegame/endgame). */
  openingEnd: number;
  /** First ply belonging to the Endgame (null when the game finishes before an endgame is reached). */
  endgameStart: number | null;
}

export interface PhaseAccuracyRow {
  white: Record<PhaseKey, number | null>;
  black: Record<PhaseKey, number | null>;
  details: Record<Color, Record<PhaseKey, PhaseDetail>>;
  boundaries: PhaseBoundaries;
}

/** Counts major and minor pieces (Q, R, B, N); excludes pawns and kings. */
export function majorMinorPieceCount(fen: string): number {
  const placement = fen.split(' ')[0] ?? '';
  let count = 0;
  for (const ch of placement) {
    if (ch === 'q' || ch === 'Q' || ch === 'r' || ch === 'R' || ch === 'b' || ch === 'B' || ch === 'n' || ch === 'N') {
      count += 1;
    }
  }
  return count;
}

/**
 * Standard Stockfish / tapered-evaluation phase material score (max 24 at start):
 * Knight = 1, Bishop = 1, Rook = 2, Queen = 4.
 */
export function computeTaperedPhase(fen: string): number {
  const placement = fen.split(' ')[0] ?? '';
  let phase = 0;
  for (const ch of placement) {
    switch (ch) {
      case 'n':
      case 'N':
      case 'b':
      case 'B':
        phase += 1;
        break;
      case 'r':
      case 'R':
        phase += 2;
        break;
      case 'q':
      case 'Q':
        phase += 4;
        break;
      default:
        break;
    }
  }
  return phase;
}

function countOwnPiecesOnRank(rankStr: string, color: Color): number {
  let count = 0;
  for (const ch of rankStr) {
    if (color === 'white') {
      if (ch === 'P' || ch === 'R' || ch === 'N' || ch === 'B' || ch === 'Q' || ch === 'K') count += 1;
    } else if (ch === 'p' || ch === 'r' || ch === 'n' || ch === 'b' || ch === 'q' || ch === 'k') {
      count += 1;
    }
  }
  return count;
}

/**
 * Lichess Divider criterion: fewer than 4 of a side's OWN pieces (including king)
 * remaining on their home back rank (rank 1 for White, rank 8 for Black).
 */
export function isBackrankSparse(fen: string): boolean {
  const ranks = (fen.split(' ')[0] ?? '').split('/');
  if (ranks.length !== 8) return false;
  // ranks[0] = rank 8 (Black home rank), ranks[7] = rank 1 (White home rank)
  return countOwnPiecesOnRank(ranks[0] ?? '', 'black') < 4 || countOwnPiecesOnRank(ranks[7] ?? '', 'white') < 4;
}

/** Lichess Divider 2x2 region mixedness score; > 150 indicates interlocked middlegame play. */
function mixednessScore(y: number, white: number, black: number): number {
  if (white === 0 && black === 0) return 0;
  if (white === 1 && black === 0) return 1 + (8 - y);
  if (white === 2 && black === 0) return y > 2 ? 2 + (y - 2) : 0;
  if (white === 3 && black === 0) return y > 1 ? 3 + (y - 1) : 0;
  if (white === 4 && black === 0) return y > 1 ? 3 + (y - 1) : 0;
  if (white === 0 && black === 1) return 1 + y;
  if (white === 1 && black === 1) return 5 + Math.abs(3 - y);
  if (white === 2 && black === 1) return 4 + y;
  if (white === 3 && black === 1) return 5 + y;
  if (white === 0 && black === 2) return y < 6 ? 2 + (6 - y) : 0;
  if (white === 1 && black === 2) return 4 + (6 - y);
  if (white === 2 && black === 2) return 7;
  if (white === 0 && black === 3) return y < 7 ? 3 + (7 - y) : 0;
  if (white === 1 && black === 3) return 5 + (6 - y);
  if (white === 0 && black === 4) return y < 7 ? 3 + (7 - y) : 0;
  return 0;
}

/**
 * Computes Lichess Divider board mixedness across all 2x2 squares on ranks 2–7.
 * Detects closed middlegames where pieces/pawns interlock without early trades or back-rank clearing.
 */
export function computeBoardMixedness(fen: string): number {
  const ranks = (fen.split(' ')[0] ?? '').split('/');
  if (ranks.length !== 8) return 0;

  // Build 8x8 grid: grid[y][x] where y = 0 is rank 1 (White side), y = 7 is rank 8 (Black side)
  const grid: Array<Array<'w' | 'b' | null>> = Array.from({ length: 8 }, () =>
    new Array<'w' | 'b' | null>(8).fill(null)
  );
  for (let r = 0; r < 8; r++) {
    const y = 7 - r;
    const rowStr = ranks[r] ?? '';
    let x = 0;
    for (const ch of rowStr) {
      if (ch >= '1' && ch <= '8') {
        x += Number(ch);
      } else if (x < 8) {
        if (ch >= 'A' && ch <= 'Z') grid[y]![x] = 'w';
        else if (ch >= 'a' && ch <= 'z') grid[y]![x] = 'b';
        x += 1;
      }
    }
  }

  let total = 0;
  // Lichess Divider slides 2x2 windows for 1-indexed y in 1..7 (covering rank y and rank y+1) and x in 0..6
  for (let y = 1; y <= 7; y++) {
    for (let x = 0; x <= 6; x++) {
      let w = 0;
      let b = 0;
      for (let dy = 0; dy <= 1; dy++) {
        for (let dx = 0; dx <= 1; dx++) {
          const cell = grid[y - 1 + dy]?.[x + dx];
          if (cell === 'w') w += 1;
          else if (cell === 'b') b += 1;
        }
      }
      total += mixednessScore(y, w, b);
    }
  }
  return total;
}

/**
 * Returns true when a FEN has reached an Endgame by tapered material phase:
 * `taperedPhase <= 10` (e.g. queenless R+R+B vs R+R+N, Q+B vs Q+N, R+B+N vs R+B+N)
 * OR `majorMinorPieceCount <= 4` (e.g. Q+R vs Q+R or fewer).
 * Keeps heavy queen middlegames like Q+R+B vs Q+R+B (phase 14, 6 pieces) in Middlegame.
 */
export function isEndgamePosition(fen: string): boolean {
  return computeTaperedPhase(fen) <= 10 || majorMinorPieceCount(fen) <= 4;
}

/** Returns true when a position has clearly left the Opening into Middlegame (or Endgame). */
export function isMiddlegamePosition(fen: string): boolean {
  return (
    isEndgamePosition(fen) ||
    majorMinorPieceCount(fen) <= 10 ||
    isBackrankSparse(fen) ||
    computeBoardMixedness(fen) > 150
  );
}

const GRADE_RANK: Record<MoveClassification, number> = {
  brilliant: 8,
  great: 7,
  best: 6,
  excellent: 5,
  good: 4,
  tricky: 4,
  book: 4,
  inaccuracy: 3,
  miss: 2,
  mistake: 2,
  blunder: 1,
};

function capPhaseGrade(
  grade: MoveClassification,
  maxAllowed: MoveClassification
): MoveClassification {
  return GRADE_RANK[grade] > GRADE_RANK[maxAllowed] ? maxAllowed : grade;
}

/**
 * Maps a phase accuracy [0..100] (plus optional phase context) to a hardened
 * classification tier badge for the summary card:
 * - Pure non-dubious book openings receive `'book'` instead of falsely earning `'brilliant'`.
 * - Phases containing blunders are capped so a blundered phase cannot earn top badges.
 * - `'brilliant'` requires >= 96% accuracy with zero blunders/mistakes and either a brilliant
 *   move in the phase or at least 4 clean non-book moves.
 */
export function classifyPhaseGrade(
  accuracy: number | null,
  meta?: PhaseGradeMeta
): MoveClassification | null {
  if (accuracy === null || !Number.isFinite(accuracy)) return null;
  if (meta?.bookOnly && !meta.hasDubiousBook) return 'book';

  let grade: MoveClassification;
  if (accuracy >= 96) {
    const earnedBrilliant =
      !meta ||
      (meta.blunders === 0 &&
        meta.mistakes === 0 &&
        (meta.brilliants > 0 || meta.moveCount >= 4));
    grade = earnedBrilliant ? 'brilliant' : meta.moveCount >= 2 ? 'great' : 'best';
  } else if (accuracy >= 92) {
    grade = !meta || (meta.blunders === 0 && meta.mistakes === 0) ? 'great' : 'best';
  } else if (accuracy >= 86) {
    grade = 'best';
  } else if (accuracy >= 78) {
    grade = 'excellent';
  } else if (accuracy >= 68) {
    grade = 'good';
  } else if (accuracy >= 56) {
    grade = 'inaccuracy';
  } else if (accuracy >= 42) {
    grade = 'mistake';
  } else {
    grade = 'blunder';
  }

  if (meta) {
    if (meta.blunders >= 2) {
      grade = capPhaseGrade(grade, 'mistake');
    } else if (meta.blunders === 1) {
      grade = capPhaseGrade(grade, 'good');
    }
  }

  return grade;
}

/**
 * Computes monotonic Opening / Middlegame / Endgame ply boundaries for a reviewed game.
 * - Handles custom middlegame/endgame starting FENs cleanly.
 * - Anchors Opening at `lastBookPly` with a closed-game ply ceiling so closed openings
 *   without trades cannot swallow an entire 40-move game into Opening.
 * - Starts Endgame at `gm.ply + 1` (the first move actually played IN the endgame, not the
 *   middlegame trade that caused the transition).
 */
export function detectGamePhaseBoundaries(
  game: ImportedGame,
  review: GameReviewSummary
): PhaseBoundaries {
  const total = Math.min(game.moves.length, review.moves.length) || review.moves.length;
  if (total === 0) return { openingEnd: 0, endgameStart: null };

  // 1. Custom non-standard starting FEN checks
  if (isEndgamePosition(game.initialFen)) {
    return { openingEnd: 0, endgameStart: 1 };
  }

  let lastBookPly = 0;
  for (const m of review.moves) {
    if (m.classification === 'book') lastBookPly = Math.max(lastBookPly, m.ply);
  }

  let openingEnd = 0;
  if (lastBookPly === 0 && isMiddlegamePosition(game.initialFen)) {
    openingEnd = 0;
  } else {
    openingEnd = lastBookPly;
    // Closed-game ceiling: out-of-book openings cannot extend past move 15 (ply 30),
    // or move 12 (ply 24) once at least 2 major/minor pieces have been exchanged.
    const hardCeiling = Math.max(lastBookPly, 30);
    const softCeiling = Math.max(lastBookPly, 24);

    for (const gm of game.moves) {
      if (gm.ply > total) break;
      if (gm.ply <= lastBookPly) continue;
      const piecesLeft = majorMinorPieceCount(gm.fenAfter);
      if (
        isMiddlegamePosition(gm.fenAfter) ||
        gm.ply > hardCeiling ||
        (gm.ply > softCeiling && piecesLeft <= 12)
      ) {
        openingEnd = Math.max(lastBookPly, gm.ply - 1);
        break;
      }
      openingEnd = gm.ply;
    }
    openingEnd = Math.min(total, openingEnd);
  }

  // 2. Endgame boundary: if already endgame right as opening ends, start on next ply;
  // otherwise transition on the ply AFTER the trade/capture that reduces into an endgame.
  let endgameStart: number | null = null;
  const fenAtOpeningEnd =
    openingEnd > 0 ? game.moves[openingEnd - 1]?.fenAfter : game.initialFen;

  if (fenAtOpeningEnd && isEndgamePosition(fenAtOpeningEnd)) {
    if (openingEnd + 1 <= total) {
      endgameStart = openingEnd + 1;
    }
  } else {
    for (const gm of game.moves) {
      if (gm.ply > total) break;
      if (gm.ply <= openingEnd) continue;
      if (isEndgamePosition(gm.fenAfter)) {
        if (gm.ply + 1 <= total) {
          endgameStart = gm.ply + 1;
        }
        break;
      }
    }
  }

  return { openingEnd, endgameStart };
}

function emptyPhaseDetail(): PhaseDetail {
  return {
    accuracy: null,
    grade: null,
    moveCount: 0,
    bookOnly: false,
    hasDubiousBook: false,
    blunders: 0,
    mistakes: 0,
    brilliants: 0,
  };
}

/**
 * Splits a reviewed game into Opening / Middlegame / Endgame using hardened monotonic
 * phase detection (tapered material phase, home-color backrank sparsity, Lichess board
 * mixedness, closed-game opening ceiling, and custom FEN support).
 *
 * Scores each phase via `aggregatePlayerAccuracy` so phase scores stay consistent with
 * the game-level volatility-weighted accuracy formula, while dubious book moves remain
 * scored and pure book openings grade honestly as `'book'`.
 */
export function computePhaseAccuracy(game: ImportedGame, review: GameReviewSummary): PhaseAccuracyRow {
  const moves = review.moves;
  const total = moves.length;
  if (total === 0) {
    return {
      white: { opening: null, middlegame: null, endgame: null },
      black: { opening: null, middlegame: null, endgame: null },
      details: {
        white: { opening: emptyPhaseDetail(), middlegame: emptyPhaseDetail(), endgame: emptyPhaseDetail() },
        black: { opening: emptyPhaseDetail(), middlegame: emptyPhaseDetail(), endgame: emptyPhaseDetail() },
      },
      boundaries: { openingEnd: 0, endgameStart: null },
    };
  }

  const boundaries = detectGamePhaseBoundaries(game, review);
  const { openingEnd, endgameStart } = boundaries;

  interface PhaseBucket {
    entries: PlayerAccuracyEntry[];
    bookEntries: PlayerAccuracyEntry[];
    hasDubiousBook: boolean;
    blunders: number;
    mistakes: number;
    brilliants: number;
  }

  const makeBucket = (): PhaseBucket => ({
    entries: [],
    bookEntries: [],
    hasDubiousBook: false,
    blunders: 0,
    mistakes: 0,
    brilliants: 0,
  });

  const buckets: Record<Color, Record<PhaseKey, PhaseBucket>> = {
    white: { opening: makeBucket(), middlegame: makeBucket(), endgame: makeBucket() },
    black: { opening: makeBucket(), middlegame: makeBucket(), endgame: makeBucket() },
  };

  for (const m of moves) {
    const phase: PhaseKey =
      m.ply <= openingEnd
        ? 'opening'
        : endgameStart !== null && m.ply >= endgameStart
          ? 'endgame'
          : 'middlegame';

    const bucket = buckets[m.color][phase];
    const isCleanBook = m.classification === 'book' && !m.isDubiousBook;
    const entry: PlayerAccuracyEntry = {
      accuracy: m.moveAccuracy,
      winProbBeforeWhite: m.winProbBefore,
      winProbAfterWhite: m.winProbAfter,
      isBook: m.classification === 'book',
    };

    if (m.isDubiousBook) bucket.hasDubiousBook = true;

    if (isCleanBook) {
      if (phase === 'opening') bucket.bookEntries.push(entry);
      continue;
    }

    bucket.entries.push(entry);
    if (m.classification === 'blunder') bucket.blunders += 1;
    else if (m.classification === 'mistake' || m.classification === 'miss') bucket.mistakes += 1;
    else if (m.classification === 'brilliant') bucket.brilliants += 1;
  }

  const buildDetail = (color: Color, phase: PhaseKey): PhaseDetail => {
    const b = buckets[color][phase];
    if (b.entries.length > 0) {
      const accuracy = aggregatePlayerAccuracy(b.entries, { totalPlies: total });
      const meta: PhaseGradeMeta = {
        moveCount: b.entries.length,
        bookOnly: false,
        hasDubiousBook: b.hasDubiousBook,
        blunders: b.blunders,
        mistakes: b.mistakes,
        brilliants: b.brilliants,
      };
      return { ...meta, accuracy, grade: classifyPhaseGrade(accuracy, meta) };
    }
    if (phase === 'opening' && b.bookEntries.length > 0) {
      const accuracy = aggregatePlayerAccuracy(b.bookEntries, { totalPlies: total });
      const meta: PhaseGradeMeta = {
        moveCount: b.bookEntries.length,
        bookOnly: true,
        hasDubiousBook: b.hasDubiousBook,
        blunders: 0,
        mistakes: 0,
        brilliants: 0,
      };
      return { ...meta, accuracy, grade: classifyPhaseGrade(accuracy, meta) };
    }
    return emptyPhaseDetail();
  };

  const whiteDetails: Record<PhaseKey, PhaseDetail> = {
    opening: buildDetail('white', 'opening'),
    middlegame: buildDetail('white', 'middlegame'),
    endgame: buildDetail('white', 'endgame'),
  };
  const blackDetails: Record<PhaseKey, PhaseDetail> = {
    opening: buildDetail('black', 'opening'),
    middlegame: buildDetail('black', 'middlegame'),
    endgame: buildDetail('black', 'endgame'),
  };

  return {
    white: {
      opening: whiteDetails.opening.accuracy,
      middlegame: whiteDetails.middlegame.accuracy,
      endgame: whiteDetails.endgame.accuracy,
    },
    black: {
      opening: blackDetails.opening.accuracy,
      middlegame: blackDetails.middlegame.accuracy,
      endgame: blackDetails.endgame.accuracy,
    },
    details: { white: whiteDetails, black: blackDetails },
    boundaries,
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
        m.classification === 'great' ||
        m.classification === 'tricky'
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
