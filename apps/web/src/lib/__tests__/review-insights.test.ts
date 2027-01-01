import { describe, expect, it } from 'vitest';
import {
  buildGameReview,
  parseFenGame,
  parsePgnGame,
  type EngineEvalResult,
  type GameReviewSummary,
  type ImportedGame,
} from '@project-brilliant/chess-core';
import {
  classifyPhaseGrade,
  computeBoardMixedness,
  computePhaseAccuracy,
  computeTaperedPhase,
  detectGamePhaseBoundaries,
  getKeyMoments,
  isBackrankSparse,
  isEndgamePosition,
} from '../review-insights';

function uniformEvals(game: ImportedGame, cp = 20): EngineEvalResult[] {
  const fens = [game.initialFen, ...game.moves.map((m) => m.fenAfter)];
  return fens.map((fen, idx) => ({
    fen,
    depth: 14,
    lines: [
      {
        multipv: 1,
        depth: 14,
        score: { type: 'cp', value: cp },
        pv: game.moves[idx] ? [game.moves[idx]!.uci] : [],
      },
    ],
  }));
}

describe('Hardened Open / Mid / End phase detection and grading', () => {
  it('checks home-color backrank sparsity without being fooled by invading enemy pieces', () => {
    // Black has only k+r+r (3 own pieces) on rank 8, PLUS a White rook invading e8 -> still sparse!
    expect(isBackrankSparse('r3Rrk1/pppp1ppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQ - 0 1')).toBe(true);
    // Starting position: 8 pieces on rank 8 and 8 on rank 1 -> not sparse
    expect(isBackrankSparse('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toBe(false);
  });

  it('distinguishes heavy queen middlegames from real endgames using tapered material phase', () => {
    // Q+R+B vs Q+R+B (6 pieces, tapered phase = 14) -> Middlegame, NOT Endgame
    const qrbFen = '5rk1/5ppp/8/4q3/4Q3/8/5PPP/2B2RK1 w - - 0 30'.replace('5rk1', '2b2rk1');
    expect(computeTaperedPhase(qrbFen)).toBe(14);
    expect(isEndgamePosition(qrbFen)).toBe(false);

    // Queenless R+R+B vs R+R+N (6 pieces, tapered phase = 10) -> Endgame
    const queenlessFen = 'r1n2rk1/5ppp/8/8/8/8/5PPP/R1B2RK1 w - - 0 30';
    expect(computeTaperedPhase(queenlessFen)).toBe(10);
    expect(isEndgamePosition(queenlessFen)).toBe(true);

    // Q+R vs Q+R (4 pieces, tapered phase = 12) -> Major-piece Endgame (<= 4 pieces)
    const qrFen = '5rk1/5ppp/8/4q3/4Q3/8/5PPP/5RK1 w - - 0 35';
    expect(isEndgamePosition(qrFen)).toBe(true);
  });

  it('detects interlocked middlegames via board mixedness even without trades', () => {
    const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    expect(computeBoardMixedness(startFen)).toBe(0);

    // Deeply interlocked middlegame pawns & pieces across ranks 3-6
    const closedMidFen = 'r2q1rk1/pp2bppp/2npbn2/2p1p3/2P1P3/2NPBN2/PP2BPPP/R2Q1RK1 w - - 0 12';
    expect(computeBoardMixedness(closedMidFen)).toBeGreaterThan(80);
  });

  it('handles custom endgame starting FENs cleanly (Open=null, Mid=null, End=scored)', () => {
    const pgn = [
      '[FEN "4k3/8/8/8/8/8/4P3/4K2R w K - 0 1"]',
      '[SetUp "1"]',
      '1. Rh7 Kf8 2. Kf2 Kg8 3. Ra7 Kf8 *',
    ].join('\n');
    const game = parsePgnGame(pgn);
    const review = buildGameReview(game, uniformEvals(game, 500), 'fast');
    const phases = computePhaseAccuracy(game, review);

    expect(phases.boundaries).toEqual({ openingEnd: 0, endgameStart: 1 });
    expect(phases.white.opening).toBeNull();
    expect(phases.white.middlegame).toBeNull();
    expect(phases.white.endgame).not.toBeNull();
    expect(phases.black.endgame).not.toBeNull();
  });

  it('starts Endgame on the move AFTER the trade that enters the endgame (never on the transition checkmate)', () => {
    // Q+R+N vs Q+R+N has tapered phase 14 (Middlegame). 1. Qxd5 reduces phase to 10 (Endgame),
    // so ply 1 (Qxd5) stays Middlegame and Endgame begins at ply 2 (Re5).
    const pgn = [
      '[FEN "4r1k1/ppp2ppp/2n5/3q4/3Q4/2N5/PPP2PPP/4R1K1 w - - 0 20"]',
      '[SetUp "1"]',
      '1. Qxd5 Re5 2. Qd2 Kf8 *',
    ].join('\n');
    const game = parsePgnGame(pgn);
    const review = buildGameReview(game, uniformEvals(game, 100), 'fast');
    const bounds = detectGamePhaseBoundaries(game, review);

    expect(bounds.openingEnd).toBe(0);
    expect(bounds.endgameStart).toBe(2);

    const phases = computePhaseAccuracy(game, review);
    expect(phases.white.middlegame).not.toBeNull();
    expect(phases.white.endgame).not.toBeNull();
    expect(phases.black.middlegame).toBeNull();
    expect(phases.black.endgame).not.toBeNull();
  });

  it('grades pure book openings honestly as book instead of brilliant, and caps blundered phases', () => {
    expect(
      classifyPhaseGrade(100, {
        moveCount: 5,
        bookOnly: true,
        hasDubiousBook: false,
        blunders: 0,
        mistakes: 0,
        brilliants: 0,
      })
    ).toBe('book');

    // A phase with 1 blunder can never earn brilliant/great/best/excellent
    expect(
      classifyPhaseGrade(91, {
        moveCount: 6,
        bookOnly: false,
        hasDubiousBook: false,
        blunders: 1,
        mistakes: 0,
        brilliants: 0,
      })
    ).toBe('good');

    // A phase with 2 blunders is capped at mistake
    expect(
      classifyPhaseGrade(82, {
        moveCount: 10,
        bookOnly: false,
        hasDubiousBook: false,
        blunders: 2,
        mistakes: 0,
        brilliants: 0,
      })
    ).toBe('mistake');

    // Clean 97% phase with >=4 non-book moves earns brilliant
    expect(
      classifyPhaseGrade(97, {
        moveCount: 5,
        bookOnly: false,
        hasDubiousBook: false,
        blunders: 0,
        mistakes: 0,
        brilliants: 0,
      })
    ).toBe('brilliant');
  });

  it('includes tricky moves in getKeyMoments fallback', () => {
    const fakeReview = {
      keyMomentPlies: [],
      moves: [
        {
          ply: 11,
          moveNumber: 6,
          color: 'white',
          san: 'Ng5',
          uci: 'f3g5',
          from: 'f3',
          to: 'g5',
          classification: 'tricky',
          evalBefore: { type: 'cp', value: 20 },
          evalAfter: { type: 'cp', value: -10 },
          winProbBefore: 52,
          winProbAfter: 49,
          winProbLoss: 3,
          bestLineSan: ['d4'],
          moveAccuracy: 85,
          isKeyMoment: false,
          coach: { headline: 'Ng5 is tricky!', explanation: 'Sharp.', bestLineSan: ['d4'], spokenText: 'Tricky.' },
        },
      ],
    } as unknown as GameReviewSummary;
    expect(getKeyMoments(fakeReview).map((m) => m.ply)).toEqual([11]);
    // Smoke-check parseFenGame import doesn't fail on standard FEN
    expect(parseFenGame('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1').moves).toHaveLength(0);
  });
});
