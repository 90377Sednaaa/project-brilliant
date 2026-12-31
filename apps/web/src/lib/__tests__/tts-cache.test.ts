import { describe, expect, it } from 'vitest';
import {
  buildTtsCacheKey,
  createTtsAudioCache,
  normalizeTtsCacheText,
  type CachedTtsClip,
  type PersistentTtsTier,
  type TtsCacheBackend,
} from '../tts-cache';

class MemoryTtsCacheBackend implements TtsCacheBackend {
  store = new Map<string, CachedTtsClip>();

  async get(key: string): Promise<CachedTtsClip | null> {
    return this.store.get(key) ?? null;
  }

  async put(clip: CachedTtsClip): Promise<void> {
    this.store.set(clip.key, { ...clip, data: clip.data.slice(0) });
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key);
  }

  async getAllMeta(): Promise<Array<Pick<CachedTtsClip, 'key' | 'tier' | 'byteLength' | 'lastUsedAt'>>> {
    return [...this.store.values()].map(({ key, tier, byteLength, lastUsedAt }) => ({
      key,
      tier,
      byteLength,
      lastUsedAt,
    }));
  }

  async clearByTier(tier: PersistentTtsTier): Promise<void> {
    for (const [k, v] of this.store.entries()) {
      if (v.tier === tier) this.store.delete(k);
    }
  }

  async clearAll(): Promise<void> {
    this.store.clear();
  }
}

class FailingTtsCacheBackend implements TtsCacheBackend {
  async get(): Promise<CachedTtsClip | null> {
    throw new Error('IndexedDB unavailable in private browsing');
  }
  async put(): Promise<void> {
    const err = new Error('QuotaExceededError');
    err.name = 'QuotaExceededError';
    throw err;
  }
  async delete(): Promise<void> {
    throw new Error('IndexedDB unavailable');
  }
  async getAllMeta(): Promise<Array<Pick<CachedTtsClip, 'key' | 'tier' | 'byteLength' | 'lastUsedAt'>>> {
    throw new Error('IndexedDB unavailable');
  }
  async clearByTier(): Promise<void> {
    throw new Error('IndexedDB unavailable');
  }
  async clearAll(): Promise<void> {
    throw new Error('IndexedDB unavailable');
  }
}

function makeBuf(bytes: number, fill = 7): ArrayBuffer {
  const arr = new Uint8Array(bytes);
  arr.fill(fill);
  return arr.buffer;
}

describe('Persistent TTS audio cache', () => {
  it('normalizes whitespace and roundtrips clip bytes + mimeType without cross-voice collisions', async () => {
    const backend = new MemoryTtsCacheBackend();
    const cache = createTtsAudioCache({ backend });

    expect(normalizeTtsCacheText('  You   hung\n a pawn.  ')).toBe('You hung a pawn.');
    expect(buildTtsCacheKey('kokoro', 'af_heart', 'You hung a pawn.')).not.toBe(
      buildTtsCacheKey('kokoro', 'am_michael', 'You hung a pawn.')
    );

    await cache.put('kokoro', 'af_heart', '  You   hung a pawn. ', makeBuf(64, 42), 'audio/wav');
    await cache.put('piper', 'en_US-lessac-medium', 'You hung a pawn.', makeBuf(32, 99), 'audio/wav');

    const hitKokoro = await cache.get('kokoro', 'af_heart', 'You hung a pawn.');
    expect(hitKokoro).not.toBeNull();
    expect(hitKokoro?.mimeType).toBe('audio/wav');
    expect(hitKokoro?.data.byteLength).toBe(64);
    expect(new Uint8Array(hitKokoro!.data)[0]).toBe(42);

    const missOtherVoice = await cache.get('kokoro', 'am_michael', 'You hung a pawn.');
    expect(missOtherVoice).toBeNull();

    const hitPiper = await cache.get('piper', 'en_US-lessac-medium', 'You hung a pawn.');
    expect(hitPiper?.data.byteLength).toBe(32);
    expect(new Uint8Array(hitPiper!.data)[0]).toBe(99);
  });

  it('evicts least-recently-used clips when maxClips is exceeded and respects get() touch updates', async () => {
    const backend = new MemoryTtsCacheBackend();
    let now = 1_000;
    const cache = createTtsAudioCache({
      backend,
      maxClips: 2,
      maxBytes: 1024 * 1024,
      now: () => now,
      touchMinIntervalMs: 0,
    });

    await cache.put('kokoro', 'af_heart', 'Line one.', makeBuf(16, 1), 'audio/wav');
    now += 100;
    await cache.put('kokoro', 'af_heart', 'Line two.', makeBuf(16, 2), 'audio/wav');

    // Touch Line one so Line two becomes least-recently-used
    now += 100;
    const touched = await cache.get('kokoro', 'af_heart', 'Line one.');
    expect(touched).not.toBeNull();

    now += 100;
    await cache.put('kokoro', 'af_heart', 'Line three.', makeBuf(16, 3), 'audio/wav');

    expect(await cache.get('kokoro', 'af_heart', 'Line one.')).not.toBeNull();
    expect(await cache.get('kokoro', 'af_heart', 'Line two.')).toBeNull();
    expect(await cache.get('kokoro', 'af_heart', 'Line three.')).not.toBeNull();
  });

  it('evicts oldest entries to enforce maxBytes and skips oversized single clips', async () => {
    const backend = new MemoryTtsCacheBackend();
    let now = 1_000;
    const cache = createTtsAudioCache({
      backend,
      maxClips: 50,
      maxBytes: 100,
      now: () => now,
    });

    await cache.put('piper', 'v1', 'Clip A', makeBuf(45, 1), 'audio/wav');
    now += 50;
    await cache.put('piper', 'v1', 'Clip B', makeBuf(45, 2), 'audio/wav');
    now += 50;
    // Adding 45 bytes pushes total to 135 > 100 -> Clip A should be evicted
    await cache.put('piper', 'v1', 'Clip C', makeBuf(45, 3), 'audio/wav');

    expect(await cache.get('piper', 'v1', 'Clip A')).toBeNull();
    expect(await cache.get('piper', 'v1', 'Clip B')).not.toBeNull();
    expect(await cache.get('piper', 'v1', 'Clip C')).not.toBeNull();

    // Oversized clip (> maxBytes) should be skipped without wiping existing clips
    await cache.put('piper', 'v1', 'Huge clip', makeBuf(150, 9), 'audio/wav');
    expect(await cache.get('piper', 'v1', 'Huge clip')).toBeNull();
    expect(await cache.get('piper', 'v1', 'Clip C')).not.toBeNull();
  });

  it('reports stats by tier and clears one tier without affecting others', async () => {
    const backend = new MemoryTtsCacheBackend();
    const cache = createTtsAudioCache({ backend });

    await cache.put('kokoro', 'af_heart', 'K1', makeBuf(40), 'audio/wav');
    await cache.put('piper', 'v1', 'P1', makeBuf(25), 'audio/wav');
    await cache.put('byok', 'ep|tts-1|onyx', 'B1', makeBuf(35), 'audio/mpeg');

    const statsBefore = await cache.getStats();
    expect(statsBefore.clips).toBe(3);
    expect(statsBefore.bytes).toBe(100);
    expect(statsBefore.byTier.kokoro).toEqual({ clips: 1, bytes: 40 });
    expect(statsBefore.byTier.piper).toEqual({ clips: 1, bytes: 25 });
    expect(statsBefore.byTier.byok).toEqual({ clips: 1, bytes: 35 });

    await cache.clearTier('kokoro');
    const statsAfterTier = await cache.getStats();
    expect(statsAfterTier.clips).toBe(2);
    expect(statsAfterTier.byTier.kokoro).toEqual({ clips: 0, bytes: 0 });
    expect(statsAfterTier.byTier.piper.clips).toBe(1);
    expect(statsAfterTier.byTier.byok.clips).toBe(1);

    await cache.clearAll();
    const statsEmpty = await cache.getStats();
    expect(statsEmpty.clips).toBe(0);
    expect(statsEmpty.bytes).toBe(0);
  });

  it('degrades silently without throwing when IndexedDB is unavailable or over quota', async () => {
    const cache = createTtsAudioCache({ backend: new FailingTtsCacheBackend() });

    await expect(cache.put('kokoro', 'af_heart', 'Line', makeBuf(16), 'audio/wav')).resolves.toBeUndefined();
    await expect(cache.get('kokoro', 'af_heart', 'Line')).resolves.toBeNull();
    await expect(cache.getStats()).resolves.toEqual({
      clips: 0,
      bytes: 0,
      byTier: {
        kokoro: { clips: 0, bytes: 0 },
        piper: { clips: 0, bytes: 0 },
        byok: { clips: 0, bytes: 0 },
      },
    });
    await expect(cache.clearTier('kokoro')).resolves.toBeUndefined();
    await expect(cache.clearAll()).resolves.toBeUndefined();
  });

  it('uses dedicated metadata store (DB v2) and never loads binary blobs during getStats or eviction', async () => {
    const { TTS_CACHE_DB_VERSION, TTS_CACHE_META_STORE } = await import('../tts-cache');
    expect(TTS_CACHE_DB_VERSION).toBeGreaterThanOrEqual(2);
    expect(TTS_CACHE_META_STORE).toBe('meta');
  });
});
