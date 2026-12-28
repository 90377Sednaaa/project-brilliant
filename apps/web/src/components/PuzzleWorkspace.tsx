'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PUZZLE_CATALOG,
  PUZZLE_THEME_LABELS,
  applyMoveToFen,
  getLegalDests,
  puzzleToImportedGame,
  updatePuzzleElo,
  validatePuzzleMove,
  type ChessPuzzle,
  type Color,
  type ImportedGame,
  type PromotionPiece,
  type PuzzleMode,
  type PuzzleStats,
  type PuzzleTheme,
} from '@project-brilliant/chess-core';
import {
  ArrowRight,
  ArrowUpDown,
  Calendar,
  Check,
  ChevronDown,
  Database,
  Eye,
  Flame,
  Loader2,
  Play,
  RotateCw,
  Shuffle,
  SlidersHorizontal,
  Square,
  Timer,
  Trophy,
  X,
} from 'lucide-react';
import { audioEngine } from '@/lib/audio-engine';
import { useMobileBack } from '@/lib/mobile-back';
import {
  PUZZLE_LEVELS,
  buildLiveRushQueue,
  fetchChessComDailyPuzzle,
  fetchChessComRandomPuzzle,
  fetchLichessDailyPuzzle,
  fetchLichessPuzzleBatch,
  getLevelForRating,
  loadSeenPuzzleIds,
  markPuzzleIdSeen,
  selectPuzzleForThemeLevel,
  type PuzzleLevelNumber,
  type PuzzleThemeSelection,
} from '@/lib/puzzle-api';
import { loadPuzzleStats, savePuzzleStats, type UserPreferences } from '@/lib/storage';
import { ChessBoardStage, type BoardArrow } from './ChessBoardStage';
import { resolvePieceAnimationPreset } from '@/lib/piece-animations';
import { DesktopBoardShell } from './DesktopBoardShell';
import { MobileFullPage } from './MobileFullPage';
import {
  CustomPuzzlesIcon,
  DailyPuzzleIcon,
  GameReviewIcon,
  HintIcon,
  PuzzleIcon,
  PuzzleRushIcon,
  SettingsIcon,
  SurvivalIcon,
} from './NavIcons';
import { PromotionPicker } from './PromotionPicker';

interface PuzzleWorkspaceProps {
  prefs: UserPreferences;
  onAnalyzeGame: (game: ImportedGame) => void;
  onOpenSettings: () => void;
  /** Optional deep-link request from the desktop left sidebar hover flyout. */
  requestedNav?: { mode: 'rated' | 'daily' | 'rush-3m' | 'rush-5m' | 'survival'; openFilters?: boolean; nonce: number } | null;
}

type UiPuzzleMode = PuzzleMode | 'daily';
type DailyProvider = 'lichess-daily' | 'chesscom-daily' | 'chesscom-random';
type RunPhase = 'idle' | 'playing' | 'summary';
type SolveStatus = 'setup' | 'prompt' | 'correct-step' | 'wrong' | 'solved' | 'solution-shown';

const MODE_OPTIONS: Array<{ id: UiPuzzleMode; label: string }> = [
  { id: 'rated', label: 'Themes' },
  { id: 'daily', label: 'Daily' },
  { id: 'rush-3m', label: 'Rush 3m' },
  { id: 'rush-5m', label: 'Rush 5m' },
  { id: 'survival', label: 'Survival' },
];

const AVAILABLE_THEMES: PuzzleTheme[] = [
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
];

function formatTimer(sec: number): string {
  const clamped = Math.max(0, Math.floor(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function colorFromFen(fen: string): Color {
  return fen.split(/\s+/)[1] === 'b' ? 'black' : 'white';
}

function displayPuzzleId(id: string): string {
  return id.startsWith('lc-') ? `#${id.slice(3)}` : `#${id}`;
}

export function PuzzleWorkspace({
  prefs,
  onAnalyzeGame,
  onOpenSettings,
  requestedNav = null,
}: PuzzleWorkspaceProps) {
  const [stats, setStats] = useState<PuzzleStats>(() => loadPuzzleStats());
  const [mode, setMode] = useState<UiPuzzleMode>(() => requestedNav?.mode ?? 'rated');
  const [dailyProvider, setDailyProvider] = useState<DailyProvider>('lichess-daily');
  const [dailyError, setDailyError] = useState<string | null>(null);
  const [selectedTheme, setSelectedTheme] = useState<PuzzleThemeSelection>('all');
  const [selectedLevel, setSelectedLevel] = useState<PuzzleLevelNumber | 'auto'>(
    () => getLevelForRating(loadPuzzleStats().rating).level
  );
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  // Default collapsed for a clean, Chess.com-style focused right sidebar; Custom Puzzles opens it.
  const [setupExpanded, setSetupExpanded] = useState(() => !!requestedNav?.openFilters);

  // Live Lichess DB state
  const [dbSource, setDbSource] = useState<'lichess-db' | 'offline'>('offline');
  const [onlineFetchFailed, setOnlineFetchFailed] = useState(false);
  const [fetchingDb, setFetchingDb] = useState(false);

  // Puzzle state
  const [puzzle, setPuzzle] = useState<ChessPuzzle>(() => PUZZLE_CATALOG[0]!);
  const seenIdsRef = useRef<Set<string>>(new Set(loadSeenPuzzleIds()));
  const [currentFen, setCurrentFen] = useState<string>(PUZZLE_CATALOG[0]!.fen);
  const [solutionIdx, setSolutionIdx] = useState<number>(0);
  const [lastMove, setLastMove] = useState<[string, string] | undefined>(undefined);
  const [status, setStatus] = useState<SolveStatus>('setup');
  const [lastDelta, setLastDelta] = useState<number | null>(null);
  const [hintArrow, setHintArrow] = useState<BoardArrow | null>(null);
  const [pendingPromo, setPendingPromo] = useState<{ orig: string; dest: string; color: Color } | null>(null);
  const [boardSyncNonce, setBoardSyncNonce] = useState(0);
  const [boardFlipped, setBoardFlipped] = useState(false);
  const [failedCurrentPuzzle, setFailedCurrentPuzzle] = useState(false);

  // Rush / Survival state
  const [runPhase, setRunPhase] = useState<RunPhase>('idle');
  const [rushQueue, setRushQueue] = useState<ChessPuzzle[]>([]);
  const [rushIndex, setRushIndex] = useState(0);
  const [rushScore, setRushScore] = useState(0);
  const [rushStrikes, setRushStrikes] = useState(0);
  const [rushSecondsLeft, setRushSecondsLeft] = useState(180);
  const [rushHistory, setRushHistory] = useState<Array<{ id: string; solved: boolean; rating: number }>>([]);
  const [rushNewBest, setRushNewBest] = useState(false);

  const setupTimerRef = useRef<number | null>(null);
  const autoAdvanceRef = useRef<number | null>(null);
  const solutionTimersRef = useRef<number[]>([]);
  const fetchSeqRef = useRef(0);
  const statsRef = useRef(stats);
  statsRef.current = stats;

  const isTimedOrSurvival = mode !== 'rated' && mode !== 'daily';
  const isRevealed = status === 'solved' || status === 'solution-shown';
  const hasSetupMove = puzzle.hasSetupMove !== false;
  const solverColor = useMemo<Color>(() => {
    const baseColor = colorFromFen(puzzle.fen);
    return hasSetupMove ? (baseColor === 'white' ? 'black' : 'white') : baseColor;
  }, [puzzle.fen, hasSetupMove]);
  const boardOrientation: Color = boardFlipped
    ? solverColor === 'white'
      ? 'black'
      : 'white'
    : solverColor;

  const dests = useMemo(() => getLegalDests(currentFen), [currentFen]);
  const puzzleLevelDef = useMemo(() => getLevelForRating(puzzle.rating), [puzzle.rating]);
  const totalPlayerSteps = hasSetupMove
    ? Math.max(1, Math.floor(puzzle.moves.length / 2))
    : Math.max(1, Math.ceil(puzzle.moves.length / 2));
  const completedPlayerSteps =
    status === 'solved' || status === 'solution-shown'
      ? totalPlayerSteps
      : hasSetupMove
        ? Math.max(0, Math.floor(Math.max(0, solutionIdx - 1) / 2))
        : Math.max(0, Math.ceil(solutionIdx / 2));

  const clearTimers = useCallback(() => {
    if (setupTimerRef.current !== null) {
      window.clearTimeout(setupTimerRef.current);
      setupTimerRef.current = null;
    }
    if (autoAdvanceRef.current !== null) {
      window.clearTimeout(autoAdvanceRef.current);
      autoAdvanceRef.current = null;
    }
    for (const id of solutionTimersRef.current) {
      window.clearTimeout(id);
    }
    solutionTimersRef.current = [];
  }, []);

  useEffect(() => () => clearTimers(), [clearTimers]);

  const persistStats = useCallback((updater: (prev: PuzzleStats) => PuzzleStats) => {
    setStats((prev) => {
      const next = updater(prev);
      savePuzzleStats(next);
      return next;
    });
  }, []);

  // Load puzzle: either directly on the solver's turn (`hasSetupMove === false`, Daily APIs)
  // or animate `moves[0]` (opponent setup move) after 260ms.
  const loadPuzzle = useCallback(
    (nextPuzzle: ChessPuzzle, playAudio = true) => {
      clearTimers();
      seenIdsRef.current.add(nextPuzzle.id);
      markPuzzleIdSeen(nextPuzzle.id);
      setPuzzle(nextPuzzle);
      setCurrentFen(nextPuzzle.fen);
      setSolutionIdx(0);
      setLastMove(nextPuzzle.setupLastMove);
      setHintArrow(null);
      setLastDelta(null);
      setPendingPromo(null);
      setBoardFlipped(false);
      setFailedCurrentPuzzle(false);

      if (nextPuzzle.hasSetupMove === false) {
        setStatus('prompt');
        return;
      }

      setStatus('setup');
      const setupUci = nextPuzzle.moves[0];
      if (!setupUci) {
        setStatus('prompt');
        return;
      }
      setupTimerRef.current = window.setTimeout(() => {
        const from = setupUci.slice(0, 2);
        const to = setupUci.slice(2, 4);
        const promo = setupUci[4] as PromotionPiece | undefined;
        const res = applyMoveToFen(nextPuzzle.fen, from, to, promo);
        if (res) {
          setCurrentFen(res.fen);
          setLastMove([from, to]);
          setSolutionIdx(1);
          setStatus('prompt');
          if (playAudio) {
            audioEngine.playMove({
              isCapture: res.isCapture,
              isCheck: res.isCheck,
              isCheckmate: res.isCheckmate,
              isCastle: res.san.startsWith('O-O'),
              isPromotion: Boolean(promo) || res.san.includes('='),
            });
          }
        } else {
          setStatus('prompt');
        }
      }, 260);
    },
    [clearTimers]
  );

  const loadDailyPuzzle = useCallback(
    async (provider: DailyProvider, playAudio = true) => {
      const seq = ++fetchSeqRef.current;
      setDailyProvider(provider);
      setDailyError(null);
      setFetchingDb(true);
      try {
        const next =
          provider === 'lichess-daily'
            ? await fetchLichessDailyPuzzle()
            : provider === 'chesscom-daily'
              ? await fetchChessComDailyPuzzle()
              : await fetchChessComRandomPuzzle();
        if (fetchSeqRef.current !== seq) return;
        loadPuzzle(next, playAudio);
      } catch (err) {
        if (fetchSeqRef.current !== seq) return;
        setDailyError(
          err instanceof Error
            ? err.message
            : 'Could not load daily puzzle. Check your connection and try again.'
        );
      } finally {
        if (fetchSeqRef.current === seq) setFetchingDb(false);
      }
    },
    [loadPuzzle]
  );

  // Pick a fresh puzzle from the live Lichess DB (fetching a batch if needed)
  const loadNextThemePuzzle = useCallback(
    async (
      theme: PuzzleThemeSelection,
      level: PuzzleLevelNumber | 'auto',
      playAudio = true
    ) => {
      const seq = ++fetchSeqRef.current;
      const initialPick = selectPuzzleForThemeLevel(
        theme,
        level,
        statsRef.current.rating,
        seenIdsRef.current
      );

      // If we already have a live DB puzzle ready in this band, show it immediately!
      if (initialPick.fromLiveDb) {
        setDbSource('lichess-db');
        setOnlineFetchFailed(false);
        loadPuzzle(initialPick.puzzle, playAudio);
        // Proactively refill the live pool in the background when running low
        if (initialPick.remainingInBand < 5) {
          void fetchLichessPuzzleBatch(theme, true);
        }
        return;
      }

      // Otherwise fetch a live batch from the Lichess 4M+ database first
      setFetchingDb(true);
      try {
        const { source } = await fetchLichessPuzzleBatch(theme, false);
        if (fetchSeqRef.current !== seq) return;
        setDbSource(source);
        setOnlineFetchFailed(source === 'offline');
        const picked = selectPuzzleForThemeLevel(
          theme,
          level,
          statsRef.current.rating,
          seenIdsRef.current
        );
        loadPuzzle(picked.puzzle, playAudio);
        if (source === 'lichess-db' && picked.remainingInBand < 5) {
          void fetchLichessPuzzleBatch(theme, true);
        }
      } finally {
        if (fetchSeqRef.current === seq) setFetchingDb(false);
      }
    },
    [loadPuzzle]
  );

  // Sync initial stats and fetch first live Lichess puzzle on mount
  useEffect(() => {
    const loaded = loadPuzzleStats();
    setStats(loaded);
    const startLevel = getLevelForRating(loaded.rating).level;
    setSelectedLevel(startLevel);
    void loadNextThemePuzzle('all', startLevel, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleRetryOnlineFetch = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    setFetchingDb(true);
    try {
      const { source } = await fetchLichessPuzzleBatch(selectedTheme, false);
      if (fetchSeqRef.current !== seq) return;
      setDbSource(source);
      setOnlineFetchFailed(source === 'offline');
      if (source === 'lichess-db') {
        const picked = selectPuzzleForThemeLevel(
          selectedTheme,
          selectedLevel,
          statsRef.current.rating,
          seenIdsRef.current
        );
        loadPuzzle(picked.puzzle, true);
      }
    } finally {
      if (fetchSeqRef.current === seq) setFetchingDb(false);
    }
  }, [selectedTheme, selectedLevel, loadPuzzle]);

  // Countdown timer for Rush 3m / 5m
  useEffect(() => {
    if (runPhase !== 'playing' || (mode !== 'rush-3m' && mode !== 'rush-5m')) return;
    const id = window.setInterval(() => {
      setRushSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [runPhase, mode]);

  const finishRushRun = useCallback(
    (finalScore: number, runMode: UiPuzzleMode) => {
      clearTimers();
      setRunPhase('summary');
      persistStats((prev) => {
        const key =
          runMode === 'rush-3m'
            ? 'bestRush3m'
            : runMode === 'rush-5m'
              ? 'bestRush5m'
              : 'bestSurvival';
        const isBest = finalScore > prev[key];
        setRushNewBest(isBest);
        return isBest ? { ...prev, [key]: finalScore } : prev;
      });
      void audioEngine.play('Confirmation');
    },
    [clearTimers, persistStats]
  );

  // End Rush when clock hits zero
  useEffect(() => {
    if (
      runPhase === 'playing' &&
      (mode === 'rush-3m' || mode === 'rush-5m') &&
      rushSecondsLeft <= 0
    ) {
      finishRushRun(rushScore, mode);
    }
  }, [runPhase, mode, rushSecondsLeft, rushScore, finishRushRun]);

  const handleNextRated = useCallback(
    (themeOverride?: PuzzleThemeSelection, levelOverride?: PuzzleLevelNumber | 'auto') => {
      const th = themeOverride ?? selectedTheme;
      const lv = levelOverride ?? selectedLevel;
      void loadNextThemePuzzle(th, lv, true);
    },
    [selectedTheme, selectedLevel, loadNextThemePuzzle]
  );

  const handleStartRush = useCallback(
    async (targetMode: UiPuzzleMode) => {
      setFetchingDb(true);
      try {
        const { source } = await fetchLichessPuzzleBatch('all', false);
        setDbSource(source);
      } finally {
        setFetchingDb(false);
      }
      const queue = buildLiveRushQueue(seenIdsRef.current);
      setRushQueue(queue);
      setRushIndex(0);
      setRushScore(0);
      setRushStrikes(0);
      setRushHistory([]);
      setRushNewBest(false);
      setRushSecondsLeft(targetMode === 'rush-3m' ? 180 : 300);
      setRunPhase('playing');
      if (queue[0]) loadPuzzle(queue[0], true);
      // Warm another batch for future runs
      void fetchLichessPuzzleBatch('all', true);
    },
    [loadPuzzle]
  );

  const handleSwitchMode = useCallback(
    (nextMode: UiPuzzleMode) => {
      clearTimers();
      setMode(nextMode);
      setHintArrow(null);
      setLastDelta(null);
      setDailyError(null);
      if (nextMode === 'rated') {
        setRunPhase('idle');
        void loadNextThemePuzzle(selectedTheme, selectedLevel, true);
      } else if (nextMode === 'daily') {
        setRunPhase('idle');
        void loadDailyPuzzle(dailyProvider, true);
      } else {
        setRunPhase('idle');
        setRushScore(0);
        setRushStrikes(0);
        setRushSecondsLeft(nextMode === 'rush-3m' ? 180 : 300);
      }
    },
    [clearTimers, selectedTheme, selectedLevel, loadNextThemePuzzle, dailyProvider, loadDailyPuzzle]
  );

  const appliedNavNonceRef = useRef<number | null>(null);

  useEffect(() => {
    if (!requestedNav) return;
    if (appliedNavNonceRef.current === requestedNav.nonce) return;
    appliedNavNonceRef.current = requestedNav.nonce;
    handleSwitchMode(requestedNav.mode);
    setSetupExpanded(!!requestedNav.openFilters);
  }, [requestedNav, handleSwitchMode]);

  // Native back: cancel promotion / close sheets first, then end an active
  // timed run back to its start screen. Free-play puzzles fall through so
  // back leaves the Puzzles view.
  useMobileBack(() => {
    if (pendingPromo) {
      setPendingPromo(null);
      setBoardSyncNonce((n) => n + 1);
      return true;
    }
    if (mobileSheetOpen) {
      setMobileSheetOpen(false);
      return true;
    }
    if (isTimedOrSurvival && runPhase !== 'idle') {
      handleSwitchMode(mode);
      return true;
    }
    return false;
  });

  const advanceRushPuzzle = useCallback(
    (nextIndex: number, nextScore: number, nextStrikes: number) => {
      if (nextStrikes >= 3 || nextIndex >= rushQueue.length) {
        finishRushRun(nextScore, mode);
        return;
      }
      setRushIndex(nextIndex);
      loadPuzzle(rushQueue[nextIndex]!, true);
    },
    [rushQueue, finishRushRun, mode, loadPuzzle]
  );

  const applyPlayerMove = useCallback(
    (orig: string, dest: string, promotion?: PromotionPiece) => {
      const expectedUci = puzzle.moves[solutionIdx];
      if (!expectedUci) return;

      // Detect promotion before validating
      if (!promotion) {
        const promoProbe = applyMoveToFen(currentFen, orig, dest, 'q');
        if (promoProbe && !applyMoveToFen(currentFen, orig, dest)) {
          setPendingPromo({ orig, dest, color: solverColor });
          return;
        }
      }

      const check = validatePuzzleMove(currentFen, expectedUci, orig, dest, promotion);
      if (!check.resultingFen) {
        setBoardSyncNonce((n) => n + 1);
        return;
      }

      if (!check.correct) {
        void audioEngine.play('LowTime');
        setStatus('wrong');
        setBoardSyncNonce((n) => n + 1);

        if (mode === 'rated') {
          if (!failedCurrentPuzzle) {
            setFailedCurrentPuzzle(true);
            const { nextRating, delta } = updatePuzzleElo(statsRef.current.rating, puzzle.rating, false);
            setLastDelta(delta);
            persistStats((prev) => ({
              ...prev,
              rating: nextRating,
              streak: 0,
              totalAttempted: prev.totalAttempted + 1,
              failedIds: prev.failedIds.includes(puzzle.id)
                ? prev.failedIds
                : [...prev.failedIds.slice(-300), puzzle.id],
            }));
          }
        } else if (mode === 'daily') {
          if (!failedCurrentPuzzle) {
            setFailedCurrentPuzzle(true);
            persistStats((prev) => ({
              ...prev,
              streak: 0,
              totalAttempted: prev.totalAttempted + 1,
            }));
          }
        } else if (runPhase === 'playing') {
          const nextStrikes = rushStrikes + 1;
          setRushStrikes(nextStrikes);
          setRushHistory((prev) => [...prev, { id: puzzle.id, solved: false, rating: puzzle.rating }]);
          autoAdvanceRef.current = window.setTimeout(() => {
            advanceRushPuzzle(rushIndex + 1, rushScore, nextStrikes);
          }, 420);
        }
        return;
      }

      // Correct move!
      setHintArrow(null);
      setCurrentFen(check.resultingFen);
      setLastMove([orig, dest]);
      audioEngine.playMove({
        isCapture: Boolean(check.isCapture),
        isCheck: Boolean(check.isCheck),
        isCheckmate: Boolean(check.isCheckmate),
        isCastle: Boolean(check.isCastle),
        isPromotion: Boolean(promotion) || Boolean(check.san?.includes('=')),
      });

      const nextIdx = solutionIdx + 1;
      const done = Boolean(check.isAlternateMate) || nextIdx >= puzzle.moves.length;

      if (done) {
        setSolutionIdx(puzzle.moves.length);
        setStatus('solved');
        void audioEngine.play('Confirmation');
        if (mode === 'rated') {
          if (!failedCurrentPuzzle) {
            const { nextRating, delta } = updatePuzzleElo(statsRef.current.rating, puzzle.rating, true);
            setLastDelta(delta);
            persistStats((prev) => {
              const nextStreak = prev.streak + 1;
              return {
                ...prev,
                rating: nextRating,
                peakRating: Math.max(prev.peakRating, nextRating),
                streak: nextStreak,
                bestStreak: Math.max(prev.bestStreak, nextStreak),
                totalSolved: prev.totalSolved + 1,
                totalAttempted: prev.totalAttempted + 1,
                solvedIds: prev.solvedIds.includes(puzzle.id)
                  ? prev.solvedIds
                  : [...prev.solvedIds.slice(-500), puzzle.id],
              };
            });
          } else {
            persistStats((prev) => ({
              ...prev,
              totalSolved: prev.totalSolved + 1,
              solvedIds: prev.solvedIds.includes(puzzle.id)
                ? prev.solvedIds
                : [...prev.solvedIds.slice(-500), puzzle.id],
            }));
          }
        } else if (mode === 'daily') {
          persistStats((prev) => {
            const already = prev.solvedIds.includes(puzzle.id);
            const nextStreak = already || failedCurrentPuzzle ? prev.streak : prev.streak + 1;
            return {
              ...prev,
              streak: nextStreak,
              bestStreak: Math.max(prev.bestStreak, nextStreak),
              totalSolved: already ? prev.totalSolved : prev.totalSolved + 1,
              totalAttempted: already || failedCurrentPuzzle ? prev.totalAttempted : prev.totalAttempted + 1,
              solvedIds: already
                ? prev.solvedIds
                : [...prev.solvedIds.slice(-500), puzzle.id],
            };
          });
        } else if (runPhase === 'playing') {
          const nextScore = rushScore + 1;
          setRushScore(nextScore);
          setRushHistory((prev) => [...prev, { id: puzzle.id, solved: true, rating: puzzle.rating }]);
          autoAdvanceRef.current = window.setTimeout(() => {
            advanceRushPuzzle(rushIndex + 1, nextScore, rushStrikes);
          }, 420);
        }
        return;
      }

      // Play opponent's reply after brief pause
      setStatus('correct-step');
      const replyUci = puzzle.moves[nextIdx]!;
      autoAdvanceRef.current = window.setTimeout(() => {
        const rFrom = replyUci.slice(0, 2);
        const rTo = replyUci.slice(2, 4);
        const rPromo = replyUci[4] as PromotionPiece | undefined;
        const replyRes = applyMoveToFen(check.resultingFen!, rFrom, rTo, rPromo);
        if (replyRes) {
          setCurrentFen(replyRes.fen);
          setLastMove([rFrom, rTo]);
          setSolutionIdx(nextIdx + 1);
          setStatus('prompt');
          audioEngine.playMove({
            isCapture: replyRes.isCapture,
            isCheck: replyRes.isCheck,
            isCheckmate: replyRes.isCheckmate,
            isCastle: replyRes.san.startsWith('O-O'),
            isPromotion: Boolean(rPromo) || replyRes.san.includes('='),
          });
        }
      }, 320);
    },
    [
      puzzle,
      solutionIdx,
      currentFen,
      solverColor,
      mode,
      selectedTheme,
      selectedLevel,
      failedCurrentPuzzle,
      persistStats,
      runPhase,
      rushStrikes,
      rushIndex,
      rushScore,
      advanceRushPuzzle,
    ]
  );

  const handleHint = useCallback(() => {
    const nextUci = puzzle.moves[solutionIdx];
    if (!nextUci || nextUci.length < 4) return;
    setHintArrow({
      orig: nextUci.slice(0, 2),
      dest: nextUci.slice(2, 4),
      brush: 'best',
    });
  }, [puzzle.moves, solutionIdx]);

  const handleShowSolution = useCallback(() => {
    clearTimers();
    setHintArrow(null);
    setStatus('solution-shown');
    if ((mode === 'rated' || mode === 'daily') && !failedCurrentPuzzle) {
      setFailedCurrentPuzzle(true);
      persistStats((prev) => ({
        ...prev,
        streak: 0,
        totalAttempted: prev.totalAttempted + 1,
      }));
    }

    // Step-animate the remaining solution sequence so learners see the tactic unfold.
    let simFen = currentFen;
    const steps: Array<{ fen: string; last: [string, string]; idx: number; isCapture: boolean; isCheck: boolean; isCheckmate: boolean; isCastle: boolean; isPromotion: boolean }> = [];
    for (let i = solutionIdx; i < puzzle.moves.length; i++) {
      const uci = puzzle.moves[i]!;
      const promo = uci[4] as PromotionPiece | undefined;
      const res = applyMoveToFen(simFen, uci.slice(0, 2), uci.slice(2, 4), promo);
      if (!res) break;
      simFen = res.fen;
      steps.push({
        fen: res.fen,
        last: [uci.slice(0, 2), uci.slice(2, 4)],
        idx: i + 1,
        isCapture: res.isCapture,
        isCheck: res.isCheck,
        isCheckmate: res.isCheckmate,
        isCastle: res.san.startsWith('O-O'),
        isPromotion: Boolean(promo) || res.san.includes('='),
      });
    }

    if (steps.length === 0) {
      setSolutionIdx(puzzle.moves.length);
      return;
    }

    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) {
      const lastStep = steps[steps.length - 1]!;
      setCurrentFen(lastStep.fen);
      setLastMove(lastStep.last);
      setSolutionIdx(puzzle.moves.length);
      return;
    }

    steps.forEach((step, order) => {
      const delay = order === 0 ? 60 : order * 540;
      const tid = window.setTimeout(() => {
        setCurrentFen(step.fen);
        setLastMove(step.last);
        setSolutionIdx(order === steps.length - 1 ? puzzle.moves.length : step.idx);
        audioEngine.playMove({
          isCapture: step.isCapture,
          isCheck: step.isCheck,
          isCheckmate: step.isCheckmate,
          isCastle: step.isCastle,
          isPromotion: step.isPromotion,
        });
      }, delay);
      solutionTimersRef.current.push(tid);
    });
  }, [clearTimers, currentFen, failedCurrentPuzzle, mode, persistStats, puzzle.moves, solutionIdx]);

  const boardInteractive =
    !fetchingDb &&
    (mode === 'rated' || mode === 'daily' || runPhase === 'playing') &&
    (status === 'prompt' || status === 'wrong');

  // Guarded keyboard shortcuts: H (hint), R (reveal), N / ArrowRight / Enter (next).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (mobileSheetOpen || pendingPromo || fetchingDb) return;

      const k = e.key.toLowerCase();
      if (k === 'h' && boardInteractive) {
        e.preventDefault();
        handleHint();
      } else if (
        k === 'r' &&
        status !== 'solved' &&
        status !== 'solution-shown' &&
        (!isTimedOrSurvival || runPhase === 'playing')
      ) {
        e.preventDefault();
        handleShowSolution();
      } else if (k === 'n' && (mode === 'rated' || mode === 'daily')) {
        e.preventDefault();
        if (mode === 'daily') {
          void loadDailyPuzzle('chesscom-random', true);
        } else {
          handleNextRated();
        }
      } else if (
        (e.key === 'ArrowRight' || (e.key === 'Enter' && target?.tagName !== 'BUTTON')) &&
        isRevealed &&
        (mode === 'rated' || mode === 'daily')
      ) {
        e.preventDefault();
        if (mode === 'daily') {
          void loadDailyPuzzle('chesscom-random', true);
        } else {
          handleNextRated();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    boardInteractive,
    fetchingDb,
    handleHint,
    handleNextRated,
    handleShowSolution,
    isRevealed,
    isTimedOrSurvival,
    loadDailyPuzzle,
    mobileSheetOpen,
    mode,
    pendingPromo,
    runPhase,
    status,
  ]);

  const boardNode = (
    <div className="relative aspect-square w-full">
      <ChessBoardStage
        fen={currentFen}
        orientation={boardOrientation}
        boardThemeId={prefs.boardThemeId}
        useCustomBoardColors={prefs.useCustomBoardColors}
        customLightHex={prefs.customLightHex}
        customDarkHex={prefs.customDarkHex}
        pieceSetId={prefs.pieceSetId}
        lastMove={lastMove}
        checkColor={false}
        arrows={hintArrow ? [hintArrow] : []}
        arrowHue={prefs.arrowHue}
        arrowOpacity={prefs.arrowOpacity}
        highlightOpacity={prefs.highlightOpacity}
        interactive={boardInteractive}
        movableColor={solverColor}
        dests={boardInteractive ? dests : new Map()}
        onMove={(orig, dest) => applyPlayerMove(orig, dest)}
        animationDurationMs={(() => {
          const cfg = resolvePieceAnimationPreset(prefs);
          return cfg.enabled ? cfg.preset.durationMs : 0;
        })()}
        animationStyle={resolvePieceAnimationPreset(prefs).preset.id}
        animationFeel={resolvePieceAnimationPreset(prefs).feel}
        expressiveAnimations={(() => {
          const cfg = resolvePieceAnimationPreset(prefs);
          return cfg.enabled && cfg.preset.expressive;
        })()}
        syncKey={boardSyncNonce}
      />
      {fetchingDb && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-[7px] bg-black/35 md:backdrop-blur-[1px]">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-[#1f1e1c]/95 px-3.5 py-2 text-[12px] font-bold text-ink shadow-lg">
            <Loader2 size={14} className="animate-spin text-[#a9d874]" />
            <span>Loading puzzle…</span>
          </div>
        </div>
      )}
      {pendingPromo && (
        <PromotionPicker
          color={pendingPromo.color}
          pieceSetId={prefs.pieceSetId}
          square={pendingPromo.dest}
          orientation={boardOrientation}
          onPick={(piece) => {
            const p = pendingPromo;
            setPendingPromo(null);
            applyPlayerMove(p.orig, p.dest, piece);
          }}
          onCancel={() => {
            setPendingPromo(null);
            setBoardSyncNonce((n) => n + 1);
          }}
        />
      )}
    </div>
  );

  const bestForMode =
    mode === 'rush-3m' ? stats.bestRush3m : mode === 'rush-5m' ? stats.bestRush5m : stats.bestSurvival;

  const statusText = fetchingDb
    ? 'Fetching fresh puzzle…'
    : status === 'setup'
      ? 'Setting up position…'
      : status === 'solved'
        ? lastDelta !== null
          ? `Solved! +${lastDelta} rating`
          : 'Solved!'
        : status === 'solution-shown'
          ? 'Solution revealed'
          : status === 'wrong'
            ? lastDelta !== null
              ? `Not quite — try again (${lastDelta})`
              : 'Not quite — try again'
            : status === 'correct-step'
              ? 'Best move! Keep going…'
              : `${solverColor === 'white' ? 'White' : 'Black'} to move`;

  const statusToneClass =
    status === 'solved' || status === 'correct-step'
      ? 'border-[#7fbf45]/45 bg-[#2a3821] text-[#d9f0ba]'
      : status === 'wrong'
        ? 'border-[#ca3431]/45 bg-[#3d2120] text-[#f7c0bd]'
        : 'border-white/10 bg-[#1f1e1c] text-ink';

  const revealResetsStreak =
    !isRevealed &&
    !failedCurrentPuzzle &&
    (mode === 'rated' || mode === 'daily') &&
    stats.streak > 0;

  const solvingSubtitle =
    mode === 'rated' && selectedTheme !== 'all'
      ? `${PUZZLE_THEME_LABELS[selectedTheme]} · Find the best move`
      : 'Find the best move';

  const modeControls = (
    <div className="space-y-3">
      {/* Mode switcher */}
      <div
        role="tablist"
        aria-label="Puzzle mode"
        className="grid grid-cols-5 gap-1 rounded-[10px] bg-[#1b1a18] p-1"
      >
        {MODE_OPTIONS.map((opt) => {
          const active = mode === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleSwitchMode(opt.id)}
              className={`pb-press rounded-[7px] px-1 py-2 text-[11px] font-extrabold transition-colors ${
                active ? 'bg-[#3b3833] text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {mode === 'daily' && (
        <div className="space-y-2.5 rounded-[12px] border border-white/8 bg-[#1f1e1c] p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.07em] text-ink-dim">
              <Calendar size={11} className="text-[#a9d874]" />
              <span>Daily Puzzle</span>
            </span>
            <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[11px] font-bold text-[#a9d874]">
              Online
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'lichess-daily', label: 'Lichess Daily' },
                { id: 'chesscom-daily', label: 'Chess.com' },
                { id: 'chesscom-random', label: 'Random' },
              ] as const
            ).map((src) => {
              const active = dailyProvider === src.id;
              return (
                <button
                  key={src.id}
                  type="button"
                  disabled={fetchingDb}
                  onClick={() => void loadDailyPuzzle(src.id, true)}
                  aria-pressed={active}
                  className={`pb-press rounded-[8px] border px-1.5 py-2 text-[11px] font-extrabold transition-colors disabled:opacity-55 ${
                    active
                      ? 'border-[#7fbf45] bg-[#2a3522] text-white'
                      : 'border-white/8 bg-[#252421] text-ink-muted hover:border-white/18 hover:text-ink'
                  }`}
                >
                  {src.label}
                </button>
              );
            })}
          </div>
          {dailyError && (
            <div className="pb-shake-x flex items-center justify-between gap-2 rounded-[8px] border border-[#ca3431]/45 bg-[#3d2120] px-2.5 py-2 text-[11.5px] font-semibold text-[#f7c0bd]">
              <span className="min-w-0 flex-1">{dailyError}</span>
              <button
                type="button"
                disabled={fetchingDb}
                onClick={() => void loadDailyPuzzle(dailyProvider, true)}
                className="pb-press inline-flex shrink-0 items-center gap-1 rounded-[6px] bg-white/10 px-2 py-1 text-[11px] font-extrabold text-white hover:bg-white/20 disabled:opacity-50"
              >
                <RotateCw size={11} />
                <span>Retry</span>
              </button>
            </div>
          )}
          <p className="text-[11px] leading-snug text-ink-muted">
            {dailyProvider === 'lichess-daily'
              ? 'Today’s official Lichess Daily Puzzle (cached per day).'
              : dailyProvider === 'chesscom-daily'
                ? 'Today’s official titled Chess.com Daily Puzzle.'
                : 'Unlimited random titled puzzles from the Chess.com Daily archive.'}
          </p>
        </div>
      )}

      {mode === 'rated' && (
        <div className="space-y-3 rounded-[12px] border border-white/8 bg-[#1f1e1c] p-3">
          {/* Theme selector header */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11.5px] font-bold text-ink-dim">Theme</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.06] px-2 py-0.5 text-[11px] font-bold text-ink-muted">
              <Database size={10} className={dbSource === 'lichess-db' ? 'text-[#a9d874]' : 'text-ink-dim'} />
              <span>{dbSource === 'lichess-db' ? 'Online' : 'Offline'}</span>
            </span>
          </div>

          {onlineFetchFailed && dbSource === 'offline' && (
            <div className="flex items-center justify-between gap-2 rounded-[8px] border border-[#f2c230]/30 bg-[#2d281a] px-2.5 py-1.5 text-[11px] font-semibold text-[#f3dca0]">
              <span>Using offline catalog</span>
              <button
                type="button"
                disabled={fetchingDb}
                onClick={() => void handleRetryOnlineFetch()}
                className="pb-press inline-flex shrink-0 items-center gap-1 rounded-[5px] bg-white/10 px-2 py-0.5 text-[11px] font-extrabold text-white hover:bg-white/20 disabled:opacity-50"
              >
                <RotateCw size={10} />
                <span>Retry</span>
              </button>
            </div>
          )}

          <select
            value={selectedTheme}
            onChange={(e) => {
              const val = e.target.value as PuzzleThemeSelection;
              setSelectedTheme(val);
              handleNextRated(val, selectedLevel);
              if (mobileSheetOpen) setMobileSheetOpen(false);
            }}
            aria-label="Select puzzle theme"
            className="pb-input w-full rounded-[9px] px-3 py-2 text-[16px] font-bold sm:text-[13px]"
          >
            <option value="all">All Themes</option>
            {AVAILABLE_THEMES.map((t) => (
              <option key={t} value={t}>
                {PUZZLE_THEME_LABELS[t]}
              </option>
            ))}
          </select>

          {/* Per-Theme 5-Level Difficulty Selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-bold text-ink-dim">Difficulty</span>
              <button
                type="button"
                title="Matches difficulty to your current puzzle rating"
                onClick={() => {
                  setSelectedLevel('auto');
                  handleNextRated(selectedTheme, 'auto');
                  if (mobileSheetOpen) setMobileSheetOpen(false);
                }}
                aria-pressed={selectedLevel === 'auto'}
                className={`min-h-[32px] shrink-0 rounded-full px-3 py-1 text-[11px] font-extrabold transition-colors ${
                  selectedLevel === 'auto'
                    ? 'bg-[#364429] text-[#d9f0ba] ring-1 ring-[#7fbf45]/50'
                    : 'bg-white/[0.06] text-ink-muted hover:text-ink'
                }`}
              >
                Auto
              </button>
            </div>

            <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="Puzzle difficulty level">
              {PUZZLE_LEVELS.map((lv) => {
                const active = selectedLevel === lv.level;

                return (
                  <button
                    key={lv.level}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      setSelectedLevel(lv.level);
                      handleNextRated(selectedTheme, lv.level);
                      if (mobileSheetOpen) setMobileSheetOpen(false);
                    }}
                    title={`${lv.label} (${lv.minRating}–${lv.maxRating >= 3000 ? '2000+' : lv.maxRating} Elo)`}
                    className={`pb-card-lift relative flex flex-col items-center justify-center rounded-[9px] border px-1 py-2.5 text-center ${
                      active
                        ? 'border-[#7fbf45] bg-[#2a3522] text-white'
                        : 'border-white/8 bg-[#252421] text-ink-muted hover:border-white/18 hover:text-ink'
                    }`}
                  >
                    <span className="text-[11.5px] font-black leading-none">{lv.shortLabel}</span>
                    <span
                      className="mt-2 h-1 w-full rounded-full opacity-85"
                      style={{ backgroundColor: lv.accent }}
                    />
                  </button>
                );
              })}
            </div>

            {selectedLevel !== 'auto' && (() => {
              const def = PUZZLE_LEVELS.find((l) => l.level === selectedLevel);
              if (!def) return null;
              return (
                <div className="flex items-center justify-between text-[11px] text-ink-muted">
                  <span className="font-bold text-ink">{def.label}</span>
                  <span className="font-mono tabular-nums">
                    {def.maxRating >= 3000 ? `${def.minRating}+ Elo` : `${def.minRating}–${def.maxRating} Elo`}
                  </span>
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );

  const rushBody =
    isTimedOrSurvival && runPhase === 'idle' ? (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-[10px] border border-white/[0.08] bg-[#1f1e1c] px-3 py-3 text-center">
            <div className="text-[11px] font-bold uppercase tracking-[0.04em] text-ink-dim">
              Best
            </div>
            <div className="mt-0.5 font-mono text-[24px] font-black tabular-nums text-[#f2c230]">
              {bestForMode}
            </div>
          </div>
          <div className="rounded-[10px] border border-white/[0.08] bg-[#1f1e1c] px-3 py-3 text-center">
            <div className="text-[11px] font-bold uppercase tracking-[0.04em] text-ink-dim">
              Peak Rating
            </div>
            <div className="mt-0.5 font-mono text-[24px] font-black tabular-nums text-[#a9d874]">
              {stats.peakRating}
            </div>
          </div>
        </div>

        <div className="space-y-2">
          {([
            { id: 'rush-3m', label: '3 min' },
            { id: 'rush-5m', label: '5 min' },
            { id: 'survival', label: 'Survival' },
          ] as const).map((opt) => {
            const active = mode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSwitchMode(opt.id)}
                aria-pressed={active}
                className={`flex h-11 w-full items-center justify-center gap-2 rounded-[10px] border text-[13.5px] font-extrabold transition-[background-color,border-color,color,scale] duration-200 active:scale-[0.98] ${
                  active
                    ? 'border-2 border-[#81b64c] bg-[#2e3824] text-white'
                    : 'border-white/[0.08] bg-[#2e2c29] text-ink-muted hover:bg-[#383531] hover:text-ink'
                }`}
              >
                {opt.id === 'survival' ? (
                  <SurvivalIcon size={20} />
                ) : (
                  <Timer size={15} className={active ? 'text-[#a9d874]' : 'text-ink-dim'} />
                )}
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        <p className="text-center text-[12px] leading-snug text-ink-dim">
          {mode === 'survival'
            ? 'Three strikes, no clock — climb as high as you can.'
            : 'Solve fast as difficulty rises. Three strikes ends the run.'}
        </p>

        <button
          type="button"
          disabled={fetchingDb}
          onClick={() => void handleStartRush(mode)}
          className="pb-btn-primary inline-flex h-[50px] w-full items-center justify-center gap-2 rounded-[11px] px-4 text-[16.5px] font-black disabled:opacity-60"
        >
          {fetchingDb ? <Loader2 size={18} className="animate-spin" /> : <Play size={18} fill="currentColor" />}
          <span>Play</span>
        </button>
      </div>
    ) : isTimedOrSurvival && runPhase === 'summary' ? (
      <div className="space-y-3 rounded-[12px] border border-white/10 bg-[#1f1e1c] p-4 text-center">
        <div className="flex items-center justify-center gap-2">
          <Trophy size={26} className="text-[#f2c230]" aria-hidden="true" />
          <span className="font-mono text-[28px] font-black tabular-nums text-white">{rushScore}</span>
        </div>
        {rushNewBest && (
          <span className="inline-block rounded-full bg-[#364429] px-3 py-0.5 text-[11px] font-extrabold text-[#d9f0ba]">
            New personal best!
          </span>
        )}
        <div className="flex justify-center gap-3 text-[12px] font-bold">
          <span className="inline-flex items-center gap-1 text-[#a9d874]">
            <Check size={14} /> {rushHistory.filter((h) => h.solved).length} solved
          </span>
          <span className="inline-flex items-center gap-1 text-[#f27977]">
            <X size={14} /> {rushHistory.filter((h) => !h.solved).length} missed
          </span>
        </div>
        <button
          type="button"
          onClick={() => void handleStartRush(mode)}
          className="pb-btn-primary inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[10px] px-4 py-2.5 text-[14.5px] font-black"
        >
          <Play size={17} fill="currentColor" />
          <span>Play Again</span>
        </button>
      </div>
    ) : null;

  return (
    <>
      {/* ── Desktop / Tablet (≥768px) ── */}
      <DesktopBoardShell
        className="hidden md:flex"
        topBar={
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13.5px] font-bold text-ink-muted">
              {solverColor === 'white' ? 'Black' : 'White'} · Opponent
            </span>
            <div className="flex items-center gap-1.5">
              <span
                className="rounded-[5px] px-2 py-0.5 text-[11px] font-extrabold text-[#161513]"
                style={{ backgroundColor: puzzleLevelDef.accent }}
              >
                {puzzleLevelDef.shortLabel} · {puzzleLevelDef.label}
              </span>
              <span
                title={`Puzzle ${displayPuzzleId(puzzle.id)}`}
                className="rounded-[5px] bg-white/[0.06] px-2.5 py-1 font-mono text-[11.5px] font-bold tabular-nums text-ink-muted"
              >
                {puzzle.rating}
              </span>
            </div>
          </div>
        }
        board={boardNode}
        bottomBar={
          <div className="flex items-center justify-between">
            <span className="text-[14px] font-bold text-ink">
              You ({solverColor === 'white' ? 'White' : 'Black'})
            </span>
            {mode === 'rated' && (
              <span className="text-[12px] font-bold text-ink-muted">
                {selectedTheme === 'all' ? 'All Themes' : PUZZLE_THEME_LABELS[selectedTheme]}
                {selectedLevel === 'auto' ? ' · Auto' : ` · Lv ${selectedLevel}`}
              </span>
            )}
          </div>
        }
        sidebar={
          <>
            <header className="flex h-[56px] shrink-0 items-center justify-between border-b border-white/8 px-4">
              <div className="flex items-center gap-2.5">
                {mode === 'daily' ? (
                  <DailyPuzzleIcon size={28} />
                ) : mode === 'rush-3m' || mode === 'rush-5m' ? (
                  <PuzzleRushIcon size={28} />
                ) : mode === 'survival' ? (
                  <SurvivalIcon size={28} />
                ) : setupExpanded && mode === 'rated' ? (
                  <CustomPuzzlesIcon size={28} />
                ) : (
                  <PuzzleIcon size={28} />
                )}
                <h1 className="text-[16px] font-extrabold tracking-[-0.015em] text-ink">
                  {mode === 'daily'
                    ? 'Daily Puzzle'
                    : mode === 'rush-3m' || mode === 'rush-5m'
                      ? 'Puzzle Rush'
                      : mode === 'survival'
                        ? 'Survival'
                        : setupExpanded
                          ? 'Custom Puzzles'
                          : 'Puzzles'}
                </h1>
              </div>
              <div className="flex items-center gap-1.5">
                {mode === 'rated' && (
                  <span
                    key={`rating-${stats.rating}`}
                    title="Your puzzle rating"
                    className="pb-score-flip rounded-[6px] bg-white/[0.07] px-2 py-1 font-mono text-[12px] font-extrabold tabular-nums text-[#a9d874]"
                  >
                    {stats.rating}
                  </span>
                )}
                <span
                  key={`streak-${stats.streak}`}
                  title="Current streak"
                  className="pb-score-flip inline-flex items-center gap-1 rounded-[6px] bg-white/[0.07] px-2 py-1 font-mono text-[12px] font-bold tabular-nums text-[#f2c230]"
                >
                  <Flame size={13} /> {stats.streak}
                </span>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  aria-label="Open settings"
                  className="flex h-8 w-8 items-center justify-center rounded-[7px] text-ink-muted hover:bg-white/[0.07] hover:text-ink"
                >
                  <SettingsIcon size={18} />
                </button>
              </div>
            </header>

            <div className="pb-scroll flex flex-1 flex-col gap-3 overflow-y-auto p-4">
              {/* Stable screen-reader live region outside keyed animation wrappers */}
              <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
                {statusText}
              </div>

              {rushBody ?? (
                <>
                  {/* 1. Primary task status card directly below header */}
                  <div
                    key={`${puzzle.id}-${status}`}
                    className={`${
                      status === 'wrong'
                        ? 'pb-shake-x'
                        : status === 'solved'
                          ? 'pb-status-pop pb-solved-glow'
                          : 'pb-status-pop'
                    } rounded-[12px] border px-3.5 py-3 transition-colors ${statusToneClass}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-[14.5px] font-extrabold">{statusText}</div>
                      {totalPlayerSteps > 1 && (
                        <div className="flex items-center gap-1" aria-label={`Move ${completedPlayerSteps} of ${totalPlayerSteps}`}>
                          {Array.from({ length: totalPlayerSteps }).map((_, i) => (
                            <span
                              key={i}
                              className={`h-2 w-2 rounded-full transition-colors ${
                                i < completedPlayerSteps ? 'pb-dot-pop bg-[#a9d874]' : 'bg-white/20'
                              }`}
                            />
                          ))}
                        </div>
                      )}
                    </div>

                    {isRevealed ? (
                      <>
                        <div className="mt-0.5 text-[12px] font-semibold opacity-85">{puzzle.title}</div>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {puzzle.themes.slice(0, 4).map((t) => (
                            <span
                              key={t}
                              className="rounded-full bg-black/25 px-2 py-0.5 text-[11px] font-bold"
                            >
                              {PUZZLE_THEME_LABELS[t]}
                            </span>
                          ))}
                        </div>
                      </>
                    ) : (
                      <div className="mt-0.5 flex items-center justify-between gap-2 text-[12px] font-medium opacity-80">
                        <span>{solvingSubtitle}</span>
                        {revealResetsStreak && (
                          <span className="shrink-0 text-[11px] font-semibold opacity-70">
                            Reveal resets streak
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {isTimedOrSurvival && runPhase === 'playing' && (
                    <div className="grid grid-cols-3 gap-2 rounded-[10px] border border-white/8 bg-[#1f1e1c] p-2.5 text-center">
                      <div>
                        <div className="text-[11px] font-bold uppercase text-ink-dim">Score</div>
                        <div className="font-mono text-[20px] font-black tabular-nums text-[#a9d874]">{rushScore}</div>
                      </div>
                      <div>
                        <div className="text-[11px] font-bold uppercase text-ink-dim">
                          {mode === 'survival' ? 'Mode' : 'Clock'}
                        </div>
                        <div className="inline-flex items-center justify-center gap-1 font-mono text-[18px] font-black tabular-nums text-ink">
                          {mode === 'survival' ? (
                            '∞'
                          ) : (
                            <>
                              <Timer size={14} className="text-ink-muted" />
                              {formatTimer(rushSecondsLeft)}
                            </>
                          )}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-bold uppercase text-ink-dim">Strikes</div>
                        <div className="mt-1 flex items-center justify-center gap-1">
                          {[0, 1, 2].map((i) => (
                            <span
                              key={i}
                              className={`inline-flex h-5 w-5 items-center justify-center rounded-[5px] text-[11px] font-black ${
                                i < rushStrikes ? 'bg-[#ca3431] text-white' : 'bg-white/[0.08] text-ink-dim'
                              }`}
                            >
                              ✕
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* 2. Collapsible setup controls (collapsed by default for a clean right sidebar) */}
              {(!isTimedOrSurvival || runPhase !== 'idle') && (
                <div>
                  <button
                    type="button"
                    onClick={() => setSetupExpanded((v) => !v)}
                    aria-expanded={setupExpanded}
                    className="flex w-full items-center justify-between rounded-[9px] border border-white/[0.06] bg-[#1f1e1c]/60 px-3 py-2 text-[11.5px] font-bold text-ink-muted transition-colors hover:bg-white/[0.05] hover:text-ink"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <SlidersHorizontal size={12} />
                      <span>
                        {MODE_OPTIONS.find((m) => m.id === mode)?.label}
                        {mode === 'rated'
                          ? ` · ${selectedTheme === 'all' ? 'All Themes' : PUZZLE_THEME_LABELS[selectedTheme]} · ${selectedLevel === 'auto' ? 'Auto' : `Lv ${selectedLevel}`}`
                          : ''}
                      </span>
                    </span>
                    <ChevronDown
                      size={14}
                      className={`transition-transform duration-[340ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${setupExpanded ? 'rotate-180' : ''}`}
                    />
                  </button>
                  <div
                    className={`grid transition-[grid-template-rows,opacity,margin] duration-[360ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
                      setupExpanded ? 'mt-2 grid-rows-[1fr] opacity-100' : 'mt-0 grid-rows-[0fr] opacity-0'
                    }`}
                  >
                    <div className="min-h-0 overflow-hidden">{modeControls}</div>
                  </div>
                </div>
              )}

              {/* 3. Subtle compact stats strip only when setup drawer is open or idle solved */}
              {setupExpanded && (
                <div className="mt-auto grid grid-cols-3 gap-2 pt-1">
                  <div className="pb-subcard rounded-[10px] p-2.5 text-center">
                    <div className="text-[11px] font-bold uppercase text-ink-dim">Solved</div>
                    <div className="font-mono text-[16px] font-extrabold tabular-nums text-ink">{stats.totalSolved}</div>
                  </div>
                  <div className="pb-subcard rounded-[10px] p-2.5 text-center">
                    <div className="text-[11px] font-bold uppercase text-ink-dim">Best</div>
                    <div className="font-mono text-[16px] font-extrabold tabular-nums text-[#f2c230]">{stats.bestStreak}</div>
                  </div>
                  <div className="pb-subcard rounded-[10px] p-2.5 text-center">
                    <div className="text-[11px] font-bold uppercase text-ink-dim">Peak</div>
                    <div className="font-mono text-[16px] font-extrabold tabular-nums text-[#a9d874]">{stats.peakRating}</div>
                  </div>
                </div>
              )}
            </div>

            {(!isTimedOrSurvival || runPhase !== 'idle') && (
            <div className="shrink-0 space-y-2 border-t border-white/8 bg-[#22211f] px-4 pt-3.5 pb-[max(1.25rem,var(--pb-safe-bottom,env(safe-area-inset-bottom)))] md:pb-5">
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={!boardInteractive}
                  onClick={handleHint}
                  title="Show hint (H)"
                  className="pb-btn-secondary inline-flex h-11 items-center justify-center gap-1.5 rounded-[9px] text-[13px] font-bold disabled:opacity-40"
                >
                  <HintIcon size={18} />
                  <span>Hint</span>
                </button>
                <button
                  type="button"
                  disabled={status === 'solved' || status === 'solution-shown' || (isTimedOrSurvival && runPhase !== 'playing')}
                  onClick={handleShowSolution}
                  title={revealResetsStreak ? 'Reveal solution (resets streak) (R)' : 'Reveal solution (R)'}
                  className="pb-btn-secondary inline-flex h-11 items-center justify-center gap-1.5 rounded-[9px] text-[13px] font-bold disabled:opacity-40"
                >
                  <Eye size={16} />
                  <span>Reveal</span>
                </button>
                <button
                  type="button"
                  onClick={() => onAnalyzeGame(puzzleToImportedGame(puzzle))}
                  className="pb-btn-secondary inline-flex h-11 items-center justify-center gap-1.5 rounded-[9px] text-[13px] font-bold"
                >
                  <GameReviewIcon size={17} />
                  <span>Review</span>
                </button>
              </div>
              {(mode === 'rated' || mode === 'daily') && (
                <button
                  type="button"
                  disabled={fetchingDb}
                  onClick={() =>
                    mode === 'daily'
                      ? void loadDailyPuzzle('chesscom-random', true)
                      : handleNextRated()
                  }
                  title={isRevealed ? 'Next puzzle (N)' : 'Skip to another puzzle (N)'}
                  className={`${
                    isRevealed ? 'pb-btn-primary' : 'pb-btn-secondary'
                  } inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[10px] px-4 py-2.5 text-[15.5px] font-black disabled:opacity-60`}
                >
                  {mode === 'daily' ? (
                    <>
                      <Shuffle size={17} />
                      <span>Random Puzzle</span>
                    </>
                  ) : (
                    <>
                      <span>{isRevealed ? 'Next Puzzle' : 'Skip'}</span>
                      <ArrowRight size={17} />
                    </>
                  )}
                </button>
              )}
            </div>
            )}
          </>
        }
      />

      {/* ── Mobile (<768px) Zero-Scroll Native Layout ── */}
      <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-[#262421] md:hidden">
        {/* Stable screen-reader live region */}
        <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {statusText}
        </div>

        {/* Compact status strip */}
        <div className="flex min-h-[44px] shrink-0 items-center justify-between gap-1.5 border-b border-white/8 px-2.5">
          <div className="flex min-w-0 items-center gap-1.5 overflow-hidden">
            <span
              className="shrink-0 rounded-[5px] px-1.5 py-0.5 text-[11px] font-extrabold text-[#161513]"
              style={{ backgroundColor: puzzleLevelDef.accent }}
            >
              {mode === 'rated'
                ? selectedLevel === 'auto'
                  ? 'Auto'
                  : `Lv ${selectedLevel}`
                : MODE_OPTIONS.find((m) => m.id === mode)?.label}
            </span>
            {isTimedOrSurvival && runPhase === 'playing' ? (
              <>
                <span className="font-mono text-[13px] font-black tabular-nums text-[#a9d874]">
                  {rushScore}
                </span>
                {mode !== 'survival' && (
                  <span className="font-mono text-[12px] font-bold tabular-nums text-ink">
                    {formatTimer(rushSecondsLeft)}
                  </span>
                )}
                <span className="font-mono text-[11px] font-bold text-[#f27977]">
                  {'✕'.repeat(rushStrikes)}
                </span>
              </>
            ) : (
              <>
                {mode === 'rated' && (
                  <>
                    <span className="truncate text-[11.5px] font-bold text-ink-muted">
                      {selectedTheme === 'all' ? 'All Themes' : PUZZLE_THEME_LABELS[selectedTheme]}
                    </span>
                    <span className="font-mono text-[12px] font-extrabold tabular-nums text-[#a9d874]">
                      {stats.rating}
                    </span>
                  </>
                )}
                <span className="inline-flex items-center gap-0.5 font-mono text-[11px] font-bold tabular-nums text-[#f2c230]">
                  <Flame size={11} /> {stats.streak}
                </span>
              </>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {isTimedOrSurvival && runPhase === 'playing' && (
              <button
                type="button"
                onClick={() => finishRushRun(rushScore, mode)}
                aria-label="End run"
                className="pb-m3-state inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-full border border-[#ca3431]/40 bg-[#3d2120]/80 px-2.5 text-[11.5px] font-bold text-[#f7c0bd] sm:h-8 sm:min-h-0"
              >
                <Square size={10} fill="currentColor" />
                <span>End</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setBoardFlipped((v) => !v)}
              aria-label="Flip board"
              aria-pressed={boardFlipped}
              title="Flip board"
              className={`pb-m3-state inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors sm:h-8 sm:w-8 ${
                boardFlipped
                  ? 'bg-[#364429] text-[#d9f0ba] ring-1 ring-[#7fbf45]/45'
                  : 'bg-white/[0.06] text-ink-muted hover:text-ink'
              }`}
            >
              <ArrowUpDown size={15} />
            </button>
            <button
              type="button"
              onClick={() => setMobileSheetOpen(true)}
              aria-label="Puzzle options"
              className="pb-m3-state inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1.5 rounded-full bg-white/[0.08] px-2.5 text-[11.5px] font-bold text-ink min-[400px]:px-3 sm:h-8 sm:min-h-0 sm:min-w-0 sm:px-2.5"
            >
              <SlidersHorizontal size={13} />
              <span className="hidden min-[400px]:inline">Options</span>
            </button>
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto py-2">
          <div className="my-auto flex w-full shrink-0 flex-col gap-2">
          {mode === 'daily' && dailyError && (
            <div className="px-3">
              <div className="pb-shake-x flex items-center justify-between gap-2 rounded-[10px] border border-[#ca3431]/45 bg-[#3d2120] px-3 py-2 text-[12px] font-semibold text-[#f7c0bd]">
                <span className="min-w-0 flex-1">{dailyError}</span>
                <button
                  type="button"
                  disabled={fetchingDb}
                  onClick={() => void loadDailyPuzzle(dailyProvider, true)}
                  className="pb-press inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-[6px] bg-white/10 px-3 py-1 text-[11px] font-extrabold text-white hover:bg-white/20 disabled:opacity-50 sm:min-h-0 sm:px-2.5"
                >
                  <RotateCw size={11} />
                  <span>Retry</span>
                </button>
              </div>
            </div>
          )}
          {mode === 'rated' && onlineFetchFailed && dbSource === 'offline' && (
            <div className="px-3">
              <div className="flex items-center justify-between gap-2 rounded-[10px] border border-white/10 bg-[#2c2a26] px-3 py-2 text-[12px] font-semibold text-ink-muted">
                <span className="min-w-0 flex-1">Using offline catalog</span>
                <button
                  type="button"
                  disabled={fetchingDb}
                  onClick={() => void handleRetryOnlineFetch()}
                  className="pb-press inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-[6px] bg-white/10 px-3 py-1 text-[11px] font-extrabold text-white hover:bg-white/20 disabled:opacity-50 sm:min-h-0 sm:px-2.5"
                >
                  <RotateCw size={11} />
                  <span>Retry</span>
                </button>
              </div>
            </div>
          )}

          {rushBody ? (
            <div className="px-4">{rushBody}</div>
          ) : (
            <>
              <div className="flex shrink-0 items-center justify-between px-3 text-[11.5px]">
                <span className="font-bold text-ink-muted">
                  {solverColor === 'white' ? 'Black' : 'White'} · Opponent
                </span>
                <span
                  title={`Puzzle ${displayPuzzleId(puzzle.id)}`}
                  className="rounded-[5px] bg-white/[0.06] px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-ink-muted"
                >
                  {puzzle.rating}
                </span>
              </div>
              <div className="mx-auto w-full max-w-[min(100vw,calc(100dvh-236px-env(safe-area-inset-top)-env(safe-area-inset-bottom)))]">
                <div className="pb-play-stage aspect-square w-full">{boardNode}</div>
              </div>
              <div className="shrink-0 px-3 pt-0.5">
                <div
                  key={`m-${puzzle.id}-${status}`}
                  className={`${
                    status === 'wrong'
                      ? 'pb-shake-x'
                      : status === 'solved'
                        ? 'pb-status-pop pb-solved-glow'
                        : 'pb-status-pop'
                  } flex items-center justify-between gap-2 rounded-[10px] border px-3 py-2 transition-colors ${statusToneClass}`}
                >
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-extrabold">{statusText}</div>
                    <div className="truncate text-[11px] font-semibold opacity-75">
                      {isRevealed
                        ? puzzle.title
                        : revealResetsStreak
                          ? `${solvingSubtitle} · Reveal resets streak`
                          : solvingSubtitle}
                    </div>
                  </div>
                  {totalPlayerSteps > 1 && (
                    <div className="flex shrink-0 items-center gap-1">
                      {Array.from({ length: totalPlayerSteps }).map((_, i) => (
                        <span
                          key={i}
                          className={`h-2 w-2 rounded-full ${
                            i < completedPlayerSteps ? 'bg-[#a9d874]' : 'bg-white/20'
                          }`}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
          </div>
        </div>

        {/* Bottom 4-slot dock (hidden when Rush lobby/results card already carries its own primary CTA) */}
        {!rushBody && (
        <div className="grid h-[calc(62px+var(--pb-safe-bottom,env(safe-area-inset-bottom)))] shrink-0 grid-cols-[1fr_1fr_1fr_1.6fr] items-center gap-1 border-t border-white/8 bg-[#1f1e1c] px-2 pb-[calc(4px+var(--pb-safe-bottom,env(safe-area-inset-bottom)))]">
          <button
            type="button"
            disabled={!boardInteractive}
            onClick={handleHint}
            className="pb-m3-state flex h-12 flex-col items-center justify-center gap-0.5 rounded-[10px] text-[11px] font-semibold text-ink-muted disabled:opacity-35"
          >
            <HintIcon size={20} />
            <span>Hint</span>
          </button>
          <button
            type="button"
            disabled={status === 'solved' || status === 'solution-shown' || (isTimedOrSurvival && runPhase !== 'playing')}
            onClick={handleShowSolution}
            className="pb-m3-state flex h-12 flex-col items-center justify-center gap-0.5 rounded-[10px] text-[11px] font-semibold text-ink-muted disabled:opacity-35"
          >
            <Eye size={18} />
            <span>Reveal</span>
          </button>
          <button
            type="button"
            onClick={() => onAnalyzeGame(puzzleToImportedGame(puzzle))}
            className="pb-m3-state flex h-12 flex-col items-center justify-center gap-0.5 rounded-[10px] text-[11px] font-semibold text-ink-muted"
          >
            <GameReviewIcon size={18} />
            <span>Review</span>
          </button>
          <button
            type="button"
            disabled={fetchingDb}
            onClick={() =>
              mode === 'rated'
                ? handleNextRated()
                : mode === 'daily'
                  ? void loadDailyPuzzle('chesscom-random', true)
                  : void handleStartRush(mode)
            }
            className={`${
              mode === 'rated' && !isRevealed
                ? 'pb-btn-secondary text-ink'
                : 'pb-btn-primary pb-cta-green text-white'
            } flex h-[46px] items-center justify-center gap-1.5 rounded-[10px] px-2 text-[13.5px] font-extrabold disabled:opacity-60`}
          >
            {mode === 'rated' ? (
              <>
                <span>{isRevealed ? 'Next' : 'Skip'}</span>
                <ArrowRight size={15} />
              </>
            ) : mode === 'daily' ? (
              <>
                <Shuffle size={15} />
                <span>Random</span>
              </>
            ) : runPhase === 'playing' ? (
              'Restart'
            ) : (
              'Start'
            )}
          </button>
        </div>
        )}

        <MobileFullPage
          open={mobileSheetOpen}
          onClose={() => setMobileSheetOpen(false)}
          title="Themes & Levels"
          backLabel="Back to puzzles"
        >
          <div className="space-y-4 p-4">
            {modeControls}
            <div className="grid grid-cols-3 gap-2">
              <div className="pb-subcard rounded-[10px] p-2.5 text-center">
                <div className="text-[11px] font-bold uppercase text-ink-dim">Solved</div>
                <div className="font-mono text-[16px] font-extrabold tabular-nums text-ink">{stats.totalSolved}</div>
              </div>
              <div className="pb-subcard rounded-[10px] p-2.5 text-center">
                <div className="text-[11px] font-bold uppercase text-ink-dim">Best Streak</div>
                <div className="font-mono text-[16px] font-extrabold tabular-nums text-[#f2c230]">{stats.bestStreak}</div>
              </div>
              <div className="pb-subcard rounded-[10px] p-2.5 text-center">
                <div className="text-[11px] font-bold uppercase text-ink-dim">Peak</div>
                <div className="font-mono text-[16px] font-extrabold tabular-nums text-[#a9d874]">{stats.peakRating}</div>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="pb-subcard rounded-[10px] p-2.5 text-center">
                <div className="text-[11px] font-bold uppercase text-ink-dim">Best 3m</div>
                <div className="font-mono text-[16px] font-extrabold tabular-nums text-ink">{stats.bestRush3m}</div>
              </div>
              <div className="pb-subcard rounded-[10px] p-2.5 text-center">
                <div className="text-[11px] font-bold uppercase text-ink-dim">Best 5m</div>
                <div className="font-mono text-[16px] font-extrabold tabular-nums text-ink">{stats.bestRush5m}</div>
              </div>
              <div className="pb-subcard rounded-[10px] p-2.5 text-center">
                <div className="text-[11px] font-bold uppercase text-ink-dim">Survival</div>
                <div className="font-mono text-[16px] font-extrabold tabular-nums text-[#f2c230]">{stats.bestSurvival}</div>
              </div>
            </div>
          </div>
        </MobileFullPage>
      </div>
    </>
  );
}
