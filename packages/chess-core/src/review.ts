import { ray } from 'chessops/attacks';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { SquareSet } from 'chessops/squareSet';
import type { Role, Square } from 'chessops/types';
import { makeSquare, opposite, parseSquare, parseUci } from 'chessops/util';
import { buildCoachFeedback, buildGameNarrative } from './coach.js';
import {
  REVIEW_DEPTH_PRESETS,
  evalToBarPercent,
  evalToWinProbability,
  formatScore,
  scoreForColor,
  wdlToWinProbability,
  winProbForColor,
} from './engine.js';
import { getBookPliesByFens, matchOpeningByFens } from './openings.js';
import { computeMaterialFromFen, uciLineToSan } from './pgn.js';
import { CLASSIFICATION_ORDER } from './themes.js';
import type {
  AnalyzedMove,
  ClassificationCounts,
  Color,
  EngineEvalResult,
  EngineScore,
  EngineWdl,
  GameReviewSummary,
  ImportedGame,
  MoveClassification,
  ParsedMove,
  ReviewDepthPresetId,
  TimeControlInfo,
} from './types.js';

const PIECE_CP: Record<Role, number> = {
  pawn: 100,
  knight: 300,
  bishop: 300,
  rook: 500,
  queen: 900,
  king: 20_000,
};

const PIECE_VALUE: Record<string, number> = {
  pawn: 1,
  knight: 3,
  bishop: 3,
  rook: 5,
  queen: 9,
  king: 0,
};

const CLASS_SEVERITY: Record<MoveClassification, number> = {
  brilliant: 0,
  great: 0,
  tricky: 1,
  best: 0,
  book: 0,
  excellent: 1,
  good: 2,
  inaccuracy: 3,
  miss: 4,
  mistake: 4,
  blunder: 5,
};

const TIME_CONTROL_ACC_OFFSET: Record<TimeControlInfo['category'], number> = {
  bullet: 2.5,
  blitz: 0.5,
  rapid: 0.0,
  daily: -1.0,
  custom: 0.0,
};

export const MAX_KEY_MOMENTS = 8;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function normalizeUci(u?: string): string | undefined {
  if (!u) return undefined;
  const clean = u.trim().toLowerCase();
  const map: Record<string, string> = {
    e1h1: 'e1g1',
    e1a1: 'e1c1',
    e8h8: 'e8g8',
    e8a8: 'e8c8',
  };
  return map[clean.slice(0, 4)] ? `${map[clean.slice(0, 4)]}${clean.slice(4)}` : clean;
}

function worsenClassification(
  current: MoveClassification,
  floor: MoveClassification
): MoveClassification {
  return CLASS_SEVERITY[floor] > CLASS_SEVERITY[current] ? floor : current;
}

/**
 * Returns the first 4 FEN fields (`board turn castling ep`) so identical
 * transpositions/repetitions within a game are searched only once.
 */
export function normalizeFenPositionKey(fen: string): string {
  return fen.trim().split(/\s+/).slice(0, 4).join(' ');
}

export interface PositionReviewInspection {
  isTerminal: boolean;
  isCheckmate: boolean;
  isDraw: boolean;
  legalMoveCount: number;
  singleLegalMoveUci?: string;
}

/**
 * Inspects a FEN position with `chessops` so Game Review can skip engine searches
 * for checkmates, stalemates, insufficient material, and forced single-move positions.
 */
export function inspectPositionForReview(fen: string): PositionReviewInspection {
  try {
    const setup = parseFen(fen);
    if (!setup.isOk) {
      return { isTerminal: false, isCheckmate: false, isDraw: false, legalMoveCount: -1 };
    }
    const posRes = Chess.fromSetup(setup.value);
    if (!posRes.isOk) {
      return { isTerminal: false, isCheckmate: false, isDraw: false, legalMoveCount: -1 };
    }
    const pos = posRes.value;
    const isCheckmate = pos.isCheckmate();
    const isDraw = !isCheckmate && (pos.isStalemate() || pos.isInsufficientMaterial());
    if (isCheckmate || isDraw) {
      return { isTerminal: true, isCheckmate, isDraw, legalMoveCount: 0 };
    }

    let legalMoveCount = 0;
    let firstMoveUci: string | undefined;
    for (const [from, dests] of pos.allDests()) {
      const role = pos.board.getRole(from);
      const pieceColor = pos.board.get(from)?.color;
      for (const to of dests) {
        const destRank = Math.floor(to / 8);
        const isPromotion = role === 'pawn' && (destRank === 0 || destRank === 7);
        legalMoveCount += isPromotion ? 4 : 1;
        if (legalMoveCount === 1) {
          const fromSq = makeSquare(from);
          const toSq = makeSquare(to);
          const isCastle =
            role === 'king' &&
            (Math.abs((to % 8) - (from % 8)) > 1 || pos.board.get(to)?.color === pieceColor);
          let uci = `${fromSq}${toSq}`;
          if (isCastle) {
            uci = normalizeUci(uci) ?? uci;
          }
          firstMoveUci = uci;
        }
        if (legalMoveCount > 1) {
          return { isTerminal: false, isCheckmate: false, isDraw: false, legalMoveCount };
        }
      }
    }

    return {
      isTerminal: legalMoveCount === 0,
      isCheckmate: false,
      isDraw: legalMoveCount === 0,
      legalMoveCount,
      singleLegalMoveUci: legalMoveCount === 1 ? firstMoveUci : undefined,
    };
  } catch {
    return { isTerminal: false, isCheckmate: false, isDraw: false, legalMoveCount: -1 };
  }
}

/**
 * Reuses the evaluation of the position immediately after a forced single legal move
 * to avoid spending an engine search on the forced position itself.
 */
export function deriveForcedPositionEval(
  nextEval: EngineEvalResult,
  fen: string,
  forcedMoveUci: string
): EngineEvalResult {
  const top = nextEval.lines[0];
  const score: EngineScore = top?.score ?? { type: 'cp', value: 0 };
  const depth = top?.depth ?? nextEval.depth;
  const pv = top ? [forcedMoveUci, ...top.pv] : [forcedMoveUci];
  return {
    fen,
    depth,
    lines: [{ multipv: 1, depth, score, pv, ...(top?.wdl ? { wdl: top.wdl } : {}) }],
  };
}

/**
 * Returns true when a position warrants a targeted MultiPV >= 2 refinement pass
 * to detect `Brilliant (!!)`, `Great (!)`, defensive saves, and `Miss (×)` moves.
 */
export function needsMultiPvRefinement(input: {
  move: ParsedMove;
  evalBefore: EngineEvalResult;
  evalAfterScore: EngineScore;
  isBook: boolean;
  prevMoveWasBlunderOrMistake?: boolean;
  minRefinedDepth?: number;
}): boolean {
  const {
    move,
    evalBefore,
    evalAfterScore,
    isBook,
    prevMoveWasBlunderOrMistake = false,
    minRefinedDepth,
  } = input;
  if (isBook || move.isCheckmate) return false;
  if (
    evalBefore.lines.length >= 2 &&
    (minRefinedDepth === undefined || evalBefore.depth >= minRefinedDepth)
  ) {
    return false;
  }

  const line1 = evalBefore.lines[0];
  if (!line1) return false;

  const winProbBefore = wdlToWinProbability(line1.wdl, line1.score);
  const winProbAfter = evalToWinProbability(evalAfterScore);
  const moverBefore = winProbForColor(winProbBefore, move.color);
  const moverAfter = winProbForColor(winProbAfter, move.color);
  const winProbLoss = Math.max(0, Math.round((moverBefore - moverAfter) * 10) / 10);
  const bestMoveUci = line1.pv[0];
  const playedTopMove = bestMoveUci ? normalizeUci(bestMoveUci) === normalizeUci(move.uci) : false;

  const isCandidateTopOrSave =
    (playedTopMove || winProbLoss <= 2.0) &&
    (moverAfter >= 35 || (playedTopMove && moverBefore < 35 && moverAfter >= 15));

  const isCandidateMiss = prevMoveWasBlunderOrMistake && winProbLoss >= 12;

  return isCandidateTopOrSave || isCandidateMiss;
}

/**
 * Returns true when the position immediately AFTER `move` warrants a MultiPV >= 2
 * search so `classifyMove` can detect `Tricky (!?)` moves (where the opponent has
 * only one narrow saving reply).
 */
export function needsAfterMoveTrickyRefinement(input: {
  move: ParsedMove;
  evalBefore: EngineEvalResult;
  evalAfter: EngineEvalResult;
  isBook: boolean;
  minRefinedDepth?: number;
}): boolean {
  const { move, evalBefore, evalAfter, isBook, minRefinedDepth } = input;
  if (isBook || move.isCheckmate) return false;
  if (
    evalAfter.lines.length >= 2 &&
    (minRefinedDepth === undefined || evalAfter.depth >= minRefinedDepth)
  ) {
    return false;
  }

  const line1Before = evalBefore.lines[0];
  const line1After = evalAfter.lines[0];
  if (!line1Before || !line1After) return false;

  // Skip already-decided positions or forced mates against mover
  if (isForcedMateAgainst(line1After.score, move.color)) return false;
  if (line1After.score.type === 'cp' && Math.abs(line1After.score.value) >= 750) return false;

  const winProbBefore = wdlToWinProbability(line1Before.wdl, line1Before.score);
  const winProbAfter = wdlToWinProbability(line1After.wdl, line1After.score);
  const moverBefore = winProbForColor(winProbBefore, move.color);
  const moverAfter = winProbForColor(winProbAfter, move.color);
  const winProbLoss = Math.max(0, Math.round((moverBefore - moverAfter) * 10) / 10);

  // Tricky applies to playable/sharp non-best moves (0.6 < loss <= 10.5) where mover isn't lost
  const bestMoveUci = line1Before.pv[0];
  const playedTopMove = bestMoveUci ? normalizeUci(bestMoveUci) === normalizeUci(move.uci) : false;
  if (playedTopMove || winProbLoss <= 0.6 || winProbLoss > 10.5 || moverAfter < 25) {
    return false;
  }

  // Skip obvious same-square recaptures after captures and forced 1-2 move replies
  if (move.isCapture && line1After.pv[0]?.slice(2, 4) === move.to) {
    return false;
  }
  const legalAfter = countLegalMoves(move.fenAfter, 4);
  if (legalAfter >= 0 && legalAfter <= 2) return false;

  return true;
}

function emptyCounts(): ClassificationCounts {
  return Object.fromEntries(CLASSIFICATION_ORDER.map((k) => [k, 0])) as ClassificationCounts;
}

/**
 * Computes per-move accuracy [0..100] from mover's win-probability loss using the Lichess curve.
 */
export function moveAccuracyFromWinLoss(winProbLoss: number): number {
  if (!Number.isFinite(winProbLoss)) return 0;
  const loss = Math.max(0, winProbLoss);
  const acc = 103.1668 * Math.exp(-0.04354 * loss) - 3.1669;
  return clamp(Math.round(acc * 10) / 10, 0, 100);
}

export interface PlayerAccuracyEntry {
  accuracy: number;
  winProbBeforeWhite: number;
  /** Optional White win-probability [0..100] after this move so the final move's volatility window is exact. */
  winProbAfterWhite?: number;
  isBook?: boolean;
}

export interface AggregateAccuracyOptions {
  totalPlies?: number;
  bookWeight?: number;
  harmonicFloor?: number;
  weightedBlend?: number;
}

function populationStdev(values: number[]): number {
  const n = values.length;
  if (n < 2) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  let variance = 0;
  for (const v of values) {
    const d = v - mean;
    variance += d * d;
  }
  return Math.sqrt(variance / n);
}

function computeVolatilityWeights(winProbSeries: number[], totalPlies: number): number[] {
  const windowSize = clamp(Math.floor(totalPlies / 10), 2, 8);
  const ws = Math.min(windowSize, winProbSeries.length);
  if (ws <= 1) return winProbSeries.map(() => 0.5);

  const padCount = Math.max(0, ws - 2);
  const windows: number[][] = [];
  for (let i = 0; i < padCount; i++) {
    windows.push(winProbSeries.slice(0, ws));
  }
  for (let i = 0; i <= winProbSeries.length - ws; i++) {
    windows.push(winProbSeries.slice(i, i + ws));
  }
  return windows.map((w) => clamp(populationStdev(w), 0.5, 12.0));
}

/**
 * Aggregates per-move accuracies into a game accuracy percentage [0..100].
 * Supports rich `PlayerAccuracyEntry[]` (sliding-window volatility weighting + down-weighted
 * book moves + harmonic blend) and stays backward-compatible with raw `number[]`.
 */
export function aggregatePlayerAccuracy(
  entries: number[] | PlayerAccuracyEntry[],
  options: AggregateAccuracyOptions = {}
): number {
  if (entries.length === 0) return 100;

  const bookWeight = options.bookWeight ?? 0.25;
  const harmonicFloor = options.harmonicFloor ?? 2.0;
  const weightedBlend = options.weightedBlend ?? 0.6;

  if (typeof entries[0] === 'number') {
    const valid = (entries as number[]).filter((v) => Number.isFinite(v));
    if (valid.length === 0) return 100;
    const mean = valid.reduce((a, b) => a + b, 0) / valid.length;
    const invMean =
      valid.reduce((a, b) => a + 1 / Math.max(harmonicFloor, b), 0) / valid.length;
    const harmonicMean = 1 / invMean;
    return clamp(Math.round((mean * 0.65 + harmonicMean * 0.35) * 10) / 10, 0, 100);
  }

  const valid = (entries as PlayerAccuracyEntry[]).filter(
    (e) => Number.isFinite(e.accuracy) && Number.isFinite(e.winProbBeforeWhite)
  );
  if (valid.length === 0) return 100;

  const series = valid.map((e) => e.winProbBeforeWhite);
  const lastEntry = valid[valid.length - 1];
  if (lastEntry && typeof lastEntry.winProbAfterWhite === 'number' && Number.isFinite(lastEntry.winProbAfterWhite)) {
    series.push(lastEntry.winProbAfterWhite);
  }
  const volWeights = computeVolatilityWeights(
    series,
    options.totalPlies ?? valid.length
  );

  let wSum = 0;
  let wAccSum = 0;
  let invSum = 0;

  for (let i = 0; i < valid.length; i++) {
    const e = valid[i]!;
    const baseW = volWeights[i] ?? 0.5;
    const w = e.isBook ? baseW * bookWeight : baseW;
    wSum += w;
    wAccSum += e.accuracy * w;
    invSum += 1 / Math.max(harmonicFloor, e.accuracy);
  }

  const weightedMean = wSum > 0 ? wAccSum / wSum : 100;
  const harmonicMean = valid.length / invSum;
  const blended = weightedMean * weightedBlend + harmonicMean * (1 - weightedBlend);
  return clamp(Math.round(blended * 10) / 10, 0, 100);
}

export interface EstimateGameRatingInput {
  accuracy: number;
  nonBookMoves: number;
  resultScore?: 0 | 0.5 | 1;
  baselineRating?: number;
  opponentRating?: number;
  timeControlCategory?: TimeControlInfo['category'];
}

function expectedAccuracyForRating(rating: number): number {
  return 100 - 42 * Math.exp(-rating / 1900);
}

function ratingFromAccuracy(adjustedAccuracy: number): number {
  const clampedAcc = clamp(adjustedAccuracy, 45, 96);
  return clamp(-1900 * Math.log((100 - clampedAcc) / 42), 200, 3000);
}

function expectedEloScore(selfRating: number, oppRating: number): number {
  return 1 / (1 + 10 ** ((oppRating - selfRating) / 400));
}

function resultScoreForColor(
  result: ImportedGame['result'],
  color: Color
): 0 | 0.5 | 1 | undefined {
  if (result === '1/2-1/2') return 0.5;
  if (result === '1-0') return color === 'white' ? 1 : 0;
  if (result === '0-1') return color === 'black' ? 1 : 0;
  return undefined;
}

/**
 * Calibrated nonlinear Game Rating estimator factoring in time-control accuracy offsets,
 * non-book move-count reliability dampening `n / (n + 12)`, anchored opponent-aware `tanh`
 * performance deltas, and an unanchored fallback.
 */
export function estimateGameRating(input: EstimateGameRatingInput): number {
  const {
    accuracy,
    nonBookMoves,
    resultScore,
    baselineRating,
    opponentRating,
    timeControlCategory,
  } = input;

  const tcOffset = TIME_CONTROL_ACC_OFFSET[timeControlCategory ?? 'rapid'] ?? 0;
  const adjAcc = clamp((Number.isFinite(accuracy) ? accuracy : 0) + tcOffset, 0, 100);
  const n = Math.max(0, nonBookMoves);

  if (n === 0) {
    const fallback = baselineRating ?? 1200;
    return clamp(Math.round(fallback / 25) * 25, 200, 3200);
  }

  const wLen = n / (n + 12);
  let estimate: number;

  if (baselineRating !== undefined && Number.isFinite(baselineRating)) {
    const hasOpp = opponentRating !== undefined && Number.isFinite(opponentRating);
    const anchor = hasOpp ? 0.65 * baselineRating + 0.35 * opponentRating : baselineRating;
    const expectedAcc = expectedAccuracyForRating(anchor);

    const eps = 4.0;
    const rawLog = Math.log((100 - expectedAcc + eps) / (100 - adjAcc + eps));
    const perfDelta = 650 * Math.tanh(rawLog / 1.15);

    const resDelta =
      resultScore !== undefined
        ? (hasOpp ? 160 : 100) *
          (resultScore - (hasOpp ? expectedEloScore(baselineRating, opponentRating) : 0.5))
        : 0;

    const totalDelta = clamp(wLen * (perfDelta + resDelta), -600, 600);
    estimate = anchor + totalDelta;
  } else {
    const rAcc = ratingFromAccuracy(adjAcc);
    const resDelta = resultScore !== undefined ? 120 * (resultScore - 0.5) : 0;
    estimate = 1200 * (1 - wLen) + (rAcc + resDelta) * wLen;
  }

  return clamp(Math.round(estimate / 25) * 25, 200, 3200);
}

// ---------------------------------------------------------------------------
// Pin-aware, x-ray Static Exchange Evaluation (SEE) & Sacrifice Detection
// ---------------------------------------------------------------------------

export interface SacrificeEvidence {
  isSacrifice: boolean;
  offeredSquare?: Square;
  offeredRole?: Role;
  netMaterialOfferedCp: number;
  kind: 'moved_piece' | 'quiet_leave' | 'defender_removed' | 'exchange' | 'none';
}

export interface BrilliantOptions {
  ratingAware?: boolean;
  playerRating?: number;
  maxBeforeCp?: number;
  filterImmediateRefunds?: boolean;
}

function legalAttackersTo(
  pos: Chess,
  targetSq: Square,
  side: Color,
  occupied: SquareSet
): SquareSet {
  const candidates = pos.kingAttackers(targetSq, side, occupied);
  if (candidates.isEmpty()) return candidates;

  const kingSq = pos.board.kingOf(side);
  if (kingSq === undefined) return candidates;

  const enemy = opposite(side);
  let legal = SquareSet.empty();

  for (const fromSq of candidates) {
    const piece = pos.board.get(fromSq);
    if (!piece || piece.color !== side) continue;

    if (piece.role === 'king') {
      const occAfter = occupied.without(fromSq).with(targetSq);
      if (pos.kingAttackers(targetSq, enemy, occAfter).without(targetSq).isEmpty()) {
        legal = legal.with(fromSq);
      }
      continue;
    }

    const occWithout = occupied.without(fromSq);
    const pinCheck = pos.kingAttackers(kingSq, enemy, occWithout).without(targetSq);
    if (pinCheck.isEmpty()) {
      legal = legal.with(fromSq);
    } else if (ray(fromSq, kingSq).has(targetSq)) {
      const stillPinned = pos
        .kingAttackers(kingSq, enemy, occWithout.with(targetSq))
        .without(targetSq);
      if (stillPinned.isEmpty()) {
        legal = legal.with(fromSq);
      }
    }
  }
  return legal;
}

function leastValuableAttacker(
  pos: Chess,
  attackers: SquareSet
): { sq: Square; role: Role } | null {
  let bestSq: Square | undefined;
  let bestRole: Role | undefined;
  let bestVal = Infinity;

  for (const sq of attackers) {
    const role = pos.board.getRole(sq);
    if (!role) continue;
    const val = PIECE_CP[role];
    if (val < bestVal) {
      bestVal = val;
      bestSq = sq;
      bestRole = role;
    }
  }
  return bestSq !== undefined && bestRole !== undefined ? { sq: bestSq, role: bestRole } : null;
}

/**
 * Swap-list Static Exchange Evaluation (SEE) with dynamic x-ray discovery and pin legality.
 * Returns net centipawn loss to `owner` if `enemy` initiates capturing on `targetSq`.
 */
export function seeLossForOwner(pos: Chess, targetSq: Square): number {
  const target = pos.board.get(targetSq);
  if (!target || target.role === 'king') return 0;

  const owner = target.color;
  const enemy = opposite(owner);
  let occupied = pos.board.occupied;

  const gain: number[] = [];
  let onSquareValue = PIECE_CP[target.role];
  let side: Color = enemy;
  let depth = 0;

  while (depth < 32) {
    const attackers = legalAttackersTo(pos, targetSq, side, occupied);
    const lva = leastValuableAttacker(pos, attackers);
    if (!lva) break;

    if (depth === 0) {
      gain.push(onSquareValue);
    } else {
      gain.push(onSquareValue - gain[depth - 1]!);
    }

    occupied = occupied.without(lva.sq);
    onSquareValue = PIECE_CP[lva.role];
    side = opposite(side);
    depth++;
  }

  if (gain.length === 0) return 0;
  for (let d = gain.length - 1; d >= 1; d--) {
    gain[d - 1] = -Math.max(-gain[d - 1]!, gain[d]!);
  }
  return Math.max(0, gain[0]!);
}

function hasShortHorizonRefundInPv(
  fenAfter: string,
  pv: string[] | undefined,
  offeredSq: Square,
  netOfferedCp: number
): boolean {
  if (!pv || pv.length < 3) return false;
  const setup = parseFen(fenAfter);
  if (!setup.isOk) return false;
  const posRes = Chess.fromSetup(setup.value);
  if (!posRes.isOk) return false;
  const pos = posRes.value;
  const mover = opposite(pos.turn);

  const oppReply = parseUci(pv[1]!);
  if (!oppReply || !('from' in oppReply) || !pos.isLegal(oppReply)) return false;
  if (oppReply.to !== offeredSq) return false;

  pos.play(oppReply);
  let moverRecoveryCp = 0;

  for (let i = 2; i < Math.min(pv.length, 4); i++) {
    const uciMove = parseUci(pv[i]!);
    if (!uciMove || !('from' in uciMove) || !pos.isLegal(uciMove)) break;

    const captured = pos.board.get(uciMove.to);
    const promoBonus = uciMove.promotion ? PIECE_CP[uciMove.promotion] - PIECE_CP.pawn : 0;
    const gain = (captured ? PIECE_CP[captured.role] : 0) + promoBonus;

    if (pos.turn === mover) {
      moverRecoveryCp += gain;
    } else {
      moverRecoveryCp -= gain;
    }
    pos.play(uciMove);
  }

  return moverRecoveryCp >= netOfferedCp - 50;
}

export function countNonKingMaterialCp(fen: string): number {
  const setup = parseFen(fen);
  if (!setup.isOk) return 0;
  const posRes = Chess.fromSetup(setup.value);
  if (!posRes.isOk) return 0;
  const { board } = posRes.value;
  let total = 0;
  for (const sq of board.occupied) {
    const role = board.getRole(sq);
    if (role && role !== 'king') total += PIECE_CP[role];
  }
  return total;
}

/**
 * Verifies whether a move genuinely sacrifices material (>= 200 cp exchange or minor piece)
 * using pin-aware x-ray SEE, before/after attribution for unmoved pieces, and a 3-ply PV refund filter.
 */
export function detectVerifiedSacrifice(input: {
  move: ParsedMove;
  pv?: string[];
  opts?: BrilliantOptions;
}): SacrificeEvidence {
  const { move, pv, opts = {} } = input;
  const none: SacrificeEvidence = {
    isSacrifice: false,
    netMaterialOfferedCp: 0,
    kind: 'none',
  };

  try {
    const setupBefore = parseFen(move.fenBefore);
    const setupAfter = parseFen(move.fenAfter);
    if (!setupBefore.isOk || !setupAfter.isOk) return none;
    const beforeRes = Chess.fromSetup(setupBefore.value);
    const afterRes = Chess.fromSetup(setupAfter.value);
    if (!beforeRes.isOk || !afterRes.isOk) return none;

    const posBefore = beforeRes.value;
    const posAfter = afterRes.value;
    const mover = move.color;
    const toSq = parseSquare(move.to);
    if (toSq === undefined) return none;

    const allowPawns = Boolean(opts.ratingAware && opts.playerRating && opts.playerRating < 1000);
    const minSacrificeCp = allowPawns ? 100 : 200;

    const immediateGainCp =
      (move.capturedPiece ? PIECE_CP[move.capturedPiece] : 0) +
      (move.promotion ? ({ q: 900, r: 500, b: 300, n: 300 }[move.promotion] ?? 0) - PIECE_CP.pawn : 0);

    let best: SacrificeEvidence = none;

    for (const sq of posAfter.board[mover]) {
      const role = posAfter.board.getRole(sq);
      if (!role || role === 'king') continue;
      if (role === 'pawn' && !allowPawns) continue;

      const lossAfter = seeLossForOwner(posAfter, sq);
      if (lossAfter <= 0) continue;

      const netOffered = lossAfter - immediateGainCp;
      if (netOffered < minSacrificeCp) continue;

      let kind: SacrificeEvidence['kind'];
      if (sq === toSq) {
        kind = immediateGainCp >= 300 ? 'exchange' : 'moved_piece';
      } else {
        const lossBefore = seeLossForOwner(posBefore, sq);
        if (lossAfter <= lossBefore + 50) continue;
        kind = lossBefore === 0 ? 'quiet_leave' : 'defender_removed';
      }

      if (
        opts.filterImmediateRefunds !== false &&
        hasShortHorizonRefundInPv(move.fenAfter, pv, sq, netOffered)
      ) {
        continue;
      }

      if (netOffered > best.netMaterialOfferedCp) {
        best = {
          isSacrifice: true,
          offeredSquare: sq,
          offeredRole: role,
          netMaterialOfferedCp: netOffered,
          kind,
        };
      }
    }

    return best;
  } catch {
    return none;
  }
}

// ---------------------------------------------------------------------------
// Mate-Distance Transitions & Garbage-Time CP Backstop
// ---------------------------------------------------------------------------

export interface MateTransitionResult {
  classification: MoveClassification;
  syntheticLoss?: number;
}

export function classifyMateTransition(input: {
  beforeWhite: EngineScore;
  afterWhite: EngineScore;
  color: Color;
  playedTopMove: boolean;
  prevMoveWasBlunderOrMistake: boolean;
}): MateTransitionResult | null {
  const before = scoreForColor(input.beforeWhite, input.color);
  const after = scoreForColor(input.afterWhite, input.color);

  const hasMateBefore = before.type === 'mate' && before.value !== 0;
  const hasMateAfter = after.type === 'mate' && after.value !== 0;
  if (!hasMateBefore && !hasMateAfter) return null;

  // Case 1: Mover had a winning forced mate (+M_k)
  if (hasMateBefore && before.value > 0) {
    const dBefore = before.value;
    const expectedAfter = Math.max(0, dBefore - 1);

    if (hasMateAfter && after.value > 0) {
      const dAfter = after.value;
      const mateDelay = dAfter - expectedAfter;

      if (input.playedTopMove || mateDelay <= 0) {
        return { classification: 'best', syntheticLoss: 0 };
      }
      if (dBefore === 1) {
        return dAfter >= 5
          ? { classification: 'mistake', syntheticLoss: 14 }
          : { classification: 'inaccuracy', syntheticLoss: 8 };
      }
      if (mateDelay <= 2) return { classification: 'excellent', syntheticLoss: 1.5 };
      if (mateDelay <= 4) return { classification: 'good', syntheticLoss: 3.5 };
      if (dBefore >= 10 && mateDelay <= 8) return { classification: 'good', syntheticLoss: 4.0 };
      return { classification: 'inaccuracy', syntheticLoss: 7.5 };
    }

    if (!hasMateAfter) {
      const cpAfter = after.value;
      if (cpAfter >= 500) {
        return {
          classification:
            input.prevMoveWasBlunderOrMistake && dBefore <= 3 ? 'miss' : 'inaccuracy',
          syntheticLoss: 8,
        };
      }
      if (cpAfter >= 200) {
        return {
          classification: input.prevMoveWasBlunderOrMistake ? 'miss' : 'mistake',
          syntheticLoss: 16,
        };
      }
      return { classification: 'blunder' };
    }

    return { classification: 'blunder' };
  }

  // Case 2: Mover was getting mated (-M_k)
  if (hasMateBefore && before.value < 0) {
    const dBefore = Math.abs(before.value);
    const expectedAfter = Math.max(1, dBefore - 1);

    if (!hasMateAfter || after.value > 0) {
      return { classification: 'best', syntheticLoss: 0 };
    }

    const dAfter = Math.abs(after.value);
    const mateLost = expectedAfter - dAfter;

    if (input.playedTopMove || mateLost <= 0) {
      return { classification: 'best', syntheticLoss: 0 };
    }
    if (dAfter === 1 && dBefore >= 3) {
      return { classification: 'mistake', syntheticLoss: 15 };
    }
    if (mateLost <= 2) return { classification: 'excellent', syntheticLoss: 1.5 };
    if (mateLost <= 4) return { classification: 'good', syntheticLoss: 3.5 };
    return { classification: 'inaccuracy', syntheticLoss: 7.5 };
  }

  // Case 3: No mate before, allowed forced mate
  if (hasMateAfter && after.value < 0) {
    return { classification: 'blunder' };
  }

  // Case 4: No mate before, found forced mate
  return { classification: 'best', syntheticLoss: 0 };
}

export function applyGarbageTimeCpBackstop(input: {
  classification: MoveClassification;
  moverBefore: number;
  beforeWhite: EngineScore;
  afterWhite: EngineScore;
  color: Color;
  playedTopMove: boolean;
}): MoveClassification {
  const { classification, moverBefore, beforeWhite, afterWhite, color, playedTopMove } = input;
  if (playedTopMove || moverBefore < 90) return classification;
  if (beforeWhite.type !== 'cp' || afterWhite.type !== 'cp') return classification;

  const cpBefore = scoreForColor(beforeWhite, color).value;
  const cpAfter = scoreForColor(afterWhite, color).value;
  const cpLoss = Math.max(0, cpBefore - cpAfter);

  if (cpLoss >= 800) return worsenClassification(classification, 'mistake');
  if (cpLoss >= 400) return worsenClassification(classification, 'inaccuracy');
  if (cpLoss >= 200) return worsenClassification(classification, 'good');
  return classification;
}

// ---------------------------------------------------------------------------
// Great (!) & Miss (×) Guards
// ---------------------------------------------------------------------------

function countLegalMoves(fen: string, cap = 4): number {
  try {
    const setup = parseFen(fen);
    if (!setup.isOk) return -1;
    const posRes = Chess.fromSetup(setup.value);
    if (!posRes.isOk) return -1;
    const pos = posRes.value;
    let count = 0;
    for (const [from, dests] of pos.allDests()) {
      const role = pos.board.getRole(from);
      for (const to of dests) {
        const destRank = Math.floor(to / 8);
        const isPromotion = role === 'pawn' && (destRank === 0 || destRank === 7);
        count += isPromotion ? 4 : 1;
        if (count >= cap) return count;
      }
    }
    return count;
  } catch {
    return -1;
  }
}

function isObviousRecapture(move: ParsedMove, prevMove?: ParsedMove): boolean {
  if (!prevMove || !move.isCapture || !prevMove.isCapture) return false;
  if (move.to !== prevMove.to) return false;
  const capturedVal = move.capturedPiece ? (PIECE_VALUE[move.capturedPiece] ?? 0) : 0;
  const prevCapturedVal = prevMove.capturedPiece ? (PIECE_VALUE[prevMove.capturedPiece] ?? 0) : 0;
  return capturedVal > 0 && capturedVal >= prevCapturedVal;
}

function evalBucket(winProbForMover: number): 'losing' | 'equal' | 'winning' {
  if (winProbForMover < 40) return 'losing';
  if (winProbForMover <= 60) return 'equal';
  return 'winning';
}

function isForcedMateFor(score: EngineScore, color: Color): boolean {
  return score.type === 'mate' && (color === 'white' ? score.value > 0 : score.value < 0);
}

function isForcedMateAgainst(score: EngineScore, color: Color): boolean {
  return score.type === 'mate' && (color === 'white' ? score.value < 0 : score.value > 0);
}

export interface ClassifyMoveInput {
  move: ParsedMove;
  prevMove?: ParsedMove;
  evalBefore: EngineEvalResult;
  evalAfterScore: EngineScore;
  evalAfterWdl?: EngineWdl;
  /** Optional full MultiPV evaluation after the played move (enables `tricky` trap detection). */
  evalAfterResult?: EngineEvalResult;
  prevMaterialDiff: number;
  isBook: boolean;
  prevMoveWasBlunderOrMistake: boolean;
  brilliantOptions?: BrilliantOptions;
}

export function classifyMove(input: ClassifyMoveInput): {
  classification: MoveClassification;
  isDubiousBook?: boolean;
  winProbBefore: number;
  winProbAfter: number;
  winProbLoss: number;
  secondBestGap?: number;
  bestMoveUci?: string;
  moveAccuracy: number;
} {
  const {
    move,
    prevMove,
    evalBefore,
    evalAfterScore,
    evalAfterWdl,
    evalAfterResult,
    isBook,
    prevMoveWasBlunderOrMistake,
    brilliantOptions,
  } = input;
  const line1 = evalBefore.lines[0];
  const line2 = evalBefore.lines[1];

  const scoreBefore: EngineScore = line1?.score ?? { type: 'cp', value: 0 };
  const winProbBefore = wdlToWinProbability(line1?.wdl, scoreBefore);
  const winProbAfter = move.isCheckmate
    ? move.color === 'white'
      ? 100
      : 0
    : wdlToWinProbability(evalAfterWdl, evalAfterScore);

  const moverBefore = winProbForColor(winProbBefore, move.color);
  const moverAfter = winProbForColor(winProbAfter, move.color);
  const winProbLoss = Math.max(0, Math.round((moverBefore - moverAfter) * 10) / 10);
  const moveAccuracy = moveAccuracyFromWinLoss(winProbLoss);

  const bestMoveUci = line1?.pv[0];
  const playedTopMove = bestMoveUci ? normalizeUci(bestMoveUci) === normalizeUci(move.uci) : false;

  const line2MoverWinProb = line2
    ? winProbForColor(wdlToWinProbability(line2.wdl, line2.score), move.color)
    : undefined;

  const secondBestGap =
    line1 && line2MoverWinProb !== undefined
      ? Math.max(0, Math.round((moverBefore - line2MoverWinProb) * 10) / 10)
      : undefined;

  if (move.isCheckmate) {
    return {
      classification: 'best',
      winProbBefore,
      winProbAfter,
      winProbLoss: 0,
      secondBestGap,
      bestMoveUci,
      moveAccuracy: 100,
    };
  }

  // Decoupled Book classification: recognized theory stays `book`, flagging dubious gambits separately.
  if (isBook) {
    const isDubiousBook = winProbLoss > 4;
    return {
      classification: 'book',
      isDubiousBook: isDubiousBook || undefined,
      winProbBefore,
      winProbAfter,
      winProbLoss,
      secondBestGap,
      bestMoveUci,
      moveAccuracy,
    };
  }

  // Brilliant (!!): verified pin-aware x-ray SEE sacrifice + MultiPV>=2 gap + competitive guard
  const evalBeforeMoverCp =
    scoreBefore.type === 'mate'
      ? scoreBefore.value * (move.color === 'white' ? 1 : -1) > 0
        ? 10_000
        : -10_000
      : scoreBefore.value * (move.color === 'white' ? 1 : -1);

  const isEndgame = countNonKingMaterialCp(move.fenBefore) <= 2600;
  const baseGap =
    brilliantOptions?.ratingAware &&
    brilliantOptions?.playerRating &&
    brilliantOptions.playerRating < 1000
      ? 3
      : 5;
  const requiredGap = isEndgame ? Math.max(baseGap, 10) : baseGap;

  const alreadyWinning =
    evalBeforeMoverCp >= (brilliantOptions?.maxBeforeCp ?? 500) ||
    isForcedMateFor(scoreBefore, move.color);

  const competitiveOk =
    !alreadyWinning || (line2MoverWinProb !== undefined && line2MoverWinProb < 86.3);

  if (
    (playedTopMove || winProbLoss <= 1.8) &&
    moverBefore >= 25 &&
    moverAfter >= 50 &&
    secondBestGap !== undefined &&
    secondBestGap >= requiredGap &&
    competitiveOk
  ) {
    const sac = detectVerifiedSacrifice({
      move,
      pv: line1?.pv,
      opts: brilliantOptions,
    });
    if (sac.isSacrifice) {
      return {
        classification: 'brilliant',
        winProbBefore,
        winProbAfter,
        winProbLoss,
        secondBestGap,
        bestMoveUci,
        moveAccuracy,
      };
    }
  }

  // Great (!): only-move or game-turning find, suppressed on trivial escapes & obvious recaptures
  const legalMoveCountBefore = countLegalMoves(move.fenBefore, 4);
  const isTrivialEscapeOrRecapture =
    (legalMoveCountBefore >= 0 && legalMoveCountBefore <= 2) ||
    isObviousRecapture(move, prevMove);

  const isGameTurning =
    line2MoverWinProb !== undefined &&
    ((evalBucket(line2MoverWinProb) === 'losing' && evalBucket(moverAfter) !== 'losing') ||
      (evalBucket(line2MoverWinProb) === 'equal' && evalBucket(moverAfter) === 'winning'));

  const meetsOnlyMoveGap =
    secondBestGap !== undefined &&
    secondBestGap >= 15 &&
    moverBefore <= 85 &&
    moverAfter >= 40;

  const meetsCriticalTurn =
    isGameTurning &&
    secondBestGap !== undefined &&
    secondBestGap >= 12 &&
    moverBefore <= 88 &&
    moverAfter >= 40;

  if (
    !isTrivialEscapeOrRecapture &&
    (playedTopMove || winProbLoss <= 1.2) &&
    (meetsOnlyMoveGap || meetsCriticalTurn)
  ) {
    return {
      classification: 'great',
      winProbBefore,
      winProbAfter,
      winProbLoss,
      secondBestGap,
      bestMoveUci,
      moveAccuracy,
    };
  }

  // Mate-distance transition safeguards (checked before winProb tiers)
  const mateTransition = classifyMateTransition({
    beforeWhite: scoreBefore,
    afterWhite: evalAfterScore,
    color: move.color,
    playedTopMove,
    prevMoveWasBlunderOrMistake,
  });
  if (mateTransition) {
    return {
      classification: mateTransition.classification,
      winProbBefore,
      winProbAfter,
      winProbLoss,
      secondBestGap,
      bestMoveUci,
      moveAccuracy:
        mateTransition.syntheticLoss !== undefined
          ? moveAccuracyFromWinLoss(mateTransition.syntheticLoss)
          : moveAccuracy,
    };
  }

  // Standard win-probability loss tiers + Miss (×) priority
  const hadWinningChance = moverBefore >= 65 || isForcedMateFor(scoreBefore, move.color);
  const allowedForcedMate = isForcedMateAgainst(evalAfterScore, move.color);
  const missedForcedMate =
    isForcedMateFor(scoreBefore, move.color) && !isForcedMateFor(evalAfterScore, move.color);

  const isPureMiss =
    (missedForcedMate && moverAfter >= 35 && !allowedForcedMate) ||
    (prevMoveWasBlunderOrMistake &&
      hadWinningChance &&
      !allowedForcedMate &&
      moverAfter >= 40 &&
      winProbLoss > 12.5 &&
      winProbLoss <= 35);

  let classification: MoveClassification;
  if (playedTopMove || winProbLoss <= 0.6) {
    classification = 'best';
  } else if (winProbLoss <= 2.8) {
    classification = 'excellent';
  } else if (winProbLoss <= 6.5) {
    classification = 'good';
  } else if (winProbLoss <= 12.5) {
    classification = 'inaccuracy';
  } else if (isPureMiss) {
    classification = 'miss';
  } else if (winProbLoss <= 22.5 && !allowedForcedMate) {
    classification = 'mistake';
  } else {
    classification = 'blunder';
  }

  // Tricky (!?): playable/sharp move where the opponent has only ONE narrow reply
  // (large win-probability gap between opponent's #1 and #2 responses in `evalAfterResult`),
  // excluding trivial 1-2 legal move replies and obvious same-square recaptures.
  if (
    !allowedForcedMate &&
    evalAfterResult &&
    evalAfterResult.lines.length >= 2 &&
    (classification === 'good' || classification === 'inaccuracy' || classification === 'excellent') &&
    winProbLoss <= 10.5 &&
    moverAfter >= 25
  ) {
    const oppColor = opposite(move.color);
    const oppLine1 = evalAfterResult.lines[0];
    const oppLine2 = evalAfterResult.lines[1];
    const oppLegalCount = countLegalMoves(move.fenAfter, 4);
    const isRoutineRecapture = Boolean(move.isCapture && oppLine1?.pv[0]?.slice(2, 4) === move.to);
    if (oppLine1 && oppLine2 && !isRoutineRecapture && (oppLegalCount < 0 || oppLegalCount > 2)) {
      const oppWp1 = winProbForColor(wdlToWinProbability(oppLine1.wdl, oppLine1.score), oppColor);
      const oppWp2 = winProbForColor(wdlToWinProbability(oppLine2.wdl, oppLine2.score), oppColor);
      const oppReplyGap = oppWp1 - oppWp2;
      if (oppReplyGap >= 14 && oppWp2 <= 58) {
        classification = 'tricky';
      }
    }
  }

  // Garbage-time CP backstop when already overwhelmingly winning (>= 90% win probability)
  classification = applyGarbageTimeCpBackstop({
    classification,
    moverBefore,
    beforeWhite: scoreBefore,
    afterWhite: evalAfterScore,
    color: move.color,
    playedTopMove,
  });

  return {
    classification,
    winProbBefore,
    winProbAfter,
    winProbLoss,
    secondBestGap,
    bestMoveUci,
    moveAccuracy,
  };
}

/**
 * Selects up to `MAX_KEY_MOMENTS` (8) plies ranked by instructional impact,
 * prioritizing brilliant/great finds, eval-crossing swings, misses/blunders,
 * and the first out-of-book error, with anti-clustering (`|p - ply| <= 1`).
 */
export function selectKeyMomentPlies(moves: AnalyzedMove[], lastBookPly: number): number[] {
  const firstOutOfBookError = moves.find(
    (m) =>
      m.ply > lastBookPly &&
      (m.classification === 'mistake' ||
        m.classification === 'miss' ||
        m.classification === 'blunder')
  )?.ply;

  const scored: Array<{ ply: number; score: number; force: boolean }> = [];

  for (const m of moves) {
    const isSwing =
      (m.winProbBefore >= 55 && m.winProbAfter <= 45) ||
      (m.winProbBefore <= 45 && m.winProbAfter >= 55);
    const isCandidate =
      m.classification === 'brilliant' ||
      m.classification === 'great' ||
      m.classification === 'tricky' ||
      m.classification === 'miss' ||
      m.classification === 'blunder' ||
      (m.classification === 'mistake' && m.winProbLoss >= 14) ||
      m.ply === firstOutOfBookError;

    if (!isCandidate) continue;

    let score = m.winProbLoss;
    let force = false;

    if (m.classification === 'brilliant') {
      score += 40;
      force = true;
    } else if (m.classification === 'great') {
      score += 28 + (m.secondBestGap ?? 0) * 0.5;
    } else if (m.classification === 'tricky') {
      score += 22;
    } else if (m.classification === 'miss') {
      score += 18;
    } else if (m.classification === 'blunder') {
      score += 14;
    }

    if (isSwing) score += 20;
    if (m.ply === firstOutOfBookError) score += 16;

    scored.push({ ply: m.ply, score, force });
  }

  scored.sort((a, b) => b.score - a.score);

  const picked: number[] = [];
  for (const item of scored) {
    if (picked.length >= MAX_KEY_MOMENTS) break;
    const tooClose = picked.some((p) => Math.abs(p - item.ply) <= 1);
    if (tooClose && !item.force && item.score < 45) continue;
    picked.push(item.ply);
  }

  if (picked.length < MAX_KEY_MOMENTS) {
    for (const item of scored) {
      if (picked.length >= MAX_KEY_MOMENTS) break;
      if (!picked.includes(item.ply)) picked.push(item.ply);
    }
  }

  return picked.sort((a, b) => a - b);
}

/**
 * Builds a complete GameReviewSummary given an ImportedGame and per-position engine evaluations.
 * `positionEvals` must have length `game.moves.length + 1` (index 0 = initial position,
 * index k = position after ply k).
 */
export function buildGameReview(
  game: ImportedGame,
  positionEvals: EngineEvalResult[],
  depthPreset: ReviewDepthPresetId = 'balanced',
  engineLabel = 'Stockfish 19 Lite'
): GameReviewSummary {
  const preset = REVIEW_DEPTH_PRESETS[depthPreset];
  const fens = [game.initialFen, ...game.moves.map((m) => m.fenAfter)];
  const matchedOpening = matchOpeningByFens(fens) ?? game.opening ?? null;
  const bookPlies = getBookPliesByFens(fens);

  const whiteCounts = emptyCounts();
  const blackCounts = emptyCounts();
  const whiteAccEntries: PlayerAccuracyEntry[] = [];
  const blackAccEntries: PlayerAccuracyEntry[] = [];
  let whiteNonBookMoves = 0;
  let blackNonBookMoves = 0;
  const analyzedMoves: AnalyzedMove[] = [];

  const evalSeries: GameReviewSummary['evalSeries'] = [];
  const initLine = positionEvals[0]?.lines[0];
  const initScore: EngineScore = initLine?.score ?? { type: 'cp', value: 25 };
  evalSeries.push({
    ply: 0,
    score: initScore,
    winProb: wdlToWinProbability(initLine?.wdl, initScore),
    barPercent: evalToBarPercent(initScore),
  });

  let prevMaterialDiff = 0;
  let prevWasBlunderOrMistake = false;

  for (let i = 0; i < game.moves.length; i++) {
    const move = game.moves[i];
    if (!move) break;
    const prevMove = i > 0 ? game.moves[i - 1] : undefined;
    const evalBefore: EngineEvalResult = positionEvals[i] ?? {
      fen: move.fenBefore,
      depth: preset.depth,
      lines: [{ multipv: 1, depth: preset.depth, score: { type: 'cp', value: 0 }, pv: [] }],
    };
    const evalAfterRes = positionEvals[i + 1];
    const evalAfterLine = evalAfterRes?.lines[0];
    const evalAfterScore: EngineScore = move.isCheckmate
      ? { type: 'mate', value: 0 }
      : evalAfterLine?.score ?? evalBefore.lines[0]?.score ?? { type: 'cp', value: 0 };

    const effectiveAfterScore: EngineScore = move.isCheckmate
      ? { type: 'mate', value: move.color === 'white' ? 1 : -1 }
      : evalAfterScore;

    const isBook = move.ply <= bookPlies;
    const cls = classifyMove({
      move,
      prevMove,
      evalBefore,
      evalAfterScore: effectiveAfterScore,
      evalAfterWdl: move.isCheckmate ? undefined : evalAfterLine?.wdl,
      evalAfterResult: move.isCheckmate ? undefined : evalAfterRes,
      prevMaterialDiff,
      isBook,
      prevMoveWasBlunderOrMistake: prevWasBlunderOrMistake,
      brilliantOptions: {
        ratingAware: true,
        playerRating: move.color === 'white' ? game.white.rating : game.black.rating,
      },
    });

    const line1 = evalBefore.lines[0];
    const bestLineSan = line1?.pv ? uciLineToSan(move.fenBefore, line1.pv, 6) : [];
    const bestMoveSan = bestLineSan[0];
    const refutationLineSan =
      !move.isCheckmate && evalAfterLine?.pv
        ? uciLineToSan(move.fenAfter, evalAfterLine.pv, 5)
        : [];

    const coach = buildCoachFeedback(
      move,
      cls.classification,
      bestMoveSan,
      bestLineSan,
      move.isCheckmate ? '#' : formatScore(effectiveAfterScore),
      prevWasBlunderOrMistake,
      matchedOpening?.name,
      {
        evalBefore: line1?.score,
        evalAfter: effectiveAfterScore,
        bestPvUci: line1?.pv,
        refutationPvUci: evalAfterLine?.pv,
        refutationLineSan,
        isDubiousBook: cls.isDubiousBook,
      }
    );

    const accEntry: PlayerAccuracyEntry = {
      accuracy: cls.moveAccuracy,
      winProbBeforeWhite: cls.winProbBefore,
      winProbAfterWhite: cls.winProbAfter,
      isBook: cls.classification === 'book',
    };

    if (move.color === 'white') {
      whiteCounts[cls.classification] += 1;
      whiteAccEntries.push(accEntry);
      if (cls.classification !== 'book') whiteNonBookMoves += 1;
    } else {
      blackCounts[cls.classification] += 1;
      blackAccEntries.push(accEntry);
      if (cls.classification !== 'book') blackNonBookMoves += 1;
    }

    analyzedMoves.push({
      ply: move.ply,
      moveNumber: move.moveNumber,
      color: move.color,
      san: move.san,
      uci: move.uci,
      from: move.from,
      to: move.to,
      classification: cls.classification,
      isDubiousBook: cls.isDubiousBook,
      evalBefore: line1?.score ?? { type: 'cp', value: 0 },
      evalAfter: effectiveAfterScore,
      winProbBefore: cls.winProbBefore,
      winProbAfter: cls.winProbAfter,
      winProbLoss: cls.winProbLoss,
      bestMoveUci: cls.bestMoveUci,
      bestMoveSan,
      bestLineSan,
      secondBestGap: cls.secondBestGap,
      moveAccuracy: cls.moveAccuracy,
      isKeyMoment: false,
      coach,
    });

    evalSeries.push({
      ply: move.ply,
      score: effectiveAfterScore,
      winProb: cls.winProbAfter,
      barPercent: move.isCheckmate
        ? move.color === 'white'
          ? 100
          : 0
        : evalToBarPercent(effectiveAfterScore),
    });

    prevMaterialDiff = move.materialDiff;
    prevWasBlunderOrMistake =
      cls.classification === 'blunder' ||
      cls.classification === 'mistake' ||
      cls.classification === 'miss';
  }

  const keyMomentPlies = selectKeyMomentPlies(analyzedMoves, bookPlies);
  const keyMomentSet = new Set(keyMomentPlies);
  for (const m of analyzedMoves) {
    m.isKeyMoment = keyMomentSet.has(m.ply);
  }

  const whiteAccuracy = aggregatePlayerAccuracy(whiteAccEntries, {
    totalPlies: game.moves.length,
  });
  const blackAccuracy = aggregatePlayerAccuracy(blackAccEntries, {
    totalPlies: game.moves.length,
  });

  const summary: GameReviewSummary = {
    gameId: game.id,
    depthPreset,
    targetDepth: preset.depth,
    engineLabel,
    reviewedAt: new Date().toISOString(),
    opening: matchedOpening,
    whiteAccuracy,
    blackAccuracy,
    whiteEstimatedRating: estimateGameRating({
      accuracy: whiteAccuracy,
      nonBookMoves: whiteNonBookMoves,
      resultScore: resultScoreForColor(game.result, 'white'),
      baselineRating: game.white.rating,
      opponentRating: game.black.rating,
      timeControlCategory: game.timeControl?.category,
    }),
    blackEstimatedRating: estimateGameRating({
      accuracy: blackAccuracy,
      nonBookMoves: blackNonBookMoves,
      resultScore: resultScoreForColor(game.result, 'black'),
      baselineRating: game.black.rating,
      opponentRating: game.white.rating,
      timeControlCategory: game.timeControl?.category,
    }),
    whiteCounts,
    blackCounts,
    keyMomentPlies,
    evalSeries,
    moves: analyzedMoves,
  };

  summary.gameNarrative = buildGameNarrative(summary, game);
  return summary;
}

/**
 * Move classifications that trigger an automatic stop during Chess.com-style
 * Game Review "Next" auto-play.
 */
export const REVIEW_STOP_CLASSIFICATIONS: ReadonlySet<MoveClassification> = new Set([
  'brilliant',
  'great',
  'tricky',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
]);

/**
 * Returns the sorted plies where Chess.com-style Game Review "Next" auto-play
 * should stop: either side's mistakes/blunders/misses/inaccuracies/great/brilliant
 * moves, dubious book moves, key moments, the last opening book move, and the final move.
 */
export function getReviewStopPlies(review: GameReviewSummary): number[] {
  if (review.moves.length === 0) return [];

  let lastBookPly = 0;
  const stops = new Set<number>();

  for (const m of review.moves) {
    if (m.classification === 'book') {
      lastBookPly = Math.max(lastBookPly, m.ply);
    }
    if (
      REVIEW_STOP_CLASSIFICATIONS.has(m.classification) ||
      m.isKeyMoment ||
      m.isDubiousBook
    ) {
      stops.add(m.ply);
    }
  }

  if (lastBookPly > 0) {
    stops.add(lastBookPly);
  }

  const finalMove = review.moves[review.moves.length - 1];
  if (finalMove) {
    stops.add(finalMove.ply);
  }

  return Array.from(stops).sort((a, b) => a - b);
}

/** Returns the next Chess.com-style review stop strictly after `currentPly`, or `null`. */
export function getNextReviewStopPly(review: GameReviewSummary, currentPly: number): number | null {
  const stops = getReviewStopPlies(review);
  for (const ply of stops) {
    if (ply > currentPly) return ply;
  }
  return null;
}

/** Returns the previous Chess.com-style review stop strictly before `currentPly`, or `null`. */
export function getPrevReviewStopPly(review: GameReviewSummary, currentPly: number): number | null {
  const stops = getReviewStopPlies(review);
  for (let i = stops.length - 1; i >= 0; i--) {
    const ply = stops[i]!;
    if (ply < currentPly) return ply;
  }
  return null;
}

export interface ClassifyVariationMoveInput {
  move: ParsedMove;
  prevMove?: ParsedMove;
  /** Optional FEN chain from starting position through `move.fenAfter` to recognize opening book moves. */
  fenHistory?: string[];
  evalBefore: EngineEvalResult;
  evalAfter: EngineEvalResult;
  prevMoveWasBlunderOrMistake?: boolean;
  playerRating?: number;
}

export interface VariationClassificationResult {
  classification: MoveClassification;
  isDubiousBook?: boolean;
  evalBefore: EngineScore;
  evalAfter: EngineScore;
  winProbBefore: number;
  winProbAfter: number;
  winProbLoss: number;
  bestMoveUci?: string;
  bestMoveSan?: string;
  bestLineSan: string[];
  secondBestGap?: number;
  moveAccuracy: number;
}

/**
 * Classifies an interactive "What-If" variation move using the same full engine
 * pipeline as Game Review (`classifyMove`), including book recognition, stalemate/draw
 * handling, checkmate, mate transitions, SEE sacrifices (`Brilliant`), and MultiPV-2 `Great`.
 */
export function classifyVariationMove(
  input: ClassifyVariationMoveInput
): VariationClassificationResult {
  const {
    move,
    prevMove,
    fenHistory,
    evalBefore,
    evalAfter,
    prevMoveWasBlunderOrMistake = false,
    playerRating,
  } = input;

  const line1 = evalBefore.lines[0];
  const afterLine = evalAfter.lines[0];

  let effectiveAfterScore: EngineScore;
  if (move.isCheckmate) {
    effectiveAfterScore = { type: 'mate', value: move.color === 'white' ? 1 : -1 };
  } else if (afterLine?.score) {
    effectiveAfterScore = afterLine.score;
  } else if (inspectPositionForReview(move.fenAfter).isDraw) {
    effectiveAfterScore = { type: 'cp', value: 0 };
  } else {
    effectiveAfterScore = line1?.score ?? { type: 'cp', value: 0 };
  }

  let isBook = false;
  if (fenHistory && fenHistory.length >= 2) {
    const bookPlies = getBookPliesByFens(fenHistory);
    isBook = bookPlies >= fenHistory.length - 1;
  }

  const prevMaterialDiff =
    prevMove?.materialDiff ?? computeMaterialFromFen(move.fenBefore)?.materialDiff ?? 0;

  const cls = classifyMove({
    move,
    prevMove,
    evalBefore,
    evalAfterScore: effectiveAfterScore,
    evalAfterWdl: move.isCheckmate ? undefined : afterLine?.wdl,
    evalAfterResult: move.isCheckmate ? undefined : evalAfter,
    prevMaterialDiff,
    isBook,
    prevMoveWasBlunderOrMistake,
    brilliantOptions: {
      ratingAware: true,
      playerRating,
    },
  });

  const bestLineSan = line1?.pv ? uciLineToSan(move.fenBefore, line1.pv, 6) : [];
  const bestMoveSan = bestLineSan[0];

  return {
    classification: cls.classification,
    isDubiousBook: cls.isDubiousBook,
    evalBefore: line1?.score ?? { type: 'cp', value: 0 },
    evalAfter: effectiveAfterScore,
    winProbBefore: cls.winProbBefore,
    winProbAfter: cls.winProbAfter,
    winProbLoss: cls.winProbLoss,
    bestMoveUci: cls.bestMoveUci,
    bestMoveSan,
    bestLineSan,
    secondBestGap: cls.secondBestGap,
    moveAccuracy: cls.moveAccuracy,
  };
}
