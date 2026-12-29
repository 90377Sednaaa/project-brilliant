import { Chess } from 'chessops/chess';
import { defaultPosition } from 'chessops/variant';
import { chessgroundDests } from 'chessops/compat';
import { makeFen, parseFen } from 'chessops/fen';
import { parsePgn, startingPosition } from 'chessops/pgn';
import { makeSanAndPlay, parseSan } from 'chessops/san';
import { makeUci, parseUci } from 'chessops/util';
import { matchOpening } from './openings.js';
import { computeMaterialSnapshot, normalizeResult, parseTimeControl } from './tcn.js';
import type { Color, GameSource, ImportedGame, ParsedMove, PieceRole, PromotionPiece } from './types.js';

function parseClkComment(comments?: string[]): number | undefined {
  if (!comments || comments.length === 0) return undefined;
  for (const c of comments) {
    const m = c.match(/\[%clk\s+(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)\]/);
    if (m) {
      const h = m[1] ? Number(m[1]) : 0;
      const min = Number(m[2]);
      const sec = Number(m[3]);
      if (
        Number.isFinite(h) &&
        Number.isFinite(min) &&
        Number.isFinite(sec) &&
        min < 60 &&
        sec < 60
      ) {
        return Math.round((h * 3600 + min * 60 + sec) * 10) / 10;
      }
    }
  }
  return undefined;
}

export function uciToFromToPromo(uci: string): { from: string; to: string; promotion?: PromotionPiece } {
  const clean = uci.trim();
  const from = clean.slice(0, 2);
  const to = clean.slice(2, 4);
  const p = clean[4]?.toLowerCase();
  const promotion: PromotionPiece | undefined =
    p === 'q' || p === 'r' || p === 'b' || p === 'n' ? p : undefined;
  return { from, to, promotion };
}

/**
 * Parses a PGN string into a normalized ImportedGame with FEN snapshots,
 * material balances, clocks (from [%clk] comments), and ECO opening detection.
 */
export function parsePgnGame(
  pgnText: string,
  options?: { id?: string; source?: GameSource; sourceUrl?: string }
): ImportedGame {
  const games = parsePgn(pgnText.trim());
  const game = games[0];
  if (!game) {
    throw new Error('Could not parse PGN text.');
  }

  const headers: Record<string, string> = {};
  for (const [k, v] of game.headers.entries()) {
    headers[k] = v;
  }

  const startRes = startingPosition(game.headers);
  if (!startRes.isOk) {
    throw new Error(`Invalid PGN starting position: ${startRes.error.message}`);
  }
  const pos = startRes.value;
  if (!(pos instanceof Chess)) {
    throw new Error('Only standard Chess positions are supported in Phase 1 review.');
  }

  const initialFen = makeFen(pos.toSetup());
  const timeControl = parseTimeControl(headers['TimeControl']);
  let prevWhiteClock = timeControl?.baseSeconds;
  let prevBlackClock = timeControl?.baseSeconds;
  const incSec = timeControl?.incrementSeconds ?? 0;

  const moves: ParsedMove[] = [];
  let ply = 0;

  for (const node of game.moves.mainline()) {
    const move = parseSan(pos, node.san);
    if (!move) break;

    ply++;
    const color: Color = pos.turn;
    const moveNumber = pos.fullmoves;
    const fenBefore = makeFen(pos.toSetup());
    const rawUci = makeUci(move);

    const toSq = 'to' in move ? move.to : undefined;
    const fromSq = 'from' in move ? move.from : undefined;
    const capturedRole = toSq !== undefined ? pos.board.getRole(toSq) : undefined;
    const isEnPassant =
      fromSq !== undefined &&
      toSq !== undefined &&
      pos.board.getRole(fromSq) === 'pawn' &&
      fromSq % 8 !== toSq % 8 &&
      capturedRole === undefined;
    const isCapture = Boolean(capturedRole) || isEnPassant;
    const capturedPiece = isEnPassant
      ? 'pawn'
      : capturedRole && capturedRole !== 'king'
        ? capturedRole
        : undefined;

    const movingRole = fromSq !== undefined ? pos.board.getRole(fromSq) : undefined;
    const isCastle =
      movingRole === 'king' &&
      fromSq !== undefined &&
      toSq !== undefined &&
      (Math.abs((toSq % 8) - (fromSq % 8)) > 1 || Boolean(pos.board.get(toSq)?.color === color));

    // Convert king-to-rook castling UCI into standard e1g1/e1c1/e8g8/e8c8 display coordinates
    let { from, to, promotion } = uciToFromToPromo(rawUci);
    if (isCastle && from === 'e1' && to === 'h1') to = 'g1';
    else if (isCastle && from === 'e1' && to === 'a1') to = 'c1';
    else if (isCastle && from === 'e8' && to === 'h8') to = 'g8';
    else if (isCastle && from === 'e8' && to === 'a8') to = 'c8';

    const san = makeSanAndPlay(pos, move);
    const fenAfter = makeFen(pos.toSetup());
    const mat = computeMaterialSnapshot(pos);

    const clockRemainingSec = parseClkComment(node.comments);
    let clockElapsedSec: number | undefined;
    if (clockRemainingSec !== undefined) {
      const prev = color === 'white' ? prevWhiteClock : prevBlackClock;
      if (prev !== undefined) {
        clockElapsedSec = Math.max(0, Math.round((prev + incSec - clockRemainingSec) * 10) / 10);
      }
      if (color === 'white') prevWhiteClock = clockRemainingSec;
      else prevBlackClock = clockRemainingSec;
    }

    moves.push({
      ply,
      moveNumber,
      color,
      san,
      uci: `${from}${to}${promotion ?? ''}`,
      from,
      to,
      promotion,
      fenBefore,
      fenAfter,
      isCapture,
      isCheck: pos.isCheck(),
      isCheckmate: pos.isCheckmate(),
      isCastle,
      isPromotion: Boolean(promotion),
      clockRemainingSec,
      clockElapsedSec,
      capturedPiece,
      materialDiff: mat.materialDiff,
      capturedByWhite: mat.capturedByWhite,
      capturedByBlack: mat.capturedByBlack,
    });
  }

  const isCustomStart = Boolean(headers['SetUp'] === '1' || headers['FEN']);
  const opening = isCustomStart ? null : matchOpening(moves.map((m) => m.san));
  const whiteElo = headers['WhiteElo'] ? Number(headers['WhiteElo']) : undefined;
  const blackElo = headers['BlackElo'] ? Number(headers['BlackElo']) : undefined;
  const id =
    options?.id ??
    headers['Link']?.match(/(\d+)$/)?.[1] ??
    `pgn-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  return {
    id,
    source: options?.source ?? 'pgn',
    sourceUrl: options?.sourceUrl ?? headers['Link'] ?? headers['Site'],
    variant: 'standard',
    headers,
    white: {
      name: headers['White'] ?? 'White',
      rating: Number.isFinite(whiteElo) ? whiteElo : undefined,
    },
    black: {
      name: headers['Black'] ?? 'Black',
      rating: Number.isFinite(blackElo) ? blackElo : undefined,
    },
    result: normalizeResult(headers['Result']),
    termination: headers['Termination'],
    date: headers['Date'],
    timeControl,
    initialFen,
    moves,
    pgn: pgnText.trim(),
    opening,
  };
}

/**
 * Wraps a raw FEN snapshot into an ImportedGame shell for instant position analysis.
 */
export function parseFenGame(fenText: string): ImportedGame {
  const cleaned = fenText.trim();
  const setupRes = parseFen(cleaned);
  if (!setupRes.isOk) {
    throw new Error(`Invalid FEN: ${setupRes.error.message}`);
  }
  const posRes = Chess.fromSetup(setupRes.value);
  if (!posRes.isOk) {
    throw new Error(`Illegal FEN position: ${posRes.error.message}`);
  }
  const normalizedFen = makeFen(posRes.value.toSetup());
  return {
    id: `fen-${Date.now()}`,
    source: 'fen',
    variant: 'standard',
    headers: { SetUp: '1', FEN: normalizedFen, White: 'White', Black: 'Black', Result: '*' },
    white: { name: 'White' },
    black: { name: 'Black' },
    result: '*',
    initialFen: normalizedFen,
    moves: [],
    pgn: `[SetUp "1"]\n[FEN "${normalizedFen}"]\n\n*`,
    opening: null,
  };
}

/**
 * Returns legal Chessground destination squares for a FEN position.
 */
export function getLegalDests(fen: string): Map<string, string[]> {
  const setupRes = parseFen(fen);
  if (!setupRes.isOk) return new Map();
  const posRes = Chess.fromSetup(setupRes.value);
  if (!posRes.isOk) return new Map();
  const dests = chessgroundDests(posRes.value);
  return dests as Map<string, string[]>;
}

/**
 * Returns the color of the king currently in check in the given FEN, or `false`
 * when neither king is in check. Derived from the position itself rather than
 * the last move's SAN suffix so history, retries and custom FENs never light the
 * wrong king.
 */
export function getCheckColorForFen(fen: string): Color | false {
  const setupRes = parseFen(fen);
  if (!setupRes.isOk) return false;
  const posRes = Chess.fromSetup(setupRes.value);
  if (!posRes.isOk) return false;
  return posRes.value.isCheck() ? posRes.value.turn : false;
}

/**
 * Converts a sequence of UCI moves from a starting FEN into SAN strings.
 */
export function uciLineToSan(fen: string, uciMoves: string[], maxMoves = 6): string[] {
  const setupRes = parseFen(fen);
  if (!setupRes.isOk) return [];
  const posRes = Chess.fromSetup(setupRes.value);
  if (!posRes.isOk) return [];
  const pos = posRes.value;
  const out: string[] = [];

  for (const raw of uciMoves.slice(0, maxMoves)) {
    let move = parseUci(raw);
    if (!move || !pos.isLegal(move)) {
      // Handle e1g1/e8g8 style castling returned by Stockfish
      const from = raw.slice(0, 2);
      const to = raw.slice(2, 4);
      const alt =
        from === 'e1' && to === 'g1'
          ? 'e1h1'
          : from === 'e1' && to === 'c1'
            ? 'e1a1'
            : from === 'e8' && to === 'g8'
              ? 'e8h8'
              : from === 'e8' && to === 'c8'
                ? 'e8a8'
                : undefined;
      move = alt ? parseUci(alt) : undefined;
    }
    if (!move || !pos.isLegal(move)) break;
    out.push(makeSanAndPlay(pos, move));
  }
  return out;
}

/**
 * Attempts to apply a move (from/to/promotion) to a FEN and returns the resulting SAN and FEN.
 */
export function applyMoveToFen(
  fen: string,
  from: string,
  to: string,
  promotion?: PromotionPiece
): { san: string; uci: string; fen: string; isCapture: boolean; isCheck: boolean; isCheckmate: boolean } | null {
  const setupRes = parseFen(fen);
  if (!setupRes.isOk) return null;
  const posRes = Chess.fromSetup(setupRes.value);
  if (!posRes.isOk) return null;
  const pos = posRes.value;

  const candidates = [`${from}${to}${promotion ?? ''}`];
  if (from === 'e1' && to === 'g1') candidates.push('e1h1');
  if (from === 'e1' && to === 'c1') candidates.push('e1a1');
  if (from === 'e8' && to === 'g8') candidates.push('e8h8');
  if (from === 'e8' && to === 'c8') candidates.push('e8a8');

  let legalMove;
  for (const c of candidates) {
    const parsed = parseUci(c);
    if (parsed && pos.isLegal(parsed)) {
      legalMove = parsed;
      break;
    }
  }
  if (!legalMove) return null;

  const fromSq = 'from' in legalMove ? legalMove.from : undefined;
  const toSq = 'to' in legalMove ? legalMove.to : undefined;
  const capturedRole = toSq !== undefined ? pos.board.getRole(toSq) : undefined;
  const isEnPassant =
    fromSq !== undefined &&
    toSq !== undefined &&
    pos.board.getRole(fromSq) === 'pawn' &&
    fromSq % 8 !== toSq % 8 &&
    capturedRole === undefined;
  const isCapture = Boolean(capturedRole) || isEnPassant;
  const san = makeSanAndPlay(pos, legalMove);
  return {
    san,
    uci: `${from}${to}${promotion ?? ''}`,
    fen: makeFen(pos.toSetup()),
    isCapture,
    isCheck: pos.isCheck(),
    isCheckmate: pos.isCheckmate(),
  };
}

/**
 * Applies a legal move to a FEN and returns a full `ParsedMove` (normalized castling
 * coordinates, captured piece including en passant, material snapshot, check/mate flags)
 * suitable for `classifyMove` / `classifyVariationMove` in What-If scenarios.
 */
export function buildParsedMoveFromFen(
  fenBefore: string,
  rawFrom: string,
  rawTo: string,
  promotion?: PromotionPiece,
  ply = 1
): ParsedMove | null {
  const setupRes = parseFen(fenBefore);
  if (!setupRes.isOk) return null;
  const posRes = Chess.fromSetup(setupRes.value);
  if (!posRes.isOk) return null;
  const pos = posRes.value;

  const fromClean = rawFrom.trim().toLowerCase();
  const toClean = rawTo.trim().toLowerCase();
  const candidates = [`${fromClean}${toClean}${promotion ?? ''}`];
  if (fromClean === 'e1' && toClean === 'g1') candidates.push('e1h1');
  if (fromClean === 'e1' && toClean === 'c1') candidates.push('e1a1');
  if (fromClean === 'e8' && toClean === 'g8') candidates.push('e8h8');
  if (fromClean === 'e8' && toClean === 'c8') candidates.push('e8a8');

  let legalMove;
  for (const c of candidates) {
    const parsed = parseUci(c);
    if (parsed && pos.isLegal(parsed)) {
      legalMove = parsed;
      break;
    }
  }
  if (!legalMove) return null;

  const color: Color = pos.turn;
  const moveNumber = pos.fullmoves;
  const fromSq = 'from' in legalMove ? legalMove.from : undefined;
  const toSq = 'to' in legalMove ? legalMove.to : undefined;
  const capturedRole = toSq !== undefined ? pos.board.getRole(toSq) : undefined;
  const isEnPassant =
    fromSq !== undefined &&
    toSq !== undefined &&
    pos.board.getRole(fromSq) === 'pawn' &&
    fromSq % 8 !== toSq % 8 &&
    capturedRole === undefined;
  const isCapture = Boolean(capturedRole) || isEnPassant;
  const capturedPiece = isEnPassant
    ? 'pawn'
    : capturedRole && capturedRole !== 'king'
      ? capturedRole
      : undefined;

  const movingRole = fromSq !== undefined ? pos.board.getRole(fromSq) : undefined;
  const isCastle =
    movingRole === 'king' &&
    fromSq !== undefined &&
    toSq !== undefined &&
    (Math.abs((toSq % 8) - (fromSq % 8)) > 1 || Boolean(pos.board.get(toSq)?.color === color));

  let { from, to, promotion: parsedPromo } = uciToFromToPromo(makeUci(legalMove));
  if (isCastle && from === 'e1' && to === 'h1') to = 'g1';
  else if (isCastle && from === 'e1' && to === 'a1') to = 'c1';
  else if (isCastle && from === 'e8' && to === 'h8') to = 'g8';
  else if (isCastle && from === 'e8' && to === 'a8') to = 'c8';

  const finalPromo = promotion ?? parsedPromo;
  const san = makeSanAndPlay(pos, legalMove);
  const fenAfter = makeFen(pos.toSetup());
  const mat = computeMaterialSnapshot(pos);

  return {
    ply,
    moveNumber,
    color,
    san,
    uci: `${from}${to}${finalPromo ?? ''}`,
    from,
    to,
    promotion: finalPromo,
    fenBefore,
    fenAfter,
    isCapture,
    isCheck: pos.isCheck(),
    isCheckmate: pos.isCheckmate(),
    isCastle,
    isPromotion: Boolean(finalPromo),
    capturedPiece,
    materialDiff: mat.materialDiff,
    capturedByWhite: mat.capturedByWhite,
    capturedByBlack: mat.capturedByBlack,
  };
}

export function getStartingFen(): string {
  return makeFen(defaultPosition('chess').toSetup());
}

/**
 * Computes material balance and captured pieces directly from any FEN string.
 */
export function computeMaterialFromFen(fen: string): {
  materialDiff: number;
  capturedByWhite: Array<Exclude<PieceRole, 'king'>>;
  capturedByBlack: Array<Exclude<PieceRole, 'king'>>;
} | null {
  const setupRes = parseFen(fen);
  if (!setupRes.isOk) return null;
  const posRes = Chess.fromSetup(setupRes.value);
  if (!posRes.isOk) return null;
  return computeMaterialSnapshot(posRes.value);
}

/**
 * Built-in offline sample PGN (Caro-Kann Defense: Two Knights Attack, matching the
 * user's Chess.com sample game) so first-time visitors can run Game Review offline in 1 click.
 */
export const SAMPLE_GAME_PGN = `[Event "Live Chess"]
[Site "Chess.com"]
[Date "2026.12.18"]
[White "FarawayMonkey"]
[Black "90377Sedna"]
[Result "0-1"]
[ECO "B10"]
[WhiteElo "564"]
[BlackElo "582"]
[TimeControl "600"]
[Termination "90377Sedna won by checkmate"]
[Link "https://www.chess.com/game/live/190011007216"]

1. e4 {[%clk 0:09:57.2]} 1... c6 {[%clk 0:09:54.9]} 2. Nc3 {[%clk 0:09:43.7]} 2... d5 {[%clk 0:09:50.6]} 3. Nf3 {[%clk 0:09:41.4]} 3... dxe4 {[%clk 0:09:43.4]} 4. Nxe4 {[%clk 0:09:39.8]} 4... e6 {[%clk 0:09:23.6]} 5. c4 {[%clk 0:09:33.6]} 5... Nf6 {[%clk 0:09:17.2]} 6. d3 {[%clk 0:09:23.7]} 6... Nbd7 {[%clk 0:08:47.8]} 7. h3 {[%clk 0:09:11.8]} 7... e5 {[%clk 0:08:45.3]} 8. g4 {[%clk 0:09:07.0]} 8... Nxe4 {[%clk 0:08:25.0]} 9. dxe4 {[%clk 0:09:05.4]} 9... Nc5 {[%clk 0:08:24.4]} 10. Nxe5 {[%clk 0:08:57.6]} 10... Bd6 {[%clk 0:08:03.8]} 11. f4 {[%clk 0:08:32.6]} 11... O-O {[%clk 0:07:57.7]} 12. b4 {[%clk 0:08:22.0]} 12... Nxe4 {[%clk 0:07:54.0]} 13. Bd3 {[%clk 0:08:06.7]} 13... Bxb4+ {[%clk 0:07:27.4]} 14. Ke2 {[%clk 0:08:01.3]} 14... Nc3+ {[%clk 0:07:25.1]} 15. Kd2 {[%clk 0:07:48.9]} 15... Nxd1+ {[%clk 0:07:25.0]} 16. Kxd1 {[%clk 0:07:47.7]} 16... Qd4 {[%clk 0:07:17.6]} 17. Re1 {[%clk 0:07:44.3]} 17... Qxa1 {[%clk 0:07:15.7]} 18. Nxf7 {[%clk 0:07:41.9]} 18... Rxf7 {[%clk 0:07:13.9]} 19. Re8+ {[%clk 0:07:38.0]} 19... Rf8 {[%clk 0:07:09.1]} 20. Bxh7+ {[%clk 0:07:34.2]} 20... Kxh7 {[%clk 0:07:04.0]} 21. Rxf8 {[%clk 0:07:31.5]} 21... Qd4+ {[%clk 0:07:00.2]} 22. Bd2 {[%clk 0:07:28.0]} 22... Qxd2# {[%clk 0:06:58.5]} 0-1`;
