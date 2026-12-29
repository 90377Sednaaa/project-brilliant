import { describe, expect, it, vi } from 'vitest';
import {
  BOT_ROSTER,
  BOT_TIERS,
  BotTransport,
  DEFAULT_ARROW_HUE,
  DEFAULT_ARROW_OPACITY,
  DEFAULT_HIGHLIGHT_OPACITY,
  GameSession,
  HumanizedStockfishBot,
  LocalTransport,
  SAMPLE_GAME_PGN,
  arrowColorForHue,
  buildBoardArrowGeometry,
  buildGameReview,
  chessComCallbackToGame,
  computeBotWinStars,
  computeMaterialFromFen,
  getBotBestStars,
  getBotProfile,
  getBotTierStarSummary,
  getStartingFen,
  getTotalBotStars,
  pickBookMove,
  squareToBoardPoint,
  classifyMove,
  deriveForcedPositionEval,
  inspectPositionForReview,
  needsMultiPvRefinement,
  normalizeFenPositionKey,
  decodeTcn,
  evalToBarPercent,
  evalToWinProbability,
  formatScore,
  getCheckColorForFen,
  getLegalDests,
  highlightAlphaForOpacity,
  matchOpening,
  normalizeArrowOpacity,
  normalizeHighlightOpacity,
  parseChessComTimestamps,
  parseFenGame,
  parsePgnGame,
  parseUciInfoLine,
  sanToSpokenText,
  selectHumanizedMove,
  moveAccuracyFromWinLoss,
  MAX_KEY_MOMENTS,
  aggregatePlayerAccuracy,
  applyGarbageTimeCpBackstop,
  classifyMateTransition,
  detectMoveMotifs,
  detectVerifiedSacrifice,
  estimateGameRating,
  getBookPlies,
  selectKeyMomentPlies,
  validateCoachResponseSan,
  wdlToWinProbability,
  parseTimeControl,
  applyMoveToFen,
  buildParsedMoveFromFen,
  classifyVariationMove,
  getReviewStopPlies,
  getNextReviewStopPly,
  getPrevReviewStopPly,
  PUZZLE_CATALOG,
  LESSON_CATALOG,
  LESSON_TRACKS,
  PIECE_SETS,
  SOUND_PACKS,
  buildRushPuzzleQueue,
  computeLessonStars,
  getOfflineOpeningContinuations,
  getPieceAssetUrl,
  pickNextRatedPuzzle,
  puzzleToImportedGame,
  updatePuzzleElo,
  validateLessonMove,
  validatePuzzleMove,
  buildCoachPrompt,
  BYOK_PROVIDER_PRESETS,
  buildGeminiThinkingParams,
  buildOpenAiThinkingParams,
  createByokCoachProvider,
  inferByokProviderPreset,
  validateByokEndpointUrl,
} from '../index.js';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { parseUci } from 'chessops/util';
import type { AiCoachRequest, BotBanterTrigger, EngineAdapter, EngineEvalResult, EngineLine } from '../types.js';

const REAL_TCN_190011007216 =
  'mCYQbsZJgvJCsC0SkA!Tlt5ZpxSKoETCtCZIvK9RnD8!jzICftRzemCsmlsdld7BheBaK191e819t3!389aBclBl';
const REAL_TS_190011007216 =
  '5972,5949,5837,5906,5814,5834,5798,5636,5736,5572,5637,5278,5518,5253,5470,5050,5454,5044,5376,4838,5126,4777,5020,4740,4867,4474,4813,4451,4689,4450,4677,4376,4643,4357,4619,4339,4573,4313,4420,4285,4406,4198,4385,4174,4385';

describe('TCN decoder & Chess.com callback import', () => {
  it('decodes the real 88-char TCN string from Chess.com game 190011007216', () => {
    const decoded = decodeTcn(REAL_TCN_190011007216);
    expect(decoded).toHaveLength(44);
    expect(decoded[0]?.uci).toBe('e2e4');
    expect(decoded[1]?.uci).toBe('c7c6');
    expect(decoded[21]?.uci).toBe('e8g8'); // Black castles kingside
    expect(decoded[34]?.uci).toBe('e5f7');
    expect(decoded[43]?.uci).toBe('d4d2');
  });

  it('parses Chess.com moveTimestamps into remaining and elapsed seconds', () => {
    const clocks = parseChessComTimestamps(REAL_TS_190011007216, 600, 0);
    expect(clocks.length).toBeGreaterThanOrEqual(44);
    expect(clocks[0]).toEqual({ remainingSec: 597.2, elapsedSec: 2.8 });
    expect(clocks[1]).toEqual({ remainingSec: 594.9, elapsedSec: 5.1 });
  });

  it('reconstructs full ImportedGame with SAN, castling, clocks, checkmate, and opening', () => {
    const game = chessComCallbackToGame({
      game: {
        id: 190011007216,
        moveList: REAL_TCN_190011007216,
        moveTimestamps: REAL_TS_190011007216,
        pgnHeaders: {
          Event: 'Live Chess',
          Site: 'Chess.com',
          Date: '2026.12.18',
          White: 'FarawayMonkey',
          Black: '90377Sedna',
          Result: '0-1',
          ECO: 'B10',
          WhiteElo: 564,
          BlackElo: 582,
          TimeControl: '600',
          Termination: '90377Sedna won by checkmate',
        },
      },
    });

    expect(game.moves).toHaveLength(44);
    expect(game.moves[8]?.san).toBe('c4'); // 5. c4
    expect(game.moves[9]?.san).toBe('Nf6'); // 5... Nf6
    expect(game.moves[21]?.san).toBe('O-O');
    expect(game.moves[34]?.san).toBe('Nxf7'); // 18. Nxf7
    expect(game.moves[35]?.san).toBe('Rxf7'); // 18... Rxf7
    expect(game.moves[42]?.san).toBe('Bd2'); // 22. Bd2
    expect(game.moves[43]?.san).toBe('Qxd2#'); // 22... Qxd2#
    expect(game.moves[43]?.isCheckmate).toBe(true);
    expect(game.opening?.eco).toBe('B10');
    expect(game.opening?.name.toLowerCase()).toContain('caro-kann');
    expect(game.moves[0]?.clockRemainingSec).toBe(597.2);
    expect(game.timeControl?.category).toBe('rapid');
  });
});

describe('PGN / FEN & Opening matcher', () => {
  it('matches Caro-Kann Defense Two Knights Attack offline', () => {
    const match = matchOpening(['e4', 'c6', 'Nc3', 'd5', 'Nf3', 'dxe4', 'Nxe4']);
    expect(match).not.toBeNull();
    expect(match?.name.toLowerCase()).toContain('caro-kann');
  });

  it('parses SAMPLE_GAME_PGN with clocks and material snapshots', () => {
    const game = parsePgnGame(SAMPLE_GAME_PGN, { source: 'sample' });
    expect(game.moves).toHaveLength(44);
    expect(game.white.name).toBe('FarawayMonkey');
    expect(game.black.name).toBe('90377Sedna');
    expect(game.moves[0]?.clockRemainingSec).toBe(597.2);
    expect(game.moves[35]?.materialDiff).toBeLessThan(0); // Black way up material after 18... Rxf7
    expect(getLegalDests(game.initialFen).get('e2')).toContain('e4');
  });

  it('parses raw FEN into analyzable ImportedGame', () => {
    const game = parseFenGame('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1');
    expect(game.source).toBe('fen');
    expect(game.moves).toHaveLength(0);
    expect(game.initialFen).toContain('4P3');
  });
});

describe('Engine helpers & Game Review classification', () => {
  it('normalizes UCI info scores to White perspective', () => {
    const lineWhite = parseUciInfoLine(
      'info depth 18 multipv 1 score cp 125 nodes 42000 pv e2e4 e7e5',
      'white'
    );
    expect(lineWhite?.score).toEqual({ type: 'cp', value: 125 });

    const lineBlack = parseUciInfoLine(
      'info depth 18 multipv 1 score cp 125 nodes 42000 pv c7c6 d2d4',
      'black'
    );
    expect(lineBlack?.score).toEqual({ type: 'cp', value: -125 });

    const mateBlack = parseUciInfoLine('info depth 12 score mate 2 pv d4d2', 'black');
    expect(mateBlack?.score).toEqual({ type: 'mate', value: -2 });
    expect(formatScore(mateBlack!.score)).toBe('-M2');
    expect(evalToBarPercent(mateBlack!.score)).toBe(0);
    expect(evalToBarPercent({ type: 'mate', value: 3 })).toBe(100);
    expect(evalToWinProbability({ type: 'cp', value: 0 })).toBeCloseTo(50, 1);
  });

  it('classifies best, great, miss, blunder, and book moves cleanly', () => {
    const game = parsePgnGame('1. e4 e5 2. Qh5 Nc6 3. Bc4 g6 4. Qf3 Nf6 *');
    const e1: EngineEvalResult = {
      fen: game.moves[2]!.fenBefore,
      depth: 18,
      lines: [
        { multipv: 1, depth: 18, score: { type: 'cp', value: 450 }, pv: ['g1f3', 'b8c6'] },
        { multipv: 2, depth: 18, score: { type: 'cp', value: 20 }, pv: ['d2d3', 'g8f6'] },
      ],
    };
    const blunderRes = classifyMove({
      move: game.moves[2]!,
      evalBefore: e1,
      evalAfterScore: { type: 'cp', value: -220 },
      prevMaterialDiff: 0,
      isBook: false,
      prevMoveWasBlunderOrMistake: false,
    });
    expect(blunderRes.classification).toBe('blunder');

    const greatRes = classifyMove({
      move: { ...game.moves[2]!, uci: 'g1f3' },
      evalBefore: e1,
      evalAfterScore: { type: 'cp', value: 450 },
      prevMaterialDiff: 0,
      isBook: false,
      prevMoveWasBlunderOrMistake: false,
    });
    expect(greatRes.classification).toBe('great');

    const missRes = classifyMove({
      move: game.moves[2]!,
      evalBefore: {
        fen: game.moves[2]!.fenBefore,
        depth: 18,
        lines: [{ multipv: 1, depth: 18, score: { type: 'cp', value: 350 }, pv: ['g1f3'] }],
      },
      evalAfterScore: { type: 'cp', value: 20 },
      prevMaterialDiff: 0,
      isBook: false,
      prevMoveWasBlunderOrMistake: true,
    });
    expect(missRes.classification).toBe('miss');

    const bookRes = classifyMove({
      move: game.moves[0]!,
      evalBefore: {
        fen: game.moves[0]!.fenBefore,
        depth: 18,
        lines: [{ multipv: 1, depth: 18, score: { type: 'cp', value: 30 }, pv: ['e2e4'] }],
      },
      evalAfterScore: { type: 'cp', value: 25 },
      prevMaterialDiff: 0,
      isBook: true,
      prevMoveWasBlunderOrMistake: false,
    });
    expect(bookRes.classification).toBe('book');
  });

  it('builds a full GameReviewSummary with bounded accuracy and coach explanations', () => {
    const game = parsePgnGame('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 *');
    const evals: EngineEvalResult[] = [game.initialFen, ...game.moves.map((m) => m.fenAfter)].map(
      (fen, idx) => ({
        fen,
        depth: 14,
        lines: [
          {
            multipv: 1,
            depth: 14,
            score: { type: 'cp', value: idx === 5 ? -180 : 25 },
            pv: ['a7a6'],
          },
        ],
      })
    );
    const summary = buildGameReview(game, evals, 'fast', 'Stockfish 19 Lite');
    expect(summary.whiteAccuracy).toBeGreaterThanOrEqual(0);
    expect(summary.whiteAccuracy).toBeLessThanOrEqual(100);
    expect(summary.blackAccuracy).toBeGreaterThanOrEqual(0);
    expect(summary.blackAccuracy).toBeLessThanOrEqual(100);
    expect(summary.moves).toHaveLength(game.moves.length);
    expect(summary.evalSeries).toHaveLength(game.moves.length + 1);
    expect(summary.moves[0]?.coach.spokenText.length).toBeGreaterThan(10);
  });
});

describe('Board arrow geometry and hue', () => {
  const numbers = (path: string) =>
    Array.from(path.matchAll(/-?\d+(?:\.\d+)?/g), (match) => Number(match[0]));

  it('bends a b1-c3 knight arrow into an L: two squares first, then one square', () => {
    const geo = buildBoardArrowGeometry({ orig: 'b1', dest: 'c3', brush: 'best' }, 'white');
    expect(geo).not.toBeNull();
    // b1 offset 36u up (150,714) -> b3 elbow (150,550) -> neck (214,550) toward c3 tip (250,550)
    expect(numbers(geo!.shaftPath)).toEqual([150, 714, 150, 550, 214, 550]);
    expect(numbers(geo!.headPath)).toEqual([250, 550, 214, 576, 214, 524]);
  });

  it('bends a horizontal-first knight arrow (g1-e2) with the same L logic', () => {
    const geo = buildBoardArrowGeometry({ orig: 'g1', dest: 'e2', brush: 'best' }, 'white');
    expect(geo).not.toBeNull();
    // g1 offset 36u left (614,750) -> e1 elbow (450,750) -> neck (450,686) toward e2 tip (450,650)
    expect(numbers(geo!.shaftPath)).toEqual([614, 750, 450, 750, 450, 686]);
    expect(numbers(geo!.headPath)).toEqual([450, 650, 476, 686, 424, 686]);
  });

  it('keeps the knight L shape when the board is flipped for Black', () => {
    const geo = buildBoardArrowGeometry({ orig: 'b1', dest: 'c3', brush: 'best' }, 'black');
    expect(geo).not.toBeNull();
    // b1 offset 36u down (650,86) -> b3 elbow (650,250) -> neck (586,250) toward c3 tip (550,250)
    expect(numbers(geo!.shaftPath)).toEqual([650, 86, 650, 250, 586, 250]);
  });

  it('keeps straight arrows straight with 36% start offset and tip at destination center', () => {
    const geo = buildBoardArrowGeometry({ orig: 'e2', dest: 'e4', brush: 'best' }, 'white');
    expect(geo).not.toBeNull();
    // e2 offset 36u up (450,614) -> neck (450,486); head tip at e4 center (450,450)
    expect(numbers(geo!.shaftPath)).toEqual([450, 614, 450, 486]);
    expect(numbers(geo!.headPath)).toEqual([450, 450, 476, 486, 424, 486]);
    expect(geo!.outlinePath.trim().endsWith('Z')).toBe(true);
    expect(geo!.originPoint).toEqual({ x: 450, y: 614 });
  });

  it('produces a closed seamless outlinePath and originPoint for knight arrows', () => {
    const geo = buildBoardArrowGeometry({ orig: 'b1', dest: 'c3', brush: 'whatif' }, 'white');
    expect(geo).not.toBeNull();
    expect(geo!.outlinePath.trim().endsWith('Z')).toBe(true);
    expect(geo!.outlinePath.startsWith('M ')).toBe(true);
    expect(geo!.originPoint).toEqual({ x: 150, y: 714 });
  });

  it('maps annotation squares to the 800x800 board in both orientations', () => {
    expect(squareToBoardPoint('e4', 'white')).toEqual({ x: 450, y: 450 });
    expect(squareToBoardPoint('e4', 'black')).toEqual({ x: 350, y: 350 });
    expect(squareToBoardPoint('z9', 'white')).toBeNull();
  });

  it('derives the checked king color directly from the FEN position', () => {
    expect(getCheckColorForFen(getStartingFen())).toBe(false);
    // Black queen delivers checkmate to White king on e1 -> highlight White's tile only.
    expect(getCheckColorForFen('rnb1kbnr/pppp1ppp/8/4p3/7q/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 2')).toBe('white');
    // Scholar's mate checks Black king on e8 -> highlight Black's tile only.
    const scholarsMate = parsePgnGame('1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# *');
    expect(getCheckColorForFen(scholarsMate.moves[6]!.fenAfter)).toBe('black');
    // Rook giving check on the seventh rank to White king, not checkmate.
    expect(getCheckColorForFen('4k3/8/8/8/8/8/4r3/4K3 w - - 0 1')).toBe('white');
    // Invalid FEN never throws or lights a king.
    expect(getCheckColorForFen('not-a-fen')).toBe(false);
  });

  it('clamps right-click highlight opacity to the 10–90% slider range', () => {
    expect(normalizeHighlightOpacity(DEFAULT_HIGHLIGHT_OPACITY)).toBe(0.42);
    expect(normalizeHighlightOpacity(0)).toBe(0.1);
    expect(normalizeHighlightOpacity(2)).toBe(0.9);
    expect(normalizeHighlightOpacity(0.637)).toBe(0.64);
    expect(normalizeHighlightOpacity(Number.NaN)).toBe(0.42);
  });

  it('maps red-tile intensity to high-alpha red that never turns brown on green squares', () => {
    expect(highlightAlphaForOpacity(0.1)).toBe(0.72);
    expect(highlightAlphaForOpacity(0.9)).toBe(1);
    expect(highlightAlphaForOpacity(DEFAULT_HIGHLIGHT_OPACITY)).toBe(0.83);
    expect(highlightAlphaForOpacity(0)).toBe(0.72);
    expect(highlightAlphaForOpacity(2)).toBe(1);
  });

  it('clamps arrow opacity to the 20–100% slider range', () => {
    expect(DEFAULT_ARROW_OPACITY).toBe(0.6);
    expect(normalizeArrowOpacity(DEFAULT_ARROW_OPACITY)).toBe(0.6);
    expect(normalizeArrowOpacity(0)).toBe(0.2);
    expect(normalizeArrowOpacity(0.2)).toBe(0.2);
    expect(normalizeArrowOpacity(2)).toBe(1);
    expect(normalizeArrowOpacity(1)).toBe(1);
    expect(normalizeArrowOpacity(0.637)).toBe(0.64);
    expect(normalizeArrowOpacity(Number.NaN)).toBe(0.6);
    expect(normalizeArrowOpacity(Number.POSITIVE_INFINITY)).toBe(0.6);
    expect(normalizeArrowOpacity(Number.NEGATIVE_INFINITY)).toBe(0.6);
  });

  it('maps hue to the best-move arrow while preserving fixed What-If/threat colors', () => {
    expect(arrowColorForHue(DEFAULT_ARROW_HUE)).toBe('#79c142');
    expect(arrowColorForHue(94)).toBe('#79c142');
    expect(arrowColorForHue(210)).toBe('#4282c1');
    expect(arrowColorForHue(210, 'best')).toBe('#4282c1');
    expect(arrowColorForHue(210, 'whatif')).toBe('#27c6bb');
    expect(arrowColorForHue(210, 'threat')).toBe('#e85b52');
    expect(arrowColorForHue(Number.NaN)).toBe('#79c142');
  });
});

describe('TTS spoken text & GameSession/LocalTransport', () => {
  it('formats SAN moves into natural spoken English', () => {
    expect(sanToSpokenText('Nxf7+')).toBe('Knight takes f7, check');
    expect(sanToSpokenText('O-O')).toBe('Castles kingside');
    expect(sanToSpokenText('O-O-O')).toBe('Castles queenside');
    expect(sanToSpokenText('e8=Q#')).toBe('e8, promotes to queen, checkmate');
  });

  it('plays Fool’s Mate cleanly through GameSession + LocalTransport', async () => {
    const session = new GameSession('local-test', new LocalTransport());
    await session.start();
    expect(await session.submitMove('f2f3')).toBe(true);
    expect(await session.submitMove('e7e5')).toBe(true);
    expect(await session.submitMove('g2g4')).toBe(true);
    expect(await session.submitMove('d8h4')).toBe(true);
    const snap = session.getSnapshot();
    expect(snap.status).toBe('checkmate');
    expect(snap.winner).toBe('black');
    expect(snap.moves).toHaveLength(4);
    session.dispose();
  });
});

function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

const ALL_BANTER_TRIGGERS: BotBanterTrigger[] = [
  'greeting',
  'opening',
  'capture',
  'check',
  'blunder',
  'brilliant',
  'quiet',
  'botWin',
  'playerWin',
  'draw',
];

describe('Phase 2.1 Bots & BotTransport', () => {
  it('defines 50 bots (10 per tier) in ascending Elo order with full banter and legal bookLines', async () => {
    expect(BOT_ROSTER).toHaveLength(50);
    expect(BOT_ROSTER[0]?.rating).toBe(250);
    expect(BOT_ROSTER[BOT_ROSTER.length - 1]?.rating).toBe(3200);

    for (const tier of BOT_TIERS) {
      expect(BOT_ROSTER.filter((b) => b.tier === tier.id)).toHaveLength(10);
    }

    const ids = new Set(BOT_ROSTER.map((b) => b.id));
    expect(ids.size).toBe(50);

    for (let i = 1; i < BOT_ROSTER.length; i++) {
      expect(BOT_ROSTER[i]!.rating).toBeGreaterThan(BOT_ROSTER[i - 1]!.rating);
    }

    for (const bot of BOT_ROSTER) {
      for (const trigger of ALL_BANTER_TRIGGERS) {
        expect(bot.banter[trigger]?.length ?? 0).toBeGreaterThan(0);
      }
      for (const line of bot.bookLines ?? []) {
        const session = new GameSession(`book-${bot.id}`, new LocalTransport());
        await session.start();
        for (const uci of line) {
          const ok = await session.submitMove(uci);
          expect(ok, `Expected ${uci} in ${bot.id} book line [${line.join(' ')}] to be legal`).toBe(true);
        }
        session.dispose();
      }
    }
  });

  it('computes 3-star bot ratings, migrates legacy records, and aggregates tier/total stars', () => {
    expect(computeBotWinStars(0, 0)).toBe(3);
    expect(computeBotWinStars(1, 0)).toBe(2);
    expect(computeBotWinStars(0, 2)).toBe(2);
    expect(computeBotWinStars(1, 1)).toBe(2);
    expect(computeBotWinStars(2, 1)).toBe(1);
    expect(computeBotWinStars(3, 0)).toBe(1);
    expect(computeBotWinStars(0, 5)).toBe(1);

    expect(getBotBestStars(undefined)).toBe(0);
    expect(getBotBestStars({ wins: 1, losses: 0, draws: 0, beatenFriendly: true, beatenChallenge: false })).toBe(2);
    expect(getBotBestStars({ wins: 1, losses: 0, draws: 0, beatenFriendly: true, beatenChallenge: true })).toBe(3);
    expect(getBotBestStars({ wins: 1, losses: 0, draws: 0, beatenFriendly: true, beatenChallenge: false, bestStars: 3 })).toBe(3);
    expect(getBotBestStars({ wins: 1, losses: 0, draws: 0, beatenFriendly: true, beatenChallenge: false, bestStars: 1 })).toBe(1);

    const stats = {
      pip: { wins: 1, losses: 0, draws: 0, beatenFriendly: true, beatenChallenge: false, bestStars: 3 as const },
      milo: { wins: 1, losses: 0, draws: 0, beatenFriendly: true, beatenChallenge: false, bestStars: 1 as const },
      clara: { wins: 1, losses: 0, draws: 0, beatenFriendly: true, beatenChallenge: false },
    };
    expect(getBotTierStarSummary('beginner', stats)).toEqual({ earned: 4, max: 30, beaten: 2, total: 10 });
    expect(getBotTierStarSummary('intermediate', stats)).toEqual({ earned: 2, max: 30, beaten: 1, total: 10 });
    expect(getTotalBotStars(stats)).toEqual({ earned: 6, max: 150, beaten: 3, total: 50 });
  });

  it('returns legal opening book moves within bookDepth and null past it or off-book', () => {
    const clara = getBotProfile('clara');
    const startFen = getStartingFen();
    const move1 = pickBookMove(clara, startFen, [], createSeededRng(42));
    expect(move1).not.toBeNull();
    expect(['e2e4', 'd2d4']).toContain(move1);

    const offBook = pickBookMove(clara, startFen, ['h2h4'], createSeededRng(42));
    expect(offBook).toBeNull();

    const beyondDepth = pickBookMove(
      clara,
      'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2',
      ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5'],
      createSeededRng(42)
    );
    expect(beyondDepth).toBeNull();
  });

  it('selects top engine line for Apex, varies for Pip/Mateo, and falls back legally on empty lines', () => {
    const startFen = getStartingFen();
    const apex = getBotProfile('apex');
    const pip = getBotProfile('pip');
    const mateo = getBotProfile('mateo');

    const lines: EngineLine[] = [
      { multipv: 1, depth: 10, score: { type: 'cp', value: 40 }, pv: ['e2e4'] },
      { multipv: 2, depth: 10, score: { type: 'cp', value: 20 }, pv: ['d2d4'] },
      { multipv: 3, depth: 10, score: { type: 'cp', value: 5 }, pv: ['g1f3'] },
      { multipv: 4, depth: 10, score: { type: 'cp', value: -20 }, pv: ['c2c4'] },
    ];

    const apexRng = createSeededRng(1);
    for (let i = 0; i < 15; i++) {
      expect(selectHumanizedMove(apex, startFen, lines, apexRng)).toBe('e2e4');
    }

    const mateoRng = createSeededRng(7);
    const mateoMoves = new Set<string>();
    for (let i = 0; i < 30; i++) {
      mateoMoves.add(selectHumanizedMove(mateo, startFen, lines, mateoRng));
    }
    expect(mateoMoves.size).toBeGreaterThan(1);

    const pipRng = createSeededRng(123);
    const pipMoves = new Set<string>();
    for (let i = 0; i < 30; i++) {
      pipMoves.add(selectHumanizedMove(pip, startFen, lines, pipRng));
    }
    expect(pipMoves.size).toBeGreaterThan(2);

    const fallback = selectHumanizedMove(apex, startFen, [], createSeededRng(1));
    expect(fallback.length).toBeGreaterThanOrEqual(4);
    expect(getLegalDests(startFen).get(fallback.slice(0, 2))).toContain(fallback.slice(2, 4));
  });

  it('plays automatically via BotTransport as Black and as White, and aborts cleanly on dispose', async () => {
    const mockEngine = (replyUci: string): EngineAdapter => ({
      id: 'mock',
      label: 'Mock',
      isMultiThreaded: false,
      init: async () => {},
      analyze: async (req) => ({
        fen: req.fen,
        depth: req.depth,
        lines: [{ multipv: 1, depth: req.depth, score: { type: 'cp', value: 0 }, pv: [replyUci] }],
      }),
      stop: () => {},
      dispose: () => {},
    });

    // Human as White → bot responds as Black
    const botBlack = new HumanizedStockfishBot(getBotProfile('apex'), mockEngine('c7c5'), createSeededRng(1));
    const sessionW = new GameSession(
      'bot-test-w',
      new BotTransport({ botColor: 'black', botEngine: botBlack, thinkDelayScale: 0 })
    );
    await sessionW.start();
    expect(await sessionW.submitMove('e2e4')).toBe(true);
    await new Promise((r) => setTimeout(r, 20));
    expect(sessionW.getSnapshot().moves.map((m) => m.uci)).toEqual(['e2e4', 'c7c5']);
    sessionW.dispose();

    // Human as Black → bot makes move 1 on start()
    const botWhite = new HumanizedStockfishBot(getBotProfile('apex'), mockEngine('d2d4'), createSeededRng(2));
    const sessionB = new GameSession(
      'bot-test-b',
      new BotTransport({ botColor: 'white', botEngine: botWhite, thinkDelayScale: 0 })
    );
    await sessionB.start();
    await new Promise((r) => setTimeout(r, 20));
    expect(sessionB.getSnapshot().moves.map((m) => m.uci)).toEqual(['d2d4']);
    sessionB.dispose();

    // Dispose aborts in-flight search without emitting late moves
    let lateResolve: ((val: EngineEvalResult) => void) | null = null;
    const slowEngine: EngineAdapter = {
      id: 'slow',
      label: 'Slow',
      isMultiThreaded: false,
      init: async () => {},
      analyze: (req) =>
        new Promise((resolve, reject) => {
          lateResolve = resolve;
          req.signal?.addEventListener('abort', () => reject(new Error('Analysis cancelled')));
        }),
      stop: () => {},
      dispose: () => {},
    };
    const slowBot = new HumanizedStockfishBot(getBotProfile('apex'), slowEngine, createSeededRng(3));
    const sessionSlow = new GameSession(
      'bot-test-abort',
      new BotTransport({ botColor: 'white', botEngine: slowBot, thinkDelayScale: 0 })
    );
    await sessionSlow.start();
    sessionSlow.dispose();
    lateResolve?.({
      fen: getStartingFen(),
      depth: 10,
      lines: [{ multipv: 1, depth: 10, score: { type: 'cp', value: 0 }, pv: ['e2e4'] }],
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(sessionSlow.getSnapshot().moves).toHaveLength(0);
  });

  it('normalizes castling UCI, handles resign(color), and detects threefold repetition draw', async () => {
    // Castling e1g1 & e8g8
    const castleSession = new GameSession('castle-test', new LocalTransport(), {
      initialMoves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5'],
    });
    await castleSession.start();
    expect(await castleSession.submitMove('e1g1')).toBe(true);
    expect(await castleSession.submitMove('g8f6')).toBe(true);
    expect(await castleSession.submitMove('d2d3')).toBe(true);
    expect(await castleSession.submitMove('e8g8')).toBe(true);
    const castleMoves = castleSession.getSnapshot().moves;
    expect(castleMoves[6]?.uci).toBe('e1g1');
    expect(castleMoves[6]?.san).toBe('O-O');
    expect(castleMoves[9]?.uci).toBe('e8g8');
    expect(castleMoves[9]?.san).toBe('O-O');
    castleSession.dispose();

    // resign('white') sets winner === 'black' even when it is Black's turn, and LocalTransport preserves winner
    const resignSession = new GameSession('resign-test', new LocalTransport());
    await resignSession.start();
    await resignSession.submitMove('e2e4'); // now Black's turn
    await resignSession.resign('white');
    expect(resignSession.getSnapshot().status).toBe('resigned');
    expect(resignSession.getSnapshot().winner).toBe('black');
    resignSession.dispose();

    // Threefold repetition → draw
    const repSession = new GameSession('rep-test', new LocalTransport());
    await repSession.start();
    const cycle = ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8'];
    for (const uci of cycle) {
      expect(await repSession.submitMove(uci)).toBe(true);
    }
    expect(repSession.getSnapshot().status).toBe('draw');
    repSession.dispose();
  });
});


describe('Audit regression tests', () => {
  it('guards NaN/Infinity in engine & accuracy helpers and avoids -0', () => {
    expect(moveAccuracyFromWinLoss(Number.NaN)).toBe(0);
    expect(aggregatePlayerAccuracy([Number.NaN, 90, 80])).toBeGreaterThan(80);
    expect(evalToWinProbability({ type: 'cp', value: Number.NaN })).toBe(50);
    expect(evalToBarPercent({ type: 'cp', value: Number.POSITIVE_INFINITY })).toBe(50);
    expect(formatScore({ type: 'cp', value: Number.NaN })).toBe('—');
    const line = parseUciInfoLine('info depth 12 multipv 1 score cp 0 pv e7e5', 'black');
    expect(line).not.toBeNull();
    expect(Object.is(line!.score.value, -0)).toBe(false);
    expect(line!.score.value).toBe(0);
  });

  it('rejects odd-length TCN and invalid time controls', () => {
    expect(() => decodeTcn('abc')).toThrow(/Invalid TCN length/);
    expect(parseTimeControl('600+abc')).toBeUndefined();
    expect(parseTimeControl('600+-5')).toBeUndefined();
    expect(parseTimeControl('600+5')?.incrementSeconds).toBe(5);
  });

  it('handles MM:SS clk comments and en passant captures in applyMoveToFen', () => {
    const pgn = '[Event "Test"]\n[Result "*"]\n\n1. e4 {[%clk 09:58]} d5 {[%clk 09:57.5]} *';
    const g = parsePgnGame(pgn);
    expect(g.moves[0]?.clockRemainingSec).toBe(598);
    expect(g.moves[1]?.clockRemainingSec).toBe(597.5);
    const epFen = 'rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3';
    const epRes = applyMoveToFen(epFen, 'e5', 'd6');
    expect(epRes?.isCapture).toBe(true);
  });

  it('validates square coordinates case-insensitively and rejects malformed squares', () => {
    expect(squareToBoardPoint('e4x', 'white')).toBeNull();
    expect(squareToBoardPoint('E4', 'white')).not.toBeNull();
    expect(buildBoardArrowGeometry({ orig: 'e4', dest: 'E4' }, 'white')).toBeNull();
  });

  it('handles edge SAN in TTS', () => {
    expect(sanToSpokenText('e8Q+')).toContain('promotes to queen');
    expect(sanToSpokenText('xe4')).toBe('Pawn takes e4');
    expect(sanToSpokenText('Nbd2')).toBe('Knight on b to d2');
  });

  it('clamps non-finite/fractional bot stars safely', () => {
    expect(getBotBestStars({ wins: 1, losses: 0, draws: 0, beatenFriendly: true, beatenChallenge: false, bestStars: 2.9 as 2 })).toBe(2);
    expect(getBotBestStars({ wins: 1, losses: 0, draws: 0, beatenFriendly: false, beatenChallenge: false, bestStars: Number.NaN as 0 })).toBe(0);
  });

  it('flags an active GameSession on timeout without marking it resigned', async () => {
    const session = new GameSession('flag-test', new LocalTransport());
    await session.start();
    await session.flag('white');
    const snap = session.getSnapshot();
    expect(snap.status).toBe('timeout');
    expect(snap.winner).toBe('black');
    session.dispose();
  });

  it('computes material balance and captured pieces directly from a FEN', () => {
    const startMat = computeMaterialFromFen(getStartingFen());
    expect(startMat).not.toBeNull();
    expect(startMat!.materialDiff).toBe(0);
    expect(startMat!.capturedByWhite).toEqual([]);
    expect(startMat!.capturedByBlack).toEqual([]);

    // After Black loses queen and one pawn (White is +10)
    const mat = computeMaterialFromFen('rnb1kbnr/pppp1ppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    expect(mat).not.toBeNull();
    expect(mat!.materialDiff).toBe(10);
    expect(mat!.capturedByWhite).toContain('queen');
    expect(mat!.capturedByWhite).toContain('pawn');
    expect(computeMaterialFromFen('not-a-fen')).toBeNull();
  });
});

describe('Review optimization helpers', () => {
  it('normalizes FEN keys to the first 4 fields for deduplication', () => {
    const a = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';
    const b = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 4 12';
    expect(normalizeFenPositionKey(a)).toBe(normalizeFenPositionKey(b));
    expect(normalizeFenPositionKey(a)).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3');
  });

  it('detects checkmate, stalemate, insufficient material, forced moves, and pawn promotions', () => {
    // Fool's mate (checkmate)
    const mate = inspectPositionForReview('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3');
    expect(mate.isTerminal).toBe(true);
    expect(mate.isCheckmate).toBe(true);
    expect(mate.isDraw).toBe(false);

    // Classic stalemate: Black king on h8, White Q on f7, K on g6
    const realStale = inspectPositionForReview('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
    expect(realStale.isTerminal).toBe(true);
    expect(realStale.isDraw).toBe(true);
    expect(realStale.isCheckmate).toBe(false);

    // Insufficient material: K vs K
    const insuff = inspectPositionForReview('4k3/8/8/8/8/8/8/4K3 w - - 0 1');
    expect(insuff.isTerminal).toBe(true);
    expect(insuff.isDraw).toBe(true);

    // Single legal king move: Black king on a8 checked by White rook on a1, White king on b6 controls a7/b7
    const forced = inspectPositionForReview('k7/8/1K6/8/8/8/8/R7 b - - 0 1');
    expect(forced.isTerminal).toBe(false);
    expect(forced.legalMoveCount).toBe(1);
    expect(forced.singleLegalMoveUci).toBe('a8b8');

    // Pure promotion with blocked king (only pawn on a7 can push to a8 -> 4 promotion choices, not forced)
    const blockedPromo = inspectPositionForReview('8/P7/8/8/8/7k/6r1/7K w - - 0 1');
    expect(blockedPromo.legalMoveCount).toBeGreaterThan(1);
    expect(blockedPromo.singleLegalMoveUci).toBeUndefined();
  });

  it('derives forced position eval from the next ply and prepends the forced UCI move', () => {
    const nextEval: EngineEvalResult = {
      fen: '1k6/8/1K6/8/8/8/8/R7 w - - 1 2',
      depth: 18,
      lines: [{ multipv: 1, depth: 18, score: { type: 'mate', value: 1 }, pv: ['a1a8'] }],
    };
    const derived = deriveForcedPositionEval(nextEval, 'k7/8/1K6/8/8/8/8/R7 b - - 0 1', 'a8b8');
    expect(derived.depth).toBe(18);
    expect(derived.lines[0]?.score).toEqual({ type: 'mate', value: 1 });
    expect(derived.lines[0]?.pv).toEqual(['a8b8', 'a1a8']);
  });

  it('flags MultiPV refinement only for strong non-book MultiPV=1 candidates', () => {
    const g = parsePgnGame(SAMPLE_GAME_PGN);
    const mv = g.moves[0]!;
    const evalBefore: EngineEvalResult = {
      fen: mv.fenBefore,
      depth: 18,
      lines: [{ multipv: 1, depth: 18, score: { type: 'cp', value: 30 }, pv: [mv.uci] }],
    };

    expect(
      needsMultiPvRefinement({
        move: mv,
        evalBefore,
        evalAfterScore: { type: 'cp', value: 25 },
        isBook: false,
      })
    ).toBe(true);

    // Book moves skipped
    expect(
      needsMultiPvRefinement({
        move: mv,
        evalBefore,
        evalAfterScore: { type: 'cp', value: 25 },
        isBook: true,
      })
    ).toBe(false);

    // Already MultiPV >= 2 skipped
    expect(
      needsMultiPvRefinement({
        move: mv,
        evalBefore: {
          ...evalBefore,
          lines: [
            evalBefore.lines[0]!,
            { multipv: 2, depth: 18, score: { type: 'cp', value: 10 }, pv: ['d2d4'] },
          ],
        },
        evalAfterScore: { type: 'cp', value: 25 },
        isBook: false,
      })
    ).toBe(false);

    // Clear blunder skipped
    expect(
      needsMultiPvRefinement({
        move: mv,
        evalBefore: {
          ...evalBefore,
          lines: [{ multipv: 1, depth: 18, score: { type: 'cp', value: 30 }, pv: ['d2d4'] }],
        },
        evalAfterScore: { type: 'cp', value: -400 },
        isBook: false,
      })
    ).toBe(false);
  });
});

describe('Puzzles & Opening Explorer core', () => {
  it('validates 100% of PUZZLE_CATALOG FENs, legal move sequences, and mate finishes', () => {
    expect(PUZZLE_CATALOG.length).toBeGreaterThanOrEqual(48);
    const seen = new Set<string>();
    const failures: string[] = [];

    for (const p of PUZZLE_CATALOG) {
      if (seen.has(p.id)) failures.push(`${p.id}: duplicate id`);
      seen.add(p.id);
      if (p.moves.length < 2 || p.moves.length % 2 !== 0) {
        failures.push(`${p.id}: moves length must be even and >= 2 (got ${p.moves.length})`);
        continue;
      }
      const setup = parseFen(p.fen);
      if (!setup.isOk) {
        failures.push(`${p.id}: invalid FEN (${p.fen})`);
        continue;
      }
      const posRes = Chess.fromSetup(setup.value);
      if (!posRes.isOk) {
        failures.push(`${p.id}: illegal position (${p.fen})`);
        continue;
      }
      const pos = posRes.value;
      let ok = true;
      for (let i = 0; i < p.moves.length; i++) {
        const uci = p.moves[i]!;
        let mv = parseUci(uci);
        if (!mv || !pos.isLegal(mv)) {
          failures.push(`${p.id}: illegal move[${i}] ${uci} in ${p.fen}`);
          ok = false;
          break;
        }
        pos.play(mv);
      }
      if (ok && p.themes.includes('mateIn1') && !pos.isCheckmate()) {
        failures.push(`${p.id}: tagged mateIn1 but final position is not checkmate`);
      }
      if (ok && p.themes.includes('mateIn2') && p.moves.length < 4 && !pos.isCheckmate()) {
        // mateIn2 setup puzzles with 2 plies should not falsely claim immediate mate
      }
    }

    expect(failures).toEqual([]);
  });

  it('computes puzzle Elo updates, queue sorting, move validation, alternate mates, and review export', () => {
    const win = updatePuzzleElo(1000, 1200, true);
    expect(win.delta).toBeGreaterThan(10);
    expect(win.nextRating).toBeGreaterThan(1000);

    const loss = updatePuzzleElo(1000, 800, false);
    expect(loss.delta).toBeLessThan(-10);
    expect(loss.nextRating).toBeLessThan(1000);

    const rush = buildRushPuzzleQueue(PUZZLE_CATALOG);
    expect(rush[0]!.rating).toBeLessThanOrEqual(rush[rush.length - 1]!.rating);

    const next = pickNextRatedPuzzle(PUZZLE_CATALOG, 600, ['pb-001'], 'mateIn1');
    expect(next.themes).toContain('mateIn1');
    expect(next.id).not.toBe('pb-001');

    // Exact match on Scholar's mate
    const scholars = PUZZLE_CATALOG.find((p) => p.id === 'pb-002')!;
    const afterSetup = applyMoveToFen(scholars.fen, 'd7', 'd6')!;
    const good = validatePuzzleMove(afterSetup.fen, scholars.moves[1]!, 'h5', 'f7');
    expect(good.correct).toBe(true);
    expect(good.isCheckmate).toBe(true);
    const bad = validatePuzzleMove(afterSetup.fen, scholars.moves[1]!, 'h5', 'e2');
    expect(bad.correct).toBe(false);

    // Alternate immediate mate accepted on back-rank rook mate (Ra8# vs expected Rb8#)
    const altMate = validatePuzzleMove('6k1/5ppp/8/8/8/8/5PPP/RR4K1 w - - 0 1', 'a1a8', 'b1', 'b8');
    expect(altMate.correct).toBe(true);
    expect(altMate.isAlternateMate).toBe(true);

    const imported = puzzleToImportedGame(scholars);
    expect(imported.moves).toHaveLength(2);
    expect(imported.headers['ViewerColor']).toBe('white');
  });

  it('returns offline ECO continuations with valid UCIs from starting position and Caro-Kann', () => {
    const start = getOfflineOpeningContinuations([], getStartingFen());
    expect(start.moves.length).toBeGreaterThanOrEqual(4);
    expect(start.moves.map((m) => m.san)).toContain('e4');
    expect(start.moves.map((m) => m.san)).toContain('d4');
    expect(start.moves.find((m) => m.san === 'e4')?.uci).toBe('e2e4');

    const afterE4 = applyMoveToFen(getStartingFen(), 'e2', 'e4')!;
    const afterC6 = applyMoveToFen(afterE4.fen, 'c7', 'c6')!;
    const ck = getOfflineOpeningContinuations(['e4', 'c6'], afterC6.fen);
    expect(ck.opening?.eco).toBe('B10');
    expect(ck.moves.map((m) => m.san)).toContain('d4');
  });

  it('uses Project Brilliant HD as default piece set, keeps Brilliant Classic, and defaults to Classic Board AGPL-3.0+ sounds', () => {
    expect(PIECE_SETS[0]?.id).toBe('brilliant-hd');
    expect(PIECE_SETS.some((s) => s.id === 'brilliant-classic')).toBe(true);
    expect(getPieceAssetUrl('brilliant-hd', 'wQ')).toBe('/pieces/brilliant-hd/wQ.webp');
    expect(getPieceAssetUrl('brilliant-classic', 'bK')).toBe('/pieces/brilliant-classic/bK.svg');
    expect(SOUND_PACKS[0]?.id).toBe('classic');
    expect(SOUND_PACKS.every((p) => (p.id as string) !== 'standard' && (p.id as string) !== 'chesscom')).toBe(true);
  });

  it('validates every interactive lesson FEN, setup move, and solution sequence via chessops', () => {
    expect(LESSON_TRACKS.length).toBe(4);
    expect(LESSON_CATALOG.length).toBeGreaterThanOrEqual(12);

    const ids = new Set<string>();
    for (const lesson of LESSON_CATALOG) {
      expect(ids.has(lesson.id), `Duplicate lesson id ${lesson.id}`).toBe(false);
      ids.add(lesson.id);
      expect(lesson.steps.length).toBeGreaterThanOrEqual(2);
      expect(lesson.takeaways.length).toBeGreaterThanOrEqual(2);

      for (const step of lesson.steps) {
        const setup = parseFen(step.fen);
        expect(setup.isOk, `Invalid FEN in ${lesson.id}/${step.id}`).toBe(true);
        if (!setup.isOk) continue;
        const pos = Chess.fromSetup(setup.value);
        expect(pos.isOk, `Illegal position in ${lesson.id}/${step.id}`).toBe(true);

        let fen = step.fen;
        if (step.setupMove) {
          const res = applyMoveToFen(fen, step.setupMove.slice(0, 2), step.setupMove.slice(2, 4));
          expect(res, `Illegal setupMove ${step.setupMove} in ${lesson.id}/${step.id}`).not.toBeNull();
          fen = res!.fen;
        }

        if (step.kind === 'challenge') {
          expect(step.solution && step.solution.length >= 1, `Missing solution in ${lesson.id}/${step.id}`).toBe(true);
          for (const alt of step.acceptedFirstMoves ?? []) {
            const altRes = applyMoveToFen(fen, alt.slice(0, 2), alt.slice(2, 4), alt[4] as any);
            expect(altRes, `Illegal acceptedFirstMove ${alt} in ${lesson.id}/${step.id}`).not.toBeNull();
          }
          for (const uci of step.solution ?? []) {
            const res = applyMoveToFen(fen, uci.slice(0, 2), uci.slice(2, 4), uci[4] as any);
            expect(res, `Illegal solution move ${uci} in ${lesson.id}/${step.id}`).not.toBeNull();
            fen = res!.fen;
          }
        }
      }
    }

    // Exercise validateLessonMove & star scoring
    const check = validateLessonMove('4k3/8/8/3b4/8/8/8/3R2K1 w - - 0 1', 'd1d5', 'd1', 'd5');
    expect(check.correct).toBe(true);
    expect(check.isCapture).toBe(true);
    expect(computeLessonStars(0, 0)).toBe(3);
    expect(computeLessonStars(1, 1)).toBe(2);
    expect(computeLessonStars(3, 0)).toBe(1);
  });
});


describe('Game Review v2 regression suite', () => {
  it('classifies mate-distance delays, -M10 -> -M1, and dropped forced mates properly', () => {
    expect(
      classifyMateTransition({
        beforeWhite: { type: 'mate', value: 1 },
        afterWhite: { type: 'mate', value: 8 },
        color: 'white',
        playedTopMove: false,
        prevMoveWasBlunderOrMistake: false,
      })?.classification
    ).toBe('mistake');

    expect(
      classifyMateTransition({
        beforeWhite: { type: 'mate', value: -10 },
        afterWhite: { type: 'mate', value: -1 },
        color: 'white',
        playedTopMove: false,
        prevMoveWasBlunderOrMistake: false,
      })?.classification
    ).toBe('mistake');

    expect(
      classifyMateTransition({
        beforeWhite: { type: 'mate', value: 3 },
        afterWhite: { type: 'cp', value: 600 },
        color: 'white',
        playedTopMove: false,
        prevMoveWasBlunderOrMistake: false,
      })?.classification
    ).toBe('inaccuracy');

    expect(
      classifyMateTransition({
        beforeWhite: { type: 'mate', value: 3 },
        afterWhite: { type: 'cp', value: 0 },
        color: 'white',
        playedTopMove: false,
        prevMoveWasBlunderOrMistake: false,
      })?.classification
    ).toBe('blunder');
  });

  it('applies garbage-time CP backstop when overwhelmingly winning (+20 -> +10)', () => {
    expect(
      applyGarbageTimeCpBackstop({
        classification: 'excellent',
        moverBefore: 99.9,
        beforeWhite: { type: 'cp', value: 2000 },
        afterWhite: { type: 'cp', value: 1000 },
        color: 'white',
        playedTopMove: false,
      })
    ).toBe('mistake');
  });

  it('verifies true Greek Gift sacrifice and rejects short-horizon cross-square refund', () => {
    const greekGiftMove = {
      ply: 15,
      moveNumber: 8,
      color: 'white' as const,
      san: 'Bxh7+',
      uci: 'd3h7',
      from: 'd3',
      to: 'h7',
      fenBefore: 'r1bq1rk1/pppn1ppp/4p3/3p4/3P4/3BPN2/PPP2PPP/RNBQ1RK1 w - - 0 1',
      fenAfter: 'r1bq1rk1/pppn1ppB/4p3/3p4/3P4/4PN2/PPP2PPP/RNBQ1RK1 b - - 0 1',
      isCapture: true,
      capturedPiece: 'pawn' as const,
      isCheck: true,
      isCheckmate: false,
      isCastle: false,
      isPromotion: false,
      materialDiff: 1,
      capturedByWhite: ['pawn' as const],
      capturedByBlack: [],
    };
    const sac = detectVerifiedSacrifice({
      move: greekGiftMove,
      pv: ['d3h7', 'g8h7', 'f3g5', 'h7g8', 'd1h5'],
    });
    expect(sac.isSacrifice).toBe(true);
    expect(sac.netMaterialOfferedCp).toBeGreaterThanOrEqual(200);

    const refundMove = {
      ...greekGiftMove,
      color: 'black' as const,
      san: 'Bg2',
      uci: 'd5g2',
      from: 'd5',
      to: 'g2',
      isCapture: false,
      capturedPiece: undefined,
      isCheck: false,
      fenBefore: 'r2r2k1/pp4pp/4p3/qP1bNp2/P2Q4/7P/5P2/R3R1K1 b - - 0 1',
      fenAfter: 'r2r2k1/pp4pp/4p3/qP2Np2/P2Q4/7P/5Pb1/R3R1K1 w - - 1 2',
    };
    const notSac = detectVerifiedSacrifice({
      move: refundMove,
      pv: ['d5g2', 'g1g2', 'd8d4'],
    });
    expect(notSac.isSacrifice).toBe(false);
  });

  it('suppresses great (!) on obvious same-square queen recaptures and 2-legal-move escapes', () => {
    const game = parsePgnGame('1. e4 e5 2. Qh5 g6 3. Qxe5+ Qe7 4. Qxe7+ Bxe7 *');
    const whiteCapture = game.moves[6]!;
    const blackRecapture = game.moves[7]!;
    const recapRes = classifyMove({
      move: blackRecapture,
      prevMove: whiteCapture,
      evalBefore: {
        fen: blackRecapture.fenBefore,
        depth: 18,
        lines: [
          { multipv: 1, depth: 18, score: { type: 'cp', value: 0 }, pv: [blackRecapture.uci] },
          { multipv: 2, depth: 18, score: { type: 'cp', value: 900 }, pv: ['g8f6'] },
        ],
      },
      evalAfterScore: { type: 'cp', value: 0 },
      prevMaterialDiff: whiteCapture.materialDiff,
      isBook: false,
      prevMoveWasBlunderOrMistake: false,
    });
    expect(recapRes.classification).toBe('best');

    const twoLegalFen = '4k3/3p1p2/8/8/8/8/8/4R1K1 b - - 0 1';
    const escapeRes = classifyMove({
      move: {
        ply: 40,
        moveNumber: 20,
        color: 'black',
        san: 'Kf8',
        uci: 'e8f8',
        from: 'e8',
        to: 'f8',
        fenBefore: twoLegalFen,
        fenAfter: '5k2/3p1p2/8/8/8/8/8/4R1K1 w - - 1 21',
        isCapture: false,
        isCheck: false,
        isCheckmate: false,
        isCastle: false,
        isPromotion: false,
        materialDiff: -5,
        capturedByWhite: [],
        capturedByBlack: [],
      },
      evalBefore: {
        fen: twoLegalFen,
        depth: 18,
        lines: [
          { multipv: 1, depth: 18, score: { type: 'cp', value: 0 }, pv: ['e8f8'] },
          { multipv: 2, depth: 18, score: { type: 'cp', value: 600 }, pv: ['e8d8'] },
        ],
      },
      evalAfterScore: { type: 'cp', value: 0 },
      prevMaterialDiff: -5,
      isBook: false,
      prevMoveWasBlunderOrMistake: false,
    });
    expect(escapeRes.classification).toBe('best');
  });

  it('parses UCI_ShowWDL normalized to White perspective and converts to win probability', () => {
    const blackLine = parseUciInfoLine(
      'info depth 18 multipv 1 score cp 120 wdl 600 300 100 nodes 50000 pv e7e5',
      'black'
    );
    expect(blackLine?.wdl).toEqual({ win: 100, draw: 300, loss: 600 });
    expect(wdlToWinProbability(blackLine?.wdl)).toBeCloseTo(25, 1);
  });

  it('computes volatility-weighted accuracy and calibrated nonlinear game rating', () => {
    const blunderHeavy = aggregatePlayerAccuracy([
      { accuracy: 96, winProbBeforeWhite: 50, isBook: false },
      { accuracy: 94, winProbBeforeWhite: 54, isBook: false },
      { accuracy: 12, winProbBeforeWhite: 58, isBook: false },
      { accuracy: 92, winProbBeforeWhite: 30, isBook: false },
      { accuracy: 18, winProbBeforeWhite: 48, isBook: false },
      { accuracy: 95, winProbBeforeWhite: 22, isBook: false },
    ]);
    expect(blunderHeavy).toBeLessThan(45);

    expect(
      estimateGameRating({
        accuracy: 88,
        nonBookMoves: 30,
        resultScore: 1,
        baselineRating: 800,
        opponentRating: 800,
        timeControlCategory: 'rapid',
      })
    ).toBe(1100);

    expect(
      estimateGameRating({
        accuracy: 98,
        nonBookMoves: 3,
        resultScore: 1,
        timeControlCategory: 'rapid',
      })
    ).toBeLessThan(1800);
  });

  it('matches QGD transpositions via EPD index and supports >16-ply book theory', () => {
    const qgdTransposed = matchOpening(['d4', 'Nf6', 'c4', 'e6', 'Nf3', 'd5', 'Nc3']);
    expect(qgdTransposed?.eco).toBe('D37');
    expect(qgdTransposed?.ply).toBe(7);

    const deepLine = [
      'e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7',
      'Re1', 'b5', 'Bb3', 'O-O', 'c3', 'd5', 'exd5', 'Nxd5', 'Nxe5', 'Nxe5',
      'Rxe5', 'c6', 'd4', 'Bd6',
    ];
    expect(getBookPlies(deepLine)).toBeGreaterThan(16);
  });

  it('detects forks, absolute pins, back-rank mates, and validates coach SAN tokens', () => {
    const forkRes = detectMoveMotifs({
      move: {
        ply: 21,
        moveNumber: 11,
        color: 'white',
        san: 'Nxc7+',
        uci: 'b5c7',
        from: 'b5',
        to: 'c7',
        isCapture: true,
        isCheck: true,
        isCheckmate: false,
        isCastle: false,
        isPromotion: false,
        capturedPiece: 'pawn',
        materialDiff: 1,
        capturedByWhite: ['pawn'],
        capturedByBlack: [],
        fenBefore: 'r3k2r/ppp2ppp/2n5/1N1p4/3P4/8/PPP2PPP/R2QK2R w KQkq - 0 11',
        fenAfter: 'r3k2r/ppN2ppp/2n5/3p4/3P4/8/PPP2PPP/R2QK2R b KQkq - 0 11',
      },
    });
    expect(forkRes.motifs.some((m) => m.kind === 'fork')).toBe(true);

    const validation = validateCoachResponseSan(
      'After Nxc7+, Black cannot play Qe9.',
      'r3k2r/ppp2ppp/2n5/1N1p4/3P4/8/PPP2PPP/R2QK2R w KQkq - 0 11',
      'r3k2r/ppN2ppp/2n5/3p4/3P4/8/PPP2PPP/R2QK2R b KQkq - 0 11'
    );
    expect(validation.validMoves).toContain('Nxc7+');
    expect(validation.invalidMoves).toContain('Qe9');
    expect(validation.isClean).toBe(false);
  });

  it('caps key moments at MAX_KEY_MOMENTS (8) in chronological order', () => {
    const moves = Array.from({ length: 40 }, (_, idx) => {
      const ply = idx + 1;
      const isBlunder = ply >= 10 && ply % 2 === 0;
      return {
        ply,
        moveNumber: Math.ceil(ply / 2),
        color: (ply % 2 === 1 ? 'white' : 'black') as 'white' | 'black',
        san: 'e4',
        uci: 'e2e4',
        from: 'e2',
        to: 'e4',
        classification: (isBlunder ? 'blunder' : 'good') as 'blunder' | 'good',
        evalBefore: { type: 'cp' as const, value: 100 },
        evalAfter: { type: 'cp' as const, value: -300 },
        winProbBefore: 60,
        winProbAfter: 25,
        winProbLoss: isBlunder ? 35 : 2,
        bestLineSan: ['e4'],
        moveAccuracy: isBlunder ? 20 : 92,
        isKeyMoment: false,
        coach: { headline: 'ok', explanation: '', bestLineSan: ['e4'], spokenText: '' },
      };
    });
    const picked = selectKeyMomentPlies(moves, 6);
    expect(picked.length).toBeLessThanOrEqual(MAX_KEY_MOMENTS);
    expect(picked).toEqual([...picked].sort((a, b) => a - b));
  });

  it('caps coach prompt PV lines, motifs, and follow-up question length', () => {
    const request = makeCoachRequest();
    const prompt = buildCoachPrompt(request);
    expect(prompt).toContain('Players: Alice (1800) vs Bob (?).');
    expect(prompt).toContain('Best line: e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6');
    expect(prompt).not.toContain('O-O');
    expect(prompt).toContain('motif 3');
    expect(prompt).not.toContain('motif 4');
    expect(prompt).toContain(`Player follow-up question: ${'Q'.repeat(300)}`);
    expect(prompt).not.toContain('Q'.repeat(301));
    expect(prompt).not.toContain('You are a concise');
  });

  it('validates BYOK endpoint URLs', () => {
    expect(() => validateByokEndpointUrl('http://example.com/v1/chat')).toThrow(/https/);
    expect(() => validateByokEndpointUrl('not a url')).toThrow();
    expect(() => validateByokEndpointUrl('ftp://example.com')).toThrow();
    expect(validateByokEndpointUrl('https://api.openai.com/v1/chat/completions')).toContain('https://');
    expect(validateByokEndpointUrl('http://localhost:11434/v1/chat/completions')).toContain('localhost');
    expect(validateByokEndpointUrl('http://127.0.0.1:1234/v1')).toContain('127.0.0.1');
  });

  it('retries transient BYOK failures and sends system + user messages', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(mockResponse(503, { error: { message: 'busy' } }, '0'))
      .mockResolvedValueOnce(mockResponse(200, { choices: [{ message: { content: '  Good move.  ' } }] }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const provider = createByokCoachProvider({ provider: 'openai-compatible', apiKey: 'sk-secret' });
      const reply = await provider.explain(makeCoachRequest());
      expect(reply).toBe('Good move.');
      expect(fetchMock).toHaveBeenCalledTimes(2);
      const init = fetchMock.mock.calls[1][1] as RequestInit;
      const body = JSON.parse(String(init.body));
      expect(body.model).toBe('gpt-4o-mini');
      expect(body.messages[0].role).toBe('system');
      expect(body.messages[0].content).toContain('chess coach');
      expect(body.messages[1].role).toBe('user');
      expect(body.messages[1].content).toContain('Players: Alice');
      expect(body.max_tokens).toBe(220);
      expect(body.temperature).toBe(0.4);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('reports provider errors without leaking the API key and does not retry 401', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(mockResponse(401, { error: { message: 'Incorrect API key provided: sk-secret' } }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const provider = createByokCoachProvider({ provider: 'openai-compatible', apiKey: 'sk-secret' });
      let message = '';
      try {
        await provider.explain(makeCoachRequest());
      } catch (err) {
        message = err instanceof Error ? err.message : String(err);
      }
      expect(message).toMatch(/rejected the API key \(401\)/);
      expect(message).toContain('Incorrect API key provided');
      expect(message).toContain('[redacted]');
      expect(message).not.toContain('sk-secret');
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('uses Gemini system instructions, output limits, and joins text parts', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      mockResponse(200, {
        candidates: [{ content: { parts: [{ text: 'Nice ' }, { text: 'move.' }] } }],
      })
    );
    vi.stubGlobal('fetch', fetchMock);
    try {
      const provider = createByokCoachProvider({ provider: 'gemini', apiKey: 'gem-key' });
      const reply = await provider.explain(makeCoachRequest());
      expect(reply).toBe('Nice move.');
      const url = String(fetchMock.mock.calls[0][0]);
      expect(url).toContain('gemini-2.5-flash');
      const init = fetchMock.mock.calls[0][1] as RequestInit;
      const body = JSON.parse(String(init.body));
      expect(body.systemInstruction.parts[0].text).toContain('chess coach');
      expect(body.generationConfig).toEqual({ temperature: 0.4, maxOutputTokens: 220 });
      expect(body.contents[0].parts[0].text).toContain('Players: Alice');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('rejects Gemini blocked prompts and empty responses clearly', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(mockResponse(200, { promptFeedback: { blockReason: 'SAFETY' } }))
    );
    try {
      const provider = createByokCoachProvider({ provider: 'gemini', apiKey: 'gem-key' });
      await expect(provider.explain(makeCoachRequest())).rejects.toThrow(/blocked the prompt \(SAFETY\)/);
    } finally {
      vi.unstubAllGlobals();
    }

    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(mockResponse(200, { choices: [{ message: { content: '   ' } }] })));
    try {
      const provider = createByokCoachProvider({ provider: 'openai-compatible', apiKey: 'sk-secret' });
      await expect(provider.explain(makeCoachRequest())).rejects.toThrow(/empty explanation/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('exposes provider presets with default endpoints and free-tier models', () => {
    expect(BYOK_PROVIDER_PRESETS.length).toBeGreaterThanOrEqual(7);
    const openRouter = BYOK_PROVIDER_PRESETS.find((p) => p.id === 'openrouter');
    expect(openRouter?.endpointUrl).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(openRouter?.models.some((m) => m.free && m.id === 'openrouter/free')).toBe(true);
    const groq = BYOK_PROVIDER_PRESETS.find((p) => p.id === 'groq');
    expect(groq?.endpointUrl).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(inferByokProviderPreset({ provider: 'openai-compatible', endpointUrl: 'https://openrouter.ai/api/v1/chat/completions' })).toBe('openrouter');
    expect(inferByokProviderPreset({ provider: 'openai-compatible', endpointUrl: 'https://api.groq.com/openai/v1/chat/completions' })).toBe('groq');
    expect(inferByokProviderPreset({ provider: 'gemini' })).toBe('gemini');
    expect(inferByokProviderPreset({ provider: 'openai-compatible', endpointUrl: 'https://example.com/v1/chat/completions' })).toBe('custom');
  });

  it('maps thinking levels accurately across Gemini generations and OpenAI-compatible models', async () => {
    expect(buildGeminiThinkingParams('gemini-2.5-flash', 'default')).toEqual({ maxOutputTokens: 220 });
    expect(buildGeminiThinkingParams('gemini-2.5-flash', 'off')).toEqual({
      thinkingConfig: { thinkingBudget: 0 },
      maxOutputTokens: 220,
    });
    expect(buildGeminiThinkingParams('gemini-2.5-flash', 'medium')).toEqual({
      thinkingConfig: { thinkingBudget: 4096 },
      maxOutputTokens: 2048,
    });
    expect(buildGeminiThinkingParams('gemini-3.5-flash-lite', 'high')).toEqual({
      thinkingConfig: { thinkingLevel: 'HIGH' },
      maxOutputTokens: 4096,
    });

    expect(buildOpenAiThinkingParams('gpt-4o-mini', 'low')).toEqual({
      reasoningEffort: 'low',
      maxTokens: 1024,
      omitTemperature: false,
    });
    expect(buildOpenAiThinkingParams('openai/gpt-5-mini', 'high')).toEqual({
      reasoningEffort: 'high',
      maxTokens: 4096,
      omitTemperature: true,
    });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        mockResponse(200, { candidates: [{ content: { parts: [{ text: 'Sharp idea.' }] } }] })
      )
      .mockResolvedValueOnce(
        mockResponse(200, { choices: [{ message: { content: 'Better control.' } }] })
      );
    vi.stubGlobal('fetch', fetchMock);
    try {
      const gem = createByokCoachProvider({
        provider: 'gemini',
        apiKey: 'gem-key',
        model: 'gemini-3.8-flash',
        thinkingLevel: 'low',
      });
      expect(await gem.explain(makeCoachRequest())).toBe('Sharp idea.');
      const gemBody = JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body));
      expect(gemBody.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'LOW' });
      expect(gemBody.generationConfig.maxOutputTokens).toBe(1024);

      const oa = createByokCoachProvider({
        provider: 'openai-compatible',
        apiKey: 'sk-test',
        endpointUrl: 'https://openrouter.ai/api/v1/chat/completions',
        model: 'openai/gpt-5-mini',
        thinkingLevel: 'medium',
      });
      expect(await oa.explain(makeCoachRequest())).toBe('Better control.');
      const oaBody = JSON.parse(String((fetchMock.mock.calls[1][1] as RequestInit).body));
      expect(oaBody.reasoning).toEqual({ effort: 'medium' });
      expect(oaBody.max_tokens).toBe(2048);
      expect(oaBody.temperature).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('retries reasoning models that exhaust tokens before emitting content and strips think tags', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        mockResponse(200, {
          choices: [{ message: { content: null, reasoning: 'Analyzing Nf3...' }, finish_reason: 'length' }],
        })
      )
      .mockResolvedValueOnce(
        mockResponse(200, {
          choices: [
            {
              message: { content: '<think>internal</think>Nf3 develops cleanly and controls e5.' },
              finish_reason: 'stop',
            },
          ],
        })
      );
    vi.stubGlobal('fetch', fetchMock);
    try {
      const provider = createByokCoachProvider({
        provider: 'openai-compatible',
        apiKey: 'or-key',
        endpointUrl: 'https://openrouter.ai/api/v1/chat/completions',
      });
      const reply = await provider.explain(makeCoachRequest());
      expect(reply).toBe('Nf3 develops cleanly and controls e5.');
      expect(fetchMock).toHaveBeenCalledTimes(2);
      const firstBody = JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body));
      const secondBody = JSON.parse(String((fetchMock.mock.calls[1][1] as RequestInit).body));
      expect(firstBody.model).toBe('openrouter/free');
      expect(firstBody.max_tokens).toBe(1200);
      expect(secondBody.max_tokens).toBe(2048);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

function mockResponse(status: number, body: unknown, retryAfter?: string): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name: string) => (name.toLowerCase() === 'retry-after' ? retryAfter ?? null : null),
    },
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

function makeCoachRequest(): AiCoachRequest {
  return {
    game: {
      id: 'g1',
      white: { name: 'Alice', rating: 1800 },
      black: { name: 'Bob' },
    },
    move: {
      ply: 1,
      moveNumber: 1,
      color: 'white',
      san: 'e4',
      uci: 'e2e4',
      from: 'e2',
      to: 'e4',
      fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      fenAfter: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    },
    analyzed: {
      classification: 'good',
      evalBefore: { type: 'cp', value: 20 },
      evalAfter: { type: 'cp', value: 25 },
      bestMoveSan: 'e4',
      bestLineSan: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7'],
      coach: {
        headline: 'Solid',
        explanation: '',
        bestLineSan: [],
        refutationLineSan: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O'],
        motifs: Array.from({ length: 6 }, (_, i) => ({
          kind: 'fork',
          source: 'played',
          priority: 50,
          summary: `motif ${i}`,
        })),
        spokenText: '',
      },
    },
    question: 'Q'.repeat(400),
  } as unknown as AiCoachRequest;
}

describe('Game Review auto-play stop plies', () => {
  const makeReview = (
    specs: Array<{
      ply: number;
      color?: 'white' | 'black';
      classification:
        | 'brilliant'
        | 'great'
        | 'best'
        | 'excellent'
        | 'good'
        | 'book'
        | 'inaccuracy'
        | 'mistake'
        | 'miss'
        | 'blunder';
      isKeyMoment?: boolean;
      isDubiousBook?: boolean;
    }>
  ) =>
    ({
      gameId: 'test-stops',
      depthPreset: 'balanced',
      targetDepth: 18,
      engineLabel: 'Stockfish',
      reviewedAt: '2026-12-29T00:00:00.000Z',
      opening: null,
      whiteAccuracy: 80,
      blackAccuracy: 80,
      whiteCounts: {
        brilliant: 0,
        great: 0,
        best: 0,
        excellent: 0,
        good: 0,
        book: 0,
        inaccuracy: 0,
        mistake: 0,
        miss: 0,
        blunder: 0,
      },
      blackCounts: {
        brilliant: 0,
        great: 0,
        best: 0,
        excellent: 0,
        good: 0,
        book: 0,
        inaccuracy: 0,
        mistake: 0,
        miss: 0,
        blunder: 0,
      },
      keyMomentPlies: specs.filter((s) => s.isKeyMoment).map((s) => s.ply),
      evalSeries: [],
      moves: specs.map((s) => ({
        ply: s.ply,
        moveNumber: Math.ceil(s.ply / 2),
        color: s.color ?? (s.ply % 2 === 1 ? 'white' : 'black'),
        san: 'Nf3',
        uci: 'g1f3',
        from: 'g1',
        to: 'f3',
        classification: s.classification,
        isDubiousBook: s.isDubiousBook,
        evalBefore: { type: 'cp', value: 0 },
        evalAfter: { type: 'cp', value: 0 },
        winProbBefore: 50,
        winProbAfter: 50,
        winProbLoss: 0,
        bestLineSan: [],
        moveAccuracy: 90,
        isKeyMoment: Boolean(s.isKeyMoment),
        coach: { headline: '', explanation: '', bestLineSan: [], spokenText: '' },
      })),
    }) as ReturnType<typeof buildGameReview>;

  it('returns empty stops for an empty review', () => {
    const rev = makeReview([]);
    expect(getReviewStopPlies(rev)).toEqual([]);
    expect(getNextReviewStopPly(rev, 0)).toBeNull();
    expect(getPrevReviewStopPly(rev, 0)).toBeNull();
  });

  it('stops on both players notable moves, last book move, dubious book, key moments, and final move', () => {
    const rev = makeReview([
      { ply: 1, classification: 'book' },
      { ply: 2, classification: 'book' },
      { ply: 3, classification: 'book', isDubiousBook: true },
      { ply: 4, classification: 'book' }, // last book move
      { ply: 5, classification: 'best' },
      { ply: 6, classification: 'excellent' },
      { ply: 7, classification: 'good' },
      { ply: 8, classification: 'inaccuracy' },
      { ply: 9, classification: 'good' },
      { ply: 10, classification: 'mistake' },
      { ply: 11, classification: 'miss' },
      { ply: 12, classification: 'best', isKeyMoment: true },
      { ply: 13, classification: 'great' },
      { ply: 14, classification: 'brilliant' },
      { ply: 15, classification: 'blunder' },
      { ply: 16, classification: 'good' }, // final move
    ]);

    expect(getReviewStopPlies(rev)).toEqual([3, 4, 8, 10, 11, 12, 13, 14, 15, 16]);
    expect(getNextReviewStopPly(rev, 0)).toBe(3);
    expect(getNextReviewStopPly(rev, 4)).toBe(8);
    expect(getNextReviewStopPly(rev, 15)).toBe(16);
    expect(getNextReviewStopPly(rev, 16)).toBeNull();
    expect(getPrevReviewStopPly(rev, 16)).toBe(15);
    expect(getPrevReviewStopPly(rev, 8)).toBe(4);
    expect(getPrevReviewStopPly(rev, 3)).toBeNull();
  });

  it('does not cap review stops at MAX_KEY_MOMENTS when a game has many errors', () => {
    const specs = Array.from({ length: 12 }, (_, i) => ({
      ply: i + 1,
      classification: (i % 2 === 0 ? 'mistake' : 'blunder') as 'mistake' | 'blunder',
    }));
    const rev = makeReview(specs);
    expect(getReviewStopPlies(rev)).toHaveLength(12);
  });
});

describe('What-If move builder & full move classification', () => {
  it('normalizes king-to-rook castling, captures, en passant, promotions, and checkmate in buildParsedMoveFromFen', () => {
    // Castling via king-to-rook (Chessground rookCastle: true) normalizes destination to g1
    const castleFen = 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 5';
    const castle = buildParsedMoveFromFen(castleFen, 'e1', 'h1', undefined, 9);
    expect(castle).not.toBeNull();
    expect(castle?.isCastle).toBe(true);
    expect(castle?.from).toBe('e1');
    expect(castle?.to).toBe('g1');
    expect(castle?.uci).toBe('e1g1');
    expect(castle?.san).toBe('O-O');
    expect(castle?.moveNumber).toBe(5);

    // En passant capture sets capturedPiece = 'pawn'
    const epFen = 'rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3';
    const ep = buildParsedMoveFromFen(epFen, 'e5', 'f6', undefined, 5);
    expect(ep?.isCapture).toBe(true);
    expect(ep?.capturedPiece).toBe('pawn');
    expect(ep?.san).toBe('exf6');

    // Promotion carries promotion piece in uci
    const promoFen = '8/4P2k/8/8/8/8/8/4K3 w - - 0 40';
    const promo = buildParsedMoveFromFen(promoFen, 'e7', 'e8', 'n', 79);
    expect(promo?.isPromotion).toBe(true);
    expect(promo?.promotion).toBe('n');
    expect(promo?.uci).toBe('e7e8n');
    expect(promo?.san).toBe('e8=N');

    // Illegal move returns null
    expect(buildParsedMoveFromFen(castleFen, 'e1', 'e4', undefined, 9)).toBeNull();
  });

  it('classifies What-If blunder, underpromotion, best, book, checkmate, stalemate, great, and miss accurately', () => {
    // 1. Blunder: White drops queen advantage from +100 to -800
    const startFen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2';
    const blunderMove = buildParsedMoveFromFen(startFen, 'd8', 'h4', undefined, 4)!;
    const blunderRes = classifyVariationMove({
      move: blunderMove,
      evalBefore: {
        fen: startFen,
        depth: 14,
        lines: [
          { multipv: 1, depth: 14, score: { type: 'cp', value: 30 }, pv: ['b8c6', 'f1b5'] },
          { multipv: 2, depth: 14, score: { type: 'cp', value: 45 }, pv: ['g8f6', 'f3e5'] },
        ],
      },
      evalAfter: {
        fen: blunderMove.fenAfter,
        depth: 14,
        lines: [{ multipv: 1, depth: 14, score: { type: 'cp', value: 780 }, pv: ['f3h4'] }],
      },
    });
    expect(blunderRes.classification).toBe('blunder');
    expect(blunderRes.bestMoveSan).toBe('Nc6');

    // 2. Underpromotion (e7e8n) when e7e8q is best is NOT falsely marked 'best'
    const promoFen = '8/4P2k/8/8/8/8/8/4K3 w - - 0 40';
    const underPromo = buildParsedMoveFromFen(promoFen, 'e7', 'e8', 'n', 79)!;
    const underPromoRes = classifyVariationMove({
      move: underPromo,
      evalBefore: {
        fen: promoFen,
        depth: 14,
        lines: [
          { multipv: 1, depth: 14, score: { type: 'cp', value: 900 }, pv: ['e7e8q'] },
          { multipv: 2, depth: 14, score: { type: 'cp', value: 0 }, pv: ['e7e8n'] },
        ],
      },
      evalAfter: {
        fen: underPromo.fenAfter,
        depth: 14,
        lines: [{ multipv: 1, depth: 14, score: { type: 'cp', value: 0 }, pv: ['h7g6'] }],
      },
    });
    expect(underPromoRes.classification).toBe('blunder');

    // 3. Opening book What-If move (1. e4 c6 2. d4)
    const initFen = getStartingFen();
    const m1 = buildParsedMoveFromFen(initFen, 'e2', 'e4', undefined, 1)!;
    const m2 = buildParsedMoveFromFen(m1.fenAfter, 'c7', 'c6', undefined, 2)!;
    const m3 = buildParsedMoveFromFen(m2.fenAfter, 'd2', 'd4', undefined, 3)!;
    const bookRes = classifyVariationMove({
      move: m3,
      prevMove: m2,
      fenHistory: [initFen, m1.fenAfter, m2.fenAfter, m3.fenAfter],
      evalBefore: {
        fen: m2.fenAfter,
        depth: 14,
        lines: [
          { multipv: 1, depth: 14, score: { type: 'cp', value: 30 }, pv: ['d2d4', 'd7d5'] },
          { multipv: 2, depth: 14, score: { type: 'cp', value: 20 }, pv: ['b1c3', 'd7d5'] },
        ],
      },
      evalAfter: {
        fen: m3.fenAfter,
        depth: 14,
        lines: [{ multipv: 1, depth: 14, score: { type: 'cp', value: 30 }, pv: ['d7d5'] }],
      },
    });
    expect(bookRes.classification).toBe('book');

    // 4. Stalemate blunder with empty engine lines is scored as 0 cp -> blunder
    // Ka8, Kc7, Qb5: Qb6?? is stalemate (a7, b7, b8 covered), while Qb7# is mate in 1.
    const realStaleFen = 'k7/2K5/8/1Q6/8/8/8/8 w - - 0 60';
    const realStaleMove = buildParsedMoveFromFen(realStaleFen, 'b5', 'b6', undefined, 119)!;
    expect(inspectPositionForReview(realStaleMove.fenAfter).isDraw).toBe(true);
    const staleRes = classifyVariationMove({
      move: realStaleMove,
      evalBefore: {
        fen: realStaleFen,
        depth: 14,
        lines: [{ multipv: 1, depth: 14, score: { type: 'mate', value: 1 }, pv: ['b5b7'] }],
      },
      evalAfter: {
        fen: realStaleMove.fenAfter,
        depth: 14,
        lines: [],
      },
    });
    expect(staleRes.classification).toBe('blunder');
    expect(staleRes.evalAfter).toEqual({ type: 'cp', value: 0 });

    // 5. Checkmate in What-If -> best with winning mate score
    const mateMove = buildParsedMoveFromFen(realStaleFen, 'b5', 'b7', undefined, 119)!;
    expect(mateMove.isCheckmate).toBe(true);
    const mateRes = classifyVariationMove({
      move: mateMove,
      evalBefore: {
        fen: realStaleFen,
        depth: 14,
        lines: [{ multipv: 1, depth: 14, score: { type: 'mate', value: 1 }, pv: ['b5b7'] }],
      },
      evalAfter: {
        fen: mateMove.fenAfter,
        depth: 14,
        lines: [],
      },
    });
    expect(mateRes.classification).toBe('best');
    expect(mateRes.evalAfter).toEqual({ type: 'mate', value: 1 });

    // 6. Great (!) only-move find when MultiPV-2 has large secondBestGap
    const greatFen = 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
    const greatMove = buildParsedMoveFromFen(greatFen, 'f3', 'g5', undefined, 7)!;
    const greatRes = classifyVariationMove({
      move: greatMove,
      evalBefore: {
        fen: greatFen,
        depth: 14,
        lines: [
          { multipv: 1, depth: 14, score: { type: 'cp', value: 250 }, pv: ['f3g5', 'd7d5'] },
          { multipv: 2, depth: 14, score: { type: 'cp', value: -150 }, pv: ['d2d3', 'f8c5'] },
        ],
      },
      evalAfter: {
        fen: greatMove.fenAfter,
        depth: 14,
        lines: [{ multipv: 1, depth: 14, score: { type: 'cp', value: 250 }, pv: ['d7d5'] }],
      },
    });
    expect(greatRes.classification).toBe('great');

    // 7. Miss (x) when opponent blundered on previous move and mover fails to punish
    const missMove = buildParsedMoveFromFen(greatFen, 'd2', 'd3', undefined, 7)!;
    const missRes = classifyVariationMove({
      move: missMove,
      prevMoveWasBlunderOrMistake: true,
      evalBefore: {
        fen: greatFen,
        depth: 14,
        lines: [
          { multipv: 1, depth: 14, score: { type: 'cp', value: 350 }, pv: ['f3g5', 'd7d5'] },
          { multipv: 2, depth: 14, score: { type: 'cp', value: 10 }, pv: ['d2d3', 'f8c5'] },
        ],
      },
      evalAfter: {
        fen: missMove.fenAfter,
        depth: 14,
        lines: [{ multipv: 1, depth: 14, score: { type: 'cp', value: 10 }, pv: ['f8c5'] }],
      },
    });
    expect(missRes.classification).toBe('miss');
  });
});
