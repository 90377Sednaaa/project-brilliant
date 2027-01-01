'use client';

import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  CLASSIFICATION_META,
  REVIEW_DEPTH_PRESETS,
  SAMPLE_GAME_PGN,
  applyMoveToFen,
  buildParsedMoveFromFen,
  classifyVariationMove,
  computeMaterialFromFen,
  evalToWinProbability,
  formatScore,
  getCheckColorForFen,
  getLegalDests,
  getNextReviewStopPly,
  getPrevReviewStopPly,
  getReviewStopPlies,
  inspectPositionForReview,
  normalizeFenPositionKey,
  parsePgnGame,
  uciLineToSan,
  winProbForColor,
  type AnalyzedMove,
  type Color,
  type EngineEvalResult,
  type EngineLine,
  type EngineScore,
  type GameReviewSummary,
  type ImportedGame,
  type MoveClassification,
  type ParsedMove,
  type PromotionPiece,
  type StockfishVariant,
} from '@project-brilliant/chess-core';
import {
  BarChart3,
  Check,
  ChevronDown,
  Copy,
  Cpu,
  Crosshair,
  Download,
  GitBranch,
  Keyboard,
  Loader2,
  MoreHorizontal,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { RELEASES_PAGE_URL, REPO_URL } from '@/lib/app-update';
import { audioEngine } from '@/lib/audio-engine';
import {
  STOCKFISH_VARIANT_META,
  StockfishWasmEngine,
  acquireStockfishWorker,
  releaseStockfishWorker,
  runClientGameReview,
  type ReviewProgress,
} from '@/lib/stockfish-engine';
import {
  DEFAULT_PREFERENCES,
  deleteGameRecord,
  listGameRecords,
  loadPreferences,
  saveGameRecord,
  savePreferences,
  type StoredGameRecord,
  type UserPreferences,
} from '@/lib/storage';
import { createTtsController, getKokoroState, getPiperState, resolveCoachGender } from '@/lib/tts-engine';
import { usePrefersReducedMotion } from '@/lib/use-reduced-motion';
import { getKeyMoments, isRetryableClassification } from '@/lib/review-insights';
import { useDialogFocusTrap } from './GameOverOverlay';
import { BrilliantLogo } from './BrilliantLogo';
import { ChessBoardStage, findKingSquare, type BoardArrow, type BoardKingBadge } from './ChessBoardStage';
import { resolvePieceAnimationPreset } from '@/lib/piece-animations';
import { ClassificationBadge } from './ClassificationBadge';
import { CoachCard } from './CoachCard';
import { DesktopBoardShell } from './DesktopBoardShell';
import { EvalBar, HorizontalEvalBar } from './EvalBar';
import { EmptyReviewState } from './EmptyReviewState';
import { EvalGraph } from './EvalGraph';
import { MobileAnalysisView } from './MobileAnalysisView';
import { MobileAppHeader, MobileHeaderAction } from './MobileAppHeader';
import { MobileBottomSheet } from './MobileBottomSheet';
import { MobileMorePage, type MoreDestination } from './MobileMorePage';
import { MobileReviewPlayer } from './MobileReviewPlayer';
import { MobileReviewSummary } from './MobileReviewSummary';
import { MobileTabBar, type MobileTabId } from './MobileTabBar';
import { MoveList } from './MoveList';
import { WorkspaceLoadingScreen } from './WorkspaceLoadingScreen';

const loadHistoryPage = () => import('./HistoryPage').then((m) => m.HistoryPage);
const loadImportHub = () => import('./ImportHub').then((m) => m.ImportHub);
const loadLessonsWorkspace = () => import('./LessonsWorkspace').then((m) => m.LessonsWorkspace);
const loadLocalPlayWorkspace = () => import('./LocalPlayWorkspace').then((m) => m.LocalPlayWorkspace);
const loadOpeningExplorerWorkspace = () =>
  import('./OpeningExplorerWorkspace').then((m) => m.OpeningExplorerWorkspace);
const loadPuzzleWorkspace = () => import('./PuzzleWorkspace').then((m) => m.PuzzleWorkspace);
const loadSettingsPanel = () => import('./SettingsPanel').then((m) => m.SettingsPanel);
const loadThemeCustomizer = () => import('./ThemeCustomizer').then((m) => m.ThemeCustomizer);

const preloadedViews = new Set<string>();
function preloadViewChunk(target: string): void {
  if (preloadedViews.has(target)) return;
  preloadedViews.add(target);
  switch (target) {
    case 'play':
      void loadLocalPlayWorkspace();
      break;
    case 'puzzles':
      void loadPuzzleWorkspace();
      break;
    case 'openings':
      void loadOpeningExplorerWorkspace();
      break;
    case 'import':
      void loadImportHub();
      break;
    case 'history':
      void loadHistoryPage();
      break;
    case 'lessons':
      void loadLessonsWorkspace();
      break;
    case 'themes':
      void loadThemeCustomizer();
      break;
    case 'settings':
      void loadSettingsPanel();
      break;
  }
}

const HistoryPage = dynamic(loadHistoryPage, {
  ssr: false,
  loading: () => <WorkspaceLoadingScreen />,
});
const ImportHub = dynamic(loadImportHub, {
  ssr: false,
  loading: () => <WorkspaceLoadingScreen />,
});
const LessonsWorkspace = dynamic(loadLessonsWorkspace, {
  ssr: false,
  loading: () => <WorkspaceLoadingScreen />,
});
const LocalPlayWorkspace = dynamic(loadLocalPlayWorkspace, {
  ssr: false,
  loading: () => <WorkspaceLoadingScreen />,
});
const OpeningExplorerWorkspace = dynamic(loadOpeningExplorerWorkspace, {
  ssr: false,
  loading: () => <WorkspaceLoadingScreen />,
});
const PuzzleWorkspace = dynamic(loadPuzzleWorkspace, {
  ssr: false,
  loading: () => <WorkspaceLoadingScreen />,
});
const SettingsPanel = dynamic(loadSettingsPanel, {
  ssr: false,
  loading: () => <WorkspaceLoadingScreen />,
});
const ThemeCustomizer = dynamic(loadThemeCustomizer, {
  ssr: false,
  loading: () => <WorkspaceLoadingScreen />,
});
import {
  BotGlyphIcon,
  CloseIcon,
  CustomPuzzlesIcon,
  DailyPuzzleIcon,
  FirstIcon,
  FlipBoardIcon,
  GameReviewCtaIcon,
  HistoryIcon,
  ImportIcon,
  LastIcon,
  LearnIcon,
  NextIcon,
  OpeningsIcon,
  PassPlayIcon,
  PauseGlyphIcon,
  PlayFriendIcon,
  PlayGlyphIcon,
  PlayIcon,
  PrevIcon,
  PuzzleIcon,
  PuzzleRushIcon,
  RematchIcon,
  ReviewIcon,
  SettingsIcon,
  SurvivalIcon,
  ThemesIcon,
} from './NavIcons';
import { PlayerBar } from './PlayerBar';
import { PromotionPicker } from './PromotionPicker';

type ViewId = 'review' | 'play' | 'puzzles' | 'lessons' | 'openings' | 'more' | 'import' | 'history' | 'themes' | 'settings';

/** Secondary destinations that live behind the bottom-bar "More" tab. */
const MORE_VIEWS: ReadonlySet<ViewId> = new Set<ViewId>(['lessons', 'import', 'history', 'themes', 'settings']);

const VIEW_IDS: ReadonlySet<ViewId> = new Set<ViewId>([
  'review',
  'play',
  'puzzles',
  'lessons',
  'openings',
  'more',
  'import',
  'history',
  'themes',
  'settings',
]);

import { readRoomCodeFromLocation } from '@/lib/friend-room';
import { runBackHandlers } from '@/lib/mobile-back';

function viewFromLocation(): ViewId {
  if (typeof window === 'undefined') return 'review';
  const raw = window.location.hash.replace(/^#\/?/, '').trim().split('?')[0] ?? '';
  return VIEW_IDS.has(raw as ViewId) ? (raw as ViewId) : 'review';
}

function pushViewHash(next: ViewId): void {
  if (typeof window === 'undefined') return;
  const hash = `#${next}`;
  if (window.location.hash !== hash) {
    // Remember where we came from so explicit "back" buttons can pop real history
    // instead of pushing a duplicate entry (which caused back-button loops).
    const from = viewFromLocation();
    window.history.pushState({ view: next, from }, '', hash);
  }
}

const STARTING_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

interface PendingPromotion {
  orig: string;
  dest: string;
  color: Color;
}

interface VariationMove {
  parsed: ParsedMove;
  fenBefore: string;
  fenAfter: string;
  from: string;
  to: string;
  san: string;
  uci: string;
  color: Color;
  moveNumber: number;
  isCapture: boolean;
  isCheck: boolean;
  isCheckmate: boolean;
  isCastle: boolean;
  isPromotion: boolean;
  /** True classification computed via `classifyVariationMove` once MultiPV before/after evals resolve. */
  classification?: MoveClassification;
  isDubiousBook?: boolean;
  evalAfterScore?: EngineScore;
  bestReplyLine?: EngineLine;
  bestMoveSan?: string;
  bestLineSan?: string[];
}

function hasAdequateEvalForClassify(ev: EngineEvalResult | undefined, fen: string): boolean {
  if (!ev || ev.lines.length === 0) return false;
  const insp = inspectPositionForReview(fen);
  if (insp.isTerminal) return true;
  if (ev.depth < 10) return false;
  return ev.lines.length >= 2 || insp.legalMoveCount <= 1;
}

interface VariationState {
  basePly: number;
  moves: VariationMove[];
  /** Number of moves currently applied in the variation (1..moves.length). */
  index: number;
}

interface RetrySolvedMove {
  fenAfter: string;
  from: string;
  to: string;
  san: string;
  uci: string;
  color: Color;
  isCapture: boolean;
  isCheck: boolean;
  isCheckmate: boolean;
  isCastle: boolean;
  isPromotion: boolean;
  isBest: boolean;
}

/** Interval (ms) between animated moves while Game Review is analyzing. */
const REVIEW_ANIM_STEP_MS = 95;
/** Faster catch-up interval once analysis is done and the board is finishing its playthrough. */
const REVIEW_ANIM_FAST_MS = 18;
/** Pause (ms) at the final position before returning to the starting position. */
const REVIEW_ANIM_RESET_PAUSE_MS = 110;

/**
 * Board side Game Review should open on: the reviewer's own color, never the
 * winner's. Bot/local games carry an explicit ViewerColor header; archive games
 * from a username are tagged on import; everything else defaults to White.
 */
function resolveReviewPerspective(game: ImportedGame): Color {
  const explicit = (game.headers['ViewerColor'] ?? '').trim().toLowerCase();
  if (explicit === 'white' || explicit === 'black') return explicit;
  const white = (game.white?.name ?? '').trim().toLowerCase();
  const black = (game.black?.name ?? '').trim().toLowerCase();
  if (black === 'you' && white !== 'you') return 'black';
  if (white === 'you' && black !== 'you') return 'white';
  return 'white';
}

export function BrilliantApp() {
  const [view, setView] = useState<ViewId>('review');
  const [prefs, setPrefs] = useState<UserPreferences>(DEFAULT_PREFERENCES);
  const [savedRecords, setSavedRecords] = useState<StoredGameRecord[]>([]);

  const [game, setGame] = useState<ImportedGame | null>(null);
  const [review, setReview] = useState<GameReviewSummary | null>(null);
  const [currentPly, setCurrentPly] = useState<number>(0);
  const [orientation, setOrientation] = useState<Color>('white');
  const [isPlayingAuto, setIsPlayingAuto] = useState(false);
  /** Target stop ply when Chess.com-style "Next" is auto-playing through routine moves. */
  const [smartNextTargetPly, setSmartNextTargetPly] = useState<number | null>(null);

  const [reviewing, setReviewing] = useState(false);
  /** True once Stockfish finished; the board keeps playing through the moves before resetting. */
  const [analysisDone, setAnalysisDone] = useState(false);
  /** Ply currently shown on the board while the analyzing playthrough animation runs. */
  const [animPly, setAnimPly] = useState(0);
  const [progress, setProgress] = useState<ReviewProgress | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [liveEvalByPly, setLiveEvalByPly] = useState<Map<number, EngineScore>>(new Map());
  const [liveLineByPly, setLiveLineByPly] = useState<Map<number, EngineLine>>(new Map());
  const [mobileSubMode, setMobileSubMode] = useState<'game-review' | 'analysis'>('game-review');
  const [liveEvalLoading, setLiveEvalLoading] = useState(false);
  const [bestHintOn, setBestHintOn] = useState(false);
  const [isCompact, setIsCompact] = useState(false);
  const reducedMotion = usePrefersReducedMotion();
  const animCfg = resolvePieceAnimationPreset(prefs);
  const moveAnimMs = animCfg.enabled ? animCfg.preset.durationMs : 0;

  const [retryState, setRetryState] = useState<'idle' | 'active' | 'success' | 'wrong'>('idle');
  const [retrySolved, setRetrySolved] = useState<RetrySolvedMove | null>(null);
  const [retryChecking, setRetryChecking] = useState(false);
  const [variation, setVariation] = useState<VariationState | null>(null);
  const [variationEval, setVariationEval] = useState<EngineScore | null>(null);
  const [variationLine, setVariationLine] = useState<EngineLine | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speechPhase, setSpeechPhase] = useState<'idle' | 'generating' | 'speaking'>('idle');

  const [pendingPromotion, setPendingPromotion] = useState<PendingPromotion | null>(null);
  const [boardSyncNonce, setBoardSyncNonce] = useState(0);
  /** Primary tab (or 'more') to return to when backing out of a More destination. */
  const [moreReturnView, setMoreReturnView] = useState<ViewId>('more');
  /** True while Play is showing an active match (hides the bottom tab bar). */
  const [playImmersive, setPlayImmersive] = useState(false);
  /** True while Lessons is running an active interactive lesson (hides mobile chrome). */
  const [lessonImmersive, setLessonImmersive] = useState(false);
  const [openingsImmersive, setOpeningsImmersive] = useState(false);
  /** Desktop left rail hover flyout state + deep-link triggers for Play/Puzzles sub-items. */
  const [openFlyout, setOpenFlyout] = useState<'play' | 'review' | 'puzzles' | 'learn' | 'more' | null>(null);
  const flyoutCloseTimerRef = useRef<number | null>(null);
  const [requestedPlayMode, setRequestedPlayMode] = useState<{ mode: 'bots' | 'local' | 'friend'; nonce: number } | null>(null);
  const [initialRoomCode, setInitialRoomCode] = useState<string | null>(null);
  const [requestedPuzzleNav, setRequestedPuzzleNav] = useState<{
    mode: 'rated' | 'daily' | 'rush-3m' | 'rush-5m' | 'survival';
    openFilters?: boolean;
    nonce: number;
  } | null>(null);
  const flyoutNonceRef = useRef(0);

  const openSidebarFlyout = useCallback((id: 'play' | 'review' | 'puzzles' | 'learn' | 'more') => {
    if (flyoutCloseTimerRef.current !== null) {
      window.clearTimeout(flyoutCloseTimerRef.current);
      flyoutCloseTimerRef.current = null;
    }
    setOpenFlyout(id);
  }, []);

  const scheduleCloseSidebarFlyout = useCallback(() => {
    if (flyoutCloseTimerRef.current !== null) {
      window.clearTimeout(flyoutCloseTimerRef.current);
    }
    flyoutCloseTimerRef.current = window.setTimeout(() => {
      setOpenFlyout(null);
      flyoutCloseTimerRef.current = null;
    }, 130);
  }, []);

  useEffect(() => {
    if (!openFlyout) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenFlyout(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openFlyout]);

  useEffect(() => {
    return () => {
      if (flyoutCloseTimerRef.current !== null) {
        window.clearTimeout(flyoutCloseTimerRef.current);
      }
    };
  }, []);
  const [summaryExpanded, setSummaryExpanded] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  /** Mobile Explain expands the coach bubble text (always visible feedback, even without TTS). */
  const [coachExpanded, setCoachExpanded] = useState(false);
  const [ttsNotice, setTtsNotice] = useState<string | null>(null);
  const [desktopSummaryOpen, setDesktopSummaryOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [guidedKeyMoments, setGuidedKeyMoments] = useState(true);
  const [reviewMoreOpen, setReviewMoreOpen] = useState(false);
  const [mobileReviewMoreOpen, setMobileReviewMoreOpen] = useState(false);
  const desktopSummaryRef = useRef<HTMLDivElement | null>(null);
  const shortcutsRef = useRef<HTMLDivElement | null>(null);
  const reviewMoreRef = useRef<HTMLDivElement | null>(null);
  const reviewMoreButtonRef = useRef<HTMLButtonElement | null>(null);
  useDialogFocusTrap(desktopSummaryRef, desktopSummaryOpen);
  useDialogFocusTrap(shortcutsRef, shortcutsOpen);

  const currentPlyRef = useRef(currentPly);
  currentPlyRef.current = currentPly;
  const preReviewPlyRef = useRef(0);

  const engineRef = useRef<StockfishWasmEngine | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const liveEngineRef = useRef<StockfishWasmEngine | null>(null);
  const liveAbortRef = useRef<AbortController | null>(null);
  const evalCacheRef = useRef<Map<string, EngineEvalResult>>(new Map());
  const retryAbortRef = useRef<AbortController | null>(null);
  const retrySeqRef = useRef(0);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  const storeEvalCache = useCallback((ev: EngineEvalResult) => {
    const key = normalizeFenPositionKey(ev.fen);
    const existing = evalCacheRef.current.get(key);
    if (existing) {
      if (existing.lines.length > ev.lines.length && existing.depth >= ev.depth) return;
      if (existing.lines.length === ev.lines.length && existing.depth > ev.depth) return;
    }
    evalCacheRef.current.set(key, ev);
    while (evalCacheRef.current.size > 400) {
      const oldest = evalCacheRef.current.keys().next().value;
      if (oldest === undefined) break;
      evalCacheRef.current.delete(oldest);
    }
  }, []);

  const cancelRetryCheck = useCallback(() => {
    retrySeqRef.current += 1;
    retryAbortRef.current?.abort();
    retryAbortRef.current = null;
    setRetryChecking(false);
  }, []);

  const ttsRef = useRef<ReturnType<typeof createTtsController> | null>(null);
  if (!ttsRef.current && typeof window !== 'undefined') {
    ttsRef.current = createTtsController(() => prefsRef.current.byokTts);
  }

  useEffect(() => {
    const loaded = loadPreferences();
    setPrefs(loaded);
    audioEngine.setPack(loaded.soundPackId);
    void listGameRecords().then(setSavedRecords);
    return () => {
      abortRef.current?.abort();
      liveAbortRef.current?.abort();
      retrySeqRef.current += 1;
      retryAbortRef.current?.abort();
      retryAbortRef.current = null;
      releaseStockfishWorker(engineRef.current);
      releaseStockfishWorker(liveEngineRef.current);
      engineRef.current = null;
      liveEngineRef.current = null;
      ttsRef.current?.stopAll();
    };
  }, []);

  const updatePrefs = useCallback((patch: Partial<UserPreferences>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      savePreferences(next);
      if (patch.soundPackId) audioEngine.setPack(patch.soundPackId);
      if (patch.stockfishVariant && patch.stockfishVariant !== prev.stockfishVariant) {
        if (engineRef.current && engineRef.current.variant !== patch.stockfishVariant) {
          releaseStockfishWorker(engineRef.current);
          engineRef.current = null;
        }
        if (liveEngineRef.current && liveEngineRef.current.variant !== patch.stockfishVariant) {
          releaseStockfishWorker(liveEngineRef.current);
          liveEngineRef.current = null;
        }
        evalCacheRef.current.clear();
      }
      return next;
    });
  }, []);

  // Idle-prefetch primary tab chunks so switching tabs on mobile/Android feels instant
  // without flashing the WorkspaceLoadingScreen. Skipped when Save-Data is enabled on web.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (!Capacitor.isNativePlatform() && conn?.saveData) return;

    const queue = ['play', 'puzzles', 'openings', 'import', 'history'];
    let idx = 0;
    let cancelled = false;
    let timerId: number | null = null;
    let idleId: number | null = null;
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    const runNext = () => {
      if (cancelled || idx >= queue.length) return;
      preloadViewChunk(queue[idx++]!);
      if (idx < queue.length) {
        if (typeof win.requestIdleCallback === 'function') {
          idleId = win.requestIdleCallback(runNext, { timeout: 1200 });
        } else {
          timerId = window.setTimeout(runNext, 280);
        }
      }
    };

    timerId = window.setTimeout(() => {
      if (typeof win.requestIdleCallback === 'function') {
        idleId = win.requestIdleCallback(runNext, { timeout: 1500 });
      } else {
        runNext();
      }
    }, Capacitor.isNativePlatform() ? 500 : 1200);

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
      if (idleId !== null) win.cancelIdleCallback?.(idleId);
    };
  }, []);

  // Pre-load the active downloadable neural voice in its worker (from browser cache) when idle.
  useEffect(() => {
    const runWarm = () => {
      if (prefs.ttsTier === 'kokoro' && getKokoroState().downloaded) {
        ttsRef.current?.kokoro.warmup();
      } else if (prefs.ttsTier === 'piper' && getPiperState().downloaded) {
        (ttsRef.current?.piper as unknown as { warmup?: () => void } | undefined)?.warmup?.();
      }
    };
    if (prefs.ttsTier !== 'kokoro' && prefs.ttsTier !== 'piper') return;
    if (typeof window === 'undefined') return;
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof win.requestIdleCallback === 'function') {
      const id = win.requestIdleCallback(runWarm, { timeout: 1500 });
      return () => win.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(runWarm, 900);
    return () => window.clearTimeout(timer);
  }, [prefs.ttsTier]);

  // Background pre-fetch upcoming Game Review opening chunks for neural/cloud TTS so stepping
  // and Explain start playback promptly without clogging the single-threaded WASM worker.
  useEffect(() => {
    if (!review || reviewing || !prefs.ttsEnabled || smartNextTargetPly !== null || isPlayingAuto) return;
    if (prefs.ttsTier !== 'kokoro' && prefs.ttsTier !== 'piper' && prefs.ttsTier !== 'byok') return;
    const currentMove = review.moves.find((m) => m.ply === currentPly);
    const nextMove = review.moves.find((m) => m.ply === currentPly + 1);
    const jobs: Array<{ text: string; maxChunks: number }> = [];
    if (currentMove?.coach?.spokenText) {
      jobs.push({ text: currentMove.coach.spokenText, maxChunks: 2 });
    } else if (currentMove?.coach?.headline && currentMove?.coach?.explanation) {
      jobs.push({ text: `${currentMove.coach.headline}. ${currentMove.coach.explanation}`, maxChunks: 2 });
    }
    if (nextMove?.coach?.spokenText) {
      jobs.push({ text: nextMove.coach.spokenText, maxChunks: 1 });
    }
    if (jobs.length === 0) return;
    const tier = prefs.ttsTier;
    const voiceId = prefs.ttsVoiceId;
    const timer = window.setTimeout(() => {
      ttsRef.current?.cancelPrefetch();
      for (const job of jobs) ttsRef.current?.prefetch(tier, job.text, voiceId, job.maxChunks);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [review, reviewing, currentPly, prefs.ttsEnabled, prefs.ttsTier, prefs.ttsVoiceId, smartNextTargetPly, isPlayingAuto]);

  const speakSeqRef = useRef(0);

  const speakText = useCallback((text: string, force = false) => {
    const ctrl = ttsRef.current;
    if (!ctrl || !text) return;
    if (!force && !prefsRef.current.ttsEnabled) return;
    const seq = ++speakSeqRef.current;
    ctrl.stopAll();
    setTtsNotice(null);
    setIsSpeaking(true);
    setSpeechPhase('generating');
    const tier = prefsRef.current.ttsTier;
    const reportFailure = (err: unknown) => {
      if (speakSeqRef.current !== seq) return;
      const message = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
      if (/abort|cancel|stop/i.test(message)) return;
      setIsSpeaking(false);
      setSpeechPhase('idle');
      if (tier === 'byok') {
        setTtsNotice('Cloud TTS failed. Check your API key, model and endpoint in Settings.');
      } else {
        setTtsNotice(message || 'Voice playback failed. Try another voice in Settings.');
      }
    };
    const adapter = ctrl.getAdapter(tier);
    void adapter
      .speak(text, {
        voiceId: prefsRef.current.ttsVoiceId,
        rate: prefsRef.current.ttsRate,
        onStart: () => {
          if (speakSeqRef.current === seq) setSpeechPhase('speaking');
        },
        onEnd: () => {
          if (speakSeqRef.current === seq) {
            setIsSpeaking(false);
            setSpeechPhase('idle');
          }
        },
        onError: (err) => {
          reportFailure(err);
        },
      })
      .catch(reportFailure)
      .finally(() => {
        if (speakSeqRef.current === seq) {
          setIsSpeaking(false);
          setSpeechPhase('idle');
        }
      });
  }, []);

  const prefetchText = useCallback((text: string) => {
    if (!text || !prefsRef.current.ttsEnabled) return;
    ttsRef.current?.prefetch(prefsRef.current.ttsTier, text, prefsRef.current.ttsVoiceId, 1);
  }, []);

  const stopSpeak = useCallback(() => {
    speakSeqRef.current += 1;
    ttsRef.current?.stopAll();
    setIsSpeaking(false);
    setSpeechPhase('idle');
  }, []);

  const navigateTo = useCallback(
    (next: ViewId) => {
      setIsPlayingAuto(false);
      setSmartNextTargetPly(null);
      stopSpeak();
      setPendingPromotion(null);
      setDesktopSummaryOpen(false);
      setMobileReviewMoreOpen(false);
      pushViewHash(next);
      setView(next);
    },
    [stopSpeak]
  );

  /** Navigate without growing history (used by no-history back fallbacks). */
  const replaceView = useCallback(
    (next: ViewId) => {
      if (typeof window !== 'undefined') {
        const hash = `#${next}`;
        if (window.location.hash !== hash) {
          window.history.replaceState({ view: next, from: null }, '', hash);
        }
      }
      setIsPlayingAuto(false);
      setSmartNextTargetPly(null);
      stopSpeak();
      setPendingPromotion(null);
      setDesktopSummaryOpen(false);
      setShortcutsOpen(false);
      setMobileReviewMoreOpen(false);
      setReviewMoreOpen(false);
      setOpenFlyout(null);
      setView(next);
    },
    [stopSpeak]
  );

  // Hash-based history: gives web/Android back a real in-app stack and makes
  // primary views deep-linkable (e.g. #settings, #puzzles) without a router.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!window.location.hash) {
      const urlRoom = readRoomCodeFromLocation();
      if (urlRoom) {
        setInitialRoomCode(urlRoom);
        flyoutNonceRef.current += 1;
        setRequestedPlayMode({ mode: 'friend', nonce: flyoutNonceRef.current });
        setView('play');
      } else {
        window.history.replaceState({ view: 'review', from: null }, '', '#review');
      }
    } else {
      const initial = viewFromLocation();
      const urlRoom = readRoomCodeFromLocation();
      window.history.replaceState(
        { view: urlRoom ? 'play' : initial, from: null },
        '',
        window.location.hash
      );
      if (urlRoom) {
        setInitialRoomCode(urlRoom);
        flyoutNonceRef.current += 1;
        setRequestedPlayMode({ mode: 'friend', nonce: flyoutNonceRef.current });
        setView('play');
      } else if (initial !== 'review') {
        setView(initial);
      }
    }
    const syncFromHistory = () => {
      setIsPlayingAuto(false);
      setSmartNextTargetPly(null);
      setPendingPromotion(null);
      setDesktopSummaryOpen(false);
      setShortcutsOpen(false);
      setMobileReviewMoreOpen(false);
      setReviewMoreOpen(false);
      setOpenFlyout(null);
      const urlRoom = readRoomCodeFromLocation();
      if (urlRoom) {
        setInitialRoomCode(urlRoom);
        flyoutNonceRef.current += 1;
        setRequestedPlayMode({ mode: 'friend', nonce: flyoutNonceRef.current });
        setView('play');
        return;
      }
      setView(viewFromLocation());
    };
    window.addEventListener('popstate', syncFromHistory);
    window.addEventListener('hashchange', syncFromHistory);
    return () => {
      window.removeEventListener('popstate', syncFromHistory);
      window.removeEventListener('hashchange', syncFromHistory);
    };
  }, []);

  // Register the offline service worker on production WEB builds only.
  // Skip in dev (avoid caching unhashed Turbopack chunks) and skip in Capacitor
  // native apps (assets are already bundled locally on disk; SW adds IPC overhead).
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    if (process.env.NODE_ENV !== 'production' || Capacitor.isNativePlatform()) {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .catch(() => undefined);
      if ('caches' in window) {
        caches
          .keys()
          .then((keys) =>
            Promise.all(keys.filter((k) => k.startsWith('pb-shell-')).map((k) => caches.delete(k)))
          )
          .catch(() => undefined);
      }
      return;
    }
    if (window.location.protocol !== 'https:' && window.location.hostname !== 'localhost') return;
    const timer = window.setTimeout(() => {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, []);

  // Push a More destination while remembering which tab (including 'more') to return to.
  const openMorePage = useCallback(
    (target: MoreDestination) => {
      setMoreReturnView((prev) => (MORE_VIEWS.has(view) ? prev : view));
      navigateTo(target);
    },
    [view, navigateTo]
  );

  const handleMoreBack = useCallback(() => {
    // Pop real history when the previous entry is the view we came from, so
    // tapping back never pushes a duplicate entry that hardware back can loop on.
    if (typeof window !== 'undefined') {
      const state = window.history.state as { from?: string | null } | null;
      if (typeof state?.from === 'string') {
        window.history.back();
        return;
      }
    }
    replaceView(moreReturnView);
  }, [moreReturnView, replaceView]);

  // Desktop uses the left sidebar instead of the mobile-only More hub.
  useEffect(() => {
    if (view !== 'more') return;
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = () => {
      if (mq.matches) navigateTo('review');
    };
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [view, navigateTo]);

  const cancelPromotion = useCallback(() => {
    setPendingPromotion(null);
    setBoardSyncNonce((n) => n + 1);
  }, []);


  const analyzedByPly = useMemo(() => {
    const map = new Map<number, AnalyzedMove>();
    if (review) {
      for (const m of review.moves) map.set(m.ply, m);
    }
    return map;
  }, [review]);

  const gameMoves = game?.moves ?? [];
  const gameInitialFen = game?.initialFen ?? STARTING_FEN;
  const currentMove = currentPly > 0 ? gameMoves[currentPly - 1] : undefined;
  const currentAnalyzed = analyzedByPly.get(currentPly);

  const inVariation = variation !== null && variation.index > 0;
  const currentVarMove = inVariation ? variation.moves[variation.index - 1] : undefined;
  const variationEvaluating = Boolean(
    inVariation &&
      currentVarMove &&
      !currentVarMove.isCheckmate &&
      !currentVarMove.classification
  );
  /** Retry keeps the pre-mistake position and mover pinned through active + wrong + checking. */
  const isRetryActive = retryState === 'active' || retryState === 'wrong';
  const retrySolvedMove = retryState === 'success' ? retrySolved : null;

  const exitVariation = useCallback(() => {
    setVariation(null);
    setVariationEval(null);
    setVariationLine(null);
  }, []);

  const activeFen = useMemo(() => {
    if (isRetryActive && currentMove) return currentMove.fenBefore;
    if (currentVarMove) return currentVarMove.fenAfter;
    if (retrySolvedMove) return retrySolvedMove.fenAfter;
    return currentMove ? currentMove.fenAfter : gameInitialFen;
  }, [isRetryActive, retrySolvedMove, currentMove, currentVarMove, gameInitialFen]);

  const activeDests = useMemo(() => getLegalDests(activeFen), [activeFen]);
  const activeTurnColor: Color = activeFen.split(' ')[1] === 'b' ? 'black' : 'white';

  const currentScore = useMemo<EngineScore>(() => {
    // After a successful retry, show the evaluation of the pre-mistake position
    // (the best move keeps it), or mate when the retry delivers checkmate.
    if (retrySolvedMove) {
      if (retrySolvedMove.isCheckmate) {
        return { type: 'mate', value: retrySolvedMove.color === 'white' ? 1 : -1 };
      }
      if (currentAnalyzed) return currentAnalyzed.evalBefore;
    }
    // While exploring a "what-if" variation, follow live Stockfish evaluation for that line.
    if (inVariation) {
      if (currentVarMove?.isCheckmate) {
        return { type: 'mate', value: currentVarMove.color === 'white' ? 1 : -1 };
      }
      if (currentVarMove?.evalAfterScore) return currentVarMove.evalAfterScore;
      if (variationEval) return variationEval;
      return { type: 'cp', value: 0 };
    }
    // While the analyzing playthrough runs, follow the eval of the animated position.
    const scoreMove = reviewing ? (animPly > 0 ? gameMoves[animPly - 1] : undefined) : currentMove;
    const scorePly = reviewing ? animPly : currentPly;
    if (scoreMove?.isCheckmate) {
      return { type: 'mate', value: scoreMove.color === 'white' ? 1 : -1 };
    }
    if (review?.evalSeries[scorePly]) return review.evalSeries[scorePly].score;
    const live = liveEvalByPly.get(scorePly);
    if (live) return live;
    return { type: 'cp', value: 0 };
  }, [
    retrySolvedMove,
    currentAnalyzed,
    inVariation,
    currentVarMove,
    variationEval,
    currentMove,
    currentPly,
    review,
    liveEvalByPly,
    reviewing,
    animPly,
    gameMoves,
  ]);

  const hasEval = useMemo(() => {
    if (retrySolvedMove) return Boolean(currentAnalyzed || retrySolvedMove.isCheckmate);
    if (inVariation) {
      return Boolean(currentVarMove?.evalAfterScore || variationEval || currentVarMove?.isCheckmate);
    }
    return Boolean(review || reviewing || liveEvalByPly.has(currentPly) || currentMove?.isCheckmate);
  }, [retrySolvedMove, currentAnalyzed, inVariation, variationEval, currentVarMove, review, reviewing, liveEvalByPly, currentPly, currentMove]);

  const buildVariationFenHistory = useCallback(
    (basePly: number, varMoves: VariationMove[], upToIndex: number): string[] => {
      if (!game) return [];
      return [
        game.initialFen,
        ...game.moves.slice(0, basePly).map((m) => m.fenAfter),
        ...varMoves.slice(0, upToIndex).map((m) => m.fenAfter),
      ];
    },
    [game]
  );

  // Real-time evaluation: whenever the viewed position changes (either in an unreviewed game
  // OR while exploring a "what-if" variation), stream Stockfish lines into the Eval Bar live
  // and classify What-If moves using the full MultiPV-2 `classifyVariationMove` pipeline.
  useEffect(() => {
    if (!game || view !== 'review' || reviewing) {
      setLiveEvalLoading(false);
      return;
    }

    if (inVariation) {
      if (!currentVarMove || currentVarMove.isCheckmate) {
        setLiveEvalLoading(false);
        return;
      }
      if (currentVarMove.classification && currentVarMove.evalAfterScore) {
        setVariationEval(currentVarMove.evalAfterScore);
        setVariationLine(currentVarMove.bestReplyLine ?? null);
        setLiveEvalLoading(false);
        return;
      }
    } else {
      if (review?.evalSeries[currentPly] || currentMove?.isCheckmate) {
        setLiveEvalLoading(false);
        return;
      }
      // Reuse cached depth-14+ line without restarting Stockfish
      const cachedLine = liveLineByPly.get(currentPly);
      if (cachedLine && cachedLine.depth >= 14) {
        setLiveEvalLoading(false);
        return;
      }
    }

    const ctrl = new AbortController();
    liveAbortRef.current?.abort();
    liveAbortRef.current = ctrl;
    setLiveEvalLoading(true);
    const forVariation = inVariation;
    const varSnap = forVariation && variation && currentVarMove
      ? {
          basePly: variation.basePly,
          index: variation.index,
          move: currentVarMove,
          prevMove:
            variation.index >= 2
              ? variation.moves[variation.index - 2]?.parsed
              : variation.basePly > 0
                ? game.moves[variation.basePly - 1]
                : undefined,
          prevClass:
            variation.index >= 2
              ? variation.moves[variation.index - 2]?.classification
              : variation.basePly > 0
                ? analyzedByPly.get(variation.basePly)?.classification
                : undefined,
          fenHistory: buildVariationFenHistory(variation.basePly, variation.moves, variation.index),
        }
      : null;

    // Debounce slightly so rapid arrow-key/tap stepping doesn't thrash the engine worker
    const timer = window.setTimeout(() => {
      if (ctrl.signal.aborted) return;
      void (async () => {
        try {
          const activeVariant = prefsRef.current.stockfishVariant;
          if (!liveEngineRef.current || liveEngineRef.current.variant !== activeVariant) {
            if (liveEngineRef.current) releaseStockfishWorker(liveEngineRef.current);
            liveEngineRef.current = acquireStockfishWorker({ variant: activeVariant });
          }

          const liveMultiPv = Math.max(1, Math.min(5, Math.round(prefsRef.current.analysisMultiPv ?? 3)));
          const liveMaxSec = prefsRef.current.analysisMaxTimeSec ?? 5;
          const liveMovetimeMs = liveMaxSec > 0 ? liveMaxSec * 1000 : undefined;
          const liveTargetDepth = liveMaxSec === 0 ? 24 : 20;

          if (varSnap) {
            const { move: targetVarMove } = varSnap;

            // 1. Ensure we have an adequate MultiPV-2 evaluation of `fenBefore`
            const beforeKey = normalizeFenPositionKey(targetVarMove.fenBefore);
            let evalBeforeRes = evalCacheRef.current.get(beforeKey);
            if (!hasAdequateEvalForClassify(evalBeforeRes, targetVarMove.fenBefore)) {
              const beforeInsp = inspectPositionForReview(targetVarMove.fenBefore);
              if (beforeInsp.isDraw) {
                evalBeforeRes = {
                  fen: targetVarMove.fenBefore,
                  depth: 14,
                  lines: [{ multipv: 1, depth: 14, score: { type: 'cp', value: 0 }, pv: [] }],
                };
              } else {
                evalBeforeRes = await liveEngineRef.current.analyze({
                  fen: targetVarMove.fenBefore,
                  depth: 14,
                  multiPv: beforeInsp.legalMoveCount <= 1 ? 1 : 2,
                  signal: ctrl.signal,
                });
              }
              if (ctrl.signal.aborted) return;
              storeEvalCache(evalBeforeRes);
            }

            // 2. Ensure we have an evaluation of `fenAfter` (handling terminal draws without stalling)
            const afterKey = normalizeFenPositionKey(targetVarMove.fenAfter);
            const afterInsp = inspectPositionForReview(targetVarMove.fenAfter);
            let evalAfterRes = evalCacheRef.current.get(afterKey);

            if (afterInsp.isDraw) {
              evalAfterRes = {
                fen: targetVarMove.fenAfter,
                depth: 14,
                lines: [{ multipv: 1, depth: 14, score: { type: 'cp', value: 0 }, pv: [] }],
              };
              storeEvalCache(evalAfterRes);
              setVariationEval({ type: 'cp', value: 0 });
              setVariationLine(null);
            } else if (!hasAdequateEvalForClassify(evalAfterRes, targetVarMove.fenAfter) || (evalAfterRes?.depth ?? 0) < 14) {
              let lastProgressEmit = 0;
              evalAfterRes = await liveEngineRef.current.analyze({
                fen: targetVarMove.fenAfter,
                depth: 14,
                multiPv: afterInsp.legalMoveCount <= 1 ? 1 : 2,
                signal: ctrl.signal,
                onProgress: (line) => {
                  if (ctrl.signal.aborted || line.multipv !== 1) return;
                  if (line.depth < 6 && line.score.type !== 'mate') return;
                  const now = performance.now();
                  if (now - lastProgressEmit < 90) return;
                  lastProgressEmit = now;
                  const enriched: EngineLine =
                    line.pv.length > 0
                      ? { ...line, pvSan: uciLineToSan(targetVarMove.fenAfter, line.pv, 6) }
                      : line;
                  setVariationEval(enriched.score);
                  setVariationLine(enriched);
                },
              });
              if (ctrl.signal.aborted) return;
              storeEvalCache(evalAfterRes);
            }

            if (ctrl.signal.aborted || !evalBeforeRes || !evalAfterRes) return;

            const prevWasErr =
              varSnap.prevClass === 'blunder' ||
              varSnap.prevClass === 'mistake' ||
              varSnap.prevClass === 'miss';
            const cls = classifyVariationMove({
              move: targetVarMove.parsed,
              prevMove: varSnap.prevMove,
              fenHistory: varSnap.fenHistory,
              evalBefore: evalBeforeRes,
              evalAfter: evalAfterRes,
              prevMoveWasBlunderOrMistake: prevWasErr,
              playerRating:
                targetVarMove.color === 'white' ? game.white.rating : game.black.rating,
            });

            const topAfter = evalAfterRes.lines[0];
            const enrichedReply: EngineLine | undefined =
              topAfter && topAfter.pv.length > 0
                ? { ...topAfter, pvSan: uciLineToSan(targetVarMove.fenAfter, topAfter.pv, 6) }
                : topAfter;

            setVariationEval(cls.evalAfter);
            setVariationLine(enrichedReply ?? null);
            setVariation((prev) => {
              if (!prev || prev.basePly !== varSnap.basePly) return prev;
              const idx = varSnap.index - 1;
              const existing = prev.moves[idx];
              if (!existing || existing.fenAfter !== targetVarMove.fenAfter || existing.uci !== targetVarMove.uci) {
                return prev;
              }
              const nextMoves = prev.moves.slice();
              nextMoves[idx] = {
                ...existing,
                classification: cls.classification,
                isDubiousBook: cls.isDubiousBook,
                evalAfterScore: cls.evalAfter,
                bestReplyLine: enrichedReply,
                bestMoveSan: cls.bestMoveSan,
                bestLineSan: cls.bestLineSan,
              };
              return { ...prev, moves: nextMoves };
            });
            setLiveEvalLoading(false);
            return;
          }

          let lastProgressEmit = 0;
          const res = await liveEngineRef.current.analyze({
            fen: activeFen,
            depth: liveTargetDepth,
            multiPv: liveMultiPv,
            movetimeMs: liveMovetimeMs,
            signal: ctrl.signal,
            onProgress: (line) => {
              if (ctrl.signal.aborted || line.multipv !== 1) return;
              if (line.depth < 6 && line.score.type !== 'mate') return;
              const now = performance.now();
              if (now - lastProgressEmit < 90) return;
              lastProgressEmit = now;
              const enriched: EngineLine =
                line.pv.length > 0
                  ? { ...line, pvSan: uciLineToSan(activeFen, line.pv, 6) }
                  : line;
              setLiveEvalByPly((prev) => {
                const next = new Map(prev);
                next.set(currentPly, enriched.score);
                return next;
              });
              setLiveLineByPly((prev) => {
                const next = new Map(prev);
                next.set(currentPly, enriched);
                return next;
              });
            },
          });
          if (ctrl.signal.aborted) return;
          storeEvalCache(res);
          const top = res.lines[0];
          if (top) {
            const enriched: EngineLine =
              top.pv.length > 0
                ? { ...top, pvSan: uciLineToSan(activeFen, top.pv, 6) }
                : top;
            setLiveEvalByPly((prev) => {
              const next = new Map(prev);
              next.set(currentPly, enriched.score);
              return next;
            });
            setLiveLineByPly((prev) => {
              const next = new Map(prev);
              next.set(currentPly, enriched);
              return next;
            });
          }
          setLiveEvalLoading(false);
        } catch (err) {
          if (ctrl.signal.aborted) return;
          if (err instanceof Error && err.message.toLowerCase().includes('cancel')) return;
          setLiveEvalLoading(false);
        }
      })();
    }, forVariation ? 60 : 110);

    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
    // liveLineByPly intentionally omitted so streaming updates don't cancel the in-flight search
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    game,
    view,
    currentPly,
    activeFen,
    reviewing,
    review,
    currentMove?.isCheckmate,
    inVariation,
    currentVarMove?.isCheckmate,
    currentVarMove?.classification,
    variation?.basePly,
    variation?.index,
    prefs.stockfishVariant,
    prefs.analysisMaxTimeSec,
    prefs.analysisMultiPv,
  ]);

  const goToPly = useCallback(
    (ply: number, playAudio = true, opts?: { speak?: boolean; keepSmartNext?: boolean }) => {
      const moves = game?.moves ?? [];
      const clamped = Math.max(0, Math.min(moves.length, ply));
      if (!opts?.keepSmartNext) {
        setSmartNextTargetPly(null);
      }
      if (clamped === currentPly && !variation) return;
      cancelRetryCheck();
      setRetryState('idle');
      setRetrySolved(null);
      exitVariation();
      setCurrentPly(clamped);

      const mv = clamped > 0 ? moves[clamped - 1] : undefined;
      if (playAudio && mv) {
        audioEngine.playMove({
          isCapture: mv.isCapture,
          isCheck: mv.isCheck,
          isCheckmate: mv.isCheckmate,
          isCastle: mv.isCastle,
          isPromotion: mv.isPromotion,
        });
      }
      const shouldSpeak = opts?.speak ?? true;
      if (shouldSpeak && prefsRef.current.ttsEnabled && prefsRef.current.ttsAutoRead && review) {
        const a = review.moves.find((m) => m.ply === clamped);
        if (a) speakText(a.coach.spokenText);
      }
    },
    [game, currentPly, variation, exitVariation, review, speakText, cancelRetryCheck]
  );

  const stepPrev = useCallback(() => {
    setIsPlayingAuto(false);
    setSmartNextTargetPly(null);
    if (variation && variation.index > 0) {
      if (variation.index > 1) {
        const prevIdx = variation.index - 1;
        const mv = variation.moves[prevIdx - 1];
        setVariation({ ...variation, index: prevIdx });
        setVariationEval(mv?.evalAfterScore ?? null);
        setVariationLine(mv?.bestReplyLine ?? null);
        if (mv) {
          audioEngine.playMove({
            isCapture: mv.isCapture,
            isCheck: mv.isCheck,
            isCheckmate: mv.isCheckmate,
            isCastle: mv.isCastle,
            isPromotion: mv.isPromotion,
          });
        }
      } else {
        exitVariation();
      }
      return;
    }
    goToPly(currentPly - 1, true);
  }, [variation, exitVariation, goToPly, currentPly]);

  const stepNext = useCallback(() => {
    setIsPlayingAuto(false);
    setSmartNextTargetPly(null);
    if (variation && variation.index > 0) {
      if (variation.index < variation.moves.length) {
        const nextIdx = variation.index + 1;
        const mv = variation.moves[nextIdx - 1];
        setVariation({ ...variation, index: nextIdx });
        setVariationEval(mv?.evalAfterScore ?? null);
        setVariationLine(mv?.bestReplyLine ?? null);
        if (mv) {
          audioEngine.playMove({
            isCapture: mv.isCapture,
            isCheck: mv.isCheck,
            isCheckmate: mv.isCheckmate,
            isCastle: mv.isCastle,
            isPromotion: mv.isPromotion,
          });
        }
      }
      return;
    }
    goToPly(currentPly + 1, true);
  }, [variation, goToPly, currentPly]);

  // Chess.com-style Smart Next: auto-plays routine moves and stops at either side's
  // mistakes, inaccuracies, misses, blunders, great/brilliant moves, end of opening, or final move.
  const handleSmartNext = useCallback(() => {
    if (!game || reviewing) return;
    setIsPlayingAuto(false);

    // Clicking Next again while auto-playing snaps directly to the upcoming stop.
    if (smartNextTargetPly !== null) {
      const target = smartNextTargetPly;
      setSmartNextTargetPly(null);
      goToPly(target, true, { speak: true });
      return;
    }

    if (!review || !guidedKeyMoments) {
      goToPly(currentPly + 1, true);
      return;
    }

    const target = getNextReviewStopPly(review, currentPly);
    if (target === null) {
      goToPly(game.moves.length, true);
      return;
    }

    if (reducedMotion || target <= currentPly + 1) {
      goToPly(target, true, { speak: true });
      return;
    }

    // Move 1 ply immediately for snappy tactile feedback, then auto-play to `target`.
    setSmartNextTargetPly(target);
    goToPly(currentPly + 1, true, { speak: false, keepSmartNext: true });
  }, [game, reviewing, smartNextTargetPly, review, guidedKeyMoments, currentPly, reducedMotion, goToPly]);

  const smartNextStepMs = Math.max(360, moveAnimMs + 140);

  useEffect(() => {
    if (smartNextTargetPly === null || !game || reviewing || inVariation) return;
    if (currentPly >= smartNextTargetPly || currentPly >= game.moves.length) {
      setSmartNextTargetPly(null);
      return;
    }
    const nextPly = Math.min(smartNextTargetPly, currentPly + 1);
    const isArrival = nextPly >= smartNextTargetPly;
    const timer = window.setTimeout(() => {
      if (isArrival) {
        setSmartNextTargetPly(null);
        goToPly(nextPly, true, { speak: true });
      } else {
        goToPly(nextPly, true, { speak: false, keepSmartNext: true });
      }
    }, smartNextStepMs);
    return () => window.clearTimeout(timer);
  }, [smartNextTargetPly, currentPly, game, reviewing, inVariation, smartNextStepMs, goToPly]);

  // Auto-play stepping
  useEffect(() => {
    if (!isPlayingAuto || !game) return;
    if (currentPly >= game.moves.length) {
      setIsPlayingAuto(false);
      return;
    }
    const timer = setTimeout(() => goToPly(currentPly + 1, true), 950);
    return () => clearTimeout(timer);
  }, [isPlayingAuto, currentPly, game, goToPly]);

  // Keyboard navigation — board-scoped shortcuts that never hijack focused
  // buttons/inputs or browser shortcuts such as Ctrl/Cmd+F.
  useEffect(() => {
    if (view !== 'review' || !game) return;
    const INTERACTIVE_SELECTOR =
      'input, textarea, select, button, a[href], [contenteditable="true"], [role="button"], [role="tab"], [role="switch"], [role="slider"], [role="link"]';
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;

      // Escape is always safe to handle for transient overlays.
      if (e.key === 'Escape') {
        if (shortcutsOpen) {
          e.preventDefault();
          setShortcutsOpen(false);
        } else if (pendingPromotion) {
          e.preventDefault();
          cancelPromotion();
        } else if (smartNextTargetPly !== null) {
          e.preventDefault();
          setSmartNextTargetPly(null);
        } else if (!reviewing && inVariation) {
          e.preventDefault();
          exitVariation();
        }
        return;
      }

      // Never override browser/app shortcuts with modifiers.
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // Never override native keyboard activation of focused controls.
      if (target?.closest?.(INTERACTIVE_SELECTOR)) return;

      if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }
      if (reviewing || pendingPromotion) return;

      if (e.key === ' ') {
        if (e.repeat) return;
        e.preventDefault();
        setSmartNextTargetPly(null);
        if (currentPly < game.moves.length) setIsPlayingAuto((p) => !p);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepPrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepNext();
      } else if (e.key === 'Home') {
        e.preventDefault();
        goToPly(0, false);
      } else if (e.key === 'End') {
        e.preventDefault();
        goToPly(game.moves.length, true);
      } else if (e.key.toLowerCase() === 'f') {
        setOrientation((o) => (o === 'white' ? 'black' : 'white'));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view, game, currentPly, goToPly, stepPrev, stepNext, inVariation, exitVariation, pendingPromotion, cancelPromotion, reviewing, shortcutsOpen, smartNextTargetPly]);

  // Phone-only compact shell (<768px). Tablets (768-1023) use the desktop review
  // shell so Analysis/variations, flip/import actions and headings stay reachable.
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = () => {
      setIsCompact(mq.matches);
      if (!mq.matches) setMobileReviewMoreOpen(false);
    };
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Reset the mobile "Best" hint arrow whenever the reviewed position changes.
  useEffect(() => {
    setBestHintOn(false);
  }, [currentPly, view]);

  // While Game Review analyzes, play through every move on the board. Once analysis hits
  // 100% (and the playthrough has reached the final position), snap back to the start so
  // reviewing begins from the first position.
  useEffect(() => {
    if (!reviewing || !game) return;
    if (reducedMotion) {
      // Respect prefers-reduced-motion: keep the board static while Stockfish runs,
      // then jump straight back to the starting position without a move playthrough.
      if (analysisDone) {
        setCurrentPly(0);
        setAnimPly(0);
        setReviewing(false);
        setAnalysisDone(false);
        setProgress(null);
        setLiveEvalLoading(false);
        setLiveEvalByPly(new Map());
        setLiveLineByPly(new Map());
      }
      return;
    }
    const total = game.moves.length;
    if (animPly < total) {
      const stride = analysisDone ? Math.max(1, Math.ceil((total - animPly) / 4)) : 1;
      const delay = analysisDone ? REVIEW_ANIM_FAST_MS : REVIEW_ANIM_STEP_MS;
      const timer = window.setTimeout(() => {
        setAnimPly((p) => Math.min(total, p + stride));
      }, delay);
      return () => window.clearTimeout(timer);
    }
    if (analysisDone) {
      const timer = window.setTimeout(() => {
        setCurrentPly(0);
        setAnimPly(0);
        setReviewing(false);
        setAnalysisDone(false);
        setProgress(null);
        setLiveEvalLoading(false);
        setLiveEvalByPly(new Map());
      setLiveLineByPly(new Map());
      }, REVIEW_ANIM_RESET_PAUSE_MS);
      return () => window.clearTimeout(timer);
    }
  }, [reviewing, animPly, analysisDone, game, reducedMotion]);

  const cancelReview = useCallback(() => {
    if (analysisDone) {
      // Engine already finished — skip the rest of the playthrough and jump to the start.
      setCurrentPly(0);
      setAnimPly(0);
      setReviewing(false);
      setAnalysisDone(false);
      setProgress(null);
      setLiveEvalLoading(false);
      return;
    }
    abortRef.current?.abort();
  }, [analysisDone]);

  const startGameReview = useCallback(
    async (targetGame?: ImportedGame) => {
      const g = targetGame ?? game;
      if (!g) return;
      abortRef.current?.abort();
      cancelRetryCheck();
      const ctrl = new AbortController();
      abortRef.current = ctrl;

      setReviewError(null);
      setIsPlayingAuto(false);
      setSmartNextTargetPly(null);
      exitVariation();
      preReviewPlyRef.current = currentPlyRef.current;
      setReviewing(true);
      setAnalysisDone(false);
      setAnimPly(0);
      setReview(null);
      setLiveEvalByPly(new Map());
      setLiveLineByPly(new Map());
      setProgress({ completedPositions: 0, totalPositions: g.moves.length + 1, currentPly: 0 });

      let succeeded = false;
      try {
        // Hand the warm live-eval worker over to the review instead of compiling a
        // second WASM instance while the first one sits parked.
        const selectedVariant = prefsRef.current.stockfishVariant;
        if (liveEngineRef.current) {
          releaseStockfishWorker(liveEngineRef.current);
          liveEngineRef.current = null;
        }
        if (!engineRef.current || engineRef.current.variant !== selectedVariant) {
          if (engineRef.current) releaseStockfishWorker(engineRef.current);
          engineRef.current = acquireStockfishWorker({ variant: selectedVariant });
        }
        const summary = await runClientGameReview(
          engineRef.current,
          g,
          prefsRef.current.depthPreset,
          (prog) => {
            setProgress(prog);
            if (prog.partialEval) {
              storeEvalCache(prog.partialEval);
            }
            if (prog.partialEval?.lines[0]) {
              const score = prog.partialEval.lines[0].score;
              setLiveEvalByPly((prev) => {
                const next = new Map(prev);
                next.set(prog.currentPly, score);
                return next;
              });
            }
          },
          ctrl.signal
        );
        setReview(summary);
        void audioEngine.play('Confirmation');
        const rec: StoredGameRecord = {
          id: g.id,
          game: g,
          review: summary,
          savedAt: Date.now(),
        };
        await saveGameRecord(rec);
        setSavedRecords(await listGameRecords());
        succeeded = true;
        // Keep `reviewing` true so the board finishes its playthrough, then resets to the start.
        setAnalysisDone(true);
      } catch (err) {
        if (err instanceof Error && err.message.includes('cancel')) {
          // user cancelled
        } else {
          setReviewError(
            err instanceof Error ? err.message : 'Stockfish Game Review failed to complete.'
          );
        }
      } finally {
        if (!succeeded) {
          setReviewing(false);
          setAnalysisDone(false);
          setAnimPly(0);
          setProgress(null);
          // Restore the position the user was viewing before the analysis animation took over.
          setCurrentPly(preReviewPlyRef.current);
        }
      }
    },
    [game]
  );

  const handleLoadGame = useCallback(
    (imported: ImportedGame, autoReview = false) => {
      abortRef.current?.abort();
      cancelRetryCheck();
      stopSpeak();
      setIsPlayingAuto(false);
      setSmartNextTargetPly(null);
      setMobileReviewMoreOpen(false);
      setReviewError(null);
      setMobileSubMode('game-review');
      setRetryState('idle');
      setRetrySolved(null);
      exitVariation();
      setGame(imported);
      setReview(null);
      setLiveEvalByPly(new Map());
      setLiveLineByPly(new Map());
      setCurrentPly(imported.moves.length > 0 ? 1 : 0);
      setOrientation(resolveReviewPerspective(imported));
      pushViewHash('review');
      setView('review');

      void saveGameRecord({
        id: imported.id,
        game: imported,
        savedAt: Date.now(),
      }).then(async () => setSavedRecords(await listGameRecords()));

      if (autoReview && imported.moves.length > 0) {
        void startGameReview(imported);
      }
    },
    [startGameReview, stopSpeak]
  );

  const handleOpenSaved = useCallback(
    (rec: StoredGameRecord) => {
      abortRef.current?.abort();
      cancelRetryCheck();
      setIsPlayingAuto(false);
      setSmartNextTargetPly(null);
      setMobileReviewMoreOpen(false);
      setReviewError(null);
      setMobileSubMode('game-review');
      setGame(rec.game);
      setReview(rec.review ?? null);
      setLiveEvalByPly(new Map());
      setLiveLineByPly(new Map());
      setCurrentPly(rec.game.moves.length > 0 ? 1 : 0);
      setOrientation(resolveReviewPerspective(rec.game));
      setRetryState('idle');
      setRetrySolved(null);
      exitVariation();
      pushViewHash('review');
      setView('review');
    },
    []
  );

  const handleDeleteSaved = useCallback(async (id: string) => {
    await deleteGameRecord(id);
    setSavedRecords(await listGameRecords());
  }, []);

  // Board move handler: supports Retry Mistake, stepping the main game line,
  // and freely playing "what-if" variations (including testing the engine's best move).
  const handleBoardMove = (orig: string, dest: string, promotion?: PromotionPiece) => {
    if (isRetryActive && currentMove && currentAnalyzed) {
      if (retryChecking) return;
      const fen = currentMove.fenBefore;
      const res = applyMoveToFen(fen, orig, dest, promotion);
      if (!res && !promotion) {
        const promoProbe = applyMoveToFen(fen, orig, dest, 'q');
        if (promoProbe) {
          setPendingPromotion({ orig, dest, color: currentMove.color });
          return;
        }
      }
      if (!res) return;

      const solvedMove: RetrySolvedMove = {
        fenAfter: res.fen,
        from: orig,
        to: dest,
        san: res.san,
        uci: res.uci,
        color: currentMove.color,
        isCapture: res.isCapture,
        isCheck: res.isCheck,
        isCheckmate: res.isCheckmate,
        isCastle: res.san.startsWith('O-O'),
        isPromotion: Boolean(promotion) || res.san.includes('='),
        isBest: false,
      };

      const playSolved = (isBest: boolean) => {
        const finalMove: RetrySolvedMove = { ...solvedMove, isBest };
        setRetrySolved(finalMove);
        setRetryState('success');
        setRetryChecking(false);
        setPendingPromotion(null);
        audioEngine.playMove({
          isCapture: finalMove.isCapture,
          isCheck: finalMove.isCheck,
          isCheckmate: finalMove.isCheckmate,
          isCastle: finalMove.isCastle,
          isPromotion: finalMove.isPromotion,
        });
      };

      const markWrong = () => {
        setRetryChecking(false);
        setRetrySolved(null);
        setRetryState('wrong');
        void audioEngine.play('LowTime');
      };

      const playedPrefix = `${orig}${dest}`;
      const bestUci = currentAnalyzed.bestMoveUci;
      const isExactBest = Boolean(bestUci && bestUci.slice(0, 4) === playedPrefix);
      if (isExactBest || res.isCheckmate) {
        playSolved(true);
        return;
      }

      // Alternative move: quickly evaluate the resulting position at low depth and
      // accept it when it gives up at most 2 expected-point percentage points.
      cancelRetryCheck();
      const seq = retrySeqRef.current;
      const evalCtrl = new AbortController();
      retryAbortRef.current = evalCtrl;
      setRetryChecking(true);
      const evalTimer = window.setTimeout(() => evalCtrl.abort(), 5000);
      void (async () => {
        try {
          const activeVariant = prefsRef.current.stockfishVariant;
          if (!liveEngineRef.current || liveEngineRef.current.variant !== activeVariant) {
            if (liveEngineRef.current) releaseStockfishWorker(liveEngineRef.current);
            liveEngineRef.current = acquireStockfishWorker({ variant: activeVariant });
          }
          const out = await liveEngineRef.current.analyze({
            fen: res.fen,
            depth: 12,
            multiPv: 1,
            nodes: 60_000,
            signal: evalCtrl.signal,
          });
          window.clearTimeout(evalTimer);
          if (evalCtrl.signal.aborted || retrySeqRef.current !== seq) return;
          retryAbortRef.current = null;
          const scoreAfter = out.lines[0]?.score;
          if (!scoreAfter) {
            markWrong();
            return;
          }
          const moverBefore = winProbForColor(evalToWinProbability(currentAnalyzed.evalBefore), currentMove.color);
          const moverAfter = winProbForColor(evalToWinProbability(scoreAfter), currentMove.color);
          const winProbLoss = moverBefore - moverAfter;
          if (winProbLoss <= 2.0) {
            playSolved(false);
          } else {
            markWrong();
          }
        } catch {
          window.clearTimeout(evalTimer);
          if (retrySeqRef.current !== seq) return;
          retryAbortRef.current = null;
          markWrong();
        }
      })();
      return;
    }

    // Otherwise, allow the user to freely play any legal move as an interactive variation!
    const fenBefore = activeFen;
    const moveColor: Color = fenBefore.split(' ')[1] === 'b' ? 'black' : 'white';
    const nextPly = inVariation && variation
      ? variation.basePly + variation.index + 1
      : currentPly + 1;
    const parsed = buildParsedMoveFromFen(fenBefore, orig, dest, promotion, nextPly);
    if (!parsed && !promotion) {
      const promoProbe = buildParsedMoveFromFen(fenBefore, orig, dest, 'q', nextPly);
      if (promoProbe) {
        setPendingPromotion({ orig, dest, color: moveColor });
        return;
      }
    }
    if (!parsed) {
      setBoardSyncNonce((n) => n + 1);
      return;
    }

    // If not in a variation and the normalized move matches the actual next game move, step forward cleanly.
    if (!inVariation) {
      const nextGameMove = game?.moves[currentPly];
      if (nextGameMove && nextGameMove.from === parsed.from && nextGameMove.to === parsed.to) {
        if (!parsed.promotion || !nextGameMove.promotion || parsed.promotion === nextGameMove.promotion) {
          goToPly(currentPly + 1, true);
          return;
        }
      }
    }

    const basePly = inVariation && variation ? variation.basePly : currentPly;
    const priorVarMoves = inVariation && variation ? variation.moves.slice(0, variation.index) : [];
    const nextVarMove: VariationMove = {
      parsed,
      fenBefore: parsed.fenBefore,
      fenAfter: parsed.fenAfter,
      from: parsed.from,
      to: parsed.to,
      san: parsed.san,
      uci: parsed.uci,
      color: parsed.color,
      moveNumber: parsed.moveNumber,
      isCapture: parsed.isCapture,
      isCheck: parsed.isCheck,
      isCheckmate: parsed.isCheckmate,
      isCastle: parsed.isCastle,
      isPromotion: parsed.isPromotion,
    };

    // Instant classification when checkmate OR when both before & after evals are already cached.
    if (parsed.isCheckmate) {
      nextVarMove.classification = 'best';
      nextVarMove.evalAfterScore = { type: 'mate', value: parsed.color === 'white' ? 1 : -1 };
    } else {
      const cachedBefore = evalCacheRef.current.get(normalizeFenPositionKey(parsed.fenBefore));
      const afterInsp = inspectPositionForReview(parsed.fenAfter);
      const cachedAfter = afterInsp.isDraw
        ? {
            fen: parsed.fenAfter,
            depth: 14,
            lines: [{ multipv: 1, depth: 14, score: { type: 'cp' as const, value: 0 }, pv: [] }],
          }
        : evalCacheRef.current.get(normalizeFenPositionKey(parsed.fenAfter));
      if (
        hasAdequateEvalForClassify(cachedBefore, parsed.fenBefore) &&
        cachedAfter &&
        (afterInsp.isDraw || (hasAdequateEvalForClassify(cachedAfter, parsed.fenAfter) && cachedAfter.depth >= 14))
      ) {
        const prevVarMove = priorVarMoves[priorVarMoves.length - 1];
        const prevMove = prevVarMove?.parsed ?? (basePly > 0 ? game?.moves[basePly - 1] : undefined);
        const prevClass = prevVarMove?.classification ?? (basePly > 0 ? analyzedByPly.get(basePly)?.classification : undefined);
        const prevWasErr = prevClass === 'blunder' || prevClass === 'mistake' || prevClass === 'miss';
        const fenHistory = buildVariationFenHistory(basePly, [...priorVarMoves, nextVarMove], priorVarMoves.length + 1);
        const cls = classifyVariationMove({
          move: parsed,
          prevMove,
          fenHistory,
          evalBefore: cachedBefore!,
          evalAfter: cachedAfter,
          prevMoveWasBlunderOrMistake: prevWasErr,
          playerRating: parsed.color === 'white' ? game?.white.rating : game?.black.rating,
        });
        const topAfter = cachedAfter.lines[0];
        nextVarMove.classification = cls.classification;
        nextVarMove.isDubiousBook = cls.isDubiousBook;
        nextVarMove.evalAfterScore = cls.evalAfter;
        nextVarMove.bestReplyLine =
          topAfter && topAfter.pv.length > 0
            ? { ...topAfter, pvSan: uciLineToSan(parsed.fenAfter, topAfter.pv, 6) }
            : topAfter;
        nextVarMove.bestMoveSan = cls.bestMoveSan;
        nextVarMove.bestLineSan = cls.bestLineSan;
      }
    }

    setIsPlayingAuto(false);
    setSmartNextTargetPly(null);
    cancelRetryCheck();
    setRetryState('idle');
    setRetrySolved(null);
    setVariationEval(nextVarMove.evalAfterScore ?? null);
    setVariationLine(nextVarMove.bestReplyLine ?? null);
    setVariation({
      basePly,
      moves: [...priorVarMoves, nextVarMove],
      index: priorVarMoves.length + 1,
    });

    audioEngine.playMove({
      isCapture: nextVarMove.isCapture,
      isCheck: nextVarMove.isCheck,
      isCheckmate: nextVarMove.isCheckmate,
      isCastle: nextVarMove.isCastle,
      isPromotion: nextVarMove.isPromotion,
    });
  };

  // Custom high-craft SVG arrows for game review best move (and live engine reply in variations)
  const arrows = useMemo<BoardArrow[]>(() => {
    if (isRetryActive || retrySolvedMove || retryChecking) return [];

    if (inVariation) {
      if (!prefs.showBestMoveArrow) return [];
      const topUci = currentVarMove?.bestReplyLine?.pv[0] ?? variationLine?.pv[0];
      if (!topUci || topUci.length < 4) return [];
      return [
        {
          orig: topUci.slice(0, 2),
          dest: topUci.slice(2, 4),
          brush: 'whatif',
        },
      ];
    }

    if (!currentAnalyzed || !currentAnalyzed.bestMoveUci || currentAnalyzed.bestMoveUci.length < 4) {
      return [];
    }

    // Mobile "Best" action: force-show the engine's top move for the current position.
    if (bestHintOn) {
      return [
        {
          orig: currentAnalyzed.bestMoveUci.slice(0, 2),
          dest: currentAnalyzed.bestMoveUci.slice(2, 4),
          brush: 'best',
        },
      ];
    }

    if (!prefs.showBestMoveArrow) {
      return [];
    }
    // Only surface the engine's suggestion when the played move was a clear improvement chance.
    const reviewableMistake =
      currentAnalyzed.classification === 'inaccuracy' ||
      currentAnalyzed.classification === 'mistake' ||
      currentAnalyzed.classification === 'miss' ||
      currentAnalyzed.classification === 'blunder';
    if (!reviewableMistake) return [];
    if (currentAnalyzed.bestMoveUci.slice(0, 4) === currentAnalyzed.uci.slice(0, 4)) {
      return [];
    }
    return [
      {
        orig: currentAnalyzed.bestMoveUci.slice(0, 2),
        dest: currentAnalyzed.bestMoveUci.slice(2, 4),
        brush: 'best',
      },
    ];
  }, [isRetryActive, retrySolvedMove, retryChecking, inVariation, currentVarMove, variationLine, prefs.showBestMoveArrow, currentAnalyzed, bestHintOn]);

  const lastMovePair: [string, string] | undefined =
    isRetryActive
      ? undefined
      : retrySolvedMove
        ? [retrySolvedMove.from, retrySolvedMove.to]
        : currentVarMove
          ? [currentVarMove.from, currentVarMove.to]
          : currentMove
            ? [currentMove.from, currentMove.to]
            : undefined;

  const badge =
    isRetryActive
      ? undefined
      : retrySolvedMove
        ? { square: retrySolvedMove.to, classification: retrySolvedMove.isBest ? ('best' as const) : ('excellent' as const) }
        : inVariation
          ? currentVarMove?.classification
            ? { square: currentVarMove.to, classification: currentVarMove.classification }
            : undefined
          : currentAnalyzed
            ? { square: currentAnalyzed.to, classification: currentAnalyzed.classification }
            : undefined;

  // While Game Review runs, the board plays through the game from the start.
  const displayPly = reviewing ? animPly : currentPly;
  const displayMove = displayPly > 0 ? gameMoves[displayPly - 1] : undefined;
  const boardFen = reviewing
    ? (displayMove?.fenAfter ?? gameInitialFen)
    : activeFen;
  const boardLastMove: [string, string] | undefined = reviewing
    ? displayMove
      ? [displayMove.from, displayMove.to]
      : undefined
    : lastMovePair;
  // Derive check straight from the position on the board so retries, variations
  // and history browsing always highlight the king that is actually in check.
  const boardCheckColor: Color | false = useMemo(() => getCheckColorForFen(boardFen), [boardFen]);
  const boardTurnColor: Color = reviewing
    ? boardFen.split(' ')[1] === 'b'
      ? 'black'
      : 'white'
    : activeTurnColor;

  // Clocks & material for player bars
  const whiteClock = useMemo(() => {
    if (!game) return undefined;
    for (let i = currentPly - 1; i >= 0; i--) {
      const m = game.moves[i];
      if (m?.color === 'white' && m.clockRemainingSec !== undefined) return m.clockRemainingSec;
    }
    return game.timeControl?.baseSeconds;
  }, [game, currentPly]);

  const blackClock = useMemo(() => {
    if (!game) return undefined;
    for (let i = currentPly - 1; i >= 0; i--) {
      const m = game.moves[i];
      if (m?.color === 'black' && m.clockRemainingSec !== undefined) return m.clockRemainingSec;
    }
    return game.timeControl?.baseSeconds;
  }, [game, currentPly]);

  const barMove = reviewing ? displayMove : currentMove;
  const activeMaterial = useMemo(
    () => (inVariation || retrySolvedMove ? computeMaterialFromFen(activeFen) : null),
    [inVariation, retrySolvedMove, activeFen]
  );
  const matDiff = activeMaterial?.materialDiff ?? barMove?.materialDiff ?? 0;
  const capturedByWhite = activeMaterial?.capturedByWhite ?? barMove?.capturedByWhite ?? [];
  const capturedByBlack = activeMaterial?.capturedByBlack ?? barMove?.capturedByBlack ?? [];

  const topColor: Color = orientation === 'white' ? 'black' : 'white';
  const bottomColor: Color = orientation;

  const renderPlayerBar = (c: Color, compact = false) => {
    if (!game) return null;
    return (
      <PlayerBar
        compact={compact}
        player={c === 'white' ? game.white : game.black}
        color={c}
        pieceSetId={prefs.pieceSetId}
        capturedPieces={c === 'white' ? capturedByWhite : capturedByBlack}
        materialAdvantage={c === 'white' ? (matDiff > 0 ? matDiff : 0) : matDiff < 0 ? Math.abs(matDiff) : 0}
        clockSec={c === 'white' ? whiteClock : blackClock}
        isActive={boardTurnColor === c}
        accuracy={review ? (c === 'white' ? review.whiteAccuracy : review.blackAccuracy) : undefined}
        isWinner={
          (c === 'white' && game.result === '1-0') ||
          (c === 'black' && game.result === '0-1')
        }
      />
    );
  };

  const PILL_ORDER: MoveClassification[] = [
    'brilliant',
    'great',
    'tricky',
    'best',
    'excellent',
    'good',
    'inaccuracy',
    'mistake',
    'miss',
    'blunder',
    'book',
  ];
  // Compact classification table in the bottom dock: one aligned column per
  // decisive class, with both players' counts lined up beneath the badge headers.
  const summaryColumns = useMemo(() => {
    if (!review) return [];
    return PILL_ORDER.filter(
      (k) =>
        k !== 'book' &&
        k !== 'good' &&
        ((review.whiteCounts[k] ?? 0) > 0 || (review.blackCounts[k] ?? 0) > 0)
    ).slice(0, 7);
  }, [review]);

  const keyMoments = useMemo(() => (review ? getKeyMoments(review) : []), [review]);
  const reviewStopPlies = useMemo(() => (review ? getReviewStopPlies(review) : []), [review]);
  const nextReviewStopPly = useMemo(
    () => (review ? getNextReviewStopPly(review, currentPly) : null),
    [review, currentPly]
  );
  const prevReviewStopPly = useMemo(
    () => (review ? getPrevReviewStopPly(review, currentPly) : null),
    [review, currentPly]
  );
  const currentStopIndex = reviewStopPlies.indexOf(currentPly);
  const activeStopMove = currentStopIndex >= 0 ? analyzedByPly.get(currentPly) : undefined;
  const nextStopMove = nextReviewStopPly !== null ? analyzedByPly.get(nextReviewStopPly) : undefined;
  const playingTargetMove =
    smartNextTargetPly !== null ? analyzedByPly.get(smartNextTargetPly) : undefined;

  useEffect(() => {
    if (!desktopSummaryOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setDesktopSummaryOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [desktopSummaryOpen]);

  useEffect(() => {
    if (!reviewMoreOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setReviewMoreOpen(false);
        reviewMoreButtonRef.current?.focus();
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      if (reviewMoreRef.current && !reviewMoreRef.current.contains(e.target as Node)) {
        setReviewMoreOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [reviewMoreOpen]);

  // Mobile bottom tab bar: four primary destinations + "More" hub.
  const isMoreView = MORE_VIEWS.has(view);
  const showMobileTabBar =
    view === 'play'
      ? !playImmersive
      : view === 'lessons'
        ? !lessonImmersive
        : view === 'openings'
          ? !openingsImmersive
          : true;
  const activeMobileTab: MobileTabId = isMoreView ? 'more' : (view as MobileTabId);

  const handleLoadSampleGame = useCallback(() => {
    const sample = parsePgnGame(SAMPLE_GAME_PGN, { source: 'sample' });
    sample.headers['ViewerColor'] = 'black';
    handleLoadGame(sample, false);
  }, [handleLoadGame]);

  const handleSaveCompletedPlayGame = useCallback((finishedGame: ImportedGame) => {
    const rec: StoredGameRecord = {
      id: finishedGame.id,
      game: finishedGame,
      savedAt: Date.now(),
    };
    void saveGameRecord(rec).then(() => listGameRecords().then(setSavedRecords));
  }, []);

  // Reset per-move explain UI whenever the reviewed position changes.
  useEffect(() => {
    setCoachExpanded(false);
    setTtsNotice(null);
  }, [currentPly, retryState, view]);

  const handleExplain = useCallback(() => {
    if (!currentAnalyzed) return;
    // Always toggle the expanded explanation so Explain has visible feedback on
    // phones, including when TTS is muted or unavailable.
    setCoachExpanded((v) => !v);
    if (isSpeaking) {
      stopSpeak();
      return;
    }
    if (!prefsRef.current.ttsEnabled) {
      setTtsNotice('Voiceover is off — showing the full explanation instead.');
      return;
    }
    if (
      prefsRef.current.ttsTier === 'os' &&
      (typeof window === 'undefined' || !('speechSynthesis' in window))
    ) {
      setTtsNotice('Voice is not available in this browser — showing the full explanation instead.');
      return;
    }
    setTtsNotice(null);
    const spoken =
      currentAnalyzed.coach.spokenText?.trim() ||
      `${currentAnalyzed.coach.headline}. ${currentAnalyzed.coach.explanation}`;
    speakText(spoken);
  }, [isSpeaking, stopSpeak, currentAnalyzed, speakText]);

  const handleSharePgn = async (): Promise<boolean> => {
    if (!game) return false;
    const copyWithFallback = async (text: string): Promise<boolean> => {
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text);
          return true;
        }
      } catch {
        // fall through to legacy copy
      }
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        return ok;
      } catch {
        return false;
      }
    };
    const ok = await copyWithFallback(game.pgn);
    setShareCopied(ok);
    if (ok) window.setTimeout(() => setShareCopied(false), 2000);
    return ok;
  };

  const mobileTitle =
    view === 'review'
      ? reviewing
        ? 'Reviewing…'
        : 'Game Review'
      : view === 'puzzles'
        ? 'Puzzles'
        : view === 'lessons'
          ? 'Lessons'
          : view === 'openings'
          ? 'Openings'
          : view === 'more'
            ? 'More'
            : view === 'import'
              ? 'Import Game'
              : view === 'history'
                ? 'Game History'
                : view === 'play'
                  ? 'Play'
                  : view === 'themes'
                    ? 'Themes & Audio'
                    : 'Settings';

  const progressPct = progress
    ? Math.max(
        0,
        Math.min(
          100,
          Math.round(
            (progress.progressRatio !== undefined
              ? progress.progressRatio
              : progress.completedPositions / Math.max(1, progress.totalPositions)) * 100
          )
        )
      )
    : 0;

  const progressLabelText = progress
    ? progress.phase === 'loading'
      ? progress.loadDetail || 'Loading Stockfish 19 Full…'
      : progress.phase === 'refining'
        ? 'Checking key tactics…'
        : `Analyzing ${Math.min(progress.totalPositions, progress.completedPositions)} / ${progress.totalPositions} positions`
    : 'Analyzing your game…';

  const settingsDepth = REVIEW_DEPTH_PRESETS[prefs.depthPreset].depth;
  const activeEngineMeta = STOCKFISH_VARIANT_META[prefs.stockfishVariant];
  const depthShown = review?.targetDepth ?? settingsDepth;
  const reviewUsedFull = Boolean(review?.engineLabel?.toLowerCase().includes('full'));
  const hasEngineMismatch = Boolean(
    review && !reviewing && ((prefs.stockfishVariant === 'full') !== reviewUsedFull)
  );
  const hasDepthMismatch = Boolean(
    review && !reviewing && (review.targetDepth !== settingsDepth || hasEngineMismatch)
  );

  const panelSubtitle = reviewing
    ? `${activeEngineMeta.label} · analyzing…`
    : `${review?.engineLabel ?? activeEngineMeta.label} · Depth ${depthShown}`;

  const coachGender = resolveCoachGender(prefs);
  const canGoFirst = !reviewing && (inVariation || currentPly > 0);
  const canGoPrev = !reviewing && (inVariation || currentPly > 0);
  const canGoNext = !reviewing && (inVariation ? variation.index < variation.moves.length : currentPly < gameMoves.length);
  const canGoLast = !reviewing && (inVariation || currentPly < gameMoves.length);

  const handleBoardMoveRef = useRef(handleBoardMove);
  handleBoardMoveRef.current = handleBoardMove;
  const stableHandleBoardMove = useCallback((orig: string, dest: string) => {
    handleBoardMoveRef.current(orig, dest);
  }, []);

  const variationMovesSan = useMemo(
    () => (variation && variation.index > 0 ? variation.moves.slice(0, variation.index).map((m) => m.san) : []),
    [variation]
  );

  const kingBadges = useMemo<BoardKingBadge[]>(() => {
    if (!game || reviewing || inVariation || isRetryActive || retrySolvedMove) return [];
    if (currentPly < gameMoves.length || game.result === '*') return [];
    const wSq = findKingSquare(boardFen, 'white');
    const bSq = findKingSquare(boardFen, 'black');
    if (game.result === '1-0') {
      return [
        ...(wSq ? [{ square: wSq, kind: 'win' as const }] : []),
        ...(bSq ? [{ square: bSq, kind: 'loss' as const }] : []),
      ];
    }
    if (game.result === '0-1') {
      return [
        ...(bSq ? [{ square: bSq, kind: 'win' as const }] : []),
        ...(wSq ? [{ square: wSq, kind: 'loss' as const }] : []),
      ];
    }
    if (game.result === '1/2-1/2') {
      return [
        ...(wSq ? [{ square: wSq, kind: 'draw' as const }] : []),
        ...(bSq ? [{ square: bSq, kind: 'draw' as const }] : []),
      ];
    }
    return [];
  }, [game, reviewing, inVariation, isRetryActive, retrySolvedMove, currentPly, gameMoves.length, boardFen]);

  // Shared board stage — during Game Review analysis it plays through the moves, then
  // snaps back to the starting position once analysis reaches 100%.
  const boardStageNode = (
    <div className="relative aspect-square w-full">
      <ChessBoardStage
        fen={boardFen}
        orientation={orientation}
        boardThemeId={prefs.boardThemeId}
        useCustomBoardColors={prefs.useCustomBoardColors}
        customLightHex={prefs.customLightHex}
        customDarkHex={prefs.customDarkHex}
        pieceSetId={prefs.pieceSetId}
        lastMove={boardLastMove}
        checkColor={boardCheckColor}
        badge={reviewing ? undefined : badge}
        kingBadges={kingBadges}
        isCheckmate={Boolean(gameMoves[gameMoves.length - 1]?.isCheckmate)}
        animationDurationMs={moveAnimMs}
        animationStyle={animCfg.preset.id}
        animationFeel={animCfg.feel}
        expressiveAnimations={animCfg.enabled && animCfg.preset.expressive}
        arrows={reviewing ? [] : arrows}
        arrowHue={prefs.arrowHue}
        arrowOpacity={prefs.arrowOpacity}
        highlightOpacity={prefs.highlightOpacity}
        interactive={Boolean(game) && !reviewing && !retryChecking}
        movableColor={isRetryActive ? currentMove?.color : boardTurnColor}
        dests={activeDests}
        onMove={stableHandleBoardMove}
        syncKey={boardSyncNonce}
      />
      {pendingPromotion && (
        <PromotionPicker
          color={pendingPromotion.color}
          pieceSetId={prefs.pieceSetId}
          square={pendingPromotion.dest}
          orientation={orientation}
          onPick={(piece) => {
            const pending = pendingPromotion;
            setPendingPromotion(null);
            handleBoardMove(pending.orig, pending.dest, piece);
          }}
          onCancel={cancelPromotion}
        />
      )}
    </div>
  );

  // Latest native back-button behavior. Assigned every render so the native
  // listener below can stay attached for the whole app lifetime.
  const nativeBackRef = useRef<(canGoBack: boolean) => void>(() => {});
  nativeBackRef.current = (canGoBack: boolean) => {
    // 1. Child overlays, sheets, players and workspace sub-states (LIFO stack).
    if (runBackHandlers()) return;
    // 2. App-level transient UI.
    if (desktopSummaryOpen) {
      setDesktopSummaryOpen(false);
      return;
    }
    if (shortcutsOpen) {
      setShortcutsOpen(false);
      return;
    }
    if (openFlyout) {
      setOpenFlyout(null);
      return;
    }
    if (mobileReviewMoreOpen) {
      setMobileReviewMoreOpen(false);
      return;
    }
    if (reviewMoreOpen) {
      setReviewMoreOpen(false);
      return;
    }
    if (pendingPromotion) {
      cancelPromotion();
      return;
    }
    if (inVariation) {
      exitVariation();
      return;
    }
    if (view === 'review' && mobileSubMode === 'analysis') {
      setMobileSubMode('game-review');
      return;
    }
    // 3. Traverse real history; popstate/hashchange syncs `view` from the hash.
    if (canGoBack) {
      window.history.back();
      return;
    }
    // 4. No in-app history: replace (never push) so back can never loop.
    if (MORE_VIEWS.has(view)) {
      replaceView('more');
      return;
    }
    if (view !== 'review') {
      replaceView('review');
      return;
    }
    // 5. Root: minimize to background (Android convention); exit only as fallback.
    void App.minimizeApp().catch(() => App.exitApp().catch(() => undefined));
  };

  // Android Capacitor hardware/gesture back listener (native builds only).
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let cancelled = false;
    let handle: { remove: () => Promise<void> | void } | null = null;

    App.addListener('backButton', (info) => {
      nativeBackRef.current(Boolean(info.canGoBack));
    })
      .then((h) => {
        if (cancelled) {
          void h.remove();
        } else {
          handle = h;
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
      if (handle) void handle.remove();
    };
  }, []);

  return (
    <div
      style={
        {
          '--pb-safe-bottom': showMobileTabBar ? '0px' : 'env(safe-area-inset-bottom)',
        } as React.CSSProperties
      }
      className={`flex flex-col md:flex-row bg-transparent text-ink ${
        view === 'play'
          ? 'h-[100dvh] overflow-hidden md:h-auto md:min-h-dvh md:overflow-visible'
          : isCompact
            ? 'h-[100dvh] overflow-hidden'
            : 'min-h-dvh'
      }`}
    >
      {/* Minimalist Desktop Left Navigation Rail with Chess.com-style hover flyouts */}
      <aside className="relative z-40 hidden md:sticky md:top-0 md:flex md:h-dvh md:w-[76px] md:shrink-0 md:self-start xl:w-[196px] flex-col overflow-visible border-r border-white/8 bg-[#22211f] px-2 py-4 xl:px-2.5">
        <button
          type="button"
          onClick={() => {
            setOpenFlyout(null);
            navigateTo('review');
          }}
          aria-label="Project Brilliant home"
          className="mb-5 flex items-center justify-center rounded-[12px] px-0.5 py-1.5 text-left transition-colors hover:bg-white/[0.045] xl:justify-start xl:px-1.5"
        >
          <span className="xl:hidden">
            <BrilliantLogo size={42} compact />
          </span>
          <span className="hidden xl:inline-flex">
            <BrilliantLogo size={35} />
          </span>
        </button>

        {(() => {
          type FlyoutEntry =
            | { kind: 'divider'; key: string }
            | {
                kind: 'action';
                key: string;
                label: string;
                icon: React.ReactNode;
                active?: boolean;
                onSelect: () => void;
              }
            | {
                kind: 'link';
                key: string;
                label: string;
                icon: React.ReactNode;
                href: string;
              };

          const goPlay = (nextMode: 'bots' | 'local' | 'friend') => {
            flyoutNonceRef.current += 1;
            setRequestedPlayMode({ mode: nextMode, nonce: flyoutNonceRef.current });
            setOpenFlyout(null);
            navigateTo('play');
          };

          const goPuzzles = (
            nextMode: 'rated' | 'daily' | 'rush-3m' | 'rush-5m' | 'survival',
            openFilters = false
          ) => {
            flyoutNonceRef.current += 1;
            setRequestedPuzzleNav({ mode: nextMode, openFilters, nonce: flyoutNonceRef.current });
            setOpenFlyout(null);
            navigateTo('puzzles');
          };

          const groups: Array<{
            id: 'play' | 'review' | 'puzzles' | 'learn' | 'more';
            label: string;
            icon: React.ReactNode;
            active: boolean;
            onClick: () => void;
            entries: FlyoutEntry[];
          }> = [
            {
              id: 'play',
              label: 'Play',
              icon: <PlayIcon size={30} />,
              active: view === 'play',
              onClick: () => goPlay('bots'),
              entries: [
                {
                  kind: 'action',
                  key: 'play-bots',
                  label: 'Play Bots',
                  icon: <BotGlyphIcon size={24} />,
                  active: view === 'play',
                  onSelect: () => goPlay('bots'),
                },
                {
                  kind: 'action',
                  key: 'play-friend',
                  label: 'Play a Friend',
                  icon: <PlayFriendIcon size={24} />,
                  onSelect: () => goPlay('friend'),
                },
                {
                  kind: 'action',
                  key: 'pass-play',
                  label: 'Pass & Play',
                  icon: <PassPlayIcon size={24} />,
                  onSelect: () => goPlay('local'),
                },
              ],
            },
            {
              id: 'review',
              label: 'Game Review',
              icon: <ReviewIcon size={28} />,
              active: view === 'review' || view === 'import' || view === 'history',
              onClick: () => {
                setOpenFlyout(null);
                navigateTo('review');
              },
              entries: [
                {
                  kind: 'action',
                  key: 'review',
                  label: 'Game Review',
                  icon: <ReviewIcon size={24} />,
                  active: view === 'review',
                  onSelect: () => {
                    setOpenFlyout(null);
                    navigateTo('review');
                  },
                },
                {
                  kind: 'action',
                  key: 'import',
                  label: 'Import Game',
                  icon: <ImportIcon size={23} />,
                  active: view === 'import',
                  onSelect: () => {
                    setOpenFlyout(null);
                    navigateTo('import');
                  },
                },
                {
                  kind: 'action',
                  key: 'history',
                  label: 'Game History',
                  icon: <HistoryIcon size={24} />,
                  active: view === 'history',
                  onSelect: () => {
                    setOpenFlyout(null);
                    navigateTo('history');
                  },
                },
              ],
            },
            {
              id: 'puzzles',
              label: 'Puzzles',
              icon: <PuzzleIcon size={28} />,
              active: view === 'puzzles',
              onClick: () => goPuzzles('rated', false),
              entries: [
                {
                  kind: 'action',
                  key: 'puzzles-home',
                  label: 'Puzzles',
                  icon: <PuzzleIcon size={24} />,
                  onSelect: () => goPuzzles('rated', false),
                },
                {
                  kind: 'action',
                  key: 'daily-puzzle',
                  label: 'Daily Puzzle',
                  icon: <DailyPuzzleIcon size={24} />,
                  onSelect: () => goPuzzles('daily', false),
                },
                {
                  kind: 'action',
                  key: 'puzzle-rush',
                  label: 'Puzzle Rush',
                  icon: <PuzzleRushIcon size={24} />,
                  onSelect: () => goPuzzles('rush-5m', false),
                },
                {
                  kind: 'action',
                  key: 'survival',
                  label: 'Survival',
                  icon: <SurvivalIcon size={24} />,
                  onSelect: () => goPuzzles('survival', false),
                },
                {
                  kind: 'action',
                  key: 'custom-puzzles',
                  label: 'Custom Puzzles',
                  icon: <CustomPuzzlesIcon size={24} />,
                  onSelect: () => goPuzzles('rated', true),
                },
              ],
            },
            {
              id: 'learn',
              label: 'Learn',
              icon: <LearnIcon size={28} />,
              active: view === 'lessons' || view === 'openings',
              onClick: () => {
                setOpenFlyout(null);
                navigateTo('lessons');
              },
              entries: [
                {
                  kind: 'action',
                  key: 'lessons',
                  label: 'Lessons',
                  icon: <LearnIcon size={24} />,
                  active: view === 'lessons',
                  onSelect: () => {
                    setOpenFlyout(null);
                    navigateTo('lessons');
                  },
                },
                {
                  kind: 'action',
                  key: 'openings',
                  label: 'Openings',
                  icon: <OpeningsIcon size={24} />,
                  active: view === 'openings',
                  onSelect: () => {
                    setOpenFlyout(null);
                    navigateTo('openings');
                  },
                },
              ],
            },
            {
              id: 'more',
              label: 'More',
              icon: (
                <ChevronDown
                  size={20}
                  className={`text-ink-muted transition-transform duration-[260ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
                    openFlyout === 'more' ? '-rotate-90 text-ink' : ''
                  }`}
                />
              ),
              active: view === 'themes' || view === 'settings',
              onClick: () =>
                setOpenFlyout((cur) => (cur === 'more' ? null : 'more')),
              entries: [
                {
                  kind: 'action',
                  key: 'themes',
                  label: 'Themes',
                  icon: <ThemesIcon size={23} />,
                  active: view === 'themes',
                  onSelect: () => {
                    setOpenFlyout(null);
                    navigateTo('themes');
                  },
                },
                {
                  kind: 'action',
                  key: 'settings',
                  label: 'Settings',
                  icon: <SettingsIcon size={23} />,
                  active: view === 'settings',
                  onSelect: () => {
                    setOpenFlyout(null);
                    navigateTo('settings');
                  },
                },
                { kind: 'divider', key: 'div-more' },
                {
                  kind: 'link',
                  key: 'apk',
                  label: 'Android APK',
                  icon: <Download size={19} className="text-[#a9d874]" />,
                  href: RELEASES_PAGE_URL,
                },
                {
                  kind: 'link',
                  key: 'github',
                  label: 'GitHub',
                  icon: (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="text-ink-muted">
                      <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
                    </svg>
                  ),
                  href: REPO_URL,
                },
              ],
            },
          ];

          return (
            <nav aria-label="Primary navigation" className="flex flex-1 flex-col justify-between gap-4">
              <div className="space-y-1.5">
                {groups.map((group) => {
                  const isOpen = openFlyout === group.id;
                  return (
                    <div
                      key={group.id}
                      className="relative"
                      onMouseEnter={() => openSidebarFlyout(group.id)}
                      onMouseLeave={scheduleCloseSidebarFlyout}
                      onBlur={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                          setOpenFlyout((cur) => (cur === group.id ? null : cur));
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape' && isOpen) {
                          e.stopPropagation();
                          setOpenFlyout(null);
                          e.currentTarget.querySelector<HTMLButtonElement>('button')?.focus();
                        }
                      }}
                    >
                      <button
                        type="button"
                        onClick={group.onClick}
                        onKeyDown={(e) => {
                          if (e.key === 'ArrowRight') {
                            e.preventDefault();
                            openSidebarFlyout(group.id);
                            const wrapper = e.currentTarget.parentElement;
                            window.requestAnimationFrame(() => {
                              wrapper?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
                            });
                          }
                        }}
                        title={group.label}
                        aria-current={group.active ? 'page' : undefined}
                        aria-expanded={isOpen}
                        aria-haspopup="menu"
                        className={`pb-press group relative flex w-full items-center justify-center gap-3 rounded-[9px] px-2 py-2 text-[15px] font-bold transition-[background-color,color] duration-200 xl:justify-start xl:px-3 ${
                          group.active || isOpen
                            ? 'bg-[#33302c] text-ink'
                            : 'text-ink-muted hover:bg-[#2c2a27] hover:text-ink'
                        }`}
                      >
                        <span className={`flex h-8 w-8 shrink-0 items-center justify-center ${group.active || isOpen ? '' : 'opacity-85 group-hover:opacity-100'}`}>
                          {group.icon}
                        </span>
                        <span className="hidden min-w-0 truncate tracking-[-0.01em] xl:inline">{group.label}</span>
                      </button>

                      {/* Floating hover flyout with invisible hover bridge */}
                      <div
                        role="menu"
                        aria-label={`${group.label} menu`}
                        aria-hidden={!isOpen}
                        style={{
                          transform: isOpen
                            ? 'translate3d(0, 0, 0) scale(1)'
                            : 'translate3d(-8px, 0, 0) scale(0.975)',
                        }}
                        className={`absolute left-full top-0 z-50 pl-2 transition-[opacity,transform,visibility] duration-[220ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
                          isOpen
                            ? 'pointer-events-auto visible opacity-100'
                            : 'pointer-events-none invisible opacity-0'
                        }`}
                      >
                        <div className="min-w-[216px] rounded-[12px] border border-white/10 bg-[#1f1e1b] p-1.5 shadow-[0_18px_44px_rgba(0,0,0,0.52)]">
                          {group.entries.map((entry) => {
                            if (entry.kind === 'divider') {
                              return <div key={entry.key} className="my-1.5 border-t border-white/8" />;
                            }
                            if (entry.kind === 'link') {
                              return (
                                <a
                                  key={entry.key}
                                  href={entry.href}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  role="menuitem"
                                  onClick={() => setOpenFlyout(null)}
                                  className="flex items-center gap-3 rounded-[9px] px-3 py-2 text-[14px] font-bold text-ink-muted transition-colors duration-150 hover:bg-white/[0.06] hover:text-ink"
                                >
                                  <span className="flex h-6 w-6 shrink-0 items-center justify-center">
                                    {entry.icon}
                                  </span>
                                  <span className="whitespace-nowrap">{entry.label}</span>
                                </a>
                              );
                            }
                            return (
                              <button
                                key={entry.key}
                                type="button"
                                role="menuitem"
                                onClick={entry.onSelect}
                                className={`flex w-full items-center gap-3 rounded-[9px] px-3 py-2 text-left text-[14px] font-bold transition-colors duration-150 ${
                                  entry.active
                                    ? 'bg-white/[0.08] text-ink'
                                    : 'text-[#dedad2] hover:bg-white/[0.06] hover:text-white'
                                }`}
                              >
                                <span className="flex h-6 w-6 shrink-0 items-center justify-center">
                                  {entry.icon}
                                </span>
                                <span className="whitespace-nowrap">{entry.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Minimal bottom utility anchor */}
              <div className="flex items-center justify-center gap-1 pt-2 xl:justify-start xl:px-2">
                <button
                  type="button"
                  onClick={() => {
                    setOpenFlyout(null);
                    navigateTo('settings');
                  }}
                  title="Settings"
                  aria-label="Settings"
                  className={`flex h-9 w-9 items-center justify-center rounded-[9px] transition-colors hover:bg-white/[0.06] ${
                    view === 'settings' ? 'bg-white/[0.08] text-ink' : 'opacity-70 hover:opacity-100'
                  }`}
                >
                  <SettingsIcon size={21} />
                </button>
                <a
                  href={RELEASES_PAGE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Download Android APK"
                  aria-label="Download Android APK"
                  className="hidden h-9 w-9 items-center justify-center rounded-[9px] text-ink-dim transition-colors hover:bg-[#2a3324] hover:text-[#a9d874] xl:inline-flex"
                >
                  <Download size={17} strokeWidth={2.2} />
                </a>
                <a
                  href={REPO_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="GitHub Repository"
                  aria-label="GitHub Repository"
                  className="hidden h-9 w-9 items-center justify-center rounded-[9px] text-ink-dim transition-colors hover:bg-white/[0.06] hover:text-ink xl:inline-flex"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
                  </svg>
                </a>
              </div>
            </nav>
          );
        })()}
      </aside>

      {/* Mobile App Bar — brand + left-aligned title on tabs, back chevron on pushed pages */}
      {(view !== 'play' || !playImmersive) && (view !== 'lessons' || !lessonImmersive) && (view !== 'openings' || !openingsImmersive) && (
        <MobileAppHeader
          titleAs="h1"
          title={
            view === 'review'
              ? reviewing
                ? 'Reviewing…'
                : game && mobileSubMode === 'analysis'
                  ? 'Analysis'
                  : 'Game Review'
              : mobileTitle
          }
          titleIcon={
            view === 'review' && game && !reviewing && mobileSubMode === 'analysis' ? (
              <Search size={17} className="shrink-0 text-[#5ba3e0]" strokeWidth={2.5} aria-hidden="true" />
            ) : undefined
          }
          onBack={
            view === 'review' && game && mobileSubMode === 'analysis'
              ? () => setMobileSubMode('game-review')
              : isMoreView
                ? handleMoreBack
                : undefined
          }
          backLabel={
            view === 'review' && game && mobileSubMode === 'analysis'
              ? 'Back to Game Review'
              : 'Go back'
          }
          right={
            view === 'review' ? (
              reviewing ? undefined : !game ? (
                <MobileHeaderAction label="Open settings" onClick={() => openMorePage('settings')}>
                  <SettingsIcon size={21} />
                </MobileHeaderAction>
              ) : mobileSubMode === 'game-review' ? (
                <>
                  <button
                    type="button"
                    onClick={() => setMobileSubMode('analysis')}
                    aria-label="Switch to Analysis"
                    className="pb-press flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-[#2d2b28] px-3 text-[12px] font-bold text-ink active:border-[#7fbf45]/60 active:bg-[#2a3324]"
                  >
                    <SlidersHorizontal size={15} strokeWidth={2.3} className="text-[#7fbf45]" aria-hidden="true" />
                    <span>Analyze</span>
                  </button>
                  <MobileHeaderAction label="Open settings" onClick={() => openMorePage('settings')}>
                    <SettingsIcon size={21} />
                  </MobileHeaderAction>
                </>
              ) : (
                <MobileHeaderAction label="Open settings" onClick={() => openMorePage('settings')}>
                  <SettingsIcon size={21} />
                </MobileHeaderAction>
              )
            ) : view === 'play' || view === 'puzzles' || view === 'openings' || view === 'lessons' ? (
              <MobileHeaderAction label="Open settings" onClick={() => openMorePage('settings')}>
                <SettingsIcon size={21} />
              </MobileHeaderAction>
            ) : undefined
          }
        />
      )}

      {/* Main Content Area */}
      <main
        className={`min-w-0 flex-1 md:pb-0 ${
          ((view === 'review' || view === 'puzzles' || view === 'openings') && isCompact) ||
          (view === 'lessons' && lessonImmersive)
            ? 'flex min-h-0 flex-col overflow-hidden pb-0'
            : view === 'play'
              ? 'flex min-h-0 flex-col overflow-hidden pb-0 md:block md:overflow-visible'
              : isCompact
                ? `min-h-0 overflow-y-auto overscroll-contain ${view === 'settings' ? 'scroll-pt-[76px] pb-2' : 'pb-5'}`
                : ''
        }`}
      >
        {view === 'review' && !game && (
          <EmptyReviewState
            compact={isCompact}
            savedCount={savedRecords.length}
            onImportGame={() => openMorePage('import')}
            onPlayBots={() => navigateTo('play')}
            onOpenHistory={() => openMorePage('history')}
            onLoadSample={handleLoadSampleGame}
          />
        )}

        {view === 'review' && game && isCompact && mobileSubMode === 'game-review' && (
          <div key="mobile-sub-review" className="pb-m3-fade-through flex min-h-0 flex-1 flex-col overflow-hidden">
          {reviewError && (
            <div className="shrink-0 border-b border-white/8 bg-[#262421] px-3 py-1.5">
              <div
                role="alert"
                className="flex items-center justify-between gap-2 rounded-[8px] border border-[#ca3431]/50 bg-[#ca3431]/20 px-2.5 py-1.5 text-[11.5px] text-[#f5b4b2]"
              >
                <span className="min-w-0 flex-1 truncate">{reviewError}</span>
                <button
                  type="button"
                  disabled={reviewing}
                  onClick={() => void startGameReview()}
                  className="relative shrink-0 rounded-[5px] border border-[#f5b4b2]/40 bg-[#ca3431]/30 px-2.5 py-1 text-[11px] font-bold text-[#fde4e3] before:absolute before:-inset-x-1 before:-inset-y-[10px] before:content-[''] active:bg-[#ca3431]/50 disabled:opacity-50"
                >
                  Try again
                </button>
              </div>
            </div>
          )}
          {hasDepthMismatch && review && !reviewing && (
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/8 bg-[#22201d] px-3 py-1.5 text-[11px] text-ink-dim">
              <span className="truncate font-mono tabular-nums">
                {hasEngineMismatch
                  ? `Reviewed with ${reviewUsedFull ? 'SF 19 Full' : 'SF 19 Lite'} · Selected: ${activeEngineMeta.shortLabel}`
                  : `Reviewed at depth ${review.targetDepth} · Settings: ${settingsDepth}`}
              </span>
              <button
                type="button"
                onClick={() => void startGameReview()}
                className="relative shrink-0 rounded-[6px] border border-[#7fbf45]/45 bg-[#2a3324] px-2.5 py-1 text-[11px] font-bold text-[#d9f0ba] before:absolute before:-inset-x-1 before:-inset-y-[10px] before:content-[''] active:bg-[#4f7f24]"
              >
                Re-run
              </button>
            </div>
          )}
          <MobileReviewPlayer
            game={game}
            review={review}
            reviewing={reviewing}
            progressPct={progressPct}
            progressLabel={progressLabelText}
            currentPly={currentPly}
            currentMove={currentMove}
            currentAnalyzed={currentAnalyzed}
            currentScoreLabel={hasEval ? formatScore(currentScore) : '—'}
            hasEval={hasEval}
            isSpeaking={isSpeaking}
            bestHintOn={bestHintOn}
            retryState={retryState}
            retryChecking={retryChecking}
            retrySolvedSan={retrySolved?.san}
            retrySolvedIsBest={retrySolved?.isBest}
            inVariation={inVariation}
            variationMove={currentVarMove}
            variationEvaluating={variationEvaluating}
            variationMovesSan={variationMovesSan}
            variationLine={variationLine ?? undefined}
            onExitVariation={exitVariation}
            coachExpanded={coachExpanded}
            ttsNotice={ttsNotice}
            coachGender={coachGender}
            board={boardStageNode}
            evalBar={
              <EvalBar
                score={currentScore}
                orientation={orientation}
                isAnalyzing={reviewing || liveEvalLoading}
                hasEval={hasEval}
                slim
              />
            }
            topPlayerBar={renderPlayerBar(topColor, true)}
            bottomPlayerBar={renderPlayerBar(bottomColor, true)}
            summary={
              review ? (
                <MobileReviewSummary
                  review={review}
                  game={game}
                  currentPly={currentPly}
                  onSelectPly={(ply) => goToPly(ply, true)}
                  onShare={() => void handleSharePgn()}
                  shareCopied={shareCopied}
                  onNewGame={() => openMorePage('import')}
                  expanded={summaryExpanded}
                  onToggleExpanded={() => setSummaryExpanded((v) => !v)}
                  onStartRetryAtPly={(ply) => {
                    goToPly(ply, true);
                    setRetrySolved(null);
                    setRetryChecking(false);
                    setRetryState('active');
                  }}
                  hideTitle
                />
              ) : (
                <div className="p-4 text-[13px] text-ink-muted">No review available yet.</div>
              )
            }
            renderSummary={(close) =>
              review ? (
                <MobileReviewSummary
                  review={review}
                  game={game}
                  currentPly={currentPly}
                  onSelectPly={(ply) => goToPly(ply, true)}
                  onShare={() => void handleSharePgn()}
                  shareCopied={shareCopied}
                  onNewGame={() => openMorePage('import')}
                  expanded={summaryExpanded}
                  onToggleExpanded={() => setSummaryExpanded((v) => !v)}
                  onStartRetryAtPly={(ply) => {
                    goToPly(ply, true);
                    setRetrySolved(null);
                    setRetryChecking(false);
                    setRetryState('active');
                  }}
                  onAfterNavigate={close}
                  hideTitle
                />
              ) : (
                <div className="p-4 text-[13px] text-ink-muted">No review available yet.</div>
              )
            }
            canGoFirst={canGoFirst}
            canGoPrev={canGoPrev}
            canGoNext={canGoNext}
            canGoLast={canGoLast}
            onFirst={() => goToPly(0, false)}
            onPrev={stepPrev}
            onNext={stepNext}
            onSmartNext={handleSmartNext}
            isSmartNextPlaying={smartNextTargetPly !== null}
            onLast={() => goToPly(game.moves.length, true)}
            onSelectPly={(ply) => goToPly(ply, true)}
            onExplain={handleExplain}
            onBest={() => setBestHintOn((v) => !v)}
            onStartRetry={() => {
              setSmartNextTargetPly(null);
              cancelRetryCheck();
              setPendingPromotion(null);
              setRetrySolved(null);
              exitVariation();
              setRetryState('active');
            }}
            onCancelRetry={() => {
              cancelRetryCheck();
              setPendingPromotion(null);
              setRetrySolved(null);
              setRetryState('idle');
            }}
            onFlip={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
            isPlayingAuto={isPlayingAuto}
            onToggleAutoPlay={() => {
              setSmartNextTargetPly(null);
              setIsPlayingAuto((p) => !p);
            }}
            onOpenMore={() => setMobileReviewMoreOpen(true)}
            onStartReview={() => void startGameReview()}
            onCancelReview={cancelReview}
            stockfishVariant={prefs.stockfishVariant}
            onChangeStockfishVariant={(v) => updatePrefs({ stockfishVariant: v })}
          />
          </div>
        )}

        {view === 'review' && game && isCompact && mobileSubMode === 'analysis' && (
          <div key="mobile-sub-analysis" className="pb-m3-fade-through flex min-h-0 flex-1 flex-col overflow-hidden">
          <MobileAnalysisView
            game={game}
            orientation={orientation}
            currentFen={activeFen}
            review={review}
            reviewing={reviewing}
            currentPly={currentPly}
            currentAnalyzed={currentAnalyzed}
            analyzedByPly={analyzedByPly}
            currentScore={currentScore}
            currentScoreLabel={hasEval ? formatScore(currentScore) : '—'}
            hasEval={hasEval}
            isLiveEvalLoading={liveEvalLoading}
            liveLine={inVariation ? (variationLine ?? undefined) : liveLineByPly.get(currentPly)}
            inVariation={inVariation}
            variationClassification={currentVarMove?.classification}
            variationMovesSan={variationMovesSan}
            onExitVariation={exitVariation}
            board={boardStageNode}
            summary={
              review ? (
                <MobileReviewSummary
                  review={review}
                  game={game}
                  currentPly={currentPly}
                  onSelectPly={(ply) => goToPly(ply, true)}
                  onShare={() => void handleSharePgn()}
                  shareCopied={shareCopied}
                  onNewGame={() => openMorePage('import')}
                  expanded={summaryExpanded}
                  onToggleExpanded={() => setSummaryExpanded((v) => !v)}
                  onStartRetryAtPly={(ply) => {
                    goToPly(ply, true);
                    setRetrySolved(null);
                    setRetryChecking(false);
                    setRetryState('active');
                  }}
                  hideTitle
                />
              ) : (
                <div className="p-4 text-[13px] text-ink-muted">No review available yet.</div>
              )
            }
            renderSummary={(close) =>
              review ? (
                <MobileReviewSummary
                  review={review}
                  game={game}
                  currentPly={currentPly}
                  onSelectPly={(ply) => goToPly(ply, true)}
                  onShare={() => void handleSharePgn()}
                  shareCopied={shareCopied}
                  onNewGame={() => openMorePage('import')}
                  expanded={summaryExpanded}
                  onToggleExpanded={() => setSummaryExpanded((v) => !v)}
                  onStartRetryAtPly={(ply) => {
                    goToPly(ply, true);
                    setRetrySolved(null);
                    setRetryChecking(false);
                    setRetryState('active');
                  }}
                  onAfterNavigate={close}
                  hideTitle
                />
              ) : (
                <div className="p-4 text-[13px] text-ink-muted">No review available yet.</div>
              )
            }
            canGoPrev={canGoPrev}
            canGoNext={canGoNext}
            onSelectPly={(ply) => goToPly(ply, true)}
            onPrev={stepPrev}
            onNext={stepNext}
            onPrimaryCta={() => {
              setMobileSubMode('game-review');
              if (!review && !reviewing) void startGameReview();
            }}
            onFlipBoard={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
            onOpenImport={() => openMorePage('import')}
            onOpenHistory={() => openMorePage('history')}
            onOpenThemes={() => openMorePage('themes')}
            onOpenPlay={() => navigateTo('play')}
            onOpenSettings={() => openMorePage('settings')}
          />
          </div>
        )}

        {view === 'review' && game && !isCompact && (
          <DesktopBoardShell
            sidebarAs="section"
            sidebarAriaLabel="Game Review panel"
            topBar={renderPlayerBar(topColor)}
            bottomBar={renderPlayerBar(bottomColor)}
            evalBar={
              <EvalBar
                score={currentScore}
                orientation={orientation}
                isAnalyzing={reviewing || liveEvalLoading}
                hasEval={hasEval}
              />
            }
            mobileTabletEvalBar={
              <HorizontalEvalBar
                score={currentScore}
                isAnalyzing={reviewing || liveEvalLoading}
                hasEval={hasEval}
              />
            }
            board={boardStageNode}
            sidebar={
              <>
              <h1 className="sr-only">
                Game Review — {game.white.name} vs {game.black.name}
                {game.opening?.name ? `, ${game.opening.name}` : ''}
              </h1>
              {/* Panel Header */}
              <div className="flex h-[54px] shrink-0 items-center justify-between gap-2 border-b border-white/8 bg-[#24221f] px-3.5">
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <ReviewIcon size={22} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13.5px] font-extrabold leading-tight tracking-[-0.015em] text-ink">
                      {game.opening?.name ?? 'Game Review'}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-medium text-ink-dim">
                      {game.opening?.eco && (
                        <span className="shrink-0 rounded-[4px] bg-[#37342f] px-1.5 py-[1px] font-mono text-[11px] font-bold text-ink-muted">
                          {game.opening.eco}
                        </span>
                      )}
                      {game.result !== '*' && (
                        <span className="shrink-0 rounded-[4px] bg-[#1c1b19] px-1.5 py-[1px] font-mono text-[11px] font-bold text-ink-muted tabular-nums">
                          {game.result}
                        </span>
                      )}
                      <span className="truncate font-mono">{panelSubtitle}</span>
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {review && !reviewing && (
                    <button
                      type="button"
                      onClick={() => setDesktopSummaryOpen(true)}
                      title="View Game Review Summary"
                      aria-label="View Game Review Summary"
                      className="pb-btn-secondary flex h-8 items-center gap-1.5 rounded-[8px] px-2.5 text-[11.5px] font-bold"
                    >
                      <BarChart3 size={14} aria-hidden="true" />
                      <span>Summary</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
                    title="Flip board (F)"
                    aria-label="Flip board"
                    className="pb-btn-secondary flex h-8 w-8 items-center justify-center rounded-[8px] text-ink hover:text-white"
                  >
                    <FlipBoardIcon size={17} aria-hidden="true" />
                  </button>
                  <div ref={reviewMoreRef} className="relative">
                    <button
                      ref={reviewMoreButtonRef}
                      type="button"
                      onClick={() => setReviewMoreOpen((v) => !v)}
                      aria-haspopup="menu"
                      aria-expanded={reviewMoreOpen}
                      aria-controls="review-header-more-menu"
                      aria-label="More review actions"
                      title="More review actions"
                      className="pb-btn-secondary flex h-8 w-8 items-center justify-center rounded-[8px] text-ink-muted hover:text-white"
                    >
                      <MoreHorizontal size={16} aria-hidden="true" />
                    </button>
                    {reviewMoreOpen && (
                      <div
                        id="review-header-more-menu"
                        role="menu"
                        aria-label="Review actions"
                        className="absolute right-0 top-[calc(100%+6px)] z-30 w-56 rounded-[10px] border border-white/12 bg-[#2b2926] p-1 shadow-[0_12px_28px_rgba(0,0,0,0.45)]"
                      >
                        {review && !reviewing && reviewStopPlies.length > 0 && (
                          <button
                            type="button"
                            role="menuitemcheckbox"
                            aria-checked={guidedKeyMoments}
                            onClick={() => {
                              setSmartNextTargetPly(null);
                              setGuidedKeyMoments((v) => !v);
                              setReviewMoreOpen(false);
                            }}
                            className="flex w-full items-center justify-between gap-2 rounded-[7px] px-2.5 py-2 text-left text-[12px] font-semibold text-ink transition-colors hover:bg-white/8 focus-visible:bg-white/10 focus-visible:outline-none"
                          >
                            <span className="flex items-center gap-2">
                              <Crosshair size={14} className={guidedKeyMoments ? 'text-[#a3d46d]' : 'text-ink-muted'} aria-hidden="true" />
                              <span>Auto-stop at key moves</span>
                            </span>
                            <span className="font-mono text-[11px] font-bold uppercase text-ink-dim">
                              {guidedKeyMoments ? 'On' : 'Off'}
                            </span>
                          </button>
                        )}
                        {review && !reviewing && (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setReviewMoreOpen(false);
                              void startGameReview();
                            }}
                            className="flex w-full items-center gap-2 rounded-[7px] px-2.5 py-2 text-left text-[12px] font-semibold text-ink transition-colors hover:bg-white/8 focus-visible:bg-white/10 focus-visible:outline-none"
                          >
                            <GameReviewCtaIcon size={15} aria-hidden="true" />
                            <span>Re-run Game Review</span>
                          </button>
                        )}
                        <div className="my-1 border-t border-white/8 pt-1 px-2 pb-1">
                          <div className="mb-1 text-[10px] font-bold uppercase tracking-[0.06em] text-ink-dim">
                            Analysis Engine
                          </div>
                          <div className="grid grid-cols-2 gap-1 rounded-[7px] bg-[#1c1b19] p-0.5" role="radiogroup" aria-label="Stockfish engine variant">
                            {(['lite', 'full'] as StockfishVariant[]).map((v) => {
                              const active = prefs.stockfishVariant === v;
                              return (
                                <button
                                  key={v}
                                  type="button"
                                  role="radio"
                                  aria-checked={active}
                                  onClick={() => updatePrefs({ stockfishVariant: v })}
                                  className={`rounded-[5px] px-2 py-1 text-[11px] font-bold transition-colors ${
                                    active ? 'bg-[#3c4a2f] text-[#d9f0ba]' : 'text-ink-muted hover:text-ink'
                                  }`}
                                >
                                  {v === 'lite' ? 'SF 19 Lite' : 'SF 19 Full'}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setReviewMoreOpen(false);
                            openMorePage('import');
                          }}
                          className="flex w-full items-center gap-2 rounded-[7px] px-2.5 py-2 text-left text-[12px] font-semibold text-ink transition-colors hover:bg-white/8 focus-visible:bg-white/10 focus-visible:outline-none"
                        >
                          <ImportIcon size={14} aria-hidden="true" />
                          <span>Import another game</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setReviewMoreOpen(false);
                            setShortcutsOpen(true);
                          }}
                          className="flex w-full items-center justify-between gap-2 rounded-[7px] px-2.5 py-2 text-left text-[12px] font-semibold text-ink transition-colors hover:bg-white/8 focus-visible:bg-white/10 focus-visible:outline-none"
                        >
                          <span className="flex items-center gap-2">
                            <Keyboard size={14} className="text-ink-muted" aria-hidden="true" />
                            <span>Shortcuts</span>
                          </span>
                          <span className="font-mono text-[11px] font-bold text-ink-dim">?</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Depth / engine mismatch indicator */}
              {hasDepthMismatch && review && (
                <div className="flex items-center justify-between gap-2 border-b border-white/8 bg-[#22201d] px-4 py-1.5 text-[11px] text-ink-dim">
                  <span className="truncate font-mono tabular-nums">
                    {hasEngineMismatch
                      ? `${reviewUsedFull ? 'SF 19 Full' : 'SF 19 Lite'} · Settings: ${activeEngineMeta.shortLabel}`
                      : `Depth ${review.targetDepth} · Settings: ${settingsDepth}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => void startGameReview()}
                    className="shrink-0 rounded-[5px] border border-white/12 bg-white/5 px-2 py-0.5 text-[11px] font-bold text-ink-muted transition-colors hover:border-white/25 hover:bg-white/10 hover:text-ink"
                  >
                    Re-run
                  </button>
                </div>
              )}

              {/* Review error */}
              {reviewError && (
                <div className="border-b border-white/8 bg-[#262421] px-4 py-2">
                  <div
                    role="alert"
                    className="flex items-center justify-between gap-2 rounded-[7px] border border-[#ca3431]/50 bg-[#ca3431]/20 px-3 py-2 text-[12px] text-[#f5b4b2]"
                  >
                    <span className="min-w-0 flex-1">{reviewError}</span>
                    <button
                      type="button"
                      disabled={reviewing}
                      onClick={() => void startGameReview()}
                      className="shrink-0 rounded-[5px] border border-[#f5b4b2]/40 bg-[#ca3431]/30 px-2.5 py-1 text-[11px] font-bold text-[#fde4e3] transition-colors hover:bg-[#ca3431]/50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Try again
                    </button>
                  </div>
                </div>
              )}

              {/* Fixed-height Coach Stage so changing commentary/AI text never shifts controls below */}
              <div className="pb-scroll h-[196px] shrink-0 overflow-y-auto border-b border-white/8 bg-[#262421] px-4 py-3">
                <CoachCard
                  game={game}
                  move={currentMove}
                  analyzed={currentAnalyzed}
                  coachGender={coachGender}
                  byokCoach={prefs.byokCoach}
                  aiCoachAutoExplain={prefs.aiCoachAutoExplain && smartNextTargetPly === null && !isPlayingAuto}
                  retryState={retryState}
                  reviewing={reviewing}
                  hasReview={Boolean(review)}
                  isSpeaking={isSpeaking}
                  ttsNotice={ttsNotice}
                  retryChecking={retryChecking}
                  retrySolvedSan={retrySolved?.san}
                  retrySolvedIsBest={retrySolved?.isBest}
                  inVariation={inVariation}
                  variationMove={currentVarMove}
                  variationEvaluating={variationEvaluating}
                  variationMovesSan={variationMovesSan}
                  variationLine={variationLine ?? undefined}
                  variationScoreLabel={hasEval ? formatScore(currentScore) : undefined}
                  onExitVariation={exitVariation}
                  onExplain={handleExplain}
                  onStartRetry={() => {
                    setSmartNextTargetPly(null);
                    cancelRetryCheck();
                    setPendingPromotion(null);
                    setRetrySolved(null);
                    exitVariation();
                    setRetryState('active');
                  }}
                  onCancelRetry={() => {
                    cancelRetryCheck();
                    setPendingPromotion(null);
                    setRetrySolved(null);
                    setRetryState('idle');
                  }}
                />
              </div>

              {/* Unified Locked Action + Transport Dock directly below Coach (never buried at the bottom or shifting Y) */}
              <div className="shrink-0 space-y-2 border-b border-white/8 bg-[#22211f] px-4 py-2.5">
                {/* Row 1: Fixed-height primary CTA / reviewing progress */}
                <div className="h-[46px] w-full">
                  {reviewing && progress ? (
                    <div className="flex h-full flex-col justify-center gap-1.5 rounded-[10px] border border-white/8 bg-[#1f1e1c] px-3">
                      <div className="flex items-center justify-between text-[12px] text-ink-muted">
                        <span className="inline-flex min-w-0 items-center gap-1.5 font-bold text-ink">
                          <Loader2 size={14} className="shrink-0 animate-spin text-[#a9d874]" />
                          <span className="truncate">{progressLabelText}</span>
                        </span>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="font-mono font-bold tabular-nums text-[#a9d874]">{progressPct}%</span>
                          <button
                            type="button"
                            onClick={cancelReview}
                            aria-label="Cancel Game Review"
                            className="pb-btn-ghost flex h-6 w-6 items-center justify-center rounded-[6px]"
                          >
                            <CloseIcon size={15} />
                          </button>
                        </div>
                      </div>
                      <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-[#141311]">
                        <div
                          className="h-full w-full origin-left rounded-full bg-[#7fbf45] transition-transform duration-200"
                          style={{ transform: `scaleX(${Math.max(0, Math.min(1, progressPct / 100))})` }}
                        />
                      </div>
                    </div>
                  ) : !review ? (
                    <div className="flex h-full items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void startGameReview()}
                        disabled={game.moves.length === 0}
                        className="pb-btn-primary inline-flex h-[46px] flex-1 items-center justify-center gap-2 rounded-[10px] px-3 text-[15.5px] font-extrabold tracking-[-0.015em] disabled:opacity-45"
                      >
                        <GameReviewCtaIcon size={24} />
                        <span>Game Review</span>
                      </button>
                      <div
                        role="radiogroup"
                        aria-label="Stockfish engine for Game Review"
                        className="flex h-[46px] shrink-0 items-center rounded-[10px] border border-white/10 bg-[#1a1917] p-1"
                      >
                        {(['lite', 'full'] as StockfishVariant[]).map((v) => {
                          const active = prefs.stockfishVariant === v;
                          return (
                            <button
                              key={v}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              title={STOCKFISH_VARIANT_META[v].description}
                              onClick={() => updatePrefs({ stockfishVariant: v })}
                              className={`h-full rounded-[7px] px-2.5 text-[11.5px] font-extrabold transition-colors ${
                                active
                                  ? 'bg-[#364429] text-[#d9f0ba]'
                                  : 'text-ink-muted hover:text-ink'
                              }`}
                            >
                              {v === 'lite' ? 'Lite' : 'Full'}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : inVariation ? (
                    <button
                      type="button"
                      onClick={exitVariation}
                      className="pb-btn-primary inline-flex h-[46px] w-full items-center justify-center gap-2 rounded-[10px] px-4 text-[16px] font-extrabold tracking-[-0.015em]"
                    >
                      <RematchIcon size={21} />
                      <span>Resume</span>
                    </button>
                  ) : isRetryActive ? (
                    <button
                      type="button"
                      onClick={() => {
                        cancelRetryCheck();
                        setPendingPromotion(null);
                        setRetrySolved(null);
                        setRetryState('idle');
                      }}
                      className="pb-btn-primary inline-flex h-[46px] w-full items-center justify-center gap-2 rounded-[10px] px-4 text-[16px] font-extrabold tracking-[-0.015em]"
                    >
                      <span>Resume</span>
                      <NextIcon size={23} />
                    </button>
                  ) : currentPly < game.moves.length ? (
                    <button
                      type="button"
                      onClick={handleSmartNext}
                      title={
                        smartNextTargetPly !== null
                          ? 'Click again to jump straight to the next key move'
                          : guidedKeyMoments
                            ? 'Auto-play to the next mistake or key move'
                            : 'Next move'
                      }
                      className="pb-btn-primary inline-flex h-[46px] w-full items-center justify-center gap-2 rounded-[10px] px-4 text-[16px] font-extrabold tracking-[-0.015em]"
                    >
                      <span>Next</span>
                      {smartNextTargetPly !== null ? (
                        <span className="inline-flex animate-pulse">
                          <NextIcon size={23} />
                        </span>
                      ) : (
                        <NextIcon size={23} />
                      )}
                    </button>
                  ) : (
                    <div className="flex h-full gap-2">
                      <button
                        type="button"
                        onClick={() => setDesktopSummaryOpen(true)}
                        className="pb-btn-primary inline-flex h-[46px] flex-1 items-center justify-center gap-2 rounded-[10px] px-3 text-[15.5px] font-extrabold tracking-[-0.015em]"
                      >
                        <BarChart3 size={21} />
                        <span>View Summary</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const first = keyMoments.find((m) => isRetryableClassification(m.classification));
                          if (first) {
                            goToPly(first.ply, true);
                            setRetrySolved(null);
                            setRetryChecking(false);
                            setRetryState('active');
                          }
                        }}
                        disabled={!keyMoments.some((m) => isRetryableClassification(m.classification))}
                        title="Retry a key mistake"
                        className="pb-btn-secondary inline-flex h-[46px] items-center justify-center gap-1.5 rounded-[10px] px-3 text-[12.5px] font-extrabold disabled:opacity-40"
                      >
                        <RotateCcw size={17} />
                        <span>Retry mistakes</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Row 2: Fixed 5-button Quick Navigation transport bar right under primary CTA */}
                <div role="group" aria-label="Move navigation" className="grid h-[42px] grid-cols-5 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsPlayingAuto(false);
                      goToPly(0, false);
                    }}
                    disabled={!canGoFirst}
                    aria-label="First move"
                    title="First move (Home)"
                    className="pb-btn-secondary flex h-[42px] w-full items-center justify-center rounded-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a3dd63]/70"
                  >
                    <FirstIcon size={23} />
                  </button>
                  <button
                    type="button"
                    onClick={stepPrev}
                    disabled={!canGoPrev}
                    aria-label="Previous move"
                    title="Previous move (←)"
                    className="pb-btn-secondary flex h-[42px] w-full items-center justify-center rounded-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a3dd63]/70"
                  >
                    <PrevIcon size={23} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSmartNextTargetPly(null);
                      setIsPlayingAuto((p) => !p);
                    }}
                    disabled={reviewing || inVariation || currentPly >= game.moves.length}
                    aria-label={isPlayingAuto ? 'Pause replay' : 'Auto-play replay'}
                    title={isPlayingAuto ? 'Pause replay (Space)' : 'Auto-play replay (Space)'}
                    className="pb-btn-secondary pb-btn-transport-play flex h-[42px] w-full items-center justify-center rounded-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a3dd63]/70"
                  >
                    {isPlayingAuto ? <PauseGlyphIcon size={24} /> : <PlayGlyphIcon size={24} />}
                  </button>
                  <button
                    type="button"
                    onClick={stepNext}
                    disabled={!canGoNext}
                    aria-label="Next move"
                    title="Next move (→)"
                    className="pb-btn-secondary flex h-[42px] w-full items-center justify-center rounded-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a3dd63]/70"
                  >
                    <NextIcon size={23} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsPlayingAuto(false);
                      goToPly(game.moves.length, true);
                    }}
                    disabled={!canGoLast}
                    aria-label="Last move"
                    title="Last move (End)"
                    className="pb-btn-secondary flex h-[42px] w-full items-center justify-center rounded-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a3dd63]/70"
                  >
                    <LastIcon size={23} />
                  </button>
                </div>

                {/* Row 3: Optional Guided Review Stops bar placed below controls so toggling never shifts Row 1/2 */}
                {review && !reviewing && guidedKeyMoments && reviewStopPlies.length > 0 && (
                  <div
                    role="group"
                    aria-label="Guided Review Stops"
                    className="flex items-center justify-between gap-2 rounded-[9px] border border-[#7fbf45]/30 bg-[#252e1e] px-3 py-1.5"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <Crosshair
                        size={14}
                        className={`shrink-0 text-[#a9d874] ${smartNextTargetPly !== null ? 'animate-pulse' : ''}`}
                      />
                      <div className="min-w-0">
                        <div className="text-[11.5px] font-extrabold leading-tight text-[#d9f0ba]">
                          {playingTargetMove
                            ? 'Playing to key move…'
                            : activeStopMove
                              ? `Key move ${currentStopIndex + 1} of ${reviewStopPlies.length}`
                              : `${reviewStopPlies.length} key moves`}
                        </div>
                        <p className="truncate text-[11px] text-ink-dim">
                          {playingTargetMove
                            ? `Stopping at ${playingTargetMove.moveNumber}${playingTargetMove.color === 'black' ? '…' : '.'} ${playingTargetMove.san} · ${CLASSIFICATION_META[playingTargetMove.classification].label}`
                            : activeStopMove
                              ? `${activeStopMove.san} · ${CLASSIFICATION_META[activeStopMove.classification].label}`
                              : nextStopMove
                                ? `Next stop: ${nextStopMove.moveNumber}${nextStopMove.color === 'black' ? '…' : '.'} ${nextStopMove.san} · ${CLASSIFICATION_META[nextStopMove.classification].label}`
                                : 'Auto-stops at mistakes & key choices'}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (prevReviewStopPly !== null) goToPly(prevReviewStopPly, true);
                        }}
                        disabled={prevReviewStopPly === null}
                        aria-label="Previous key move"
                        className="pb-btn-secondary flex h-8 w-8 items-center justify-center rounded-[7px] disabled:opacity-40"
                      >
                        <PrevIcon size={17} />
                      </button>
                      <button
                        type="button"
                        onClick={handleSmartNext}
                        disabled={nextReviewStopPly === null && smartNextTargetPly === null}
                        aria-label="Play to next key move"
                        className="pb-btn-secondary flex h-8 w-8 items-center justify-center rounded-[7px] disabled:opacity-40"
                      >
                        <NextIcon size={17} />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Move List */}
              <div className="flex min-h-[140px] flex-1 flex-col overflow-hidden">
                <MoveList
                  moves={game.moves}
                  analyzedByPly={analyzedByPly}
                  currentPly={currentPly}
                  onSelectPly={(ply) => goToPly(ply, true)}
                  result={game.result}
                />
              </div>

              {/* Bottom Overview Dock: Eval Graph + Classification Counts (only shown after review) */}
              {review && (
                <div className="shrink-0 space-y-2 border-t border-white/8 bg-[#22211f] px-4 py-2.5">
                  <EvalGraph
                    review={review}
                    currentPly={currentPly}
                    onSelectPly={(ply) => goToPly(ply, true)}
                  />

                  {summaryColumns.length > 0 && (
                    <table className="hidden w-full table-fixed text-[11px] font-bold lg:table">
                      <caption className="sr-only">Move classification counts by player</caption>
                      <thead>
                        <tr>
                          <th className="w-[78px] text-left">
                            <span className="sr-only">Player</span>
                          </th>
                          {summaryColumns.map((k) => (
                            <th key={k} className="pb-1 text-center" title={CLASSIFICATION_META[k].label}>
                              <span className="sr-only">{CLASSIFICATION_META[k].label}</span>
                              <span className="inline-flex justify-center" aria-hidden="true">
                                <ClassificationBadge classification={k} size="sm" />
                              </span>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {(
                          [
                            { name: game.white.name, counts: review.whiteCounts },
                            { name: game.black.name, counts: review.blackCounts },
                          ] as const
                        ).map((row) => (
                          <tr key={row.name}>
                            <td
                              className="truncate pr-1 text-[11px] font-extrabold uppercase tracking-[0.06em] text-ink-dim"
                              title={row.name}
                            >
                              {row.name}
                            </td>
                            {summaryColumns.map((k) => (
                              <td
                                key={k}
                                className="text-center font-mono tabular-nums text-[#dad6cd]"
                                aria-label={`${CLASSIFICATION_META[k].label}: ${row.counts[k] ?? 0}`}
                              >
                                {row.counts[k] ?? 0}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
              </>
            }
          />
        )}

        {view === 'more' && (
          <div key="mobile-more-page" className="pb-view-enter md:hidden">
            <MobileMorePage onNavigate={openMorePage} onPreload={preloadViewChunk} />
          </div>
        )}

        {view === 'import' && (
          <div className="pb-view-enter">
            <ImportHub
              savedRecords={savedRecords}
              onLoadGame={handleLoadGame}
              onOpenSaved={handleOpenSaved}
              onDeleteSaved={handleDeleteSaved}
              onViewHistory={() => openMorePage('history')}
            />
          </div>
        )}

        {view === 'history' && (
          <div className="pb-view-enter">
            <HistoryPage
              savedRecords={savedRecords}
              onOpenSaved={handleOpenSaved}
              onDeleteSaved={handleDeleteSaved}
              onImportGame={() => openMorePage('import')}
              onPlayBots={() => navigateTo('play')}
            />
          </div>
        )}

        {view === 'play' && (
          <LocalPlayWorkspace
            prefs={prefs}
            onAnalyzeGame={(g) => handleLoadGame(g, true)}
            onGameFinished={handleSaveCompletedPlayGame}
            onExit={() => navigateTo('review')}
            onOpenSettings={() => openMorePage('settings')}
            onImmersiveChange={setPlayImmersive}
            requestedPlayMode={requestedPlayMode}
            initialRoomCode={initialRoomCode}
            onClearInitialRoomCode={() => setInitialRoomCode(null)}
            hideMobileHeader
          />
        )}

        {view === 'puzzles' && (
          <PuzzleWorkspace
            prefs={prefs}
            onAnalyzeGame={(g) => handleLoadGame(g, true)}
            onOpenSettings={() => openMorePage('settings')}
            requestedNav={requestedPuzzleNav}
          />
        )}

        {view === 'lessons' && (
          <LessonsWorkspace
            prefs={prefs}
            onOpenSettings={() => openMorePage('settings')}
            onSpeakText={(t) => speakText(t)}
            onPrefetchText={prefetchText}
            onStopSpeak={stopSpeak}
            onImmersiveChange={setLessonImmersive}
          />
        )}

        {view === 'openings' && (
          <OpeningExplorerWorkspace
            prefs={prefs}
            onAnalyzeGame={(g) => handleLoadGame(g, true)}
            onOpenSettings={() => openMorePage('settings')}
            onImmersiveChange={setOpeningsImmersive}
          />
        )}

        {view === 'themes' && <div className="pb-view-enter"><ThemeCustomizer prefs={prefs} onUpdate={updatePrefs} /></div>}

        {view === 'settings' && (
          <div className="pb-view-enter">
          <SettingsPanel
            prefs={prefs}
            onUpdate={updatePrefs}
            onTestSpeak={(text) => speakText(text, true)}
            speechPhase={speechPhase}
          />
          </div>
        )}
      </main>

      {/* Desktop Game Review Summary modal */}
      {desktopSummaryOpen && review && game && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Game Review Summary"
          onPointerDown={() => setDesktopSummaryOpen(false)}
          className="pb-backdrop-enter fixed inset-0 z-[60] flex items-end justify-center bg-black/76 p-0 sm:items-center sm:p-4 md:backdrop-blur-[2px]"
        >
          <div
            ref={desktopSummaryRef}
            onPointerDown={(e) => e.stopPropagation()}
            className="pb-dialog-enter flex max-h-[88dvh] w-full max-w-[560px] flex-col overflow-hidden rounded-t-[28px] border border-white/10 bg-[#262421] pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_24px_60px_rgba(0,0,0,0.65)] sm:rounded-[18px] sm:pb-0"
          >
            <div className="flex h-12 shrink-0 items-center justify-between border-b border-white/8 px-4">
              <h2 className="text-[14px] font-extrabold tracking-[-0.015em] text-ink">
                Game Review Summary
              </h2>
              <button
                type="button"
                onClick={() => setDesktopSummaryOpen(false)}
                aria-label="Close Game Review Summary"
                data-autofocus
                className="pb-btn-ghost flex h-11 w-11 items-center justify-center rounded-[10px]"
              >
                <CloseIcon size={18} />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <MobileReviewSummary
                review={review}
                game={game}
                currentPly={currentPly}
                onSelectPly={(ply) => {
                  goToPly(ply, true);
                  setDesktopSummaryOpen(false);
                }}
                onShare={() => void handleSharePgn()}
                shareCopied={shareCopied}
                onNewGame={() => {
                  setDesktopSummaryOpen(false);
                  openMorePage('import');
                }}
                expanded={summaryExpanded}
                onToggleExpanded={() => setSummaryExpanded((v) => !v)}
                onStartRetryAtPly={(ply) => {
                  goToPly(ply, true);
                  setRetrySolved(null);
                  setRetryChecking(false);
                  setRetryState('active');
                  setDesktopSummaryOpen(false);
                }}
                hideTitle
              />
            </div>
          </div>
        </div>
      )}

      {/* Keyboard shortcuts modal (?) */}
      {shortcutsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Keyboard shortcuts"
          onPointerDown={() => setShortcutsOpen(false)}
          className="pb-backdrop-enter fixed inset-0 z-[60] flex items-end justify-center bg-black/76 p-0 sm:items-center sm:p-4 md:backdrop-blur-[2px]"
        >
          <div
            ref={shortcutsRef}
            onPointerDown={(e) => e.stopPropagation()}
            className="pb-dialog-enter max-h-[88dvh] w-full max-w-[380px] overflow-y-auto rounded-t-[28px] border border-white/10 bg-[#262421] pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_24px_60px_rgba(0,0,0,0.65)] sm:rounded-[18px] sm:pb-0"
          >
            <div className="flex h-12 items-center justify-between border-b border-white/8 px-4">
              <h2 className="flex items-center gap-2 text-[14px] font-extrabold text-ink">
                <Keyboard size={16} className="text-[#a9d874]" />
                <span>Keyboard Shortcuts</span>
              </h2>
              <button
                type="button"
                onClick={() => setShortcutsOpen(false)}
                aria-label="Close keyboard shortcuts"
                data-autofocus
                className="pb-btn-ghost flex h-11 w-11 items-center justify-center rounded-[10px]"
              >
                <CloseIcon size={18} />
              </button>
            </div>
            <div className="space-y-2 p-4 text-[13px]">
              {[
                { keys: '← / →', desc: 'Previous / next move (or What-If step)' },
                { keys: 'Home / End', desc: 'Jump to first / last position' },
                { keys: 'Space', desc: 'Play or pause auto-replay' },
                { keys: 'F', desc: 'Flip board orientation' },
                { keys: 'Esc', desc: 'Exit What-If, cancel dialog or annotations' },
                { keys: 'Right-click', desc: 'Toggle red square or drag arrow' },
                { keys: '?', desc: 'Toggle this shortcuts sheet' },
              ].map((item) => (
                <div
                  key={item.keys}
                  className="flex items-center justify-between gap-3 rounded-[8px] bg-[#1f1e1c] px-3 py-2"
                >
                  <span className="text-ink-muted">{item.desc}</span>
                  <kbd className="shrink-0 rounded-[5px] border border-white/15 bg-[#2e2c28] px-2 py-0.5 font-mono text-[11px] font-bold text-ink">
                    {item.keys}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Review Options Bottom Sheet */}
      {isCompact && view === 'review' && game && (
        <MobileBottomSheet
          open={mobileReviewMoreOpen}
          onClose={() => setMobileReviewMoreOpen(false)}
          title="Review options"
        >
          <div className="divide-y divide-white/[0.06] px-2">
            <button
              type="button"
              onClick={() => {
                setOrientation((o) => (o === 'white' ? 'black' : 'white'));
                setMobileReviewMoreOpen(false);
              }}
              className="flex min-h-[52px] w-full items-center gap-3.5 rounded-[12px] px-3 text-left text-[14.5px] font-bold text-ink active:bg-white/[0.06]"
            >
              <span className="shrink-0 text-ink-muted" aria-hidden="true">
                <FlipBoardIcon size={20} />
              </span>
              <span>Flip board</span>
            </button>

            <button
              type="button"
              disabled={reviewing || inVariation || currentPly >= game.moves.length}
              onClick={() => {
                setSmartNextTargetPly(null);
                setIsPlayingAuto((p) => !p);
                setMobileReviewMoreOpen(false);
              }}
              className="flex min-h-[52px] w-full items-center gap-3.5 rounded-[12px] px-3 text-left text-[14.5px] font-bold text-ink active:bg-white/[0.06] disabled:opacity-40"
            >
              <span className={`shrink-0 ${isPlayingAuto ? 'text-[#7fbf45]' : 'text-ink-muted'}`} aria-hidden="true">
                {isPlayingAuto ? <PauseGlyphIcon size={20} /> : <PlayGlyphIcon size={20} />}
              </span>
              <span>{isPlayingAuto ? 'Pause auto-play' : 'Auto-play replay'}</span>
            </button>

            {review && !reviewing && reviewStopPlies.length > 0 && (
              <button
                type="button"
                role="switch"
                aria-checked={guidedKeyMoments}
                onClick={() => {
                  setSmartNextTargetPly(null);
                  setGuidedKeyMoments((v) => !v);
                }}
                className="flex min-h-[52px] w-full items-center justify-between gap-3 rounded-[12px] px-3 text-left text-[14.5px] font-bold text-ink active:bg-white/[0.06]"
              >
                <span className="flex items-center gap-3.5">
                  <Crosshair
                    size={20}
                    className={`shrink-0 ${guidedKeyMoments ? 'text-[#7fbf45]' : 'text-ink-muted'}`}
                    aria-hidden="true"
                  />
                  <span>Auto-stop at key moves</span>
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase ${
                    guidedKeyMoments ? 'bg-[#2a3324] text-[#a9d874]' : 'bg-white/[0.07] text-ink-dim'
                  }`}
                >
                  {guidedKeyMoments ? 'On' : 'Off'}
                </span>
              </button>
            )}

            <button
              type="button"
              role="switch"
              aria-checked={prefs.ttsEnabled}
              onClick={() => {
                const next = !prefs.ttsEnabled;
                if (!next) stopSpeak();
                updatePrefs({ ttsEnabled: next });
              }}
              className="flex min-h-[52px] w-full items-center justify-between gap-3 rounded-[12px] px-3 text-left text-[14.5px] font-bold text-ink active:bg-white/[0.06]"
            >
              <span className="flex items-center gap-3.5">
                {prefs.ttsEnabled ? (
                  <Volume2 size={20} className="shrink-0 text-[#7fbf45]" aria-hidden="true" />
                ) : (
                  <VolumeX size={20} className="shrink-0 text-ink-muted" aria-hidden="true" />
                )}
                <span>Voiceover</span>
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase ${
                  prefs.ttsEnabled ? 'bg-[#2a3324] text-[#a9d874]' : 'bg-white/[0.07] text-ink-dim'
                }`}
              >
                {prefs.ttsEnabled ? 'On' : 'Off'}
              </span>
            </button>

            {review && !reviewing && (
              <button
                type="button"
                onClick={() => {
                  setMobileReviewMoreOpen(false);
                  void startGameReview();
                }}
                className="flex min-h-[52px] w-full items-center gap-3.5 rounded-[12px] px-3 text-left text-[14.5px] font-bold text-ink active:bg-white/[0.06]"
              >
                <span className="shrink-0 text-[#7fbf45]" aria-hidden="true">
                  <GameReviewCtaIcon size={20} />
                </span>
                <span>Re-run Game Review</span>
              </button>
            )}

            <div className="flex min-h-[52px] w-full items-center justify-between gap-3 px-3 py-2">
              <span className="flex items-center gap-3.5 text-[14.5px] font-bold text-ink">
                <Cpu size={20} className="shrink-0 text-ink-muted" aria-hidden="true" />
                <span>Engine</span>
              </span>
              <div
                role="radiogroup"
                aria-label="Stockfish engine variant"
                className="inline-flex rounded-[9px] border border-white/10 bg-[#1a1917] p-0.5"
              >
                {(['lite', 'full'] as StockfishVariant[]).map((v) => {
                  const active = prefs.stockfishVariant === v;
                  return (
                    <button
                      key={v}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => updatePrefs({ stockfishVariant: v })}
                      className={`min-h-[34px] rounded-[7px] px-3 text-[12px] font-extrabold transition-colors ${
                        active ? 'bg-[#364429] text-[#d9f0ba]' : 'text-ink-muted'
                      }`}
                    >
                      {v === 'lite' ? 'SF 19 Lite' : 'SF 19 Full'}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleSharePgn()}
              className="flex min-h-[52px] w-full items-center gap-3.5 rounded-[12px] px-3 text-left text-[14.5px] font-bold text-ink active:bg-white/[0.06]"
            >
              {shareCopied ? (
                <Check size={19} className="shrink-0 text-[#7fbf45]" aria-hidden="true" />
              ) : (
                <Copy size={19} className="shrink-0 text-ink-muted" aria-hidden="true" />
              )}
              <span>{shareCopied ? 'PGN copied' : 'Copy PGN'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileReviewMoreOpen(false);
                openMorePage('import');
              }}
              className="flex min-h-[52px] w-full items-center gap-3.5 rounded-[12px] px-3 text-left text-[14.5px] font-bold text-ink active:bg-white/[0.06]"
            >
              <span className="shrink-0 text-ink-muted" aria-hidden="true">
                <ImportIcon size={19} />
              </span>
              <span>Import another game</span>
            </button>
          </div>
        </MobileBottomSheet>
      )}

      {/* Mobile Bottom Tab Bar — in-flow at the bottom of the phone shell */}
      {showMobileTabBar && (
        <MobileTabBar
          activeTab={activeMobileTab}
          onSelect={(tab) => navigateTo(tab)}
          onPreload={preloadViewChunk}
        />
      )}
    </div>
  );
}
