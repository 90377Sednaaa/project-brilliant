import type { SoundPackId } from '@project-brilliant/chess-core';
import { loadCustomSoundPack, type StoredCustomSoundPack } from './storage';

export type SoundKey =
  | 'Move'
  | 'Capture'
  | 'Castle'
  | 'Promote'
  | 'Check'
  | 'Checkmate'
  | 'Victory'
  | 'Defeat'
  | 'Draw'
  | 'Confirmation'
  | 'LowTime';

export const ALL_SOUND_KEYS: SoundKey[] = [
  'Move',
  'Capture',
  'Castle',
  'Promote',
  'Check',
  'Checkmate',
  'Victory',
  'Defeat',
  'Draw',
  'Confirmation',
  'LowTime',
];

const FALLBACK_CHAIN: Partial<Record<SoundKey, SoundKey[]>> = {
  Castle: ['Move'],
  Promote: ['Move'],
  Check: ['Move'],
  Checkmate: ['Check', 'Move'],
  Victory: ['Checkmate', 'Confirmation', 'Move'],
  Defeat: ['Checkmate', 'Confirmation', 'Move'],
  Draw: ['Checkmate', 'Confirmation', 'Move'],
  Confirmation: ['Move'],
  LowTime: ['Move'],
};

/** Match an uploaded audio filename to a Project Brilliant sound cue key. */
export function matchSoundKeyFromFilename(fileName: string): SoundKey | null {
  const base = fileName.replace(/^.*[\\/]/, '');
  const stem = base.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!stem) return null;

  if (stem === 'moveself' || stem === 'moveopponent' || stem === 'move') return 'Move';
  if (stem === 'capture' || stem === 'take' || stem === 'takes') return 'Capture';
  if (stem === 'castle' || stem === 'castling') return 'Castle';
  if (stem === 'promote' || stem === 'promotion') return 'Promote';
  if (stem === 'checkmate' || stem === 'mate' || stem === 'gameend') return 'Checkmate';
  if (stem === 'movecheck' || stem === 'check') return 'Check';
  if (stem === 'victory' || stem === 'win') return 'Victory';
  if (stem === 'defeat' || stem === 'lose' || stem === 'loss') return 'Defeat';
  if (stem === 'draw' || stem === 'stalemate') return 'Draw';
  if (
    stem === 'confirmation' ||
    stem === 'notify' ||
    stem === 'genericnotify' ||
    stem === 'gamestart'
  ) {
    return 'Confirmation';
  }
  if (stem === 'lowtime' || stem === 'tenseconds' || stem === 'countdown0') return 'LowTime';
  return null;
}

/**
 * Plays verified real recorded AGPLv3+ chess audio files (plus optional user-imported
 * offline custom sound packs from IndexedDB) via Web Audio API.
 */
class RealAudioEngine {
  private ctx: AudioContext | null = null;
  private pack: SoundPackId = 'classic';
  private volume = 0.85;
  private buffers = new Map<string, AudioBuffer>();
  private loading = new Map<string, Promise<AudioBuffer | null>>();
  private customPackCache: StoredCustomSoundPack | null | undefined = undefined;
  private customPackPromise: Promise<StoredCustomSoundPack | null> | null = null;

  private scheduledPreloadPack: Exclude<SoundPackId, 'muted'> | null = null;

  setPack(pack: SoundPackId): void {
    this.pack = pack;
    if (pack !== 'muted' && typeof window !== 'undefined') {
      this.schedulePreloadPack(pack);
    }
  }

  private schedulePreloadPack(pack: Exclude<SoundPackId, 'muted'>): void {
    if (this.scheduledPreloadPack === pack) return;
    this.scheduledPreloadPack = pack;
    const run = () => {
      if (this.pack !== pack) return;
      this.preloadPack(pack);
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    };
    if (typeof w.requestIdleCallback === 'function') {
      w.requestIdleCallback(run, { timeout: 2000 });
    } else {
      window.setTimeout(run, 1200);
    }
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
  }

  getPack(): SoundPackId {
    return this.pack;
  }

  /** Clear decoded custom pack buffers and cached IndexedDB metadata after import/removal. */
  invalidateCustomPack(): void {
    this.customPackCache = undefined;
    this.customPackPromise = null;
    for (const k of [...this.buffers.keys()]) {
      if (k.startsWith('custom:')) this.buffers.delete(k);
    }
    for (const k of [...this.loading.keys()]) {
      if (k.startsWith('custom:')) this.loading.delete(k);
    }
  }

  private async getCustomPack(): Promise<StoredCustomSoundPack | null> {
    if (this.customPackCache !== undefined) return this.customPackCache;
    if (!this.customPackPromise) {
      this.customPackPromise = loadCustomSoundPack()
        .then((pack) => {
          this.customPackCache = pack;
          return pack;
        })
        .catch(() => {
          this.customPackCache = null;
          return null;
        })
        .finally(() => {
          this.customPackPromise = null;
        });
    }
    return this.customPackPromise;
  }

  private unlockRegistered = false;
  private visibilityRegistered = false;

  private ensureUnlockListener(): void {
    if (typeof window === 'undefined') return;
    if (!this.visibilityRegistered && typeof document !== 'undefined') {
      this.visibilityRegistered = true;
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return;
        const ctx = this.ctx;
        if (!ctx || ctx.state === 'closed') return;
        if (ctx.state !== 'running') {
          void ctx.resume().catch(() => {});
          this.unlockRegistered = false;
          this.ensureUnlockListener();
        }
      });
    }
    if (this.unlockRegistered) return;
    this.unlockRegistered = true;
    const unlock = () => {
      const ctx = this.ctx;
      if (ctx && ctx.state !== 'closed' && ctx.state !== 'running') {
        void ctx.resume().catch(() => {});
      }
      if (ctx?.state === 'running') {
        window.removeEventListener('pointerdown', unlock);
        window.removeEventListener('keydown', unlock);
        this.unlockRegistered = false;
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx || this.ctx.state === 'closed') {
      const Ctx = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx();
    }
    this.ensureUnlockListener();
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private async loadBuffer(pack: Exclude<SoundPackId, 'muted'>, key: SoundKey): Promise<AudioBuffer | null> {
    const cacheKey = `${pack}:${key}`;
    const existing = this.buffers.get(cacheKey);
    if (existing) return existing;

    const inflight = this.loading.get(cacheKey);
    if (inflight) return inflight;

    const task = (async () => {
      try {
        const ctx = this.getContext();
        if (!ctx) return null;

        if (pack === 'custom') {
          const custom = await this.getCustomPack();
          if (!custom || Object.keys(custom.cues).length === 0) {
            return this.loadBuffer('classic', key);
          }
          const candidates = [key, ...(FALLBACK_CHAIN[key] ?? [])];
          for (const candidate of candidates) {
            const cue = custom.cues[candidate];
            if (!cue) continue;
            const decoded = await ctx.decodeAudioData(cue.data.slice(0));
            this.buffers.set(cacheKey, decoded);
            return decoded;
          }
          return this.loadBuffer('classic', key);
        }

        const res = await fetch(`/sounds/${pack}/${key}.mp3`);
        if (!res.ok) {
          const fallbacks = FALLBACK_CHAIN[key] ?? [];
          for (const fb of fallbacks) {
            if (fb === key) continue;
            this.loading.delete(cacheKey);
            const fbBuf = await this.loadBuffer(pack, fb);
            if (fbBuf) {
              this.buffers.set(cacheKey, fbBuf);
              return fbBuf;
            }
          }
          return null;
        }
        const arrayBuf = await res.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arrayBuf);
        this.buffers.set(cacheKey, decoded);
        return decoded;
      } catch {
        return null;
      } finally {
        this.loading.delete(cacheKey);
      }
    })();

    this.loading.set(cacheKey, task);
    return task;
  }

  preloadPack(pack: Exclude<SoundPackId, 'muted'>): void {
    for (const key of ALL_SOUND_KEYS) {
      void this.loadBuffer(pack, key);
    }
  }

  async play(key: SoundKey, overridePack?: SoundPackId): Promise<void> {
    const activePack = overridePack ?? this.pack;
    if (activePack === 'muted' || this.volume <= 0) return;
    const ctx = this.getContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        return;
      }
    }
    if (ctx.state !== 'running') return;
    const buf = await this.loadBuffer(activePack, key);
    if (!buf) return;

    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    gain.gain.value = this.volume;
    source.buffer = buf;
    source.connect(gain);
    gain.connect(ctx.destination);
    source.onended = () => {
      try {
        source.disconnect();
        gain.disconnect();
      } catch {
        // ignore
      }
    };
    source.start(0);
  }

  playMove(move: {
    isCapture?: boolean;
    isCheck?: boolean;
    isCheckmate?: boolean;
    isCastle?: boolean;
    isPromotion?: boolean;
  }): void {
    if (move.isCheckmate) {
      void this.play('Checkmate');
    } else if (move.isCheck) {
      void this.play('Check');
    } else if (move.isCastle) {
      void this.play('Castle');
    } else if (move.isPromotion) {
      void this.play('Promote');
    } else if (move.isCapture) {
      void this.play('Capture');
    } else {
      void this.play('Move');
    }
  }
}

export const audioEngine = new RealAudioEngine();
