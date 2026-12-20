import { Chess } from 'chessops/chess';
import { defaultPosition } from 'chessops/variant';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSanAndPlay } from 'chessops/san';
import { makeUci, parseSquare, parseUci } from 'chessops/util';
import type { Color, ImportedGame, ParsedMove, PieceRole, PromotionPiece, TimeControlInfo } from './types.js';
import { matchOpening } from './openings.js';

export const TCN_CHARS =
  'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?{~}(^)[_]@#$,./&-*++=';

const PROMOTION_PIECES: ReadonlyArray<PromotionPiece | 'k' | 'p'> = ['q', 'n', 'r', 'b', 'k', 'p'];
const FILES = 'abcdefgh';

export interface DecodedTcnMove {
  from: string;
  to: string;
  promotion?: PromotionPiece;
  uci: string;
  dropRole?: PieceRole;
}

function squareIndexToAlgebraic(idx: number): string {
  const file = FILES[idx % 8];
  const rank = Math.floor(idx / 8) + 1;
  return `${file}${rank}`;
}

/**
 * Decodes Chess.com's proprietary Two-Character Notation (TCN) move list into coordinate moves.
 */
export function decodeTcn(moveList: string): DecodedTcnMove[] {
  const result: DecodedTcnMove[] = [];
  if (!moveList) return result;

  if (moveList.length % 2 !== 0) {
    throw new Error(`Invalid TCN length (${moveList.length}): must be even`);
  }
  for (let i = 0; i + 1 < moveList.length; i += 2) {
    const chA = moveList[i];
    const chB = moveList[i + 1];
    if (chA === undefined || chB === undefined) break;

    const a = TCN_CHARS.indexOf(chA);
    let b = TCN_CHARS.indexOf(chB);
    if (a === -1 || b === -1) {
      throw new Error(`Invalid TCN characters "${chA}${chB}" at index ${i}`);
    }

    let promotion: PromotionPiece | undefined;
    let dropRole: PieceRole | undefined;

    if (a > 75) {
      if (b < 0 || b > 63) {
        throw new Error(`Invalid TCN drop target index ${b} at index ${i}`);
      }
      const dropMap: Record<number, PieceRole> = {
        76: 'queen',
        77: 'knight',
        78: 'rook',
        79: 'bishop',
        80: 'pawn',
      };
      dropRole = dropMap[a] ?? 'pawn';
      const to = squareIndexToAlgebraic(b);
      result.push({ from: to, to, dropRole, uci: `${(dropRole[0] ?? 'p').toUpperCase()}@${to}` });
      continue;
    }

    if (b > 63) {
      const pieceIdx = Math.floor((b - 64) / 3);
      const promoChar = PROMOTION_PIECES[pieceIdx];
      if (!promoChar || promoChar === 'k' || promoChar === 'p') {
        throw new Error(`Invalid TCN promotion code at index ${i}`);
      }
      promotion = promoChar;
      const direction = a < 16 ? -8 : 8;
      const fileDelta = ((b - 64) % 3) - 1;
      const targetFile = (a % 8) + fileDelta;
      b = a + direction + fileDelta;
      if (targetFile < 0 || targetFile > 7 || b < 0 || b > 63) {
        throw new Error(`Out-of-bounds TCN promotion target at index ${i}`);
      }
    }

    const from = squareIndexToAlgebraic(a);
    const to = squareIndexToAlgebraic(b);
    const uci = `${from}${to}${promotion ?? ''}`;
    result.push({ from, to, promotion, uci });
  }

  return result;
}

export function parseTimeControl(raw?: string | number): TimeControlInfo | undefined {
  if (raw === undefined || raw === null) return undefined;
  const text = String(raw).trim();
  if (!text) return undefined;

  if (text.includes('/')) {
    const parts = text.split('/');
    const seconds = Number(parts[1]);
    const days = Number.isFinite(seconds) ? Math.round(seconds / 86400) : 1;
    return {
      raw: text,
      baseSeconds: Number.isFinite(seconds) ? seconds : 86400,
      incrementSeconds: 0,
      label: `${days} day${days === 1 ? '' : 's'}`,
      category: 'daily',
    };
  }

  const [baseStr, incStr] = text.split('+');
  const baseSeconds = Number(baseStr ?? 0);
  const incrementSeconds = incStr === undefined ? 0 : Number(incStr);
  if (
    !Number.isFinite(baseSeconds) ||
    baseSeconds <= 0 ||
    !Number.isFinite(incrementSeconds) ||
    incrementSeconds < 0
  ) {
    return undefined;
  }

  const estimatedTotal = baseSeconds + 40 * incrementSeconds;
  let category: TimeControlInfo['category'] = 'rapid';
  if (estimatedTotal < 180) category = 'bullet';
  else if (estimatedTotal < 600) category = 'blitz';
  else if (estimatedTotal < 3600) category = 'rapid';
  else category = 'custom';

  const mins = Math.floor(baseSeconds / 60);
  const secs = baseSeconds % 60;
  const baseLabel = mins > 0 ? (secs > 0 ? `${mins}m ${secs}s` : `${mins} min`) : `${baseSeconds}s`;
  const label = incrementSeconds > 0 ? `${mins}+${incrementSeconds}` : baseLabel;

  return { raw: text, baseSeconds, incrementSeconds, label, category };
}

/**
 * Parses Chess.com moveTimestamps (tenths of a second remaining after each ply) into
 * remaining seconds and elapsed seconds per ply.
 */
export function parseChessComTimestamps(
  moveTimestamps: string | undefined,
  baseSeconds: number,
  incrementSeconds: number
): Array<{ remainingSec: number; elapsedSec: number }> {
  if (!moveTimestamps || !Number.isFinite(baseSeconds) || baseSeconds <= 0) return [];
  const rawTokens = moveTimestamps
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  let prevWhite = baseSeconds;
  let prevBlack = baseSeconds;
  const out: Array<{ remainingSec: number; elapsedSec: number }> = [];

  for (let i = 0; i < rawTokens.length; i++) {
    const tenths = Number(rawTokens[i]);
    if (!Number.isFinite(tenths)) break;
    const remainingSec = Math.max(0, tenths / 10);
    const isWhite = i % 2 === 0;
    const prev = isWhite ? prevWhite : prevBlack;
    const elapsedSec = Math.max(0, Math.round((prev + incrementSeconds - remainingSec) * 10) / 10);
    if (isWhite) prevWhite = remainingSec;
    else prevBlack = remainingSec;
    out.push({ remainingSec, elapsedSec });
  }

  return out;
}

const PIECE_VALUES: Record<Exclude<PieceRole, 'king'>, number> = {
  pawn: 1,
  knight: 3,
  bishop: 3,
  rook: 5,
  queen: 9,
};

export function computeMaterialSnapshot(pos: Chess): {
  materialDiff: number;
  capturedByWhite: Array<Exclude<PieceRole, 'king'>>;
  capturedByBlack: Array<Exclude<PieceRole, 'king'>>;
} {
  const startCounts: Record<Exclude<PieceRole, 'king'>, number> = {
    queen: 1,
    rook: 2,
    bishop: 2,
    knight: 2,
    pawn: 8,
  };
  const order: Array<Exclude<PieceRole, 'king'>> = ['pawn', 'knight', 'bishop', 'rook', 'queen'];

  const whiteCounts: Record<Exclude<PieceRole, 'king'>, number> = {
    queen: 0,
    rook: 0,
    bishop: 0,
    knight: 0,
    pawn: 0,
  };
  const blackCounts: Record<Exclude<PieceRole, 'king'>, number> = {
    queen: 0,
    rook: 0,
    bishop: 0,
    knight: 0,
    pawn: 0,
  };

  for (const sq of pos.board.white) {
    const role = pos.board.getRole(sq);
    if (role && role !== 'king') whiteCounts[role] += 1;
  }
  for (const sq of pos.board.black) {
    const role = pos.board.getRole(sq);
    if (role && role !== 'king') blackCounts[role] += 1;
  }

  let materialDiff = 0;
  const capturedByWhite: Array<Exclude<PieceRole, 'king'>> = [];
  const capturedByBlack: Array<Exclude<PieceRole, 'king'>> = [];

  for (const role of order) {
    materialDiff += (whiteCounts[role] - blackCounts[role]) * PIECE_VALUES[role];
    const blackLost = Math.max(0, startCounts[role] - blackCounts[role]);
    const whiteLost = Math.max(0, startCounts[role] - whiteCounts[role]);
    for (let i = 0; i < blackLost; i++) capturedByWhite.push(role);
    for (let i = 0; i < whiteLost; i++) capturedByBlack.push(role);
  }

  return { materialDiff, capturedByWhite, capturedByBlack };
}

function normalizeCastlingUci(pos: Chess, from: string, to: string, promo?: PromotionPiece): string {
  const fromSq = parseSquare(from);
  const role = fromSq !== undefined ? pos.board.getRole(fromSq) : undefined;
  if (role === 'king') {
    if (from === 'e1' && to === 'g1') return 'e1h1';
    if (from === 'e1' && to === 'c1') return 'e1a1';
    if (from === 'e8' && to === 'g8') return 'e8h8';
    if (from === 'e8' && to === 'c8') return 'e8a8';
  }
  return `${from}${to}${promo ?? ''}`;
}

function resolveMove(pos: Chess, uciCandidate: string, from: string, to: string, promo?: PromotionPiece) {
  let move = parseUci(uciCandidate);
  if (move && pos.isLegal(move)) return move;
  const altUci = normalizeCastlingUci(pos, from, to, promo);
  move = parseUci(altUci);
  if (move && pos.isLegal(move)) return move;
  return undefined;
}

export interface ChessComCallbackPayload {
  game?: {
    id?: number | string;
    uuid?: string;
    moveList?: string;
    moveTimestamps?: string;
    initialSetup?: string;
    pgnHeaders?: Record<string, string | number>;
    resultMessage?: string;
    colorOfWinner?: string;
    endTime?: number;
    timeControl?: string | number;
    baseTime1?: number;
    timeIncrement1?: number;
  };
  players?: {
    top?: { username?: string; rating?: number; countryName?: string; color?: string };
    bottom?: { username?: string; rating?: number; countryName?: string; color?: string };
  };
}

function buildPgnFromMoves(headers: Record<string, string>, moves: ParsedMove[], result: string): string {
  const headerLines = Object.entries(headers).map(([k, v]) => `[${k} "${String(v).replace(/"/g, '\\"')}"]`);
  const tokens: string[] = [];
  for (const m of moves) {
    if (m.color === 'white') tokens.push(`${m.moveNumber}.`);
    else if (m.ply === 1) tokens.push(`${m.moveNumber}...`);
    tokens.push(m.san);
    if (m.clockRemainingSec !== undefined) {
      const total = Math.max(0, m.clockRemainingSec);
      const hrs = Math.floor(total / 3600);
      const mins = Math.floor((total % 3600) / 60);
      const secs = (total % 60).toFixed(1).padStart(4, '0');
      tokens.push(`{[%clk ${hrs}:${String(mins).padStart(2, '0')}:${secs}]}`);
    }
  }
  tokens.push(result);
  return `${headerLines.join('\n')}\n\n${tokens.join(' ')}\n`;
}

export function normalizeResult(raw?: string): '1-0' | '0-1' | '1/2-1/2' | '*' {
  if (raw === '1-0' || raw === '0-1' || raw === '1/2-1/2') return raw;
  return '*';
}

export function chessComCallbackToGame(
  payload: ChessComCallbackPayload,
  sourceUrl?: string
): ImportedGame {
  const game = payload?.game;
  if (!game || typeof game.moveList !== 'string') {
    throw new Error('Chess.com callback payload does not contain a valid moveList.');
  }

  const rawHeaders = game.pgnHeaders ?? {};
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawHeaders)) {
    headers[k] = String(v);
  }

  const initialFen =
    (typeof game.initialSetup === 'string' && game.initialSetup.trim()) ||
    headers['FEN'] ||
    makeFen(defaultPosition('chess').toSetup());

  const setupRes = parseFen(initialFen);
  if (!setupRes.isOk) {
    throw new Error(`Invalid initial FEN in Chess.com game: ${initialFen}`);
  }
  const posRes = Chess.fromSetup(setupRes.value);
  if (!posRes.isOk) {
    throw new Error(`Illegal starting position in Chess.com game: ${initialFen}`);
  }
  const pos = posRes.value;

  const tcRaw = headers['TimeControl'] ?? (game.timeControl !== undefined ? String(game.timeControl) : undefined);
  const timeControl = parseTimeControl(tcRaw);
  const baseSeconds = timeControl?.baseSeconds ?? (game.baseTime1 ? game.baseTime1 / 10 : 600);
  const incSeconds = timeControl?.incrementSeconds ?? (game.timeIncrement1 ? game.timeIncrement1 / 10 : 0);

  const decoded = decodeTcn(game.moveList);
  const clocks = parseChessComTimestamps(game.moveTimestamps, baseSeconds, incSeconds);

  const moves: ParsedMove[] = [];
  for (let i = 0; i < decoded.length; i++) {
    const dm = decoded[i];
    if (!dm) break;
    const fenBefore = makeFen(pos.toSetup());
    const turn: Color = pos.turn;
    const moveNumber = pos.fullmoves;

    const legalMove = resolveMove(pos, dm.uci, dm.from, dm.to, dm.promotion);
    if (!legalMove) {
      throw new Error(`Illegal decoded TCN move "${dm.uci}" at ply ${i + 1} (${fenBefore})`);
    }

    const toSq = 'to' in legalMove ? legalMove.to : undefined;
    const fromSq = 'from' in legalMove ? legalMove.from : undefined;
    const capturedRole =
      toSq !== undefined ? pos.board.getRole(toSq) : undefined;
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
      (Math.abs((toSq % 8) - (fromSq % 8)) > 1 || Boolean(pos.board.get(toSq)?.color === turn));

    const standardUci = `${dm.from}${dm.to}${dm.promotion ?? ''}`;
    const san = makeSanAndPlay(pos, legalMove);
    const fenAfter = makeFen(pos.toSetup());
    const mat = computeMaterialSnapshot(pos);
    const clk = clocks[i];

    moves.push({
      ply: i + 1,
      moveNumber,
      color: turn,
      san,
      uci: standardUci || makeUci(legalMove),
      from: dm.from,
      to: dm.to,
      promotion: dm.promotion,
      fenBefore,
      fenAfter,
      isCapture,
      isCheck: pos.isCheck(),
      isCheckmate: pos.isCheckmate(),
      isCastle,
      isPromotion: Boolean(dm.promotion),
      clockRemainingSec: clk?.remainingSec,
      clockElapsedSec: clk?.elapsedSec,
      capturedPiece,
      materialDiff: mat.materialDiff,
      capturedByWhite: mat.capturedByWhite,
      capturedByBlack: mat.capturedByBlack,
    });
  }

  const opening = matchOpening(moves.map((m) => m.san));
  const result = normalizeResult(headers['Result']);
  const id = String(game.id ?? game.uuid ?? `chesscom-${Date.now()}`);

  const topPlayer = payload.players?.top;
  const bottomPlayer = payload.players?.bottom;
  const whiteMeta = topPlayer?.color === 'white' ? topPlayer : bottomPlayer?.color === 'white' ? bottomPlayer : undefined;
  const blackMeta = topPlayer?.color === 'black' ? topPlayer : bottomPlayer?.color === 'black' ? bottomPlayer : undefined;

  const whiteName = headers['White'] ?? whiteMeta?.username ?? 'White';
  const blackName = headers['Black'] ?? blackMeta?.username ?? 'Black';
  const whiteRating = headers['WhiteElo'] ? Number(headers['WhiteElo']) : whiteMeta?.rating;
  const blackRating = headers['BlackElo'] ? Number(headers['BlackElo']) : blackMeta?.rating;

  const pgn = buildPgnFromMoves(headers, moves, result);

  return {
    id,
    source: 'chesscom-url',
    sourceUrl: sourceUrl ?? `https://www.chess.com/game/live/${id}`,
    variant: 'standard',
    headers,
    white: {
      name: whiteName,
      rating: Number.isFinite(whiteRating) ? whiteRating : undefined,
      countryCode: whiteMeta?.countryName,
    },
    black: {
      name: blackName,
      rating: Number.isFinite(blackRating) ? blackRating : undefined,
      countryCode: blackMeta?.countryName,
    },
    result,
    termination: headers['Termination'] ?? game.resultMessage,
    date: headers['Date'],
    timeControl,
    initialFen,
    moves,
    pgn,
    opening,
  };
}
