import { attacks, between, ray } from 'chessops/attacks';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { makeSquare, parseSquare, parseUci } from 'chessops/util';
import type { Piece, Square } from 'chessops/types';
import type { ArrowBrush, Color, EngineScore, MotifSource, ParsedMove, PieceRole, TacticalMotif } from './types.js';

const ROLE_VALUE: Record<PieceRole, number> = {
  pawn: 1,
  knight: 3,
  bishop: 3,
  rook: 5,
  queen: 9,
  king: 100,
};

const CENTER_SQUARES = new Set(['e4', 'd4', 'e5', 'd5']);

export interface DetectMotifsInput {
  move: ParsedMove;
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

function isHangingOrLoose(pos: Chess, sq: Square, piece: Piece): { hanging: boolean; loose: boolean } {
  const enemy = opposite(piece.color);
  const occupied = pos.board.occupied;
  const attackers = pos.kingAttackers(sq, enemy, occupied);
  if (attackers.isEmpty()) return { hanging: false, loose: false };
  const defenders = pos.kingAttackers(sq, piece.color, occupied);
  if (defenders.isEmpty()) return { hanging: true, loose: true };

  let minAttacker = 100;
  for (const aSq of attackers) {
    const role = pos.board.getRole(aSq);
    if (role) minAttacker = Math.min(minAttacker, ROLE_VALUE[role]);
  }
  return { hanging: false, loose: minAttacker < ROLE_VALUE[piece.role] };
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

function detectHangingPieces(pos: Chess, targetColor: Color, source: MotifSource): TacticalMotif[] {
  const out: TacticalMotif[] = [];
  const brush = source === 'refutation' ? 'threat' : 'best';
  for (const sq of pos.board[targetColor]) {
    const piece = pos.board.get(sq);
    if (!piece || piece.role === 'king' || piece.role === 'pawn') continue;
    const { hanging } = isHangingOrLoose(pos, sq, piece);
    if (!hanging) continue;
    const attackers = pos.kingAttackers(sq, opposite(targetColor), pos.board.occupied);
    const firstAttacker = attackers.first();
    const targetSq = makeSquare(sq);
    const attackerSq = firstAttacker !== undefined ? makeSquare(firstAttacker) : undefined;
    out.push({
      kind: 'hanging_piece',
      source,
      priority: 65 + ROLE_VALUE[piece.role] * 2,
      attackerSq,
      targetSqs: [targetSq],
      piece: piece.role,
      summary: `leaves the ${piece.role} on ${targetSq} undefended and attacked`,
      arrows: attackerSq ? [{ orig: attackerSq, dest: targetSq, brush }] : [],
    });
  }
  return out;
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
  const { move, evalBefore, evalAfter, bestPvUci, refutationPvUci } = input;
  const motifs: TacticalMotif[] = [];

  const posBefore = parsePos(move.fenBefore);
  const posAfterPlayed = parsePos(move.fenAfter);
  const refState = replayUciLine(posAfterPlayed, refutationPvUci, 1);
  const bestState = replayUciLine(posBefore, bestPvUci, 1);

  const mover = move.color;
  const enemy = opposite(mover);

  // 1. Mate transitions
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
          summary: `places the ${movedRole} on the open ${move.to[0]}-file`,
        });
      }
    }

    if (CENTER_SQUARES.has(move.to)) {
      motifs.push({
        kind: 'center_control',
        source: 'played',
        priority: 20,
        summary: `contests the central ${move.to} square`,
      });
    }

    // Hanging mover pieces immediately after the played move (refutation context)
    motifs.push(...detectHangingPieces(posAfterPlayed, mover, 'refutation'));
  }

  // 3. Refutation PV state (what opponent threatens after the played move)
  if (refState && refState.lastMoveTo !== undefined) {
    const refFork = detectFork(refState.pos, refState.lastMoveTo, 'refutation');
    if (refFork) motifs.push(refFork);
    motifs.push(...detectPinsAndSkewers(refState.pos, enemy, 'refutation'));
    const brRef = detectBackRank(refState.pos, mover, 'refutation');
    if (brRef) motifs.push(brRef);
  }

  // 4. Best-move PV state (what the engine preferred)
  if (bestState && bestState.lastMoveTo !== undefined) {
    const bestFork = detectFork(bestState.pos, bestState.lastMoveTo, 'best');
    if (bestFork) motifs.push(bestFork);
    motifs.push(...detectPinsAndSkewers(bestState.pos, mover, 'best'));
    const brBest = detectBackRank(bestState.pos, enemy, 'best');
    if (brBest) motifs.push(brBest);
  }

  // Sort by priority descending and deduplicate arrows
  motifs.sort((a, b) => b.priority - a.priority);
  const seen = new Set<string>();
  const motifArrows: Array<{ orig: string; dest: string; brush: ArrowBrush }> = [];
  for (const m of motifs) {
    for (const a of m.arrows ?? []) {
      const key = `${a.orig}-${a.dest}-${a.brush}`;
      if (!seen.has(key) && motifArrows.length < 4) {
        seen.add(key);
        motifArrows.push(a);
      }
    }
  }

  return { motifs, motifArrows };
}
