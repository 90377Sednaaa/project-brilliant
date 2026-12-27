import {
  REVIEW_DEPTH_PRESETS,
  buildGameReview,
  deriveForcedPositionEval,
  getBookPliesByFens,
  inspectPositionForReview,
  needsMultiPvRefinement,
  normalizeFenPositionKey,
  parseUciInfoLine,
  wdlToWinProbability,
  winProbForColor,
  type AnalysisRequest,
  type Color,
  type EngineAdapter,
  type EngineEvalResult,
  type EngineLine,
  type EngineScore,
  type EngineWdl,
  type GameReviewSummary,
  type ImportedGame,
  type ReviewDepthPresetId,
} from '@project-brilliant/chess-core';

const STANDARD_START_KEY = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';

export interface StockfishEngineOptions {
  /** Transposition table size in MB (default 32; auxiliary pool workers use 16). */
  hashMb?: number;
  /** Force single-threaded WASM even when crossOriginIsolated is true (used by pool workers). */
  forceSingleThreaded?: boolean;
}

export interface ReviewProgress {
  completedPositions: number;
  totalPositions: number;
  currentPly: number;
  currentSan?: string;
  latestLine?: EngineLine;
  partialEval?: EngineEvalResult;
  phase?: 'analyzing' | 'refining';
  /** Monotonic progress fraction in [0..1]. */
  progressRatio?: number;
  workerCount?: number;
}

/**
 * Returns the recommended number of parallel Stockfish WASM workers for Game Review.
 * Multi-threaded builds already parallelize internally via UCI `Threads`, so they use 1 worker.
 */
export function getRecommendedReviewWorkerCount(isMultiThreaded: boolean): number {
  if (isMultiThreaded) return 1;
  if (typeof navigator === 'undefined') return 1;
  const cores = Math.max(1, navigator.hardwareConcurrency || 4);
  const deviceMemory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const compactViewport = typeof window !== 'undefined' && window.innerWidth < 768;
  const veryLowMemory = typeof deviceMemory === 'number' && deviceMemory <= 3;
  const lowMemory = typeof deviceMemory === 'number' && deviceMemory <= 4;
  // Keep phones responsive during Game Review: avoid saturating big/little cores and RAM.
  if (compactViewport) {
    if (veryLowMemory || cores <= 4) return 1;
    return 2;
  }
  const cap = lowMemory ? 2 : 4;
  return Math.max(1, Math.min(cap, Math.max(2, Math.floor(cores * 0.75))));
}

function buildStartingPositionEval(fen: string, depth: number): EngineEvalResult {
  return {
    fen,
    depth,
    lines: [
      {
        multipv: 1,
        depth,
        score: { type: 'cp', value: 20 },
        pv: ['e2e4', 'e7e5', 'g1f3', 'b8c6'],
      },
      {
        multipv: 2,
        depth,
        score: { type: 'cp', value: 18 },
        pv: ['d2d4', 'd7d5', 'c2c4', 'e7e6'],
      },
    ],
  };
}

export class StockfishWasmEngine implements EngineAdapter {
  readonly id = 'stockfish-19-lite-wasm';
  readonly isMultiThreaded: boolean;
  readonly label: string;
  private readonly hashMb: number;
  private worker: Worker | null = null;
  private readyPromise: Promise<void> | null = null;
  private activeReject: ((err: Error) => void) | null = null;
  private queue: Promise<void> = Promise.resolve();
  private messageHandler: ((line: string) => void) | null = null;
  private isSearching = false;
  private lastSkillLevel: number | null = null;
  private lastMultiPv: number | null = null;

  private resetWorker(reason?: Error): void {
    const rejectActive = this.activeReject;
    this.activeReject = null;
    this.messageHandler = null;
    this.readyPromise = null;
    this.isSearching = false;
    this.lastSkillLevel = null;
    this.lastMultiPv = null;
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // ignore
      }
      this.worker = null;
    }
    if (reason) rejectActive?.(reason);
  }

  private waitForReady(timeoutMs = 10_000): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.messageHandler = null;
        reject(new Error('Stockfish timed out waiting for readyok.'));
      }, timeoutMs);
      this.messageHandler = (line) => {
        if (line === 'readyok') {
          clearTimeout(timer);
          this.messageHandler = null;
          resolve();
        }
      };
      this.send('isready');
    });
  }

  constructor(options?: StockfishEngineOptions) {
    this.hashMb = Math.max(8, Math.min(128, Math.round(options?.hashMb ?? 32)));
    const isolated =
      typeof window !== 'undefined' &&
      Boolean((window as Window & { crossOriginIsolated?: boolean }).crossOriginIsolated);
    this.isMultiThreaded = options?.forceSingleThreaded ? false : isolated;
    this.label = this.isMultiThreaded
      ? 'Stockfish 19 Lite (Multi-Threaded)'
      : 'Stockfish 19 Lite';
  }

  async init(): Promise<void> {
    if (this.worker && this.readyPromise) return this.readyPromise;
    if (typeof Worker === 'undefined') {
      throw new Error('Web Workers are not available in this environment.');
    }

    this.isSearching = false;
    this.lastSkillLevel = null;
    this.lastMultiPv = null;

    const scriptPath = this.isMultiThreaded
      ? '/engine/stockfish-19-lite.js'
      : '/engine/stockfish-19-lite-single.js';

    const wasmPath = this.isMultiThreaded
      ? '/engine/stockfish-19-lite.wasm'
      : '/engine/stockfish-19-lite-single.wasm';

    // Emscripten stockfish.js reads location.hash to locate its paired .wasm binary
    const workerUrl = `${scriptPath}#${encodeURIComponent(new URL(wasmPath, window.location.origin).href)}`;
    this.worker = new Worker(workerUrl);

    this.worker.onmessage = (event: MessageEvent<string>) => {
      const line = typeof event.data === 'string' ? event.data.trim() : '';
      if (!line) return;
      this.messageHandler?.(line);
    };

    this.readyPromise = new Promise<void>((resolve, reject) => {
      let initialized = false;
      const timeout = setTimeout(() => {
        const error = new Error('Stockfish 19 Lite timed out while initializing.');
        this.resetWorker(error);
        reject(error);
      }, 25_000);

      let uciOk = false;
      this.messageHandler = (line) => {
        if (line === 'uciok') {
          uciOk = true;
          this.send(`setoption name Hash value ${this.hashMb}`);
          this.send('setoption name UCI_ShowWDL value true');
          if (this.isMultiThreaded) {
            const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
            const threads = Math.min(4, Math.max(2, Math.floor(cores / 2)));
            this.send(`setoption name Threads value ${threads}`);
          }
          this.send('isready');
        } else if (line === 'readyok' && uciOk) {
          initialized = true;
          clearTimeout(timeout);
          this.messageHandler = null;
          resolve();
        }
      };

      this.worker!.onerror = (err) => {
        clearTimeout(timeout);
        const error = new Error(err.message || 'Stockfish Web Worker crashed.');
        this.resetWorker(error);
        if (!initialized) reject(error);
      };

      this.send('uci');
    });

    return this.readyPromise;
  }

  private send(cmd: string): void {
    this.worker?.postMessage(cmd);
  }

  async analyze(request: AnalysisRequest): Promise<EngineEvalResult> {
    const run = async (): Promise<EngineEvalResult> => {
      if (request.signal?.aborted) {
        throw new Error('Analysis cancelled');
      }
      await this.init();
      if (request.signal?.aborted) {
        throw new Error('Analysis cancelled');
      }
      const multiPv = Math.max(1, Math.round(request.multiPv ?? 2));
      const skillLevel = Math.max(0, Math.min(20, Math.round(request.skillLevel ?? 20)));
      const fenParts = request.fen.trim().split(/\s+/);
      if (fenParts.length < 2 || (fenParts[1] !== 'w' && fenParts[1] !== 'b')) {
        throw new Error(`Invalid FEN: ${request.fen}`);
      }
      const sideToMove: Color = fenParts[1] === 'b' ? 'black' : 'white';

      // Skip stop/readyok round-trip when the previous search terminated cleanly on bestmove.
      if (this.isSearching) {
        this.send('stop');
        await this.waitForReady();
        this.isSearching = false;
        if (request.signal?.aborted) {
          throw new Error('Analysis cancelled');
        }
      }

      // Only send setoption when values actually change.
      let optionsChanged = false;
      if (skillLevel !== this.lastSkillLevel) {
        this.send(`setoption name Skill Level value ${skillLevel}`);
        this.lastSkillLevel = skillLevel;
        optionsChanged = true;
      }
      if (multiPv !== this.lastMultiPv) {
        this.send(`setoption name MultiPV value ${multiPv}`);
        this.lastMultiPv = multiPv;
        optionsChanged = true;
      }
      if (optionsChanged) {
        await this.waitForReady();
        if (request.signal?.aborted) {
          throw new Error('Analysis cancelled');
        }
      }

      return new Promise<EngineEvalResult>((resolve, reject) => {
        const byPv = new Map<number, EngineLine>();
        let settled = false;

        const watchdog = setTimeout(() => {
          if (settled) return;
          settled = true;
          cleanup();
          const err = new Error('Stockfish search timed out.');
          this.resetWorker(err);
          reject(err);
        }, 60_000);

        const cleanup = () => {
          clearTimeout(watchdog);
          this.messageHandler = null;
          this.activeReject = null;
          if (request.signal) {
            request.signal.removeEventListener('abort', onAbort);
          }
        };

        const finish = () => {
          if (settled) return;
          settled = true;
          this.isSearching = false;
          cleanup();
          const lines = Array.from(byPv.values()).sort((a, b) => a.multipv - b.multipv);
          const maxDepth = lines.reduce((acc, l) => Math.max(acc, l.depth), 0);
          resolve({ fen: request.fen, depth: maxDepth || request.depth, lines });
        };

        const onAbort = () => {
          if (settled) return;
          settled = true;
          this.isSearching = true;
          this.send('stop');
          cleanup();
          reject(new Error('Analysis cancelled'));
        };

        this.activeReject = (err) => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(err);
        };

        if (request.signal?.aborted) {
          onAbort();
          return;
        }
        request.signal?.addEventListener('abort', onAbort);

        this.messageHandler = (line) => {
          if (line.startsWith('info ')) {
            const parsed = parseUciInfoLine(line, sideToMove);
            if (parsed) {
              const existing = byPv.get(parsed.multipv);
              if (!existing || parsed.depth >= existing.depth) {
                byPv.set(parsed.multipv, parsed);
              }
              request.onProgress?.(parsed);
            }
          } else if (line.startsWith('bestmove ')) {
            finish();
          }
        };

        this.isSearching = true;
        this.send(`position fen ${request.fen}`);
        const nodesLimit =
          typeof request.nodes === 'number' && Number.isFinite(request.nodes) && request.nodes > 0
            ? Math.round(request.nodes)
            : 0;
        const goCmd = nodesLimit > 0 ? `go depth ${request.depth} nodes ${nodesLimit}` : `go depth ${request.depth}`;
        this.send(goCmd);
      });
    };

    const resultPromise = this.queue.then(run, run);
    this.queue = resultPromise.then(() => undefined, () => undefined);
    return resultPromise;
  }

  stop(): void {
    this.isSearching = true;
    this.send('stop');
    this.activeReject?.(new Error('Analysis stopped'));
  }

  /** Whether this worker has been initialized and holds a live Web Worker. */
  isInitialized(): boolean {
    return this.worker !== null;
  }

  /**
   * Interrupt any in-flight search without terminating the underlying Worker,
   * allowing the warmed WASM module to be parked and reused across views.
   */
  park(): void {
    if (!this.worker) return;
    if (this.isSearching) {
      this.send('stop');
    }
    this.activeReject?.(new Error('Analysis cancelled'));
    this.activeReject = null;
  }

  dispose(): void {
    try {
      this.send('quit');
    } catch {
      // ignore
    }
    this.resetWorker(new Error('Engine disposed'));
  }
}

/* ------------------------------------------------------------------ */
/*  Shared warm Stockfish worker pool (avoids WASM re-compile on nav) */
/* ------------------------------------------------------------------ */

const WARM_ENGINE_POOL: StockfishWasmEngine[] = [];

function getMaxWarmEngines(): number {
  if (typeof window === 'undefined') return 1;
  return window.innerWidth < 768 ? 1 : 2;
}

/** Acquire a warm Stockfish WASM engine if one is parked, otherwise create a new one. */
export function acquireStockfishWorker(options?: StockfishEngineOptions): StockfishWasmEngine {
  const canReuse = !options?.forceSingleThreaded && (options?.hashMb === undefined || options.hashMb === 32);
  if (canReuse && WARM_ENGINE_POOL.length > 0) {
    const reused = WARM_ENGINE_POOL.pop();
    if (reused) return reused;
  }
  return new StockfishWasmEngine(options);
}

/** Return an engine to the warm pool so view switches avoid re-compiling Stockfish WASM. */
export function releaseStockfishWorker(engine: StockfishWasmEngine | null | undefined): void {
  if (!engine) return;
  if (!engine.isInitialized()) {
    engine.dispose();
    return;
  }
  engine.park();
  if (WARM_ENGINE_POOL.length >= getMaxWarmEngines()) {
    engine.dispose();
    return;
  }
  if (!WARM_ENGINE_POOL.includes(engine)) {
    WARM_ENGINE_POOL.push(engine);
  }
}

interface ReviewTask {
  posKey: string;
  fen: string;
  plies: number[];
  isBookShallow: boolean;
}

/**
 * Evaluates every position in an ImportedGame client-side using Stockfish 19 Lite WASM
 * with instant fast-paths (cached start, terminal states, forced moves, book interior,
 * transposition deduplication), a parallel worker pool with reverse-ordered TT-warm chunks,
 * and a targeted MultiPV refinement pass for Brilliant/Great move detection.
 */
export interface ReviewRemoteCacheOptions {
  enableCloudEval?: boolean;
  enableTablebase?: boolean;
  /** Per-request timeout in ms (default 1500). */
  timeoutMs?: number;
}

function countBoardPieces(fen: string): number {
  const board = fen.split(/\s+/)[0] ?? '';
  let count = 0;
  for (const ch of board) {
    if ((ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z')) count++;
  }
  return count;
}

async function fetchJsonWithTimeout<T>(
  url: string,
  timeoutMs: number,
  signal?: AbortSignal
): Promise<{ status: number; data?: T }> {
  if (typeof fetch === 'undefined') return { status: 0 };
  const ctrl = new AbortController();
  const onParentAbort = () => ctrl.abort();
  signal?.addEventListener('abort', onParentAbort, { once: true });
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) return { status: res.status };
    return { status: res.status, data: (await res.json()) as T };
  } catch {
    return { status: 0 };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onParentAbort);
  }
}

async function tryLichessTablebase(
  fen: string,
  timeoutMs: number,
  signal?: AbortSignal
): Promise<{ eval?: EngineEvalResult; rateLimited: boolean }> {
  if (countBoardPieces(fen) > 7) return { rateLimited: false };
  type TbResp = { wdl: number; dtm?: number | null; moves?: Array<{ uci: string; wdl: number }> };
  const url = `https://tablebase.lichess.ovh/standard?fen=${encodeURIComponent(fen)}`;
  const res = await fetchJsonWithTimeout<TbResp>(url, timeoutMs, signal);
  if (res.status === 429) return { rateLimited: true };
  if (!res.data || typeof res.data.wdl !== 'number') return { rateLimited: false };

  const sideToMove: Color = fen.split(/\s+/)[1] === 'b' ? 'black' : 'white';
  const sign = sideToMove === 'white' ? 1 : -1;
  const whiteWdlVal = res.data.wdl * sign;
  const wdlWhite: EngineWdl =
    whiteWdlVal === 2
      ? { win: 1000, draw: 0, loss: 0 }
      : whiteWdlVal === 1
        ? { win: 100, draw: 900, loss: 0 }
        : whiteWdlVal === 0
          ? { win: 0, draw: 1000, loss: 0 }
          : whiteWdlVal === -1
            ? { win: 0, draw: 900, loss: 100 }
            : { win: 0, draw: 0, loss: 1000 };

  const score: EngineScore =
    typeof res.data.dtm === 'number' && res.data.dtm !== 0
      ? {
          type: 'mate',
          value: Math.sign(res.data.dtm * sign) * Math.max(1, Math.ceil(Math.abs(res.data.dtm) / 2)),
        }
      : { type: 'cp', value: whiteWdlVal === 2 ? 1000 : whiteWdlVal === -2 ? -1000 : 0 };

  const pv = res.data.moves?.[0]?.uci ? [res.data.moves[0].uci] : [];
  return {
    rateLimited: false,
    eval: {
      fen,
      depth: 99,
      lines: [{ multipv: 1, depth: 99, score, pv, wdl: wdlWhite }],
    },
  };
}

async function tryLichessCloudEval(
  fen: string,
  multiPv: number,
  minDepth: number,
  timeoutMs: number,
  signal?: AbortSignal
): Promise<{ eval?: EngineEvalResult; rateLimited: boolean }> {
  type CloudResp = { depth: number; pvs: Array<{ moves: string; cp?: number; mate?: number }> };
  const url = `https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(fen)}&multiPv=${Math.min(5, Math.max(1, multiPv))}`;
  const res = await fetchJsonWithTimeout<CloudResp>(url, timeoutMs, signal);
  if (res.status === 429) return { rateLimited: true };
  if (!res.data || res.data.depth < minDepth || !Array.isArray(res.data.pvs) || res.data.pvs.length === 0) {
    return { rateLimited: false };
  }
  const lines: EngineLine[] = res.data.pvs.map((pv, idx) => ({
    multipv: idx + 1,
    depth: res.data!.depth,
    score:
      typeof pv.mate === 'number'
        ? { type: 'mate', value: pv.mate }
        : { type: 'cp', value: pv.cp ?? 0 },
    pv: pv.moves.trim().split(/\s+/).filter(Boolean),
  }));
  return {
    rateLimited: false,
    eval: { fen, depth: res.data.depth, lines },
  };
}

export async function runClientGameReview(
  engine: StockfishWasmEngine,
  game: ImportedGame,
  depthPreset: ReviewDepthPresetId,
  onProgress: (progress: ReviewProgress) => void,
  signal?: AbortSignal,
  remoteOptions?: ReviewRemoteCacheOptions
): Promise<GameReviewSummary> {
  const preset = REVIEW_DEPTH_PRESETS[depthPreset];
  const totalPositions = game.moves.length + 1;
  const positionEvals: Array<EngineEvalResult | undefined> = new Array(totalPositions);
  const fens: string[] = new Array(totalPositions);
  const posKeys: string[] = new Array(totalPositions);
  const forcedUciByPly = new Map<number, string>();
  const allGameFens = [game.initialFen, ...game.moves.map((m) => m.fenAfter)];
  const bookPlies = getBookPliesByFens(allGameFens);

  const hasRefinementPass = preset.multiPv > 1;
  const pass1Weight = hasRefinementPass ? 0.88 : 1.0;

  let completedPositions = 0;
  let maxProgressRatio = 0;
  const emitProgress = (payload: Omit<ReviewProgress, 'progressRatio'> & { rawRatio: number }) => {
    const ratio = Math.max(maxProgressRatio, Math.min(1, payload.rawRatio));
    maxProgressRatio = ratio;
    const { rawRatio: _raw, ...rest } = payload;
    onProgress({ ...rest, progressRatio: ratio });
  };

  // Stage A: Pre-scan & instant fast-paths
  const taskByKey = new Map<string, ReviewTask>();
  for (let i = 0; i < totalPositions; i++) {
    if (signal?.aborted) {
      throw new Error('Analysis cancelled');
    }

    const prevMove = i > 0 ? game.moves[i - 1] : undefined;
    const fen = i === 0 ? game.initialFen : prevMove!.fenAfter;
    const posKey = normalizeFenPositionKey(fen);
    fens[i] = fen;
    posKeys[i] = posKey;

    // 1. Standard starting position uses a cached opening evaluation
    if (i === 0 && posKey === STANDARD_START_KEY) {
      const startEval = buildStartingPositionEval(fen, preset.depth);
      positionEvals[i] = startEval;
      completedPositions++;
      emitProgress({
        completedPositions,
        totalPositions,
        currentPly: i,
        partialEval: startEval,
        phase: 'analyzing',
        rawRatio: (completedPositions / Math.max(1, totalPositions)) * pass1Weight,
      });
      continue;
    }

    // 2. Terminal checkmate reported by PGN parser
    if (prevMove?.isCheckmate) {
      const winnerSign = prevMove.color === 'white' ? 1 : -1;
      const terminalEval: EngineEvalResult = {
        fen,
        depth: preset.depth,
        lines: [{ multipv: 1, depth: preset.depth, score: { type: 'mate', value: winnerSign }, pv: [] }],
      };
      positionEvals[i] = terminalEval;
      completedPositions++;
      emitProgress({
        completedPositions,
        totalPositions,
        currentPly: i,
        currentSan: prevMove.san,
        partialEval: terminalEval,
        phase: 'analyzing',
        rawRatio: (completedPositions / Math.max(1, totalPositions)) * pass1Weight,
      });
      continue;
    }

    // 3. Inspect legal moves & terminal states using chessops
    const inspection = inspectPositionForReview(fen);
    if (inspection.isCheckmate) {
      const sideToMove = fen.split(/\s+/)[1] === 'b' ? 'black' : 'white';
      const winnerSign = sideToMove === 'white' ? -1 : 1;
      const terminalEval: EngineEvalResult = {
        fen,
        depth: preset.depth,
        lines: [{ multipv: 1, depth: preset.depth, score: { type: 'mate', value: winnerSign }, pv: [] }],
      };
      positionEvals[i] = terminalEval;
      completedPositions++;
      emitProgress({
        completedPositions,
        totalPositions,
        currentPly: i,
        currentSan: prevMove?.san,
        partialEval: terminalEval,
        phase: 'analyzing',
        rawRatio: (completedPositions / Math.max(1, totalPositions)) * pass1Weight,
      });
      continue;
    }

    if (inspection.isDraw) {
      const drawEval: EngineEvalResult = {
        fen,
        depth: preset.depth,
        lines: [{ multipv: 1, depth: preset.depth, score: { type: 'cp', value: 0 }, pv: [] }],
      };
      positionEvals[i] = drawEval;
      completedPositions++;
      emitProgress({
        completedPositions,
        totalPositions,
        currentPly: i,
        currentSan: prevMove?.san,
        partialEval: drawEval,
        phase: 'analyzing',
        rawRatio: (completedPositions / Math.max(1, totalPositions)) * pass1Weight,
      });
      continue;
    }

    // 4. Forced single legal move: resolve backward from ply + 1 after Pass 1
    if (i < game.moves.length && inspection.singleLegalMoveUci) {
      forcedUciByPly.set(i, inspection.singleLegalMoveUci);
      continue;
    }

    // 5. Book interior uses shallow search; ply === bookPlies stays full depth for the exit move
    const isBookShallow = i > 0 && i < bookPlies;
    const existing = taskByKey.get(posKey);
    if (existing) {
      existing.plies.push(i);
      if (!isBookShallow) existing.isBookShallow = false;
    } else {
      taskByKey.set(posKey, {
        posKey,
        fen,
        plies: [i],
        isBookShallow,
      });
    }
  }

  // Optional serial Lichess 7-man Syzygy & Cloud Eval prefetch with 429 circuit breaker
  if (remoteOptions?.enableTablebase || remoteOptions?.enableCloudEval) {
    const timeoutMs = remoteOptions.timeoutMs ?? 1500;
    let tbRateLimited = false;
    let cloudRateLimited = false;
    for (const [key, task] of Array.from(taskByKey.entries())) {
      if (signal?.aborted) throw new Error('Analysis cancelled');
      let remoteEval: EngineEvalResult | undefined;
      if (remoteOptions.enableTablebase && !tbRateLimited && countBoardPieces(task.fen) <= 7) {
        const tb = await tryLichessTablebase(task.fen, timeoutMs, signal);
        if (tb.rateLimited) tbRateLimited = true;
        else if (tb.eval) remoteEval = tb.eval;
      }
      if (!remoteEval && remoteOptions.enableCloudEval && !cloudRateLimited && task.plies[0]! <= 24) {
        const cloud = await tryLichessCloudEval(task.fen, preset.multiPv, preset.depth, timeoutMs, signal);
        if (cloud.rateLimited) cloudRateLimited = true;
        else if (cloud.eval) remoteEval = cloud.eval;
      }
      if (remoteEval) {
        taskByKey.delete(key);
        for (const ply of task.plies) {
          positionEvals[ply] = { ...remoteEval, fen: fens[ply]! };
          completedPositions++;
          const prevMove = ply > 0 ? game.moves[ply - 1] : undefined;
          emitProgress({
            completedPositions,
            totalPositions,
            currentPly: ply,
            currentSan: prevMove?.san,
            partialEval: positionEvals[ply],
            phase: 'analyzing',
            rawRatio: (completedPositions / Math.max(1, totalPositions)) * pass1Weight,
          });
        }
      }
    }
  }

  const uniqueTasks = Array.from(taskByKey.values()).sort((a, b) => a.plies[0]! - b.plies[0]!);
  const workerCount = Math.min(
    getRecommendedReviewWorkerCount(engine.isMultiThreaded),
    Math.max(1, Math.ceil(uniqueTasks.length / 2))
  );

  const auxWorkers: StockfishWasmEngine[] = [];
  for (let w = 1; w < workerCount; w++) {
    auxWorkers.push(new StockfishWasmEngine({ hashMb: 16, forceSingleThreaded: true }));
  }
  const workers: StockfishWasmEngine[] = [engine, ...auxWorkers];

  try {
    await Promise.all(workers.map((w) => w.init()));
    if (signal?.aborted) {
      throw new Error('Analysis cancelled');
    }

    // Stage B: Pass 1 — Parallel reverse-ordered contiguous mini-chunks at MultiPV 1
    if (uniqueTasks.length > 0) {
      const numChunks = Math.min(uniqueTasks.length, Math.max(1, workerCount * 2));
      const baseSize = Math.floor(uniqueTasks.length / numChunks);
      const remainder = uniqueTasks.length % numChunks;
      const chunks: ReviewTask[][] = [];
      let cursor = 0;
      for (let c = 0; c < numChunks; c++) {
        const size = baseSize + (c < remainder ? 1 : 0);
        // Reverse within each chunk (high ply -> low ply) so each worker benefits from TT hits
        chunks.push(uniqueTasks.slice(cursor, cursor + size).reverse());
        cursor += size;
      }

      let nextChunkIdx = 0;
      const evalByKey = new Map<string, EngineEvalResult>();

      const runWorkerPass1 = async (worker: StockfishWasmEngine) => {
        while (true) {
          if (signal?.aborted) throw new Error('Analysis cancelled');
          const chunkIdx = nextChunkIdx++;
          if (chunkIdx >= chunks.length) break;
          const chunk = chunks[chunkIdx]!;
          for (const task of chunk) {
            if (signal?.aborted) throw new Error('Analysis cancelled');
            const depth = task.isBookShallow ? Math.min(10, preset.depth) : preset.depth;
            const nodes = task.isBookShallow ? 15_000 : preset.nodesCap;
            const evalRes = await worker.analyze({
              fen: task.fen,
              depth,
              multiPv: 1,
              nodes,
              signal,
            });
            evalByKey.set(task.posKey, evalRes);
            for (const ply of task.plies) {
              positionEvals[ply] =
                ply === task.plies[0] ? evalRes : { ...evalRes, fen: fens[ply]! };
              completedPositions++;
              const prevMove = ply > 0 ? game.moves[ply - 1] : undefined;
              emitProgress({
                completedPositions,
                totalPositions,
                currentPly: ply,
                currentSan: prevMove?.san,
                partialEval: positionEvals[ply],
                phase: 'analyzing',
                workerCount,
                rawRatio: (completedPositions / Math.max(1, totalPositions)) * pass1Weight,
              });
            }
          }
        }
      };

      await Promise.all(workers.map((w) => runWorkerPass1(w)));

      // Fill any duplicated plies defensively (in case a key matched)
      for (const task of uniqueTasks) {
        const res = evalByKey.get(task.posKey);
        if (!res) continue;
        for (const ply of task.plies) {
          if (!positionEvals[ply]) {
            positionEvals[ply] = { ...res, fen: fens[ply]! };
          }
        }
      }
    }

    // Stage C: Backward forced-move resolution
    for (let ply = game.moves.length - 1; ply >= 0; ply--) {
      const forcedUci = forcedUciByPly.get(ply);
      if (!forcedUci) continue;
      const nextEval = positionEvals[ply + 1];
      if (!nextEval) continue;
      const derived = deriveForcedPositionEval(nextEval, fens[ply]!, forcedUci);
      positionEvals[ply] = derived;
      completedPositions++;
      const prevMove = ply > 0 ? game.moves[ply - 1] : undefined;
      emitProgress({
        completedPositions,
        totalPositions,
        currentPly: ply,
        currentSan: prevMove?.san,
        partialEval: derived,
        phase: 'analyzing',
        workerCount,
        rawRatio: (completedPositions / Math.max(1, totalPositions)) * pass1Weight,
      });
    }

    // Stage D: Targeted deeper MultiPV >= 2 refinement on matched (ply, ply + 1) pairs
    if (hasRefinementPass) {
      const refineDepth = preset.depth + 2;
      const refineNodes = preset.nodesCap ? Math.round(preset.nodesCap * 2) : undefined;
      const refineByKey = new Map<string, { posKey: string; fen: string; plies: number[] }>();
      const queueRefinePly = (ply: number) => {
        if (ply < 0 || ply >= totalPositions) return;
        const existingEval = positionEvals[ply];
        if (!existingEval || existingEval.depth >= refineDepth) return;
        const key = posKeys[ply]!;
        const existing = refineByKey.get(key);
        if (existing) {
          if (!existing.plies.includes(ply)) existing.plies.push(ply);
        } else {
          refineByKey.set(key, { posKey: key, fen: fens[ply]!, plies: [ply] });
        }
      };

      for (let i = 0; i < game.moves.length; i++) {
        if (forcedUciByPly.has(i)) continue;
        const move = game.moves[i]!;
        const evalBefore = positionEvals[i];
        const evalAfter = positionEvals[i + 1];
        if (!evalBefore || !evalAfter) continue;
        const evalAfterScore = evalAfter.lines[0]?.score ?? { type: 'cp', value: 0 };
        const isBook = move.ply <= bookPlies;

        let prevWinLoss = 0;
        if (i > 0) {
          const prevMove = game.moves[i - 1]!;
          const pBefore = positionEvals[i - 1]?.lines[0];
          const pAfter = positionEvals[i]?.lines[0];
          if (pBefore && pAfter) {
            prevWinLoss = Math.max(
              0,
              winProbForColor(wdlToWinProbability(pBefore.wdl, pBefore.score), prevMove.color) -
                winProbForColor(wdlToWinProbability(pAfter.wdl, pAfter.score), prevMove.color)
            );
          }
        }

        if (
          !needsMultiPvRefinement({
            move,
            evalBefore,
            evalAfterScore,
            isBook,
            prevMoveWasBlunderOrMistake: prevWinLoss >= 12.5,
            minRefinedDepth: refineDepth,
          })
        ) {
          continue;
        }
        // Refine BOTH sides of the move so evalBefore and evalAfter share matched depth
        queueRefinePly(i);
        queueRefinePly(i + 1);
      }

      const refineTasks = Array.from(refineByKey.values());
      if (refineTasks.length > 0) {
        let refineCursor = 0;
        let refineDone = 0;

        const runWorkerRefine = async (worker: StockfishWasmEngine) => {
          while (true) {
            if (signal?.aborted) throw new Error('Analysis cancelled');
            const idx = refineCursor++;
            if (idx >= refineTasks.length) break;
            const task = refineTasks[idx]!;
            const refined = await worker.analyze({
              fen: task.fen,
              depth: refineDepth,
              multiPv: preset.multiPv,
              nodes: refineNodes,
              signal,
            });
            for (const ply of task.plies) {
              const existing = positionEvals[ply];
              if (
                refined.lines.length >= 2 &&
                (!existing || refined.depth >= existing.depth)
              ) {
                positionEvals[ply] = { ...refined, fen: fens[ply]! };
              }
            }
            refineDone++;
            const firstPly = task.plies[0]!;
            const prevMove = firstPly > 0 ? game.moves[firstPly - 1] : undefined;
            emitProgress({
              completedPositions: totalPositions,
              totalPositions,
              currentPly: firstPly,
              currentSan: prevMove?.san,
              partialEval: positionEvals[firstPly],
              phase: 'refining',
              workerCount,
              rawRatio: pass1Weight + (refineDone / refineTasks.length) * (1 - pass1Weight),
            });
          }
        };

        await Promise.all(workers.map((w) => runWorkerRefine(w)));
      }
    }

    emitProgress({
      completedPositions: totalPositions,
      totalPositions,
      currentPly: game.moves.length,
      phase: 'refining',
      workerCount,
      rawRatio: 1,
    });
  } finally {
    for (const w of auxWorkers) {
      w.dispose();
    }
  }

  // Stage E: Build full GameReviewSummary
  const finalEvals: EngineEvalResult[] = positionEvals.map((ev, idx) =>
    ev ?? {
      fen: fens[idx]!,
      depth: preset.depth,
      lines: [{ multipv: 1, depth: preset.depth, score: { type: 'cp', value: 0 }, pv: [] }],
    }
  );
  const engineLabel = workerCount > 1 ? `${engine.label} (${workerCount}x)` : engine.label;
  return buildGameReview(game, finalEvals, depthPreset, engineLabel);
}
