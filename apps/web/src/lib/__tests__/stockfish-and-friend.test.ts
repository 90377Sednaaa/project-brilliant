import { describe, expect, it } from 'vitest';
import {
  STOCKFISH_VARIANT_META,
  getRecommendedReviewWorkerCount,
} from '../stockfish-engine';
import { buildRoomShareUrl, normalizeRoomCode } from '../friend-room';

describe('Stockfish variant metadata, worker scaling, and Play a Friend URLs', () => {
  it('exposes both Stockfish 19 Lite and Stockfish 19 Full metadata', () => {
    expect(STOCKFISH_VARIANT_META.lite.label).toContain('Lite');
    expect(STOCKFISH_VARIANT_META.full.label).toContain('Full');
    expect(STOCKFISH_VARIANT_META.full.sizeLabel).toContain('99');
  });

  it('bounds full-variant workers conservatively while scaling lite workers safely', () => {
    // Multi-threaded full uses 1 multi-threaded worker to avoid duplicating 99 MB WASM
    expect(getRecommendedReviewWorkerCount(true, 'full')).toBe(1);
    // Node/SSR fallback without navigator returns at least 1
    expect(getRecommendedReviewWorkerCount(false, 'lite')).toBeGreaterThanOrEqual(1);
  });

  it('normalizes raw room codes and full invite URLs cleanly', () => {
    expect(normalizeRoomCode('br7k2p')).toBe('BR7K2P');
    expect(normalizeRoomCode('https://project-brilliant-chess.web.app/#play?room=ab12cd')).toBe('AB12CD');
    expect(normalizeRoomCode('https://example.com/?room=xy98zq#play')).toBe('XY98ZQ');
    expect(buildRoomShareUrl('br7k2p')).toContain('#play?room=BR7K2P');
  });
});
