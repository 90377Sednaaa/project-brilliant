import type { TtsAdapter, TtsSpeakOptions, TtsTierId, TtsVoiceOption } from '@project-brilliant/chess-core';
import {
  defaultTtsAudioCache,
  type PersistentTtsTier,
  type TtsAudioCache,
} from './tts-cache';
import {
  chunkTextForSpeech,
  SPEECH_CHUNK_MAX_CHARS,
  SPEECH_FIRST_CHUNK_MAX_CHARS,
} from './tts-text';

export { chunkTextForSpeech, SPEECH_FIRST_CHUNK_MAX_CHARS } from './tts-text';

const KOKORO_CACHE_KEY = 'pb_kokoro_model_state_v1';

export interface KokoroModelState {
  downloaded: boolean;
  voiceId: string;
  sizeLabel: string;
  downloadedAt?: string;
}

export const KOKORO_VOICES: TtsVoiceOption[] = [
  { id: 'af_heart', label: 'Heart — Warm Tutor', tier: 'kokoro', downloadSizeMb: 80 },
  { id: 'am_michael', label: 'Michael — Calm Coach', tier: 'kokoro', downloadSizeMb: 80 },
  { id: 'bf_emma', label: 'Emma — British Instructor', tier: 'kokoro', downloadSizeMb: 80 },
  { id: 'bm_george', label: 'George — Classic Narrator', tier: 'kokoro', downloadSizeMb: 80 },
];

export function getKokoroState(): KokoroModelState {
  if (typeof window === 'undefined') {
    return { downloaded: false, voiceId: 'af_heart', sizeLabel: '~80 MB' };
  }
  try {
    const raw = localStorage.getItem(KOKORO_CACHE_KEY);
    if (raw) return JSON.parse(raw) as KokoroModelState;
  } catch {
    // ignore
  }
  return { downloaded: false, voiceId: 'af_heart', sizeLabel: '~80 MB' };
}

function saveKokoroState(state: KokoroModelState): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(KOKORO_CACHE_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

const PIPER_CACHE_KEY = 'pb_piper_model_state_v1';

export interface PiperModelState {
  downloaded: boolean;
  voiceId: string;
  /** Voice ids currently stored in the browser (OPFS). */
  voices: string[];
}

export const PIPER_VOICES: TtsVoiceOption[] = [
  { id: 'en_US-hfc_female-medium', label: 'HFC — Warm US Female', tier: 'piper', downloadSizeMb: 63 },
  { id: 'en_US-lessac-medium', label: 'Lessac — Clear US Female', tier: 'piper', downloadSizeMb: 63 },
  { id: 'en_GB-alba-medium', label: 'Alba — Scottish Female', tier: 'piper', downloadSizeMb: 63 },
  { id: 'en_US-ryan-high', label: 'Ryan — Expressive US Male', tier: 'piper', downloadSizeMb: 121 },
  { id: 'en_GB-cori-high', label: 'Cori — British Female', tier: 'piper', downloadSizeMb: 114 },
];

export function getPiperState(): PiperModelState {
  const fallback: PiperModelState = { downloaded: false, voiceId: PIPER_VOICES[0]!.id, voices: [] };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(PIPER_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PiperModelState>;
      const voices = Array.isArray(parsed.voices)
        ? parsed.voices.filter((v): v is string => typeof v === 'string' && PIPER_VOICES.some((p) => p.id === v))
        : [];
      const voiceId =
        typeof parsed.voiceId === 'string' && PIPER_VOICES.some((p) => p.id === parsed.voiceId)
          ? parsed.voiceId
          : voices[0] ?? fallback.voiceId;
      return { downloaded: voices.length > 0, voiceId, voices };
    }
  } catch {
    // ignore
  }
  return fallback;
}

function savePiperState(state: PiperModelState): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(PIPER_CACHE_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

function scoreOsVoice(v: SpeechSynthesisVoice): number {
  let s = 0;
  const name = v.name.toLowerCase();
  if (v.lang.toLowerCase().startsWith('en')) s += 50;
  if (name.includes('natural') || name.includes('neural')) s += 40;
  if (name.includes('aria') || name.includes('guy') || name.includes('samantha') || name.includes('jenny')) s += 25;
  if (name.includes('online')) s += 15;
  if (name.includes('google')) s += 12;
  if (v.default) s += 5;
  return s;
}

class OsSpeechTtsAdapter implements TtsAdapter {
  readonly tier: TtsTierId = 'os';
  readonly label = 'Device / Browser Voice (Instant, 0 MB)';

  isSupported(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  }

  async listVoices(): Promise<TtsVoiceOption[]> {
    if (!this.isSupported()) return [];
    let voices = window.speechSynthesis.getVoices();
    if (voices.length === 0) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 400);
        window.speechSynthesis.onvoiceschanged = () => {
          clearTimeout(timer);
          resolve();
        };
      });
      voices = window.speechSynthesis.getVoices();
    }
    return voices
      .filter((v) => v.lang.toLowerCase().startsWith('en'))
      .sort((a, b) => scoreOsVoice(b) - scoreOsVoice(a))
      .slice(0, 14)
      .map((v) => ({
        id: v.voiceURI,
        label: `${v.name} (${v.lang})`,
        tier: 'os' as const,
        downloadSizeMb: 0,
        isDownloaded: true,
      }));
  }

  private activeResolve: (() => void) | null = null;
  private keepAliveTimer: ReturnType<typeof setInterval> | null = null;
  private watchdogTimer: ReturnType<typeof setTimeout> | null = null;

  private clearTimers(): void {
    if (this.keepAliveTimer !== null) {
      clearInterval(this.keepAliveTimer);
      this.keepAliveTimer = null;
    }
    if (this.watchdogTimer !== null) {
      clearTimeout(this.watchdogTimer);
      this.watchdogTimer = null;
    }
  }

  async speak(text: string, options?: TtsSpeakOptions): Promise<void> {
    if (!this.isSupported()) return;
    this.stop();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = options?.rate ?? 1.02;
    utter.pitch = options?.pitch ?? 1.0;

    const voices = window.speechSynthesis.getVoices();
    const chosen =
      (options?.voiceId && voices.find((v) => v.voiceURI === options.voiceId)) ||
      [...voices].sort((a, b) => scoreOsVoice(b) - scoreOsVoice(a))[0];
    if (chosen) utter.voice = chosen;

    await new Promise<void>((resolve) => {
      let settled = false;
      const finish = (cb?: () => void) => {
        if (settled) return;
        settled = true;
        this.clearTimers();
        if (this.activeResolve === cancelResolve) this.activeResolve = null;
        cb?.();
        resolve();
      };
      const cancelResolve = () => finish();
      this.activeResolve = cancelResolve;

      utter.onstart = () => {
        options?.onStart?.();
      };
      utter.onend = () => {
        finish(() => options?.onEnd?.());
      };
      utter.onerror = () => {
        finish(() => options?.onError?.(new Error('Browser speech synthesis error.')));
      };

      // Chrome/Edge stall long utterances after ~15s unless nudged. Only nudge while
      // actually speaking (never while paused or idle, which could resume a cancelled clip).
      this.keepAliveTimer = setInterval(() => {
        if (typeof window !== 'undefined' && window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
          window.speechSynthesis.pause();
          window.speechSynthesis.resume();
        }
      }, 10_000);

      // Watchdog prevents hanging promises when browser drops onend.
      const maxMs = Math.max(15_000, Math.min(90_000, text.length * 140));
      this.watchdogTimer = setTimeout(() => {
        finish(() => options?.onEnd?.());
      }, maxMs);

      window.speechSynthesis.speak(utter);
    });
  }

  stop(): void {
    this.clearTimers();
    if (this.activeResolve) {
      const r = this.activeResolve;
      this.activeResolve = null;
      r();
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }
}

// ---------------------------------------------------------------------------
// Shared helpers for chunked local neural adapters
// ---------------------------------------------------------------------------

const STOPPED = Symbol('tts-stopped');

function toError(err: unknown): Error {
  return err instanceof Error ? err : new Error(String(err));
}

/** Resolves pending `race()` calls immediately when `signal()` fires (used by `stop()`). */
class StopSignal {
  private waiters = new Set<() => void>();

  signal(): void {
    const waiters = [...this.waiters];
    this.waiters.clear();
    for (const fn of waiters) fn();
  }

  race<T>(promise: Promise<T>): Promise<T | typeof STOPPED> {
    return new Promise<T | typeof STOPPED>((resolve, reject) => {
      let settled = false;
      const waiter = () => {
        if (settled) return;
        settled = true;
        resolve(STOPPED);
      };
      this.waiters.add(waiter);
      promise.then(
        (value) => {
          if (settled) return;
          settled = true;
          this.waiters.delete(waiter);
          resolve(value);
        },
        (err: unknown) => {
          if (settled) return;
          settled = true;
          this.waiters.delete(waiter);
          reject(toError(err));
        },
      );
    });
  }
}

interface WorkerReply {
  type: 'progress' | 'init-done' | 'downloaded' | 'flushed' | 'ready' | 'result' | 'error';
  id: number;
  status?: string;
  progress?: number;
  loaded?: number;
  total?: number;
  message?: string;
  buffer?: ArrayBuffer;
}

interface PendingWorkerRequest {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  onProgress?: (reply: WorkerReply) => void;
}

/** 0 = speak (high priority), 1 = prefetch (low priority). */
type SynthPriority = 0 | 1;

interface CachedChunk {
  wav: ArrayBuffer;
  decoded?: AudioBuffer;
}

interface SynthJob {
  kind: 'synth';
  cacheKey: string;
  text: string;
  voice: string;
  priority: SynthPriority;
  started: boolean;
  promise: Promise<CachedChunk>;
  resolve: (chunk: CachedChunk) => void;
  reject: (err: Error) => void;
}

interface ControlJob {
  kind: 'control';
  priority: SynthPriority;
  started: boolean;
  run: () => Promise<unknown>;
  promise: Promise<void>;
  resolve: () => void;
  reject: (err: Error) => void;
}

type QueueJob = SynthJob | ControlJob;

/**
 * Base for local neural TTS workers (Kokoro, Piper).
 *
 * - Splits text into sentence-sized chunks and plays them back-to-back, synthesizing the
 *   next chunk while the current one is playing (pipelining cuts time-to-first-audio).
 * - Runs a single in-flight worker request at a time (WASM inference is single-threaded),
 *   with a two-level priority queue: speak chunks jump ahead of queued prefetch chunks.
 * - Caches synthesized chunks in an LRU keyed `${voice}|${chunkText}`.
 * - `stop()` cancels playback, resolves pending speak() calls, drops queued work and ignores
 *   stale results; at most one short in-flight chunk finishes in the background.
 */
export abstract class ChunkedWorkerTtsAdapter implements TtsAdapter {
  abstract readonly tier: TtsTierId;
  abstract readonly label: string;

  protected static readonly CHUNK_CACHE_LIMIT = 96;
  protected speakToken = 0;
  protected readonly audioCache: TtsAudioCache;

  private worker: Worker | null = null;
  private workerUrl: string | null = null;
  private requestSeq = 0;
  private pending = new Map<number, PendingWorkerRequest>();

  private queue: QueueJob[] = [];
  private chunkJobs = new Map<string, SynthJob>();
  private pendingLookups = new Map<
    string,
    { priority: SynthPriority; cancelled: boolean; promise: Promise<CachedChunk> }
  >();
  private chunkCache = new Map<string, CachedChunk>();
  private pumping = false;

  private readonly stopSignal = new StopSignal();
  private audioCtx: AudioContext | null = null;
  private activeSources = new Set<AudioBufferSourceNode>();
  private currentAudio: HTMLAudioElement | null = null;
  private currentUrl: string | null = null;
  private playbackAbort: (() => void) | null = null;

  constructor(audioCache: TtsAudioCache = defaultTtsAudioCache) {
    this.audioCache = audioCache;
  }

  protected abstract getWorkerSource(): string;
  protected abstract isModelAvailable(): boolean;
  protected abstract notReadyMessage(): string;
  protected abstract resolveVoice(voiceId?: string): string;
  protected abstract buildSynthMessage(text: string, voice: string): Record<string, unknown>;
  protected abstract ensureReady(): Promise<void>;
  protected abstract onWorkerReset(): void;

  abstract isSupported(): boolean;
  abstract listVoices(): Promise<TtsVoiceOption[]>;

  // ----- Worker plumbing --------------------------------------------------

  protected ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const url = URL.createObjectURL(new Blob([this.getWorkerSource()], { type: 'text/javascript' }));
    this.workerUrl = url;
    const worker = new Worker(url, { type: 'module' });
    worker.onmessage = (ev: MessageEvent<WorkerReply>) => {
      const msg = ev.data;
      const req = this.pending.get(msg.id);
      if (!req) return;
      if (msg.type === 'progress') {
        req.onProgress?.(msg);
        return;
      }
      this.pending.delete(msg.id);
      if (msg.type === 'error') {
        req.reject(new Error(msg.message || 'Voice engine failed.'));
      } else if (msg.type === 'result') {
        req.resolve(msg.buffer);
      } else {
        req.resolve(undefined);
      }
    };
    worker.onerror = (ev) => {
      const err = new Error(ev.message || 'Voice worker crashed.');
      const reqs = [...this.pending.values()];
      this.pending.clear();
      for (const req of reqs) req.reject(err);
      if (this.worker === worker) {
        this.worker = null;
        worker.onmessage = null;
        worker.onerror = null;
        try {
          worker.terminate();
        } catch {
          // ignore
        }
        if (this.workerUrl) {
          URL.revokeObjectURL(this.workerUrl);
          this.workerUrl = null;
        }
        this.onWorkerReset();
      }
    };
    this.worker = worker;
    return worker;
  }

  protected rawRequest<T>(
    message: Record<string, unknown>,
    onProgress?: (percent: number, status: string) => void
  ): Promise<T> {
    const worker = this.ensureWorker();
    const id = ++this.requestSeq;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
        onProgress: onProgress
          ? (reply) => {
              const pct =
                typeof reply.progress === 'number'
                  ? Math.min(99, Math.round(reply.progress))
                  : reply.total && reply.total > 0
                    ? Math.min(99, Math.round(((reply.loaded ?? 0) * 100) / reply.total))
                    : 50;
              onProgress(pct, reply.status || 'Loading voice model...');
            }
          : undefined,
      });
      worker.postMessage({ ...message, id });
    });
  }

  protected terminateWorker(): void {
    const worker = this.worker;
    this.worker = null;
    if (worker) {
      worker.onmessage = null;
      worker.onerror = null;
      try {
        worker.terminate();
      } catch {
        // ignore
      }
    }
    if (this.workerUrl) {
      URL.revokeObjectURL(this.workerUrl);
      this.workerUrl = null;
    }
    const err = new Error('Voice worker stopped.');
    for (const req of this.pending.values()) req.reject(err);
    this.pending.clear();
    this.onWorkerReset();
  }

  protected clearChunkCache(): void {
    this.chunkCache.clear();
  }

  // ----- Chunk cache + priority scheduler ---------------------------------

  private cacheGet(key: string): CachedChunk | undefined {
    const entry = this.chunkCache.get(key);
    if (!entry) return undefined;
    this.chunkCache.delete(key);
    this.chunkCache.set(key, entry);
    return entry;
  }

  private cachePut(key: string, entry: CachedChunk): void {
    if (this.chunkCache.has(key)) this.chunkCache.delete(key);
    while (this.chunkCache.size >= ChunkedWorkerTtsAdapter.CHUNK_CACHE_LIMIT) {
      const oldest = this.chunkCache.keys().next().value;
      if (oldest === undefined) break;
      this.chunkCache.delete(oldest);
    }
    this.chunkCache.set(key, entry);
  }

  private getAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    if (!this.audioCtx || this.audioCtx.state === 'closed') {
      try {
        this.audioCtx = new Ctor({ latencyHint: 'interactive' });
      } catch {
        try {
          this.audioCtx = new Ctor();
        } catch {
          return null;
        }
      }
    }
    return this.audioCtx;
  }

  private async ensureDecoded(entry: CachedChunk): Promise<AudioBuffer | null> {
    if (entry.decoded) return entry.decoded;
    const ctx = this.getAudioContext();
    if (!ctx) return null;
    try {
      const decoded = await ctx.decodeAudioData(entry.wav.slice(0));
      entry.decoded = decoded;
      return decoded;
    } catch {
      return null;
    }
  }

  private persistentTier(): PersistentTtsTier | null {
    return this.tier === 'kokoro' || this.tier === 'piper' ? this.tier : null;
  }

  private enqueueSynthJob(
    cacheKey: string,
    text: string,
    voice: string,
    priority: SynthPriority
  ): Promise<CachedChunk> {
    const existing = this.chunkJobs.get(cacheKey);
    if (existing) {
      if (priority < existing.priority && !existing.started) existing.priority = priority;
      return existing.promise;
    }
    let resolve!: (chunk: CachedChunk) => void;
    let reject!: (err: Error) => void;
    const promise = new Promise<CachedChunk>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    const job: SynthJob = { kind: 'synth', cacheKey, text, voice, priority, started: false, promise, resolve, reject };
    this.chunkJobs.set(cacheKey, job);
    this.queue.push(job);
    void this.pump();
    return promise;
  }

  private getChunk(text: string, voice: string, priority: SynthPriority): Promise<CachedChunk> {
    const cacheKey = `${voice}|${text}`;
    const cached = this.cacheGet(cacheKey);
    if (cached) return Promise.resolve(cached);
    const existing = this.chunkJobs.get(cacheKey);
    if (existing) {
      // A speak request bumps a queued (not yet started) prefetch chunk to high priority.
      if (priority < existing.priority && !existing.started) existing.priority = priority;
      return existing.promise;
    }
    const pendingLookup = this.pendingLookups.get(cacheKey);
    if (pendingLookup) {
      if (priority <= pendingLookup.priority) {
        pendingLookup.priority = priority;
        pendingLookup.cancelled = false;
      }
      return pendingLookup.promise;
    }

    const pTier = this.persistentTier();
    if (!pTier) {
      return this.enqueueSynthJob(cacheKey, text, voice, priority);
    }

    const state = { priority, cancelled: false, promise: Promise.resolve({ wav: new ArrayBuffer(0) }) as Promise<CachedChunk> };
    state.promise = this.audioCache
      .get(pTier, voice, text)
      .catch(() => null)
      .then((hit) => {
        if (this.pendingLookups.get(cacheKey) === state) {
          this.pendingLookups.delete(cacheKey);
        }
        if (hit && hit.data.byteLength > 0) {
          const entry: CachedChunk = { wav: hit.data };
          void this.ensureDecoded(entry);
          this.cachePut(cacheKey, entry);
          return entry;
        }
        if (state.cancelled) {
          throw new Error(state.priority === 1 ? 'Prefetch superseded.' : 'Voice synthesis stopped.');
        }
        return this.enqueueSynthJob(cacheKey, text, voice, state.priority);
      });
    this.pendingLookups.set(cacheKey, state);
    return state.promise;
  }

  protected enqueueControl(priority: SynthPriority, run: () => Promise<unknown>): Promise<void> {
    let resolve!: () => void;
    let reject!: (err: Error) => void;
    const promise = new Promise<void>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    this.queue.push({ kind: 'control', priority, started: false, run, promise, resolve, reject });
    void this.pump();
    return promise;
  }

  private async pump(): Promise<void> {
    if (this.pumping) return;
    this.pumping = true;
    try {
      while (this.queue.length > 0) {
        let bestIdx = 0;
        for (let i = 1; i < this.queue.length; i++) {
          if (this.queue[i]!.priority < this.queue[bestIdx]!.priority) bestIdx = i;
        }
        const job = this.queue.splice(bestIdx, 1)[0]!;
        job.started = true;
        try {
          if (job.kind === 'control') {
            await job.run();
            job.resolve();
          } else {
            await this.ensureReady();
            const buffer = await this.rawRequest<ArrayBuffer>(this.buildSynthMessage(job.text, job.voice));
            // Clone before Web Audio decodeAudioData can detach the live ArrayBuffer.
            const persistCopy = buffer.slice(0);
            const pTier = this.persistentTier();
            if (pTier && persistCopy.byteLength > 0) {
              void this.audioCache.put(pTier, job.voice, job.text, persistCopy, 'audio/wav');
            }
            const entry: CachedChunk = { wav: buffer };
            // Pre-decode while idle so playback starts with zero decode hitch.
            void this.ensureDecoded(entry);
            this.cachePut(job.cacheKey, entry);
            job.resolve(entry);
          }
        } catch (err) {
          job.reject(toError(err));
        } finally {
          if (job.kind === 'synth' && this.chunkJobs.get(job.cacheKey) === job) {
            this.chunkJobs.delete(job.cacheKey);
          }
        }
      }
    } finally {
      this.pumping = false;
    }
  }

  private dropQueuedJobs(): void {
    for (const lookup of this.pendingLookups.values()) {
      lookup.cancelled = true;
    }
    if (this.queue.length === 0) return;
    const dropped = this.queue;
    const keep: QueueJob[] = [];
    this.queue = [];
    for (const job of dropped) {
      if (job.kind === 'synth' || job.priority === 1) {
        if (job.kind === 'synth' && this.chunkJobs.get(job.cacheKey) === job) {
          this.chunkJobs.delete(job.cacheKey);
        }
        job.reject(new Error('Voice synthesis stopped.'));
      } else {
        keep.push(job);
      }
    }
    this.queue = keep;
  }

  /** Drops unstarted low-priority prefetch jobs so the worker prioritizes the latest move. */
  cancelPendingPrefetch(): void {
    for (const lookup of this.pendingLookups.values()) {
      if (lookup.priority === 1) lookup.cancelled = true;
    }
    if (this.queue.length === 0) return;
    const keep: QueueJob[] = [];
    for (const job of this.queue) {
      if (job.priority === 1 && !job.started) {
        if (job.kind === 'synth' && this.chunkJobs.get(job.cacheKey) === job) {
          this.chunkJobs.delete(job.cacheKey);
        }
        job.reject(new Error('Prefetch superseded.'));
      } else {
        keep.push(job);
      }
    }
    this.queue = keep;
  }

  // ----- Prefetch ----------------------------------------------------------

  prefetch(text: string, voiceId?: string, maxChunks = 2): void {
    const clean = text.trim();
    if (!clean || !this.isModelAvailable()) return;
    const voice = this.resolveVoice(voiceId);
    const chunks = chunkTextForSpeech(clean, SPEECH_CHUNK_MAX_CHARS, SPEECH_FIRST_CHUNK_MAX_CHARS).slice(
      0,
      Math.max(1, maxChunks)
    );
    for (const chunk of chunks) {
      const key = `${voice}|${chunk}`;
      if (this.chunkCache.has(key)) {
        this.cacheGet(key);
        continue;
      }
      if (this.chunkJobs.has(key)) continue;
      void this.getChunk(chunk, voice, 1).catch(() => undefined);
    }
  }

  // ----- Playback (Web Audio gapless primary, HTMLAudio fallback) ----------

  private playBufferWebAudio(
    ctx: AudioContext,
    audioBuffer: AudioBuffer,
    rate: number,
    onStart?: () => void
  ): Promise<'ended' | 'error' | 'stopped'> {
    return new Promise((resolve) => {
      let settled = false;
      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.playbackRate.value = Math.max(0.5, Math.min(2, rate));
      source.connect(ctx.destination);
      this.activeSources.add(source);

      const finish = (kind: 'ended' | 'error' | 'stopped') => {
        if (settled) return;
        settled = true;
        source.onended = null;
        this.activeSources.delete(source);
        if (this.playbackAbort === abort) this.playbackAbort = null;
        try {
          source.disconnect();
        } catch {
          // ignore
        }
        resolve(kind);
      };

      const abort = () => {
        try {
          source.stop(0);
        } catch {
          // already stopped
        }
        finish('stopped');
      };

      this.playbackAbort = abort;
      source.onended = () => finish('ended');
      try {
        source.start(0);
        onStart?.();
      } catch {
        finish('error');
      }
    });
  }

  private playChunkHtmlAudio(
    wav: ArrayBuffer,
    rate: number,
    onStart?: () => void
  ): Promise<'ended' | 'error' | 'stopped'> {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(new Blob([wav], { type: 'audio/wav' }));
      const audio = new Audio(url);
      audio.playbackRate = rate;
      let settled = false;
      const finish = (kind: 'ended' | 'error' | 'stopped') => {
        if (settled) return;
        settled = true;
        audio.onended = null;
        audio.onerror = null;
        if (this.playbackAbort === abort) this.playbackAbort = null;
        audio.pause();
        if (this.currentAudio === audio) this.currentAudio = null;
        if (this.currentUrl === url) this.currentUrl = null;
        URL.revokeObjectURL(url);
        resolve(kind);
      };
      const abort = () => finish('stopped');
      this.playbackAbort = abort;
      this.currentAudio = audio;
      this.currentUrl = url;
      audio.onended = () => finish('ended');
      audio.onerror = () => finish('error');
      audio.play().then(
        () => {
          if (!settled) onStart?.();
        },
        () => finish('error')
      );
    });
  }

  protected async playChunk(
    entry: CachedChunk,
    rate: number,
    onStart?: () => void
  ): Promise<'ended' | 'error' | 'stopped'> {
    const ctx = this.getAudioContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        try {
          await ctx.resume();
        } catch {
          // fall through to HTMLAudio if Web Audio cannot unlock
        }
      }
      if (ctx.state === 'running') {
        const decoded = await this.ensureDecoded(entry);
        if (decoded) {
          return this.playBufferWebAudio(ctx, decoded, rate, onStart);
        }
      }
    }
    return this.playChunkHtmlAudio(entry.wav, rate, onStart);
  }

  private stopPlayback(): void {
    const abort = this.playbackAbort;
    this.playbackAbort = null;
    if (abort) abort();
    if (this.activeSources.size > 0) {
      for (const source of this.activeSources) {
        source.onended = null;
        try {
          source.stop(0);
          source.disconnect();
        } catch {
          // ignore
        }
      }
      this.activeSources.clear();
    }
    if (this.currentAudio) {
      const audio = this.currentAudio;
      this.currentAudio = null;
      audio.pause();
    }
    if (this.currentUrl) {
      URL.revokeObjectURL(this.currentUrl);
      this.currentUrl = null;
    }
  }

  // ----- TtsAdapter --------------------------------------------------------

  async speak(text: string, options?: TtsSpeakOptions): Promise<void> {
    this.stop();
    const token = ++this.speakToken;
    const chunks = chunkTextForSpeech(text, SPEECH_CHUNK_MAX_CHARS, SPEECH_FIRST_CHUNK_MAX_CHARS);
    if (chunks.length === 0) return;
    if (!this.isModelAvailable()) throw new Error(this.notReadyMessage());
    const voice = this.resolveVoice(options?.voiceId);
    const rate = options?.rate ?? 1.0;

    // Unlock AudioContext synchronously inside the user gesture before awaiting synthesis/cache.
    const ctx = this.getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }

    let started = false;
    let nextChunk: Promise<CachedChunk> | null = null;
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i]!;
      const current = nextChunk ?? this.getChunk(chunk, voice, 0);
      nextChunk = null;

      let entry: CachedChunk;
      try {
        const result = await this.stopSignal.race(current);
        if (result === STOPPED || token !== this.speakToken) return;
        entry = result;
      } catch (err) {
        if (token !== this.speakToken) return;
        this.stopPlayback();
        options?.onError?.(toError(err));
        return;
      }

      // Pipeline: synthesize + decode the next chunk while the current one plays.
      if (i + 1 < chunks.length) {
        nextChunk = this.getChunk(chunks[i + 1]!, voice, 0);
        nextChunk.then((nextEntry) => {
          void this.ensureDecoded(nextEntry);
        }, () => undefined);
      }

      const kind = await this.playChunk(
        entry,
        rate,
        started
          ? undefined
          : () => {
              started = true;
              options?.onStart?.();
            }
      );
      if (kind === 'stopped' || token !== this.speakToken) return;
      if (kind === 'error') {
        this.stopPlayback();
        options?.onError?.(new Error(`Could not play generated ${this.tier} audio.`));
        return;
      }
    }

    if (token !== this.speakToken) return;
    options?.onEnd?.();
  }

  stop(): void {
    this.speakToken++;
    this.stopSignal.signal();
    this.dropQueuedJobs();
    this.stopPlayback();
  }
}

// ---------------------------------------------------------------------------
// Kokoro (kokoro-js, WASM q8)
// ---------------------------------------------------------------------------

/**
 * Worker source for kokoro-js. The int8 model runs on the WASM backend (WebGPU + q8
 * produces garbled audio), and onnxruntime-web WASM inference is synchronous, so it
 * must live off the main thread or every sentence freezes the whole UI.
 */
const KOKORO_WORKER_SOURCE = [
  "let modPromise = null;",
  "let ttsPromise = null;",
  "let initId = 0;",
  "function getMod() {",
  "  if (!modPromise) {",
  "    modPromise = import('https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/+esm').catch((err) => { modPromise = null; throw err; });",
  "  }",
  "  return modPromise;",
  "}",
  "function getTts() {",
  "  if (!ttsPromise) {",
  "    ttsPromise = (async () => {",
  "      const mod = await getMod();",
  "      return mod.KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', {",
  "        dtype: 'q8',",
  "        device: 'wasm',",
  "        progress_callback: (info) => {",
  "          self.postMessage({ type: 'progress', id: initId, status: info && info.status, progress: info && info.progress });",
  "        },",
  "      });",
  "    })().catch((err) => { ttsPromise = null; throw err; });",
  "  }",
  "  return ttsPromise;",
  "}",
  "self.onmessage = async (ev) => {",
  "  const msg = ev.data || {};",
  "  try {",
  "    if (msg.type === 'init') {",
  "      initId = msg.id;",
  "      await getTts();",
  "      self.postMessage({ type: 'init-done', id: msg.id });",
  "      return;",
  "    }",
  "    if (msg.type === 'warm') {",
  "      const tts = await getTts();",
  "      try { await tts.generate('Hi.', { voice: msg.voice || 'af_heart' }); } catch (e) {}",
  "      self.postMessage({ type: 'ready', id: msg.id });",
  "      return;",
  "    }",
  "    if (msg.type === 'generate') {",
  "      if (!ttsPromise) throw new Error('Kokoro model is not loaded yet.');",
  "      const tts = await getTts();",
  "      const audioOut = await tts.generate(msg.text, { voice: msg.voice });",
  "      const blob = audioOut.toBlob();",
  "      const buffer = await blob.arrayBuffer();",
  "      self.postMessage({ type: 'result', id: msg.id, buffer }, [buffer]);",
  "      return;",
  "    }",
  "  } catch (err) {",
  "    self.postMessage({ type: 'error', id: msg.id, message: err && err.message ? err.message : String(err) });",
  "  }",
  "};",
].join('\n');

/**
 * Strictly opt-in local neural TTS using Kokoro-82M (Apache-2.0) via kokoro-js.
 * Zero bytes are fetched until the user explicitly clicks "Download Natural Voice".
 */
class KokoroLocalTtsAdapter extends ChunkedWorkerTtsAdapter {
  readonly tier: TtsTierId = 'kokoro';
  readonly label = 'Kokoro-82M Neural Voice (Opt-In ~80 MB)';
  private readyPromise: Promise<void> | null = null;

  protected getWorkerSource(): string {
    return KOKORO_WORKER_SOURCE;
  }

  protected isModelAvailable(): boolean {
    return getKokoroState().downloaded;
  }

  protected notReadyMessage(): string {
    return 'Download the optional Kokoro-82M voice in Settings first.';
  }

  protected resolveVoice(voiceId?: string): string {
    return voiceId && KOKORO_VOICES.some((v) => v.id === voiceId) ? voiceId : getKokoroState().voiceId || 'af_heart';
  }

  protected buildSynthMessage(text: string, voice: string): Record<string, unknown> {
    return { type: 'generate', text, voice };
  }

  protected onWorkerReset(): void {
    this.readyPromise = null;
    this.warmed = false;
  }

  protected async ensureReady(): Promise<void> {
    await this.downloadAndInit();
  }

  isSupported(): boolean {
    return typeof window !== 'undefined' && typeof WebAssembly !== 'undefined' && typeof Worker !== 'undefined';
  }

  async listVoices(): Promise<TtsVoiceOption[]> {
    const state = getKokoroState();
    return KOKORO_VOICES.map((v) => ({ ...v, isDownloaded: state.downloaded }));
  }

  async downloadAndInit(onProgress?: (percent: number, status: string) => void): Promise<void> {
    onProgress?.(5, 'Loading Kokoro neural runtime...');
    let fresh = false;
    if (!this.readyPromise) {
      fresh = true;
      onProgress?.(12, 'Fetching quantized Kokoro-82M model (WASM)...');
      this.readyPromise = this.rawRequest<void>({ type: 'init' }, (pct, status) => {
        onProgress?.(Math.max(12, pct), status);
      })
        .then(() => {
          onProgress?.(100, 'Natural voice ready offline!');
        })
        .catch((err) => {
          this.readyPromise = null;
          throw err;
        });
    }
    await this.readyPromise;

    if (fresh) {
      saveKokoroState({
        downloaded: true,
        voiceId: getKokoroState().voiceId,
        sizeLabel: '~80 MB',
        downloadedAt: new Date().toISOString(),
      });
    }
    onProgress?.(100, 'Natural voice ready offline!');
  }

  private warmed = false;

  /** Loads the model and compiles ONNX WASM kernels in the background so the first tap is fast. */
  warmup(): void {
    if (!getKokoroState().downloaded) return;
    if (this.readyPromise && this.warmed) return;
    const voice = this.resolveVoice(undefined);
    void this.downloadAndInit()
      .then(() => {
        if (this.warmed) return;
        this.warmed = true;
        return this.enqueueControl(1, async () => {
          try {
            await this.rawRequest<void>({ type: 'warm', voice });
          } catch {
            this.warmed = false;
          }
        });
      })
      .catch(() => {
        this.warmed = false;
      });
  }

  async clearCachedModel(): Promise<void> {
    this.stop();
    this.terminateWorker();
    this.clearChunkCache();
    await this.audioCache.clearTier('kokoro');
    if (typeof window !== 'undefined' && 'caches' in window) {
      const names = await caches.keys();
      for (const n of names) {
        if (n.toLowerCase().includes('transformers') || n.toLowerCase().includes('kokoro')) {
          await caches.delete(n);
        }
      }
    }
    saveKokoroState({ downloaded: false, voiceId: 'af_heart', sizeLabel: '~80 MB' });
  }
}

// ---------------------------------------------------------------------------
// Piper (vits-web, OPFS voices)
// ---------------------------------------------------------------------------

/**
 * Worker source for Piper (VITS) via @diffusionstudio/vits-web. Runs in the same
 * off-main-thread pattern as Kokoro: voices are fetched from Hugging Face into OPFS,
 * phonemized with espeak-ng WASM and inferred with onnxruntime-web.
 */
const PIPER_WORKER_SOURCE = [
  "let ttsPromise = null;",
  "function getTts() {",
  "  if (!ttsPromise) {",
  "    ttsPromise = import('https://cdn.jsdelivr.net/npm/@diffusionstudio/vits-web@1.0.3/+esm').catch((err) => { ttsPromise = null; throw err; });",
  "  }",
  "  return ttsPromise;",
  "}",
  "function normalizeWav(buffer) {",
  "  try {",
  "    const dv = new DataView(buffer);",
  "    const tag = (o) => String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));",
  "    if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return;",
  "    let dataOff = -1, dataLen = 0, bits = 0;",
  "    for (let o = 12; o + 8 <= buffer.byteLength;) {",
  "      const id = tag(o);",
  "      const size = dv.getUint32(o + 4, true);",
  "      if (id === 'fmt ') bits = dv.getUint16(o + 22, true);",
  "      else if (id === 'data') { dataOff = o + 8; dataLen = Math.min(size, buffer.byteLength - dataOff); break; }",
  "      o += 8 + size + (size % 2);",
  "    }",
  "    if (bits !== 16 || dataOff < 0) return;",
  "    let peak = 0;",
  "    for (let i = 0; i + 2 <= dataLen; i += 2) { const v = Math.abs(dv.getInt16(dataOff + i, true)); if (v > peak) peak = v; }",
  "    if (peak < 500 || peak > 30000) return;",
  "    const gain = Math.min(4, 27852 / peak);",
  "    for (let i = 0; i + 2 <= dataLen; i += 2) {",
  "      const v = Math.round(dv.getInt16(dataOff + i, true) * gain);",
  "      dv.setInt16(dataOff + i, v > 32767 ? 32767 : v < -32768 ? -32768 : v, true);",
  "    }",
  "  } catch (e) {}",
  "}",
  "self.onmessage = async (ev) => {",
  "  const msg = ev.data || {};",
  "  try {",
  "    const tts = await getTts();",
  "    if (msg.type === 'download') {",
  "      await tts.download(msg.voiceId, (p) => self.postMessage({ type: 'progress', id: msg.id, loaded: p.loaded, total: p.total }));",
  "      self.postMessage({ type: 'downloaded', id: msg.id });",
  "      return;",
  "    }",
  "    if (msg.type === 'warm') {",
  "      // Best-effort: import the runtime and pull the voice session into memory with a tiny predict.",
  "      if (msg.voiceId) {",
  "        try { await tts.predict({ text: 'Hi.', voiceId: msg.voiceId }); } catch (e) {}",
  "      }",
  "      self.postMessage({ type: 'ready', id: msg.id });",
  "      return;",
  "    }",
  "    if (msg.type === 'predict') {",
  "      const blob = await tts.predict({ text: msg.text, voiceId: msg.voiceId });",
  "      const buffer = await blob.arrayBuffer();",
  "      normalizeWav(buffer);",
  "      self.postMessage({ type: 'result', id: msg.id, buffer }, [buffer]);",
  "      return;",
  "    }",
  "    if (msg.type === 'flush') {",
  "      await tts.flush();",
  "      self.postMessage({ type: 'flushed', id: msg.id });",
  "      return;",
  "    }",
  "  } catch (err) {",
  "    self.postMessage({ type: 'error', id: msg.id, message: err && err.message ? err.message : String(err) });",
  "  }",
  "};",
].join('\n');

/**
 * Opt-in fast local neural TTS using Piper (VITS) voices via @diffusionstudio/vits-web.
 * Voices are ~63 MB (medium) and synthesize several times faster than Kokoro on CPU.
 */
class PiperLocalTtsAdapter extends ChunkedWorkerTtsAdapter {
  readonly tier: TtsTierId = 'piper';
  readonly label = 'Piper Fast Local Voice (Opt-In ~63 MB)';
  private warmed = false;

  protected getWorkerSource(): string {
    return PIPER_WORKER_SOURCE;
  }

  protected isModelAvailable(): boolean {
    return getPiperState().voices.length > 0;
  }

  protected notReadyMessage(): string {
    return 'Download the optional Piper voice in Settings first.';
  }

  protected resolveVoice(voiceId?: string): string {
    const state = getPiperState();
    if (voiceId && state.voices.includes(voiceId)) return voiceId;
    if (state.voices.includes(state.voiceId)) return state.voiceId;
    return state.voices[0] ?? PIPER_VOICES[0]!.id;
  }

  protected buildSynthMessage(text: string, voice: string): Record<string, unknown> {
    return { type: 'predict', text, voiceId: voice };
  }

  protected onWorkerReset(): void {
    this.warmed = false;
  }

  protected async ensureReady(): Promise<void> {
    this.ensureWorker();
  }

  isSupported(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof WebAssembly !== 'undefined' &&
      typeof Worker !== 'undefined' &&
      typeof navigator !== 'undefined' &&
      'storage' in navigator &&
      typeof navigator.storage?.getDirectory === 'function'
    );
  }

  async listVoices(): Promise<TtsVoiceOption[]> {
    const state = getPiperState();
    return PIPER_VOICES.map((v) => ({ ...v, isDownloaded: state.voices.includes(v.id) }));
  }

  async downloadVoice(voiceId: string, onProgress?: (percent: number) => void): Promise<void> {
    const voice = PIPER_VOICES.find((v) => v.id === voiceId) ?? PIPER_VOICES[0]!;
    onProgress?.(1);
    await this.enqueueControl(0, () =>
      this.rawRequest<void>({ type: 'download', voiceId: voice.id }, (pct) => onProgress?.(pct))
    );
    const state = getPiperState();
    const voices = state.voices.includes(voice.id) ? state.voices : [...state.voices, voice.id];
    savePiperState({ downloaded: true, voiceId: voice.id, voices });
    this.warmed = false;
    onProgress?.(100);
  }

  /**
   * Preloads the vits-web runtime and the active voice session in the worker (low priority)
   * so the first spoken chunk does not pay module import + voice-session setup costs.
   */
  warmup(): void {
    if (!this.isModelAvailable()) return;
    if (this.warmed) return;
    this.warmed = true;
    const voice = this.resolveVoice(undefined);
    void this.enqueueControl(1, async () => {
      try {
        await this.rawRequest<void>({ type: 'warm', voiceId: voice });
      } catch {
        this.warmed = false;
      }
    }).catch(() => {
      this.warmed = false;
    });
  }

  async clearCachedModel(): Promise<void> {
    this.stop();
    this.clearChunkCache();
    await this.audioCache.clearTier('piper');
    try {
      await this.enqueueControl(0, () => this.rawRequest<void>({ type: 'flush' }));
    } catch {
      // ignore — OPFS cleanup is best-effort
    }
    this.terminateWorker();
    savePiperState({ downloaded: false, voiceId: PIPER_VOICES[0]!.id, voices: [] });
  }
}

// ---------------------------------------------------------------------------
// BYOK cloud TTS
// ---------------------------------------------------------------------------

export interface ByokTtsConfig {
  apiKey: string;
  endpointUrl?: string;
  model?: string;
  voice?: string;
}

interface ResolvedByokConfig {
  apiKey: string;
  endpoint: string;
  model: string;
  voice: string;
}

function extractProviderError(raw: string): string {
  const text = raw.trim();
  if (!text) return '';
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed && typeof parsed === 'object') {
      const obj = parsed as { error?: unknown; message?: unknown; detail?: unknown };
      const errField = obj.error;
      if (errField && typeof errField === 'object') {
        const msg = (errField as { message?: unknown }).message;
        if (typeof msg === 'string' && msg.trim()) return msg.trim().slice(0, 180);
      } else if (typeof errField === 'string' && errField.trim()) {
        return errField.trim().slice(0, 180);
      }
      if (typeof obj.message === 'string' && obj.message.trim()) return obj.message.trim().slice(0, 180);
      if (typeof obj.detail === 'string' && obj.detail.trim()) return obj.detail.trim().slice(0, 180);
    }
  } catch {
    // not JSON — fall through to plain text
  }
  return text.replace(/\s+/g, ' ').slice(0, 180);
}

export class ByokCloudTtsAdapter implements TtsAdapter {
  readonly tier: TtsTierId = 'byok';
  readonly label = 'BYOK Cloud TTS';
  private static readonly CACHE_LIMIT = 16;
  private static readonly TIMEOUT_MS = 30_000;

  private audio: HTMLAudioElement | null = null;
  private url: string | null = null;
  private playbackAbort: (() => void) | null = null;
  private fetchController: AbortController | null = null;
  private speakToken = 0;
  private readonly stopSignal = new StopSignal();
  private cache = new Map<string, Blob>();
  private inFlight = new Map<string, Promise<Blob>>();

  constructor(
    private getConfig: () => ByokTtsConfig | undefined,
    private readonly audioCache: TtsAudioCache = defaultTtsAudioCache
  ) {}

  isSupported(): boolean {
    return Boolean(this.getConfig()?.apiKey?.trim());
  }

  async listVoices(): Promise<TtsVoiceOption[]> {
    return [
      { id: 'alloy', label: 'Alloy (BYOK)', tier: 'byok' },
      { id: 'nova', label: 'Nova (BYOK)', tier: 'byok' },
      { id: 'onyx', label: 'Onyx (BYOK)', tier: 'byok' },
    ];
  }

  private resolveConfig(voiceId?: string): ResolvedByokConfig {
    const cfg = this.getConfig();
    const apiKey = cfg?.apiKey?.trim() ?? '';
    if (!apiKey) {
      throw new Error('Add a Cloud TTS API key in Settings to use BYOK voiceovers.');
    }
    const endpoint = (cfg?.endpointUrl || 'https://api.openai.com/v1/audio/speech').trim();
    let parsed: URL;
    try {
      parsed = new URL(endpoint);
    } catch {
      throw new Error('BYOK TTS endpoint URL is invalid.');
    }
    const host = parsed.hostname.toLowerCase();
    const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1';
    if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLocal)) {
      throw new Error('BYOK TTS endpoint must use HTTPS (HTTP is only allowed for localhost).');
    }
    const model = (cfg?.model || 'tts-1').trim() || 'tts-1';
    const voice = (voiceId || cfg?.voice || 'onyx').trim() || 'onyx';
    return { apiKey, endpoint: parsed.toString(), model, voice };
  }

  private cacheGet(key: string): Blob | undefined {
    const blob = this.cache.get(key);
    if (!blob) return undefined;
    this.cache.delete(key);
    this.cache.set(key, blob);
    return blob;
  }

  private cachePut(key: string, blob: Blob): void {
    if (this.cache.has(key)) this.cache.delete(key);
    while (this.cache.size >= ByokCloudTtsAdapter.CACHE_LIMIT) {
      const oldest = this.cache.keys().next().value;
      if (oldest === undefined) break;
      this.cache.delete(oldest);
    }
    this.cache.set(key, blob);
  }

  private async requestAudio(cfg: ResolvedByokConfig, text: string, signal: AbortSignal): Promise<Blob> {
    const res = await fetch(cfg.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.model,
        voice: cfg.voice,
        input: text,
      }),
      signal,
    });
    if (!res.ok) {
      let detail = '';
      try {
        detail = extractProviderError(await res.text());
      } catch {
        // ignore body read failures
      }
      const cleanDetail = detail.replace(/[.\s]+$/, '');
      throw new Error(
        `BYOK TTS failed (${res.status})${cleanDetail ? `: ${cleanDetail}` : ''}. Check your key and endpoint.`
      );
    }
    const blob = await res.blob();
    if (blob.size === 0) throw new Error('BYOK TTS returned empty audio.');
    return blob;
  }

  private startFetch(
    key: string,
    scopeKey: string,
    cfg: ResolvedByokConfig,
    text: string,
    abortOnStop: boolean
  ): Promise<Blob> {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, ByokCloudTtsAdapter.TIMEOUT_MS);
    if (abortOnStop) this.fetchController = controller;

    const promise = this.requestAudio(cfg, text, controller.signal)
      .then(
        (blob) => {
          this.cachePut(key, blob);
          void blob
            .arrayBuffer()
            .then((buf) => this.audioCache.put('byok', scopeKey, text, buf, blob.type || 'audio/mpeg'))
            .catch(() => undefined);
          return blob;
        },
        (err: unknown) => {
          throw timedOut ? new Error('BYOK TTS request timed out.') : toError(err);
        }
      )
      .finally(() => {
        clearTimeout(timer);
        this.inFlight.delete(key);
        if (this.fetchController === controller) this.fetchController = null;
      });
    this.inFlight.set(key, promise);
    promise.catch(() => undefined);
    return promise;
  }

  /** Low-priority background fetch of one whole line (one request per text to avoid extra billing). */
  prefetch(text: string, voiceId?: string): void {
    const clean = text.trim();
    if (!clean) return;
    let cfg: ResolvedByokConfig;
    try {
      cfg = this.resolveConfig(voiceId);
    } catch {
      return;
    }
    const scopeKey = `${cfg.endpoint}|${cfg.model}|${cfg.voice}`;
    const key = `${scopeKey}|${clean}`;
    if (this.cacheGet(key)) return;
    if (this.inFlight.has(key)) return;
    void this.audioCache
      .get('byok', scopeKey, clean)
      .catch(() => null)
      .then((hit) => {
        if (hit && hit.data.byteLength > 0) {
          this.cachePut(key, new Blob([hit.data], { type: hit.mimeType || 'audio/mpeg' }));
          return;
        }
        if (this.cacheGet(key) || this.inFlight.has(key)) return;
        return this.startFetch(key, scopeKey, cfg, clean, false);
      })
      .catch(() => undefined);
  }

  protected playBlob(blob: Blob, rate: number, options?: TtsSpeakOptions): Promise<'ended' | 'error' | 'stopped'> {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.playbackRate = rate;
      let settled = false;
      const finish = (kind: 'ended' | 'error' | 'stopped') => {
        if (settled) return;
        settled = true;
        audio.onended = null;
        audio.onerror = null;
        if (this.playbackAbort === abort) this.playbackAbort = null;
        audio.pause();
        if (this.audio === audio) this.audio = null;
        if (this.url === url) this.url = null;
        URL.revokeObjectURL(url);
        resolve(kind);
      };
      const abort = () => finish('stopped');
      this.playbackAbort = abort;
      this.audio = audio;
      this.url = url;
      audio.onended = () => finish('ended');
      audio.onerror = () => finish('error');
      audio.play().then(
        () => {
          if (!settled) options?.onStart?.();
        },
        () => finish('error')
      );
    });
  }

  async speak(text: string, options?: TtsSpeakOptions): Promise<void> {
    this.stop();
    const token = ++this.speakToken;
    const clean = text.trim();
    if (!clean) return;
    const cfg = this.resolveConfig(options?.voiceId);
    const scopeKey = `${cfg.endpoint}|${cfg.model}|${cfg.voice}`;
    const key = `${scopeKey}|${clean}`;
    const rate = options?.rate ?? 1.0;

    let blob = this.cacheGet(key);
    if (!blob) {
      const persisted = await this.stopSignal.race(
        this.audioCache.get('byok', scopeKey, clean).catch(() => null)
      );
      if (persisted === STOPPED || token !== this.speakToken) return;
      if (persisted && persisted.data.byteLength > 0) {
        blob = new Blob([persisted.data], { type: persisted.mimeType || 'audio/mpeg' });
        this.cachePut(key, blob);
      }
    }
    if (!blob) {
      // Share an in-flight prefetch/speak request for the same line (avoids duplicate billing).
      const pending = this.inFlight.get(key) ?? this.startFetch(key, scopeKey, cfg, clean, true);
      try {
        const result = await this.stopSignal.race(pending);
        if (result === STOPPED || token !== this.speakToken) return;
        blob = result;
      } catch (err) {
        if (token !== this.speakToken) return;
        const error = toError(err);
        options?.onError?.(error);
        throw error;
      }
    }
    if (token !== this.speakToken) return;

    const kind = await this.playBlob(blob, rate, options);
    if (kind === 'ended') {
      if (token === this.speakToken) options?.onEnd?.();
    } else if (kind === 'error') {
      if (token === this.speakToken) options?.onError?.(new Error('Could not play BYOK cloud audio.'));
    }
  }

  stop(): void {
    this.speakToken++;
    this.stopSignal.signal();
    const controller = this.fetchController;
    this.fetchController = null;
    if (controller) {
      try {
        controller.abort();
      } catch {
        // ignore
      }
    }
    const abort = this.playbackAbort;
    this.playbackAbort = null;
    if (abort) abort();
    if (this.audio) {
      const audio = this.audio;
      this.audio = null;
      audio.pause();
    }
    if (this.url) {
      URL.revokeObjectURL(this.url);
      this.url = null;
    }
  }
}

export const osTts = new OsSpeechTtsAdapter();
export const kokoroTts = new KokoroLocalTtsAdapter();
export const piperTts = new PiperLocalTtsAdapter();

export function createTtsController(getByokConfig: () => ByokTtsConfig | undefined) {
  const byok = new ByokCloudTtsAdapter(getByokConfig);
  return {
    os: osTts,
    kokoro: kokoroTts,
    piper: piperTts,
    byok,
    getAdapter(tier: TtsTierId): TtsAdapter {
      if (tier === 'piper' && getPiperState().downloaded) return piperTts;
      if (tier === 'kokoro' && getKokoroState().downloaded) return kokoroTts;
      if (tier === 'byok' && byok.isSupported()) return byok;
      return osTts;
    },
    prefetch(tier: TtsTierId, text: string, voiceId?: string, maxChunks?: number) {
      if (tier === 'kokoro' && getKokoroState().downloaded) {
        kokoroTts.prefetch(text, voiceId, maxChunks);
      } else if (tier === 'piper' && getPiperState().downloaded) {
        piperTts.prefetch(text, voiceId, maxChunks);
      } else if (tier === 'byok' && byok.isSupported()) {
        byok.prefetch(text, voiceId);
      }
    },
    cancelPrefetch() {
      kokoroTts.cancelPendingPrefetch();
      piperTts.cancelPendingPrefetch();
    },
    stopAll() {
      osTts.stop();
      kokoroTts.stop();
      piperTts.stop();
      byok.stop();
    },
  };
}

export type CoachGender = 'male' | 'female';

const PIPER_GENDER_MAP: Record<string, CoachGender> = {
  'en_US-hfc_female-medium': 'female',
  'en_US-lessac-medium': 'female',
  'en_GB-alba-medium': 'female',
  'en_US-ryan-high': 'male',
  'en_GB-cori-high': 'female',
};

const BYOK_FEMALE_VOICES = new Set(['nova', 'shimmer', 'alloy', 'coral', 'sage']);
const BYOK_MALE_VOICES = new Set(['onyx', 'echo', 'fable', 'ash']);

const OS_FEMALE_PATTERN =
  /\b(samantha|victoria|karen|moira|tessa|fiona|veena|zoe|allison|ava|susan|zira|hazel|jenny|aria|natasha|libby|sonia|clara|sara|serena|kate|martha|nicky|emily|emma|olivia|mia|grace|chloe|anna|linda|helen|nancy|michelle|sarah|female|woman)\b/i;

const OS_MALE_PATTERN =
  /\b(alex|daniel|david|fred|oliver|rishi|thomas|aaron|arthur|gordon|lee|mark|george|ryan|guy|christopher|eric|andrew|brian|roger|steffan|liam|noah|james|william|henry|benjamin|lucas|jack|michael|john|robert|paul|male|man)\b/i;

export function inferOsVoiceGender(text: string): CoachGender | null {
  if (!text) return null;
  if (OS_FEMALE_PATTERN.test(text)) return 'female';
  if (OS_MALE_PATTERN.test(text)) return 'male';
  return null;
}

export interface CoachGenderPrefsInput {
  ttsTier: TtsTierId;
  ttsVoiceId?: string;
  ttsVoiceGender?: CoachGender;
  byokTts?: { apiKey?: string; voice?: string };
}

/**
 * Deterministically resolves the active coach portrait gender ('male' | 'female')
 * from the active voiceover settings across OS, Kokoro, Piper, and BYOK tiers.
 */
export function resolveCoachGender(
  prefs: CoachGenderPrefsInput,
  osVoices?: TtsVoiceOption[]
): CoachGender {
  if (prefs.ttsTier === 'kokoro') {
    const validId = KOKORO_VOICES.some((v) => v.id === prefs.ttsVoiceId)
      ? prefs.ttsVoiceId!
      : getKokoroState().voiceId || 'af_heart';
    const lower = validId.toLowerCase();
    if (/^[a-z]f_/.test(lower)) return 'female';
    if (/^[a-z]m_/.test(lower)) return 'male';
    return prefs.ttsVoiceGender ?? 'female';
  }

  if (prefs.ttsTier === 'piper') {
    const validId = PIPER_VOICES.some((v) => v.id === prefs.ttsVoiceId)
      ? prefs.ttsVoiceId!
      : getPiperState().voiceId || PIPER_VOICES[0]!.id;
    const mapped = PIPER_GENDER_MAP[validId];
    if (mapped) return mapped;
    const label = PIPER_VOICES.find((v) => v.id === validId)?.label ?? validId;
    if (/\bfemale\b/i.test(label) || /_female[-_]/i.test(validId)) return 'female';
    if (/\bmale\b/i.test(label) || /_male[-_]/i.test(validId)) return 'male';
    return prefs.ttsVoiceGender ?? 'female';
  }

  if (prefs.ttsTier === 'byok') {
    const id = (prefs.ttsVoiceId || prefs.byokTts?.voice || 'onyx').trim().toLowerCase();
    if (BYOK_FEMALE_VOICES.has(id)) return 'female';
    if (BYOK_MALE_VOICES.has(id)) return 'male';
    return prefs.ttsVoiceGender ?? 'male';
  }

  // OS tier: explicit gender override wins when chosen, otherwise infer from selected voice
  if (prefs.ttsVoiceGender) return prefs.ttsVoiceGender;

  let label = prefs.ttsVoiceId ?? '';
  if (osVoices && osVoices.length > 0) {
    const match = prefs.ttsVoiceId
      ? osVoices.find((v) => v.id === prefs.ttsVoiceId)
      : osVoices[0];
    if (match) label = `${match.id} ${match.label}`;
  } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    const voices = window.speechSynthesis.getVoices();
    const match = prefs.ttsVoiceId
      ? voices.find((v) => v.voiceURI === prefs.ttsVoiceId)
      : [...voices.filter((v) => v.lang.toLowerCase().startsWith('en'))].sort(
          (a, b) => scoreOsVoice(b) - scoreOsVoice(a)
        )[0];
    if (match) label = `${match.voiceURI} ${match.name}`;
  }

  return inferOsVoiceGender(label) ?? 'male';
}
