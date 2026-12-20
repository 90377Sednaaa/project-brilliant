import {
  getOfflineOpeningContinuations,
  type ExplorerDatabase,
  type ExplorerMoveStat,
  type ExplorerResponse,
  type ExplorerTopGame,
} from '@project-brilliant/chess-core';

export interface OpeningExplorerResult extends ExplorerResponse {
  source: ExplorerDatabase;
  fallbackNotice?: string;
}

const MAX_CACHE_ENTRIES = 150;
const explorerCache = new Map<string, ExplorerResponse>();

function fenCacheKey(database: ExplorerDatabase, fen: string): string {
  const fen4 = fen.trim().split(/\s+/).slice(0, 4).join(' ');
  return `${database}|${fen4}`;
}

function setCached(key: string, value: ExplorerResponse): void {
  if (explorerCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = explorerCache.keys().next().value;
    if (oldest !== undefined) explorerCache.delete(oldest);
  }
  explorerCache.set(key, value);
}

interface LichessExplorerRawMove {
  uci: string;
  san: string;
  white: number;
  draws: number;
  black: number;
  averageRating?: number;
  opening?: { eco: string; name: string };
}

interface LichessExplorerRawGame {
  id: string;
  white: { name: string; rating?: number };
  black: { name: string; rating?: number };
  winner?: 'white' | 'black' | null;
  year?: number;
  month?: string;
}

interface LichessExplorerRawResponse {
  white?: number;
  draws?: number;
  black?: number;
  opening?: { eco: string; name: string } | null;
  moves?: LichessExplorerRawMove[];
  topGames?: LichessExplorerRawGame[];
}

function buildOfflineResult(
  sanMoves: readonly string[],
  fen: string,
  fallbackNotice?: string
): OpeningExplorerResult {
  const offline = getOfflineOpeningContinuations(sanMoves, fen);
  return {
    source: 'eco',
    white: 0,
    draws: 0,
    black: 0,
    opening: offline.opening ? { eco: offline.opening.eco, name: offline.opening.name } : null,
    moves: offline.moves,
    topGames: [],
    fallbackNotice,
  };
}

/**
 * Fetches live Masters or Lichess community opening statistics with caching and
 * automatic fallback to the offline CC0 ECO trie when offline or rate-limited.
 */
export async function fetchOpeningExplorer(
  fen: string,
  sanMoves: readonly string[],
  database: ExplorerDatabase,
  signal?: AbortSignal
): Promise<OpeningExplorerResult> {
  if (database === 'eco') {
    return buildOfflineResult(sanMoves, fen);
  }

  const key = fenCacheKey(database, fen);
  const cached = explorerCache.get(key);
  if (cached) {
    return { ...cached, source: database };
  }

  const encodedFen = encodeURIComponent(fen);
  const url =
    database === 'masters'
      ? `https://explorer.lichess.ovh/masters?fen=${encodedFen}&topGames=6&moves=12`
      : `https://explorer.lichess.ovh/lichess?variant=standard&speeds=blitz,rapid,classical&ratings=1600,1800,2000,2200,2500&fen=${encodedFen}&topGames=4&moves=12`;

  const timeoutCtrl = new AbortController();
  const timeoutId = window.setTimeout(() => timeoutCtrl.abort(), 8000);
  const onParentAbort = () => timeoutCtrl.abort();
  signal?.addEventListener('abort', onParentAbort, { once: true });

  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: timeoutCtrl.signal,
    });
    if (!res.ok) {
      return buildOfflineResult(
        sanMoves,
        fen,
        `Live ${database === 'masters' ? 'Masters' : 'Lichess'} database unavailable (${res.status}) — showing offline ECO book.`
      );
    }
    const raw = (await res.json()) as LichessExplorerRawResponse;
    const moves: ExplorerMoveStat[] = (raw.moves ?? []).map((m) => ({
      uci: m.uci,
      san: m.san,
      white: m.white ?? 0,
      draws: m.draws ?? 0,
      black: m.black ?? 0,
      total: (m.white ?? 0) + (m.draws ?? 0) + (m.black ?? 0),
      averageRating: m.averageRating,
      opening: m.opening,
    }));
    const topGames: ExplorerTopGame[] = (raw.topGames ?? []).map((g) => ({
      id: g.id,
      white: { name: g.white?.name ?? 'Unknown', rating: g.white?.rating },
      black: { name: g.black?.name ?? 'Unknown', rating: g.black?.rating },
      winner: g.winner ?? null,
      year: g.year,
      month: g.month,
    }));
    const parsed: ExplorerResponse = {
      white: raw.white ?? 0,
      draws: raw.draws ?? 0,
      black: raw.black ?? 0,
      opening: raw.opening ?? null,
      moves,
      topGames,
    };
    setCached(key, parsed);
    return { ...parsed, source: database };
  } catch (err) {
    if (signal?.aborted) {
      throw err;
    }
    return buildOfflineResult(
      sanMoves,
      fen,
      'Offline or network timeout — showing built-in ECO opening book.'
    );
  } finally {
    window.clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onParentAbort);
  }
}
