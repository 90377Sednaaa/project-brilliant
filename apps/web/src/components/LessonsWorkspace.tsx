'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LESSON_CATALOG,
  LESSON_TRACKS,
  applyMoveToFen,
  computeLessonStars,
  getLegalDests,
  validateLessonMove,
  type ChessLesson,
  type Color,
  type LessonProgressMap,
  type LessonTrackId,
  type MoveClassification,
  type PromotionPiece,
} from '@project-brilliant/chess-core';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Database,
  FlipVertical2,
  GraduationCap,
  Lightbulb,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  Star,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { audioEngine } from '@/lib/audio-engine';
import { useMobileBack } from '@/lib/mobile-back';
import {
  LIVE_LESSON_CATEGORIES,
  buildLiveLessonForTopic,
  fetchLiveLessonTopics,
  getFallbackLiveTopics,
  type LiveLessonCategory,
  type LiveLessonTopic,
} from '@/lib/lesson-api';
import {
  loadLessonProgress,
  saveLessonCompletion,
  type UserPreferences,
} from '@/lib/storage';
import { resolveCoachGender } from '@/lib/tts-engine';
import { ChessBoardStage, type BoardArrow } from './ChessBoardStage';
import { resolvePieceAnimationPreset } from '@/lib/piece-animations';
import { CoachAvatar } from './CoachAvatar';
import { DesktopBoardShell } from './DesktopBoardShell';
import { HintIcon, LearnIcon, SettingsIcon, TrophyEmblemIcon } from './NavIcons';
import { PromotionPicker } from './PromotionPicker';

interface LessonsWorkspaceProps {
  prefs: UserPreferences;
  onOpenSettings: () => void;
  onSpeakText?: (text: string) => void;
  /** Optional warm-up hook for the active TTS engine (pre-synthesizes upcoming lines). */
  onPrefetchText?: (text: string) => void;
  onStopSpeak?: () => void;
  /** Reports whether an interactive lesson is currently open (lets mobile hide duplicate chrome). */
  onImmersiveChange?: (immersive: boolean) => void;
}

type StepFeedback = 'setup' | 'idle' | 'wrong' | 'replying' | 'solved' | 'revealed';

function colorFromFen(fen: string): Color {
  return fen.split(/\s+/)[1] === 'b' ? 'black' : 'white';
}

export function LessonsWorkspace({
  prefs,
  onOpenSettings,
  onSpeakText,
  onPrefetchText,
  onStopSpeak,
  onImmersiveChange,
}: LessonsWorkspaceProps) {
  const [progress, setProgress] = useState<LessonProgressMap>(() => loadLessonProgress());
  const [hubTab, setHubTab] = useState<'guide' | 'library'>('guide');
  const [activeTrackFilter, setActiveTrackFilter] = useState<LessonTrackId | 'all'>('all');
  const [liveCategoryFilter, setLiveCategoryFilter] = useState<LiveLessonCategory | 'all'>('all');
  const [liveTopics, setLiveTopics] = useState<LiveLessonTopic[]>(() => getFallbackLiveTopics());
  const [loadingTopicId, setLoadingTopicId] = useState<string | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [activeLiveTopic, setActiveLiveTopic] = useState<LiveLessonTopic | null>(null);
  const [activeLesson, setActiveLesson] = useState<ChessLesson | null>(null);

  // Interactive player state
  const [stepIdx, setStepIdx] = useState(0);
  const [currentFen, setCurrentFen] = useState<string>('');
  const [solutionIdx, setSolutionIdx] = useState(0);
  const [lastMove, setLastMove] = useState<[string, string] | undefined>(undefined);
  const [stepBadge, setStepBadge] = useState<{ square: string; classification: MoveClassification } | undefined>(
    undefined
  );
  const [feedback, setFeedback] = useState<StepFeedback>('idle');
  const [hintTier, setHintTier] = useState<0 | 1 | 2>(0);
  const [mistakes, setMistakes] = useState(0);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [lessonComplete, setLessonComplete] = useState(false);
  const [earnedStars, setEarnedStars] = useState<1 | 2 | 3>(3);
  const [pendingPromo, setPendingPromo] = useState<{ orig: string; dest: string; color: Color } | null>(null);
  const [boardSyncNonce, setBoardSyncNonce] = useState(0);
  const [boardFlipped, setBoardFlipped] = useState(false);
  const [voiceMuted, setVoiceMuted] = useState(false);

  const timerRef = useRef<number | null>(null);
  const coachGender = resolveCoachGender(prefs);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearTimer(), [clearTimer]);

  // Tell the mobile shell to hide duplicate app bar & tab bar while a lesson is active.
  useEffect(() => {
    onImmersiveChange?.(Boolean(activeLesson));
  }, [activeLesson, onImmersiveChange]);

  useEffect(() => () => {
    onImmersiveChange?.(false);
  }, [onImmersiveChange]);

  // Reload persisted progress and fetch official Lichess CC0 theme metadata on mount
  useEffect(() => {
    setProgress(loadLessonProgress());
    let active = true;
    void fetchLiveLessonTopics().then(({ topics }) => {
      if (!active) return;
      setLiveTopics(topics);
    });
    return () => {
      active = false;
    };
  }, []);

  const currentStep = activeLesson ? activeLesson.steps[stepIdx] : undefined;

  // Warm the active voice with the current and next step narration so auto-read/playback is instant.
  useEffect(() => {
    if (!onPrefetchText || !prefs.ttsEnabled || voiceMuted || !activeLesson || !currentStep) return;
    const texts = [`${currentStep.title}. ${currentStep.coachText}`];
    const nextStep = activeLesson.steps[stepIdx + 1];
    if (nextStep) texts.push(`${nextStep.title}. ${nextStep.coachText}`);
    const timer = window.setTimeout(() => {
      for (const text of texts) onPrefetchText(text);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [activeLesson, currentStep, stepIdx, prefs.ttsEnabled, voiceMuted, onPrefetchText]);

  // Initialize a specific step inside the active lesson
  const loadStep = useCallback(
    (lesson: ChessLesson, idx: number, playSetupAudio = true) => {
      clearTimer();
      onStopSpeak?.();
      const step = lesson.steps[idx];
      if (!step) return;

      setStepIdx(idx);
      setCurrentFen(step.fen);
      setSolutionIdx(0);
      setLastMove(undefined);
      setStepBadge(undefined);
      setHintTier(0);
      setPendingPromo(null);

      if (!voiceMuted && prefs.ttsEnabled && prefs.ttsAutoRead && onSpeakText) {
        onSpeakText(`${step.title}. ${step.coachText}`);
      }

      if (step.setupMove && step.setupMove.length >= 4) {
        setFeedback('setup');
        const uci = step.setupMove;
        timerRef.current = window.setTimeout(() => {
          const from = uci.slice(0, 2);
          const to = uci.slice(2, 4);
          const promo = uci[4] as PromotionPiece | undefined;
          const res = applyMoveToFen(step.fen, from, to, promo);
          if (res) {
            setCurrentFen(res.fen);
            setLastMove([from, to]);
            if (playSetupAudio) {
              audioEngine.playMove({
                isCapture: res.isCapture,
                isCheck: res.isCheck,
                isCheckmate: res.isCheckmate,
                isCastle: res.san.startsWith('O-O'),
                isPromotion: Boolean(promo) || res.san.includes('='),
              });
            }
          }
          setFeedback('idle');
        }, 320);
      } else {
        setFeedback('idle');
      }
    },
    [clearTimer, onStopSpeak, onSpeakText, prefs.ttsAutoRead, prefs.ttsEnabled, voiceMuted]
  );

  const startLesson = useCallback(
    (lesson: ChessLesson, liveTopic: LiveLessonTopic | null = null) => {
      setActiveLiveTopic(liveTopic);
      setActiveLesson(lesson);
      setMistakes(0);
      setHintsUsed(0);
      setLessonComplete(false);
      setEarnedStars(3);
      setBoardFlipped(false);
      loadStep(lesson, 0, false);
    },
    [loadStep]
  );

  const launchLiveTopic = useCallback(
    async (topic: LiveLessonTopic) => {
      setLiveError(null);
      setLoadingTopicId(topic.id);
      try {
        const lesson = await buildLiveLessonForTopic(topic);
        startLesson(lesson, topic);
      } catch (err) {
        setLiveError(
          err instanceof Error
            ? err.message
            : 'Could not load a live lesson from the open database.'
        );
      } finally {
        setLoadingTopicId(null);
      }
    },
    [startLesson]
  );

  const exitLesson = useCallback(() => {
    clearTimer();
    onStopSpeak?.();
    setActiveLesson(null);
    setActiveLiveTopic(null);
    setLessonComplete(false);
    setBoardFlipped(false);
  }, [clearTimer, onStopSpeak]);

  // Native back exits an active lesson to the course hub (cancelling a pending
  // promotion first). On the hub it falls through so back leaves Lessons.
  useMobileBack(() => {
    if (!activeLesson) return false;
    if (pendingPromo) {
      setPendingPromo(null);
      setBoardSyncNonce((n) => n + 1);
      return true;
    }
    exitLesson();
    return true;
  });

  const handleToggleVoiceMute = useCallback(() => {
    const next = !voiceMuted;
    setVoiceMuted(next);
    if (next) {
      onStopSpeak?.();
    } else if (prefs.ttsEnabled && onSpeakText && currentStep && !lessonComplete && feedback !== 'solved') {
      onSpeakText(`${currentStep.title}. ${currentStep.coachText}`);
    }
  }, [currentStep, feedback, lessonComplete, onSpeakText, onStopSpeak, prefs.ttsEnabled, voiceMuted]);

  const finishLesson = useCallback(
    (lesson: ChessLesson, totalMistakes: number, totalHints: number) => {
      const stars = computeLessonStars(totalMistakes, totalHints);
      setEarnedStars(stars);
      setLessonComplete(true);
      setProgress(saveLessonCompletion(lesson.id, stars));
      void audioEngine.play('Confirmation');
    },
    []
  );

  const handleContinue = useCallback(() => {
    if (!activeLesson) return;
    if (stepIdx + 1 < activeLesson.steps.length) {
      loadStep(activeLesson, stepIdx + 1, true);
    } else {
      finishLesson(activeLesson, mistakes, hintsUsed);
    }
  }, [activeLesson, stepIdx, loadStep, finishLesson, mistakes, hintsUsed]);

  const handlePrevStep = useCallback(() => {
    if (!activeLesson || stepIdx <= 0) return;
    loadStep(activeLesson, stepIdx - 1, false);
  }, [activeLesson, stepIdx, loadStep]);

  const handleHint = useCallback(() => {
    if (!currentStep || currentStep.kind !== 'challenge') return;
    if (feedback === 'solved' || feedback === 'revealed') return;
    setHintTier((prev) => {
      if (prev === 0) {
        setHintsUsed((h) => h + 1);
        return 1;
      }
      return 2;
    });
  }, [currentStep, feedback]);

  const handleShowSolution = useCallback(() => {
    if (!currentStep || currentStep.kind !== 'challenge' || !currentStep.solution) return;
    clearTimer();
    let fen = currentFen;
    let last: [string, string] | undefined = lastMove;
    for (let i = solutionIdx; i < currentStep.solution.length; i++) {
      const uci = currentStep.solution[i]!;
      const res = applyMoveToFen(
        fen,
        uci.slice(0, 2),
        uci.slice(2, 4),
        uci[4] as PromotionPiece | undefined
      );
      if (!res) break;
      fen = res.fen;
      last = [uci.slice(0, 2), uci.slice(2, 4)];
    }
    setCurrentFen(fen);
    setLastMove(last);
    setSolutionIdx(currentStep.solution.length);
    setFeedback('revealed');
    setHintsUsed((h) => h + 1);
  }, [currentStep, clearTimer, currentFen, lastMove, solutionIdx]);

  const applyStudentMove = useCallback(
    (orig: string, dest: string, promotion?: PromotionPiece) => {
      if (!currentStep || currentStep.kind !== 'challenge' || !currentStep.solution) return;
      const expectedUci = currentStep.solution[solutionIdx];
      if (!expectedUci) return;

      // Detect promotion
      if (!promotion) {
        const promoProbe = applyMoveToFen(currentFen, orig, dest, 'q');
        if (promoProbe && !applyMoveToFen(currentFen, orig, dest)) {
          setPendingPromo({ orig, dest, color: colorFromFen(currentFen) });
          return;
        }
      }

      const check = validateLessonMove(
        currentFen,
        expectedUci,
        orig,
        dest,
        promotion,
        solutionIdx === 0 ? currentStep.acceptedFirstMoves : undefined
      );

      if (!check.resultingFen) {
        setBoardSyncNonce((n) => n + 1);
        return;
      }

      if (!check.correct) {
        void audioEngine.play('LowTime');
        setFeedback('wrong');
        setMistakes((m) => m + 1);
        setBoardSyncNonce((n) => n + 1);
        return;
      }

      // Correct move!
      setCurrentFen(check.resultingFen);
      setLastMove([orig, dest]);
      setStepBadge({
        square: dest,
        classification: check.isCheckmate ? 'brilliant' : 'best',
      });
      setHintTier(0);
      audioEngine.playMove({
        isCapture: Boolean(check.isCapture),
        isCheck: Boolean(check.isCheck),
        isCheckmate: Boolean(check.isCheckmate),
        isCastle: Boolean(check.isCastle),
        isPromotion: Boolean(promotion) || Boolean(check.san?.includes('=')),
      });

      const nextIdx = solutionIdx + 1;
      const done = Boolean(check.isAlternateMate) || nextIdx >= currentStep.solution.length;

      if (done) {
        setSolutionIdx(currentStep.solution.length);
        setFeedback('solved');
        void audioEngine.play('Confirmation');
        if (!voiceMuted && prefs.ttsEnabled && prefs.ttsAutoRead && onSpeakText && currentStep.successText) {
          onSpeakText(currentStep.successText);
        }
        return;
      }

      // Opponent auto-reply
      setFeedback('replying');
      const replyUci = currentStep.solution[nextIdx]!;
      timerRef.current = window.setTimeout(() => {
        const rFrom = replyUci.slice(0, 2);
        const rTo = replyUci.slice(2, 4);
        const rPromo = replyUci[4] as PromotionPiece | undefined;
        const replyRes = applyMoveToFen(check.resultingFen!, rFrom, rTo, rPromo);
        if (replyRes) {
          setCurrentFen(replyRes.fen);
          setLastMove([rFrom, rTo]);
          setStepBadge(undefined);
          setSolutionIdx(nextIdx + 1);
          setFeedback('idle');
          audioEngine.playMove({
            isCapture: replyRes.isCapture,
            isCheck: replyRes.isCheck,
            isCheckmate: replyRes.isCheckmate,
            isCastle: replyRes.san.startsWith('O-O'),
            isPromotion: Boolean(rPromo) || replyRes.san.includes('='),
          });
        } else {
          // Never leave the board permanently locked on 'replying' if a reply UCI fails.
          setFeedback('solved');
        }
      }, 340);
    },
    [currentStep, solutionIdx, currentFen, prefs.ttsEnabled, prefs.ttsAutoRead, onSpeakText, voiceMuted]
  );

  // Derived stats for the Course Hub
  const completedCount = useMemo(
    () => LESSON_CATALOG.filter((l) => progress[l.id]?.completed).length,
    [progress]
  );
  const totalStarsEarned = useMemo(
    () => LESSON_CATALOG.reduce((sum, l) => sum + (progress[l.id]?.stars ?? 0), 0),
    [progress]
  );
  const maxStars = LESSON_CATALOG.length * 3;
  const overallPct = Math.round((completedCount / Math.max(1, LESSON_CATALOG.length)) * 100);
  const nextRecommendedLesson = useMemo(
    () => LESSON_CATALOG.find((l) => !progress[l.id]?.completed) ?? LESSON_CATALOG[0]!,
    [progress]
  );

  const nextLessonAfterActive = useMemo(() => {
    if (!activeLesson) return null;
    const idx = LESSON_CATALOG.findIndex((l) => l.id === activeLesson.id);
    return idx >= 0 && idx + 1 < LESSON_CATALOG.length ? LESSON_CATALOG[idx + 1]! : null;
  }, [activeLesson]);

  // Keep all hooks unconditionally above the hub/player branch return
  const isChallenge = currentStep?.kind === 'challenge';
  const stepSolved = feedback === 'solved' || feedback === 'revealed';
  const boardInteractive =
    !lessonComplete &&
    Boolean(isChallenge) &&
    (feedback === 'idle' || feedback === 'wrong');

  const dests = useMemo(() => (currentFen ? getLegalDests(currentFen) : new Map()), [currentFen]);
  const turnColor: Color = currentFen
    ? colorFromFen(currentFen)
    : (activeLesson?.orientation ?? 'white');

  const boardArrows = useMemo<BoardArrow[]>(() => {
    if (!currentStep) return [];
    const out: BoardArrow[] = [];
    if (currentStep.arrows && (currentStep.kind === 'explain' || feedback === 'idle')) {
      for (const a of currentStep.arrows) {
        const brush = a.brush === 'alt' ? 'whatif' : a.brush === 'warn' ? 'threat' : 'best';
        out.push({
          orig: a.orig,
          dest: a.dest,
          brush,
        });
      }
    }
    if (
      currentStep.kind === 'challenge' &&
      hintTier >= 2 &&
      !stepSolved &&
      currentStep.solution?.[solutionIdx]
    ) {
      const uci = currentStep.solution[solutionIdx]!;
      out.push({ orig: uci.slice(0, 2), dest: uci.slice(2, 4), brush: 'best' });
    }
    return out;
  }, [currentStep, feedback, hintTier, stepSolved, solutionIdx]);

  // ── 1. COURSE HUB VIEW ───────────────────────────────────────────────────
  if (!activeLesson) {
    const visibleTracks =
      activeTrackFilter === 'all'
        ? LESSON_TRACKS
        : LESSON_TRACKS.filter((t) => t.id === activeTrackFilter);

    return (
      <div className="pb-view-enter mx-auto w-full max-w-[960px] px-4 pb-[calc(5.5rem+var(--pb-safe-bottom,env(safe-area-inset-bottom)))] pt-3 sm:px-8 sm:py-8 md:pb-10">
        {/* Header */}
        <div className="hidden flex-wrap items-start justify-between gap-4 md:flex">
          <div className="flex items-start gap-3.5">
            <span className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-[#34312d] sm:flex">
              <LearnIcon size={28} />
            </span>
            <div>
              <h1 className="text-[24px] font-extrabold tracking-[-0.025em] text-ink sm:text-[26px]">
                Interactive Lessons
              </h1>
              <p className="mt-1 max-w-[60ch] text-[13px] leading-relaxed text-ink-muted">
                Step-by-step guided coaching with interactive board challenges — from your very first checkmate to classic grandmaster motifs, 100% free.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open settings"
            className="pb-btn-secondary hidden h-9 w-9 items-center justify-center rounded-[8px] text-ink-muted hover:text-ink sm:inline-flex"
          >
            <SettingsIcon size={18} />
          </button>
        </div>

        {/* Hero Progress + Continue CTA Card */}
        <div className="pb-card mt-1 rounded-[16px] p-3.5 sm:mt-5 sm:p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 flex-1 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#2a3821] px-2.5 py-1 text-[11px] font-extrabold text-[#d9f0ba]">
                  <GraduationCap size={13} />
                  <span>
                    {completedCount} / {LESSON_CATALOG.length} Completed
                  </span>
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.07] px-2.5 py-1 font-mono text-[11px] font-extrabold tabular-nums text-[#f2c230]">
                  <Star size={12} fill="#f2c230" />
                  <span>
                    {totalStarsEarned} / {maxStars}
                  </span>
                </span>
              </div>

              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.07em] text-ink-dim">
                  {completedCount === 0
                    ? 'Start Your Journey'
                    : completedCount < LESSON_CATALOG.length
                      ? 'Up Next in Your Guide'
                      : 'All Lessons Completed!'}
                </div>
                <div className="mt-0.5 line-clamp-2 text-[15px] font-extrabold leading-snug text-ink sm:text-[17px]">
                  {nextRecommendedLesson.title}
                </div>
                <p className="mt-0.5 hidden text-[12.5px] text-ink-muted sm:block">
                  {nextRecommendedLesson.subtitle}
                </p>
              </div>

              <div className="flex items-center gap-3">
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#181715]">
                  <div
                    className="pb-progress-fill h-full w-full rounded-full bg-[#7fbf45]"
                    style={{ transform: `scaleX(${overallPct / 100})` }}
                  />
                </div>
                <span className="font-mono text-[11.5px] font-extrabold tabular-nums text-[#a9d874]">
                  {overallPct}%
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => startLesson(nextRecommendedLesson)}
              className="pb-btn-primary inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-[10px] px-5 py-3 text-[15px] font-black sm:min-w-[190px]"
            >
              <Play size={17} fill="currentColor" />
              <span>{completedCount === 0 ? 'Start Lesson 1' : 'Continue'}</span>
            </button>
          </div>
        </div>

        {/* Segmented Hub Switcher: Curated Guide vs Live Lichess API Library */}
        <div className="mt-5 flex w-full rounded-[11px] border border-white/8 bg-[#1b1a18] p-1 sm:inline-flex sm:w-auto" role="tablist" aria-label="Lesson source">
          <button
            type="button"
            role="tab"
            aria-selected={hubTab === 'guide'}
            onClick={() => setHubTab('guide')}
            className={`pb-press inline-flex min-h-[44px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-[8px] px-2 text-[12px] font-extrabold transition-colors sm:flex-none sm:gap-2 sm:px-4 sm:text-[12.5px] ${
              hubTab === 'guide' ? 'bg-[#364429] text-[#d9f0ba]' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <BookOpen size={14} className="shrink-0" />
            <span className="truncate"><span className="hidden sm:inline">Curated </span>Guide ({LESSON_CATALOG.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={hubTab === 'library'}
            onClick={() => setHubTab('library')}
            className={`pb-press inline-flex min-h-[44px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-[8px] px-2 text-[12px] font-extrabold transition-colors sm:flex-none sm:gap-2 sm:px-4 sm:text-[12.5px] ${
              hubTab === 'library' ? 'bg-[#364429] text-[#d9f0ba]' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Database size={14} className="shrink-0" />
            <span className="truncate"><span className="hidden sm:inline">Topic </span>Library ({liveTopics.length})</span>
          </button>
        </div>

        {hubTab === 'guide' ? (
          <>
            {/* Track Filter Pills */}
            <div className="-mx-4 mt-4 flex flex-nowrap gap-2 overflow-x-auto px-4 pb-1 scroll-px-4 [-ms-overflow-style:none] [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0 [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Lesson tracks">
              <button
                type="button"
                role="tab"
                aria-selected={activeTrackFilter === 'all'}
                onClick={() => setActiveTrackFilter('all')}
                className={`pb-press inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-full px-3.5 py-1.5 text-[12px] font-extrabold transition-colors sm:min-h-0 ${
                  activeTrackFilter === 'all'
                    ? 'bg-[#364429] text-[#d9f0ba] ring-1 ring-[#7fbf45]/50'
                    : 'bg-[#252421] text-ink-muted hover:text-ink'
                }`}
              >
                All Tracks ({LESSON_CATALOG.length})
              </button>
              {LESSON_TRACKS.map((track) => {
                const lessonsInTrack = LESSON_CATALOG.filter((l) => l.track === track.id);
                const doneInTrack = lessonsInTrack.filter((l) => progress[l.id]?.completed).length;
                const active = activeTrackFilter === track.id;
                return (
                  <button
                    key={track.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTrackFilter(track.id)}
                    className={`pb-press inline-flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[12px] font-extrabold transition-colors sm:min-h-0 ${
                      active
                        ? 'bg-[#364429] text-[#d9f0ba] ring-1 ring-[#7fbf45]/50'
                        : 'bg-[#252421] text-ink-muted hover:text-ink'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: track.accent }}
                    />
                    <span>{track.label}</span>
                    <span className="font-mono text-[11px] opacity-75">
                      {doneInTrack}/{lessonsInTrack.length}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Track Sections */}
            <div className="mt-6 space-y-6">
          {visibleTracks.map((track) => {
            const lessonsInTrack = LESSON_CATALOG.filter((l) => l.track === track.id).sort(
              (a, b) => a.order - b.order
            );
            const doneInTrack = lessonsInTrack.filter((l) => progress[l.id]?.completed).length;

            return (
              <section key={track.id} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: track.accent }}
                    />
                    <h2 className="text-[16px] font-extrabold text-ink">{track.label}</h2>
                    <span className="rounded-[5px] bg-white/[0.06] px-2 py-0.5 font-mono text-[11px] font-bold text-ink-muted">
                      {track.ratingRange} Elo
                    </span>
                  </div>
                  <span className="font-mono text-[11.5px] font-bold text-ink-dim">
                    {doneInTrack} / {lessonsInTrack.length} done
                  </span>
                </div>
                <p className="text-[12.5px] text-ink-muted">{track.subtitle}</p>

                <div className="grid gap-3 sm:grid-cols-2">
                  {lessonsInTrack.map((lesson) => {
                    const rec = progress[lesson.id];
                    const challengeCount = lesson.steps.filter((s) => s.kind === 'challenge').length;
                    const isNext = nextRecommendedLesson.id === lesson.id;

                    return (
                      <button
                        key={lesson.id}
                        type="button"
                        onClick={() => startLesson(lesson)}
                        className={`pb-card-lift group flex flex-col justify-between rounded-[14px] border p-4 text-left ${
                          rec?.completed
                            ? 'border-[#7fbf45]/30 bg-[#252c21] hover:border-[#7fbf45]/55'
                            : isNext
                              ? 'border-white/18 bg-[#2c2a26] hover:border-[#7fbf45]/60'
                              : 'border-white/8 bg-[#252421] hover:border-white/20 hover:bg-[#2a2825]'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className="inline-flex items-center gap-1 rounded-[5px] px-2 py-0.5 font-mono text-[11px] font-extrabold text-[#161513]"
                              style={{ backgroundColor: track.accent }}
                            >
                              Lesson {lesson.order}
                            </span>
                            {rec?.completed ? (
                              <span className="inline-flex items-center gap-0.5">
                                {[1, 2, 3].map((s) => (
                                  <Star
                                    key={s}
                                    size={13}
                                    fill={s <= rec.stars ? '#f2c230' : 'transparent'}
                                    className={s <= rec.stars ? 'text-[#f2c230]' : 'text-white/35'}
                                  />
                                ))}
                              </span>
                            ) : null}
                          </div>

                          <h3 className="mt-2.5 text-[15px] font-extrabold leading-snug text-ink group-hover:text-white">
                            {lesson.title}
                          </h3>
                          <p className="mt-1 text-[12px] leading-relaxed text-ink-muted">
                            {lesson.subtitle}
                          </p>
                        </div>

                        <div className="mt-3.5 flex items-center justify-between border-t border-white/[0.06] pt-2.5 text-[11px] font-bold text-ink-dim">
                          <div className="flex items-center gap-3">
                            <span className="inline-flex items-center gap-1">
                              <BookOpen size={12} />
                              {challengeCount} {challengeCount === 1 ? 'challenge' : 'challenges'}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Clock size={12} />~{lesson.durationMin} min
                            </span>
                          </div>
                          <span className="inline-flex items-center gap-1 font-extrabold text-[#a9d874] transition-transform group-hover:translate-x-0.5">
                            <span>{rec?.completed ? 'Replay' : 'Start'}</span>
                            <ArrowRight size={13} />
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
          </>
        ) : (
          <div className="mt-4 space-y-4">
            {liveError && (
              <div className="pb-shake-x rounded-[10px] border border-[#ca3431]/45 bg-[#3d2120] px-3.5 py-2.5 text-[12px] font-semibold text-[#f7c0bd]">
                {liveError}
              </div>
            )}

            {/* Category filter pills */}
            <div className="-mx-4 flex flex-nowrap gap-2 overflow-x-auto px-4 pb-1 scroll-px-4 [-ms-overflow-style:none] [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0 [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Live lesson categories">
              <button
                type="button"
                role="tab"
                aria-selected={liveCategoryFilter === 'all'}
                onClick={() => setLiveCategoryFilter('all')}
                className={`pb-press inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-full px-3.5 py-1.5 text-[12px] font-extrabold transition-colors sm:min-h-0 ${
                  liveCategoryFilter === 'all'
                    ? 'bg-[#364429] text-[#d9f0ba] ring-1 ring-[#7fbf45]/50'
                    : 'bg-[#252421] text-ink-muted hover:text-ink'
                }`}
              >
                All ({liveTopics.length})
              </button>
              {LIVE_LESSON_CATEGORIES.map((cat) => {
                const count = liveTopics.filter((t) => t.category === cat.id).length;
                const active = liveCategoryFilter === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setLiveCategoryFilter(cat.id)}
                    className={`pb-press inline-flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[12px] font-extrabold transition-colors sm:min-h-0 ${
                      active
                        ? 'bg-[#364429] text-[#d9f0ba] ring-1 ring-[#7fbf45]/50'
                        : 'bg-[#252421] text-ink-muted hover:text-ink'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: cat.accent }}
                    />
                    <span>{cat.label}</span>
                    <span className="font-mono text-[11px] opacity-75">{count}</span>
                  </button>
                );
              })}
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {liveTopics
                .filter((t) => liveCategoryFilter === 'all' || t.category === liveCategoryFilter)
                .map((topic) => {
                  const rec = progress[`live-${topic.id}`];
                  const loading = loadingTopicId === topic.id;
                  return (
                    <button
                      key={topic.id}
                      type="button"
                      disabled={loadingTopicId !== null}
                      onClick={() => void launchLiveTopic(topic)}
                      className={`pb-card-lift group flex flex-col justify-between rounded-[14px] border p-4 text-left disabled:opacity-65 ${
                        rec?.completed
                          ? 'border-[#7fbf45]/30 bg-[#252c21] hover:border-[#7fbf45]/55'
                          : 'border-white/8 bg-[#252421] hover:border-white/20 hover:bg-[#2a2825]'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className="inline-flex items-center gap-1 rounded-[5px] px-2 py-0.5 font-mono text-[11px] font-extrabold uppercase text-[#161513]"
                            style={{ backgroundColor: topic.accent }}
                          >
                            {topic.sourceLabel}
                          </span>
                          {rec?.completed && (
                            <span className="inline-flex items-center gap-0.5">
                              {[1, 2, 3].map((s) => (
                                <Star
                                  key={s}
                                  size={12}
                                  fill={s <= rec.stars ? '#f2c230' : 'transparent'}
                                  className={s <= rec.stars ? 'text-[#f2c230]' : 'text-white/35'}
                                />
                              ))}
                            </span>
                          )}
                        </div>
                        <h3 className="mt-2.5 text-[14.5px] font-extrabold leading-snug text-ink group-hover:text-white">
                          {topic.title}
                        </h3>
                        <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-ink-muted">
                          {topic.description}
                        </p>
                      </div>
                      <div className="mt-3 flex items-center justify-between border-t border-white/[0.06] pt-2.5 text-[11px] font-bold text-ink-dim">
                        <span>{topic.drillLabel}</span>
                        <span className="inline-flex items-center gap-1 font-extrabold text-[#a9d874]">
                          {loading ? (
                            <>
                              <Loader2 size={12} className="animate-spin" />
                              <span>Loading…</span>
                            </>
                          ) : (
                            <span>{rec?.completed ? 'New Set' : 'Start'}</span>
                          )}
                        </span>
                      </div>
                    </button>
                  );
                })}
            </div>
          </div>
        )}
      </div>
    );
  }

  // ── 2. INTERACTIVE LESSON PLAYER VIEW ────────────────────────────────────
  const effectiveOrientation: Color = boardFlipped
    ? activeLesson.orientation === 'white'
      ? 'black'
      : 'white'
    : activeLesson.orientation;

  const boardNode = (
    <div className="relative aspect-square w-full">
      <ChessBoardStage
        fen={currentFen || activeLesson.steps[0]!.fen}
        orientation={effectiveOrientation}
        boardThemeId={prefs.boardThemeId}
        useCustomBoardColors={prefs.useCustomBoardColors}
        customLightHex={prefs.customLightHex}
        customDarkHex={prefs.customDarkHex}
        pieceSetId={prefs.pieceSetId}
        lastMove={lastMove}
        checkColor={false}
        badge={stepBadge}
        arrows={boardArrows}
        arrowHue={prefs.arrowHue}
        arrowOpacity={prefs.arrowOpacity}
        highlightOpacity={prefs.highlightOpacity}
        interactive={boardInteractive}
        movableColor={turnColor}
        dests={boardInteractive ? dests : new Map()}
        onMove={(orig, dest) => applyStudentMove(orig, dest)}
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
          orientation={effectiveOrientation}
          onPick={(piece) => {
            const p = pendingPromo;
            setPendingPromo(null);
            applyStudentMove(p.orig, p.dest, piece);
          }}
          onCancel={() => {
            setPendingPromo(null);
            setBoardSyncNonce((n) => n + 1);
          }}
        />
      )}
    </div>
  );

  const trackMeta = LESSON_TRACKS.find((t) => t.id === activeLesson.track) ?? LESSON_TRACKS[0]!;
  const canContinue = !isChallenge || stepSolved;
  const isFinalStep = stepIdx >= activeLesson.steps.length - 1;

  const coachMessage =
    feedback === 'solved'
      ? currentStep?.successText ?? 'Great move! You solved this challenge.'
      : feedback === 'revealed'
        ? 'Here is the winning continuation. Try replaying this step or continue to the next challenge.'
        : feedback === 'wrong'
          ? currentStep?.wrongText ?? 'Not quite — look closely at the key targets and try again.'
          : feedback === 'replying'
            ? 'Good move! Keep going…'
            : currentStep?.coachText ?? '';

  const completionCard = (
    <div className="pb-status-pop space-y-4 rounded-[14px] border border-[#7fbf45]/35 bg-[#22281e] p-4 text-center">
      <div className="flex flex-col items-center">
        <TrophyEmblemIcon size={44} className="pb-emblem-pop" />
        <h2 className="mt-2 text-[20px] font-black tracking-[-0.02em] text-white">
          Lesson Complete!
        </h2>
        <p className="mt-0.5 text-[12.5px] font-semibold text-ink-muted">
          {activeLesson.title}
        </p>
        <div className="mt-2.5 flex items-center justify-center gap-1.5">
          {[1, 2, 3].map((s) => (
            <Star
              key={s}
              size={24}
              fill={s <= earnedStars ? '#f2c230' : 'transparent'}
              style={{ animationDelay: `${s * 90}ms` }}
              className={
                s <= earnedStars
                  ? 'pb-star-pop text-[#f2c230]'
                  : 'text-white/15'
              }
            />
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-[9px] bg-black/25 px-3 py-2">
          <div className="text-[11px] font-bold uppercase text-ink-dim">Mistakes</div>
          <div className="font-mono text-[16px] font-black tabular-nums text-ink">{mistakes}</div>
        </div>
        <div className="rounded-[9px] bg-black/25 px-3 py-2">
          <div className="text-[11px] font-bold uppercase text-ink-dim">Hints</div>
          <div className="font-mono text-[16px] font-black tabular-nums text-ink">{hintsUsed}</div>
        </div>
      </div>

      <div className="rounded-[10px] bg-black/20 p-3 text-left">
        <div className="mb-1.5 text-[11px] font-extrabold uppercase tracking-[0.07em] text-[#a9d874]">
          Key Takeaways
        </div>
        <ul className="space-y-1.5 text-[12px] leading-snug text-ink-muted">
          {activeLesson.takeaways.map((tip, i) => (
            <li key={i} className="flex items-start gap-2">
              <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-[#7fbf45]" />
              <span>{tip}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-2 pt-1">
        {activeLiveTopic ? (
          <button
            type="button"
            disabled={loadingTopicId !== null}
            onClick={() => void launchLiveTopic(activeLiveTopic)}
            className="pb-btn-primary flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[10px] px-4 py-2.5 text-center text-[15px] font-black leading-snug disabled:opacity-60"
          >
            {loadingTopicId === activeLiveTopic.id && <Loader2 size={16} className="animate-spin" />}
            <span>New Live Set</span>
          </button>
        ) : (
          nextLessonAfterActive && (
            <button
              type="button"
              onClick={() => startLesson(nextLessonAfterActive)}
              className="pb-btn-primary flex min-h-[48px] w-full items-center justify-center rounded-[10px] px-4 py-2.5 text-center text-[15px] font-black leading-snug"
            >
              Next: {nextLessonAfterActive.title}
            </button>
          )
        )}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => startLesson(activeLesson, activeLiveTopic)}
            className="pb-btn-secondary inline-flex h-10 items-center justify-center gap-1.5 rounded-[9px] text-[13px] font-bold"
          >
            <RotateCcw size={14} />
            <span>Replay</span>
          </button>
          <button
            type="button"
            onClick={exitLesson}
            className="pb-btn-secondary inline-flex h-10 items-center justify-center gap-1.5 rounded-[9px] text-[13px] font-bold"
          >
            <BookOpen size={14} />
            <span>All Lessons</span>
          </button>
        </div>
      </div>
    </div>
  );

  const renderCoachCard = (compact = false) =>
    currentStep && (
      <div
        key={`${activeLesson.id}-${stepIdx}-${feedback}`}
        className={`${
          feedback === 'wrong'
            ? 'pb-shake-x'
            : feedback === 'solved'
              ? 'pb-status-pop'
              : 'pb-fade-slide-in'
        } flex items-start ${compact ? 'gap-2.5' : 'gap-3'}`}
      >
        <CoachAvatar
          gender={coachGender}
          size={compact ? 44 : 68}
          className="shrink-0 pt-0.5"
        />
        <div
          className={`relative min-w-0 flex-1 rounded-[13px] shadow-sm ${
            compact ? 'px-3 py-2.5' : 'px-3.5 py-3'
          } ${
            feedback === 'solved'
              ? `bg-[#e6f3d8] text-[#1d310b]${compact ? ' border border-[#cfe4bb]' : ''}`
              : feedback === 'wrong'
                ? `bg-[#fce8e7] text-[#5e1414]${compact ? ' border border-[#efc9c7]' : ''}`
                : compact
                  ? 'border border-[#d5cfc4] bg-[#e7e3da] text-[#1c1b19]'
                  : 'bg-white text-[#1f1e1c]'
          }`}
        >
          <span
            aria-hidden="true"
            className={`absolute -left-[6px] rotate-45 rounded-[2px] ${
              compact ? 'top-4 h-3 w-3 border-b border-l' : 'top-6 h-3.5 w-3.5'
            } ${
              feedback === 'solved'
                ? 'border-[#cfe4bb] bg-[#e6f3d8]'
                : feedback === 'wrong'
                  ? 'border-[#efc9c7] bg-[#fce8e7]'
                  : compact
                    ? 'border-[#d5cfc4] bg-[#e7e3da]'
                    : 'bg-white'
            }`}
          />
          <div className={compact ? 'pb-scroll max-h-[168px] overflow-y-auto pr-0.5' : ''}>
            <div className="relative mb-1 flex flex-wrap items-center gap-1.5">
              <span
                className={`rounded-[4px] px-1.5 py-[2px] font-mono text-[11px] font-extrabold uppercase tracking-[0.06em] ${
                  currentStep.kind === 'challenge'
                    ? feedback === 'solved'
                      ? 'bg-[#365314] text-white'
                      : 'bg-[#1f1e1c] text-white'
                    : 'bg-[#e8e5de] text-[#3a3833]'
                }`}
              >
                {currentStep.kind === 'challenge'
                  ? feedback === 'solved'
                    ? 'Solved!'
                    : 'Challenge'
                  : 'Explanation'}
              </span>
              <span
                className={
                  compact
                    ? 'font-mono text-[10.5px] font-bold text-[#3a3833]/85 max-[359px]:hidden'
                    : 'hidden font-mono text-[11px] font-bold text-black/55 md:inline-flex'
                }
              >
                Step {stepIdx + 1} of {activeLesson.steps.length}
              </span>
            </div>

            <h3
              className={`relative font-extrabold leading-snug tracking-[-0.015em] ${
                compact ? 'text-[13.5px]' : 'text-[14.5px]'
              }`}
            >
              {currentStep.title}
            </h3>
            <p
              className={`relative mt-1 opacity-90 ${
                compact ? 'text-[12.5px] leading-[1.38]' : 'text-[13px] leading-[1.45]'
              }`}
            >
              {coachMessage}
            </p>

            {hintTier >= 1 && currentStep.hint && !stepSolved && (
              <div className="pb-chip-pop relative mt-2 flex items-start gap-2 rounded-[8px] bg-[#fff8dc] px-2.5 py-1.5 text-[11.5px] font-semibold text-[#5a4300]">
                <Lightbulb size={13} className="mt-0.5 shrink-0 text-[#c98b00]" />
                <span>
                  {currentStep.hint}
                  {hintTier === 1 ? ' (Tap Hint again for an arrow)' : ''}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    );

  const segmentedProgress = (
    <div className="flex items-center gap-1.5" aria-label={`Lesson progress: step ${stepIdx + 1} of ${activeLesson.steps.length}`}>
      {activeLesson.steps.map((s, i) => {
        const done = lessonComplete || i < stepIdx || (i === stepIdx && stepSolved);
        const current = !lessonComplete && i === stepIdx;
        return (
          <button
            key={s.id}
            type="button"
            onClick={() => {
              setLessonComplete(false);
              loadStep(activeLesson, i, false);
            }}
            title={`Step ${i + 1}: ${s.title}`}
            aria-label={`Step ${i + 1} of ${activeLesson.steps.length}: ${s.title}`}
            className="group relative h-2 flex-1 overflow-hidden rounded-full bg-white/10"
          >
            <span
              className="pb-progress-fill block h-full w-full rounded-full"
              style={{
                transform: `scaleX(${done ? 1 : current ? 0.5 : 0})`,
                backgroundColor: done ? '#7fbf45' : trackMeta.accent,
              }}
            />
          </button>
        );
      })}
    </div>
  );

  return (
    <>
      {/* ── Desktop / Tablet (≥768px) ── */}
      <DesktopBoardShell
        className="hidden md:flex"
        topBar={
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={exitLesson}
              className="inline-flex items-center gap-1.5 text-[13px] font-bold text-ink-muted transition-colors hover:text-ink"
            >
              <ArrowLeft size={15} />
              <span>All Lessons</span>
            </button>
            <span
              className="rounded-[5px] px-2 py-0.5 text-[11px] font-extrabold text-[#161513]"
              style={{ backgroundColor: activeLiveTopic ? activeLiveTopic.accent : trackMeta.accent }}
            >
              {activeLiveTopic ? activeLiveTopic.sourceLabel : `${trackMeta.label} · Lesson ${activeLesson.order}`}
            </span>
          </div>
        }
        board={boardNode}
        bottomBar={
          <div className="flex items-center justify-between">
            <span className="truncate text-[14px] font-extrabold text-ink">
              {activeLesson.title}
            </span>
            <span className="shrink-0 font-mono text-[12px] font-bold text-ink-muted">
              {isChallenge && !stepSolved
                ? `${turnColor === 'white' ? 'White' : 'Black'} to move`
                : `${stepIdx + 1}/${activeLesson.steps.length}`}
            </span>
          </div>
        }
        sidebar={
          <>
            <header className="flex h-[56px] shrink-0 items-center justify-between gap-2 border-b border-white/8 px-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <LearnIcon size={26} />
                <div className="min-w-0">
                  <h1 className="truncate text-[14.5px] font-extrabold leading-tight text-ink">
                    {activeLesson.title}
                  </h1>
                  <div className="text-[11px] font-semibold text-ink-dim">{trackMeta.label}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={exitLesson}
                className="pb-btn-secondary inline-flex h-8 shrink-0 items-center gap-1 rounded-[7px] px-2.5 text-[11.5px] font-bold"
              >
                <ArrowLeft size={13} />
                <span>Guide</span>
              </button>
            </header>

            <div className="pb-scroll flex flex-1 flex-col gap-4 overflow-y-auto p-4">
              {segmentedProgress}
              {lessonComplete ? completionCard : renderCoachCard(false)}
            </div>

            {!lessonComplete && (
              <div className="shrink-0 space-y-2 border-t border-white/8 bg-[#22211f] p-4">
                {isChallenge && (
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      disabled={stepSolved}
                      onClick={handleHint}
                      className="pb-btn-secondary inline-flex h-10 items-center justify-center gap-1.5 rounded-[9px] text-[12.5px] font-bold disabled:opacity-40"
                    >
                      <HintIcon size={17} />
                      <span>{hintTier === 0 ? 'Hint' : 'Arrow'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={stepSolved}
                      onClick={handleShowSolution}
                      className="pb-btn-secondary inline-flex h-10 items-center justify-center gap-1.5 rounded-[9px] text-[12.5px] font-bold disabled:opacity-40"
                    >
                      <Sparkles size={14} />
                      <span>Solution</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => loadStep(activeLesson, stepIdx, false)}
                      className="pb-btn-secondary inline-flex h-10 items-center justify-center gap-1.5 rounded-[9px] text-[12.5px] font-bold"
                    >
                      <RotateCcw size={14} />
                      <span>Reset</span>
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  {stepIdx > 0 && (
                    <button
                      type="button"
                      onClick={handlePrevStep}
                      aria-label="Previous step"
                      className="pb-btn-secondary inline-flex h-[48px] w-12 shrink-0 items-center justify-center rounded-[10px]"
                    >
                      <ArrowLeft size={18} />
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!canContinue}
                    onClick={handleContinue}
                    className="pb-btn-primary inline-flex h-[48px] flex-1 items-center justify-center gap-2 rounded-[10px] px-4 text-[15.5px] font-black disabled:opacity-45"
                  >
                    <span>
                      {!canContinue
                        ? 'Play Your Move on the Board'
                        : isFinalStep
                          ? 'Finish Lesson'
                          : isChallenge
                            ? 'Next Challenge'
                            : 'Continue'}
                    </span>
                    {canContinue && <ArrowRight size={17} />}
                  </button>
                </div>
              </div>
            )}
          </>
        }
      />

      {/* ── Mobile (<768px) Responsive Interactive Lesson Player ── */}
      <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-[#262421] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] md:hidden">
        <div className="shrink-0 space-y-2 border-b border-white/8 px-3 pb-2 pt-[max(0.375rem,var(--pb-safe-top,env(safe-area-inset-top)))]">
          <div className="flex h-[52px] items-center justify-between gap-1">
            <button
              type="button"
              onClick={exitLesson}
              aria-label="Back to lessons"
              className="inline-flex h-11 min-w-11 shrink-0 items-center gap-1 rounded-[8px] px-1 text-[13px] font-bold text-ink-muted transition-colors active:text-ink"
            >
              <ArrowLeft size={18} />
              <span className="hidden min-[400px]:inline">Lessons</span>
            </button>
            <span className="min-w-0 flex-1 truncate text-center text-[13px] font-extrabold text-ink">
              {activeLesson.title}
            </span>
            <div className="flex shrink-0 items-center gap-0.5">
              <span className="pr-1 font-mono text-[10.5px] font-bold tabular-nums text-ink-dim">
                {stepIdx + 1}/{activeLesson.steps.length}
              </span>
              {prefs.ttsEnabled && onSpeakText && (
                <button
                  type="button"
                  onClick={handleToggleVoiceMute}
                  aria-label={voiceMuted ? 'Unmute coach voice' : 'Mute coach voice'}
                  aria-pressed={voiceMuted}
                  title={voiceMuted ? 'Unmute coach voice' : 'Mute coach voice'}
                  className="pb-m3-state inline-flex h-11 w-11 items-center justify-center rounded-full text-ink-muted transition-colors active:text-ink"
                >
                  {voiceMuted ? <VolumeX size={17} /> : <Volume2 size={17} />}
                </button>
              )}
              <button
                type="button"
                onClick={() => setBoardFlipped((v) => !v)}
                aria-label="Flip board"
                aria-pressed={boardFlipped}
                title="Flip board"
                className={`pb-m3-state inline-flex h-11 w-11 items-center justify-center rounded-full transition-colors ${
                  boardFlipped ? 'bg-[#364429] text-[#d9f0ba]' : 'text-ink-muted active:text-ink'
                }`}
              >
                <FlipVertical2 size={17} />
              </button>
            </div>
          </div>
          {segmentedProgress}
        </div>

        <div className="pb-lesson-main flex min-h-0 flex-1 flex-col gap-2 py-2">
          {lessonComplete ? (
            <div className="min-h-0 flex-1 overflow-y-auto pb-scroll px-3">
              {completionCard}
            </div>
          ) : (
            <>
              <div className="pb-lesson-stage-slot flex w-full shrink-0 justify-center">
                <div className="pb-lesson-board pb-play-stage">{boardNode}</div>
              </div>
              <div className="w-full shrink-0 px-3">{renderCoachCard(true)}</div>
            </>
          )}
        </div>

        {!lessonComplete && (
          <div className="grid h-[calc(62px+var(--pb-safe-bottom,env(safe-area-inset-bottom)))] shrink-0 grid-cols-[repeat(4,minmax(44px,1fr))_1.8fr] items-center gap-1 border-t border-white/8 bg-[#1f1e1c] px-2 pb-[calc(4px+var(--pb-safe-bottom,env(safe-area-inset-bottom)))]">
            <button
              type="button"
              disabled={stepIdx <= 0}
              onClick={handlePrevStep}
              aria-label="Previous step"
              className="pb-m3-state flex h-12 min-w-0 flex-col items-center justify-center gap-0.5 whitespace-nowrap rounded-[10px] text-[10.5px] font-semibold text-ink-muted disabled:opacity-35"
            >
              <ArrowLeft size={17} />
              <span>Prev</span>
            </button>
            <button
              type="button"
              onClick={() => loadStep(activeLesson, stepIdx, false)}
              aria-label="Reset step"
              className="pb-m3-state flex h-12 min-w-0 flex-col items-center justify-center gap-0.5 whitespace-nowrap rounded-[10px] text-[10.5px] font-semibold text-ink-muted"
            >
              <RotateCcw size={17} />
              <span>Reset</span>
            </button>
            <button
              type="button"
              disabled={!isChallenge || stepSolved}
              onClick={handleHint}
              className="pb-m3-state flex h-12 min-w-0 flex-col items-center justify-center gap-0.5 whitespace-nowrap rounded-[10px] text-[10.5px] font-semibold text-ink-muted disabled:opacity-35"
            >
              <HintIcon size={18} />
              <span>{hintTier === 0 ? 'Hint' : 'Arrow'}</span>
            </button>
            <button
              type="button"
              disabled={!isChallenge || stepSolved}
              onClick={handleShowSolution}
              className="pb-m3-state flex h-12 min-w-0 flex-col items-center justify-center gap-0.5 whitespace-nowrap rounded-[10px] text-[10.5px] font-semibold text-ink-muted disabled:opacity-35"
            >
              <Check size={17} />
              <span>Solve</span>
            </button>
            <button
              type="button"
              disabled={!canContinue}
              onClick={handleContinue}
              className="pb-btn-primary pb-cta-green flex h-[46px] items-center justify-center gap-1 rounded-[10px] px-2 whitespace-nowrap text-[12px] font-extrabold text-white disabled:opacity-45"
            >
              <span>
                {!canContinue ? 'Make Move' : isFinalStep ? 'Finish' : 'Next'}
              </span>
              {canContinue && <ArrowRight size={15} />}
            </button>
          </div>
        )}
      </div>
    </>
  );
}
