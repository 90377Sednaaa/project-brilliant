import { describe, expect, it, vi } from 'vitest';
import {
  createTtsAudioCache,
  type CachedTtsClip,
  type PersistentTtsTier,
  type TtsAudioCache,
  type TtsCacheBackend,
} from '../tts-cache';
import { ByokCloudTtsAdapter, ChunkedWorkerTtsAdapter } from '../tts-engine';
import type { TtsTierId, TtsVoiceOption } from '@project-brilliant/chess-core';

class MemoryBackend implements TtsCacheBackend {
  store = new Map<string, CachedTtsClip>();
  async get(key: string) {
    return this.store.get(key) ?? null;
  }
  async put(clip: CachedTtsClip) {
    this.store.set(clip.key, { ...clip, data: clip.data.slice(0) });
  }
  async delete(key: string) {
    this.store.delete(key);
  }
  async getAllMeta() {
    return [...this.store.values()].map(({ key, tier, byteLength, lastUsedAt }) => ({
      key,
      tier,
      byteLength,
      lastUsedAt,
    }));
  }
  async clearByTier(tier: PersistentTtsTier) {
    for (const [k, v] of this.store.entries()) {
      if (v.tier === tier) this.store.delete(k);
    }
  }
  async clearAll() {
    this.store.clear();
  }
}

class FailingBackend implements TtsCacheBackend {
  async get(): Promise<CachedTtsClip | null> {
    throw new Error('IDB unavailable');
  }
  async put(): Promise<void> {
    throw new Error('QuotaExceededError');
  }
  async delete(): Promise<void> {
    throw new Error('IDB unavailable');
  }
  async getAllMeta() {
    return [];
  }
  async clearByTier(): Promise<void> {}
  async clearAll(): Promise<void> {}
}

function makeWav(fill = 11): ArrayBuffer {
  const bytes = new Uint8Array(64);
  bytes.fill(fill);
  return bytes.buffer;
}

class TestLocalAdapter extends ChunkedWorkerTtsAdapter {
  readonly tier: TtsTierId = 'kokoro';
  readonly label = 'Test Kokoro';
  ensureReadyCalls = 0;
  synthCalls: Array<{ text: string; voice: string }> = [];
  playedChunks: ArrayBuffer[] = [];
  detachOnDecode = false;

  constructor(cache: TtsAudioCache) {
    super(cache);
  }

  protected getWorkerSource(): string {
    return '';
  }
  protected isModelAvailable(): boolean {
    return true;
  }
  protected notReadyMessage(): string {
    return 'Not ready';
  }
  protected resolveVoice(voiceId?: string): string {
    return voiceId || 'af_heart';
  }
  protected buildSynthMessage(text: string, voice: string): Record<string, unknown> {
    return { type: 'generate', text, voice };
  }
  protected async ensureReady(): Promise<void> {
    this.ensureReadyCalls += 1;
  }
  protected onWorkerReset(): void {}
  isSupported(): boolean {
    return true;
  }
  async listVoices(): Promise<TtsVoiceOption[]> {
    return [];
  }

  protected override async rawRequest<T>(message: Record<string, unknown>): Promise<T> {
    this.synthCalls.push({ text: String(message.text), voice: String(message.voice) });
    return makeWav(77) as unknown as T;
  }

  protected override async playChunk(
    entry: { wav: ArrayBuffer; decoded?: AudioBuffer },
    _rate: number,
    onStart?: () => void
  ): Promise<'ended' | 'error' | 'stopped'> {
    if (this.detachOnDecode && entry.wav.byteLength > 0) {
      // Simulate Web Audio decodeAudioData detaching a transferred ArrayBuffer
      structuredClone(entry.wav, { transfer: [entry.wav] });
    }
    this.playedChunks.push(entry.wav);
    onStart?.();
    return 'ended';
  }

  public clearRamForTest(): void {
    this.clearChunkCache();
  }
}

describe('Cache-first TTS engine integration', () => {
  it('plays directly from persistent cache without calling ensureReady or worker synthesis', async () => {
    const backend = new MemoryBackend();
    const cache = createTtsAudioCache({ backend });
    const line = 'You hung a pawn here, giving your opponent a free target.';
    await cache.put('kokoro', 'af_heart', line, makeWav(33), 'audio/wav');

    const adapter = new TestLocalAdapter(cache);
    const onStart = vi.fn();
    const onEnd = vi.fn();

    await adapter.speak(line, { voiceId: 'af_heart', onStart, onEnd });

    expect(adapter.ensureReadyCalls).toBe(0);
    expect(adapter.synthCalls).toHaveLength(0);
    expect(adapter.playedChunks).toHaveLength(1);
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('synthesizes and persists on first play, then replays from persistent cache after RAM clear', async () => {
    const backend = new MemoryBackend();
    const cache = createTtsAudioCache({ backend });
    const line = 'You missed a forced checkmate right there!';

    const adapter = new TestLocalAdapter(cache);
    await adapter.speak(line, { voiceId: 'af_heart' });
    expect(adapter.ensureReadyCalls).toBe(1);
    expect(adapter.synthCalls).toHaveLength(1);

    // Allow fire-and-forget cache write microtasks to flush
    await new Promise((r) => setTimeout(r, 15));

    // Simulate page reload by clearing RAM cache
    adapter.clearRamForTest();
    await adapter.speak(line, { voiceId: 'af_heart' });

    expect(adapter.ensureReadyCalls).toBe(1);
    expect(adapter.synthCalls).toHaveLength(1);
    expect(adapter.playedChunks).toHaveLength(2);
  });

  it('preserves full persisted bytes even when playback/decode detaches the live ArrayBuffer', async () => {
    const backend = new MemoryBackend();
    const cache = createTtsAudioCache({ backend });
    const line = 'Careful, you just left your queen hanging!';

    const adapter = new TestLocalAdapter(cache);
    adapter.detachOnDecode = true;
    await adapter.speak(line, { voiceId: 'af_heart' });
    await new Promise((r) => setTimeout(r, 15));

    const persisted = await cache.get('kokoro', 'af_heart', line);
    expect(persisted).not.toBeNull();
    expect(persisted!.data.byteLength).toBe(64);
    expect(new Uint8Array(persisted!.data)[0]).toBe(77);
  });

  it('prefetch promotes persisted clips into RAM without queuing worker synthesis', async () => {
    const backend = new MemoryBackend();
    const cache = createTtsAudioCache({ backend });
    const line = 'Good castling move, tucking your king into safety.';
    await cache.put('kokoro', 'af_heart', line, makeWav(55), 'audio/wav');

    const adapter = new TestLocalAdapter(cache);
    adapter.prefetch(line, 'af_heart', 2);
    await new Promise((r) => setTimeout(r, 15));

    expect(adapter.ensureReadyCalls).toBe(0);
    expect(adapter.synthCalls).toHaveLength(0);
  });

  it('still synthesizes and plays cleanly when persistent cache throws', async () => {
    const cache = createTtsAudioCache({ backend: new FailingBackend() });
    const adapter = new TestLocalAdapter(cache);
    const onEnd = vi.fn();

    await expect(
      adapter.speak('You hung a pawn.', { voiceId: 'af_heart', onEnd })
    ).resolves.toBeUndefined();

    expect(adapter.synthCalls).toHaveLength(1);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('does not spuriously fail when speak -> stop -> speak hits the same pending disk lookup', async () => {
    let resolveLookup!: (val: CachedTtsClip | null) => void;
    const delayedBackend: TtsCacheBackend = {
      get: () =>
        new Promise<CachedTtsClip | null>((res) => {
          resolveLookup = res;
        }),
      put: async () => undefined,
      delete: async () => undefined,
      getAllMeta: async () => [],
      clearByTier: async () => undefined,
      clearAll: async () => undefined,
    };
    const cache = createTtsAudioCache({ backend: delayedBackend });
    const adapter = new TestLocalAdapter(cache);
    const line = 'You hung a pawn here, giving your opponent a free target.';
    const onError = vi.fn();
    const onEnd = vi.fn();

    // First speak starts pending disk lookup, then stop cancels it, then second speak reuses it
    const p1 = adapter.speak(line, { voiceId: 'af_heart' });
    adapter.stop();
    const p2 = adapter.speak(line, { voiceId: 'af_heart', onError, onEnd });

    // Resolve disk lookup as a miss
    resolveLookup(null);
    await Promise.all([p1, p2]);

    expect(onError).not.toHaveBeenCalled();
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(adapter.synthCalls).toHaveLength(1);
  });

  it('serves BYOK Cloud TTS from persistent cache across adapter instances with zero repeat fetches', async () => {
    const backend = new MemoryBackend();
    const cache = createTtsAudioCache({ backend });
    const line = 'You missed a winning capture on that turn.';

    const fetchMock = vi.fn(async () => new Response(makeWav(88), { status: 200, headers: { 'Content-Type': 'audio/mpeg' } }));
    const origFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    class TestByokAdapter extends ByokCloudTtsAdapter {
      playedBlobs: Blob[] = [];
      protected override async playBlob(
        blob: Blob,
        _rate: number,
        options?: { onStart?: () => void }
      ): Promise<'ended' | 'error' | 'stopped'> {
        this.playedBlobs.push(blob);
        options?.onStart?.();
        return 'ended';
      }
    }

    try {
      const cfg = {
        apiKey: 'sk-test-key',
        endpointUrl: 'https://api.openai.com/v1/audio/speech',
        model: 'tts-1',
        voice: 'onyx',
      };
      const a1 = new TestByokAdapter(() => cfg, cache);
      await a1.speak(line);
      await new Promise((r) => setTimeout(r, 15));
      expect(fetchMock).toHaveBeenCalledTimes(1);

      // Fresh instance simulates reload (empty RAM cache)
      const a2 = new TestByokAdapter(() => cfg, cache);
      await a2.speak(line);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(a2.playedBlobs).toHaveLength(1);
      expect(a2.playedBlobs[0]!.size).toBe(64);
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
