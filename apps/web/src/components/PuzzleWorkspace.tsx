'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PUZZLE_CATALOG,
  PUZZLE_THEME_LABELS,
  applyMoveToFen,
  buildRushPuzzleQueue,
  getLegalDests,
  pickNextRatedPuzzle,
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
import { Check, Flame, Play, SlidersHorizontal, Timer, Trophy, X } from 'lucide-react';
import { audioEngine } from '@/lib/audio-engine';
import { loadPuzzleStats, savePuzzleStats, type UserPreferences } from '@/lib/storage';
import { ChessBoardStage, type BoardArrow } from './ChessBoardStage';
import { DesktopBoardShell } from './DesktopBoardShell';
import { MobileBottomSheet } from './MobileBottomSheet';
import { GameReviewIcon, HintIcon, PuzzleIcon, SettingsIcon } from './NavIcons';
import { PromotionPicker } from './PromotionPicker';

interface PuzzleWorkspaceProps {
  prefs: UserPreferences;
  onAnalyzeGame: (game: ImportedGame) => void;
  onOpenSettings: () => void;
}

type RunPhase = 'idle' | 'playing' | 'summary';
type SolveStatus = 'setup' | 'prompt' | 'correct-step' | 'wrong' | 'solved' | 'solution-shown';

const MODE_OPTIONS: Array<{ id: PuzzleMode; label: string }> = [
  { id: 'rated', label: 'Rated' },
  { id: 'rush-3m', label: 'Rush 3m' },
  { id: 'rush-5m', label: 'Rush 5m' },
  { id: 'survival', label: 'Survival' },
];

const AVAILABLE_THEMES: PuzzleTheme[] = Array.from(
  new Set(PUZZLE_CATALOG.flatMap((p) => p.themes))
).sort((a, b) => PUZZLE_THEME_LABELS[a].localeCompare(PUZZLE_THEME_LABELS[b]));

function formatTimer(sec: number): string {
  const clamped = Math.max(0, Math.floor(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function colorFromFen(fen: string): Color {
  return fen.split(/\s+/)[1] === 'b' ? 'black' : 'white';
}

export function PuzzleWorkspace({ prefs, onAnalyzeGame, onOpenSettings }: PuzzleWorkspaceProps) {
  const [stats, setStats] = useState<PuzzleStats>(() => loadPuzzleStats());
  const [mode, setMode] = useState<PuzzleMode>('rated');
  const [selectedTheme, setSelectedTheme] = useState<PuzzleTheme | 'all'>('all');
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  // Puzzle state
  const [puzzle, setPuzzle] = useState<ChessPuzzle>(() =>
    pickNextRatedPuzzle(PUZZLE_CATALOG, 1000, [])
  );
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [currentFen, setCurrentFen] = useState<string>(puzzle.fen);
  const [solutionIdx, setSolutionIdx] = useState<number>(0);
  const [lastMove, setLastMove] = useState<[string, string] | undefined>(undefined);
  const [status, setStatus] = useState<SolveStatus>('setup');
  const [lastDelta, setLastDelta] = useState<number | null>(null);
  const [hintArrow, setHintArrow] = useState<BoardArrow | null>(null);
  const [pendingPromo, setPendingPromo] = useState<{ orig: string; dest: string; color: Color } | null>(null);
  const [boardSyncNonce, setBoardSyncNonce] = useState(0);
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
  const statsRef = useRef(stats);
  statsRef.current = stats;

  const isTimedOrSurvival = mode !== 'rated';
  const solverColor = useMemo<Color>(() => {
    const preSetupColor = colorFromFen(puzzle.fen);
    return preSetupColor === 'white' ? 'black' : 'white';
  }, [puzzle.fen]);

  const activeTurn = useMemo<Color>(() => colorFromFen(currentFen), [currentFen]);
  const dests = useMemo(() => getLegalDests(currentFen), [currentFen]);
  const inCheckColor = useMemo<Color | false>(() => {
    // Detect simple check highlight from last applied SAN via Board/Move tracking
    return false;
  }, []);

  const clearTimers = useCallback(() => {
    if (setupTimerRef.current !== null) {
      window.clearTimeout(setupTimerRef.current);
      setupTimerRef.current = null;
    }
    if (autoAdvanceRef.current !== null) {
      window.clearTimeout(autoAdvanceRef.current);
      autoAdvanceRef.current = null;
    }
  }, []);

  useEffect(() => () => clearTimers(), [clearTimers]);

  const persistStats = useCallback((updater: (prev: PuzzleStats) => PuzzleStats) => {
    setStats((prev) => {
      const next = updater(prev);
      savePuzzleStats(next);
      return next;
    });
  }, []);

  // Load puzzle and animate `moves[0]` (opponent setup move) after 280ms
  const loadPuzzle = useCallback(
    (nextPuzzle: ChessPuzzle, playAudio = true) => {
      clearTimers();
      setPuzzle(nextPuzzle);
      setCurrentFen(nextPuzzle.fen);
      setSolutionIdx(0);
      setLastMove(undefined);
      setHintArrow(null);
      setLastDelta(null);
      setPendingPromo(null);
      setFailedCurrentPuzzle(false);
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
      }, 280);
    },
    [clearTimers]
  );

  // Sync initial stats and play first setup move on mount
  useEffect(() => {
    const loaded = loadPuzzleStats();
    setStats(loaded);
    const first = pickNextRatedPuzzle(PUZZLE_CATALOG, loaded.rating, []);
    setRecentIds([first.id]);
    loadPuzzle(first, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
    (finalScore: number, runMode: PuzzleMode) => {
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
    (themeOverride?: PuzzleTheme | 'all') => {
      const th = themeOverride ?? selectedTheme;
      const next = pickNextRatedPuzzle(
        PUZZLE_CATALOG,
        statsRef.current.rating,
        recentIds.slice(-16),
        th === 'all' ? undefined : th
      );
      setRecentIds((prev) => [...prev.slice(-15), next.id]);
      loadPuzzle(next, true);
    },
    [selectedTheme, recentIds, loadPuzzle]
  );

  const handleStartRush = useCallback(
    (targetMode: PuzzleMode) => {
      const queue = buildRushPuzzleQueue(PUZZLE_CATALOG);
      setRushQueue(queue);
      setRushIndex(0);
      setRushScore(0);
      setRushStrikes(0);
      setRushHistory([]);
      setRushNewBest(false);
      setRushSecondsLeft(targetMode === 'rush-3m' ? 180 : 300);
      setRunPhase('playing');
      if (queue[0]) loadPuzzle(queue[0], true);
    },
    [loadPuzzle]
  );

  const handleSwitchMode = useCallback(
    (nextMode: PuzzleMode) => {
      clearTimers();
      setMode(nextMode);
      setHintArrow(null);
      setLastDelta(null);
      if (nextMode === 'rated') {
        setRunPhase('idle');
        const next = pickNextRatedPuzzle(
          PUZZLE_CATALOG,
          statsRef.current.rating,
          recentIds.slice(-16),
          selectedTheme === 'all' ? undefined : selectedTheme
        );
        setRecentIds((prev) => [...prev.slice(-15), next.id]);
        loadPuzzle(next, true);
      } else {
        setRunPhase('idle');
        setRushScore(0);
        setRushStrikes(0);
        setRushSecondsLeft(nextMode === 'rush-3m' ? 180 : 300);
      }
    },
    [clearTimers, recentIds, selectedTheme, loadPuzzle]
  );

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
              failedIds: prev.failedIds.includes(puzzle.id) ? prev.failedIds : [...prev.failedIds, puzzle.id],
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
                solvedIds: prev.solvedIds.includes(puzzle.id) ? prev.solvedIds : [...prev.solvedIds, puzzle.id],
              };
            });
          } else {
            persistStats((prev) => ({
              ...prev,
              totalSolved: prev.totalSolved + 1,
              solvedIds: prev.solvedIds.includes(puzzle.id) ? prev.solvedIds : [...prev.solvedIds, puzzle.id],
            }));
          }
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
      failedCurrentPuzzle,
      persistStats,
      runPhase,
      rushStrikes,
      rushIndex,
      rushScore,
      advanceRushPuzzle,
    ]
  );

  const handleHint = () => {
    const nextUci = puzzle.moves[solutionIdx];
    if (!nextUci || nextUci.length < 4) return;
    setHintArrow({
      orig: nextUci.slice(0, 2),
      dest: nextUci.slice(2, 4),
      brush: 'best',
    });
  };

  const handleShowSolution = () => {
    clearTimers();
    let fen = currentFen;
    let last: [string, string] | undefined = lastMove;
    for (let i = solutionIdx; i < puzzle.moves.length; i++) {
      const uci = puzzle.moves[i]!;
      const res = applyMoveToFen(fen, uci.slice(0, 2), uci.slice(2, 4), uci[4] as PromotionPiece | undefined);
      if (!res) break;
      fen = res.fen;
      last = [uci.slice(0, 2), uci.slice(2, 4)];
    }
    setCurrentFen(fen);
    setLastMove(last);
    setSolutionIdx(puzzle.moves.length);
    setHintArrow(null);
    setStatus('solution-shown');
    if (mode === 'rated' && !failedCurrentPuzzle) {
      setFailedCurrentPuzzle(true);
      persistStats((prev) => ({
        ...prev,
        streak: 0,
        totalAttempted: prev.totalAttempted + 1,
      }));
    }
  };

  const boardInteractive =
    (mode === 'rated' || runPhase === 'playing') &&
    (status === 'prompt' || status === 'wrong');

  const boardNode = (
    <div className="relative aspect-square w-full">
      <ChessBoardStage
        fen={currentFen}
        orientation={solverColor}
        boardThemeId={prefs.boardThemeId}
        useCustomBoardColors={prefs.useCustomBoardColors}
        customLightHex={prefs.customLightHex}
        customDarkHex={prefs.customDarkHex}
        pieceSetId={prefs.pieceSetId}
        lastMove={lastMove}
        checkColor={inCheckColor}
        arrows={hintArrow ? [hintArrow] : []}
        arrowHue={prefs.arrowHue}
        arrowOpacity={prefs.arrowOpacity}
        highlightOpacity={prefs.highlightOpacity}
        interactive={boardInteractive}
        movableColor={solverColor}
        dests={boardInteractive ? dests : new Map()}
        onMove={(orig, dest) => applyPlayerMove(orig, dest)}
        syncKey={boardSyncNonce}
      />
      {pendingPromo && (
        <PromotionPicker
          color={pendingPromo.color}
          pieceSetId={prefs.pieceSetId}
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

  const statusText =
    status === 'setup'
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

  const modeControls = (
    <div className="space-y-3">
      <div className="grid grid-cols-4 gap-1 rounded-[10px] bg-[#1b1a18] p-1">
        {MODE_OPTIONS.map((opt) => {
          const active = mode === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleSwitchMode(opt.id)}
              aria-pressed={active}
              className={`pb-m3-state rounded-[7px] px-1.5 py-2 text-[11.5px] font-extrabold ${
                active ? 'bg-[#3b3833] text-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {mode === 'rated' && (
        <label className="block">
          <span className="mb-1 block text-[10.5px] font-bold uppercase tracking-[0.06em] text-ink-dim">
            Theme Filter
          </span>
          <select
            value={selectedTheme}
            onChange={(e) => {
              const val = e.target.value as PuzzleTheme | 'all';
              setSelectedTheme(val);
              handleNextRated(val);
            }}
            aria-label="Filter puzzles by theme"
            className="pb-input w-full rounded-[9px] px-3 py-2 text-[13px] font-semibold"
          >
            <option value="all">All Themes ({PUZZLE_CATALOG.length} puzzles)</option>
            {AVAILABLE_THEMES.map((t) => (
              <option key={t} value={t}>
                {PUZZLE_THEME_LABELS[t]}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );

  const rushBody =
    isTimedOrSurvival && runPhase === 'idle' ? (
      <div className="space-y-3 rounded-[12px] border border-white/10 bg-[#1f1e1c] p-4 text-center">
        <Trophy size={30} className="mx-auto text-[#f2c230]" aria-hidden="true" />
        <h2 className="text-[17px] font-extrabold text-ink">
          {mode === 'rush-3m'
            ? 'Puzzle Rush · 3 Minutes'
            : mode === 'rush-5m'
              ? 'Puzzle Rush · 5 Minutes'
              : 'Survival Mode'}
        </h2>
        <p className="text-[12.5px] leading-snug text-ink-muted">
          {mode === 'survival'
            ? 'Solve increasingly hard puzzles with 3 strikes and no clock.'
            : 'Race the clock through rising difficulty. Three strikes ends the run.'}
        </p>
        <div className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] px-3 py-1 font-mono text-[12px] font-bold tabular-nums text-[#f2c230]">
          Best: {bestForMode}
        </div>
        <button
          type="button"
          onClick={() => handleStartRush(mode)}
          className="pb-btn-primary inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[10px] px-4 py-2.5 text-[15px] font-black"
        >
          <Play size={18} fill="currentColor" />
          <span>{mode === 'survival' ? 'Start Survival' : 'Start Rush'}</span>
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
          onClick={() => handleStartRush(mode)}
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
          <div className="flex items-center justify-between">
            <span className="text-[13.5px] font-bold text-ink-muted">
              {solverColor === 'white' ? 'Black' : 'White'} · Opponent
            </span>
            <span className="rounded-[5px] bg-white/[0.06] px-2.5 py-1 font-mono text-[11.5px] font-bold tabular-nums text-ink-muted">
              Puzzle #{puzzle.id} · {puzzle.rating}
            </span>
          </div>
        }
        board={boardNode}
        bottomBar={
          <div className="flex items-center justify-between">
            <span className="text-[14px] font-bold text-ink">
              You ({solverColor === 'white' ? 'White' : 'Black'})
            </span>
            <span className="font-mono text-[12.5px] font-bold tabular-nums text-[#a9d874]">
              Rating {stats.rating}
            </span>
          </div>
        }
        sidebar={
          <>
        <header className="flex h-[56px] shrink-0 items-center justify-between border-b border-white/8 px-4">
          <div className="flex items-center gap-2.5">
            <PuzzleIcon size={29} />
            <h1 className="text-[16px] font-extrabold tracking-[-0.015em] text-ink">Puzzles</h1>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-[6px] bg-white/[0.07] px-2 py-1 font-mono text-[12px] font-extrabold tabular-nums text-[#a9d874]">
              {stats.rating}
            </span>
            <span className="inline-flex items-center gap-1 rounded-[6px] bg-white/[0.07] px-2 py-1 font-mono text-[12px] font-bold tabular-nums text-[#f2c230]">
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

        <div className="pb-scroll flex flex-1 flex-col gap-4 overflow-y-auto p-4">
          {modeControls}

          {isTimedOrSurvival && runPhase === 'playing' && (
            <div className="grid grid-cols-3 gap-2 rounded-[10px] border border-white/8 bg-[#1f1e1c] p-2.5 text-center">
              <div>
                <div className="text-[10px] font-bold uppercase text-ink-dim">Score</div>
                <div className="font-mono text-[20px] font-black tabular-nums text-[#a9d874]">{rushScore}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-ink-dim">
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
                <div className="text-[10px] font-bold uppercase text-ink-dim">Strikes</div>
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

          {rushBody ?? (
            <>
              <div className={`rounded-[12px] border px-3.5 py-3 ${statusToneClass}`}>
                <div className="text-[14px] font-extrabold">{statusText}</div>
                <div className="mt-0.5 text-[12px] font-semibold opacity-80">{puzzle.title}</div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {puzzle.themes.map((t) => (
                    <span
                      key={t}
                      className="rounded-full bg-black/25 px-2 py-0.5 text-[10.5px] font-bold"
                    >
                      {PUZZLE_THEME_LABELS[t]}
                    </span>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="pb-subcard rounded-[10px] p-2.5 text-center">
                  <div className="text-[10px] font-bold uppercase text-ink-dim">Solved</div>
                  <div className="font-mono text-[16px] font-extrabold tabular-nums text-ink">{stats.totalSolved}</div>
                </div>
                <div className="pb-subcard rounded-[10px] p-2.5 text-center">
                  <div className="text-[10px] font-bold uppercase text-ink-dim">Best Streak</div>
                  <div className="font-mono text-[16px] font-extrabold tabular-nums text-[#f2c230]">{stats.bestStreak}</div>
                </div>
                <div className="pb-subcard rounded-[10px] p-2.5 text-center">
                  <div className="text-[10px] font-bold uppercase text-ink-dim">Peak</div>
                  <div className="font-mono text-[16px] font-extrabold tabular-nums text-[#a9d874]">{stats.peakRating}</div>
                </div>
              </div>
            </>
          )}
        </div>

        <div className="shrink-0 space-y-2 border-t border-white/8 bg-[#22211f] p-4">
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={!boardInteractive}
              onClick={handleHint}
              className="pb-btn-secondary inline-flex h-11 items-center justify-center gap-1.5 rounded-[9px] text-[13px] font-bold disabled:opacity-40"
            >
              <HintIcon size={18} />
              <span>Hint</span>
            </button>
            <button
              type="button"
              disabled={status === 'solved' || status === 'solution-shown' || (isTimedOrSurvival && runPhase !== 'playing')}
              onClick={handleShowSolution}
              className="pb-btn-secondary inline-flex h-11 items-center justify-center gap-1.5 rounded-[9px] text-[13px] font-bold disabled:opacity-40"
            >
              <span>Solution</span>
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
          {mode === 'rated' && (
            <button
              type="button"
              onClick={() => handleNextRated()}
              className="pb-btn-primary inline-flex min-h-[48px] w-full items-center justify-center rounded-[10px] px-4 py-2.5 text-[15.5px] font-black"
            >
              Next Puzzle
            </button>
          )}
        </div>
          </>
        }
      />

      {/* ── Mobile (<768px) Zero-Scroll Native Layout ── */}
      <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-[#262421] md:hidden">
        {/* Compact status strip */}
        <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-white/8 px-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="rounded-[6px] bg-white/[0.08] px-2 py-0.5 text-[11px] font-extrabold text-ink">
              {MODE_OPTIONS.find((m) => m.id === mode)?.label}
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
                <span className="font-mono text-[12.5px] font-extrabold tabular-nums text-[#a9d874]">
                  {stats.rating}
                </span>
                <span className="inline-flex items-center gap-0.5 font-mono text-[11.5px] font-bold tabular-nums text-[#f2c230]">
                  <Flame size={12} /> {stats.streak}
                </span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={() => setMobileSheetOpen(true)}
            className="pb-m3-state inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-white/[0.08] px-2.5 text-[11.5px] font-bold text-ink"
          >
            <SlidersHorizontal size={13} />
            <span>Modes</span>
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col justify-center overflow-hidden">
          {rushBody ? (
            <div className="px-4">{rushBody}</div>
          ) : (
            <>
              <div className="mx-auto w-full max-w-[min(100vw,calc(100dvh-212px-env(safe-area-inset-top)-env(safe-area-inset-bottom)))]">
                <div className="pb-play-stage aspect-square w-full">{boardNode}</div>
              </div>
              <div className="shrink-0 px-3 pt-2.5">
                <div className={`flex items-center justify-between gap-2 rounded-[10px] border px-3 py-2 ${statusToneClass}`}>
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-extrabold">{statusText}</div>
                    <div className="truncate text-[11px] font-semibold opacity-75">
                      {puzzle.title} · {puzzle.rating}
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Bottom 4-slot dock */}
        <div className="grid h-[calc(62px+env(safe-area-inset-bottom))] shrink-0 grid-cols-[1fr_1fr_1fr_1.6fr] items-center gap-1 border-t border-white/8 bg-[#1f1e1c] px-2 pb-[calc(4px+env(safe-area-inset-bottom))]">
          <button
            type="button"
            disabled={!boardInteractive}
            onClick={handleHint}
            className="pb-m3-state flex h-12 flex-col items-center justify-center gap-0.5 rounded-[10px] text-[10.5px] font-semibold text-ink-muted disabled:opacity-35"
          >
            <HintIcon size={20} />
            <span>Hint</span>
          </button>
          <button
            type="button"
            disabled={status === 'solved' || status === 'solution-shown' || (isTimedOrSurvival && runPhase !== 'playing')}
            onClick={handleShowSolution}
            className="pb-m3-state flex h-12 flex-col items-center justify-center gap-0.5 rounded-[10px] text-[10.5px] font-semibold text-ink-muted disabled:opacity-35"
          >
            <Check size={18} />
            <span>Solve</span>
          </button>
          <button
            type="button"
            onClick={() => onAnalyzeGame(puzzleToImportedGame(puzzle))}
            className="pb-m3-state flex h-12 flex-col items-center justify-center gap-0.5 rounded-[10px] text-[10.5px] font-semibold text-ink-muted"
          >
            <GameReviewIcon size={18} />
            <span>Review</span>
          </button>
          <button
            type="button"
            onClick={() => (mode === 'rated' ? handleNextRated() : handleStartRush(mode))}
            className="pb-btn-primary pb-cta-green flex h-[46px] items-center justify-center rounded-[10px] px-2 text-[13.5px] font-extrabold text-white"
          >
            {mode === 'rated' ? 'Next' : runPhase === 'playing' ? 'Restart' : 'Start'}
          </button>
        </div>

        <MobileBottomSheet
          open={mobileSheetOpen}
          onClose={() => setMobileSheetOpen(false)}
          title="Puzzle Modes"
          maxHeightClass="max-h-[70dvh]"
        >
          <div className="space-y-4 p-4">
            {modeControls}
            <div className="grid grid-cols-3 gap-2">
              <div className="pb-subcard rounded-[10px] p-2.5 text-center">
                <div className="text-[10px] font-bold uppercase text-ink-dim">Best 3m</div>
                <div className="font-mono text-[16px] font-extrabold tabular-nums text-ink">{stats.bestRush3m}</div>
              </div>
              <div className="pb-subcard rounded-[10px] p-2.5 text-center">
                <div className="text-[10px] font-bold uppercase text-ink-dim">Best 5m</div>
                <div className="font-mono text-[16px] font-extrabold tabular-nums text-ink">{stats.bestRush5m}</div>
              </div>
              <div className="pb-subcard rounded-[10px] p-2.5 text-center">
                <div className="text-[10px] font-bold uppercase text-ink-dim">Survival</div>
                <div className="font-mono text-[16px] font-extrabold tabular-nums text-[#f2c230]">{stats.bestSurvival}</div>
              </div>
            </div>
          </div>
        </MobileBottomSheet>
      </div>
    </>
  );
}
