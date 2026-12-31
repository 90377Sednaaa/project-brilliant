import { attacks, between, ray } from 'chessops/attacks';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { SquareSet } from 'chessops/squareSet';
import { makeSquare, parseSquare, parseUci } from 'chessops/util';
import type { Piece, Square } from 'chessops/types';
import type {
  ArrowBrush,
  Color,
  EngineScore,
  MotifSource,
  MoveClassification,
  ParsedMove,
  PieceRole,
  TacticalMotif,
} from './types.js';

const ROLE_VALUE: Record<PieceRole, number> = {
  pawn: 1,
  knight: 3,
  bishop: 3,
  rook: 5,
  queen: 9,
  king: 100,
};

const ROLE_CP: Record<PieceRole, number> = {
  pawn: 100,
  knight: 300,
  bishop: 300,
  rook: 500,
  queen: 900,
  king: 20_000,
};

const CENTER_SQUARES = new Set(['e4', 'd4', 'e5', 'd5']);

const ERROR_CLASSIFICATIONS = new Set<MoveClassification>(['inaccuracy', 'mistake', 'blunder']);
const POSITIVE_CLASSIFICATIONS = new Set<MoveClassification>([
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
]);

export interface DetectMotifsInput {
  move: ParsedMove;
  classification?: MoveClassification;
  evalBefore?: EngineScore;
  evalAfter?: EngineScore;
  bestPvUci?: string[];
  refutationPvUci?: string[];
}

export interface DetectMotifsResult {
  motifs: TacticalMotif[];
  motifArrows: Array<{ orig: string; dest: string; brush: ArrowBrush }>;
}

function opposite(color: Color): Color {
  return color === 'white' ? 'black' : 'white';
}

function parsePos(fen: string): Chess | null {
  const setup = parseFen(fen);
  if (!setup.isOk) return null;
  const pos = Chess.fromSetup(setup.value);
  return pos.isOk ? pos.value : null;
}

function moverEvalDropCp(
  evalBefore: EngineScore | undefined,
  evalAfter: EngineScore | undefined,
  mover: Color
): number {
  if (!evalBefore || !evalAfter) return 0;
  const sign = mover === 'white' ? 1 : -1;
  const beforeCp =
    evalBefore.type === 'mate'
      ? Math.sign(evalBefore.value * sign) * 10_000
      : evalBefore.value * sign;
  const afterCp =
    evalAfter.type === 'mate'
      ? Math.sign(evalAfter.value * sign) * 10_000
      : evalAfter.value * sign;
  return Math.max(0, beforeCp - afterCp);
}

function replayUciLine(
  base: Chess | null,
  pvUci: string[] | undefined,
  plies = 1
): { pos: Chess; lastMoveTo?: Square; lastMoveFrom?: Square } | null {
  if (!base || !pvUci || pvUci.length === 0) return null;
  const pos = base.clone();
  let lastMoveTo: Square | undefined;
  let lastMoveFrom: Square | undefined;
  for (let i = 0; i < Math.min(plies, pvUci.length); i++) {
    const uci = pvUci[i];
    if (!uci) break;
    const mv = parseUci(uci);
    if (!mv || !pos.isLegal(mv)) break;
    if ('from' in mv) lastMoveFrom = mv.from;
    lastMoveTo = mv.to;
    pos.play(mv);
  }
  return lastMoveTo !== undefined ? { pos, lastMoveTo, lastMoveFrom } : null;
}

function legalAttackersTo(
  pos: Chess,
  targetSq: Square,
  side: Color,
  occupied: SquareSet
): SquareSet {
  const candidates = pos.kingAttackers(targetSq, side, occupied).intersect(occupied);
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
      if (pos.kingAttackers(targetSq, enemy, occAfter).intersect(occAfter).without(targetSq).isEmpty()) {
        legal = legal.with(fromSq);
      }
      continue;
    }
    const occWithout = occupied.without(fromSq);
    const pinCheck = pos
      .kingAttackers(kingSq, enemy, occWithout)
      .intersect(occWithout)
      .without(targetSq);
    if (pinCheck.isEmpty()) {
      legal = legal.with(fromSq);
    } else if (ray(fromSq, kingSq).has(targetSq)) {
      const occAfterMove = occWithout.with(targetSq);
      const stillPinned = pos
        .kingAttackers(kingSq, enemy, occAfterMove)
        .intersect(occAfterMove)
        .without(targetSq);
      if (stillPinned.isEmpty()) legal = legal.with(fromSq);
    }
  }
  return legal;
}

function leastValuableAttacker(
  pos: Chess,
  attackers: SquareSet
): { sq: Square; role: PieceRole } | null {
  let bestSq: Square | undefined;
  let bestRole: PieceRole | undefined;
  let bestVal = Infinity;
  for (const sq of attackers) {
    const role = pos.board.getRole(sq);
    if (!role) continue;
    const val = ROLE_CP[role];
    if (val < bestVal) {
      bestVal = val;
      bestSq = sq;
      bestRole = role;
    }
  }
  return bestSq !== undefined && bestRole !== undefined ? { sq: bestSq, role: bestRole } : null;
}

/**
 * Pin-aware Static Exchange Evaluation (SEE) returning net centipawn loss to the
 * owner of the piece on `targetSq` if the opponent initiates capturing there.
 */
function staticExchangeLossCp(pos: Chess, targetSq: Square): number {
  const target = pos.board.get(targetSq);
  if (!target || target.role === 'king') return 0;

  const owner = target.color;
  const enemy = opposite(owner);
  let occupied = pos.board.occupied;

  const gain: number[] = [];
  let onSquareValue = ROLE_CP[target.role];
  let side: Color = enemy;

  for (let depth = 0; depth < 32; depth++) {
    const attackers = legalAttackersTo(pos, targetSq, side, occupied);
    const lva = leastValuableAttacker(pos, attackers);
    if (!lva) break;
    gain.push(depth === 0 ? onSquareValue : onSquareValue - gain[depth - 1]!);
    occupied = occupied.without(lva.sq);
    onSquareValue = ROLE_CP[lva.role];
    side = opposite(side);
  }

  if (gain.length === 0) return 0;
  for (let d = gain.length - 1; d >= 1; d--) {
    gain[d - 1] = -Math.max(-gain[d - 1]!, gain[d]!);
  }
  return Math.max(0, gain[0]!);
}

function isHangingOrLoose(pos: Chess, sq: Square, piece: Piece): { hanging: boolean; loose: boolean } {
  const enemy = opposite(piece.color);
  const occupied = pos.board.occupied;
  const attackers = legalAttackersTo(pos, sq, enemy, occupied);
  if (attackers.isEmpty()) return { hanging: false, loose: false };

  // Pin-aware SEE is the ground truth for whether the piece is actually losing material
  // (correctly handles king defenders recapturing an unsupported attacker).
  const seeLoss = staticExchangeLossCp(pos, sq);
  if (seeLoss <= 0) return { hanging: false, loose: false };

  const defenders = pos.kingAttackers(sq, piece.color, occupied).intersect(occupied);
  if (defenders.isEmpty()) return { hanging: true, loose: true };

  let minAttacker = 100;
  for (const aSq of attackers) {
    const role = pos.board.getRole(aSq);
    if (role) minAttacker = Math.min(minAttacker, ROLE_VALUE[role]);
  }
  return {
    hanging: seeLoss >= ROLE_CP[piece.role],
    loose: minAttacker < ROLE_VALUE[piece.role] || seeLoss > 0,
  };
}

function detectFork(pos: Chess, sq: Square, source: MotifSource): TacticalMotif | null {
  const piece = pos.board.get(sq);
  if (!piece) return null;
  const enemy = opposite(piece.color);
  const brush = source === 'refutation' ? 'threat' : 'best';
  const targetSqs: string[] = [];
  const targetPieces: PieceRole[] = [];

  for (const tSq of attacks(piece, sq, pos.board.occupied)) {
    const target = pos.board.get(tSq);
    if (!target || target.color !== enemy) continue;
    const { loose } = isHangingOrLoose(pos, tSq, target);
    const higherValue = target.role === 'king' || ROLE_VALUE[target.role] > ROLE_VALUE[piece.role];
    if (higherValue || loose) {
      targetSqs.push(makeSquare(tSq));
      targetPieces.push(target.role);
    }
  }

  if (targetSqs.length < 2) return null;
  const attackerSq = makeSquare(sq);
  return {
    kind: 'fork',
    source,
    priority: 82,
    attackerSq,
    targetSqs,
    piece: piece.role,
    targetPieces,
    summary: `${piece.role} on ${attackerSq} forks ${targetPieces
      .slice(0, 2)
      .map((r, i) => `${r} (${targetSqs[i]})`)
      .join(' and ')}`,
    arrows: targetSqs.slice(0, 2).map((dest) => ({ orig: attackerSq, dest, brush })),
  };
}

function detectPinsAndSkewers(pos: Chess, moverColor: Color, source: MotifSource): TacticalMotif[] {
  const out: TacticalMotif[] = [];
  const enemy = opposite(moverColor);
  const brush = source === 'refutation' ? 'threat' : 'best';
  const occupied = pos.board.occupied;

  for (const sq of pos.board[moverColor]) {
    const piece = pos.board.get(sq);
    if (!piece || (piece.role !== 'bishop' && piece.role !== 'rook' && piece.role !== 'queen')) continue;

    for (const firstSq of attacks(piece, sq, occupied)) {
      const first = pos.board.get(firstSq);
      if (!first || first.color !== enemy) continue;

      const line = ray(sq, firstSq);
      if (line.isEmpty()) continue;

      const withoutFirst = occupied.without(firstSq);
      for (const secondSq of attacks(piece, sq, withoutFirst).intersect(line)) {
        if (secondSq === firstSq || !between(sq, secondSq).has(firstSq)) continue;
        const second = pos.board.get(secondSq);
        if (!second || second.color !== enemy) continue;

        const aSq = makeSquare(sq);
        const fSq = makeSquare(firstSq);
        const sSq = makeSquare(secondSq);

        if (ROLE_VALUE[second.role] > ROLE_VALUE[first.role] && first.role !== 'pawn') {
          const isAbsolute = second.role === 'king';
          out.push({
            kind: isAbsolute ? 'pin_absolute' : 'pin_relative',
            source,
            priority: isAbsolute ? 80 : 62,
            attackerSq: aSq,
            targetSqs: [fSq, sSq],
            piece: piece.role,
            targetPieces: [first.role, second.role],
            summary: `${piece.role} on ${aSq} pins the ${first.role} on ${fSq} to the ${second.role} on ${sSq}`,
            arrows: [{ orig: aSq, dest: sSq, brush }],
          });
        } else if (ROLE_VALUE[first.role] > ROLE_VALUE[second.role] && second.role !== 'pawn') {
          out.push({
            kind: 'skewer',
            source,
            priority: 79,
            attackerSq: aSq,
            targetSqs: [fSq, sSq],
            piece: piece.role,
            targetPieces: [first.role, second.role],
            summary: `${piece.role} on ${aSq} skewers the ${first.role} on ${fSq} to the ${second.role} on ${sSq}`,
            arrows: [{ orig: aSq, dest: sSq, brush }],
          });
        }
      }
    }
  }
  return out;
}

function detectBackRank(pos: Chess, defenderColor: Color, source: MotifSource): TacticalMotif | null {
  const kingSq = pos.board.kingOf(defenderColor);
  if (kingSq === undefined) return null;
  const homeRank = defenderColor === 'white' ? 0 : 7;
  const escapeRank = defenderColor === 'white' ? 1 : 6;
  if (Math.floor(kingSq / 8) !== homeRank) return null;

  const kingFile = kingSq % 8;
  let blockedEscapes = 0;
  let totalEscapes = 0;
  for (let df = -1; df <= 1; df++) {
    const f = kingFile + df;
    if (f < 0 || f > 7) continue;
    totalEscapes += 1;
    const escSq = escapeRank * 8 + f;
    const occ = pos.board.get(escSq);
    if (
      (occ && occ.color === defenderColor && occ.role === 'pawn') ||
      !pos.kingAttackers(escSq, opposite(defenderColor), pos.board.occupied).isEmpty()
    ) {
      blockedEscapes += 1;
    }
  }
  if (totalEscapes === 0 || blockedEscapes < totalEscapes) return null;

  const attacker = opposite(defenderColor);
  const checkers = pos.kingAttackers(kingSq, attacker, pos.board.occupied);
  for (const cSq of checkers) {
    const role = pos.board.getRole(cSq);
    if ((role === 'rook' || role === 'queen') && Math.floor(cSq / 8) === homeRank) {
      const orig = makeSquare(cSq);
      const dest = makeSquare(kingSq);
      return {
        kind: 'back_rank',
        source,
        priority: pos.isCheckmate() ? 100 : 84,
        attackerSq: orig,
        targetSqs: [dest],
        piece: role,
        targetPieces: ['king'],
        summary: pos.isCheckmate()
          ? `back-rank checkmate by the ${role} on ${orig}`
          : `back-rank threat by the ${role} on ${orig} against the trapped king on ${dest}`,
        arrows: [{ orig, dest, brush: source === 'refutation' ? 'threat' : 'best' }],
      };
    }
  }
  return null;
}

function detectHangingPieces(
  posBefore: Chess,
  posAfter: Chess,
  targetColor: Color,
  toSq: Square,
  source: MotifSource
): TacticalMotif[] {
  const out: TacticalMotif[] = [];
  const brush = source === 'refutation' ? 'threat' : 'best';
  for (const sq of posAfter.board[targetColor]) {
    const piece = posAfter.board.get(sq);
    if (!piece || piece.role === 'king' || piece.role === 'pawn') continue;
    const { hanging } = isHangingOrLoose(posAfter, sq, piece);
    if (!hanging) continue;
    const attackers = legalAttackersTo(posAfter, sq, opposite(targetColor), posAfter.board.occupied);
    const firstAttacker = attackers.first();
    const targetSq = makeSquare(sq);
    const attackerSq = firstAttacker !== undefined ? makeSquare(firstAttacker) : undefined;
    const wasAlreadyHanging =
      sq !== toSq &&
      posBefore.board.get(sq)?.role === piece.role &&
      posBefore.board.get(sq)?.color === targetColor &&
      isHangingOrLoose(posBefore, sq, piece).hanging;
    out.push({
      kind: 'hanging_piece',
      source,
      priority: (wasAlreadyHanging ? 62 : 68) + ROLE_VALUE[piece.role] * 2,
      attackerSq,
      targetSqs: [targetSq],
      piece: piece.role,
      summary: `leaves the ${piece.role} on ${targetSq} undefended and attacked`,
      arrows: attackerSq ? [{ orig: attackerSq, dest: targetSq, brush }] : [],
    });
  }
  return out;
}

function detectHangingPawns(
  posBefore: Chess,
  posAfter: Chess,
  move: ParsedMove,
  evalBefore: EngineScore | undefined,
  evalAfter: EngineScore | undefined,
  refutationPvUci: string[] | undefined,
  classification: MoveClassification | undefined
): TacticalMotif[] {
  if (classification === 'book' || (classification && POSITIVE_CLASSIFICATIONS.has(classification))) {
    return [];
  }
  const mover = move.color;
  const enemy = opposite(mover);
  const toSq = parseSquare(move.to);
  const refFirst = refutationPvUci?.[0] ? parseUci(refutationPvUci[0]) : undefined;
  const refTargetSq = refFirst && 'to' in refFirst ? refFirst.to : undefined;
  const hasEvals = Boolean(evalBefore && evalAfter);
  const dropCp = moverEvalDropCp(evalBefore, evalAfter, mover);

  // Never flag a pawn offer / opening gambit when engine evaluation did not drop objectively.
  if (hasEvals && dropCp < 50) return [];

  const out: TacticalMotif[] = [];
  for (const sq of posAfter.board[mover]) {
    const piece = posAfter.board.get(sq);
    if (!piece || piece.role !== 'pawn') continue;
    const seeLossAfter = staticExchangeLossCp(posAfter, sq);
    if (seeLossAfter < 100) continue;

    const refCapturesThisPawn = refTargetSq === sq;
    if (!refCapturesThisPawn && dropCp < 70) continue;

    // False-positive guard: skip pawns that were already hanging before the move
    // unless this move moved the pawn itself or the refutation immediately takes it.
    if (sq !== toSq && !refCapturesThisPawn) {
      const beforePiece = posBefore.board.get(sq);
      if (
        beforePiece &&
        beforePiece.color === mover &&
        beforePiece.role === 'pawn' &&
        staticExchangeLossCp(posBefore, sq) >= 100
      ) {
        continue;
      }
    }

    const attackers = legalAttackersTo(posAfter, sq, enemy, posAfter.board.occupied);
    const firstAttacker = attackers.first();
    const pawnSq = makeSquare(sq);
    const attackerSq = firstAttacker !== undefined ? makeSquare(firstAttacker) : undefined;
    out.push({
      kind: 'hanging_pawn',
      source: 'refutation',
      priority: refCapturesThisPawn ? 71 : 64,
      attackerSq,
      targetSqs: [pawnSq],
      piece: 'pawn',
      summary: `hangs the pawn on ${pawnSq}`,
      arrows: attackerSq ? [{ orig: attackerSq, dest: pawnSq, brush: 'threat' }] : [],
    });
  }
  return out;
}

function detectBadTrade(
  posAfter: Chess,
  move: ParsedMove,
  evalBefore: EngineScore | undefined,
  evalAfter: EngineScore | undefined,
  refutationPvUci: string[] | undefined,
  classification: MoveClassification | undefined
): TacticalMotif | null {
  if (classification === 'brilliant' || classification === 'book') return null;
  if (!move.isCapture) return null;
  const toSq = parseSquare(move.to);
  if (toSq === undefined) return null;
  const movedPiece = posAfter.board.get(toSq);
  if (!movedPiece || movedPiece.color !== move.color) return null;

  const capturedCp = move.capturedPiece ? ROLE_CP[move.capturedPiece] : 0;
  const seeLoss = staticExchangeLossCp(posAfter, toSq);
  const netLossCp = seeLoss - capturedCp;
  if (netLossCp < 150) return null;

  const refFirst = refutationPvUci?.[0] ? parseUci(refutationPvUci[0]) : undefined;
  const refRecaptures = Boolean(refFirst && 'to' in refFirst && refFirst.to === toSq);
  const dropCp = moverEvalDropCp(evalBefore, evalAfter, move.color);
  if (!refRecaptures && dropCp < 150) return null;

  const attackers = legalAttackersTo(posAfter, toSq, opposite(move.color), posAfter.board.occupied);
  const firstAttacker = attackers.first();
  const attackerSq = firstAttacker !== undefined ? makeSquare(firstAttacker) : undefined;
  const targetPieces: PieceRole[] | undefined = move.capturedPiece ? [move.capturedPiece] : undefined;

  return {
    kind: 'bad_trade',
    source: 'refutation',
    priority: 76 + Math.min(12, Math.floor(netLossCp / 100)),
    attackerSq,
    targetSqs: [move.to],
    piece: movedPiece.role,
    targetPieces,
    summary: move.capturedPiece
      ? `loses the ${movedPiece.role} on ${move.to} in an unfavorable trade for a ${move.capturedPiece}`
      : `loses the ${movedPiece.role} on ${move.to} in an unfavorable exchange`,
    arrows: attackerSq ? [{ orig: attackerSq, dest: move.to, brush: 'threat' }] : [],
  };
}

function detectMissedCapture(
  posBefore: Chess,
  move: ParsedMove,
  bestPvUci: string[] | undefined
): TacticalMotif | null {
  const bestUci = bestPvUci?.[0];
  if (!bestUci || bestUci.slice(0, 4) === move.uci.slice(0, 4)) return null;
  const bestMv = parseUci(bestUci);
  if (!bestMv || !('from' in bestMv) || !posBefore.isLegal(bestMv)) return null;

  const target = posBefore.board.get(bestMv.to);
  if (!target || target.color === move.color || target.role === 'king') return null;

  const moverPiece = posBefore.board.get(bestMv.from);
  if (!moverPiece) return null;

  const posAfterBest = posBefore.clone();
  posAfterBest.play(bestMv);
  const seeLoss = staticExchangeLossCp(posAfterBest, bestMv.to);
  const netGainCp = ROLE_CP[target.role] - seeLoss;
  if (netGainCp < 100) return null;

  const orig = makeSquare(bestMv.from);
  const dest = makeSquare(bestMv.to);
  return {
    kind: 'missed_capture',
    source: 'best',
    priority: 78 + Math.min(10, Math.floor(netGainCp / 100)),
    attackerSq: orig,
    targetSqs: [dest],
    piece: moverPiece.role,
    targetPieces: [target.role],
    summary: `could have won the ${target.role} on ${dest}`,
    arrows: [{ orig, dest, brush: 'best' }],
  };
}

function isPieceTrapped(pos: Chess, sq: Square): boolean {
  const piece = pos.board.get(sq);
  if (!piece || piece.role === 'king' || piece.role === 'pawn') return false;
  const owner = piece.color;
  const enemy = opposite(owner);

  // Piece must currently be attacked or lose material if left alone
  if (legalAttackersTo(pos, sq, enemy, pos.board.occupied).isEmpty()) return false;
  if (staticExchangeLossCp(pos, sq) < ROLE_CP[piece.role] - 100) return false;

  // Check if owner had the turn — can this piece escape to ANY square without losing >= its value?
  // If the owner's king is currently in check, `dests(sq)` is artificially restricted to check evasions,
  // so do not misclassify an attacked piece during a check as "trapped".
  const probe = pos.clone();
  probe.turn = owner;
  if (probe.isCheck()) return false;
  const dests = probe.dests(sq);
  for (const toSq of dests) {
    const captured = probe.board.get(toSq);
    const capturedCp = captured ? ROLE_CP[captured.role] : 0;
    const afterEscape = probe.clone();
    afterEscape.play({ from: sq, to: toSq });
    const lossAtDest = staticExchangeLossCp(afterEscape, toSq);
    if (lossAtDest - capturedCp < ROLE_CP[piece.role] - 100) {
      return false;
    }
  }
  return true;
}

function detectTrappedPieces(
  pos: Chess,
  targetColor: Color,
  source: MotifSource
): TacticalMotif[] {
  const out: TacticalMotif[] = [];
  const brush = source === 'refutation' ? 'threat' : 'best';
  const enemy = opposite(targetColor);

  for (const sq of pos.board[targetColor]) {
    const piece = pos.board.get(sq);
    if (!piece || piece.role === 'king' || piece.role === 'pawn') continue;
    if (!isPieceTrapped(pos, sq)) continue;

    const attackers = legalAttackersTo(pos, sq, enemy, pos.board.occupied);
    const firstAttacker = attackers.first();
    const targetSq = makeSquare(sq);
    const attackerSq = firstAttacker !== undefined ? makeSquare(firstAttacker) : undefined;
    out.push({
      kind: 'trapped_piece',
      source,
      priority: 75 + ROLE_VALUE[piece.role],
      attackerSq,
      targetSqs: [targetSq],
      piece: piece.role,
      summary: `traps the ${piece.role} on ${targetSq} with no safe escape`,
      arrows: attackerSq ? [{ orig: attackerSq, dest: targetSq, brush }] : [],
    });
  }
  return out;
}

function detectOverloadedDefender(
  pos: Chess,
  defenderColor: Color,
  source: MotifSource
): TacticalMotif | null {
  const enemy = opposite(defenderColor);
  const soleDefenderTargets = new Map<Square, Square[]>();

  for (const targetSq of pos.board[defenderColor]) {
    const target = pos.board.get(targetSq);
    if (!target || target.role === 'king' || target.role === 'pawn') continue;
    const attackers = legalAttackersTo(pos, targetSq, enemy, pos.board.occupied);
    if (attackers.isEmpty()) continue;
    const defenders = legalAttackersTo(pos, targetSq, defenderColor, pos.board.occupied);
    if (defenders.size() !== 1) continue;
    const soleDef = defenders.first();
    if (soleDef === undefined) continue;
    const list = soleDefenderTargets.get(soleDef) ?? [];
    list.push(targetSq);
    soleDefenderTargets.set(soleDef, list);
  }

  for (const [defSq, targets] of soleDefenderTargets.entries()) {
    if (targets.length < 2) continue;
    const defPiece = pos.board.get(defSq);
    if (!defPiece) continue;
    const defName = makeSquare(defSq);
    const tNames = targets.slice(0, 2).map((s) => makeSquare(s));
    const tRoles = targets
      .slice(0, 2)
      .map((s) => pos.board.getRole(s))
      .filter((r): r is PieceRole => Boolean(r));
    const brush = source === 'refutation' ? 'threat' : 'best';
    return {
      kind: 'overloaded_defender',
      source,
      priority: 74,
      attackerSq: defName,
      targetSqs: tNames,
      piece: defPiece.role,
      targetPieces: tRoles,
      summary: `overloads the ${defPiece.role} on ${defName}, which is the sole defender of ${tNames.join(' and ')}`,
      arrows: tNames.map((dest) => ({ orig: defName, dest, brush })),
    };
  }
  return null;
}

function detectDeflection(
  posAfter: Chess,
  moveToSq: Square,
  moverColor: Color,
  source: MotifSource
): TacticalMotif | null {
  const enemy = opposite(moverColor);
  const movedPiece = posAfter.board.get(moveToSq);
  if (!movedPiece || movedPiece.color !== moverColor) return null;

  // Check if any enemy piece that can capture on `moveToSq` (or is attacked by `moveToSq`)
  // is the sole defender of a higher-value enemy piece currently attacked by `moverColor`.
  const potentialRecapturers = legalAttackersTo(posAfter, moveToSq, enemy, posAfter.board.occupied);
  const brush = source === 'refutation' ? 'threat' : 'best';

  for (const defSq of potentialRecapturers) {
    const defPiece = posAfter.board.get(defSq);
    if (!defPiece || defPiece.role === 'pawn') continue;
    for (const guardedSq of posAfter.board[enemy]) {
      if (guardedSq === defSq) continue;
      const guarded = posAfter.board.get(guardedSq);
      if (!guarded || guarded.role === 'king' || guarded.role === 'pawn') continue;
      // Guarded piece must be attacked by moverColor
      if (posAfter.kingAttackers(guardedSq, moverColor, posAfter.board.occupied).isEmpty()) continue;
      const defenders = posAfter.kingAttackers(guardedSq, enemy, posAfter.board.occupied);
      if (defenders.size() === 1 && defenders.has(defSq)) {
        // Verify capturing on moveToSq actually pulls defPiece off defending guardedSq
        const occAfterCapture = posAfter.board.occupied.without(defSq);
        if (attacks(defPiece, moveToSq, occAfterCapture).has(guardedSq)) continue;
        const orig = makeSquare(moveToSq);
        const defName = makeSquare(defSq);
        const guardedName = makeSquare(guardedSq);
        return {
          kind: 'deflection',
          source,
          priority: 77,
          attackerSq: orig,
          targetSqs: [defName, guardedName],
          piece: movedPiece.role,
          targetPieces: [defPiece.role, guarded.role],
          summary: `deflects the ${defPiece.role} on ${defName} away from defending the ${guarded.role} on ${guardedName}`,
          arrows: [
            { orig, dest: defName, brush },
            { orig: defName, dest: guardedName, brush },
          ],
        };
      }
    }
  }
  return null;
}

function detectAttackF2F7(
  posAfter: Chess,
  moverColor: Color,
  moveToSq: Square,
  ply: number,
  source: MotifSource
): TacticalMotif | null {
  if (ply > 30) return null;
  const enemy = opposite(moverColor);
  const targetSqName = enemy === 'black' ? 'f7' : 'f2';
  const targetSq = parseSquare(targetSqName);
  if (targetSq === undefined) return null;

  const enemyKingSq = posAfter.board.kingOf(enemy);
  if (enemyKingSq === undefined) return null;
  const homeRank = enemy === 'black' ? 7 : 0;
  if (Math.floor(enemyKingSq / 8) !== homeRank) return null;
  const kingFile = enemyKingSq % 8;
  if (kingFile < 4 || kingFile > 6) return null; // e/f/g files

  const movedPiece = posAfter.board.get(moveToSq);
  if (!movedPiece || movedPiece.color !== moverColor) return null;
  const directlyTargets =
    moveToSq === targetSq || attacks(movedPiece, moveToSq, posAfter.board.occupied).has(targetSq);
  if (!directlyTargets) return null;

  const attackerSq = makeSquare(moveToSq);
  const brush = source === 'refutation' ? 'threat' : 'best';
  const landedOnTarget = moveToSq === targetSq;
  return {
    kind: 'attack_f2_f7',
    source,
    priority: landedOnTarget ? 72 : 56,
    attackerSq,
    targetSqs: [targetSqName],
    piece: movedPiece.role,
    summary: `targets the vulnerable ${targetSqName} square near the king`,
    arrows: attackerSq !== targetSqName ? [{ orig: attackerSq, dest: targetSqName, brush }] : [],
  };
}

function detectKingSafety(
  posAfter: Chess,
  move: ParsedMove,
  evalBefore: EngineScore | undefined,
  evalAfter: EngineScore | undefined,
  refState: { pos: Chess; lastMoveTo?: Square } | null,
  classification: MoveClassification | undefined
): TacticalMotif | null {
  if (classification && !ERROR_CLASSIFICATIONS.has(classification)) return null;
  const mover = move.color;
  const hasEvals = Boolean(evalBefore && evalAfter);
  const dropCp = moverEvalDropCp(evalBefore, evalAfter, mover);
  if (hasEvals && dropCp < 80) return null;

  const kingSq = posAfter.board.kingOf(mover);
  if (kingSq === undefined) return null;
  const homeRank = mover === 'white' ? 0 : 7;
  const shieldRank = mover === 'white' ? 1 : 6;
  const fromSq = parseSquare(move.from);
  const toSq = parseSquare(move.to);
  if (fromSq === undefined || toSq === undefined) return null;

  // Case 1: Pushed a pawn from the castled king's pawn shield (f/g/h or a/b/c)
  const movedRole = posAfter.board.getRole(toSq);
  const kingFile = kingSq % 8;
  const isCastledKingside = Math.floor(kingSq / 8) === homeRank && kingFile >= 6;
  const isCastledQueenside = Math.floor(kingSq / 8) === homeRank && kingFile <= 2;
  if (movedRole === 'pawn' && Math.floor(fromSq / 8) === shieldRank) {
    const pawnFile = fromSq % 8;
    const inShield =
      (isCastledKingside && pawnFile >= 5 && pawnFile <= 7) ||
      (isCastledQueenside && pawnFile >= 0 && pawnFile <= 2);
    const rankStep = Math.abs(Math.floor(toSq / 8) - Math.floor(fromSq / 8));
    const isRoutineEdgeLuft =
      rankStep === 1 &&
      ((isCastledKingside && pawnFile === 7) || (isCastledQueenside && pawnFile === 0));
    const refTargetsKingArea = Boolean(
      refState &&
        (refState.pos.isCheck() ||
          (refState.lastMoveTo !== undefined &&
            Math.abs((refState.lastMoveTo % 8) - kingFile) <= 2 &&
            Math.abs(Math.floor(refState.lastMoveTo / 8) - homeRank) <= 2))
    );
    if (inShield && (!isRoutineEdgeLuft || refTargetsKingArea)) {
      const kingName = makeSquare(kingSq);
      return {
        kind: 'king_safety',
        source: 'refutation',
        priority: 63,
        attackerSq: move.to,
        targetSqs: [kingName],
        piece: 'king',
        summary: `weakens the pawn shield in front of the king on ${kingName}`,
        arrows: [{ orig: move.to, dest: kingName, brush: 'threat' }],
      };
    }
  }

  // Case 2: Uncastled king on e1/e8 exposed to an immediate check in the refutation
  if (
    Math.floor(kingSq / 8) === homeRank &&
    kingFile === 4 &&
    move.ply >= 12 &&
    refState &&
    refState.pos.isCheck()
  ) {
    const kingName = makeSquare(kingSq);
    const checkerSq = refState.lastMoveTo !== undefined ? makeSquare(refState.lastMoveTo) : undefined;
    return {
      kind: 'king_safety',
      source: 'refutation',
      priority: 65,
      attackerSq: checkerSq,
      targetSqs: [kingName],
      piece: 'king',
      summary: `leaves the uncastled king on ${kingName} exposed to attack`,
      arrows: checkerSq ? [{ orig: checkerSq, dest: kingName, brush: 'threat' }] : [],
    };
  }

  return null;
}

function detectPromotion(
  move: ParsedMove,
  bestPvUci: string[] | undefined
): TacticalMotif[] {
  const out: TacticalMotif[] = [];
  if (move.isPromotion) {
    const promoRole: PieceRole =
      move.promotion === 'r'
        ? 'rook'
        : move.promotion === 'b'
          ? 'bishop'
          : move.promotion === 'n'
            ? 'knight'
            : 'queen';
    out.push({
      kind: 'promotion',
      source: 'played',
      priority: 85,
      attackerSq: move.to,
      piece: promoRole,
      summary: `promotes a pawn to a ${promoRole} on ${move.to}`,
    });
  } else if (bestPvUci?.[0]) {
    const bestMv = parseUci(bestPvUci[0]);
    if (bestMv && 'promotion' in bestMv && bestMv.promotion) {
      const dest = makeSquare(bestMv.to);
      out.push({
        kind: 'promotion',
        source: 'best',
        priority: 85,
        attackerSq: 'from' in bestMv ? makeSquare(bestMv.from) : undefined,
        targetSqs: [dest],
        piece: bestMv.promotion,
        summary: `could have promoted a pawn on ${dest}`,
        arrows:
          'from' in bestMv
            ? [{ orig: makeSquare(bestMv.from), dest, brush: 'best' }]
            : [],
      });
    }
  }
  return out;
}

function detectSimplification(
  posBefore: Chess,
  move: ParsedMove,
  classification: MoveClassification | undefined
): TacticalMotif | null {
  if (!move.isCapture || !move.capturedPiece || move.capturedPiece === 'pawn') return null;
  if (classification && !POSITIVE_CLASSIFICATIONS.has(classification)) return null;
  const fromSq = parseSquare(move.from);
  if (fromSq === undefined) return null;
  const moverRole = posBefore.board.getRole(fromSq);
  if (!moverRole || moverRole === 'pawn' || moverRole === 'king') return null;
  if (ROLE_VALUE[moverRole] !== ROLE_VALUE[move.capturedPiece]) return null;

  const moverAhead = move.color === 'white' ? move.materialDiff : -move.materialDiff;
  if (moverAhead < 2) return null;

  return {
    kind: 'simplification',
    source: 'played',
    priority: 44,
    attackerSq: move.to,
    piece: moverRole,
    targetPieces: [move.capturedPiece],
    summary: `trades ${moverRole}s on ${move.to} to simplify while ahead in material`,
  };
}

function detectDiscoveredAttack(
  posBefore: Chess,
  posAfter: Chess,
  fromSq: Square,
  toSq: Square,
  moverColor: Color
): TacticalMotif | null {
  const enemy = opposite(moverColor);
  for (const sliderSq of posAfter.board[moverColor]) {
    if (sliderSq === toSq) continue;
    const slider = posAfter.board.get(sliderSq);
    if (!slider || (slider.role !== 'bishop' && slider.role !== 'rook' && slider.role !== 'queen')) continue;

    for (const targetSq of attacks(slider, sliderSq, posAfter.board.occupied)) {
      const target = posAfter.board.get(targetSq);
      if (!target || target.color !== enemy) continue;
      if (!between(sliderSq, targetSq).has(fromSq)) continue;
      if (attacks(slider, sliderSq, posBefore.board.occupied).has(targetSq)) continue;

      const isCheck = target.role === 'king';
      const doubleCheck =
        isCheck && posAfter.kingAttackers(targetSq, moverColor, posAfter.board.occupied).size() >= 2;
      const orig = makeSquare(sliderSq);
      const dest = makeSquare(targetSq);
      return {
        kind: doubleCheck ? 'double_check' : isCheck ? 'discovered_check' : 'discovered_attack',
        source: 'played',
        priority: doubleCheck ? 94 : isCheck ? 90 : 70,
        attackerSq: orig,
        targetSqs: [dest],
        piece: slider.role,
        targetPieces: [target.role],
        summary: doubleCheck
          ? `double check revealing the ${slider.role} on ${orig}`
          : isCheck
            ? `discovered check by the ${slider.role} on ${orig}`
            : `discovered attack by the ${slider.role} on ${orig} against the ${target.role} on ${dest}`,
        arrows: [{ orig, dest, brush: 'best' }],
      };
    }
  }
  return null;
}

function detectPassedPawn(pos: Chess, sq: Square, mover: Color): TacticalMotif | null {
  const piece = pos.board.get(sq);
  if (!piece || piece.role !== 'pawn' || piece.color !== mover) return null;
  const file = sq % 8;
  const rank = Math.floor(sq / 8);
  const enemy = opposite(mover);

  // Only flag advanced passed pawns (rank >= 4 for white, rank <= 3 for black)
  if ((mover === 'white' && rank < 4) || (mover === 'black' && rank > 3)) return null;

  const dir = mover === 'white' ? 1 : -1;
  for (let r = rank + dir; r >= 0 && r <= 7; r += dir) {
    for (let f = Math.max(0, file - 1); f <= Math.min(7, file + 1); f++) {
      const p = pos.board.get(r * 8 + f);
      if (p && p.color === enemy && p.role === 'pawn') return null;
    }
  }

  const sqName = makeSquare(sq);
  return {
    kind: 'passed_pawn',
    source: 'played',
    priority: 42,
    attackerSq: sqName,
    piece: 'pawn',
    summary: `pushes a passed pawn to ${sqName}`,
  };
}

/**
 * 4-state deterministic motif detector analyzing `posBefore`, `posAfterPlayed`,
 * `posAfterRefutation`, and `posAfterBest` using `chessops/attacks`.
 */
export function detectMoveMotifs(input: DetectMotifsInput): DetectMotifsResult {
  const { move, classification, evalBefore, evalAfter, bestPvUci, refutationPvUci } = input;
  const motifs: TacticalMotif[] = [];

  const posBefore = parsePos(move.fenBefore);
  const posAfterPlayed = parsePos(move.fenAfter);
  const refState = replayUciLine(posAfterPlayed, refutationPvUci, 1);
  const bestState = replayUciLine(posBefore, bestPvUci, 1);

  const mover = move.color;
  const enemy = opposite(mover);

  // 1. Mate transitions & Brilliant sacrifice
  if (move.isCheckmate) {
    motifs.push({
      kind: 'checkmate',
      source: 'played',
      priority: 100,
      summary: `checkmate delivered on ${move.to}`,
    });
  } else if (evalBefore && evalAfter) {
    const moverSign = mover === 'white' ? 1 : -1;
    const beforeMate = evalBefore.type === 'mate' ? evalBefore.value * moverSign : 0;
    const afterMate = evalAfter.type === 'mate' ? evalAfter.value * moverSign : 0;
    if (beforeMate > 0 && afterMate <= 0) {
      motifs.push({
        kind: 'missed_mate',
        source: 'best',
        priority: 98,
        summary: `missed forced mate in ${Math.abs(beforeMate)}`,
      });
    } else if (beforeMate >= 0 && afterMate < 0) {
      motifs.push({
        kind: 'allows_mate',
        source: 'refutation',
        priority: 97,
        summary: `allows forced mate in ${Math.abs(afterMate)}`,
      });
    }
  }

  if (classification === 'brilliant') {
    const toSq = parseSquare(move.to);
    const movedRole = posAfterPlayed && toSq !== undefined ? posAfterPlayed.board.getRole(toSq) : undefined;
    motifs.push({
      kind: 'sacrifice',
      source: 'played',
      priority: 88,
      attackerSq: move.to,
      piece: movedRole,
      summary: movedRole
        ? `sacrifices the ${movedRole} on ${move.to} for a decisive attack`
        : `a bold tactical sacrifice on ${move.to}`,
    });
  }

  motifs.push(...detectPromotion(move, bestPvUci));

  // 2. Played move state
  const fromSq = parseSquare(move.from);
  const toSq = parseSquare(move.to);
  if (posBefore && posAfterPlayed && fromSq !== undefined && toSq !== undefined) {
    const disc = detectDiscoveredAttack(posBefore, posAfterPlayed, fromSq, toSq, mover);
    if (disc) motifs.push(disc);

    const playedFork = detectFork(posAfterPlayed, toSq, 'played');
    if (playedFork) motifs.push(playedFork);

    motifs.push(...detectPinsAndSkewers(posAfterPlayed, mover, 'played'));

    const brPlayed = detectBackRank(posAfterPlayed, enemy, 'played');
    if (brPlayed) motifs.push(brPlayed);

    const deflPlayed = detectDeflection(posAfterPlayed, toSq, mover, 'played');
    if (deflPlayed) motifs.push(deflPlayed);

    const f2f7Played = detectAttackF2F7(posAfterPlayed, mover, toSq, move.ply, 'played');
    if (f2f7Played) motifs.push(f2f7Played);

    const simp = detectSimplification(posBefore, move, classification);
    if (simp) motifs.push(simp);

    const passedPawn = detectPassedPawn(posAfterPlayed, toSq, mover);
    if (passedPawn) motifs.push(passedPawn);

    if (move.isCastle) {
      motifs.push({
        kind: 'castling',
        source: 'played',
        priority: 35,
        summary: 'castles to safeguard the king and connect the rooks',
      });
    }

    const movedRole = posAfterPlayed.board.getRole(toSq);
    if ((movedRole === 'knight' || movedRole === 'bishop') && move.ply <= 24) {
      const startRank = mover === 'white' ? 0 : 7;
      if (Math.floor(fromSq / 8) === startRank) {
        motifs.push({
          kind: 'development',
          source: 'played',
          priority: 25,
          piece: movedRole,
          summary: `develops the ${movedRole} to ${move.to}`,
        });
      }
    }

    if (movedRole === 'rook' || movedRole === 'queen') {
      const file = toSq % 8;
      let pawnsOnFile = 0;
      for (let r = 0; r < 8; r++) {
        if (posAfterPlayed.board.getRole(r * 8 + file) === 'pawn') pawnsOnFile += 1;
      }
      if (pawnsOnFile === 0) {
        motifs.push({
          kind: 'open_file',
          source: 'played',
          priority: 30,
          piece: movedRole,
          summary: `places the ${movedRole} on the open ${move.to[0]}-file`,
        });
      }
    }

    if (CENTER_SQUARES.has(move.to)) {
      motifs.push({
        kind: 'center_control',
        source: 'played',
        priority: 20,
        piece: movedRole,
        summary: `contests the central ${move.to} square`,
      });
    }

    // Immediate tactical/positional consequences against the mover (refutation context)
    const badTrade = detectBadTrade(
      posAfterPlayed,
      move,
      evalBefore,
      evalAfter,
      refutationPvUci,
      classification
    );
    if (badTrade) motifs.push(badTrade);

    motifs.push(...detectHangingPieces(posBefore, posAfterPlayed, mover, toSq, 'refutation'));
    motifs.push(
      ...detectHangingPawns(
        posBefore,
        posAfterPlayed,
        move,
        evalBefore,
        evalAfter,
        refutationPvUci,
        classification
      )
    );
    motifs.push(...detectTrappedPieces(posAfterPlayed, mover, 'refutation'));

    const overloadedRef = detectOverloadedDefender(posAfterPlayed, mover, 'refutation');
    if (overloadedRef) motifs.push(overloadedRef);

    const ks = detectKingSafety(
      posAfterPlayed,
      move,
      evalBefore,
      evalAfter,
      refState,
      classification
    );
    if (ks) motifs.push(ks);

    // Missed winning capture in best move
    const missedCap = detectMissedCapture(posBefore, move, bestPvUci);
    if (missedCap) motifs.push(missedCap);
  }

  // 3. Refutation PV state (what opponent threatens after the played move)
  if (refState && refState.lastMoveTo !== undefined) {
    const refFork = detectFork(refState.pos, refState.lastMoveTo, 'refutation');
    if (refFork) motifs.push(refFork);
    motifs.push(...detectPinsAndSkewers(refState.pos, enemy, 'refutation'));
    const brRef = detectBackRank(refState.pos, mover, 'refutation');
    if (brRef) motifs.push(brRef);
    const deflRef = detectDeflection(refState.pos, refState.lastMoveTo, enemy, 'refutation');
    if (deflRef) motifs.push(deflRef);
    const f2f7Ref = detectAttackF2F7(refState.pos, enemy, refState.lastMoveTo, move.ply, 'refutation');
    if (f2f7Ref) motifs.push(f2f7Ref);
    motifs.push(...detectTrappedPieces(refState.pos, mover, 'refutation'));
  }

  // 4. Best-move PV state (what the engine preferred)
  if (bestState && bestState.lastMoveTo !== undefined) {
    const bestFork = detectFork(bestState.pos, bestState.lastMoveTo, 'best');
    if (bestFork) motifs.push(bestFork);
    motifs.push(...detectPinsAndSkewers(bestState.pos, mover, 'best'));
    const brBest = detectBackRank(bestState.pos, enemy, 'best');
    if (brBest) motifs.push(brBest);
    const deflBest = detectDeflection(bestState.pos, bestState.lastMoveTo, mover, 'best');
    if (deflBest) motifs.push(deflBest);
    const f2f7Best = detectAttackF2F7(bestState.pos, mover, bestState.lastMoveTo, move.ply, 'best');
    if (f2f7Best) motifs.push(f2f7Best);
  }

  // Deduplicate by (kind, source, targets) keeping highest priority
  motifs.sort((a, b) => b.priority - a.priority);
  const deduped: TacticalMotif[] = [];
  const seenMotifs = new Set<string>();
  for (const m of motifs) {
    const key = `${m.kind}:${m.source}:${m.targetSqs?.join(',') ?? ''}`;
    if (seenMotifs.has(key)) continue;
    seenMotifs.add(key);
    deduped.push(m);
  }

  const seenArrows = new Set<string>();
  const motifArrows: Array<{ orig: string; dest: string; brush: ArrowBrush }> = [];
  for (const m of deduped) {
    for (const a of m.arrows ?? []) {
      const key = `${a.orig}-${a.dest}-${a.brush}`;
      if (!seenArrows.has(key) && motifArrows.length < 4) {
        seenArrows.add(key);
        motifArrows.push(a);
      }
    }
  }

  return { motifs: deduped, motifArrows };
}
