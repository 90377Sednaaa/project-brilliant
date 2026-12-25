import { Chess } from 'chessops/chess';
import { defaultPosition } from 'chessops/variant';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSanAndPlay } from 'chessops/san';
import { parseUci } from 'chessops/util';
import type { Move } from 'chessops/types';
import type {
  BotEngine,
  Color,
  GameMoveEvent,
  GameSessionSnapshot,
  GameStatus,
  GameTransport,
  VariantName,
} from './types.js';

const CASTLE_TO_ROOK: Record<string, string> = {
  e1g1: 'e1h1',
  e1c1: 'e1a1',
  e8g8: 'e8h8',
  e8c8: 'e8a8',
};

const CASTLE_TO_DISPLAY: Record<string, string> = {
  e1h1: 'e1g1',
  e1a1: 'e1c1',
  e8h8: 'e8g8',
  e8a8: 'e8c8',
};

function fenRepetitionKey(fen: string): string {
  const parts = fen.split(' ');
  return parts.slice(0, 4).join(' ');
}

function createInitialChess(initialFen?: string): Chess {
  if (initialFen) {
    const setup = parseFen(initialFen).unwrap();
    return Chess.fromSetup(setup).unwrap();
  }
  return defaultPosition('chess');
}

/**
 * Resolves a UCI move against a chessops `Chess` position, accepting both standard
 * king-destination castling (`e1g1`) and chessops king-to-rook castling (`e1h1`).
 * Returns a normalized `displayUci` using standard king-destination squares.
 */
export function resolveLegalUciMove(pos: Chess, rawUci: string): { move: Move; displayUci: string } | null {
  const clean = rawUci.trim().toLowerCase();
  if (clean.length < 4) return null;

  const tryMove = (candidate: string): Move | null => {
    const parsed = parseUci(candidate);
    if (!parsed || !pos.isLegal(parsed)) return null;
    return parsed;
  };

  let move = tryMove(clean);
  if (!move) {
    const alt = CASTLE_TO_ROOK[clean];
    if (alt) move = tryMove(alt);
  }
  if (!move) return null;

  let displayUci = clean;
  if ('from' in move && 'to' in move) {
    const movingRole = pos.board.getRole(move.from);
    if (movingRole === 'king') {
      const normalized = CASTLE_TO_DISPLAY[clean];
      if (normalized && pos.board.get(move.to)?.color === pos.turn) {
        displayUci = normalized;
      }
    }
  }

  return { move, displayUci };
}

function isChessTerminal(pos: Chess, repetitionCount: number): boolean {
  return (
    pos.isCheckmate() ||
    pos.isStalemate() ||
    pos.isInsufficientMaterial() ||
    pos.halfmoves >= 100 ||
    repetitionCount >= 3
  );
}

/**
 * Transport-agnostic gameplay session ready for Local pass-and-play (Phase 1),
 * Bot matches (Phase 2), and WebSocket multiplayer (Phase 3).
 */
export class GameSession {
  readonly id: string;
  readonly variant: VariantName;
  private pos: Chess;
  private status: GameStatus = 'active';
  private winner?: Color;
  private drawReason?: 'repetition' | 'fifty-move' | 'insufficient-material' | 'agreement';
  private moves: GameMoveEvent[] = [];
  private positionCounts = new Map<string, number>();
  private listeners = new Set<(snap: GameSessionSnapshot) => void>();
  private unsubs: Array<() => void> = [];

  constructor(
    id: string,
    private transport: GameTransport,
    options?: { initialFen?: string; initialMoves?: string[]; variant?: VariantName }
  ) {
    this.id = id;
    this.variant = options?.variant ?? 'standard';
    this.pos = createInitialChess(options?.initialFen);
    this.recordPosition(makeFen(this.pos.toSetup()));

    if (options?.initialMoves && options.initialMoves.length > 0) {
      for (const uci of options.initialMoves) {
        if (this.status !== 'active') break;
        const ok = this.applyMoveInternal(uci, undefined, false);
        if (!ok) break;
      }
    }
  }

  async start(): Promise<void> {
    this.unsubs.push(
      this.transport.onRemoteMove((uci, clockRemainingSec) => {
        if (this.status !== 'active') return;
        this.applyMoveInternal(uci, clockRemainingSec);
      }),
      this.transport.onStatusChange((status, winner) => {
        this.status = status;
        if (winner !== undefined) {
          this.winner = winner;
        }
        this.emit();
      })
    );
    await this.transport.connect(this.id);
    this.emit();
  }

  getSnapshot(): GameSessionSnapshot {
    return {
      id: this.id,
      variant: this.variant,
      fen: makeFen(this.pos.toSetup()),
      turn: this.pos.turn,
      status: this.status,
      winner: this.winner,
      drawReason: this.drawReason,
      moves: [...this.moves],
    };
  }

  subscribe(cb: (snap: GameSessionSnapshot) => void): () => void {
    this.listeners.add(cb);
    cb(this.getSnapshot());
    return () => this.listeners.delete(cb);
  }

  async submitMove(uci: string): Promise<boolean> {
    if (this.status !== 'active') return false;
    const applied = this.applyMoveInternal(uci);
    if (!applied) return false;
    const last = this.moves[this.moves.length - 1];
    await this.transport.sendMove(last ? last.uci : uci);
    return true;
  }

  async resign(resigningColor?: Color): Promise<void> {
    if (this.status !== 'active') return;
    const loser = resigningColor ?? this.pos.turn;
    this.winner = loser === 'white' ? 'black' : 'white';
    this.status = 'resigned';
    await this.transport.sendResign();
    if (this.transport.kind === 'websocket') {
      this.emit();
    }
  }

  async flag(loserColor?: Color): Promise<void> {
    if (this.status !== 'active') return;
    const loser = loserColor ?? this.pos.turn;
    this.winner = loser === 'white' ? 'black' : 'white';
    this.status = 'timeout';
    this.transport.disconnect();
    this.emit();
  }

  dispose(): void {
    for (const u of this.unsubs) u();
    this.unsubs = [];
    this.transport.disconnect();
    this.listeners.clear();
  }

  private recordPosition(fen: string): number {
    const key = fenRepetitionKey(fen);
    const next = (this.positionCounts.get(key) ?? 0) + 1;
    this.positionCounts.set(key, next);
    return next;
  }

  private applyMoveInternal(uci: string, clockRemainingSec?: number, shouldEmit = true): boolean {
    const resolved = resolveLegalUciMove(this.pos, uci);
    if (!resolved) return false;
    const color = this.pos.turn;
    const san = makeSanAndPlay(this.pos, resolved.move);
    const fen = makeFen(this.pos.toSetup());
    const repCount = this.recordPosition(fen);

    this.moves.push({
      uci: resolved.displayUci,
      san,
      fen,
      color,
      clockRemainingSec,
      playedAt: Date.now(),
    });

    if (this.pos.isCheckmate()) {
      this.status = 'checkmate';
      this.winner = color;
    } else if (this.pos.isStalemate()) {
      this.status = 'stalemate';
    } else if (this.pos.isInsufficientMaterial()) {
      this.status = 'draw';
      this.drawReason = 'insufficient-material';
    } else if (this.pos.halfmoves >= 100) {
      this.status = 'draw';
      this.drawReason = 'fifty-move';
    } else if (repCount >= 3) {
      this.status = 'draw';
      this.drawReason = 'repetition';
    }

    if (shouldEmit) this.emit();
    return true;
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const l of this.listeners) l(snap);
  }
}

export class LocalTransport implements GameTransport {
  readonly kind = 'local' as const;
  private statusListeners = new Set<(status: GameStatus, winner?: Color) => void>();

  async connect(): Promise<void> {
    // Local pass-and-play needs no remote connection.
  }

  async sendMove(): Promise<void> {
    // Local moves are already applied inside GameSession.
  }

  async sendResign(): Promise<void> {
    for (const cb of this.statusListeners) cb('resigned');
  }

  async sendDrawOffer(): Promise<void> {
    for (const cb of this.statusListeners) cb('draw');
  }

  onRemoteMove(): () => void {
    return () => {};
  }

  onStatusChange(cb: (status: GameStatus, winner?: Color) => void): () => void {
    this.statusListeners.add(cb);
    return () => this.statusListeners.delete(cb);
  }

  disconnect(): void {
    this.statusListeners.clear();
  }
}

export interface BotTransportOptions {
  botColor: Color;
  botEngine: BotEngine;
  initialFen?: string;
  initialMoves?: string[];
  thinkDelayScale?: number;
  rng?: () => number;
  onThinkingChange?: (thinking: boolean) => void;
  onError?: (err: Error) => void;
}

function waitWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error('Bot move cancelled'));
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Bot move cancelled'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function isAbortError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return err.name === 'AbortError' || msg.includes('cancel') || msg.includes('abort') || msg.includes('stopped');
}

export class BotTransport implements GameTransport {
  readonly kind = 'bot' as const;
  private pos: Chess;
  private history: string[] = [];
  private positionCounts = new Map<string, number>();
  private readonly botColor: Color;
  private readonly botEngine: BotEngine;
  private readonly thinkDelayScale: number;
  private readonly rng: () => number;
  private readonly onThinkingChange?: (thinking: boolean) => void;
  private readonly onError?: (err: Error) => void;

  private remoteMoveListeners = new Set<(uci: string, clockRemainingSec?: number) => void>();
  private statusListeners = new Set<(status: GameStatus, winner?: Color) => void>();
  private activeAbort: AbortController | null = null;
  private disconnected = false;
  private resigned = false;

  constructor(options: BotTransportOptions) {
    this.botColor = options.botColor;
    this.botEngine = options.botEngine;
    this.thinkDelayScale = options.thinkDelayScale ?? 1;
    this.rng = options.rng ?? Math.random;
    this.onThinkingChange = options.onThinkingChange;
    this.onError = options.onError;

    this.pos = createInitialChess(options.initialFen);
    this.recordPosition(makeFen(this.pos.toSetup()));

    if (options.initialMoves) {
      for (const uci of options.initialMoves) {
        if (this.isTerminal()) break;
        if (!this.applyMirrorMove(uci)) break;
      }
    }
  }

  async connect(): Promise<void> {
    this.disconnected = false;
    this.resigned = false;
    if (!this.isTerminal() && this.pos.turn === this.botColor) {
      this.requestBotMove();
    }
  }

  async sendMove(uci: string): Promise<void> {
    if (this.disconnected || this.resigned) return;
    if (!this.applyMirrorMove(uci)) return;
    if (!this.isTerminal() && this.pos.turn === this.botColor) {
      this.requestBotMove();
    }
  }

  async sendResign(): Promise<void> {
    this.resigned = true;
    this.cancelPending();
    for (const cb of this.statusListeners) cb('resigned');
  }

  async sendDrawOffer(): Promise<void> {
    for (const cb of this.statusListeners) cb('draw');
  }

  onRemoteMove(cb: (uci: string, clockRemainingSec?: number) => void): () => void {
    this.remoteMoveListeners.add(cb);
    return () => this.remoteMoveListeners.delete(cb);
  }

  onStatusChange(cb: (status: GameStatus, winner?: Color) => void): () => void {
    this.statusListeners.add(cb);
    return () => this.statusListeners.delete(cb);
  }

  disconnect(): void {
    this.disconnected = true;
    this.cancelPending();
    this.remoteMoveListeners.clear();
    this.statusListeners.clear();
  }

  private recordPosition(fen: string): number {
    const key = fenRepetitionKey(fen);
    const next = (this.positionCounts.get(key) ?? 0) + 1;
    this.positionCounts.set(key, next);
    return next;
  }

  private getCurrentRepCount(): number {
    const key = fenRepetitionKey(makeFen(this.pos.toSetup()));
    return this.positionCounts.get(key) ?? 0;
  }

  private isTerminal(): boolean {
    return this.resigned || isChessTerminal(this.pos, this.getCurrentRepCount());
  }

  private applyMirrorMove(rawUci: string): string | null {
    const resolved = resolveLegalUciMove(this.pos, rawUci);
    if (!resolved) return null;
    makeSanAndPlay(this.pos, resolved.move);
    this.history.push(resolved.displayUci);
    this.recordPosition(makeFen(this.pos.toSetup()));
    return resolved.displayUci;
  }

  private cancelPending(): void {
    if (this.activeAbort) {
      const prev = this.activeAbort;
      this.activeAbort = null;
      prev.abort();
      this.onThinkingChange?.(false);
    }
  }

  private requestBotMove(): void {
    this.cancelPending();
    const ctrl = new AbortController();
    this.activeAbort = ctrl;
    const fen = makeFen(this.pos.toSetup());
    const historySnapshot = [...this.history];
    const startedAt = Date.now();
    this.onThinkingChange?.(true);

    void (async () => {
      try {
        const chosenUci = await this.botEngine.selectMove(fen, historySnapshot, ctrl.signal);
        if (ctrl.signal.aborted || this.disconnected || this.resigned) return;

        const [minMs, maxMs] = this.botEngine.profile.thinkTimeMs;
        const targetDelay = (minMs + this.rng() * Math.max(0, maxMs - minMs)) * this.thinkDelayScale;
        const remainingMs = Math.max(0, targetDelay - (Date.now() - startedAt));
        if (remainingMs > 0) {
          await waitWithAbort(remainingMs, ctrl.signal);
        }
        if (ctrl.signal.aborted || this.disconnected || this.resigned) return;

        const applied = this.applyMirrorMove(chosenUci);
        if (this.activeAbort === ctrl) {
          this.activeAbort = null;
          if (!this.disconnected) this.onThinkingChange?.(false);
        }

        if (!applied) {
          this.onError?.(new Error(`Bot "${this.botEngine.profile.name}" returned illegal move: ${chosenUci}`));
          return;
        }
        for (const cb of this.remoteMoveListeners) cb(applied);
      } catch (err) {
        if (this.activeAbort === ctrl) {
          this.activeAbort = null;
          if (!this.disconnected) this.onThinkingChange?.(false);
        }
        if (ctrl.signal.aborted || this.disconnected || this.resigned || isAbortError(err)) return;
        this.onError?.(err instanceof Error ? err : new Error('Bot failed to select a move.'));
      }
    })();
  }
}
