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
  fallbackKind?: 'auth' | 'offline';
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

async function fetchExplorerEndpoint(
  url: string,
  signal: AbortSignal,
  bearerToken?: string
): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  const cleanToken = bearerToken?.trim();
  if (cleanToken) headers['Authorization'] = `Bearer ${cleanToken}`;
  return fetch(url, { headers, signal });
}

function parseExplorerRaw(raw: LichessExplorerRawResponse): ExplorerResponse {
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
  return {
    white: raw.white ?? 0,
    draws: raw.draws ?? 0,
    black: raw.black ?? 0,
    opening: raw.opening ?? null,
    moves,
    topGames,
  };
}

/**
 * Fetches live Masters or Lichess community opening statistics with caching and
 * automatic fallback to live Masters (on Lichess 401) or the offline CC0 ECO trie.
 */
export async function fetchOpeningExplorer(
  fen: string,
  sanMoves: readonly string[],
  database: ExplorerDatabase,
  signal?: AbortSignal,
  lichessToken?: string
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
  const mastersUrl = `https://explorer.lichess.ovh/masters?fen=${encodedFen}&topGames=6&moves=12`;
  const url =
    database === 'masters'
      ? mastersUrl
      : `https://explorer.lichess.ovh/lichess?variant=standard&speeds=blitz,rapid,classical&ratings=1600,1800,2000,2200,2500&fen=${encodedFen}&topGames=4&moves=12`;

  const timeoutCtrl = new AbortController();
  const timeoutId = window.setTimeout(() => timeoutCtrl.abort(), 8000);
  const onParentAbort = () => timeoutCtrl.abort();
  signal?.addEventListener('abort', onParentAbort, { once: true });

  try {
    const res = await fetchExplorerEndpoint(
      url,
      timeoutCtrl.signal,
      database === 'lichess' ? lichessToken : undefined
    );

    if (res.status === 401 && database === 'lichess') {
      // Lichess now requires auth for /lichess while /masters remains public & free.
      // Automatically serve live Masters stats instead of degrading to an empty offline table.
      const mastersKey = fenCacheKey('masters', fen);
      const cachedMasters = explorerCache.get(mastersKey);
      if (cachedMasters) {
        return {
          ...cachedMasters,
          source: 'masters',
          fallbackKind: 'auth',
          fallbackNotice: 'Lichess community requires a token — showing Masters.',
        };
      }
      const mastersRes = await fetchExplorerEndpoint(mastersUrl, timeoutCtrl.signal);
      if (mastersRes.ok) {
        const parsedMasters = parseExplorerRaw((await mastersRes.json()) as LichessExplorerRawResponse);
        setCached(mastersKey, parsedMasters);
        return {
          ...parsedMasters,
          source: 'masters',
          fallbackKind: 'auth',
          fallbackNotice: 'Lichess community requires a token — showing Masters.',
        };
      }
      return {
        ...buildOfflineResult(
          sanMoves,
          fen,
          'Lichess community requires a token — showing offline ECO book.'
        ),
        fallbackKind: 'auth',
      };
    }

    if (!res.ok) {
      return {
        ...buildOfflineResult(
          sanMoves,
          fen,
          `Live ${database === 'masters' ? 'Masters' : 'Lichess'} database unavailable — showing offline ECO book.`
        ),
        fallbackKind: 'offline',
      };
    }

    const raw = (await res.json()) as LichessExplorerRawResponse;
    const parsed = parseExplorerRaw(raw);
    setCached(key, parsed);
    return { ...parsed, source: database };
  } catch (err) {
    if (signal?.aborted) {
      throw err;
    }
    return {
      ...buildOfflineResult(
        sanMoves,
        fen,
        'Offline or timed out — showing built-in ECO opening book.'
      ),
      fallbackKind: 'offline',
    };
  } finally {
    window.clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onParentAbort);
  }
}
