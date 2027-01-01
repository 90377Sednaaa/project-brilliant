import {
  DEFAULT_ARROW_HUE,
  DEFAULT_ARROW_OPACITY,
  DEFAULT_HIGHLIGHT_OPACITY,
  DEFAULT_PUZZLE_STATS,
  normalizeArrowHue,
  normalizeArrowOpacity,
  normalizeHighlightOpacity,
  type LessonProgressMap,
  type PuzzleStats,
} from '@project-brilliant/chess-core';
import { getBotBestStars } from '@project-brilliant/chess-core';
import type {
  BoardThemeId,
  BotAssistMode,
  BotRecord,
  BotResult,
  BotStars,
  BotStatsMap,
  ByokProviderPresetId,
  ByokThinkingLevel,
  GameReviewSummary,
  ImportedGame,
  PieceSetId,
  ReviewDepthPresetId,
  SoundPackId,
  StockfishVariant,
  TtsTierId,
} from '@project-brilliant/chess-core';
import type { ByokTtsConfig } from './tts-engine';
import { clearAllTtsCache } from './tts-cache';
import { isPieceAnimationStyle, type PieceAnimationStyle } from './piece-animations';

export interface ByokCoachConfig {
  provider: 'gemini' | 'openai-compatible';
  apiKey: string;
  model?: string;
  endpointUrl?: string;
  presetId?: ByokProviderPresetId;
  thinkingLevel?: ByokThinkingLevel;
}

export interface UserPreferences {
  boardThemeId: BoardThemeId;
  useCustomBoardColors: boolean;
  customLightHex: string;
  customDarkHex: string;
  pieceSetId: PieceSetId;
  soundPackId: SoundPackId;
  /** Stockfish 19 engine binary used for Game Review and Live Analysis ('lite' or 'full'). */
  stockfishVariant: StockfishVariant;
  depthPreset: ReviewDepthPresetId;
  /** Maximum live analysis search time in seconds (0 = unlimited). */
  analysisMaxTimeSec?: number;
  /** Number of principal variation lines shown during live analysis (1–5). */
  analysisMultiPv?: number;
  showBestMoveArrow: boolean;
  /** Piece slide duration preference ('instant' = 0ms, 'fast' = 110ms, 'normal' = 170ms). */
  moveAnimationSpeed?: 'instant' | 'fast' | 'normal';
  /** Expressive board animations: capture burst, moving motion blur, and drag sway physics. */
  expressiveAnimations?: boolean;
  /** Master toggle for Chess.com-style piece animations. */
  pieceAnimationsEnabled?: boolean;
  /** Active piece animation style preset. */
  pieceAnimationStyle?: PieceAnimationStyle;
  /** Enable pendulum sway physics while dragging a piece. */
  dragSwayEnabled?: boolean;
  /** Drag sway strength (0..200%). */
  dragSwayStrength?: number;
  /** Enable landing squash/rebound & playful hop bounce. */
  pieceBouncinessEnabled?: boolean;
  /** Motion trail / blur intensity (0..200%). */
  motionBlurStrength?: number;
  /** Captured piece scale-up target (115..220%). */
  captureScalePct?: number;
  /** Hue (0–359) for the engine's best-move arrow. */
  arrowHue: number;
  /** Opacity (0.20–1.00) for board arrows. */
  arrowOpacity: number;
  /** Opacity (0.10–0.90) for semi-transparent red right-click highlights. */
  highlightOpacity: number;
  ttsTier: TtsTierId;
  /** Master toggle for coach voiceover (speaker). */
  ttsEnabled: boolean;
  ttsAutoRead: boolean;
  ttsAnnounceMoves?: boolean;
  ttsRate: number;
  ttsVoiceId?: string;
  /** Optional explicit coach voice gender override ('male' | 'female'). */
  ttsVoiceGender?: 'male' | 'female';
  /** Automatically ask the configured BYOK AI Coach for reviewed moves. */
  aiCoachAutoExplain: boolean;
  byokCoach?: ByokCoachConfig;
  byokTts?: ByokTtsConfig;
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  boardThemeId: 'classic-green',
  useCustomBoardColors: false,
  customLightHex: '#eeeed2',
  customDarkHex: '#769656',
  pieceSetId: 'brilliant-hd',
  soundPackId: 'classic',
  stockfishVariant: 'lite',
  depthPreset: 'balanced',
  analysisMaxTimeSec: 5,
  analysisMultiPv: 3,
  showBestMoveArrow: true,
  moveAnimationSpeed: 'normal',
  expressiveAnimations: true,
  pieceAnimationsEnabled: true,
  pieceAnimationStyle: 'dynamic',
  dragSwayEnabled: true,
  dragSwayStrength: 110,
  pieceBouncinessEnabled: true,
  motionBlurStrength: 100,
  captureScalePct: 160,
  arrowHue: DEFAULT_ARROW_HUE,
  arrowOpacity: DEFAULT_ARROW_OPACITY,
  highlightOpacity: DEFAULT_HIGHLIGHT_OPACITY,
  ttsTier: 'os',
  ttsEnabled: true,
  ttsAutoRead: false,
  ttsAnnounceMoves: false,
  ttsRate: 1.02,
  aiCoachAutoExplain: false,
};

const PREFS_KEY = 'pb_prefs_v2';
const PIECE_DEFAULT_MIGRATION_KEY = 'pb_piece_default_migration_v1';
const SOUND_MIGRATION_KEY = 'pb_sound_migration_v3';
const FALLBACK_GAMES_KEY = 'pb_saved_games_v1';
const DB_NAME = 'project-brilliant-db';
const DB_VERSION = 2;
const STORE_NAME = 'saved-games';
const CUSTOM_SOUNDS_STORE = 'custom-sounds';
const CUSTOM_SOUND_PACK_KEY = 'active-custom-pack';
const VALID_SOUND_PACKS: ReadonlySet<string> = new Set([
  'classic',
  'piano',
  'custom',
  'muted',
]);

export interface StoredCustomSoundCue {
  name: string;
  mimeType: string;
  data: ArrayBuffer;
}

export interface StoredCustomSoundPack {
  name: string;
  updatedAt: number;
  cues: Record<string, StoredCustomSoundCue>;
}

export interface StoredGameRecord {
  id: string;
  game: ImportedGame;
  review?: GameReviewSummary;
  savedAt: number;
}

export function loadPreferences(): UserPreferences {
  if (typeof window === 'undefined') return DEFAULT_PREFERENCES;
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<Omit<UserPreferences, 'pieceSetId'>> & {
      pieceSetId?: string;
    };
    let migrated = false;
    // Migrate retired piece sets to the new Project Brilliant HD default.
    if (parsed.pieceSetId === 'brilliant-neo' || parsed.pieceSetId === 'cburnett') {
      parsed.pieceSetId = 'brilliant-hd';
      migrated = true;
    }
    // One-time switch from the old Classic default to Project Brilliant HD (Classic stays selectable).
    if (!localStorage.getItem(PIECE_DEFAULT_MIGRATION_KEY)) {
      localStorage.setItem(PIECE_DEFAULT_MIGRATION_KEY, '1');
      if (parsed.pieceSetId === undefined || parsed.pieceSetId === 'brilliant-classic') {
        parsed.pieceSetId = 'brilliant-hd';
        migrated = true;
      }
    }
    // Migrate removed or unknown sound pack IDs to the open-licensed Classic Board pack.
    if (!localStorage.getItem(SOUND_MIGRATION_KEY)) {
      localStorage.setItem(SOUND_MIGRATION_KEY, '1');
      if (!parsed.soundPackId || !VALID_SOUND_PACKS.has(parsed.soundPackId)) {
        parsed.soundPackId = 'classic';
        migrated = true;
      }
    }
    const next = { ...DEFAULT_PREFERENCES, ...(parsed as Partial<UserPreferences>) };
    if (!VALID_SOUND_PACKS.has(next.soundPackId)) {
      next.soundPackId = 'classic';
      migrated = true;
    }
    if (next.stockfishVariant !== 'lite' && next.stockfishVariant !== 'full') {
      next.stockfishVariant = 'lite';
    }
    next.arrowHue = normalizeArrowHue(next.arrowHue);
    next.arrowOpacity = normalizeArrowOpacity(next.arrowOpacity);
    next.highlightOpacity = normalizeHighlightOpacity(next.highlightOpacity);
    if (
      next.moveAnimationSpeed !== 'instant' &&
      next.moveAnimationSpeed !== 'fast' &&
      next.moveAnimationSpeed !== 'normal'
    ) {
      next.moveAnimationSpeed = 'normal';
    }
    if (typeof next.expressiveAnimations !== 'boolean') {
      next.expressiveAnimations = DEFAULT_PREFERENCES.expressiveAnimations;
    }
    if (typeof next.pieceAnimationsEnabled !== 'boolean') {
      next.pieceAnimationsEnabled = next.moveAnimationSpeed !== 'instant';
    }
    if (!isPieceAnimationStyle(next.pieceAnimationStyle)) {
      next.pieceAnimationStyle =
        next.moveAnimationSpeed === 'fast'
          ? 'fast'
          : next.expressiveAnimations
            ? 'dynamic'
            : 'medium';
    }
    if (typeof next.dragSwayEnabled !== 'boolean') {
      next.dragSwayEnabled = DEFAULT_PREFERENCES.dragSwayEnabled;
    }
    if (typeof next.dragSwayStrength !== 'number' || !Number.isFinite(next.dragSwayStrength)) {
      next.dragSwayStrength = DEFAULT_PREFERENCES.dragSwayStrength;
    }
    if (typeof next.pieceBouncinessEnabled !== 'boolean') {
      next.pieceBouncinessEnabled = DEFAULT_PREFERENCES.pieceBouncinessEnabled;
    }
    if (typeof next.motionBlurStrength !== 'number' || !Number.isFinite(next.motionBlurStrength)) {
      next.motionBlurStrength = DEFAULT_PREFERENCES.motionBlurStrength;
    }
    if (typeof next.captureScalePct !== 'number' || !Number.isFinite(next.captureScalePct)) {
      next.captureScalePct = DEFAULT_PREFERENCES.captureScalePct;
    }
    if (migrated) {
      localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    }
    return next;
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function savePreferences(prefs: UserPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(CUSTOM_SOUNDS_STORE)) {
        db.createObjectStore(CUSTOM_SOUNDS_STORE);
      }
    };
    req.onblocked = () => reject(new Error('IndexedDB upgrade blocked by another tab'));
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error ?? new Error('IndexedDB unavailable'));
  });
}

export async function saveGameRecord(record: StoredGameRecord): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    try {
      const existing = await listGameRecords();
      const merged = [record, ...existing.filter((r) => r.id !== record.id)].slice(0, 25);
      localStorage.setItem(FALLBACK_GAMES_KEY, JSON.stringify(merged));
    } catch {
      // ignore
    }
  }
}

export async function listGameRecords(): Promise<StoredGameRecord[]> {
  if (typeof window === 'undefined') return [];
  try {
    const db = await openDb();
    const records = await new Promise<StoredGameRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredGameRecord[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return records.sort((a, b) => b.savedAt - a.savedAt);
  } catch {
    try {
      const raw = localStorage.getItem(FALLBACK_GAMES_KEY);
      return raw ? (JSON.parse(raw) as StoredGameRecord[]) : [];
    } catch {
      return [];
    }
  }
}

export type PlayMode = 'bots' | 'local' | 'friend';

export interface PlaySetupPrefs {
  mode: PlayMode;
  botId: string;
  playAs: 'white' | 'random' | 'black';
  assistMode: BotAssistMode;
  timeControlId?: string;
  tabletopMirrored?: boolean;
  botChatEnabled?: boolean;
  showEvalBar?: boolean;
  allowHints?: boolean;
  allowUndo?: boolean;
}

export const DEFAULT_PLAY_SETUP: PlaySetupPrefs = {
  mode: 'bots',
  botId: 'clara',
  playAs: 'white',
  assistMode: 'friendly',
  timeControlId: 'rapid-10-0',
  tabletopMirrored: true,
  botChatEnabled: true,
  showEvalBar: true,
  allowHints: true,
  allowUndo: true,
};

const PLAY_SETUP_KEY = 'pb_play_setup_v1';
const BOT_STATS_KEY = 'pb_bot_stats_v1';
const PUZZLE_STATS_KEY = 'pb_puzzle_stats_v1';
const LESSON_PROGRESS_KEY = 'pb_lesson_progress_v1';

export function loadLessonProgress(): LessonProgressMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(LESSON_PROGRESS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const safe: LessonProgressMap = {};
    for (const [id, rec] of Object.entries(parsed as Record<string, unknown>)) {
      if (!rec || typeof rec !== 'object' || Array.isArray(rec)) continue;
      const r = rec as Record<string, unknown>;
      const stars = r.stars === 3 ? 3 : r.stars === 2 ? 2 : 1;
      safe[id] = {
        completed: Boolean(r.completed),
        stars,
        completedAt: typeof r.completedAt === 'number' ? r.completedAt : Date.now(),
      };
    }
    return safe;
  } catch {
    return {};
  }
}

export function saveLessonCompletion(lessonId: string, stars: 1 | 2 | 3): LessonProgressMap {
  const prev = loadLessonProgress();
  const existing = prev[lessonId];
  const bestStars = existing ? (Math.max(existing.stars, stars) as 1 | 2 | 3) : stars;
  const next: LessonProgressMap = {
    ...prev,
    [lessonId]: {
      completed: true,
      stars: bestStars,
      completedAt: Date.now(),
    },
  };
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(LESSON_PROGRESS_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}

export function loadPuzzleStats(): PuzzleStats {
  if (typeof window === 'undefined') return DEFAULT_PUZZLE_STATS;
  try {
    const raw = localStorage.getItem(PUZZLE_STATS_KEY);
    if (!raw) return DEFAULT_PUZZLE_STATS;
    const parsed = JSON.parse(raw) as Partial<PuzzleStats>;
    const toNum = (v: unknown, fallback: number) =>
      typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : fallback;
    const toIds = (v: unknown) =>
      Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
    const rating = Math.max(400, Math.min(3000, toNum(parsed.rating, DEFAULT_PUZZLE_STATS.rating)));
    return {
      rating,
      peakRating: Math.max(rating, Math.min(3000, toNum(parsed.peakRating, rating))),
      solvedIds: toIds(parsed.solvedIds),
      failedIds: toIds(parsed.failedIds),
      streak: toNum(parsed.streak, 0),
      bestStreak: toNum(parsed.bestStreak, 0),
      totalSolved: toNum(parsed.totalSolved, 0),
      totalAttempted: toNum(parsed.totalAttempted, 0),
      bestRush3m: toNum(parsed.bestRush3m, 0),
      bestRush5m: toNum(parsed.bestRush5m, 0),
      bestSurvival: toNum(parsed.bestSurvival, 0),
    };
  } catch {
    return DEFAULT_PUZZLE_STATS;
  }
}

export function savePuzzleStats(stats: PuzzleStats): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(PUZZLE_STATS_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage quota errors
  }
}

export function loadPlaySetup(): PlaySetupPrefs {
  if (typeof window === 'undefined') return DEFAULT_PLAY_SETUP;
  try {
    const raw = localStorage.getItem(PLAY_SETUP_KEY);
    if (!raw) return DEFAULT_PLAY_SETUP;
    const parsed = JSON.parse(raw) as Partial<PlaySetupPrefs>;
    return {
      mode: parsed.mode === 'local' ? 'local' : parsed.mode === 'friend' ? 'friend' : 'bots',
      botId: typeof parsed.botId === 'string' && parsed.botId.trim() ? parsed.botId : 'clara',
      playAs:
        parsed.playAs === 'white' || parsed.playAs === 'black' || parsed.playAs === 'random'
          ? parsed.playAs
          : 'white',
      assistMode: parsed.assistMode === 'challenge' ? 'challenge' : 'friendly',
      timeControlId:
        typeof parsed.timeControlId === 'string' && parsed.timeControlId.trim()
          ? parsed.timeControlId
          : 'rapid-10-0',
      tabletopMirrored: parsed.tabletopMirrored !== false,
      botChatEnabled: parsed.botChatEnabled !== false,
      showEvalBar:
        typeof parsed.showEvalBar === 'boolean'
          ? parsed.showEvalBar
          : parsed.assistMode !== 'challenge',
      allowHints:
        typeof parsed.allowHints === 'boolean'
          ? parsed.allowHints
          : parsed.assistMode !== 'challenge',
      allowUndo:
        typeof parsed.allowUndo === 'boolean'
          ? parsed.allowUndo
          : parsed.assistMode !== 'challenge',
    };
  } catch {
    return DEFAULT_PLAY_SETUP;
  }
}

const PLAYER_USERNAME_KEY = 'pb_player_username_v1';

export function sanitizeUsername(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, 20);
}

export function loadPlayerUsername(): string {
  if (typeof window === 'undefined') return '';
  try {
    return sanitizeUsername(localStorage.getItem(PLAYER_USERNAME_KEY) ?? '');
  } catch {
    return '';
  }
}

export function savePlayerUsername(name: string): string {
  const clean = sanitizeUsername(name);
  if (typeof window !== 'undefined') {
    try {
      if (clean) localStorage.setItem(PLAYER_USERNAME_KEY, clean);
      else localStorage.removeItem(PLAYER_USERNAME_KEY);
    } catch {
      // ignore storage quota errors
    }
  }
  return clean;
}

export function savePlaySetup(setup: PlaySetupPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(PLAY_SETUP_KEY, JSON.stringify(setup));
  } catch {
    // ignore storage quota errors
  }
}

export function loadBotStats(): BotStatsMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(BOT_STATS_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const safe: BotStatsMap = {};
    for (const [id, rec] of Object.entries(parsed as Record<string, unknown>)) {
      if (!rec || typeof rec !== 'object' || Array.isArray(rec)) continue;
      const r = rec as Record<string, unknown>;
      const toCount = (v: unknown) =>
        typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;
      const bestRaw =
        typeof r.bestStars === 'number' && Number.isFinite(r.bestStars)
          ? Math.floor(r.bestStars)
          : undefined;
      safe[id] = {
        wins: toCount(r.wins),
        losses: toCount(r.losses),
        draws: toCount(r.draws),
        beatenFriendly: Boolean(r.beatenFriendly),
        beatenChallenge: Boolean(r.beatenChallenge),
        ...(bestRaw !== undefined
          ? { bestStars: Math.min(3, Math.max(0, bestRaw)) as 0 | 1 | 2 | 3 }
          : {}),
        ...(typeof r.lastPlayedAt === 'number' && Number.isFinite(r.lastPlayedAt)
          ? { lastPlayedAt: r.lastPlayedAt }
          : {}),
      };
    }
    return safe;
  } catch {
    return {};
  }
}

export function recordBotGameResult(
  botId: string,
  result: BotResult,
  mode: BotAssistMode,
  starsEarned?: 1 | 2 | 3
): BotStatsMap {
  const stats = loadBotStats();
  const prev: BotRecord = stats[botId] ?? {
    wins: 0,
    losses: 0,
    draws: 0,
    beatenFriendly: false,
    beatenChallenge: false,
    bestStars: 0,
  };
  const prevStars = getBotBestStars(prev);
  const nextStars: BotStars =
    result === 'win'
      ? (Math.max(prevStars, starsEarned ?? (mode === 'challenge' ? 3 : 2)) as BotStars)
      : prevStars;
  const nextRecord: BotRecord = {
    wins: prev.wins + (result === 'win' ? 1 : 0),
    losses: prev.losses + (result === 'loss' ? 1 : 0),
    draws: prev.draws + (result === 'draw' ? 1 : 0),
    beatenFriendly: prev.beatenFriendly || result === 'win',
    beatenChallenge: prev.beatenChallenge || (result === 'win' && mode === 'challenge'),
    bestStars: nextStars,
    lastPlayedAt: Date.now(),
  };
  const next: BotStatsMap = { ...stats, [botId]: nextRecord };
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(BOT_STATS_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}

export async function deleteGameRecord(id: string): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    try {
      const existing = await listGameRecords();
      localStorage.setItem(
        FALLBACK_GAMES_KEY,
        JSON.stringify(existing.filter((r) => r.id !== id))
      );
    } catch {
      // ignore
    }
  }
}

export async function loadCustomSoundPack(): Promise<StoredCustomSoundPack | null> {
  if (typeof window === 'undefined') return null;
  try {
    const db = await openDb();
    const record = await new Promise<StoredCustomSoundPack | null>((resolve, reject) => {
      const tx = db.transaction(CUSTOM_SOUNDS_STORE, 'readonly');
      const req = tx.objectStore(CUSTOM_SOUNDS_STORE).get(CUSTOM_SOUND_PACK_KEY);
      req.onsuccess = () => resolve((req.result as StoredCustomSoundPack | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return record;
  } catch {
    return null;
  }
}

export async function saveCustomSoundPack(pack: StoredCustomSoundPack): Promise<void> {
  if (typeof window === 'undefined') return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(CUSTOM_SOUNDS_STORE, 'readwrite');
    tx.objectStore(CUSTOM_SOUNDS_STORE).put(pack, CUSTOM_SOUND_PACK_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function deleteCustomSoundPack(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(CUSTOM_SOUNDS_STORE, 'readwrite');
      tx.objectStore(CUSTOM_SOUNDS_STORE).delete(CUSTOM_SOUND_PACK_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

/**
 * Local-first backup format. Everything a user would miss if browser storage
 * were cleared lives here: preferences, saved reviews, stars, puzzle/lesson progress.
 */
export interface BackupPayload {
  format: 'project-brilliant-backup';
  version: 1;
  exportedAt: number;
  preferences: UserPreferences;
  playSetup: PlaySetupPrefs;
  botStats: BotStatsMap;
  puzzleStats: PuzzleStats;
  lessonProgress: LessonProgressMap;
  savedGames: StoredGameRecord[];
}

export async function buildBackup(): Promise<BackupPayload> {
  // API keys and BYOK endpoints are device-local secrets; never export them in backups.
  const { byokCoach: _byokCoach, byokTts: _byokTts, ...safePreferences } = loadPreferences();
  return {
    format: 'project-brilliant-backup',
    version: 1,
    exportedAt: Date.now(),
    preferences: safePreferences,
    playSetup: loadPlaySetup(),
    botStats: loadBotStats(),
    puzzleStats: loadPuzzleStats(),
    lessonProgress: loadLessonProgress(),
    savedGames: await listGameRecords(),
  };
}

export async function replaceGameRecords(records: StoredGameRecord[]): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.clear();
      for (const record of records) store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    try {
      localStorage.setItem(FALLBACK_GAMES_KEY, JSON.stringify(records));
    } catch {
      // ignore storage quota errors
    }
  }
}

export async function applyBackup(raw: unknown): Promise<void> {
  if (!raw || typeof raw !== 'object') throw new Error('Backup file is not valid JSON.');
  const data = raw as Partial<BackupPayload>;
  if (data.format !== 'project-brilliant-backup' || data.version !== 1) {
    throw new Error('This is not a Project Brilliant backup file.');
  }
  if (data.preferences && typeof data.preferences === 'object') {
    // Backups never carry API keys; strip any keys present in older/foreign backup files.
    const {
      byokCoach: _byokCoach,
      byokTts: _byokTts,
      ...importedPrefs
    } = data.preferences as Partial<UserPreferences>;
    savePreferences({ ...DEFAULT_PREFERENCES, ...importedPrefs });
  }
  if (data.playSetup && typeof data.playSetup === 'object') {
    savePlaySetup({ ...DEFAULT_PLAY_SETUP, ...data.playSetup });
  }
  if (data.botStats && typeof data.botStats === 'object') {
    try {
      localStorage.setItem(BOT_STATS_KEY, JSON.stringify(data.botStats));
    } catch {
      // ignore storage quota errors
    }
  }
  if (data.puzzleStats && typeof data.puzzleStats === 'object') {
    savePuzzleStats({ ...DEFAULT_PUZZLE_STATS, ...data.puzzleStats });
  }
  if (data.lessonProgress && typeof data.lessonProgress === 'object') {
    try {
      localStorage.setItem(LESSON_PROGRESS_KEY, JSON.stringify(data.lessonProgress));
    } catch {
      // ignore storage quota errors
    }
  }
  if (Array.isArray(data.savedGames)) {
    await replaceGameRecords(data.savedGames);
  }
}

export async function getStorageSummary(): Promise<{ games: number; bytes: number }> {
  const games = await listGameRecords();
  let bytes = 0;
  if (typeof window !== 'undefined') {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key) bytes += (key.length + (localStorage.getItem(key)?.length ?? 0)) * 2;
    }
    try {
      bytes += new Blob([JSON.stringify(games)]).size;
    } catch {
      bytes += JSON.stringify(games).length * 2;
    }
  }
  return { games: games.length, bytes };
}

export async function clearAllLocalData(): Promise<void> {
  if (typeof window === 'undefined') return;
  for (const key of [
    PREFS_KEY,
    PIECE_DEFAULT_MIGRATION_KEY,
    SOUND_MIGRATION_KEY,
    FALLBACK_GAMES_KEY,
    PLAY_SETUP_KEY,
    BOT_STATS_KEY,
    PUZZLE_STATS_KEY,
    LESSON_PROGRESS_KEY,
  ]) {
    try {
      localStorage.removeItem(key);
    } catch {
      // ignore
    }
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_NAME, CUSTOM_SOUNDS_STORE], 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.objectStore(CUSTOM_SOUNDS_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
  await clearAllTtsCache();
}
