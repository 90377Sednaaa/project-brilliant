import { Capacitor, CapacitorHttp } from '@capacitor/core';
import {
  chessComCallbackToGame,
  normalizeResult,
  parsePgnGame,
  parseTimeControl,
  type ChessComCallbackPayload,
  type GameSummary,
  type ImportedGame,
} from '@project-brilliant/chess-core';

/**
 * Client-side game importer for Chess.com and Lichess.
 *
 * In the native Android/iOS app, requests go through Capacitor's native HTTP plugin
 * (CapacitorHttp) so third-party APIs can be called without browser CORS restrictions.
 * In a regular web browser, `fetch` is used; the optional import proxy (apps/api) is
 * only used as a fallback for the Chess.com callback endpoint, which sends no CORS
 * headers. Set NEXT_PUBLIC_API_URL to point the fallback at a deployed proxy.
 */

const USER_AGENT = 'ProjectBrilliant/0.1 (AGPL-3.0; open-source chess review)';
const REQUEST_TIMEOUT_MS = 20_000;
const CONFIGURED_API_URL =
  (typeof process !== 'undefined' && (process.env.NEXT_PUBLIC_API_URL || '').trim()) || '';

/**
 * Resolve the import proxy base URL.
 * - Use NEXT_PUBLIC_API_URL when configured (required for deployed web builds).
 * - Fall back to http://localhost:4000 only while developing on localhost.
 * - Never point a production HTTPS page at localhost (browsers block loopback /
 *   mixed-content requests and it would silently break Chess.com URL import).
 */
function resolveImportProxyBase(): string | null {
  if (CONFIGURED_API_URL) return CONFIGURED_API_URL.replace(/\/+$/, '');
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1') return 'http://localhost:4000';
  }
  return null;
}

interface HttpTextResponse {
  status: number;
  text: string;
}

function bodyToText(data: unknown): string {
  if (typeof data === 'string') return data;
  if (data == null) return '';
  if (typeof data === 'object') {
    try {
      return JSON.stringify(data);
    } catch {
      return '';
    }
  }
  return String(data);
}

function isOk(status: number): boolean {
  return status >= 200 && status < 300;
}

async function httpGetText(url: string, accept: string): Promise<HttpTextResponse> {
  const headers = { Accept: accept, 'User-Agent': USER_AGENT };

  if (Capacitor.isNativePlatform()) {
    const res = await CapacitorHttp.get({
      url,
      headers,
      responseType: 'text',
      connectTimeout: REQUEST_TIMEOUT_MS,
      readTimeout: REQUEST_TIMEOUT_MS,
    });
    return { status: res.status, text: bodyToText(res.data) };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('Request timed out')), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    return { status: res.status, text: await res.text() };
  } finally {
    clearTimeout(timer);
  }
}

function parseJsonBody<T>(text: string): T {
  return JSON.parse(text) as T;
}

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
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

function detectChessComUrlViewerHint(rawUrl: string): { username?: string; color?: 'white' | 'black' } {
  try {
    const u = new URL(rawUrl.trim());
    const colorParam = (u.searchParams.get('color') ?? u.searchParams.get('perspective') ?? '').trim().toLowerCase();
    const color = colorParam === 'white' || colorParam === 'black' ? colorParam : undefined;
    const username = (u.searchParams.get('username') ?? u.searchParams.get('user') ?? '').trim() || undefined;
    return { username, color };
  } catch {
    return {};
  }
}

function applyChessComUrlHint(game: ImportedGame, rawUrl: string): ImportedGame {
  const hint = detectChessComUrlViewerHint(rawUrl);
  if (hint.color) {
    game.headers['ViewerColor'] = hint.color;
  } else if (hint.username) {
    const target = hint.username.toLowerCase();
    const w = game.white.name.trim().toLowerCase();
    const b = game.black.name.trim().toLowerCase();
    if (w === target && b !== target) game.headers['ViewerColor'] = 'white';
    else if (b === target && w !== target) game.headers['ViewerColor'] = 'black';
  }
  return game;
}

function parseLichessUrlPerspective(rawUrl: string): 'white' | 'black' | undefined {
  const m = rawUrl.trim().match(/lichess\.org\/[a-zA-Z0-9]{8,12}\/(white|black)(?:[/?#]|$)/i);
  const side = m?.[1]?.toLowerCase();
  return side === 'white' || side === 'black' ? side : undefined;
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

type ProxyResult = { game: ImportedGame } | { unreachable: true };

async function importChessComUrlViaProxy(url: string): Promise<ProxyResult> {
  const proxyBase = resolveImportProxyBase();
  if (!proxyBase) return { unreachable: true };

  let res: Response;
  try {
    res = await fetch(`${proxyBase}/api/import/chesscom-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS + 8_000),
    });
  } catch {
    return { unreachable: true }; // No import proxy is running/reachable.
  }

  const data = (await res.json().catch(() => ({}))) as { game?: ImportedGame; error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Import proxy failed with HTTP status ${res.status}.`);
  }
  if (!data.game) throw new Error('The import proxy returned no game data.');
  return { game: data.game };
}

export async function importChessComUrl(url: string): Promise<ImportedGame> {
  const parsed = parseChessComUrl(url);
  if (!parsed) {
    throw new Error(
      'Please paste a valid Chess.com live or daily game URL (for example https://www.chess.com/game/live/190011007216).'
    );
  }

  // Web browsers cannot call Chess.com's callback endpoint directly (no CORS
  // headers). Call the import proxy first so we never emit a guaranteed CORS
  // failure or waste a round trip before the fallback.
  if (!Capacitor.isNativePlatform()) {
    const proxied = await importChessComUrlViaProxy(url);
    if ('game' in proxied) return applyChessComUrlHint(proxied.game, url);
    throw new Error(
      'Chess.com URL import needs the import proxy. Set NEXT_PUBLIC_API_URL to a deployed proxy (see README → Import proxy) or run `npm run dev:api` locally. Meanwhile you can import by Chess.com username or paste the PGN.'
    );
  }

  // Native builds use CapacitorHttp (no browser CORS restrictions).
  const callbackUrl = `https://www.chess.com/callback/${parsed.kind}/game/${parsed.id}`;
  let res: HttpTextResponse | null = null;
  let networkError: unknown = null;

  try {
    res = await httpGetText(callbackUrl, 'application/json');
  } catch (err) {
    networkError = err;
  }

  if (!res) {
    throw new Error(
      `Could not import game from Chess.com (${errorMessage(networkError, 'Failed to fetch Chess.com game.')}). Try the Username browser or PGN paste as a fallback.`
    );
  }

  if (!isOk(res.status)) {
    throw new Error(
      `Chess.com returned HTTP ${res.status} for that game. Try the Username tab or paste the PGN directly.`
    );
  }

  let payload: ChessComCallbackPayload;
  try {
    payload = parseJsonBody<ChessComCallbackPayload>(res.text);
  } catch (err) {
    throw new Error(
      `Could not import game from Chess.com (${errorMessage(err, 'invalid response')}). Try the Username browser or PGN paste as a fallback.`
    );
  }

  if (!payload?.game?.moveList) {
    throw new Error(
      'No move list was returned for this game. It may still be in progress or private — try importing by Username or PGN.'
    );
  }

  return applyChessComUrlHint(
    chessComCallbackToGame(payload, `https://www.chess.com/game/${parsed.kind}/${parsed.id}`),
    url
  );
}

export async function fetchChessComUserGames(usernameInput: string): Promise<GameSummary[]> {
  const username = usernameInput.trim().toLowerCase();
  if (!/^[a-z0-9_-]{2,32}$/i.test(username)) {
    throw new Error('Enter a valid Chess.com username.');
  }

  let archivesRes: HttpTextResponse;
  try {
    archivesRes = await httpGetText(
      `https://api.chess.com/pub/player/${encodeURIComponent(username)}/games/archives`,
      'application/json'
    );
  } catch (err) {
    throw new Error(`Failed to reach Chess.com PubAPI (${errorMessage(err, 'Network error')}).`);
  }

  if (archivesRes.status === 404) {
    throw new Error(`Chess.com user "${username}" was not found.`);
  }
  if (!isOk(archivesRes.status)) {
    throw new Error(`Chess.com PubAPI returned HTTP ${archivesRes.status}.`);
  }

  let archiveData: { archives?: string[] };
  try {
    archiveData = parseJsonBody<{ archives?: string[] }>(archivesRes.text);
  } catch (err) {
    throw new Error(`Failed to reach Chess.com PubAPI (${errorMessage(err, 'invalid response')}).`);
  }

  const archives = archiveData.archives ?? [];
  if (archives.length === 0) {
    return [];
  }

  const recentArchiveUrls = archives.slice(-2).reverse();
  const collected: ChessComArchiveGame[] = [];

  for (const url of recentArchiveUrls) {
    if (collected.length >= 40) break;
    try {
      const monthRes = await httpGetText(url, 'application/json');
      if (!isOk(monthRes.status)) continue;
      const monthData = parseJsonBody<{ games?: ChessComArchiveGame[] }>(monthRes.text);
      const games = (monthData.games ?? []).slice().reverse();
      collected.push(...games);
    } catch {
      // Skip an archive month that fails; other months may still load.
    }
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

  return summaries;
}

export async function importLichessUrl(url: string): Promise<ImportedGame> {
  const id = parseLichessGameId(url);
  if (!id) {
    throw new Error('Please paste a valid Lichess game URL (for example https://lichess.org/abcdefgh).');
  }

  let res: HttpTextResponse;
  try {
    res = await httpGetText(
      `https://lichess.org/game/export/${encodeURIComponent(id)}?clocks=true&evals=false`,
      'application/x-chess-pgn'
    );
  } catch (err) {
    throw new Error(`Failed to import Lichess game (${errorMessage(err, 'Network error')}).`);
  }

  if (!isOk(res.status)) {
    throw new Error(`Lichess returned HTTP ${res.status} for game ${id}.`);
  }

  try {
    const game = parsePgnGame(res.text, {
      id,
      source: 'lichess',
      sourceUrl: `https://lichess.org/${id}`,
    });
    const urlSide = parseLichessUrlPerspective(url);
    if (urlSide) game.headers['ViewerColor'] = urlSide;
    return game;
  } catch (err) {
    throw new Error(`Failed to import Lichess game (${errorMessage(err, 'invalid PGN')}).`);
  }
}

export async function fetchLichessUserGames(usernameInput: string): Promise<GameSummary[]> {
  const username = usernameInput.trim();
  if (!/^[a-zA-Z0-9_-]{2,32}$/.test(username)) {
    throw new Error('Enter a valid Lichess username.');
  }

  let res: HttpTextResponse;
  try {
    res = await httpGetText(
      `https://lichess.org/api/games/user/${encodeURIComponent(username)}?max=25&clocks=true&opening=true`,
      'application/x-chess-pgn'
    );
  } catch (err) {
    throw new Error(`Failed to reach Lichess API (${errorMessage(err, 'Network error')}).`);
  }

  if (res.status === 404) {
    throw new Error(`Lichess user "${username}" was not found.`);
  }
  if (!isOk(res.status)) {
    throw new Error(`Lichess API returned HTTP ${res.status}.`);
  }

  const blocks = splitMultiPgn(res.text);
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

  return summaries;
}
