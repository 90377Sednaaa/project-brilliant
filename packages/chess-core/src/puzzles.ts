import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { matchOpening } from './openings.js';
import { applyMoveToFen } from './pgn.js';
import type { Color, ImportedGame, ParsedMove, PromotionPiece } from './types.js';

export type PuzzleTheme =
  | 'mateIn1'
  | 'mateIn2'
  | 'mateIn3'
  | 'fork'
  | 'pin'
  | 'skewer'
  | 'backRankMate'
  | 'smotheredMate'
  | 'discoveredAttack'
  | 'sacrifice'
  | 'promotion'
  | 'endgame'
  | 'deflection';

export const PUZZLE_THEME_LABELS: Record<PuzzleTheme, string> = {
  mateIn1: 'Mate in 1',
  mateIn2: 'Mate in 2',
  mateIn3: 'Mate in 3',
  fork: 'Fork',
  pin: 'Pin',
  skewer: 'Skewer',
  backRankMate: 'Back-Rank Mate',
  smotheredMate: 'Smothered Mate',
  discoveredAttack: 'Discovered Attack',
  sacrifice: 'Sacrifice',
  promotion: 'Promotion',
  endgame: 'Endgame',
  deflection: 'Deflection',
};

export interface ChessPuzzle {
  id: string;
  /** FEN BEFORE `moves[0]` (when `hasSetupMove !== false`), or directly on the solver's turn (`hasSetupMove === false`). */
  fen: string;
  /** Standard Lichess format: `moves[0]` = opponent setup, `moves[1,3,...]` = player solution. When `hasSetupMove === false`, `moves[0,2,...]` = player solution. */
  moves: string[];
  rating: number;
  themes: PuzzleTheme[];
  title: string;
  /** Defaults to true. Set to false for API puzzles (Daily Lichess / Chess.com) where `fen` is already the solver's move. */
  hasSetupMove?: boolean;
  /** Optional last move highlight `[from, to]` when `hasSetupMove === false`. */
  setupLastMove?: [string, string];
  /** Optional source badge label (e.g. 'Lichess Daily', 'Chess.com Daily'). */
  sourceLabel?: string;
}

export type PuzzleMode = 'rated' | 'rush-3m' | 'rush-5m' | 'survival';

export interface PuzzleStats {
  rating: number;
  peakRating: number;
  solvedIds: string[];
  failedIds: string[];
  streak: number;
  bestStreak: number;
  totalSolved: number;
  totalAttempted: number;
  bestRush3m: number;
  bestRush5m: number;
  bestSurvival: number;
}

export interface PuzzleRepository {
  getAll(): readonly ChessPuzzle[];
  getById(id: string): ChessPuzzle | undefined;
  pickNext(playerRating: number, recentIds: readonly string[], theme?: PuzzleTheme): ChessPuzzle;
}

export interface PuzzleMoveValidation {
  correct: boolean;
  normalizedUci: string;
  isAlternateMate?: boolean;
  resultingFen?: string;
  san?: string;
  isCheck?: boolean;
  isCheckmate?: boolean;
  isCapture?: boolean;
  isCastle?: boolean;
}

export const DEFAULT_PUZZLE_STATS: PuzzleStats = {
  rating: 1000,
  peakRating: 1000,
  solvedIds: [],
  failedIds: [],
  streak: 0,
  bestStreak: 0,
  totalSolved: 0,
  totalAttempted: 0,
  bestRush3m: 0,
  bestRush5m: 0,
  bestSurvival: 0,
};

const CASTLING_MAP: Record<string, string> = {
  e1h1: 'e1g1',
  e1a1: 'e1c1',
  e8h8: 'e8g8',
  e8a8: 'e8c8',
};

function normalizeMoveUci(uci: string): string {
  const clean = uci.trim().toLowerCase();
  const base = clean.slice(0, 4);
  return CASTLING_MAP[base] ? `${CASTLING_MAP[base]}${clean.slice(4)}` : clean;
}

/**
 * Updates the player's puzzle Elo rating using a standard logistic expected score.
 * Clamped safely to `[400..3000]`.
 */
export function updatePuzzleElo(
  playerRating: number,
  puzzleRating: number,
  solved: boolean,
  kFactor = 24
): { nextRating: number; delta: number } {
  const safePlayer = Number.isFinite(playerRating) ? playerRating : 1000;
  const safePuzzle = Number.isFinite(puzzleRating) ? puzzleRating : 1000;
  const expected = 1 / (1 + Math.pow(10, (safePuzzle - safePlayer) / 400));
  const actual = solved ? 1 : 0;
  const rawDelta = Math.round(kFactor * (actual - expected));
  const delta = solved ? Math.max(2, rawDelta) : Math.min(-2, rawDelta);
  const nextRating = Math.max(400, Math.min(3000, Math.round(safePlayer + delta)));
  return { nextRating, delta: nextRating - Math.round(safePlayer) };
}

/**
 * Selects the next rated puzzle closest to the player's rating while avoiding recently seen IDs.
 */
export function pickNextRatedPuzzle(
  catalog: readonly ChessPuzzle[],
  playerRating: number,
  recentIds: readonly string[],
  theme?: PuzzleTheme
): ChessPuzzle {
  if (catalog.length === 0) {
    throw new Error('Puzzle catalog is empty.');
  }
  const filtered = theme ? catalog.filter((p) => p.themes.includes(theme)) : [...catalog];
  const basePool = filtered.length > 0 ? filtered : [...catalog];
  const recentSet = new Set(recentIds);
  const freshPool = basePool.filter((p) => !recentSet.has(p.id));
  const pool = freshPool.length > 0 ? freshPool : basePool;

  const sorted = [...pool].sort((a, b) => {
    const da = Math.abs(a.rating - playerRating);
    const db = Math.abs(b.rating - playerRating);
    if (da !== db) return da - db;
    return a.id.localeCompare(b.id);
  });

  // Return the closest match while keeping slight variety among equally close puzzles
  const bestDist = Math.abs(sorted[0]!.rating - playerRating);
  const band = sorted.filter((p) => Math.abs(p.rating - playerRating) <= bestDist + 80);
  const idx = recentIds.length % Math.max(1, Math.min(band.length, 3));
  return band[idx] ?? sorted[0]!;
}

/**
 * Sorts puzzles ascending by rating (easiest -> hardest) for Puzzle Rush and Survival runs.
 */
export function buildRushPuzzleQueue(catalog: readonly ChessPuzzle[]): ChessPuzzle[] {
  return [...catalog].sort((a, b) => a.rating - b.rating || a.id.localeCompare(b.id));
}

/**
 * Validates a player's board move against the expected solution UCI move.
 * Also accepts any alternate immediate checkmate when the expected move delivers checkmate.
 */
export function validatePuzzleMove(
  fen: string,
  expectedUci: string,
  from: string,
  to: string,
  promotion?: PromotionPiece
): PuzzleMoveValidation {
  const played = applyMoveToFen(fen, from, to, promotion);
  const normalizedPlayed = normalizeMoveUci(`${from}${to}${promotion ?? ''}`);
  if (!played) {
    return { correct: false, normalizedUci: normalizedPlayed };
  }

  const normalizedExpected = normalizeMoveUci(expectedUci);
  const isCastle = played.san.startsWith('O-O');

  if (normalizedPlayed === normalizedExpected) {
    return {
      correct: true,
      normalizedUci: normalizedPlayed,
      resultingFen: played.fen,
      san: played.san,
      isCheck: played.isCheck,
      isCheckmate: played.isCheckmate,
      isCapture: played.isCapture,
      isCastle,
    };
  }

  // Allow any alternate legal checkmate when the solution itself is an immediate mate
  const expFrom = normalizedExpected.slice(0, 2);
  const expTo = normalizedExpected.slice(2, 4);
  const expPromo = normalizedExpected[4] as PromotionPiece | undefined;
  const expectedRes = applyMoveToFen(fen, expFrom, expTo, expPromo);
  if (expectedRes?.isCheckmate && played.isCheckmate) {
    return {
      correct: true,
      normalizedUci: normalizedPlayed,
      isAlternateMate: true,
      resultingFen: played.fen,
      san: played.san,
      isCheck: played.isCheck,
      isCheckmate: true,
      isCapture: played.isCapture,
      isCastle,
    };
  }

  return {
    correct: false,
    normalizedUci: normalizedPlayed,
    resultingFen: played.fen,
    san: played.san,
    isCheck: played.isCheck,
    isCheckmate: played.isCheckmate,
    isCapture: played.isCapture,
    isCastle,
  };
}

/**
 * Converts a puzzle and its played solution moves into an `ImportedGame` so users can
 * open any puzzle directly in Game Review.
 */
export function puzzleToImportedGame(puzzle: ChessPuzzle, solvedPlyCount = puzzle.moves.length): ImportedGame {
  const setupRes = parseFen(puzzle.fen);
  const initialColor: Color = setupRes.isOk && setupRes.value.turn === 'black' ? 'black' : 'white';
  const solverColor: Color = initialColor === 'white' ? 'black' : 'white';
  const count = Math.max(1, Math.min(puzzle.moves.length, Math.round(solvedPlyCount)));

  const moves: ParsedMove[] = [];
  let currentFen = puzzle.fen;
  let fullmove = setupRes.isOk ? setupRes.value.fullmoves : 1;
  const sanTokens: string[] = [];

  for (let i = 0; i < count; i++) {
    const rawUci = normalizeMoveUci(puzzle.moves[i] ?? '');
    const from = rawUci.slice(0, 2);
    const to = rawUci.slice(2, 4);
    const promo = rawUci[4] as PromotionPiece | undefined;
    const fenBefore = currentFen;
    const color: Color = fenBefore.split(/\s+/)[1] === 'b' ? 'black' : 'white';
    const res = applyMoveToFen(fenBefore, from, to, promo);
    if (!res) break;
    sanTokens.push(res.san);
    moves.push({
      ply: i + 1,
      moveNumber: fullmove,
      color,
      san: res.san,
      uci: res.uci,
      from,
      to,
      promotion: promo,
      fenBefore,
      fenAfter: res.fen,
      isCapture: res.isCapture,
      isCheck: res.isCheck,
      isCheckmate: res.isCheckmate,
      isCastle: res.san.startsWith('O-O'),
      isPromotion: Boolean(promo) || res.san.includes('='),
      capturedByWhite: [],
      capturedByBlack: [],
      materialDiff: 0,
    });
    currentFen = res.fen;
    if (color === 'black') fullmove += 1;
  }

  // Build simple PGN string
  const startPos = setupRes.isOk ? Chess.fromSetup(setupRes.value) : null;
  const pgnMoves: string[] = [];
  if (startPos?.isOk) {
    let moveNum = startPos.value.fullmoves;
    moves.forEach((m, idx) => {
      if (m.color === 'white') {
        pgnMoves.push(`${moveNum}. ${m.san}`);
      } else if (idx === 0) {
        pgnMoves.push(`${moveNum}... ${m.san}`);
        moveNum += 1;
      } else {
        pgnMoves.push(m.san);
        moveNum += 1;
      }
    });
  }

  const headers: Record<string, string> = {
    Event: `Puzzle: ${puzzle.title}`,
    Site: 'Project Brilliant',
    White: solverColor === 'white' ? 'You' : 'Opponent',
    Black: solverColor === 'black' ? 'You' : 'Opponent',
    FEN: puzzle.fen,
    SetUp: '1',
    Result: '*',
    ViewerColor: solverColor,
  };
  const headerLines = Object.entries(headers).map(([k, v]) => `[${k} "${v}"]`);
  const pgn = `${headerLines.join('\n')}\n\n${pgnMoves.join(' ')} *`;

  return {
    id: `puzzle-${puzzle.id}`,
    source: 'fen',
    sourceUrl: '',
    variant: 'standard',
    headers,
    white: { name: headers['White']!, rating: solverColor === 'white' ? undefined : puzzle.rating },
    black: { name: headers['Black']!, rating: solverColor === 'black' ? undefined : puzzle.rating },
    result: '*',
    opening: matchOpening(sanTokens) ?? undefined,
    initialFen: puzzle.fen,
    pgn,
    moves,
  };
}
