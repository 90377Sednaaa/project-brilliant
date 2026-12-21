import { Capacitor, CapacitorHttp } from '@capacitor/core';
import {
  PUZZLE_CATALOG,
  PUZZLE_THEME_LABELS,
  applyMoveToFen,
  parsePgnGame,
  type ChessPuzzle,
  type PromotionPiece,
  type PuzzleTheme,
} from '@project-brilliant/chess-core';

export type PuzzleThemeSelection = PuzzleTheme | 'all';

export interface PuzzleLevelDef {
  level: 1 | 2 | 3 | 4 | 5;
  label: string;
  shortLabel: string;
  minRating: number;
  maxRating: number;
  goalCount: number;
  accent: string;
}

export const PUZZLE_LEVELS: readonly PuzzleLevelDef[] = [
  { level: 1, label: 'Beginner', shortLabel: 'Lv 1', minRating: 400, maxRating: 1050, goalCount: 5, accent: '#7fbf45' },
  { level: 2, label: 'Casual', shortLabel: 'Lv 2', minRating: 1051, maxRating: 1350, goalCount: 5, accent: '#27c6bb' },
  { level: 3, label: 'Intermediate', shortLabel: 'Lv 3', minRating: 1351, maxRating: 1650, goalCount: 5, accent: '#5ba3e0' },
  { level: 4, label: 'Advanced', shortLabel: 'Lv 4', minRating: 1651, maxRating: 2000, goalCount: 5, accent: '#e58f2a' },
  { level: 5, label: 'Master', shortLabel: 'Lv 5', minRating: 2001, maxRating: 3200, goalCount: 5, accent: '#e05a54' },
] as const;

export type PuzzleLevelNumber = 1 | 2 | 3 | 4 | 5;

/** Map of theme -> level -> solved count */
export type ThemeLevelProgress = Partial<Record<PuzzleThemeSelection, Partial<Record<PuzzleLevelNumber, number>>>>;

const THEME_PROGRESS_KEY = 'pb_puzzle_theme_progress_v1';
const SEEN_IDS_KEY = 'pb_puzzle_seen_ids_v1';
const HF_BASE = 'https://datasets-server.huggingface.co';
const DATASET = 'Lichess%2Fchess-puzzles';
const REQUEST_TIMEOUT_MS = 20_000;

const KNOWN_THEMES: ReadonlySet<PuzzleTheme> = new Set<PuzzleTheme>([
  'mateIn1',
  'mateIn2',
  'mateIn3',
  'fork',
  'pin',
  'skewer',
  'backRankMate',
  'smotheredMate',
  'discoveredAttack',
  'sacrifice',
  'promotion',
  'endgame',
  'deflection',
]);

/** Approximate upper offset bounds per theme in Lichess/chess-puzzles so random pages stay non-empty. */
const THEME_OFFSET_CAP: Record<PuzzleThemeSelection, number> = {
  all: 120_000,
  mateIn1: 40_000,
  mateIn2: 40_000,
  mateIn3: 15_000,
  fork: 40_000,
  pin: 30_000,
  skewer: 12_000,
  backRankMate: 18_000,
  smotheredMate: 3_500,
  discoveredAttack: 25_000,
  sacrifice: 25_000,
  promotion: 12_000,
  endgame: 40_000,
  deflection: 15_000,
};

interface HfRowPayload {
  PuzzleId?: string;
  FEN?: string;
  Moves?: string;
  Rating?: number;
  Themes?: string[] | string;
}

interface HfResponse {
  rows?: Array<{ row?: HfRowPayload }>;
  num_rows_total?: number;
}

/** In-memory cache of fetched Lichess puzzles per theme selection. */
const poolByTheme = new Map<PuzzleThemeSelection, ChessPuzzle[]>();
/** In-flight dedupe map per theme selection. */
const inflightByTheme = new Map<PuzzleThemeSelection, Promise<ChessPuzzle[]>>();

export function loadThemeLevelProgress(): ThemeLevelProgress {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(THEME_PROGRESS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as ThemeLevelProgress) : {};
  } catch {
    return {};
  }
}

export function saveThemeLevelProgress(progress: ThemeLevelProgress): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(THEME_PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // ignore storage quota errors
  }
}

export function recordThemeLevelSolve(
  prev: ThemeLevelProgress,
  theme: PuzzleThemeSelection,
  level: PuzzleLevelNumber
): ThemeLevelProgress {
  const themeEntry = { ...(prev[theme] ?? {}) };
  themeEntry[level] = (themeEntry[level] ?? 0) + 1;
  const next: ThemeLevelProgress = { ...prev, [theme]: themeEntry };
  saveThemeLevelProgress(next);
  return next;
}

export function loadSeenPuzzleIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(SEEN_IDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function markPuzzleIdSeen(id: string): void {
  if (typeof window === 'undefined') return;
  try {
    const prev = loadSeenPuzzleIds();
    const next = [...prev.filter((x) => x !== id), id].slice(-800);
    localStorage.setItem(SEEN_IDS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

export function getLevelForRating(rating: number): PuzzleLevelDef {
  return (
    PUZZLE_LEVELS.find((l) => rating >= l.minRating && rating <= l.maxRating) ??
    (rating < PUZZLE_LEVELS[0]!.minRating ? PUZZLE_LEVELS[0]! : PUZZLE_LEVELS[PUZZLE_LEVELS.length - 1]!)
  );
}

async function fetchJson<T>(url: string): Promise<T> {
  if (Capacitor.isNativePlatform()) {
    const res = await CapacitorHttp.get({
      url,
      headers: { Accept: 'application/json' },
      connectTimeout: REQUEST_TIMEOUT_MS,
      readTimeout: REQUEST_TIMEOUT_MS,
    });
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`Puzzle DB HTTP ${res.status}`);
    }
    return (typeof res.data === 'string' ? JSON.parse(res.data) : res.data) as T;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('Request timed out')), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`Puzzle DB HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

function parseHfRow(row: HfRowPayload | undefined, requestedTheme: PuzzleThemeSelection): ChessPuzzle | null {
  if (!row || !row.PuzzleId || !row.FEN || !row.Moves) return null;
  const moves = row.Moves.trim().split(/\s+/).filter(Boolean);
  if (moves.length < 2) return null;

  // Quick validation that the setup move is legal on the given FEN
  const setup = moves[0]!;
  if (setup.length < 4) return null;
  const setupRes = applyMoveToFen(
    row.FEN,
    setup.slice(0, 2),
    setup.slice(2, 4),
    setup[4] as PromotionPiece | undefined
  );
  if (!setupRes) return null;

  const rawThemes = Array.isArray(row.Themes)
    ? row.Themes
    : typeof row.Themes === 'string'
      ? row.Themes.split(/\s+/)
      : [];

  const matchedThemes: PuzzleTheme[] = [];
  for (const t of rawThemes) {
    if (KNOWN_THEMES.has(t as PuzzleTheme) && !matchedThemes.includes(t as PuzzleTheme)) {
      matchedThemes.push(t as PuzzleTheme);
    }
  }
  if (requestedTheme !== 'all' && !matchedThemes.includes(requestedTheme)) {
    // Only keep rows that actually contain the requested theme when searching by theme
    if (!rawThemes.includes(requestedTheme)) return null;
    matchedThemes.unshift(requestedTheme);
  }

  const rating = typeof row.Rating === 'number' && Number.isFinite(row.Rating) ? Math.round(row.Rating) : 1200;
  const primaryTheme =
    requestedTheme !== 'all'
      ? requestedTheme
      : matchedThemes[0];
  const levelDef = getLevelForRating(rating);
  const title = primaryTheme
    ? `${PUZZLE_THEME_LABELS[primaryTheme]} · ${levelDef.label}`
    : `Tactical Puzzle · ${levelDef.label}`;

  return {
    id: `lc-${row.PuzzleId}`,
    fen: row.FEN,
    moves,
    rating,
    themes: matchedThemes.length > 0 ? matchedThemes : ['sacrifice'],
    title,
  };
}

/**
 * Fetches a fresh batch of real puzzles from the Lichess 4M+ puzzle database
 * hosted on Hugging Face Datasets Server (CORS-enabled, no auth required).
 */
export async function fetchLichessPuzzleBatch(
  theme: PuzzleThemeSelection,
  forceFresh = false
): Promise<{ puzzles: ChessPuzzle[]; source: 'lichess-db' | 'offline' }> {
  const existing = poolByTheme.get(theme) ?? [];
  if (!forceFresh && existing.length >= 25) {
    return { puzzles: existing, source: 'lichess-db' };
  }

  const pending = inflightByTheme.get(theme);
  if (pending) {
    const merged = await pending;
    return { puzzles: merged, source: merged.length > 0 ? 'lichess-db' : 'offline' };
  }

  const run = (async () => {
    const maxOffset = THEME_OFFSET_CAP[theme] ?? 10_000;
    const randomOffset = Math.floor(Math.random() * maxOffset);
    const length = 50;

    const buildUrl = (offset: number) =>
      theme === 'all'
        ? `${HF_BASE}/rows?dataset=${DATASET}&config=default&split=train&offset=${offset}&length=${length}`
        : `${HF_BASE}/search?dataset=${DATASET}&config=default&split=train&query=${encodeURIComponent(
            theme
          )}&offset=${offset}&length=${length}`;

    let data: HfResponse | null = null;
    try {
      data = await fetchJson<HfResponse>(buildUrl(randomOffset));
      if (!data.rows || data.rows.length === 0) {
        // Retry near the start if random offset exceeded total rows
        const safeOffset = Math.floor(Math.random() * Math.min(200, Math.max(1, (data.num_rows_total ?? 100) - length)));
        data = await fetchJson<HfResponse>(buildUrl(Math.max(0, safeOffset)));
      }
    } catch {
      return poolByTheme.get(theme) ?? [];
    }

    const parsed: ChessPuzzle[] = [];
    for (const item of data?.rows ?? []) {
      const p = parseHfRow(item.row, theme);
      if (p) parsed.push(p);
    }

    if (parsed.length > 0) {
      const prev = poolByTheme.get(theme) ?? [];
      const seen = new Set(prev.map((p) => p.id));
      const merged = [...prev];
      for (const p of parsed) {
        if (!seen.has(p.id)) {
          seen.add(p.id);
          merged.push(p);
        }
      }
      // Cap cache size per theme so memory stays lean
      const trimmed = merged.slice(-400);
      poolByTheme.set(theme, trimmed);
      return trimmed;
    }

    return poolByTheme.get(theme) ?? [];
  })();

  inflightByTheme.set(theme, run);
  try {
    const result = await run;
    return { puzzles: result, source: result.length > 0 ? 'lichess-db' : 'offline' };
  } finally {
    inflightByTheme.delete(theme);
  }
}

/**
 * Picks an unseen puzzle matching the selected theme and difficulty level,
 * prioritizing the live Lichess database and falling back to the offline catalog.
 */
export function selectPuzzleForThemeLevel(
  theme: PuzzleThemeSelection,
  level: PuzzleLevelNumber | 'auto',
  playerRating: number,
  excludeIds: ReadonlySet<string>
): { puzzle: ChessPuzzle; remainingInBand: number; fromLiveDb: boolean } {
  const livePool = poolByTheme.get(theme) ?? [];
  const offlineFiltered =
    theme === 'all'
      ? PUZZLE_CATALOG
      : PUZZLE_CATALOG.filter((p) => p.themes.includes(theme));
  const offlinePool = offlineFiltered.length > 0 ? offlineFiltered : PUZZLE_CATALOG;

  const levelDef = level === 'auto' ? null : PUZZLE_LEVELS.find((l) => l.level === level) ?? null;
  const targetRating = levelDef
    ? Math.round((levelDef.minRating + Math.min(2400, levelDef.maxRating)) / 2)
    : playerRating;

  const pickFromPool = (pool: readonly ChessPuzzle[], isLive: boolean) => {
    const unseen = pool.filter((p) => !excludeIds.has(p.id));
    if (unseen.length === 0) return null;

    if (levelDef) {
      const inBand = unseen.filter(
        (p) => p.rating >= levelDef.minRating && p.rating <= levelDef.maxRating
      );
      if (inBand.length > 0) {
        const pick = inBand[Math.floor(Math.random() * inBand.length)]!;
        return { puzzle: pick, remainingInBand: inBand.length - 1, fromLiveDb: isLive };
      }
    }

    // Sort by closeness to targetRating and randomly sample from the top 6 closest
    const sorted = [...unseen].sort(
      (a, b) => Math.abs(a.rating - targetRating) - Math.abs(b.rating - targetRating)
    );
    const windowSize = Math.min(6, sorted.length);
    const pick = sorted[Math.floor(Math.random() * windowSize)]!;
    return { puzzle: pick, remainingInBand: 0, fromLiveDb: isLive };
  };

  const livePick = pickFromPool(livePool, true);
  if (livePick) return livePick;

  const offlinePick = pickFromPool(offlinePool, false);
  if (offlinePick) return offlinePick;

  // Last resort: pick any puzzle from live or offline pool
  const fallbackPool = livePool.length > 0 ? livePool : offlinePool;
  const fallback = fallbackPool[Math.floor(Math.random() * fallbackPool.length)]!;
  return { puzzle: fallback, remainingInBand: 0, fromLiveDb: livePool.length > 0 };
}

/**
 * Builds a rising-difficulty Rush / Survival queue mixing live Lichess DB puzzles
 * with the offline catalog so Rush runs never feel repetitive.
 */
export function buildLiveRushQueue(excludeIds: ReadonlySet<string>): ChessPuzzle[] {
  const liveAll = poolByTheme.get('all') ?? [];
  const combinedMap = new Map<string, ChessPuzzle>();
  for (const p of liveAll) {
    if (!excludeIds.has(p.id)) combinedMap.set(p.id, p);
  }
  for (const p of PUZZLE_CATALOG) {
    if (!combinedMap.has(p.id)) combinedMap.set(p.id, p);
  }
  const combined = Array.from(combinedMap.values());
  // Add small rating jitter (+/- 40) so consecutive Rush runs have varied puzzle order
  return combined
    .map((p) => ({ p, sortKey: p.rating + (Math.random() - 0.5) * 80 }))
    .sort((a, b) => a.sortKey - b.sortKey)
    .map((x) => x.p);
}

// ── Daily & Archive Puzzle APIs (Lichess Daily + Chess.com Daily/Random) ────

const DAILY_CACHE_PREFIX = 'pb_daily_puzzle_v1_';

function todayUtcKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function readDailyCache(provider: 'lichess' | 'chesscom'): ChessPuzzle | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(`${DAILY_CACHE_PREFIX}${provider}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { date?: string; puzzle?: ChessPuzzle };
    if (parsed.date === todayUtcKey() && parsed.puzzle?.id && parsed.puzzle?.fen) {
      return parsed.puzzle;
    }
    return null;
  } catch {
    return null;
  }
}

function writeDailyCache(provider: 'lichess' | 'chesscom', puzzle: ChessPuzzle): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      `${DAILY_CACHE_PREFIX}${provider}`,
      JSON.stringify({ date: todayUtcKey(), puzzle })
    );
  } catch {
    // ignore storage errors
  }
}

interface LichessDailyResponse {
  puzzle?: {
    id?: string;
    rating?: number;
    plays?: number;
    solution?: string[];
    themes?: string[];
    fen?: string;
    lastMove?: string;
  };
}

/**
 * Fetches today's official Lichess Daily Puzzle (CORS-enabled, no auth, cached per UTC day).
 */
export async function fetchLichessDailyPuzzle(): Promise<ChessPuzzle> {
  const cached = readDailyCache('lichess');
  if (cached) return cached;

  const data = await fetchJson<LichessDailyResponse>('https://lichess.org/api/puzzle/daily');
  const p = data.puzzle;
  if (!p?.id || !p.fen || !Array.isArray(p.solution) || p.solution.length === 0) {
    throw new Error('Could not parse Lichess daily puzzle.');
  }

  const matchedThemes: PuzzleTheme[] = [];
  for (const t of p.themes ?? []) {
    if (KNOWN_THEMES.has(t as PuzzleTheme) && !matchedThemes.includes(t as PuzzleTheme)) {
      matchedThemes.push(t as PuzzleTheme);
    }
  }
  const rating = typeof p.rating === 'number' && Number.isFinite(p.rating) ? Math.round(p.rating) : 1500;
  const setupLastMove: [string, string] | undefined =
    p.lastMove && p.lastMove.length >= 4
      ? [p.lastMove.slice(0, 2), p.lastMove.slice(2, 4)]
      : undefined;

  const built: ChessPuzzle = {
    id: `ld-${p.id}`,
    fen: p.fen,
    moves: p.solution,
    rating,
    themes: matchedThemes.length > 0 ? matchedThemes : ['sacrifice'],
    title: `Lichess Daily · ${todayUtcKey()}`,
    hasSetupMove: false,
    setupLastMove,
    sourceLabel: 'Lichess Daily',
  };
  writeDailyCache('lichess', built);
  return built;
}

interface ChessComPuzzleResponse {
  title?: string;
  url?: string;
  publish_time?: number;
  fen?: string;
  pgn?: string;
}

function parseChessComPuzzle(raw: ChessComPuzzleResponse, sourceLabel: string, prefix: string): ChessPuzzle {
  if (!raw.fen || !raw.pgn) {
    throw new Error(`Could not parse ${sourceLabel} puzzle.`);
  }
  const parsed = parsePgnGame(raw.pgn);
  if (parsed.moves.length === 0) {
    throw new Error(`${sourceLabel} puzzle contained no legal solution moves.`);
  }
  const uciMoves = parsed.moves.map((m) => m.uci);
  const slug = raw.url?.split('/').pop() ?? String(raw.publish_time ?? Date.now());
  const titleLower = (raw.title ?? '').toLowerCase();
  const themes: PuzzleTheme[] = [];
  if (/mate in 1\b/.test(titleLower)) themes.push('mateIn1');
  else if (/mate in 2\b/.test(titleLower)) themes.push('mateIn2');
  else if (/mate in [3-9]\b/.test(titleLower)) themes.push('mateIn3');
  if (titleLower.includes('fork')) themes.push('fork');
  if (titleLower.includes('pin')) themes.push('pin');
  if (titleLower.includes('skewer')) themes.push('skewer');
  if (titleLower.includes('smothered')) themes.push('smotheredMate');
  if (titleLower.includes('back rank')) themes.push('backRankMate');
  if (titleLower.includes('deflect')) themes.push('deflection');
  if (titleLower.includes('sacrific')) themes.push('sacrifice');
  if (themes.length === 0) themes.push('sacrifice');

  return {
    id: `${prefix}-${slug}`,
    fen: raw.fen,
    moves: uciMoves,
    rating: 1500,
    themes,
    title: raw.title?.trim() || `${sourceLabel} Puzzle`,
    hasSetupMove: false,
    sourceLabel,
  };
}

/**
 * Fetches today's official Chess.com Daily Puzzle (CORS *, no auth, cached per UTC day).
 */
export async function fetchChessComDailyPuzzle(): Promise<ChessPuzzle> {
  const cached = readDailyCache('chesscom');
  if (cached) return cached;
  const data = await fetchJson<ChessComPuzzleResponse>('https://api.chess.com/pub/puzzle');
  const built = parseChessComPuzzle(data, 'Chess.com Daily', 'cd');
  writeDailyCache('chesscom', built);
  return built;
}

/**
 * Fetches a random titled puzzle from the Chess.com Daily Puzzle archive (CORS *, no auth).
 */
export async function fetchChessComRandomPuzzle(): Promise<ChessPuzzle> {
  const data = await fetchJson<ChessComPuzzleResponse>('https://api.chess.com/pub/puzzle/random');
  return parseChessComPuzzle(data, 'Chess.com Archive', 'ca');
}
