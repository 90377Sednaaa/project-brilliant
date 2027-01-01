import {
  REVIEW_DEPTH_PRESETS,
  buildGameReview,
  deriveForcedPositionEval,
  getBookPliesByFens,
  inspectPositionForReview,
  needsAfterMoveTrickyRefinement,
  needsMultiPvRefinement,
  normalizeFenPositionKey,
  parseUciInfoLine,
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
  type StockfishVariant,
} from '@project-brilliant/chess-core';

const STANDARD_START_KEY = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';

export interface EngineLoadProgress {
  percent: number;
  loaded: number;
  total: number;
  speedText?: string;
  etaText?: string;
}

export interface StockfishEngineOptions {
  /** Stockfish binary flavor: `'lite'` (~1.8 MB fast NNUE) or `'full'` (~99 MB Grandmaster NNUE). */
  variant?: StockfishVariant;
  /** Transposition table size in MB (default 32; auxiliary Lite pool workers use 16). */
  hashMb?: number;
  /** Force single-threaded WASM even when crossOriginIsolated is true (used by pool workers). */
  forceSingleThreaded?: boolean;
  /** Optional download progress callback emitted while fetching the WASM binary. */
  onLoadProgress?: (progress: EngineLoadProgress) => void;
}

export interface StockfishVariantMeta {
  id: StockfishVariant;
  label: string;
  shortLabel: string;
  sizeLabel: string;
  description: string;
}

export const STOCKFISH_VARIANT_META: Record<StockfishVariant, StockfishVariantMeta> = {
  lite: {
    id: 'lite',
    label: 'Stockfish 19 Lite',
    shortLabel: 'SF 19 Lite',
    sizeLabel: '~1.8 MB',
    description: 'Instant startup and ultra-fast multi-worker Game Review (~3400+ Elo).',
  },
  full: {
    id: 'full',
    label: 'Stockfish 19 Full',
    shortLabel: 'SF 19 Full',
    sizeLabel: '~99 MB',
    description: 'Full NNUE neural network for maximum evaluation precision (downloads once, then cached).',
  },
};

export interface ReviewProgress {
  completedPositions: number;
  totalPositions: number;
  currentPly: number;
  currentSan?: string;
  latestLine?: EngineLine;
  partialEval?: EngineEvalResult;
  phase?: 'loading' | 'analyzing' | 'refining';
  /** Monotonic progress fraction in [0..1]. */
  progressRatio?: number;
  workerCount?: number;
  /** Download percentage [0..100] while loading Stockfish 19 Full WASM. */
  loadPercent?: number;
  loadDetail?: string;
}

/**
 * Returns the recommended number of parallel Stockfish WASM workers for Game Review.
 * - Lite (~1.8 MB WASM): scales horizontally across single-threaded workers for near-linear
 *   speedup across independent game positions (faster than Lazy SMP on a single worker).
 * - Full (~99 MB WASM): memory-bounded (1 multi-threaded worker when isolated, or 1–2 single-threaded
 *   workers on desktop, always 1 on mobile/low-memory devices to avoid OOM).
 */
export function getRecommendedReviewWorkerCount(
  isMultiThreaded: boolean,
  variant: StockfishVariant = 'lite'
): number {
  if (typeof navigator === 'undefined') return 1;
  const cores = Math.max(1, navigator.hardwareConcurrency || 4);
  const deviceMemory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const compactViewport = typeof window !== 'undefined' && window.innerWidth < 768;
  const veryLowMemory = typeof deviceMemory === 'number' && deviceMemory <= 3;
  const lowMemory = typeof deviceMemory === 'number' && deviceMemory <= 4;

  if (variant === 'full') {
    if (isMultiThreaded) return 1;
    if (compactViewport || lowMemory || cores <= 4) return 1;
    if (cores >= 12 && (deviceMemory === undefined || deviceMemory >= 16)) return 3;
    return 2;
  }

  // Lite (~1.8 MB WASM): keep phones responsive while saturating desktop cores cleanly.
  if (compactViewport) {
    if (veryLowMemory || cores <= 4) return 1;
    if (cores >= 8 && (deviceMemory === undefined || deviceMemory >= 6)) return 3;
    return 2;
  }
  if (lowMemory) return Math.max(1, Math.min(3, cores - 1));
  const cap = cores >= 12 ? 8 : cores >= 8 ? 6 : 4;
  return Math.max(1, Math.min(cap, Math.max(2, cores - 1)));
}

function buildStartingPositionEval(fen: string, depth: number): EngineEvalResult {
  return {
    fen,
    depth,
    bestMoveUci: 'e2e4',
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

/**
 * Fallback parser for `lowerbound`/`upperbound` info lines used ONLY if Stockfish
 * terminates early (tight node/movetime limit) before emitting an exact score.
 */
function parseBoundFallbackLine(line: string, sideToMove: Color): EngineLine | null {
  if (!line.includes(' lowerbound') && !line.includes(' upperbound')) return null;
  const cleaned = line.replace(/\s+(?:lowerbound|upperbound)\b/g, '');
  return parseUciInfoLine(cleaned, sideToMove);
}

export class StockfishWasmEngine implements EngineAdapter {
  readonly id: string;
  readonly variant: StockfishVariant;
  readonly isMultiThreaded: boolean;
  readonly label: string;
  private readonly hashMb: number;
  private readonly onLoadProgress?: (progress: EngineLoadProgress) => void;
  private worker: Worker | null = null;
  private progressPort: MessagePort | null = null;
  private readyPromise: Promise<void> | null = null;
  private activeReject: ((err: Error) => void) | null = null;
  private queue: Promise<void> = Promise.resolve();
  private messageHandler: ((line: string) => void) | null = null;
  private isSearching = false;
  private lastSkillLevel: number | null = null;
  private lastMultiPv: number | null = null;
  private lastLimitStrength: boolean | null = null;
  private lastUciElo: number | null = null;

  private closeProgressPort(): void {
    if (this.progressPort) {
      try {
        this.progressPort.onmessage = null;
        this.progressPort.close();
      } catch {
        // ignore
      }
      this.progressPort = null;
    }
  }

  private resetWorker(reason?: Error): void {
    const rejectActive = this.activeReject;
    this.activeReject = null;
    this.messageHandler = null;
    this.readyPromise = null;
    this.isSearching = false;
    this.lastSkillLevel = null;
    this.lastMultiPv = null;
    this.lastLimitStrength = null;
    this.lastUciElo = null;
    this.closeProgressPort();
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

  private waitForReady(timeoutMs = 15_000): Promise<void> {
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
    this.variant = options?.variant === 'full' ? 'full' : 'lite';
    this.id = this.variant === 'full' ? 'stockfish-19-full-wasm' : 'stockfish-19-lite-wasm';
    this.hashMb = Math.max(8, Math.min(128, Math.round(options?.hashMb ?? 32)));
    this.onLoadProgress = options?.onLoadProgress;
    const isolated =
      typeof window !== 'undefined' &&
      Boolean((window as Window & { crossOriginIsolated?: boolean }).crossOriginIsolated);
    this.isMultiThreaded = options?.forceSingleThreaded ? false : isolated;
    const baseLabel = STOCKFISH_VARIANT_META[this.variant].label;
    this.label = this.isMultiThreaded ? `${baseLabel} (Multi-Threaded)` : baseLabel;
  }

  async init(loadProgressOverride?: (progress: EngineLoadProgress) => void): Promise<void> {
    if (this.worker && this.readyPromise) return this.readyPromise;
    if (typeof Worker === 'undefined') {
      throw new Error('Web Workers are not available in this environment.');
    }

    this.isSearching = false;
    this.lastSkillLevel = null;
    this.lastMultiPv = null;
    this.lastLimitStrength = null;
    this.lastUciElo = null;

    const baseName =
      this.variant === 'full'
        ? this.isMultiThreaded
          ? 'stockfish-19'
          : 'stockfish-19-single'
        : this.isMultiThreaded
          ? 'stockfish-19-lite'
          : 'stockfish-19-lite-single';

    const scriptPath = `/engine/${baseName}.js`;
    const wasmPath = `/engine/${baseName}.wasm`;
    let resolvedWasmHref = new URL(wasmPath, window.location.origin).href;

    // Lean mobile APK builds omit the ~99 MB Full NNUE WASM binary to keep APK size small;
    // when absent locally, stream it on-demand from the hosted immutable CDN endpoint.
    if (this.variant === 'full') {
      try {
        const probe = await fetch(resolvedWasmHref, { method: 'HEAD' });
        if (!probe.ok) {
          resolvedWasmHref = `https://project-brilliant-chess.web.app${wasmPath}`;
        }
      } catch {
        resolvedWasmHref = `https://project-brilliant-chess.web.app${wasmPath}`;
      }
    }

    // Emscripten stockfish.js reads location.hash to locate its paired .wasm binary
    const workerUrl = `${scriptPath}#${encodeURIComponent(resolvedWasmHref)}`;
    this.worker = new Worker(workerUrl);

    const progressCb = loadProgressOverride ?? this.onLoadProgress;
    const initTimeoutMs = this.variant === 'full' ? 120_000 : 25_000;

    this.worker.onmessage = (event: MessageEvent<string>) => {
      const line = typeof event.data === 'string' ? event.data.trim() : '';
      if (!line) return;
      this.messageHandler?.(line);
    };

    this.readyPromise = new Promise<void>((resolve, reject) => {
      let initialized = false;
      let timeout: ReturnType<typeof setTimeout>;
      const armTimeout = () => {
        clearTimeout(timeout);
        timeout = setTimeout(() => {
          const error = new Error(
            this.variant === 'full'
              ? 'Stockfish 19 Full timed out while downloading or initializing. Try Stockfish 19 Lite or check your connection.'
              : 'Stockfish 19 Lite timed out while initializing.'
          );
          this.resetWorker(error);
          reject(error);
        }, initTimeoutMs);
      };
      armTimeout();

      // Hook into Stockfish.js v19's native MessageChannel WASM download progress stream
      if (typeof MessageChannel !== 'undefined' && this.worker) {
        try {
          const channel = new MessageChannel();
          this.progressPort = channel.port1;
          channel.port1.onmessage = (ev: MessageEvent<EngineLoadProgress>) => {
            if (initialized) return;
            armTimeout();
            if (ev.data && typeof ev.data.percent === 'number') {
              progressCb?.(ev.data);
            }
          };
          this.worker.postMessage({ progressPort: channel.port2 }, [channel.port2]);
        } catch {
          // Non-fatal: WASM still streams normally without progress notifications
        }
      }

      let uciOk = false;
      this.messageHandler = (line) => {
        if (line === 'uciok') {
          uciOk = true;
          this.send(`setoption name Hash value ${this.hashMb}`);
          this.send('setoption name UCI_ShowWDL value true');
          if (this.isMultiThreaded) {
            const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
            const threads =
              this.variant === 'full'
                ? Math.min(8, Math.max(2, cores - 1))
                : Math.min(8, Math.max(2, Math.floor(cores / 2)));
            this.send(`setoption name Threads value ${threads}`);
          }
          this.send('isready');
        } else if (line === 'readyok' && uciOk) {
          initialized = true;
          clearTimeout(timeout);
          this.closeProgressPort();
          this.messageHandler = null;
          resolve();
        }
      };

      this.worker!.onerror = (err) => {
        clearTimeout(timeout);
        const error = new Error(
          err.message ||
            (this.variant === 'full'
              ? 'Stockfish 19 Full failed to load (may exceed available memory or network).'
              : 'Stockfish Web Worker crashed.')
        );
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
      const multiPv = Math.max(1, Math.min(256, Math.round(request.multiPv ?? 2)));
      const limitStrength = Boolean(request.limitStrength);
      const uciElo =
        limitStrength && typeof request.uciElo === 'number' && Number.isFinite(request.uciElo)
          ? Math.max(1320, Math.min(3190, Math.round(request.uciElo)))
          : null;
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

      // Only send setoption / ucinewgame when values actually change.
      let optionsChanged = false;
      if (request.clearHash) {
        this.send('ucinewgame');
        optionsChanged = true;
      }
      if (limitStrength !== this.lastLimitStrength) {
        this.send(`setoption name UCI_LimitStrength value ${limitStrength ? 'true' : 'false'}`);
        this.lastLimitStrength = limitStrength;
        optionsChanged = true;
      }
      if (limitStrength && uciElo !== null && uciElo !== this.lastUciElo) {
        this.send(`setoption name UCI_Elo value ${uciElo}`);
        this.lastUciElo = uciElo;
        optionsChanged = true;
      }
      if (!limitStrength && skillLevel !== this.lastSkillLevel) {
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

      const depthVal =
        typeof request.depth === 'number' && Number.isFinite(request.depth) && request.depth > 0
          ? Math.round(request.depth)
          : 0;
      const nodesLimit =
        typeof request.nodes === 'number' && Number.isFinite(request.nodes) && request.nodes > 0
          ? Math.round(request.nodes)
          : 0;
      const movetimeMs =
        typeof request.movetimeMs === 'number' &&
        Number.isFinite(request.movetimeMs) &&
        request.movetimeMs > 0
          ? Math.round(request.movetimeMs)
          : 0;

      // Dynamic watchdog so deep/maximum or 90s live analysis never gets killed prematurely.
      const watchdogMs = Math.max(
        60_000,
        movetimeMs > 0 ? movetimeMs + 30_000 : 0,
        depthVal >= 24 ? 180_000 : 90_000
      );

      return new Promise<EngineEvalResult>((resolve, reject) => {
        const byPv = new Map<number, EngineLine>();
        const boundFallbackByPv = new Map<number, EngineLine>();
        let settled = false;

        const watchdog = setTimeout(() => {
          if (settled) return;
          settled = true;
          cleanup();
          const err = new Error('Stockfish search timed out.');
          this.resetWorker(err);
          reject(err);
        }, watchdogMs);

        const cleanup = () => {
          clearTimeout(watchdog);
          this.messageHandler = null;
          this.activeReject = null;
          if (request.signal) {
            request.signal.removeEventListener('abort', onAbort);
          }
        };

        const finish = (bestMoveUci?: string) => {
          if (settled) return;
          settled = true;
          this.isSearching = false;
          cleanup();
          // Backfill any multipv slot that only emitted a bound line before cutoff.
          for (const [pvIdx, boundLine] of boundFallbackByPv.entries()) {
            if (!byPv.has(pvIdx)) {
              byPv.set(pvIdx, boundLine);
            }
          }
          const lines = Array.from(byPv.values()).sort((a, b) => a.multipv - b.multipv);
          if (lines.length === 0 && bestMoveUci) {
            lines.push({
              multipv: 1,
              depth: 1,
              score: { type: 'cp', value: 0 },
              pv: [bestMoveUci],
            });
          }
          const maxDepth = lines.reduce((acc, l) => Math.max(acc, l.depth), 0);
          resolve({
            fen: request.fen,
            depth: maxDepth || depthVal || 1,
            lines,
            ...(bestMoveUci ? { bestMoveUci } : {}),
          });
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
            } else {
              const bound = parseBoundFallbackLine(line, sideToMove);
              if (bound) {
                const existingBound = boundFallbackByPv.get(bound.multipv);
                if (!existingBound || bound.depth >= existingBound.depth) {
                  boundFallbackByPv.set(bound.multipv, bound);
                }
              }
            }
          } else if (line.startsWith('bestmove ')) {
            const tok = line.split(/\s+/)[1];
            const cleanBest = tok && tok !== '(none)' && tok !== '0000' ? tok : undefined;
            finish(cleanBest);
          }
        };

        this.isSearching = true;
        this.send(`position fen ${request.fen}`);
        const goParts = ['go'];
        if (depthVal > 0) goParts.push('depth', String(depthVal));
        if (nodesLimit > 0) goParts.push('nodes', String(nodesLimit));
        if (movetimeMs > 0) goParts.push('movetime', String(movetimeMs));
        if (goParts.length === 1) goParts.push('depth', '14');
        this.send(goParts.join(' '));
      });
    };

    const resultPromise = this.queue.then(run, run);
    this.queue = resultPromise.then(() => undefined, () => undefined);
    return resultPromise;
  }

  stop(): void {
    if (this.isSearching) {
      this.send('stop');
    }
    this.activeReject?.(new Error('Analysis stopped'));
    this.activeReject = null;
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
/*  Variant-aware warm Stockfish worker pools                         */
/* ------------------------------------------------------------------ */

const WARM_ENGINE_POOL: Record<StockfishVariant, StockfishWasmEngine[]> = {
  lite: [],
  full: [],
};

function getMaxWarmEngines(variant: StockfishVariant): number {
  if (typeof window === 'undefined') return 1;
  if (variant === 'full') return 1;
  return window.innerWidth < 768 ? 1 : 2;
}

/** Acquire a warm Stockfish WASM engine matching the requested variant if parked, else create one. */
export function acquireStockfishWorker(options?: StockfishEngineOptions): StockfishWasmEngine {
  const variant: StockfishVariant = options?.variant === 'full' ? 'full' : 'lite';
  const canReuse =
    !options?.forceSingleThreaded &&
    !options?.onLoadProgress &&
    (options?.hashMb === undefined || options.hashMb === 32);
  const pool = WARM_ENGINE_POOL[variant];
  if (canReuse && pool.length > 0) {
    const reused = pool.pop();
    if (reused) return reused;
  }
  return new StockfishWasmEngine({ ...options, variant });
}

/** Return an engine to its variant's warm pool so view switches avoid re-compiling Stockfish WASM. */
export function releaseStockfishWorker(engine: StockfishWasmEngine | null | undefined): void {
  if (!engine) return;
  if (!engine.isInitialized()) {
    engine.dispose();
    return;
  }
  engine.park();
  const pool = WARM_ENGINE_POOL[engine.variant];
  if (pool.length >= getMaxWarmEngines(engine.variant)) {
    engine.dispose();
    return;
  }
  if (!pool.includes(engine)) {
    pool.push(engine);
  }
}

/* Warm pool for the single-threaded auxiliary Game Review workers (per variant). */
const AUX_ENGINE_POOL: Record<StockfishVariant, StockfishWasmEngine[]> = {
  lite: [],
  full: [],
};

function getMaxWarmAuxEngines(variant: StockfishVariant): number {
  if (typeof window === 'undefined') return 0;
  if (variant === 'full') return window.innerWidth < 768 ? 0 : 1;
  return window.innerWidth < 768 ? 2 : 7;
}

function acquireAuxReviewWorker(variant: StockfishVariant): StockfishWasmEngine {
  const pool = AUX_ENGINE_POOL[variant];
  const reused = pool.pop();
  if (reused) return reused;
  return new StockfishWasmEngine({
    variant,
    hashMb: variant === 'full' ? 24 : 16,
    forceSingleThreaded: true,
  });
}

function releaseAuxReviewWorker(engine: StockfishWasmEngine): void {
  if (!engine.isInitialized()) {
    engine.dispose();
    return;
  }
  engine.park();
  const pool = AUX_ENGINE_POOL[engine.variant];
  if (pool.length >= getMaxWarmAuxEngines(engine.variant)) {
    engine.dispose();
    return;
  }
  if (!pool.includes(engine)) {
    pool.push(engine);
  }
}

/* ------------------------------------------------------------------ */
/*  Persistent LRU Position Evaluation Cache across Game Reviews      */
/* ------------------------------------------------------------------ */

interface CachedReviewEval {
  eval: EngineEvalResult;
  depth: number;
  multiPv: number;
}

const REVIEW_EVAL_CACHE = new Map<string, CachedReviewEval>();
const REVIEW_EVAL_CACHE_MAX = 2500;

function cacheKeyForPos(variant: StockfishVariant, posKey: string): string {
  return `${variant}|${posKey}`;
}

function getCachedReviewEval(
  variant: StockfishVariant,
  posKey: string,
  minDepth: number,
  minMultiPv: number
): EngineEvalResult | undefined {
  const key = cacheKeyForPos(variant, posKey);
  const hit = REVIEW_EVAL_CACHE.get(key);
  if (!hit) return undefined;
  if (hit.depth < minDepth || hit.multiPv < minMultiPv) return undefined;
  // Refresh LRU recency
  REVIEW_EVAL_CACHE.delete(key);
  REVIEW_EVAL_CACHE.set(key, hit);
  return hit.eval;
}

function setCachedReviewEval(
  variant: StockfishVariant,
  posKey: string,
  ev: EngineEvalResult
): void {
  const key = cacheKeyForPos(variant, posKey);
  const existing = REVIEW_EVAL_CACHE.get(key);
  const multiPv = ev.lines.length;
  if (
    existing &&
    existing.depth >= ev.depth &&
    existing.multiPv >= multiPv
  ) {
    return;
  }
  REVIEW_EVAL_CACHE.delete(key);
  REVIEW_EVAL_CACHE.set(key, { eval: ev, depth: ev.depth, multiPv });
  while (REVIEW_EVAL_CACHE.size > REVIEW_EVAL_CACHE_MAX) {
    const oldest = REVIEW_EVAL_CACHE.keys().next().value;
    if (oldest === undefined) break;
    REVIEW_EVAL_CACHE.delete(oldest);
  }
}

interface ReviewTask {
  posKey: string;
  fen: string;
  plies: number[];
  isBookShallow: boolean;
}

export interface ReviewRemoteCacheOptions {
  enableCloudEval?: boolean;
  enableTablebase?: boolean;
  /** Per-request timeout in ms (default 1200). */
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

function isDecidedScore(score: EngineScore | undefined): boolean {
  if (!score) return false;
  if (score.type === 'mate') return score.value !== 0;
  return Math.abs(score.value) >= 900;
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

/**
 * Evaluates every position in an ImportedGame client-side using Stockfish 19 (Lite or Full)
 * with ultra-fast adaptive two-pass analysis:
 *  - Stage A: Instant fast-paths (cached start, persistent LRU cache, terminal mates/draws,
 *    forced single legal moves, shallow book interior, transposition deduplication).
 *  - Stage B: High-throughput parallel worker pool with reverse-ordered TT-warm chunks
 *    running fast MultiPV=1 sweeps (3x–4x faster than MultiPV=2/3) + decided-position short-circuits.
 *  - Stage C: Targeted MultiPV=2/3 refinement ONLY on critical candidates (Brilliant, Great,
 *    Miss, defensive saves, and post-move Tricky checks) across the same TT-warmed workers.
 */
export async function runClientGameReview(
  engine: StockfishWasmEngine,
  game: ImportedGame,
  depthPreset: ReviewDepthPresetId,
  onProgress: (progress: ReviewProgress) => void,
  signal?: AbortSignal,
  remoteOptions?: ReviewRemoteCacheOptions
): Promise<GameReviewSummary> {
  const preset = REVIEW_DEPTH_PRESETS[depthPreset];
  const variant = engine.variant;
  const sweepDepth = preset.sweepDepth ?? Math.min(14, preset.depth);
  const sweepNodes = preset.sweepNodes ?? Math.min(80_000, preset.nodesCap ?? 80_000);
  const refineNodes = preset.refineNodes ?? preset.nodesCap ?? 300_000;

  const totalPositions = game.moves.length + 1;
  const positionEvals: Array<EngineEvalResult | undefined> = new Array(totalPositions);
  const fens: string[] = new Array(totalPositions);
  const forcedUciByPly = new Map<number, string>();
  const allGameFens = [game.initialFen, ...game.moves.map((m) => m.fenAfter)];
  const bookPlies = getBookPliesByFens(allGameFens);

  let completedPositions = 0;
  let maxProgressRatio = 0;
  const emitProgress = (payload: Omit<ReviewProgress, 'progressRatio'> & { rawRatio: number }) => {
    const ratio = Math.max(maxProgressRatio, Math.min(1, payload.rawRatio));
    maxProgressRatio = ratio;
    const { rawRatio: _raw, ...rest } = payload;
    onProgress({ ...rest, progressRatio: ratio });
  };

  // Stage A: Pre-scan, persistent cache hits & instant fast-paths
  const taskByKey = new Map<string, ReviewTask>();
  for (let i = 0; i < totalPositions; i++) {
    if (signal?.aborted) {
      throw new Error('Analysis cancelled');
    }

    const prevMove = i > 0 ? game.moves[i - 1] : undefined;
    const fen = i === 0 ? game.initialFen : prevMove!.fenAfter;
    const posKey = normalizeFenPositionKey(fen);
    fens[i] = fen;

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
        rawRatio: (completedPositions / Math.max(1, totalPositions)) * 0.78,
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
        rawRatio: (completedPositions / Math.max(1, totalPositions)) * 0.78,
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
        rawRatio: (completedPositions / Math.max(1, totalPositions)) * 0.78,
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
        rawRatio: (completedPositions / Math.max(1, totalPositions)) * 0.78,
      });
      continue;
    }

    // 4. Forced single legal move: resolve backward from ply + 1 after Pass 1
    if (i < game.moves.length && inspection.singleLegalMoveUci) {
      forcedUciByPly.set(i, inspection.singleLegalMoveUci);
      continue;
    }

    // 5. Book interior uses ultra-shallow search; ply === bookPlies stays full depth for the exit move
    const isBookShallow = i > 0 && i < bookPlies;

    // 6. Check persistent cross-review LRU cache before scheduling engine work
    const neededCacheDepth = isBookShallow ? 8 : sweepDepth;
    const cached = getCachedReviewEval(variant, posKey, neededCacheDepth, 1);
    if (cached) {
      positionEvals[i] = { ...cached, fen };
      completedPositions++;
      emitProgress({
        completedPositions,
        totalPositions,
        currentPly: i,
        currentSan: prevMove?.san,
        partialEval: positionEvals[i],
        phase: 'analyzing',
        rawRatio: (completedPositions / Math.max(1, totalPositions)) * 0.78,
      });
      continue;
    }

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

  // Optional remote Lichess 7-man Syzygy & Cloud Eval prefetch with 429 circuit breaker
  if (remoteOptions?.enableTablebase || remoteOptions?.enableCloudEval) {
    const timeoutMs = remoteOptions.timeoutMs ?? 1200;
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
        setCachedReviewEval(variant, task.posKey, remoteEval);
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
            rawRatio: (completedPositions / Math.max(1, totalPositions)) * 0.78,
          });
        }
      }
    }
  }

  const uniqueTasks = Array.from(taskByKey.values()).sort((a, b) => a.plies[0]! - b.plies[0]!);
  const recommendedWorkers = getRecommendedReviewWorkerCount(engine.isMultiThreaded, variant);
  const workerCount = Math.min(
    recommendedWorkers,
    Math.max(1, Math.ceil(uniqueTasks.length / 2))
  );

  const auxWorkers: StockfishWasmEngine[] = [];
  for (let w = 1; w < workerCount; w++) {
    auxWorkers.push(acquireAuxReviewWorker(variant));
  }
  const workers: StockfishWasmEngine[] = [engine, ...auxWorkers];

  try {
    // Initialize workers (reporting download progress cleanly if Full WASM is being fetched)
    const needsLoadFeedback = !engine.isInitialized() && variant === 'full';
    if (needsLoadFeedback) {
      emitProgress({
        completedPositions,
        totalPositions,
        currentPly: 0,
        phase: 'loading',
        workerCount,
        loadPercent: 0,
        loadDetail: 'Downloading Stockfish 19 Full (99 MB)…',
        rawRatio: 0.01,
      });
    }
    await Promise.all(
      workers.map((w, idx) =>
        idx === 0
          ? w.init((lp) => {
              const pct = Math.max(0, Math.min(100, Math.round(lp.percent * 100)));
              const detail = lp.speedText
                ? `Downloading Stockfish 19 Full… ${pct}% (${lp.speedText})`
                : `Downloading Stockfish 19 Full… ${pct}%`;
              emitProgress({
                completedPositions,
                totalPositions,
                currentPly: 0,
                phase: 'loading',
                workerCount,
                loadPercent: pct,
                loadDetail: detail,
                rawRatio: Math.min(0.08, (pct / 100) * 0.08),
              });
            })
          : w.init()
      )
    );
    if (signal?.aborted) {
      throw new Error('Analysis cancelled');
    }

    // Stage B: Fast parallel MultiPV=1 sweep across reverse-ordered contiguous mini-chunks.
    // Reversing each chunk keeps Stockfish's transposition table warm from ply k+1 -> ply k.
    if (uniqueTasks.length > 0) {
      const numChunks = Math.min(uniqueTasks.length, Math.max(1, workerCount * 2));
      const baseSize = Math.floor(uniqueTasks.length / numChunks);
      const remainder = uniqueTasks.length % numChunks;
      const chunks: ReviewTask[][] = [];
      let cursor = 0;
      for (let c = 0; c < numChunks; c++) {
        const size = baseSize + (c < remainder ? 1 : 0);
        chunks.push(uniqueTasks.slice(cursor, cursor + size).reverse());
        cursor += size;
      }

      let nextChunkIdx = 0;
      const evalByKey = new Map<string, EngineEvalResult>();

      const runWorkerSweep = async (worker: StockfishWasmEngine) => {
        while (true) {
          if (signal?.aborted) throw new Error('Analysis cancelled');
          const chunkIdx = nextChunkIdx++;
          if (chunkIdx >= chunks.length) break;
          const chunk = chunks[chunkIdx]!;
          let prevChunkScore: EngineScore | undefined;

          for (const task of chunk) {
            if (signal?.aborted) throw new Error('Analysis cancelled');
            const isDecidedNeighborhood = !task.isBookShallow && isDecidedScore(prevChunkScore);
            const depth = task.isBookShallow
              ? Math.min(8, sweepDepth)
              : isDecidedNeighborhood
                ? Math.min(10, sweepDepth)
                : sweepDepth;
            const nodes = task.isBookShallow
              ? 6_000
              : isDecidedNeighborhood
                ? Math.min(18_000, sweepNodes)
                : sweepNodes;

            const evalRes = await worker.analyze({
              fen: task.fen,
              depth,
              multiPv: 1,
              nodes,
              signal,
            });
            prevChunkScore = evalRes.lines[0]?.score;
            evalByKey.set(task.posKey, evalRes);
            setCachedReviewEval(variant, task.posKey, evalRes);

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
                rawRatio: (completedPositions / Math.max(1, totalPositions)) * 0.78,
              });
            }
          }
        }
      };

      await Promise.all(workers.map((w) => runWorkerSweep(w)));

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

    // Resolve forced single-legal-move plies backward so Stage C sees complete baseline evals
    const resolveForcedPlies = (emit: boolean) => {
      for (let ply = game.moves.length - 1; ply >= 0; ply--) {
        const forcedUci = forcedUciByPly.get(ply);
        if (!forcedUci) continue;
        const nextEval = positionEvals[ply + 1];
        if (!nextEval) continue;
        const alreadyFilled = Boolean(positionEvals[ply]);
        const derived = deriveForcedPositionEval(nextEval, fens[ply]!, forcedUci);
        positionEvals[ply] = derived;
        if (emit && !alreadyFilled) {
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
            rawRatio: (completedPositions / Math.max(1, totalPositions)) * 0.78,
          });
        }
      }
    };
    resolveForcedPlies(true);

    // Stage C: Targeted MultiPV=2/3 refinement ONLY on critical candidates
    // (Brilliant, Great, defensive saves, Miss, and post-move Tricky checks).
    if (preset.multiPv >= 2) {
      const refinePliesByKey = new Map<string, { posKey: string; fen: string; plies: number[] }>();
      const scheduleRefinePly = (ply: number) => {
        if (ply <= 0 && normalizeFenPositionKey(fens[0]!) === STANDARD_START_KEY) return;
        if (forcedUciByPly.has(ply)) return;
        const fen = fens[ply];
        const existingEval = positionEvals[ply];
        if (!fen || !existingEval) return;
        // Skip terminal or overwhelmingly decided positions
        if (existingEval.lines[0]?.pv.length === 0) return;
        if (isDecidedScore(existingEval.lines[0]?.score)) return;
        const posKey = normalizeFenPositionKey(fen);
        // Reuse cached MultiPV eval if already available at required depth
        const cachedRefine = getCachedReviewEval(variant, posKey, preset.depth, preset.multiPv);
        if (cachedRefine) {
          positionEvals[ply] = { ...cachedRefine, fen };
          return;
        }
        const entry = refinePliesByKey.get(posKey);
        if (entry) {
          if (!entry.plies.includes(ply)) entry.plies.push(ply);
        } else {
          refinePliesByKey.set(posKey, { posKey, fen, plies: [ply] });
        }
      };

      let prevMoveLargeDrop = false;
      for (let i = 0; i < game.moves.length; i++) {
        const move = game.moves[i]!;
        const evalBefore = positionEvals[i];
        const evalAfter = positionEvals[i + 1];
        const isBook = move.ply <= bookPlies;

        if (evalBefore && evalAfter?.lines[0]) {
          if (
            needsMultiPvRefinement({
              move,
              evalBefore,
              evalAfterScore: evalAfter.lines[0].score,
              isBook,
              prevMoveWasBlunderOrMistake: prevMoveLargeDrop,
              minRefinedDepth: preset.depth,
            })
          ) {
            scheduleRefinePly(i);
          }
          if (
            needsAfterMoveTrickyRefinement({
              move,
              evalBefore,
              evalAfter,
              isBook,
              minRefinedDepth: Math.min(preset.depth, sweepDepth + 2),
            })
          ) {
            scheduleRefinePly(i + 1);
          }

          // Rough quick drop check for next ply's Miss candidate detection
          const bScore = evalBefore.lines[0]?.score;
          const aScore = evalAfter.lines[0]?.score;
          if (bScore && aScore && bScore.type === 'cp' && aScore.type === 'cp') {
            const sign = move.color === 'white' ? 1 : -1;
            prevMoveLargeDrop = (bScore.value - aScore.value) * sign >= 150;
          } else {
            prevMoveLargeDrop = bScore?.type !== aScore?.type;
          }
        } else {
          prevMoveLargeDrop = false;
        }
      }

      const refineTasks = Array.from(refinePliesByKey.values()).sort(
        (a, b) => b.plies[0]! - a.plies[0]!
      );

      if (refineTasks.length > 0) {
        let nextRefineIdx = 0;
        let refinedCount = 0;
        const refineTotal = refineTasks.length;

        const runWorkerRefine = async (worker: StockfishWasmEngine) => {
          while (true) {
            if (signal?.aborted) throw new Error('Analysis cancelled');
            const idx = nextRefineIdx++;
            if (idx >= refineTasks.length) break;
            const task = refineTasks[idx]!;
            const refined = await worker.analyze({
              fen: task.fen,
              depth: preset.depth,
              multiPv: preset.multiPv,
              nodes: refineNodes,
              signal,
            });
            setCachedReviewEval(variant, task.posKey, refined);
            refinedCount++;
            for (const ply of task.plies) {
              positionEvals[ply] = ply === task.plies[0] ? refined : { ...refined, fen: fens[ply]! };
            }
            const leadPly = task.plies[0]!;
            const prevMove = leadPly > 0 ? game.moves[leadPly - 1] : undefined;
            emitProgress({
              completedPositions: totalPositions,
              totalPositions,
              currentPly: leadPly,
              currentSan: prevMove?.san,
              partialEval: positionEvals[leadPly],
              phase: 'refining',
              workerCount,
              rawRatio: 0.78 + (refinedCount / Math.max(1, refineTotal)) * 0.21,
            });
          }
        };

        await Promise.all(workers.map((w) => runWorkerRefine(w)));
        // Propagate any refined ply + 1 evals into forced moves
        resolveForcedPlies(false);
      }
    }

    emitProgress({
      completedPositions: totalPositions,
      totalPositions,
      currentPly: game.moves.length,
      phase: 'analyzing',
      workerCount,
      rawRatio: 1,
    });
  } finally {
    for (const w of auxWorkers) {
      releaseAuxReviewWorker(w);
    }
  }

  // Stage D: Build full GameReviewSummary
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
