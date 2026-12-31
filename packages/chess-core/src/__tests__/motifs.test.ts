import { describe, expect, it } from 'vitest';
import { buildParsedMoveFromFen, detectMoveMotifs, parsePgnGame } from '../index.js';
import type { ParsedMove } from '../types.js';

function moveFromPgn(pgn: string): ParsedMove {
  const game = parsePgnGame(pgn);
  const last = game.moves[game.moves.length - 1];
  if (!last) throw new Error(`No moves parsed from PGN: ${pgn}`);
  return last;
}

function moveFromFen(fen: string, from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n', ply = 15): ParsedMove {
  const mv = buildParsedMoveFromFen(fen, from, to, promotion, ply);
  if (!mv) throw new Error(`Illegal move ${from}${to} in FEN ${fen}`);
  return mv;
}

describe('Dynamic motif detection', () => {
  it('detects hanging_pawn when a move leaves a pawn undefended and refutation captures it', () => {
    // 1. e4 e5 2. Bc4 Nf6 3. Nf3 — White leaves e4 pawn undefended and Nxe4 wins it
    const mv = moveFromPgn('1. e4 e5 2. Bc4 Nf6 3. Nf3 *');
    const res = detectMoveMotifs({
      move: mv,
      classification: 'mistake',
      evalBefore: { type: 'cp', value: 20 },
      evalAfter: { type: 'cp', value: -140 },
      refutationPvUci: ['f6e4'],
    });
    const hangingPawn = res.motifs.find((m) => m.kind === 'hanging_pawn' && m.source === 'refutation');
    expect(hangingPawn).toBeDefined();
    expect(hangingPawn?.targetSqs).toContain('e4');
    expect(hangingPawn?.piece).toBe('pawn');
  });

  it('does NOT emit false-positive hanging_pawn on Queen\'s Gambit book move 1. d4 d5 2. c4', () => {
    const mv = moveFromPgn('1. d4 d5 2. c4 *');
    const res = detectMoveMotifs({
      move: mv,
      classification: 'book',
      evalBefore: { type: 'cp', value: 25 },
      evalAfter: { type: 'cp', value: 20 },
      refutationPvUci: ['e7e6'],
    });
    expect(res.motifs.some((m) => m.kind === 'hanging_pawn')).toBe(false);
  });

  it('detects bad_trade when capturing onto a defended square loses net material', () => {
    // White queen takes f7 pawn defended by Black king on e8
    const mv = moveFromPgn('1. e4 e5 2. Qh5 Nc6 3. Qxf7+ *');
    const res = detectMoveMotifs({
      move: mv,
      classification: 'blunder',
      evalBefore: { type: 'cp', value: 10 },
      evalAfter: { type: 'cp', value: -820 },
      refutationPvUci: ['e8f7'],
    });
    const badTrade = res.motifs.find((m) => m.kind === 'bad_trade' && m.source === 'refutation');
    expect(badTrade).toBeDefined();
    expect(badTrade?.piece).toBe('queen');
  });

  it('detects missed_capture when best move captures a free opponent piece', () => {
    // Black left a knight undefended on e4; White plays h3 instead of Qxe4
    const fen = 'r1bqkb1r/pppp1ppp/2n5/4p3/4n3/5N2/PPPPQPPP/RNB1KB1R w KQkq - 0 5';
    const mv = moveFromFen(fen, 'h2', 'h3', undefined, 9);
    const res = detectMoveMotifs({
      move: mv,
      classification: 'miss',
      evalBefore: { type: 'cp', value: 350 },
      evalAfter: { type: 'cp', value: 10 },
      bestPvUci: ['e2e4'],
    });
    const missed = res.motifs.find((m) => m.kind === 'missed_capture' && m.source === 'best');
    expect(missed).toBeDefined();
    expect(missed?.targetPieces).toContain('knight');
    expect(missed?.targetSqs).toContain('e4');
  });

  it('detects trapped_piece when bishop on a7 is attacked with every escape square losing it', () => {
    // White bishop on a7 is attacked by Ra8; its only legal escapes are b8 (taken by R/K) or Bxb6 (taken by c7 pawn)
    const fen = 'r1k5/B1p5/1p6/8/8/8/7P/4K3 w - - 0 30';
    const mv = moveFromFen(fen, 'h2', 'h3', undefined, 59);
    const res = detectMoveMotifs({
      move: mv,
      classification: 'blunder',
      evalBefore: { type: 'cp', value: -200 },
      evalAfter: { type: 'cp', value: -350 },
      refutationPvUci: ['a8a7'],
    });
    const trapped = res.motifs.find((m) => m.kind === 'trapped_piece');
    expect(trapped).toBeDefined();
    expect(trapped?.piece).toBe('bishop');
  });

  it('detects overloaded_defender when one piece is the sole defender of two attacked targets', () => {
    // White queen on d2 is the sole defender of both knight on c3 (attacked by Rc8) and bishop on e3 (attacked by Re8)
    const fen = '2r1r1k1/8/8/8/8/2N1B3/3Q3P/6K1 w - - 0 25';
    const mv = moveFromFen(fen, 'h2', 'h3', undefined, 49);
    const res = detectMoveMotifs({
      move: mv,
      classification: 'blunder',
      evalBefore: { type: 'cp', value: 0 },
      evalAfter: { type: 'cp', value: -300 },
      refutationPvUci: ['c8c3'],
    });
    const overloaded = res.motifs.find((m) => m.kind === 'overloaded_defender');
    expect(overloaded).toBeDefined();
  });

  it('detects deflection when a move lures away the sole defender of a higher-value piece', () => {
    // Black queen on d7 is sole defender of Black rook on d8; White plays Rd1-d7? Better: White plays Bc6 attacking Qd7 which solely defends Rd8 (attacked by White Rd1? no, White rook on a8 attacking Rd8!)
    // White rook on a8 attacks Black rook on d8; Black queen on d7 solely defends d8; White plays Bb5? Let's make White capture on c6 or play Bc6?
    // Even cleaner: White bishop on e6 captures on f7+? No: White plays Rd7 (refutation or best) or White plays Ne5 attacking Qd7?
    // Let's use a concrete deflection capture: White bishop takes knight on c6? Actually: White plays Ba6 attacking Qd7 while White Ra8 attacks Rd8, OR White plays Rxe6 attacking Qe6-defended-by-something.
    // Let's test deflection via capture/attack on a square defended by sole defender:
    // Black king on g8, Black queen on d7 solely defends Black rook on d8 (attacked by White Rd1? blocked by Qd7 -> use Ra8!). White plays Bxf7+ where Queen on d7 is sole defender of f7 and d8!
    const fen = 'R2r2k1/3q1ppp/8/8/2B5/8/6PP/6K1 w - - 0 25';
    const mv = moveFromFen(fen, 'c4', 'f7', undefined, 49);
    const res = detectMoveMotifs({
      move: mv,
      classification: 'brilliant',
      evalBefore: { type: 'cp', value: 400 },
      evalAfter: { type: 'cp', value: 500 },
    });
    const deflection = res.motifs.find((m) => m.kind === 'deflection');
    expect(deflection).toBeDefined();
  });

  it('detects attack_f2_f7 on early opening attacks against f7', () => {
    // 1. e4 e5 2. Bc4 Nc6 3. Qf3 Nf6 (or 1. e4 e5 2. Qh5 Nc6 3. Bc4 — Bc4 directly attacks f7)
    const mv = moveFromPgn('1. e4 e5 2. Qh5 Nc6 3. Bc4 *');
    const res = detectMoveMotifs({
      move: mv,
      classification: 'best',
      evalBefore: { type: 'cp', value: 30 },
      evalAfter: { type: 'cp', value: 30 },
    });
    expect(res.motifs.some((m) => m.kind === 'attack_f2_f7')).toBe(true);
  });

  it('detects king_safety when pushing a shield pawn in front of a castled king drops evaluation', () => {
    // White is castled kingside (Kg1, pawns f2, g2, h2) and pushes g2-g4 weakening the king with eval drop
    const fen = 'r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 0 7';
    const mv = moveFromFen(fen, 'g2', 'g4', undefined, 13);
    const res = detectMoveMotifs({
      move: mv,
      classification: 'mistake',
      evalBefore: { type: 'cp', value: 30 },
      evalAfter: { type: 'cp', value: -160 },
      refutationPvUci: ['f6g4'],
    });
    const ks = res.motifs.find((m) => m.kind === 'king_safety' && m.source === 'refutation');
    expect(ks).toBeDefined();
  });

  it('detects promotion on played promotion and missed best promotion', () => {
    const fen = '7k/4P3/8/8/8/8/7P/6K1 w - - 0 40';
    const playedPromo = moveFromFen(fen, 'e7', 'e8', 'q', 79);
    const resPlayed = detectMoveMotifs({ move: playedPromo, classification: 'best' });
    expect(resPlayed.motifs.some((m) => m.kind === 'promotion' && m.source === 'played')).toBe(true);

    const missedPromo = moveFromFen(fen, 'h2', 'h3', undefined, 79);
    const resMissed = detectMoveMotifs({
      move: missedPromo,
      classification: 'miss',
      bestPvUci: ['e7e8q'],
    });
    expect(resMissed.motifs.some((m) => m.kind === 'promotion' && m.source === 'best')).toBe(true);
  });

  it('detects simplification when trading equal pieces while comfortably ahead in material', () => {
    // White is up a full rook (materialDiff >= +5) and trades rooks on d8
    const fen = '3r2k1/5ppp/8/8/8/8/5PPP/R2R2K1 w - - 0 30';
    const mv = moveFromFen(fen, 'd1', 'd8', undefined, 59);
    const res = detectMoveMotifs({
      move: mv,
      classification: 'best',
      evalBefore: { type: 'cp', value: 520 },
      evalAfter: { type: 'cp', value: 520 },
    });
    expect(res.motifs.some((m) => m.kind === 'simplification' && m.source === 'played')).toBe(true);
  });

  it('detects sacrifice motif for brilliant moves', () => {
    const mv = moveFromPgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Nxd5 6. Nxf7 *');
    const res = detectMoveMotifs({
      move: mv,
      classification: 'brilliant',
      evalBefore: { type: 'cp', value: 120 },
      evalAfter: { type: 'cp', value: 130 },
    });
    expect(res.motifs.some((m) => m.kind === 'sacrifice' && m.source === 'played')).toBe(true);
  });

  // --- Whole-branch review regression tests ---

  it('does NOT emit hanging_pawn for safely defended pawns (SEE zombie-attacker regression)', () => {
    // 1. e4 d5 (d5 defended by Qd8) with refutation exd5
    const scandi = moveFromPgn('1. e4 d5 *');
    const resScandi = detectMoveMotifs({
      move: scandi,
      classification: 'good',
      evalBefore: { type: 'cp', value: 25 },
      evalAfter: { type: 'cp', value: 45 },
      refutationPvUci: ['e4d5'],
    });
    expect(resScandi.motifs.some((m) => m.kind === 'hanging_pawn')).toBe(false);

    // White pawn on e4 defended by Qf3, attacked by Nf6 with refutation Nxe4
    const fen = 'rnbqkb1r/pppp1ppp/5n2/4p3/4P3/5Q2/PPPP1PPP/RNB1KBNR w KQkq - 0 4';
    const mv = moveFromFen(fen, 'h2', 'h3', undefined, 7);
    const resDefended = detectMoveMotifs({
      move: mv,
      classification: 'mistake',
      evalBefore: { type: 'cp', value: 20 },
      evalAfter: { type: 'cp', value: -100 },
      refutationPvUci: ['f6e4'],
    });
    expect(resDefended.motifs.some((m) => m.kind === 'hanging_pawn')).toBe(false);
  });

  it('does NOT flag a queen defended by its own king as hanging_piece', () => {
    // White queen on d4 attacked by Black queen on d8, defended by White king on c3
    const fen = '3qk3/8/8/8/3Q4/2K5/7P/8 w - - 0 30';
    const mv = moveFromFen(fen, 'h2', 'h3', undefined, 59);
    const res = detectMoveMotifs({
      move: mv,
      classification: 'good',
      evalBefore: { type: 'cp', value: 0 },
      evalAfter: { type: 'cp', value: 0 },
    });
    expect(res.motifs.some((m) => m.kind === 'hanging_piece' && m.piece === 'queen')).toBe(false);
  });

  it('does NOT emit hanging_pawn on out-of-book gambits like 1. d4 d5 2. c4 with good/undefined classification', () => {
    const mv = moveFromPgn('1. d4 d5 2. c4 *');
    const resGood = detectMoveMotifs({
      move: mv,
      classification: 'good',
      evalBefore: { type: 'cp', value: 25 },
      evalAfter: { type: 'cp', value: 20 },
      refutationPvUci: ['d5c4'],
    });
    expect(resGood.motifs.some((m) => m.kind === 'hanging_pawn')).toBe(false);

    const resUnclassified = detectMoveMotifs({
      move: mv,
      evalBefore: { type: 'cp', value: 25 },
      evalAfter: { type: 'cp', value: 20 },
      refutationPvUci: ['d5c4'],
    });
    expect(resUnclassified.motifs.some((m) => m.kind === 'hanging_pawn')).toBe(false);
  });

  it('does NOT falsely flag an attacked piece as trapped_piece while the king is in check', () => {
    // Black queen moves c4->c3+, checking White king on e1 diagonally AND attacking White rook on a5 diagonally
    // (Ra5 cannot block d2 or capture c3, so probe.dests(a5) is empty only because White is in check!)
    const fenBefore = '6k1/8/8/R7/2q5/8/6PP/4K3 w - - 0 30';
    const mv = moveFromFen(fenBefore, 'h2', 'h3', undefined, 59);
    const res = detectMoveMotifs({
      move: mv,
      classification: 'blunder',
      evalBefore: { type: 'cp', value: 0 },
      evalAfter: { type: 'cp', value: -500 },
      refutationPvUci: ['c4c3'],
    });
    expect(res.motifs.some((m) => m.kind === 'trapped_piece')).toBe(false);
  });

  it('does NOT flag harmless h2-h3 luft as king_safety during an unrelated error', () => {
    // White is castled kingside, leaves queen on d3 hanging while playing h2-h3
    const fen = 'r2q1rk1/ppp2ppp/2n5/3p4/8/3Q1N2/PPP2PPP/R4RK1 w - - 0 14';
    const mv = moveFromFen(fen, 'h2', 'h3', undefined, 27);
    const res = detectMoveMotifs({
      move: mv,
      classification: 'mistake',
      evalBefore: { type: 'cp', value: 40 },
      evalAfter: { type: 'cp', value: -120 },
      refutationPvUci: ['c6b4'],
    });
    expect(res.motifs.some((m) => m.kind === 'king_safety')).toBe(false);
  });
});
