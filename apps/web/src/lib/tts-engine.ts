import type { TtsAdapter, TtsSpeakOptions, TtsTierId, TtsVoiceOption } from '@project-brilliant/chess-core';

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

      // Chrome/Edge stall long utterances after ~15s unless nudged.
      this.keepAliveTimer = setInterval(() => {
        if (typeof window !== 'undefined' && window.speechSynthesis.speaking) {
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

interface KokoroWorkerReply {
  type: 'progress' | 'init-done' | 'result' | 'error';
  id: number;
  status?: string;
  progress?: number;
  message?: string;
  buffer?: ArrayBuffer;
}

interface KokoroPendingRequest {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  onProgress?: (percent: number, status: string) => void;
}

/**
 * Worker source for kokoro-js. The int8 model runs on the WASM backend (WebGPU + q8
 * produces garbled audio), and onnxruntime-web WASM inference is synchronous, so it
 * must live off the main thread or every sentence freezes the whole UI.
 */
const KOKORO_WORKER_SOURCE = [
  "let modPromise = null;",
  "let ttsPromise = null;",
  "self.onmessage = async (ev) => {",
  "  const msg = ev.data || {};",
  "  try {",
  "    if (!modPromise) modPromise = import('https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/+esm');",
  "    const mod = await modPromise;",
  "    if (msg.type === 'init') {",
  "      if (!ttsPromise) {",
  "        ttsPromise = mod.KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', {",
  "          dtype: 'q8',",
  "          device: 'wasm',",
  "          progress_callback: (info) => {",
  "            self.postMessage({ type: 'progress', id: msg.id, status: info && info.status, progress: info && info.progress });",
  "          },",
  "        });",
  "      }",
  "      await ttsPromise;",
  "      self.postMessage({ type: 'init-done', id: msg.id });",
  "      return;",
  "    }",
  "    if (msg.type === 'generate') {",
  "      const tts = await ttsPromise;",
  "      if (!tts) throw new Error('Kokoro model is not loaded yet.');",
  "      const audioOut = await tts.generate(msg.text, { voice: msg.voice });",
  "      const blob = audioOut.toBlob();",
  "      const buffer = await blob.arrayBuffer();",
  "      self.postMessage({ type: 'result', id: msg.id, buffer }, [buffer]);",
  "      return;",
  "    }",
  "  } catch (err) {",
  "    if (msg.type === 'init') ttsPromise = null;",
  "    self.postMessage({ type: 'error', id: msg.id, message: err && err.message ? err.message : String(err) });",
  "  }",
  "};",
].join('\n');

/**
 * Strictly opt-in local neural TTS using Kokoro-82M (Apache-2.0) via kokoro-js.
 * Zero bytes are fetched until the user explicitly clicks "Download Natural Voice".
 */
class KokoroLocalTtsAdapter implements TtsAdapter {
  readonly tier: TtsTierId = 'kokoro';
  readonly label = 'Kokoro-82M Neural Voice (Opt-In ~80 MB)';
  private worker: Worker | null = null;
  private workerUrl: string | null = null;
  private readyPromise: Promise<void> | null = null;
  private requestSeq = 0;
  private pending = new Map<number, KokoroPendingRequest>();
  private currentAudio: HTMLAudioElement | null = null;
  private currentUrl: string | null = null;
  private speakToken = 0;
  private pendingAbort: (() => void) | null = null;
  private audioCache = new Map<string, Blob>();
  private prefetchInFlight = new Set<string>();
  private static readonly AUDIO_CACHE_LIMIT = 16;

  prefetch(text: string, voiceId?: string): void {
    const clean = text.trim();
    if (!clean) return;
    const state = getKokoroState();
    if (!state.downloaded) return;
    const voice = KOKORO_VOICES.some((v) => v.id === voiceId) ? voiceId! : state.voiceId || 'af_heart';
    const cacheKey = `${voice}|${clean}`;
    if (this.audioCache.has(cacheKey) || this.prefetchInFlight.has(cacheKey)) return;
    this.prefetchInFlight.add(cacheKey);
    void this.request<ArrayBuffer>({ type: 'generate', text: clean, voice })
      .then((buffer) => {
        const blob = new Blob([buffer], { type: 'audio/wav' });
        if (this.audioCache.size >= KokoroLocalTtsAdapter.AUDIO_CACHE_LIMIT) {
          const oldest = this.audioCache.keys().next().value;
          if (oldest !== undefined) this.audioCache.delete(oldest);
        }
        this.audioCache.set(cacheKey, blob);
      })
      .catch(() => undefined)
      .finally(() => {
        this.prefetchInFlight.delete(cacheKey);
      });
  }

  isSupported(): boolean {
    return typeof window !== 'undefined' && typeof WebAssembly !== 'undefined' && typeof Worker !== 'undefined';
  }

  async listVoices(): Promise<TtsVoiceOption[]> {
    const state = getKokoroState();
    return KOKORO_VOICES.map((v) => ({ ...v, isDownloaded: state.downloaded }));
  }

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const url = URL.createObjectURL(new Blob([KOKORO_WORKER_SOURCE], { type: 'text/javascript' }));
    this.workerUrl = url;
    const worker = new Worker(url, { type: 'module' });
    worker.onmessage = (ev: MessageEvent<KokoroWorkerReply>) => {
      const msg = ev.data;
      const req = this.pending.get(msg.id);
      if (!req) return;
      if (msg.type === 'progress') {
        const pct = typeof msg.progress === 'number' ? Math.min(99, Math.round(msg.progress)) : 50;
        req.onProgress?.(pct, msg.status || 'Downloading voice model...');
        return;
      }
      this.pending.delete(msg.id);
      if (msg.type === 'error') {
        req.reject(new Error(msg.message || 'Kokoro voice engine failed.'));
      } else if (msg.type === 'init-done') {
        req.resolve(undefined);
      } else if (msg.type === 'result') {
        req.resolve(msg.buffer);
      }
    };
    worker.onerror = (ev) => {
      const err = new Error(ev.message || 'Kokoro voice worker crashed.');
      for (const req of this.pending.values()) req.reject(err);
      this.pending.clear();
      this.readyPromise = null;
      try {
        worker.terminate();
      } catch {
        // ignore
      }
      if (this.worker === worker) this.worker = null;
      if (this.workerUrl) {
        URL.revokeObjectURL(this.workerUrl);
        this.workerUrl = null;
      }
    };
    this.worker = worker;
    return worker;
  }

  private request<T>(message: Record<string, unknown>, onProgress?: (percent: number, status: string) => void): Promise<T> {
    const worker = this.ensureWorker();
    const id = ++this.requestSeq;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
        onProgress,
      });
      worker.postMessage({ ...message, id });
    });
  }

  private terminateWorker(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    if (this.workerUrl) {
      URL.revokeObjectURL(this.workerUrl);
      this.workerUrl = null;
    }
    for (const req of this.pending.values()) req.reject(new Error('Kokoro voice worker stopped.'));
    this.pending.clear();
    this.readyPromise = null;
  }

  async downloadAndInit(onProgress?: (percent: number, status: string) => void): Promise<void> {
    onProgress?.(5, 'Loading Kokoro neural runtime...');
    if (!this.readyPromise) {
      onProgress?.(12, 'Fetching quantized Kokoro-82M model (WASM)...');
      this.readyPromise = this.request<void>({ type: 'init' }, (pct, status) => {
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

    saveKokoroState({
      downloaded: true,
      voiceId: getKokoroState().voiceId,
      sizeLabel: '~80 MB',
      downloadedAt: new Date().toISOString(),
    });
    onProgress?.(100, 'Natural voice ready offline!');
  }

  /** Loads the model in the background (off the main thread) so the first request is faster. */
  warmup(): void {
    if (!getKokoroState().downloaded) return;
    if (this.worker && this.readyPromise) return;
    void this.downloadAndInit().catch(() => undefined);
  }

  async clearCachedModel(): Promise<void> {
    this.stop();
    this.terminateWorker();
    this.audioCache.clear();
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

  async speak(text: string, options?: TtsSpeakOptions): Promise<void> {
    this.stop();
    const token = ++this.speakToken;
    if (!this.worker || !this.readyPromise) {
      if (!getKokoroState().downloaded) {
        throw new Error('Download the optional Kokoro-82M voice in Settings first.');
      }
      await this.downloadAndInit();
      if (token !== this.speakToken) return;
    }
    const requestedVoice = options?.voiceId;
    const voice = KOKORO_VOICES.some((v) => v.id === requestedVoice)
      ? requestedVoice!
      : getKokoroState().voiceId || 'af_heart';
    const cacheKey = `${voice}|${text}`;
    let blob = this.audioCache.get(cacheKey);
    if (!blob) {
      const buffer = await this.request<ArrayBuffer>({ type: 'generate', text, voice });
      // A newer speak()/stop() superseded this request while the model was generating.
      if (token !== this.speakToken) return;
      blob = new Blob([buffer], { type: 'audio/wav' });
      if (this.audioCache.size >= KokoroLocalTtsAdapter.AUDIO_CACHE_LIMIT) {
        const oldest = this.audioCache.keys().next().value;
        if (oldest !== undefined) this.audioCache.delete(oldest);
      }
      this.audioCache.set(cacheKey, blob);
    }
    const url = URL.createObjectURL(blob);

    const audio = new Audio(url);
    audio.playbackRate = options?.rate ?? 1.0;
    this.currentUrl = url;
    this.currentAudio = audio;
    options?.onStart?.();

    await new Promise<void>((resolve) => {
      let settled = false;
      const finish = (kind: 'end' | 'error' | 'abort', err?: Error) => {
        if (settled) return;
        settled = true;
        if (this.pendingAbort === abort) this.pendingAbort = null;
        if (this.currentAudio === audio) {
          this.cleanupAudio();
        } else {
          URL.revokeObjectURL(url);
        }
        if (kind === 'end') options?.onEnd?.();
        else if (kind === 'error') {
          options?.onError?.(err ?? new Error('Could not play generated neural audio.'));
        }
        resolve();
      };
      const abort = () => finish('abort');
      this.pendingAbort = abort;
      audio.onended = () => finish('end');
      audio.onerror = () => finish('error');
      audio.play().catch((err) => {
        finish('error', err instanceof Error ? err : new Error('Audio playback blocked.'));
      });
    });
  }

  private cleanupAudio(): void {
    if (this.currentUrl) {
      URL.revokeObjectURL(this.currentUrl);
      this.currentUrl = null;
    }
    this.currentAudio = null;
  }

  stop(): void {
    this.speakToken++;
    if (this.currentAudio) {
      this.currentAudio.pause();
      this.currentAudio.currentTime = 0;
    }
    this.cleanupAudio();
    // Resolve any in-flight speak() promise so callers never hang on a stopped clip.
    const abort = this.pendingAbort;
    this.pendingAbort = null;
    abort?.();
  }
}

interface PiperWorkerReply {
  type: 'progress' | 'downloaded' | 'result' | 'flushed' | 'error';
  id: number;
  loaded?: number;
  total?: number;
  message?: string;
  buffer?: ArrayBuffer;
}

/**
 * Worker source for Piper (VITS) via @diffusionstudio/vits-web. Runs in the same
 * off-main-thread pattern as Kokoro: voices are fetched from Hugging Face into OPFS,
 * phonemized with espeak-ng WASM and inferred with onnxruntime-web.
 */
const PIPER_WORKER_SOURCE = [
  "let ttsPromise = null;",
  "async function getTts() {",
  "  if (!ttsPromise) ttsPromise = import('https://cdn.jsdelivr.net/npm/@diffusionstudio/vits-web@1.0.3/+esm');",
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
class PiperLocalTtsAdapter implements TtsAdapter {
  readonly tier: TtsTierId = 'piper';
  readonly label = 'Piper Fast Local Voice (Opt-In ~63 MB)';
  private worker: Worker | null = null;
  private workerUrl: string | null = null;
  private requestSeq = 0;
  private pending = new Map<number, KokoroPendingRequest>();
  private currentAudio: HTMLAudioElement | null = null;
  private currentUrl: string | null = null;
  private speakToken = 0;
  private pendingAbort: (() => void) | null = null;
  private audioCache = new Map<string, Blob>();
  private prefetchInFlight = new Set<string>();
  private static readonly AUDIO_CACHE_LIMIT = 16;

  prefetch(text: string, voiceId?: string): void {
    const clean = text.trim();
    if (!clean) return;
    const state = getPiperState();
    if (state.voices.length === 0) return;
    const voice =
      voiceId && state.voices.includes(voiceId)
        ? voiceId
        : state.voices.includes(state.voiceId)
          ? state.voiceId
          : state.voices[0]!;
    const cacheKey = `${voice}|${clean}`;
    if (this.audioCache.has(cacheKey) || this.prefetchInFlight.has(cacheKey)) return;
    this.prefetchInFlight.add(cacheKey);
    void this.request<ArrayBuffer>({ type: 'predict', text: clean, voiceId: voice })
      .then((buffer) => {
        const blob = new Blob([buffer], { type: 'audio/wav' });
        if (this.audioCache.size >= PiperLocalTtsAdapter.AUDIO_CACHE_LIMIT) {
          const oldest = this.audioCache.keys().next().value;
          if (oldest !== undefined) this.audioCache.delete(oldest);
        }
        this.audioCache.set(cacheKey, blob);
      })
      .catch(() => undefined)
      .finally(() => {
        this.prefetchInFlight.delete(cacheKey);
      });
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

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const url = URL.createObjectURL(new Blob([PIPER_WORKER_SOURCE], { type: 'text/javascript' }));
    this.workerUrl = url;
    const worker = new Worker(url, { type: 'module' });
    worker.onmessage = (ev: MessageEvent<PiperWorkerReply>) => {
      const msg = ev.data;
      const req = this.pending.get(msg.id);
      if (!req) return;
      if (msg.type === 'progress') {
        const pct = msg.total && msg.total > 0 ? Math.min(99, Math.round((msg.loaded ?? 0) * 100 / msg.total)) : 50;
        req.onProgress?.(pct, 'Downloading Piper voice...');
        return;
      }
      this.pending.delete(msg.id);
      if (msg.type === 'error') {
        req.reject(new Error(msg.message || 'Piper voice engine failed.'));
      } else if (msg.type === 'downloaded' || msg.type === 'flushed') {
        req.resolve(undefined);
      } else if (msg.type === 'result') {
        req.resolve(msg.buffer);
      }
    };
    worker.onerror = (ev) => {
      const err = new Error(ev.message || 'Piper voice worker crashed.');
      for (const req of this.pending.values()) req.reject(err);
      this.pending.clear();
    };
    this.worker = worker;
    return worker;
  }

  private request<T>(message: Record<string, unknown>, onProgress?: (percent: number, status: string) => void): Promise<T> {
    const worker = this.ensureWorker();
    const id = ++this.requestSeq;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
        onProgress,
      });
      worker.postMessage({ ...message, id });
    });
  }

  private terminateWorker(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    if (this.workerUrl) {
      URL.revokeObjectURL(this.workerUrl);
      this.workerUrl = null;
    }
    for (const req of this.pending.values()) req.reject(new Error('Piper voice worker stopped.'));
    this.pending.clear();
  }

  async downloadVoice(voiceId: string, onProgress?: (percent: number) => void): Promise<void> {
    const voice = PIPER_VOICES.find((v) => v.id === voiceId) ?? PIPER_VOICES[0]!;
    onProgress?.(1);
    await this.request<void>({ type: 'download', voiceId: voice.id }, (pct) => onProgress?.(pct));
    const state = getPiperState();
    const voices = state.voices.includes(voice.id) ? state.voices : [...state.voices, voice.id];
    savePiperState({ downloaded: true, voiceId: voice.id, voices });
    onProgress?.(100);
  }

  async clearCachedModel(): Promise<void> {
    this.stop();
    this.audioCache.clear();
    try {
      await this.request<void>({ type: 'flush' });
    } catch {
      // ignore — OPFS cleanup is best-effort
    }
    this.terminateWorker();
    savePiperState({ downloaded: false, voiceId: PIPER_VOICES[0]!.id, voices: [] });
  }

  async speak(text: string, options?: TtsSpeakOptions): Promise<void> {
    this.stop();
    const token = ++this.speakToken;
    const state = getPiperState();
    if (state.voices.length === 0) {
      throw new Error('Download the optional Piper voice in Settings first.');
    }
    const requested = options?.voiceId;
    const voice =
      requested && state.voices.includes(requested)
        ? requested
        : state.voices.includes(state.voiceId)
          ? state.voiceId
          : state.voices[0]!;

    const cacheKey = `${voice}|${text}`;
    let blob = this.audioCache.get(cacheKey);
    if (!blob) {
      const buffer = await this.request<ArrayBuffer>({ type: 'predict', text, voiceId: voice });
      if (token !== this.speakToken) return;
      blob = new Blob([buffer], { type: 'audio/wav' });
      if (this.audioCache.size >= PiperLocalTtsAdapter.AUDIO_CACHE_LIMIT) {
        const oldest = this.audioCache.keys().next().value;
        if (oldest !== undefined) this.audioCache.delete(oldest);
      }
      this.audioCache.set(cacheKey, blob);
    }
    const url = URL.createObjectURL(blob);

    const audio = new Audio(url);
    audio.playbackRate = options?.rate ?? 1.0;
    this.currentUrl = url;
    this.currentAudio = audio;
    options?.onStart?.();

    await new Promise<void>((resolve) => {
      let settled = false;
      const finish = (kind: 'end' | 'error' | 'abort', err?: Error) => {
        if (settled) return;
        settled = true;
        if (this.pendingAbort === abort) this.pendingAbort = null;
        if (this.currentAudio === audio) {
          this.cleanupAudio();
        } else {
          URL.revokeObjectURL(url);
        }
        if (kind === 'end') options?.onEnd?.();
        else if (kind === 'error') {
          options?.onError?.(err ?? new Error('Could not play generated Piper audio.'));
        }
        resolve();
      };
      const abort = () => finish('abort');
      this.pendingAbort = abort;
      audio.onended = () => finish('end');
      audio.onerror = () => finish('error');
      audio.play().catch((err) => {
        finish('error', err instanceof Error ? err : new Error('Audio playback blocked.'));
      });
    });
  }

  private cleanupAudio(): void {
    if (this.currentUrl) {
      URL.revokeObjectURL(this.currentUrl);
      this.currentUrl = null;
    }
    this.currentAudio = null;
  }

  stop(): void {
    this.speakToken++;
    if (this.currentAudio) {
      this.currentAudio.pause();
      this.currentAudio.currentTime = 0;
    }
    this.cleanupAudio();
    const abort = this.pendingAbort;
    this.pendingAbort = null;
    abort?.();
  }
}

export interface ByokTtsConfig {
  apiKey: string;
  endpointUrl?: string;
  model?: string;
  voice?: string;
}

class ByokCloudTtsAdapter implements TtsAdapter {
  readonly tier: TtsTierId = 'byok';
  readonly label = 'BYOK Cloud TTS';
  private audio: HTMLAudioElement | null = null;
  private url: string | null = null;

  constructor(private getConfig: () => ByokTtsConfig | undefined) {}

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

  async speak(text: string, options?: TtsSpeakOptions): Promise<void> {
    this.stop();
    const cfg = this.getConfig();
    if (!cfg?.apiKey?.trim()) {
      throw new Error('Add a Cloud TTS API key in Settings to use BYOK voiceovers.');
    }
    const endpoint = cfg.endpointUrl || 'https://api.openai.com/v1/audio/speech';
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey.trim()}`,
      },
      body: JSON.stringify({
        model: cfg.model || 'tts-1',
        voice: options?.voiceId || cfg.voice || 'onyx',
        input: text,
      }),
    });
    if (!res.ok) {
      throw new Error(`BYOK TTS failed (${res.status}). Check your key and endpoint.`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    this.url = url;
    const audio = new Audio(url);
    audio.playbackRate = options?.rate ?? 1.0;
    this.audio = audio;
    options?.onStart?.();

    await new Promise<void>((resolve) => {
      audio.onended = () => {
        this.stop();
        options?.onEnd?.();
        resolve();
      };
      audio.onerror = () => {
        this.stop();
        resolve();
      };
      audio.play().catch(() => {
        this.stop();
        resolve();
      });
    });
  }

  stop(): void {
    if (this.audio) {
      this.audio.pause();
      this.audio = null;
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
    prefetch(tier: TtsTierId, text: string, voiceId?: string) {
      if (tier === 'kokoro' && getKokoroState().downloaded) {
        kokoroTts.prefetch(text, voiceId);
      } else if (tier === 'piper' && getPiperState().downloaded) {
        piperTts.prefetch(text, voiceId);
      }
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
