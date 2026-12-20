import { Hono } from 'hono';
import {
  chessComCallbackToGame,
  normalizeResult,
  parsePgnGame,
  parseTimeControl,
  type ChessComCallbackPayload,
  type GameSummary,
} from '@project-brilliant/chess-core';

const USER_AGENT = 'ProjectBrilliant/0.1 (AGPL-3.0; open-source chess review)';
const CACHE_TTL_MS = 5 * 60 * 1000;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry<unknown>>();

function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.value as T;
}

function isAllowedArchiveUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return (
      u.protocol === 'https:' &&
      u.hostname === 'api.chess.com' &&
      u.pathname.startsWith('/pub/player/')
    );
  } catch {
    return false;
  }
}

function setCached<T>(key: string, value: T, ttlMs = CACHE_TTL_MS): void {
  const now = Date.now();
  if (cache.size > 300) {
    for (const [k, v] of cache) {
      if (now > v.expiresAt) cache.delete(k);
    }
    if (cache.size > 300) {
      const firstKey = cache.keys().next().value;
      if (firstKey) cache.delete(firstKey);
    }
  }
  cache.set(key, { value, expiresAt: now + ttlMs });
}

async function politeFetch(url: string, accept = 'application/json'): Promise<Response> {
  return fetch(url, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: accept,
    },
    redirect: 'manual',
    signal: AbortSignal.timeout(12_000),
  });
}

function parseChessComUrl(rawUrl: string): { kind: 'live' | 'daily'; id: string } | null {
  const trimmed = rawUrl.trim();
  const direct = trimmed.match(/chess\.com\/(?:[a-z]{2}\/)?game\/(live|daily)\/(\d+)/i);
  if (direct?.[1] && direct?.[2]) {
    return { kind: direct[1].toLowerCase() as 'live' | 'daily', id: direct[2] };
  }
  const alt = trimmed.match(/chess\.com\/(?:[a-z]{2}\/)?(live|daily)\/game\/(\d+)/i);
  if (alt?.[1] && alt?.[2]) {
    return { kind: alt[1].toLowerCase() as 'live' | 'daily', id: alt[2] };
  }
  if (/^\d{7,}$/.test(trimmed)) {
    return { kind: 'live', id: trimmed };
  }
  return null;
}

function parseLichessGameId(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  const m = trimmed.match(/lichess\.org\/([a-zA-Z0-9]{8})(?:[a-zA-Z0-9]{4})?(?:[/?#]|$)/);
  if (m?.[1]) return m[1];
  if (/^[a-zA-Z0-9]{8}$/.test(trimmed)) return trimmed;
  return null;
}

interface ChessComArchiveGame {
  url?: string;
  pgn?: string;
  end_time?: number;
  time_control?: string;
  time_class?: string;
  white?: { username?: string; rating?: number; result?: string };
  black?: { username?: string; rating?: number; result?: string };
  eco?: string;
}

function resultFromChessComPlayers(game: ChessComArchiveGame): '1-0' | '0-1' | '1/2-1/2' | '*' {
  if (game.white?.result === 'win') return '1-0';
  if (game.black?.result === 'win') return '0-1';
  const draws = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient']);
  if (game.white?.result && draws.has(game.white.result)) return '1/2-1/2';
  return '*';
}

function openingFromUrlOrHeaders(ecoUrl?: string, pgn?: string): { eco?: string; openingName?: string } {
  const ecoMatch = pgn?.match(/\[ECO "([^"]+)"\]/);
  const eco = ecoMatch?.[1];
  if (ecoUrl) {
    const slug = ecoUrl.split('/').pop();
    if (slug) {
      let openingName: string;
      try {
        openingName = decodeURIComponent(slug).replace(/-/g, ' ');
      } catch {
        openingName = slug.replace(/-/g, ' ');
      }
      return { eco, openingName };
    }
  }
  return { eco };
}

function splitMultiPgn(text: string): string[] {
  return text
    .trim()
    .split(/\n{2,}(?=\[Event )/g)
    .map((block) => block.trim())
    .filter((block) => block.includes('[Event '));
}

export const importRoutes = new Hono();

importRoutes.post('/chesscom-url', async (c) => {
  let body: { url?: string };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON request body.' }, 400);
  }

  const rawUrl = typeof body?.url === 'string' ? body.url : '';
  const parsed = rawUrl ? parseChessComUrl(rawUrl) : null;
  if (!parsed) {
    return c.json(
      { error: 'Please paste a valid Chess.com live or daily game URL (for example https://www.chess.com/game/live/190011007216).' },
      400
    );
  }

  const cacheKey = `cc-game:${parsed.kind}:${parsed.id}`;
  const cached = getCached<{ game: unknown }>(cacheKey);
  if (cached) return c.json(cached);

  try {
    const callbackUrl = `https://www.chess.com/callback/${parsed.kind}/game/${parsed.id}`;
    const res = await politeFetch(callbackUrl);
    if (res.status === 429) {
      return c.json({ error: 'Rate limited by Chess.com. Please wait a moment and try again.' }, 429);
    }
    if (!res.ok) {
      return c.json(
        {
          error: `Chess.com returned HTTP ${res.status} for that game. Try the Username tab or paste the PGN directly.`,
        },
        res.status === 404 ? 404 : 502
      );
    }

    const payload = (await res.json()) as ChessComCallbackPayload;
    if (!payload?.game?.moveList) {
      return c.json(
        {
          error: 'No move list was returned for this game. It may still be in progress or private — try importing by Username or PGN.',
        },
        422
      );
    }

    const game = chessComCallbackToGame(
      payload,
      `https://www.chess.com/game/${parsed.kind}/${parsed.id}`
    );
    const out = { game };
    setCached(cacheKey, out);
    return c.json(out);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch Chess.com game.';
    return c.json(
      {
        error: `Could not import game from Chess.com (${message}). Try the Username browser or PGN paste as a fallback.`,
      },
      502
    );
  }
});

importRoutes.get('/chesscom-user/:username', async (c) => {
  const username = c.req.param('username').trim().toLowerCase();
  if (!/^[a-z0-9_-]{2,32}$/i.test(username)) {
    return c.json({ error: 'Enter a valid Chess.com username.' }, 400);
  }

  const cacheKey = `cc-user:${username}`;
  const cached = getCached<{ username: string; games: GameSummary[] }>(cacheKey);
  if (cached) return c.json(cached);

  try {
    const archivesRes = await politeFetch(`https://api.chess.com/pub/player/${encodeURIComponent(username)}/games/archives`);
    if (archivesRes.status === 404) {
      return c.json({ error: `Chess.com user "${username}" was not found.` }, 404);
    }
    if (!archivesRes.ok) {
      return c.json({ error: `Chess.com PubAPI returned HTTP ${archivesRes.status}.` }, 502);
    }

    const archiveData = (await archivesRes.json().catch(() => ({}))) as { archives?: unknown };
    const archives = Array.isArray(archiveData?.archives)
      ? archiveData.archives.filter((u): u is string => typeof u === 'string' && isAllowedArchiveUrl(u))
      : [];
    if (archives.length === 0) {
      return c.json({ username, games: [] });
    }

    const recentArchiveUrls = archives.slice(-2).reverse();
    const collected: ChessComArchiveGame[] = [];

    for (const url of recentArchiveUrls) {
      if (collected.length >= 40) break;
      const monthRes = await politeFetch(url);
      if (!monthRes.ok) continue;
      const monthData = (await monthRes.json().catch(() => ({}))) as { games?: ChessComArchiveGame[] };
      const games = Array.isArray(monthData?.games) ? monthData.games.slice().reverse() : [];
      collected.push(...games);
    }

    const summaries: GameSummary[] = [];
    for (const g of collected) {
      if (!g.pgn || !g.url) continue;
      const id = g.url.match(/(\d+)$/)?.[1] ?? g.url;
      const { eco, openingName } = openingFromUrlOrHeaders(g.eco, g.pgn);
      const tc = parseTimeControl(g.time_control);
      const dateMatch = g.pgn.match(/\[Date "([^"]+)"\]/);
      const termMatch = g.pgn.match(/\[Termination "([^"]+)"\]/);
      const pgnMovesSection = g.pgn.split(/\n\n/)[1] ?? '';
      const moveNums = pgnMovesSection.match(/\d+\./g);

      summaries.push({
        id,
        source: 'chesscom-pubapi',
        sourceUrl: g.url,
        white: {
          name: g.white?.username ?? 'White',
          rating: g.white?.rating,
          result: g.white?.result,
        },
        black: {
          name: g.black?.username ?? 'Black',
          rating: g.black?.rating,
          result: g.black?.result,
        },
        result: resultFromChessComPlayers(g),
        date: dateMatch?.[1],
        endTime: g.end_time,
        timeControl: tc,
        eco,
        openingName,
        moveCount: moveNums ? Math.ceil(moveNums.length / 2) : 0,
        pgn: g.pgn,
        termination: termMatch?.[1],
      });
      if (summaries.length >= 40) break;
    }

    const out = { username, games: summaries };
    setCached(cacheKey, out, 2 * 60 * 1000);
    return c.json(out);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Network error';
    return c.json({ error: `Failed to reach Chess.com PubAPI (${message}).` }, 502);
  }
});

importRoutes.post('/lichess-url', async (c) => {
  let body: { url?: string };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON request body.' }, 400);
  }

  const id = body?.url ? parseLichessGameId(body.url) : null;
  if (!id) {
    return c.json({ error: 'Please paste a valid Lichess game URL (for example https://lichess.org/abcdefgh).' }, 400);
  }

  const cacheKey = `lc-game:${id}`;
  const cached = getCached<{ game: unknown }>(cacheKey);
  if (cached) return c.json(cached);

  try {
    const res = await politeFetch(
      `https://lichess.org/game/export/${encodeURIComponent(id)}?clocks=true&evals=false`,
      'application/x-chess-pgn'
    );
    if (!res.ok) {
      return c.json(
        { error: `Lichess returned HTTP ${res.status} for game ${id}.` },
        res.status === 404 ? 404 : 502
      );
    }
    const pgn = await res.text();
    const game = parsePgnGame(pgn, {
      id,
      source: 'lichess',
      sourceUrl: `https://lichess.org/${id}`,
    });
    const out = { game };
    setCached(cacheKey, out);
    return c.json(out);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Network error';
    return c.json({ error: `Failed to import Lichess game (${message}).` }, 502);
  }
});

importRoutes.get('/lichess-user/:username', async (c) => {
  const username = c.req.param('username').trim();
  if (!/^[a-zA-Z0-9_-]{2,32}$/.test(username)) {
    return c.json({ error: 'Enter a valid Lichess username.' }, 400);
  }

  const cacheKey = `lc-user:${username.toLowerCase()}`;
  const cached = getCached<{ username: string; games: GameSummary[] }>(cacheKey);
  if (cached) return c.json(cached);

  try {
    const res = await politeFetch(
      `https://lichess.org/api/games/user/${encodeURIComponent(username)}?max=25&clocks=true&opening=true`,
      'application/x-chess-pgn'
    );
    if (res.status === 404) {
      return c.json({ error: `Lichess user "${username}" was not found.` }, 404);
    }
    if (!res.ok) {
      return c.json({ error: `Lichess API returned HTTP ${res.status}.` }, 502);
    }
    const text = await res.text();
    const blocks = splitMultiPgn(text);
    const summaries: GameSummary[] = [];

    for (const block of blocks) {
      try {
        const parsed = parsePgnGame(block, { source: 'lichess' });
        const id = parsed.headers['Site']?.split('/').pop() ?? parsed.id;
        summaries.push({
          id,
          source: 'lichess',
          sourceUrl: parsed.headers['Site'] ?? `https://lichess.org/${id}`,
          white: parsed.white,
          black: parsed.black,
          result: normalizeResult(parsed.result),
          date: parsed.date,
          timeControl: parsed.timeControl,
          eco: parsed.opening?.eco ?? parsed.headers['ECO'],
          openingName: parsed.opening?.name ?? parsed.headers['Opening'],
          moveCount: Math.ceil(parsed.moves.length / 2),
          pgn: block,
          termination: parsed.termination,
        });
      } catch {
        // Skip unsupported variant games cleanly
      }
    }

    const out = { username, games: summaries };
    setCached(cacheKey, out, 2 * 60 * 1000);
    return c.json(out);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Network error';
    return c.json({ error: `Failed to reach Lichess API (${message}).` }, 502);
  }
});
