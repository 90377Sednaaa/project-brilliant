/**
 * Persistent IndexedDB audio cache for synthesized TTS clips (Kokoro, Piper, BYOK).
 *
 * Keeps predetermined coach voice lines and repeated phrases cached across games
 * and reloads with bounded LRU eviction so neural models only synthesize each
 * line once per voice. All operations degrade silently when IndexedDB is unavailable
 * or over quota so speech playback is never blocked.
 */

export type PersistentTtsTier = 'kokoro' | 'piper' | 'byok';

export interface CachedTtsClip {
  key: string;
  tier: PersistentTtsTier;
  voiceId: string;
  mimeType: string;
  data: ArrayBuffer;
  byteLength: number;
  createdAt: number;
  lastUsedAt: number;
}

export interface CachedTtsClipMeta {
  key: string;
  tier: PersistentTtsTier;
  byteLength: number;
  lastUsedAt: number;
}

export interface TtsCacheHit {
  data: ArrayBuffer;
  mimeType: string;
}

export interface TtsCacheStats {
  clips: number;
  bytes: number;
  byTier: Record<PersistentTtsTier, { clips: number; bytes: number }>;
}

export interface TtsCacheBackend {
  get(key: string): Promise<CachedTtsClip | null>;
  put(clip: CachedTtsClip): Promise<void>;
  delete(key: string): Promise<void>;
  getAllMeta(): Promise<CachedTtsClipMeta[]>;
  clearByTier(tier: PersistentTtsTier): Promise<void>;
  clearAll(): Promise<void>;
}

export interface TtsAudioCache {
  get(tier: PersistentTtsTier, voiceId: string, text: string): Promise<TtsCacheHit | null>;
  put(
    tier: PersistentTtsTier,
    voiceId: string,
    text: string,
    data: ArrayBuffer,
    mimeType: string
  ): Promise<void>;
  getStats(): Promise<TtsCacheStats>;
  clearTier(tier: PersistentTtsTier): Promise<void>;
  clearAll(): Promise<void>;
}

export const TTS_CACHE_DB_NAME = 'project-brilliant-tts-cache';
export const TTS_CACHE_DB_VERSION = 1;
export const TTS_CACHE_STORE = 'clips';
export const TTS_CACHE_MAX_BYTES = 60 * 1024 * 1024; // 60 MB
export const TTS_CACHE_MAX_CLIPS = 450;
const DEFAULT_TOUCH_INTERVAL_MS = 60_000;

export function normalizeTtsCacheText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

export function buildTtsCacheKey(
  tier: PersistentTtsTier,
  voiceId: string,
  text: string
): string {
  return `${tier}|${voiceId}|${normalizeTtsCacheText(text)}`;
}

function emptyStats(): TtsCacheStats {
  return {
    clips: 0,
    bytes: 0,
    byTier: {
      kokoro: { clips: 0, bytes: 0 },
      piper: { clips: 0, bytes: 0 },
      byok: { clips: 0, bytes: 0 },
    },
  };
}

class IndexedDbTtsCacheBackend implements TtsCacheBackend {
  private openDb(): Promise<IDBDatabase> {
    if (typeof indexedDB === 'undefined') {
      return Promise.reject(new Error('IndexedDB unavailable'));
    }
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(TTS_CACHE_DB_NAME, TTS_CACHE_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(TTS_CACHE_STORE)) {
          const store = db.createObjectStore(TTS_CACHE_STORE, { keyPath: 'key' });
          store.createIndex('by_lastUsedAt', 'lastUsedAt', { unique: false });
          store.createIndex('by_tier', 'tier', { unique: false });
        }
      };
      req.onblocked = () => reject(new Error('TTS cache IndexedDB upgrade blocked'));
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => db.close();
        resolve(db);
      };
      req.onerror = () => reject(req.error ?? new Error('TTS cache IndexedDB open failed'));
    });
  }

  async get(key: string): Promise<CachedTtsClip | null> {
    const db = await this.openDb();
    try {
      return await new Promise<CachedTtsClip | null>((resolve, reject) => {
        const tx = db.transaction(TTS_CACHE_STORE, 'readonly');
        const req = tx.objectStore(TTS_CACHE_STORE).get(key);
        req.onsuccess = () => resolve((req.result as CachedTtsClip | undefined) ?? null);
        req.onerror = () => reject(req.error);
      });
    } finally {
      db.close();
    }
  }

  async put(clip: CachedTtsClip): Promise<void> {
    const db = await this.openDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(TTS_CACHE_STORE, 'readwrite');
        tx.objectStore(TTS_CACHE_STORE).put(clip);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  }

  async delete(key: string): Promise<void> {
    const db = await this.openDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(TTS_CACHE_STORE, 'readwrite');
        tx.objectStore(TTS_CACHE_STORE).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  }

  async getAllMeta(): Promise<CachedTtsClipMeta[]> {
    const db = await this.openDb();
    try {
      return await new Promise<CachedTtsClipMeta[]>((resolve, reject) => {
        const tx = db.transaction(TTS_CACHE_STORE, 'readonly');
        const store = tx.objectStore(TTS_CACHE_STORE);
        const out: CachedTtsClipMeta[] = [];
        const req = store.openCursor();
        req.onsuccess = () => {
          const cursor = req.result;
          if (!cursor) {
            resolve(out);
            return;
          }
          const val = cursor.value as Partial<CachedTtsClip> | undefined;
          if (val?.key && val.tier) {
            out.push({
              key: val.key,
              tier: val.tier,
              byteLength: typeof val.byteLength === 'number' ? val.byteLength : val.data?.byteLength ?? 0,
              lastUsedAt: typeof val.lastUsedAt === 'number' ? val.lastUsedAt : 0,
            });
          }
          cursor.continue();
        };
        req.onerror = () => reject(req.error);
      });
    } finally {
      db.close();
    }
  }

  async clearByTier(tier: PersistentTtsTier): Promise<void> {
    const db = await this.openDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(TTS_CACHE_STORE, 'readwrite');
        const store = tx.objectStore(TTS_CACHE_STORE);
        const req = store.openCursor();
        req.onsuccess = () => {
          const cursor = req.result;
          if (!cursor) return;
          const val = cursor.value as Partial<CachedTtsClip> | undefined;
          if (val?.tier === tier) cursor.delete();
          cursor.continue();
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  }

  async clearAll(): Promise<void> {
    const db = await this.openDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(TTS_CACHE_STORE, 'readwrite');
        tx.objectStore(TTS_CACHE_STORE).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  }
}

export interface CreateTtsAudioCacheOptions {
  backend?: TtsCacheBackend;
  maxBytes?: number;
  maxClips?: number;
  now?: () => number;
  touchMinIntervalMs?: number;
}

export function createTtsAudioCache(options: CreateTtsAudioCacheOptions = {}): TtsAudioCache {
  const backend = options.backend ?? new IndexedDbTtsCacheBackend();
  const maxBytes = options.maxBytes ?? TTS_CACHE_MAX_BYTES;
  const maxClips = options.maxClips ?? TTS_CACHE_MAX_CLIPS;
  const now = options.now ?? (() => Date.now());
  const touchMinIntervalMs = options.touchMinIntervalMs ?? DEFAULT_TOUCH_INTERVAL_MS;

  return {
    async get(tier, voiceId, text) {
      const clean = normalizeTtsCacheText(text);
      if (!clean) return null;
      const key = buildTtsCacheKey(tier, voiceId, clean);
      try {
        const record = await backend.get(key);
        if (!record || !record.data || record.data.byteLength === 0) return null;
        const ts = now();
        if (ts - record.lastUsedAt >= touchMinIntervalMs) {
          void backend.put({ ...record, lastUsedAt: ts }).catch(() => undefined);
        }
        return {
          data: record.data.slice(0),
          mimeType: record.mimeType || 'audio/wav',
        };
      } catch {
        return null;
      }
    },

    async put(tier, voiceId, text, data, mimeType) {
      const clean = normalizeTtsCacheText(text);
      if (!clean || !data || data.byteLength === 0) return;
      const byteLength = data.byteLength;
      if (byteLength > maxBytes) return;

      const key = buildTtsCacheKey(tier, voiceId, clean);
      const ts = now();
      try {
        const meta = await backend.getAllMeta();
        const others = meta.filter((m) => m.key !== key);
        let totalBytes = others.reduce((sum, m) => sum + m.byteLength, 0);
        let count = others.length;

        if (totalBytes + byteLength > maxBytes || count + 1 > maxClips) {
          others.sort((a, b) => a.lastUsedAt - b.lastUsedAt);
          for (const candidate of others) {
            if (totalBytes + byteLength <= maxBytes && count + 1 <= maxClips) break;
            await backend.delete(candidate.key);
            totalBytes -= candidate.byteLength;
            count -= 1;
          }
        }

        await backend.put({
          key,
          tier,
          voiceId,
          mimeType: mimeType || 'audio/wav',
          data: data.slice(0),
          byteLength,
          createdAt: ts,
          lastUsedAt: ts,
        });
      } catch {
        // Silent fallback on quota/private-mode errors
      }
    },

    async getStats() {
      try {
        const meta = await backend.getAllMeta();
        const stats = emptyStats();
        for (const item of meta) {
          stats.clips += 1;
          stats.bytes += item.byteLength;
          if (item.tier in stats.byTier) {
            stats.byTier[item.tier].clips += 1;
            stats.byTier[item.tier].bytes += item.byteLength;
          }
        }
        return stats;
      } catch {
        return emptyStats();
      }
    },

    async clearTier(tier) {
      try {
        await backend.clearByTier(tier);
      } catch {
        // ignore
      }
    },

    async clearAll() {
      try {
        await backend.clearAll();
      } catch {
        // ignore
      }
    },
  };
}

export const defaultTtsAudioCache = createTtsAudioCache();

export function getCachedTtsClip(
  tier: PersistentTtsTier,
  voiceId: string,
  text: string
): Promise<TtsCacheHit | null> {
  return defaultTtsAudioCache.get(tier, voiceId, text);
}

export function putCachedTtsClip(
  tier: PersistentTtsTier,
  voiceId: string,
  text: string,
  data: ArrayBuffer,
  mimeType: string
): Promise<void> {
  return defaultTtsAudioCache.put(tier, voiceId, text, data, mimeType);
}

export function getTtsCacheStats(): Promise<TtsCacheStats> {
  return defaultTtsAudioCache.getStats();
}

export function clearTtsCacheForTier(tier: PersistentTtsTier): Promise<void> {
  return defaultTtsAudioCache.clearTier(tier);
}

export function clearAllTtsCache(): Promise<void> {
  return defaultTtsAudioCache.clearAll();
}
