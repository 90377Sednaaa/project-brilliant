'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  applyMoveToFen,
  formatScore,
  getLegalDests,
  getStartingFen,
  matchOpening,
  parsePgnGame,
  type Color,
  type EngineScore,
  type ExplorerDatabase,
  type ImportedGame,
  type PromotionPiece,
} from '@project-brilliant/chess-core';
import { ArrowLeft, BookOpen, Compass, ExternalLink, Info, Loader2, RotateCcw, WifiOff } from 'lucide-react';
import { audioEngine } from '@/lib/audio-engine';
import { useMobileBack } from '@/lib/mobile-back';
import { fetchOpeningExplorer, type OpeningExplorerResult } from '@/lib/opening-explorer';
import {
  OPENING_LESSONS,
  loadCompletedOpenings,
  loadOpeningChallengeProgress,
  markOpeningCompleted,
  resolveOpeningChallenges,
  resolveOpeningSteps,
  saveOpeningChallengeScore,
  type OpeningCategory,
  type OpeningChallengeProgress,
  type OpeningLesson,
} from '@/lib/opening-lessons';
import {
  StockfishWasmEngine,
  acquireStockfishWorker,
  releaseStockfishWorker,
} from '@/lib/stockfish-engine';
import type { UserPreferences } from '@/lib/storage';
import { resolveCoachGender } from '@/lib/tts-engine';
import { ChessBoardStage, type BoardArrow } from './ChessBoardStage';
import { resolvePieceAnimationPreset } from '@/lib/piece-animations';
import { DesktopBoardShell } from './DesktopBoardShell';
import { EvalBar, HorizontalEvalBar } from './EvalBar';
import { MobileFullPage } from './MobileFullPage';
import { FlipBoardIcon, GameReviewIcon, NextIcon, OpeningsIcon, PrevIcon, SettingsIcon } from './NavIcons';
import {
  OpeningGuideCatalog,
  OpeningLessonPlayerPanel,
  type ChallengeStatus,
  type OpeningLessonMode,
  type PracticeStatus,
} from './OpeningGuidePanel';
import { PromotionPicker } from './PromotionPicker';

interface OpeningExplorerWorkspaceProps {
  prefs: UserPreferences;
  onAnalyzeGame: (game: ImportedGame) => void;
  onOpenSettings: () => void;
  onImmersiveChange?: (immersive: boolean) => void;
}

interface ExploredPly {
  san: string;
  uci: string;
  from: string;
  to: string;
  fenAfter: string;
  isCapture: boolean;
  isCheck: boolean;
  isCheckmate: boolean;
  isCastle: boolean;
  isPromotion: boolean;
}

const NEUTRAL_SCORE: EngineScore = { type: 'cp', value: 20 };

function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

const DB_OPTIONS: Array<{ id: ExplorerDatabase; label: string }> = [
  { id: 'masters', label: 'Masters' },
  { id: 'lichess', label: 'Lichess' },
  { id: 'eco', label: 'Offline ECO' },
];

export function OpeningExplorerWorkspace({
  prefs,
  onAnalyzeGame,
  onOpenSettings,
  onImmersiveChange,
}: OpeningExplorerWorkspaceProps) {
  const startFen = useMemo(() => getStartingFen(), []);
  const [plies, setPlies] = useState<ExploredPly[]>([]);
  const [currentPly, setCurrentPly] = useState(0);
  const [orientation, setOrientation] = useState<Color>('white');
  const [database, setDatabase] = useState<ExplorerDatabase>('masters');
  const [data, setData] = useState<OpeningExplorerResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [evalScore, setEvalScore] = useState<EngineScore | null>(null);
  const [evalLoading, setEvalLoading] = useState(false);
  const [pendingPromo, setPendingPromo] = useState<{ orig: string; dest: string; color: Color } | null>(null);
  const [boardSyncNonce, setBoardSyncNonce] = useState(0);
  const [gamesSheetOpen, setGamesSheetOpen] = useState(false);

  // Opening Guide (interactive White/Black lessons) state
  const coachGender = resolveCoachGender(prefs);
  const [workspaceTab, setWorkspaceTab] = useState<'guide' | 'explorer'>('guide');
  const [sideFilter, setSideFilter] = useState<'all' | Color>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | OpeningCategory>('all');
  const [completedIds, setCompletedIds] = useState<Set<string>>(() => new Set());
  const [challengeProgress, setChallengeProgress] = useState<OpeningChallengeProgress>({});
  const [activeLesson, setActiveLesson] = useState<OpeningLesson | null>(null);
  const [lessonMode, setLessonMode] = useState<OpeningLessonMode>('learn');
  const [learnIndex, setLearnIndex] = useState(0);
  const [practiceIndex, setPracticeIndex] = useState(0);
  const [practiceStatus, setPracticeStatus] = useState<PracticeStatus>('prompt');
  const [practiceFeedback, setPracticeFeedback] = useState('');
  const [practiceHintArrow, setPracticeHintArrow] = useState<BoardArrow | null>(null);
  const [challengeIndex, setChallengeIndex] = useState(0);
  const [challengeStatus, setChallengeStatus] = useState<ChallengeStatus>('prompt');
  const [challengeFeedback, setChallengeFeedback] = useState('');
  const [challengeHintArrow, setChallengeHintArrow] = useState<BoardArrow | null>(null);
  const [challengeAssisted, setChallengeAssisted] = useState(false);
  const [challengeResults, setChallengeResults] = useState<Array<'clean' | 'assisted' | 'revealed'>>([]);
  const practiceTimerRef = useRef<number | null>(null);

  const engineRef = useRef<StockfishWasmEngine | null>(null);
  const evalAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setCompletedIds(loadCompletedOpenings());
    setChallengeProgress(loadOpeningChallengeProgress());
  }, []);

  const clearPracticeTimer = useCallback(() => {
    if (practiceTimerRef.current !== null) {
      window.clearTimeout(practiceTimerRef.current);
      practiceTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearPracticeTimer();
      evalAbortRef.current?.abort();
      releaseStockfishWorker(engineRef.current);
      engineRef.current = null;
    };
  }, [clearPracticeTimer]);

  const activeSteps = useMemo(
    () => (activeLesson ? resolveOpeningSteps(activeLesson) : []),
    [activeLesson]
  );
  const activeChallenges = useMemo(
    () => (activeLesson ? resolveOpeningChallenges(activeLesson, activeSteps) : []),
    [activeLesson, activeSteps]
  );

  const isGuideLessonActive = workspaceTab === 'guide' && activeLesson !== null && activeSteps.length > 0;

  useEffect(() => {
    onImmersiveChange?.(isGuideLessonActive);
    return () => onImmersiveChange?.(false);
  }, [isGuideLessonActive, onImmersiveChange]);
  const currentLearnStep = isGuideLessonActive ? activeSteps[Math.min(learnIndex, activeSteps.length - 1)] : undefined;
  const currentPracticeStep =
    isGuideLessonActive && lessonMode === 'practice'
      ? activeSteps[Math.min(practiceIndex, activeSteps.length - 1)]
      : undefined;
  const currentChallenge =
    isGuideLessonActive && lessonMode === 'challenge'
      ? activeChallenges[Math.min(challengeIndex, Math.max(0, activeChallenges.length - 1))]
      : undefined;

  const explorerFen = currentPly === 0 ? startFen : plies[currentPly - 1]!.fenAfter;
  const currentFen = isGuideLessonActive
    ? lessonMode === 'learn'
      ? currentLearnStep?.fenAfter ?? startFen
      : lessonMode === 'challenge' && currentChallenge
        ? challengeStatus === 'solved' || challengeStatus === 'revealed' || challengeStatus === 'all-done'
          ? currentChallenge.fenAfter
          : currentChallenge.fenBefore
        : practiceStatus === 'mastered'
          ? activeSteps[activeSteps.length - 1]!.fenAfter
          : currentPracticeStep?.fenBefore ?? startFen
    : explorerFen;
  const activeTurn: Color = currentFen.split(/\s+/)[1] === 'b' ? 'black' : 'white';
  const sanMoves = useMemo(() => plies.slice(0, currentPly).map((p) => p.san), [plies, currentPly]);
  const dests = useMemo(() => getLegalDests(currentFen), [currentFen]);
  const lastMove = useMemo<[string, string] | undefined>(() => {
    if (isGuideLessonActive) {
      if (lessonMode === 'learn' && currentLearnStep) {
        return [currentLearnStep.from, currentLearnStep.to];
      }
      if (lessonMode === 'challenge' && currentChallenge) {
        if (challengeStatus === 'solved' || challengeStatus === 'revealed' || challengeStatus === 'all-done') {
          return [currentChallenge.from, currentChallenge.to];
        }
        return currentChallenge.lastOppMove;
      }
      if (lessonMode === 'practice') {
        if (practiceStatus === 'mastered') {
          const last = activeSteps[activeSteps.length - 1];
          return last ? [last.from, last.to] : undefined;
        }
        const prev = activeSteps[practiceIndex - 1];
        return prev ? [prev.from, prev.to] : undefined;
      }
      return undefined;
    }
    if (currentPly === 0) return undefined;
    const m = plies[currentPly - 1]!;
    return [m.from, m.to];
  }, [isGuideLessonActive, lessonMode, currentLearnStep, currentChallenge, challengeStatus, practiceStatus, activeSteps, practiceIndex, plies, currentPly]);

  const lessonArrows = useMemo<BoardArrow[]>(() => {
    if (!isGuideLessonActive) return [];
    if (lessonMode === 'learn' && currentLearnStep) {
      return [{ orig: currentLearnStep.from, dest: currentLearnStep.to, brush: 'best' }];
    }
    if (lessonMode === 'practice' && practiceHintArrow) {
      return [practiceHintArrow];
    }
    if (lessonMode === 'challenge' && challengeHintArrow) {
      return [challengeHintArrow];
    }
    return [];
  }, [isGuideLessonActive, lessonMode, currentLearnStep, practiceHintArrow, challengeHintArrow]);

  const offlineOpening = useMemo(() => matchOpening(sanMoves), [sanMoves]);
  const openingLabel = isGuideLessonActive && activeLesson
    ? `${activeLesson.eco} · ${activeLesson.name}`
    : data?.opening
      ? `${data.opening.eco} · ${data.opening.name}`
      : offlineOpening
        ? `${offlineOpening.eco} · ${offlineOpening.name}`
        : 'Starting Position';

  const startPracticeFor = useCallback(
    (lesson: OpeningLesson, steps = resolveOpeningSteps(lesson)) => {
      clearPracticeTimer();
      setPracticeHintArrow(null);
      setOrientation(lesson.side);
      setLessonMode('practice');

      const first = steps[0];
      if (!first) return;
      if (first.color === lesson.side) {
        setPracticeIndex(0);
        setPracticeStatus('prompt');
        setPracticeFeedback(`Play ${lesson.name}’s opening move — ${first.title.toLowerCase()}.`);
      } else {
        // Auto-play the opponent's first move (e.g. 1. e4 before Black's reply).
        setPracticeIndex(0);
        setPracticeStatus('setup');
        setPracticeFeedback(`Opponent opens with ${first.san}…`);
        practiceTimerRef.current = window.setTimeout(() => {
          audioEngine.playMove({
            isCapture: first.isCapture,
            isCheck: first.isCheck,
            isCheckmate: false,
            isCastle: first.isCastle,
            isPromotion: false,
          });
          setPracticeIndex(1);
          setPracticeStatus('prompt');
          const next = steps[1];
          setPracticeFeedback(
            next
              ? `Opponent played ${first.san}. Find your reply!`
              : `Your turn as ${lesson.side}.`
          );
        }, 420);
      }
    },
    [clearPracticeTimer]
  );

  const startChallengesFor = useCallback(
    (lesson: OpeningLesson, steps = resolveOpeningSteps(lesson)) => {
      clearPracticeTimer();
      const chs = resolveOpeningChallenges(lesson, steps);
      setOrientation(lesson.side);
      setLessonMode('challenge');
      setChallengeIndex(0);
      setChallengeStatus('prompt');
      setChallengeHintArrow(null);
      setChallengeAssisted(false);
      setChallengeResults([]);
      setChallengeFeedback(chs[0]?.prompt ?? 'Find the key opening move.');
    },
    [clearPracticeTimer]
  );

  const handleSelectOpening = useCallback(
    (lesson: OpeningLesson) => {
      clearPracticeTimer();
      setActiveLesson(lesson);
      setLessonMode('learn');
      setLearnIndex(0);
      setPracticeHintArrow(null);
      setOrientation(lesson.side);
      const steps = resolveOpeningSteps(lesson);
      const first = steps[0];
      if (first) {
        audioEngine.playMove({
          isCapture: first.isCapture,
          isCheck: first.isCheck,
          isCheckmate: false,
          isCastle: first.isCastle,
          isPromotion: false,
        });
      }
    },
    [clearPracticeTimer]
  );

  const handleLearnJump = useCallback(
    (idx: number) => {
      const clamped = Math.max(0, Math.min(idx, activeSteps.length - 1));
      setLearnIndex(clamped);
      const step = activeSteps[clamped];
      if (step) {
        audioEngine.playMove({
          isCapture: step.isCapture,
          isCheck: step.isCheck,
          isCheckmate: false,
          isCastle: step.isCastle,
          isPromotion: false,
        });
      }
    },
    [activeSteps]
  );

  const handleOpenExplorerFromLesson = useCallback(() => {
    if (!activeLesson || activeSteps.length === 0) {
      setWorkspaceTab('explorer');
      return;
    }
    const maxCount =
      lessonMode === 'learn'
        ? learnIndex + 1
        : lessonMode === 'challenge'
          ? activeSteps.length
          : practiceStatus === 'mastered'
            ? activeSteps.length
            : Math.max(1, practiceIndex);
    const slice = activeSteps.slice(0, Math.min(maxCount, activeSteps.length));
    setPlies(
      slice.map((s) => ({
        san: s.san,
        uci: s.uci,
        from: s.from,
        to: s.to,
        fenAfter: s.fenAfter,
        isCapture: s.isCapture,
        isCheck: s.isCheck,
        isCheckmate: false,
        isCastle: s.isCastle,
        isPromotion: false,
      }))
    );
    setCurrentPly(slice.length);
    setOrientation(activeLesson.side);
    setWorkspaceTab('explorer');
  }, [activeLesson, activeSteps, lessonMode, learnIndex, practiceIndex, practiceStatus]);

  const handleOpenReviewFromLesson = useCallback(() => {
    if (!activeLesson || activeSteps.length === 0) return;
    const parts: string[] = [];
    activeSteps.forEach((s, i) => {
      if (i % 2 === 0) parts.push(`${Math.floor(i / 2) + 1}. ${s.san}`);
      else parts.push(s.san);
    });
    const pgn = `[Event "${activeLesson.name}"]\n[ECO "${activeLesson.eco}"]\n[White "White"]\n[Black "Black"]\n[ViewerColor "${activeLesson.side}"]\n[Result "*"]\n\n${parts.join(' ')} *`;
    onAnalyzeGame(parsePgnGame(pgn, { source: 'pgn' }));
  }, [activeLesson, activeSteps, onAnalyzeGame]);

  const handleNextOpening = useCallback(() => {
    if (!activeLesson) return;
    const idx = OPENING_LESSONS.findIndex((o) => o.id === activeLesson.id);
    const next = OPENING_LESSONS[(idx + 1) % OPENING_LESSONS.length];
    if (next) handleSelectOpening(next);
  }, [activeLesson, handleSelectOpening]);

  // Fetch opening explorer statistics whenever Explorer tab is visible and position/DB changes
  useEffect(() => {
    if (workspaceTab !== 'explorer') return;
    const ctrl = new AbortController();
    setLoading(true);
    void fetchOpeningExplorer(explorerFen, sanMoves, database, ctrl.signal)
      .then((res) => {
        if (!ctrl.signal.aborted) {
          setData(res);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [workspaceTab, explorerFen, sanMoves, database]);

  // Debounced live Stockfish depth-14 eval
  useEffect(() => {
    const ctrl = new AbortController();
    evalAbortRef.current?.abort();
    evalAbortRef.current = ctrl;
    setEvalLoading(true);
    let lastEvalProgressAt = 0;

    const timer = window.setTimeout(() => {
      if (ctrl.signal.aborted) return;
      void (async () => {
        try {
          if (!engineRef.current) engineRef.current = acquireStockfishWorker();
          const res = await engineRef.current.analyze({
            fen: currentFen,
            depth: 14,
            multiPv: 1,
            signal: ctrl.signal,
            onProgress: (line) => {
              if (ctrl.signal.aborted || line.multipv !== 1) return;
              if (line.depth < 3 && line.score.type !== 'mate') return;
              const now = performance.now();
              if (now - lastEvalProgressAt < 120 && line.score.type !== 'mate') return;
              lastEvalProgressAt = now;
              setEvalScore(line.score);
            },
          });
          if (!ctrl.signal.aborted && res.lines[0]) {
            setEvalScore(res.lines[0].score);
          }
          if (!ctrl.signal.aborted) setEvalLoading(false);
        } catch {
          if (!ctrl.signal.aborted) setEvalLoading(false);
        }
      })();
    }, 140);

    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [currentFen]);

  const playMove = useCallback(
    (orig: string, dest: string, promotion?: PromotionPiece) => {
      // Challenge mode validation inside an Opening Lesson
      if (isGuideLessonActive && lessonMode === 'challenge' && activeLesson && currentChallenge) {
        if (challengeStatus === 'solved' || challengeStatus === 'revealed' || challengeStatus === 'all-done') {
          setBoardSyncNonce((n) => n + 1);
          return;
        }
        const attemptedUci = `${orig}${dest}${promotion ?? ''}`;
        if (attemptedUci !== currentChallenge.uci && `${orig}${dest}` !== currentChallenge.uci.slice(0, 4)) {
          setChallengeAssisted(true);
          setChallengeStatus('wrong');
          setChallengeFeedback(currentChallenge.hint);
          setBoardSyncNonce((n) => n + 1);
          return;
        }
        setChallengeHintArrow(null);
        audioEngine.playMove({
          isCapture: currentChallenge.isCapture,
          isCheck: currentChallenge.isCheck,
          isCheckmate: false,
          isCastle: currentChallenge.isCastle,
          isPromotion: false,
        });
        const outcome: 'clean' | 'assisted' = challengeAssisted ? 'assisted' : 'clean';
        setChallengeResults((prev) => {
          const next = [...prev];
          next[challengeIndex] = outcome;
          return next;
        });
        setChallengeStatus('solved');
        setChallengeFeedback(currentChallenge.explanation);
        return;
      }

      // Practice mode validation inside an Opening Lesson
      if (isGuideLessonActive && lessonMode === 'practice' && activeLesson) {
        if (practiceStatus === 'setup' || practiceStatus === 'mastered') {
          setBoardSyncNonce((n) => n + 1);
          return;
        }
        const expected = activeSteps[practiceIndex];
        if (!expected || expected.color !== activeLesson.side) {
          setBoardSyncNonce((n) => n + 1);
          return;
        }
        const attemptedUci = `${orig}${dest}${promotion ?? ''}`;
        if (attemptedUci !== expected.uci && `${orig}${dest}` !== expected.uci.slice(0, 4)) {
          setPracticeStatus('wrong');
          setPracticeFeedback(
            `Look for a move that fits ${activeLesson.name}’s plan — tap Hint if you want a nudge.`
          );
          setBoardSyncNonce((n) => n + 1);
          return;
        }
        clearPracticeTimer();
        setPracticeHintArrow(null);
        audioEngine.playMove({
          isCapture: expected.isCapture,
          isCheck: expected.isCheck,
          isCheckmate: false,
          isCastle: expected.isCastle,
          isPromotion: false,
        });
        setPracticeStatus('correct');
        setPracticeFeedback(`${expected.title} — ${expected.explanation}`);

        const nextIdx = practiceIndex + 1;
        if (nextIdx >= activeSteps.length) {
          setPracticeIndex(activeSteps.length - 1);
          setPracticeStatus('mastered');
          setCompletedIds(markOpeningCompleted(activeLesson.id));
          return;
        }
        const oppStep = activeSteps[nextIdx]!;
        setPracticeIndex(nextIdx);
        practiceTimerRef.current = window.setTimeout(() => {
          audioEngine.playMove({
            isCapture: oppStep.isCapture,
            isCheck: oppStep.isCheck,
            isCheckmate: false,
            isCastle: oppStep.isCastle,
            isPromotion: false,
          });
          const afterOppIdx = nextIdx + 1;
          if (afterOppIdx >= activeSteps.length) {
            setPracticeIndex(activeSteps.length - 1);
            setPracticeStatus('mastered');
            setCompletedIds(markOpeningCompleted(activeLesson.id));
          } else {
            setPracticeIndex(afterOppIdx);
            setPracticeStatus('prompt');
            setPracticeFeedback(`Opponent played ${oppStep.san}. What’s your next move?`);
          }
        }, 480);
        return;
      }

      if (isGuideLessonActive && lessonMode === 'learn') {
        setBoardSyncNonce((n) => n + 1);
        return;
      }

      if (!promotion) {
        const promoProbe = applyMoveToFen(currentFen, orig, dest, 'q');
        if (promoProbe && !applyMoveToFen(currentFen, orig, dest)) {
          setPendingPromo({ orig, dest, color: activeTurn });
          return;
        }
      }
      const res = applyMoveToFen(currentFen, orig, dest, promotion);
      if (!res) {
        setBoardSyncNonce((n) => n + 1);
        return;
      }
      const nextPly: ExploredPly = {
        san: res.san,
        uci: res.uci,
        from: orig,
        to: dest,
        fenAfter: res.fen,
        isCapture: res.isCapture,
        isCheck: res.isCheck,
        isCheckmate: res.isCheckmate,
        isCastle: res.san.startsWith('O-O'),
        isPromotion: Boolean(promotion) || res.san.includes('='),
      };
      setPlies((prev) => [...prev.slice(0, currentPly), nextPly]);
      setCurrentPly((c) => c + 1);
      audioEngine.playMove({
        isCapture: nextPly.isCapture,
        isCheck: nextPly.isCheck,
        isCheckmate: nextPly.isCheckmate,
        isCastle: nextPly.isCastle,
        isPromotion: nextPly.isPromotion,
      });
    },
    [
      isGuideLessonActive,
      lessonMode,
      activeLesson,
      currentChallenge,
      challengeStatus,
      challengeAssisted,
      challengeIndex,
      practiceStatus,
      activeSteps,
      practiceIndex,
      clearPracticeTimer,
      currentFen,
      activeTurn,
      currentPly,
    ]
  );

  const handleReset = () => {
    setPlies([]);
    setCurrentPly(0);
  };

  // Native back: cancel promotion / close sheets first, then leave an active
  // guide lesson back to the opening list, or clear an explored line.
  useMobileBack(() => {
    if (pendingPromo) {
      setPendingPromo(null);
      setBoardSyncNonce((n) => n + 1);
      return true;
    }
    if (gamesSheetOpen) {
      setGamesSheetOpen(false);
      return true;
    }
    if (isGuideLessonActive) {
      clearPracticeTimer();
      setPracticeHintArrow(null);
      setChallengeHintArrow(null);
      setActiveLesson(null);
      setOrientation('white');
      return true;
    }
    if (workspaceTab === 'explorer' && plies.length > 0) {
      handleReset();
      return true;
    }
    return false;
  });

  const handleOpenInReview = () => {
    if (sanMoves.length === 0) return;
    const parts: string[] = [];
    sanMoves.forEach((san, i) => {
      if (i % 2 === 0) parts.push(`${Math.floor(i / 2) + 1}. ${san}`);
      else parts.push(san);
    });
    const pgn = `[Event "Opening Explorer"]\n[White "White"]\n[Black "Black"]\n[Result "*"]\n\n${parts.join(' ')} *`;
    onAnalyzeGame(parsePgnGame(pgn, { source: 'pgn' }));
  };

  const boardNode = (
    <div className="relative aspect-square w-full">
      <ChessBoardStage
        fen={currentFen}
        orientation={orientation}
        boardThemeId={prefs.boardThemeId}
        useCustomBoardColors={prefs.useCustomBoardColors}
        customLightHex={prefs.customLightHex}
        customDarkHex={prefs.customDarkHex}
        pieceSetId={prefs.pieceSetId}
        lastMove={lastMove}
        arrows={lessonArrows}
        arrowHue={prefs.arrowHue}
        arrowOpacity={prefs.arrowOpacity}
        highlightOpacity={prefs.highlightOpacity}
        interactive={
          !isGuideLessonActive ||
          (lessonMode === 'practice' && practiceStatus !== 'setup' && practiceStatus !== 'mastered') ||
          (lessonMode === 'challenge' && (challengeStatus === 'prompt' || challengeStatus === 'wrong'))
        }
        movableColor={isGuideLessonActive && activeLesson ? activeLesson.side : activeTurn}
        dests={dests}
        onMove={(orig, dest) => playMove(orig, dest)}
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
      {pendingPromo && (
        <PromotionPicker
          color={pendingPromo.color}
          pieceSetId={prefs.pieceSetId}
          square={pendingPromo.dest}
          orientation={orientation}
          onPick={(piece) => {
            const p = pendingPromo;
            setPendingPromo(null);
            playMove(p.orig, p.dest, piece);
          }}
          onCancel={() => {
            setPendingPromo(null);
            setBoardSyncNonce((n) => n + 1);
          }}
        />
      )}
    </div>
  );

  const movesTable = (
    <div className="space-y-1">
      {loading && (!data || data.moves.length === 0) ? (
        <div className="flex items-center justify-center gap-2 py-8 text-[12.5px] text-ink-muted">
          <Loader2 size={15} className="animate-spin" />
          <span>Loading opening theory…</span>
        </div>
      ) : !data || data.moves.length === 0 ? (
        <p className="px-3 py-6 text-center text-[12.5px] text-ink-muted">
          No further book moves found for this position.
        </p>
      ) : (
        data.moves.map((m) => {
          const isEco = data.source === 'eco';
          const total = Math.max(1, m.total);
          const wPct = isEco ? 0 : Math.round((m.white / total) * 100);
          const dPct = isEco ? 0 : Math.round((m.draws / total) * 100);
          const bPct = isEco ? 0 : Math.max(0, 100 - wPct - dPct);

          return (
            <button
              key={m.uci || m.san}
              type="button"
              onClick={() => {
                if (m.uci.length >= 4) {
                  playMove(m.uci.slice(0, 2), m.uci.slice(2, 4), m.uci[4] as PromotionPiece | undefined);
                }
              }}
              className="group flex min-h-[44px] w-full items-center gap-2.5 rounded-[9px] border border-transparent bg-[#2b2926] px-3 py-2.5 text-left transition-[background-color,border-color,transform] duration-150 hover:border-white/[0.08] hover:bg-[#35322e] active:scale-[0.99]"
            >
              <span className="min-w-[56px] shrink-0 font-mono text-[13.5px] font-extrabold text-ink transition-colors group-hover:text-white">
                {m.san}
              </span>
              {isEco ? (
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[11.5px] font-semibold text-ink-muted">
                    {m.opening ? `${m.opening.eco} · ${m.opening.name}` : 'Book line'}
                  </div>
                </div>
              ) : (
                <div className="min-w-0 flex-1">
                  <div className="flex h-4 w-full overflow-hidden rounded-[5px] border border-white/[0.09] bg-[#1a1917] text-[11px] font-extrabold leading-none">
                    {wPct > 0 && (
                      <div
                        className="flex items-center justify-center bg-[#f3f0e9] text-[#1f1e1c]"
                        style={{ width: `${wPct}%` }}
                      >
                        {wPct >= 22 ? `${wPct}%` : ''}
                      </div>
                    )}
                    {dPct > 0 && (
                      <div
                        className="flex items-center justify-center bg-[#78736a] text-white"
                        style={{ width: `${dPct}%` }}
                      >
                        {dPct >= 22 ? `${dPct}%` : ''}
                      </div>
                    )}
                    {bPct > 0 && (
                      <div
                        className="flex items-center justify-center bg-[#23211e] text-[#f0eee9]"
                        style={{ width: `${bPct}%` }}
                      >
                        {bPct >= 22 ? `${bPct}%` : ''}
                      </div>
                    )}
                  </div>
                </div>
              )}
              <span className="w-11 shrink-0 text-right font-mono text-[11px] font-bold tabular-nums text-ink-dim">
                {isEco ? `${m.variationsCount ?? m.total}` : formatCount(m.total)}
              </span>
            </button>
          );
        })
      )}
    </div>
  );

  const topGamesList =
    data && data.topGames.length > 0 ? (
      <div className="space-y-1.5">
        {data.topGames.map((g) => {
          const resLabel = g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '½-½';
          const resClass =
            g.winner === 'white'
              ? 'bg-[#f0eee9] text-[#1f1e1c]'
              : g.winner === 'black'
                ? 'bg-[#1a1917] text-[#e9e6df] ring-1 ring-white/15'
                : 'bg-white/[0.08] text-ink-muted';
          return (
            <a
              key={g.id}
              href={`https://lichess.org/${g.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex items-center justify-between gap-2.5 rounded-[9px] border border-white/[0.06] bg-[#1f1e1c] px-3 py-2 text-[12px] transition-colors hover:border-white/15 hover:bg-[#2a2825]"
            >
              <div className="min-w-0 flex-1">
                <div className="truncate font-bold text-ink transition-colors group-hover:text-white">
                  {g.white.name} <span className="font-normal text-ink-dim">vs</span> {g.black.name}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[11px] tabular-nums text-ink-dim">
                  {g.year ? <span>{g.year}</span> : null}
                  {g.white.rating ? <span>· {g.white.rating}</span> : null}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <span className={`rounded-[5px] px-1.5 py-0.5 font-mono text-[11px] font-extrabold tabular-nums ${resClass}`}>
                  {resLabel}
                </span>
                <ExternalLink size={13} className="text-ink-dim transition-colors group-hover:text-ink-muted" />
              </div>
            </a>
          );
        })}
      </div>
    ) : (
      <p className="py-4 text-center text-[12px] text-ink-muted">
        No reference games available for this view.
      </p>
    );

  const renderLessonPlayer = (lesson: OpeningLesson) => {
    const cleanCount = challengeResults.filter((r) => r === 'clean').length;
    return (
      <OpeningLessonPlayerPanel
        lesson={lesson}
        steps={activeSteps}
        challenges={activeChallenges}
        mode={lessonMode}
        onChangeMode={(next) => {
          if (next === 'practice') {
            startPracticeFor(lesson, activeSteps);
          } else if (next === 'challenge') {
            startChallengesFor(lesson, activeSteps);
          } else {
            clearPracticeTimer();
            setPracticeHintArrow(null);
            setChallengeHintArrow(null);
            setLessonMode('learn');
          }
        }}
        learnIndex={learnIndex}
        onJumpLearnIndex={handleLearnJump}
        practiceStatus={practiceStatus}
        practiceIndex={practiceIndex}
        practiceFeedback={practiceFeedback}
        challengeIndex={challengeIndex}
        challengeStatus={challengeStatus}
        challengeFeedback={challengeFeedback}
        challengeCleanCount={cleanCount}
        challengeResults={challengeResults}
        coachGender={coachGender}
        pieceSetId={prefs.pieceSetId}
        hasNextOpening={OPENING_LESSONS.length > 1}
        onBack={() => {
          clearPracticeTimer();
          setPracticeHintArrow(null);
          setChallengeHintArrow(null);
          setActiveLesson(null);
          setOrientation('white');
        }}
        onNextStep={() => handleLearnJump(learnIndex + 1)}
        onPrevStep={() => handleLearnJump(learnIndex - 1)}
        onHint={() => {
          if (lessonMode === 'challenge' && currentChallenge) {
            setChallengeAssisted(true);
            setChallengeHintArrow({ orig: currentChallenge.from, dest: currentChallenge.to, brush: 'best' });
            setChallengeFeedback(`Hint: ${currentChallenge.hint}`);
            return;
          }
          const expected = activeSteps[practiceIndex];
          if (expected) {
            setPracticeHintArrow({ orig: expected.from, dest: expected.to, brush: 'best' });
            setPracticeFeedback(`Hint: try ${expected.san} — ${expected.title}.`);
          }
        }}
        onRevealChallenge={() => {
          if (!currentChallenge) return;
          setChallengeAssisted(true);
          setChallengeHintArrow(null);
          audioEngine.playMove({
            isCapture: currentChallenge.isCapture,
            isCheck: currentChallenge.isCheck,
            isCheckmate: false,
            isCastle: currentChallenge.isCastle,
            isPromotion: false,
          });
          setChallengeResults((prev) => {
            const next = [...prev];
            next[challengeIndex] = 'revealed';
            return next;
          });
          setChallengeStatus('revealed');
          setChallengeFeedback(currentChallenge.explanation);
        }}
        onNextChallenge={() => {
          setChallengeHintArrow(null);
          if (challengeIndex + 1 >= activeChallenges.length) {
            const finalClean = challengeResults.filter((r) => r === 'clean').length;
            setChallengeStatus('all-done');
            setChallengeProgress(saveOpeningChallengeScore(lesson.id, finalClean));
          } else {
            const nextIdx = challengeIndex + 1;
            const nextCh = activeChallenges[nextIdx];
            setChallengeIndex(nextIdx);
            setChallengeAssisted(false);
            setChallengeStatus('prompt');
            setChallengeFeedback(nextCh?.prompt ?? 'Find the key opening move.');
          }
        }}
        onRetryPractice={() => startPracticeFor(lesson, activeSteps)}
        onRetryChallenges={() => startChallengesFor(lesson, activeSteps)}
        onOpenExplorerHere={handleOpenExplorerFromLesson}
        onOpenReview={handleOpenReviewFromLesson}
        onNextOpening={handleNextOpening}
      />
    );
  };

  return (
    <>
      {/* ── Desktop / Tablet (≥768px) ── */}
      <DesktopBoardShell
        className="hidden md:flex"
        topBar={
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-[13.5px] font-bold text-ink-muted">{openingLabel}</span>
            <span className="shrink-0 font-mono text-[12px] font-bold tabular-nums text-ink-dim">
              {evalScore ? formatScore(evalScore) : '—'}
            </span>
          </div>
        }
        evalBar={
          <EvalBar
            score={evalScore ?? NEUTRAL_SCORE}
            orientation={orientation}
            isAnalyzing={evalLoading}
            hasEval={evalScore !== null}
          />
        }
        mobileTabletEvalBar={
          <HorizontalEvalBar
            score={evalScore ?? NEUTRAL_SCORE}
            isAnalyzing={evalLoading}
            hasEval={evalScore !== null}
            orientation={orientation}
          />
        }
        board={boardNode}
        bottomBar={
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-[13px] font-semibold text-ink-muted">
              {isGuideLessonActive && activeLesson
                ? lessonMode === 'learn'
                  ? `Step ${learnIndex + 1} of ${activeSteps.length} · ${activeLesson.side === 'white' ? 'White' : 'Black'} Guide`
                  : lessonMode === 'challenge'
                    ? challengeStatus === 'all-done'
                      ? `${activeLesson.name} challenges complete!`
                      : `Challenge ${challengeIndex + 1} of ${activeChallenges.length} · ${activeLesson.side === 'white' ? 'White' : 'Black'}`
                    : practiceStatus === 'mastered'
                      ? `${activeLesson.name} mastered!`
                      : `Practice as ${activeLesson.side === 'white' ? 'White' : 'Black'}`
                : `${activeTurn === 'white' ? 'White' : 'Black'} to move${currentPly > 0 ? ` · Move ${Math.ceil(currentPly / 2)}` : ' · Starting position'}`}
            </span>
            <span className="shrink-0 rounded-[5px] bg-white/[0.06] px-2 py-0.5 text-[11px] font-bold text-ink-dim">
              {workspaceTab === 'guide'
                ? activeLesson
                  ? activeLesson.eco
                  : `${OPENING_LESSONS.length} Lines`
                : DB_OPTIONS.find((d) => d.id === (data?.source ?? database))?.label ?? 'Explorer'}
            </span>
          </div>
        }
        sidebar={
          <>
        <header className="flex h-[56px] shrink-0 items-center justify-between border-b border-white/8 px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <OpeningsIcon size={29} />
            <h1 className="truncate text-[16px] font-extrabold tracking-[-0.015em] text-ink">
              Openings
            </h1>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <div role="tablist" aria-label="Openings mode" className="grid grid-cols-2 gap-0.5 rounded-[8px] bg-[#1b1a18] p-0.5">
              <button
                type="button"
                role="tab"
                aria-selected={workspaceTab === 'guide'}
                onClick={() => setWorkspaceTab('guide')}
                className={`inline-flex items-center gap-1 rounded-[6px] px-2.5 py-1 text-[11.5px] font-extrabold transition-[background-color,color] duration-200 ${
                  workspaceTab === 'guide' ? 'bg-[#3b3833] text-ink' : 'text-ink-muted hover:text-ink'
                }`}
              >
                <BookOpen size={12} />
                <span>Guide</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={workspaceTab === 'explorer'}
                onClick={() => setWorkspaceTab('explorer')}
                className={`inline-flex items-center gap-1 rounded-[6px] px-2.5 py-1 text-[11.5px] font-extrabold transition-[background-color,color] duration-200 ${
                  workspaceTab === 'explorer' ? 'bg-[#3b3833] text-ink' : 'text-ink-muted hover:text-ink'
                }`}
              >
                <Compass size={12} />
                <span>Explorer</span>
              </button>
            </div>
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

        {workspaceTab === 'guide' ? (
          activeLesson && activeSteps.length > 0 ? (
            renderLessonPlayer(activeLesson)
          ) : (
            <OpeningGuideCatalog
              sideFilter={sideFilter}
              onChangeSideFilter={setSideFilter}
              categoryFilter={categoryFilter}
              onChangeCategoryFilter={setCategoryFilter}
              completedIds={completedIds}
              challengeProgress={challengeProgress}
              pieceSetId={prefs.pieceSetId}
              onSelectOpening={handleSelectOpening}
            />
          )
        ) : (
          <>
        <div className="shrink-0 space-y-2.5 border-b border-white/8 px-4 py-3">
          <div className="grid grid-cols-3 gap-1 rounded-[10px] bg-[#1b1a18] p-1">
            {DB_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDatabase(opt.id)}
                aria-pressed={database === opt.id}
                className={`rounded-[7px] py-1.5 text-[12px] font-extrabold transition-[background-color,color] duration-200 ${
                  database === opt.id ? 'bg-[#3b3833] text-ink' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {data?.fallbackNotice && (
            <div
              role="status"
              className={`flex items-start gap-2 rounded-[8px] border px-2.5 py-2 text-[11.5px] font-semibold leading-snug ${
                data.fallbackKind === 'auth'
                  ? 'border-white/10 bg-[#2c2a27] text-[#d9d5cc]'
                  : 'border-[#e58f2a]/35 bg-[#382b18] text-[#f3ca8c]'
              }`}
            >
              {data.fallbackKind === 'auth' ? (
                <Info size={14} className="mt-0.5 shrink-0 text-[#a9d874]" />
              ) : (
                <WifiOff size={14} className="mt-0.5 shrink-0" />
              )}
              <span>{data.fallbackNotice}</span>
            </div>
          )}

          {sanMoves.length > 0 && (
            <div className="pb-scroll max-h-[52px] overflow-y-auto rounded-[8px] bg-[#1f1e1c] px-2.5 py-1.5 font-mono text-[11.5px] text-ink-muted">
              {sanMoves.map((san, idx) => (
                <button
                  key={`${san}-${idx}`}
                  type="button"
                  onClick={() => setCurrentPly(idx + 1)}
                  className={`mr-1 rounded px-1 py-0.5 transition-colors hover:bg-white/[0.08] ${
                    idx + 1 === currentPly ? 'bg-[#3f4d33] font-bold text-white' : ''
                  }`}
                >
                  {idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}.` : ''}
                  {san}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="pb-scroll flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4">
          <section>
            <div className="mb-2 flex items-center justify-between px-0.5 text-[10.5px] font-bold uppercase tracking-[0.08em] text-ink-dim">
              <span>Candidate Moves</span>
              <span>{data?.source === 'eco' ? 'Lines' : 'Games'}</span>
            </div>
            {movesTable}
          </section>

          {data?.source !== 'eco' && (
            <section>
              <div className="mb-2 px-0.5 text-[10.5px] font-bold uppercase tracking-[0.08em] text-ink-dim">
                Top Reference Games
              </div>
              {topGamesList}
            </section>
          )}
        </div>

        <div className="shrink-0 space-y-2 border-t border-white/8 bg-[#22211f] px-4 pt-3.5 pb-[max(1.25rem,var(--pb-safe-bottom,env(safe-area-inset-bottom)))] md:pb-5">
          <div className="grid grid-cols-4 gap-2">
            <button
              type="button"
              onClick={handleReset}
              aria-label="Reset line"
              className="pb-btn-secondary flex h-11 items-center justify-center rounded-[9px]"
            >
              <RotateCcw size={18} />
            </button>
            <button
              type="button"
              disabled={currentPly <= 0}
              onClick={() => setCurrentPly((c) => Math.max(0, c - 1))}
              aria-label="Previous move"
              className="pb-btn-secondary flex h-11 items-center justify-center rounded-[9px]"
            >
              <PrevIcon size={20} />
            </button>
            <button
              type="button"
              disabled={currentPly >= plies.length}
              onClick={() => setCurrentPly((c) => Math.min(plies.length, c + 1))}
              aria-label="Next move"
              className="pb-btn-secondary flex h-11 items-center justify-center rounded-[9px]"
            >
              <NextIcon size={20} />
            </button>
            <button
              type="button"
              onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
              aria-label="Flip board"
              className="pb-btn-secondary flex h-11 items-center justify-center rounded-[9px]"
            >
              <FlipBoardIcon size={18} />
            </button>
          </div>
          <button
            type="button"
            disabled={sanMoves.length === 0}
            onClick={handleOpenInReview}
            className="pb-btn-primary inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[10px] text-[15px] font-extrabold disabled:opacity-45"
          >
            <GameReviewIcon size={18} />
            <span>Open in Game Review</span>
          </button>
        </div>
          </>
        )}
          </>
        }
      />

      {/* ── Mobile (<768px) Zero-Scroll Native Layout ── */}
      <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-[#262421] md:hidden">
        {/* Top bar: hoisted lesson header when active, otherwise Guide / Explorer switch */}
        {isGuideLessonActive && activeLesson ? (
          <header className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-white/8 bg-[#1f1e1c] px-1">
            <button
              type="button"
              onClick={() => {
                clearPracticeTimer();
                setPracticeHintArrow(null);
                setChallengeHintArrow(null);
                setActiveLesson(null);
                setOrientation('white');
              }}
              aria-label="Back to openings"
              className="inline-flex h-11 shrink-0 items-center gap-1 rounded-[8px] px-2 text-[12px] font-bold text-ink-muted active:bg-white/[0.08]"
            >
              <ArrowLeft size={16} />
              <span>Openings</span>
            </button>
            <span className="min-w-0 flex-1 truncate text-center text-[13.5px] font-extrabold text-ink">
              {activeLesson.name}
            </span>
            <button
              type="button"
              onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
              aria-label="Flip board"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[8px] text-ink-muted active:bg-white/[0.08]"
            >
              <FlipBoardIcon size={18} />
            </button>
          </header>
        ) : (
          <div className="shrink-0 border-b border-white/8 bg-[#1f1e1c] px-3 py-1">
            <div role="tablist" aria-label="Openings mode" className="grid grid-cols-2 gap-1 rounded-[9px] bg-[#161513] p-0.5">
              <button
                type="button"
                role="tab"
                aria-selected={workspaceTab === 'guide'}
                onClick={() => setWorkspaceTab('guide')}
                className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[7px] text-[12px] font-extrabold ${
                  workspaceTab === 'guide' ? 'bg-[#3b3833] text-ink' : 'text-ink-muted'
                }`}
              >
                <BookOpen size={13} />
                <span>Guide</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={workspaceTab === 'explorer'}
                onClick={() => setWorkspaceTab('explorer')}
                className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[7px] text-[12px] font-extrabold ${
                  workspaceTab === 'explorer' ? 'bg-[#3b3833] text-ink' : 'text-ink-muted'
                }`}
              >
                <Compass size={13} />
                <span>Explorer</span>
              </button>
            </div>
          </div>
        )}

        {workspaceTab === 'guide' && !activeLesson ? (
          <OpeningGuideCatalog
            sideFilter={sideFilter}
            onChangeSideFilter={setSideFilter}
            categoryFilter={categoryFilter}
            onChangeCategoryFilter={setCategoryFilter}
            completedIds={completedIds}
            challengeProgress={challengeProgress}
            pieceSetId={prefs.pieceSetId}
            onSelectOpening={handleSelectOpening}
          />
        ) : workspaceTab === 'guide' && activeLesson && activeSteps.length > 0 ? (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="shrink-0 px-2 pt-1 pb-0.5">
              <HorizontalEvalBar
                score={evalScore ?? NEUTRAL_SCORE}
                orientation={orientation}
                isAnalyzing={evalLoading}
                hasEval={evalScore !== null}
                variant="embedded"
              />
            </div>
            <div className="mx-auto w-full shrink-0" style={{ maxWidth: 'min(calc(100vw - 24px), 38dvh)' }}>
              <div className="pb-play-stage aspect-square w-full">{boardNode}</div>
            </div>
            {renderLessonPlayer(activeLesson)}
          </div>
        ) : (
        <>
        <div className="shrink-0 px-2 pt-1.5 pb-1">
          <HorizontalEvalBar
            score={evalScore ?? NEUTRAL_SCORE}
            isAnalyzing={evalLoading}
            hasEval={evalScore !== null}
            orientation={orientation}
            variant="embedded"
          />
        </div>

        <div className="mx-auto w-full shrink-0" style={{ maxWidth: 'min(calc(100vw - 24px), 42dvh)' }}>
          <div className="pb-play-stage aspect-square w-full">{boardNode}</div>
        </div>

        {plies.length > 0 && (
          <div
            aria-label="Played moves"
            className="flex shrink-0 items-center gap-1 overflow-x-auto border-t border-white/8 bg-[#1c1b19] px-2.5 py-1.5 [-ms-overflow-style:none] [scrollbar-width:none]"
          >
            <button
              type="button"
              onClick={() => setCurrentPly(0)}
              aria-current={currentPly === 0 ? 'step' : undefined}
              className={`relative shrink-0 rounded-[5px] px-2 py-1 font-mono text-[11px] font-bold transition-colors before:absolute before:-inset-y-2 before:-inset-x-0.5 before:content-[''] ${
                currentPly === 0
                  ? 'bg-[#364429] text-[#d9f0ba]'
                  : 'bg-white/[0.06] text-ink-muted active:bg-white/[0.12]'
              }`}
            >
              Start
            </button>
            {plies.map((m, i) => (
              <button
                key={`${i}-${m.uci}`}
                type="button"
                onClick={() => setCurrentPly(i + 1)}
                aria-current={currentPly === i + 1 ? 'step' : undefined}
                className={`relative shrink-0 rounded-[5px] px-2 py-1 font-mono text-[11px] font-bold transition-colors before:absolute before:-inset-y-2 before:-inset-x-0.5 before:content-[''] ${
                  currentPly === i + 1
                    ? 'bg-[#364429] text-[#d9f0ba]'
                    : 'bg-white/[0.06] text-ink-muted active:bg-white/[0.12]'
                }`}
              >
                {i % 2 === 0 ? `${Math.floor(i / 2) + 1}.` : ''}
                {m.san}
              </button>
            ))}
          </div>
        )}

        <div className="flex h-8 shrink-0 items-center justify-between gap-2 border-y border-white/8 bg-[#22211f] px-3">
          <span className="truncate text-[11.5px] font-bold text-ink">{openingLabel}</span>
          {data && data.topGames.length > 0 && (
            <button
              type="button"
              onClick={() => setGamesSheetOpen(true)}
              className="relative inline-flex min-h-[32px] shrink-0 items-center rounded-full bg-white/[0.08] px-2.5 text-[11px] font-bold text-ink before:absolute before:-inset-y-1.5 before:-inset-x-1 before:content-['']"
            >
              Games
            </button>
          )}
        </div>

        <div className="shrink-0 grid grid-cols-3 gap-1 border-b border-white/8 bg-[#1f1e1c] p-1">
          {DB_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setDatabase(opt.id)}
              className={`min-h-[44px] rounded-[7px] py-1 text-[11px] font-extrabold md:min-h-0 ${
                database === opt.id ? 'bg-[#3b3833] text-ink' : 'text-ink-muted'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="pb-move-scroll min-h-0 flex-1 overflow-y-auto px-2 py-1.5">
          {data?.fallbackNotice && (
            <div
              className={`mb-1.5 flex items-center gap-1.5 rounded-[7px] px-2.5 py-1.5 text-[11px] font-semibold leading-snug ${
                data.fallbackKind === 'auth'
                  ? 'bg-[#2c2a27] text-[#d9d5cc]'
                  : 'bg-[#382b18] text-[#f3ca8c]'
              }`}
            >
              {data.fallbackKind === 'auth' ? (
                <Info size={12} className="shrink-0 text-[#a9d874]" />
              ) : (
                <WifiOff size={12} className="shrink-0" />
              )}
              <span>{data.fallbackNotice}</span>
            </div>
          )}
          {movesTable}
        </div>

        <div className="grid h-[calc(62px+var(--pb-safe-bottom,env(safe-area-inset-bottom)))] shrink-0 grid-cols-5 items-center gap-1 border-t border-white/8 bg-[#1f1e1c] px-1.5 pb-[calc(4px+var(--pb-safe-bottom,env(safe-area-inset-bottom)))]">
          <button
            type="button"
            onClick={handleReset}
            aria-label="Reset"
            className="pb-m3-state flex h-12 flex-col items-center justify-center gap-0.5 rounded-[9px] text-[11px] font-semibold leading-none text-ink-muted"
          >
            <RotateCcw size={17} />
            <span>Reset</span>
          </button>
          <button
            type="button"
            disabled={currentPly <= 0}
            onClick={() => setCurrentPly((c) => Math.max(0, c - 1))}
            aria-label="Back"
            className="pb-m3-state flex h-12 flex-col items-center justify-center gap-0.5 rounded-[9px] text-[11px] font-semibold leading-none text-ink-muted disabled:opacity-30"
          >
            <PrevIcon size={19} />
            <span>Back</span>
          </button>
          <button
            type="button"
            disabled={sanMoves.length === 0}
            onClick={handleOpenInReview}
            aria-label="Open in Game Review"
            className="pb-btn-primary pb-cta-green flex h-11 flex-col items-center justify-center gap-0.5 rounded-[10px] text-[11px] font-extrabold leading-none text-white disabled:opacity-40"
          >
            <GameReviewIcon size={18} />
            <span>Review</span>
          </button>
          <button
            type="button"
            disabled={currentPly >= plies.length}
            onClick={() => setCurrentPly((c) => Math.min(plies.length, c + 1))}
            aria-label="Forward"
            className="pb-m3-state flex h-12 flex-col items-center justify-center gap-0.5 rounded-[9px] text-[11px] font-semibold leading-none text-ink-muted disabled:opacity-30"
          >
            <NextIcon size={19} />
            <span>Next</span>
          </button>
          <button
            type="button"
            onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
            aria-label="Flip board"
            className="pb-m3-state flex h-12 flex-col items-center justify-center gap-0.5 rounded-[9px] text-[11px] font-semibold leading-none text-ink-muted"
          >
            <FlipBoardIcon size={17} />
            <span>Flip</span>
          </button>
        </div>

        <MobileFullPage
          open={gamesSheetOpen}
          onClose={() => setGamesSheetOpen(false)}
          title="Top Reference Games"
          backLabel="Back to openings"
          bodyClassName="p-4"
        >
          {topGamesList}
        </MobileFullPage>
        </>
        )}
      </div>
    </>
  );
}
