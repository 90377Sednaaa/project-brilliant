import { describe, expect, it } from 'vitest';
import {
  SPOKEN_COACH_CATALOG,
  buildCoachFeedback,
  buildParsedMoveFromFen,
  parsePgnGame,
  resolveSpokenCoachLine,
} from '../index.js';
import type { MoveClassification, ParsedMove, TacticalMotif } from '../types.js';

const ALL_CLASSIFICATIONS: MoveClassification[] = [
  'brilliant',
  'great',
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

    // Written explanations stay rich and move-specific
    expect(fbA.headline).not.toBe(fbB.headline);
    expect(fbA.explanation).toContain('e4');
    expect(fbA.explanation).toContain('Nc3');
    expect(fbA.explanation).toContain('Nxe4');
    expect(fbB.explanation).toContain('d4');
    expect(fbB.explanation).toContain('dxe5');
    expect(fbB.explanation).toContain('Nxd4');

    // No unfilled placeholders and concise mobile-friendly headlines
    expect(fbA.headline).not.toMatch(/\{.+\}/);
    expect(fbA.explanation).not.toMatch(/\{.+\}/);
    expect(fbA.headline.length).toBeLessThanOrEqual(46);
    expect(fbB.headline.length).toBeLessThanOrEqual(46);
  });

  it('does not duplicate bestMoveSan or primaryBest summary in miss explanations', () => {
    const fen = 'r1bqkb1r/pppp1ppp/2n5/4p3/4n3/5N2/PPPPQPPP/RNB1KB1R w KQkq - 0 5';
    const mv = moveFromFen(fen, 'h2', 'h3', 9);
    const fb = buildCoachFeedback(mv, 'miss', 'Qxe4', ['Qxe4', 'd5'], '+0.10', true, undefined, {
      evalBefore: { type: 'cp', value: 350 },
      evalAfter: { type: 'cp', value: 10 },
      bestPvUci: ['e2e4'],
    });
    const occurrences = fb.explanation.split('Qxe4').length - 1;
    expect(occurrences).toBe(1);
    expect(fb.explanation).not.toContain('was stronger here');
  });
});
