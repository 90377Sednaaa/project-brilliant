import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { makeSquare } from 'chessops/util';
import { buildCoachFeedback } from './coach.js';
import {
  REVIEW_DEPTH_PRESETS,
  evalToBarPercent,
  evalToWinProbability,
  formatScore,
  winProbForColor,
} from './engine.js';
import { getBookPlies } from './openings.js';
import { uciLineToSan } from './pgn.js';
import { CLASSIFICATION_ORDER } from './themes.js';
import type {
  AnalyzedMove,
  ClassificationCounts,
  Color,
  EngineEvalResult,
  EngineScore,
  GameReviewSummary,
  ImportedGame,
  MoveClassification,
  ParsedMove,
  ReviewDepthPresetId,
} from './types.js';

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
    lines: [{ multipv: 1, depth, score, pv }],
  };
}

/**
 * Returns true when a position warrants a targeted MultiPV >= 2 refinement pass
 * to detect `Brilliant (!!)` and `Great (!)` moves after a fast MultiPV 1 pass.
 * Strictly a superset of the `brilliant` and `great` conditions in `classifyMove`.
 */
export function needsMultiPvRefinement(input: {
  move: ParsedMove;
  evalBefore: EngineEvalResult;
  evalAfterScore: EngineScore;
  isBook: boolean;
}): boolean {
  const { move, evalBefore, evalAfterScore, isBook } = input;
  if (isBook || move.isCheckmate) return false;
  if (evalBefore.lines.length >= 2) return false;

  const line1 = evalBefore.lines[0];
  if (!line1) return false;

  const winProbBefore = evalToWinProbability(line1.score);
  const winProbAfter = evalToWinProbability(evalAfterScore);
  const moverBefore = winProbForColor(winProbBefore, move.color);
  const moverAfter = winProbForColor(winProbAfter, move.color);
  const winProbLoss = Math.max(0, Math.round((moverBefore - moverAfter) * 10) / 10);
  const bestMoveUci = line1.pv[0];
  const playedTopMove = bestMoveUci ? normalizeUci(bestMoveUci) === normalizeUci(move.uci) : false;

  return (playedTopMove || winProbLoss <= 2.0) && moverBefore <= 92 && moverAfter >= 35;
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
  return Math.max(0, Math.min(100, Math.round(acc * 10) / 10));
}

/**
 * Aggregates per-move accuracies into a game accuracy percentage [0..100].
 * Blends simple mean with volatility-weighted penalty so critical blunders register clearly.
 */
export function aggregatePlayerAccuracy(moveAccuracies: number[]): number {
  const valid = moveAccuracies.filter((v) => Number.isFinite(v));
  if (valid.length === 0) return 100;
  const mean = valid.reduce((a, b) => a + b, 0) / valid.length;
  const harmonic =
    valid.reduce((a, b) => a + 1 / Math.max(5, b), 0) / valid.length;
  const harmonicMean = 1 / harmonic;
  return Math.max(0, Math.min(100, Math.round(((mean * 0.65 + harmonicMean * 0.35)) * 10) / 10));
}

function estimateGameRating(accuracy: number, baselineRating?: number): number {
  const base = baselineRating ?? 1200;
  // Smooth mapping anchored around player's rating so 90%+ feels strong and 50% feels low
  const delta = (accuracy - 72) * 14;
  return Math.max(200, Math.min(3200, Math.round((base + delta) / 25) * 25));
}

function isSacrificeMove(move: ParsedMove, prevMaterialDiff: number): boolean {
  const moverSign = move.color === 'white' ? 1 : -1;
  const matBefore = prevMaterialDiff * moverSign;
  const matAfter = move.materialDiff * moverSign;
  // Move leaves the mover behind in material OR deliberately offers a piece onto an attacked square
  if (matAfter <= matBefore - 2) return true;

  try {
    const setup = parseFen(move.fenAfter);
    if (!setup.isOk) return false;
    const posRes = Chess.fromSetup(setup.value);
    if (!posRes.isOk) return false;
    const pos = posRes.value;
    const file = move.to.charCodeAt(0) - 97;
    const rank = Number(move.to[1]) - 1;
    const sq = rank * 8 + file;
    const movedRole = pos.board.getRole(sq);
    if (!movedRole || movedRole === 'pawn' || movedRole === 'king') return false;
    const enemyColor: Color = move.color === 'white' ? 'black' : 'white';
    if (pos.board.get(sq)?.color !== move.color) return false;
    const occupied = pos.board.occupied;
    const attackers = pos.kingAttackers(sq, enemyColor, occupied);
    if (attackers.isEmpty()) return false;
    const defenders = pos.kingAttackers(sq, move.color, occupied);
    if (defenders.isEmpty() && matAfter < matBefore) return true;
    return (
      (attackers.size() > defenders.size() && matAfter <= 0) ||
      (matAfter < matBefore && matAfter <= 0)
    );
  } catch {
    return false;
  }
}

export interface ClassifyMoveInput {
  move: ParsedMove;
  evalBefore: EngineEvalResult;
  evalAfterScore: EngineScore;
  prevMaterialDiff: number;
  isBook: boolean;
  prevMoveWasBlunderOrMistake: boolean;
}

export function classifyMove(input: ClassifyMoveInput): {
  classification: MoveClassification;
  winProbBefore: number;
  winProbAfter: number;
  winProbLoss: number;
  secondBestGap?: number;
  bestMoveUci?: string;
  moveAccuracy: number;
} {
  const { move, evalBefore, evalAfterScore, prevMaterialDiff, isBook, prevMoveWasBlunderOrMistake } = input;
  const line1 = evalBefore.lines[0];
  const line2 = evalBefore.lines[1];

  const scoreBefore: EngineScore = line1?.score ?? { type: 'cp', value: 0 };
  const winProbBefore = evalToWinProbability(scoreBefore);
  const winProbAfter = move.isCheckmate
    ? move.color === 'white'
      ? 100
      : 0
    : evalToWinProbability(evalAfterScore);

  const moverBefore = winProbForColor(winProbBefore, move.color);
  const moverAfter = winProbForColor(winProbAfter, move.color);
  const winProbLoss = Math.max(0, Math.round((moverBefore - moverAfter) * 10) / 10);
  const moveAccuracy = moveAccuracyFromWinLoss(winProbLoss);

  const bestMoveUci = line1?.pv[0];
  const playedTopMove = bestMoveUci ? normalizeUci(bestMoveUci) === normalizeUci(move.uci) : false;

  const secondBestGap =
    line1 && line2
      ? Math.max(
          0,
          Math.round(
            (winProbForColor(evalToWinProbability(line1.score), move.color) -
              winProbForColor(evalToWinProbability(line2.score), move.color)) *
              10
          ) / 10
        )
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

  if (isBook && winProbLoss <= 4) {
    return {
      classification: 'book',
      winProbBefore,
      winProbAfter,
      winProbLoss,
      secondBestGap,
      bestMoveUci,
      moveAccuracy: Math.max(moveAccuracy, 92),
    };
  }

  // Brilliant: top/near-top move, real piece sacrifice, non-trivial position, still solid/winning
  if (
    (playedTopMove || winProbLoss <= 1.8) &&
    moverBefore >= 30 &&
    moverBefore <= 92 &&
    moverAfter >= 52 &&
    isSacrificeMove(move, prevMaterialDiff) &&
    (secondBestGap === undefined || secondBestGap >= 5)
  ) {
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

  // Great: only winning/saving move where second-best drops significantly
  if (
    (playedTopMove || winProbLoss <= 1.2) &&
    secondBestGap !== undefined &&
    secondBestGap >= 15 &&
    moverBefore <= 92 &&
    moverAfter >= 35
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

  let classification: MoveClassification;
  if (playedTopMove || winProbLoss <= 0.6) {
    classification = 'best';
  } else if (winProbLoss <= 2.8) {
    classification = 'excellent';
  } else if (winProbLoss <= 6.5) {
    classification = 'good';
  } else if (winProbLoss <= 12.5) {
    classification = 'inaccuracy';
  } else if (prevMoveWasBlunderOrMistake && winProbLoss >= 14 && moverAfter >= 35) {
    classification = 'miss';
  } else if (winProbLoss <= 22.5) {
    classification = 'mistake';
  } else {
    classification = 'blunder';
  }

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
  const bookPlies = getBookPlies(game.moves.map((m) => m.san), 16);

  const whiteCounts = emptyCounts();
  const blackCounts = emptyCounts();
  const whiteAccs: number[] = [];
  const blackAccs: number[] = [];
  const analyzedMoves: AnalyzedMove[] = [];
  const keyMomentPlies: number[] = [];

  const evalSeries: GameReviewSummary['evalSeries'] = [];
  const initScore: EngineScore = positionEvals[0]?.lines[0]?.score ?? { type: 'cp', value: 25 };
  evalSeries.push({
    ply: 0,
    score: initScore,
    winProb: evalToWinProbability(initScore),
    barPercent: evalToBarPercent(initScore),
  });

  let prevMaterialDiff = 0;
  let prevWasBlunderOrMistake = false;

  for (let i = 0; i < game.moves.length; i++) {
    const move = game.moves[i];
    if (!move) break;
    const evalBefore: EngineEvalResult = positionEvals[i] ?? {
      fen: move.fenBefore,
      depth: preset.depth,
      lines: [{ multipv: 1, depth: preset.depth, score: { type: 'cp', value: 0 }, pv: [] }],
    };
    const evalAfterRes = positionEvals[i + 1];
    const evalAfterScore: EngineScore = move.isCheckmate
      ? { type: 'mate', value: move.color === 'white' ? 0 : 0 }
      : evalAfterRes?.lines[0]?.score ?? evalBefore.lines[0]?.score ?? { type: 'cp', value: 0 };

    const effectiveAfterScore: EngineScore = move.isCheckmate
      ? { type: 'mate', value: move.color === 'white' ? 1 : -1 }
      : evalAfterScore;

    const isBook = move.ply <= bookPlies;
    const cls = classifyMove({
      move,
      evalBefore,
      evalAfterScore: effectiveAfterScore,
      prevMaterialDiff,
      isBook,
      prevMoveWasBlunderOrMistake: prevWasBlunderOrMistake,
    });

    const line1 = evalBefore.lines[0];
    const bestLineSan = line1?.pv ? uciLineToSan(move.fenBefore, line1.pv, 6) : [];
    const bestMoveSan = bestLineSan[0];

    const coach = buildCoachFeedback(
      move,
      cls.classification,
      bestMoveSan,
      bestLineSan,
      move.isCheckmate ? '#' : formatScore(effectiveAfterScore),
      prevWasBlunderOrMistake,
      game.opening?.name
    );

    const isKeyMoment =
      cls.classification === 'brilliant' ||
      cls.classification === 'great' ||
      cls.classification === 'miss' ||
      cls.classification === 'blunder' ||
      (cls.classification === 'mistake' && cls.winProbLoss >= 18);

    if (isKeyMoment) keyMomentPlies.push(move.ply);

    if (move.color === 'white') {
      whiteCounts[cls.classification] += 1;
      if (cls.classification !== 'book') whiteAccs.push(cls.moveAccuracy);
    } else {
      blackCounts[cls.classification] += 1;
      if (cls.classification !== 'book') blackAccs.push(cls.moveAccuracy);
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
      isKeyMoment,
      coach,
    });

    evalSeries.push({
      ply: move.ply,
      score: effectiveAfterScore,
      winProb: cls.winProbAfter,
      barPercent: move.isCheckmate ? (move.color === 'white' ? 100 : 0) : evalToBarPercent(effectiveAfterScore),
    });

    prevMaterialDiff = move.materialDiff;
    prevWasBlunderOrMistake = cls.classification === 'blunder' || cls.classification === 'mistake';
  }

  const whiteAccuracy = aggregatePlayerAccuracy(whiteAccs);
  const blackAccuracy = aggregatePlayerAccuracy(blackAccs);

  return {
    gameId: game.id,
    depthPreset,
    targetDepth: preset.depth,
    engineLabel,
    reviewedAt: new Date().toISOString(),
    opening: game.opening ?? null,
    whiteAccuracy,
    blackAccuracy,
    whiteEstimatedRating: estimateGameRating(whiteAccuracy, game.white.rating),
    blackEstimatedRating: estimateGameRating(blackAccuracy, game.black.rating),
    whiteCounts,
    blackCounts,
    keyMomentPlies,
    evalSeries,
    moves: analyzedMoves,
  };
}
