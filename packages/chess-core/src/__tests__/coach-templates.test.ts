import { describe, expect, it } from 'vitest';
import {
  HumanizedStockfishBot,
  REVIEW_DEPTH_PRESETS,
  SPOKEN_COACH_CATALOG,
  aggregatePlayerAccuracy,
  buildCoachFeedback,
  buildParsedMoveFromFen,
  classifyMove,
  classifyVariationMove,
  formatRefutationReadable,
  formatRetryPieceHint,
  formatSanReadable,
  getBotProfile,
  getReviewStopPlies,
  needsAfterMoveTrickyRefinement,
  parsePgnGame,
  resolveSpokenCoachLine,
  selectKeyMomentPlies,
} from '../index.js';
import type { AnalysisRequest, EngineAdapter, GameReviewSummary, MoveClassification, ParsedMove, TacticalMotif } from '../types.js';

const ALL_CLASSIFICATIONS: MoveClassification[] = [
  'brilliant',
  'great',
  'tricky',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];

function moveFromPgn(pgn: string): ParsedMove {
  const game = parsePgnGame(pgn);
  return game.moves[game.moves.length - 1]!;
}

function moveFromFen(fen: string, from: string, to: string, ply = 15): ParsedMove {
  const mv = buildParsedMoveFromFen(fen, from, to, undefined, ply);
  if (!mv) throw new Error(`Illegal move ${from}${to}`);
  return mv;
}

describe('Predetermined spoken coach catalog & dynamic templates', () => {
  it('keeps every SPOKEN_COACH_CATALOG entry natural, detailed, and free of coordinates, SAN, and eval numbers', () => {
    const entries = Object.entries(SPOKEN_COACH_CATALOG);
    expect(entries.length).toBeGreaterThanOrEqual(80);

    for (const [key, line] of entries) {
      const trimmed = line.trim();
      expect(trimmed.length, `Line too short for ${key}`).toBeGreaterThanOrEqual(35);
      expect(trimmed.length, `Line too long for ${key}`).toBeLessThanOrEqual(210);
      // No board coordinates like e4, f7, g1 (note: avoid false positives on regular words; [a-h][1-8] is safe)
      expect(trimmed, `Coordinate leaked in ${key}: "${trimmed}"`).not.toMatch(/\b[a-h][1-8]\b/);
      // No SAN moves like Nxf7+, O-O, Qxd2#
      expect(trimmed, `SAN leaked in ${key}: "${trimmed}"`).not.toMatch(
        /\b(O-O-O|O-O|[KQRBN][a-h]?[1-8]?x[a-h][1-8])\b/
      );
      // No numeric evaluation scores like +1.45, -2.10, M3
      expect(trimmed, `Eval number leaked in ${key}: "${trimmed}"`).not.toMatch(
        /[+-]\d+\.\d+|\bM\d+\b/
      );
      // No unfilled template placeholders
      expect(trimmed, `Unfilled slot in ${key}`).not.toMatch(/\{[a-zA-Z0-9_]+\}/);
    }
  });

  it('resolves a non-empty spoken line for every MoveClassification fallback', () => {
    for (const classification of ALL_CLASSIFICATIONS) {
      const res = resolveSpokenCoachLine({ classification, motifs: [] });
      expect(res.spokenKey).toBeTruthy();
      expect(SPOKEN_COACH_CATALOG[res.spokenKey]).toBe(res.spokenText);
      expect(res.spokenText.length).toBeGreaterThanOrEqual(35);
    }
  });

  it('follows exact waterfall priority for motif + piece combinations', () => {
    const pawnMotif: TacticalMotif = {
      kind: 'hanging_pawn',
      source: 'refutation',
      priority: 66,
      piece: 'pawn',
      targetSqs: ['e4'],
      summary: 'hangs the pawn on e4',
    };
    const pawnRes = resolveSpokenCoachLine({ classification: 'blunder', motifs: [pawnMotif] });
    expect(pawnRes.spokenKey).toBe('blunder:hanging_pawn');
    expect(pawnRes.spokenText.toLowerCase()).toContain('pawn');

    const queenMotif: TacticalMotif = {
      kind: 'hanging_piece',
      source: 'refutation',
      priority: 86,
      piece: 'queen',
      targetSqs: ['d4'],
      summary: 'leaves the queen on d4 undefended and attacked',
    };
    const queenRes = resolveSpokenCoachLine({ classification: 'blunder', motifs: [queenMotif] });
    expect(queenRes.spokenKey).toBe('blunder:hanging_piece:queen');
    expect(queenRes.spokenText.toLowerCase()).toContain('queen');

    const mateMiss: TacticalMotif = {
      kind: 'missed_mate',
      source: 'best',
      priority: 98,
      summary: 'missed forced mate in 2',
    };
    const mateRes = resolveSpokenCoachLine({ classification: 'miss', motifs: [mateMiss] });
    expect(mateRes.spokenKey).toBe('miss:missed_mate');
    expect(mateRes.spokenText.toLowerCase()).toContain('checkmate');

    const sacMotif: TacticalMotif = {
      kind: 'sacrifice',
      source: 'played',
      priority: 88,
      piece: 'knight',
      summary: 'sacrifices the knight on f7',
    };
    const sacRes = resolveSpokenCoachLine({ classification: 'brilliant', motifs: [sacMotif] });
    expect(sacRes.spokenKey).toBe('brilliant:sacrifice');
    expect(sacRes.spokenText.toLowerCase()).toContain('sacrifice');
  });

  it('produces move-specific written explanations while reusing the exact same spokenKey and spokenText across games', () => {
    // Position A: White leaves e4 pawn hanging to Nxe4
    const mvA = moveFromPgn('1. e4 e5 2. Bc4 Nf6 3. Nf3 *');
    const fbA = buildCoachFeedback(
      mvA,
      'mistake',
      'Nc3',
      ['Nc3', 'Bc5'],
      '-1.40',
      false,
      'Bishop\'s Opening',
      {
        evalBefore: { type: 'cp', value: 20 },
        evalAfter: { type: 'cp', value: -140 },
        bestPvUci: ['b1c3', 'f8c5'],
        refutationPvUci: ['f6e4'],
        refutationLineSan: ['Nxe4', 'Nxe5'],
      }
    );

    // Position B: White leaves d4 pawn hanging to Nxd4
    const fenB = 'r1bqkbnr/ppp2ppp/2n5/4p3/3P4/5N2/PPP1PPPP/RNBQKB1R w KQkq - 0 4';
    const mvB = moveFromFen(fenB, 'a2', 'a3', 7);
    const fbB = buildCoachFeedback(
      mvB,
      'mistake',
      'dxe5',
      ['dxe5', 'Qxd1+'],
      '-1.25',
      false,
      undefined,
      {
        evalBefore: { type: 'cp', value: 30 },
        evalAfter: { type: 'cp', value: -125 },
        bestPvUci: ['d4e5'],
        refutationPvUci: ['c6d4'],
        refutationLineSan: ['Nxd4', 'Nxd4'],
      }
    );

    expect(fbA.spokenKey).toBe('mistake:hanging_pawn');
    expect(fbB.spokenKey).toBe('mistake:hanging_pawn');
    expect(fbA.spokenText).toBe(fbB.spokenText);

    // Written explanations stay rich, move-specific, and use friendly piece names instead of raw SAN
    expect(fbA.headline).not.toBe(fbB.headline);
    expect(fbA.headline).toContain('Knight to f3');
    expect(fbA.explanation).toContain('e4');
    expect(fbA.explanation).toContain('Knight to c3');
    expect(fbA.explanation).toContain('Knight takes e4');
    expect(fbB.headline).toContain('Pawn to a3');
    expect(fbB.explanation).toContain('d4');
    expect(fbB.explanation).toContain('Pawn takes e5');
    expect(fbB.explanation).toContain('Knight takes d4');

    // No unfilled placeholders
    expect(fbA.headline).not.toMatch(/\{.+\}/);
    expect(fbA.explanation).not.toMatch(/\{.+\}/);
  });

  it('does not duplicate bestMoveSan or primaryBest summary in miss explanations', () => {
    const fen = 'r1bqkb1r/pppp1ppp/2n5/4p3/4n3/5N2/PPPPQPPP/RNB1KB1R w KQkq - 0 5';
    const mv = moveFromFen(fen, 'h2', 'h3', 9);
    const fb = buildCoachFeedback(mv, 'miss', 'Qxe4', ['Qxe4', 'd5'], '+0.10', true, undefined, {
      evalBefore: { type: 'cp', value: 350 },
      evalAfter: { type: 'cp', value: 10 },
      bestPvUci: ['e2e4'],
    });
    const occurrences = fb.explanation.split('Queen takes e4').length - 1;
    expect(occurrences).toBe(1);
    expect(fb.explanation).not.toContain('Qxe4');
    expect(fb.explanation).not.toContain('was stronger here');
  });

  it('formats SAN moves, refutations, and retry hints with user-friendly piece names', () => {
    expect(formatSanReadable('Bd7')).toBe('Bishop to d7');
    expect(formatSanReadable('Kf8')).toBe('King to f8');
    expect(formatSanReadable('Rfd1')).toBe('Rook to d1');
    expect(formatSanReadable('Nxf7+')).toBe('Knight takes f7');
    expect(formatSanReadable('Qxd2#')).toBe('Queen takes d2');
    expect(formatSanReadable('e4')).toBe('Pawn to e4');
    expect(formatSanReadable('exd5')).toBe('Pawn takes d5');
    expect(formatSanReadable('O-O')).toBe('Castling kingside');
    expect(formatSanReadable('O-O-O')).toBe('Castling queenside');
    expect(formatSanReadable('e8=Q+')).toBe('Pawn promotes to Queen on e8');
    expect(formatSanReadable('exd8=Q#')).toBe('Pawn takes d8 and promotes to Queen');

    expect(formatRefutationReadable(['Nxe4'])).toBe('Knight takes e4');
    expect(formatRefutationReadable(['Qxf7+', 'Kxf7', 'Bc4+'])).toBe(
      'Queen takes f7, then King takes f7'
    );

    expect(formatRetryPieceHint('Bd7')).toBe('try moving a bishop');
    expect(formatRetryPieceHint('Nf3')).toBe('try moving a knight');
    expect(formatRetryPieceHint('Qxe4')).toBe('try moving your queen');
    expect(formatRetryPieceHint('Kf8')).toBe('try moving your king');
    expect(formatRetryPieceHint('O-O')).toBe('try castling');
    expect(formatRetryPieceHint('e4')).toBe('try moving a pawn');
  });

  it('classifies sharp moves with only one strong opponent reply as tricky', () => {
    const mv = moveFromPgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. d3 *');
    const res = classifyMove({
      move: mv,
      evalBefore: {
        fen: mv.fenBefore,
        depth: 18,
        lines: [
          { multipv: 1, depth: 18, score: { type: 'cp', value: 40 }, pv: ['c2c3'] },
          { multipv: 2, depth: 18, score: { type: 'cp', value: 10 }, pv: ['d2d3'] },
        ],
      },
      evalAfterScore: { type: 'cp', value: -30 },
      evalAfterResult: {
        fen: mv.fenAfter,
        depth: 18,
        lines: [
          // Opponent has only ONE strong reply (+30cp for Black = -30 White); #2 reply drops to +180 White (-180 Black)
          { multipv: 1, depth: 18, score: { type: 'cp', value: -30 }, pv: ['g8f6'] },
          { multipv: 2, depth: 18, score: { type: 'cp', value: 180 }, pv: ['h7h6'] },
        ],
      },
      prevMaterialDiff: 0,
      isBook: false,
      prevMoveWasBlunderOrMistake: false,
    });
    expect(res.classification).toBe('tricky');
    expect(REVIEW_DEPTH_PRESETS.maximum.depth).toBe(26);
    expect(REVIEW_DEPTH_PRESETS.maximum.multiPv).toBe(3);
    expect(REVIEW_DEPTH_PRESETS.maximum.ratingLabel).toBe('3560 Rating');

    // What-If variation classification also detects tricky moves
    const varRes = classifyVariationMove({
      move: mv,
      evalBefore: {
        fen: mv.fenBefore,
        depth: 18,
        lines: [
          { multipv: 1, depth: 18, score: { type: 'cp', value: 40 }, pv: ['c2c3'] },
          { multipv: 2, depth: 18, score: { type: 'cp', value: 10 }, pv: ['d2d3'] },
        ],
      },
      evalAfter: {
        fen: mv.fenAfter,
        depth: 18,
        lines: [
          { multipv: 1, depth: 18, score: { type: 'cp', value: -30 }, pv: ['g8f6'] },
          { multipv: 2, depth: 18, score: { type: 'cp', value: 180 }, pv: ['h7h6'] },
        ],
      },
    });
    expect(varRes.classification).toBe('tricky');

    // Routine same-square recapture after a capture should NOT falsely trigger tricky
    const tradeMv = moveFromPgn('1. e4 d5 2. exd5 *');
    const tradeRes = classifyMove({
      move: tradeMv,
      evalBefore: {
        fen: tradeMv.fenBefore,
        depth: 16,
        lines: [
          { multipv: 1, depth: 16, score: { type: 'cp', value: 70 }, pv: ['b1c3'] },
          { multipv: 2, depth: 16, score: { type: 'cp', value: 40 }, pv: ['e4d5'] },
        ],
      },
      evalAfterScore: { type: 'cp', value: 20 },
      evalAfterResult: {
        fen: tradeMv.fenAfter,
        depth: 16,
        lines: [
          { multipv: 1, depth: 16, score: { type: 'cp', value: 20 }, pv: ['d8d5'] },
          { multipv: 2, depth: 16, score: { type: 'cp', value: 240 }, pv: ['a7a6'] },
        ],
      },
      prevMaterialDiff: 0,
      isBook: false,
      prevMoveWasBlunderOrMistake: false,
    });
    expect(tradeRes.classification).not.toBe('tricky');

    // Post-move tricky refinement helper flags sharp non-book moves and skips recaptures
    expect(
      needsAfterMoveTrickyRefinement({
        move: mv,
        evalBefore: {
          fen: mv.fenBefore,
          depth: 13,
          lines: [{ multipv: 1, depth: 13, score: { type: 'cp', value: 40 }, pv: ['c2c3'] }],
        },
        evalAfter: {
          fen: mv.fenAfter,
          depth: 13,
          lines: [{ multipv: 1, depth: 13, score: { type: 'cp', value: -30 }, pv: ['g8f6'] }],
        },
        isBook: false,
      })
    ).toBe(true);

    // Key moments and Game Review auto-stop both include tricky moves
    const trickyMove = {
      ply: 7,
      moveNumber: 4,
      color: 'white' as const,
      san: 'd3',
      uci: 'd2d3',
      from: 'd2',
      to: 'd3',
      classification: 'tricky' as const,
      evalBefore: { type: 'cp' as const, value: 40 },
      evalAfter: { type: 'cp' as const, value: -30 },
      winProbBefore: 54,
      winProbAfter: 47,
      winProbLoss: 7,
      bestLineSan: ['c3'],
      moveAccuracy: 73,
      isKeyMoment: false,
      coach: { headline: 'd3 is tricky!', explanation: 'Sharp.', bestLineSan: ['c3'], spokenText: 'A tricky move.' },
    };
    expect(selectKeyMomentPlies([trickyMove], 0)).toContain(7);
    const mockSummary = { moves: [trickyMove] } as unknown as GameReviewSummary;
    expect(getReviewStopPlies(mockSummary)).toContain(7);
  });

  it('uses UCI_LimitStrength and honors Stockfish bestMoveUci for calibrated bots while keeping Apex unrestricted', async () => {
    const requests: AnalysisRequest[] = [];
    const fakeEngine: EngineAdapter = {
      id: 'mock',
      label: 'Mock SF',
      isMultiThreaded: false,
      async init() {},
      async analyze(req) {
        requests.push(req);
        return {
          fen: req.fen,
          depth: req.depth,
          bestMoveUci: req.limitStrength ? 'a2a3' : 'e2e4',
          lines: [{ multipv: 1, depth: req.depth, score: { type: 'cp', value: 25 }, pv: ['e2e4'] }],
        };
      },
      stop() {},
      dispose() {},
    };

    const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const voltBot = new HumanizedStockfishBot(getBotProfile('volt'), fakeEngine, () => 0.5);
    const voltMove = await voltBot.selectMove(startFen, ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6']);
    expect(requests[0]?.limitStrength).toBe(true);
    expect(requests[0]?.uciElo).toBe(2650);
    expect(voltMove).toBe('a2a3');

    const apexBot = new HumanizedStockfishBot(getBotProfile('apex'), fakeEngine, () => 0.5);
    const apexMove = await apexBot.selectMove(startFen, []);
    expect(requests[1]?.limitStrength).toBe(false);
    expect(requests[1]?.uciElo).toBeUndefined();
    expect(apexMove).toBe('e2e4');
  });

  it('weights the final volatile move properly when winProbAfterWhite is provided', () => {
    // Stable early moves + volatile final blunder (90 -> 20) weighs the final move accurately
    const withoutAfter = aggregatePlayerAccuracy(
      [
        { accuracy: 100, winProbBeforeWhite: 50 },
        { accuracy: 100, winProbBeforeWhite: 50 },
        { accuracy: 100, winProbBeforeWhite: 50 },
        { accuracy: 10, winProbBeforeWhite: 90 },
      ],
      { totalPlies: 20 }
    );
    const withAfter = aggregatePlayerAccuracy(
      [
        { accuracy: 100, winProbBeforeWhite: 50, winProbAfterWhite: 50 },
        { accuracy: 100, winProbBeforeWhite: 50, winProbAfterWhite: 50 },
        { accuracy: 100, winProbBeforeWhite: 50, winProbAfterWhite: 50 },
        { accuracy: 10, winProbBeforeWhite: 90, winProbAfterWhite: 20 },
      ],
      { totalPlies: 20 }
    );
    expect(withAfter).toBeLessThan(50);
    expect(withAfter).toBeLessThan(withoutAfter - 15);
  });
});
