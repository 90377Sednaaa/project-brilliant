'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CLASSIFICATION_META,
  SAMPLE_GAME_PGN,
  applyMoveToFen,
  formatScore,
  getLegalDests,
  parsePgnGame,
  uciLineToSan,
  type AnalyzedMove,
  type Color,
  type EngineLine,
  type EngineScore,
  type GameReviewSummary,
  type ImportedGame,
  type MoveClassification,
  type PromotionPiece,
} from '@project-brilliant/chess-core';
import { Cpu, GitBranch, Loader2, RotateCcw, Search } from 'lucide-react';
import { audioEngine } from '@/lib/audio-engine';
import {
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
import { createTtsController, getKokoroState, resolveCoachGender } from '@/lib/tts-engine';
import { BrilliantLogo } from './BrilliantLogo';
import { ChessBoardStage, type BoardArrow } from './ChessBoardStage';
import { ClassificationBadge } from './ClassificationBadge';
import { CoachCard } from './CoachCard';
import { DesktopBoardShell } from './DesktopBoardShell';
import { EvalBar, HorizontalEvalBar } from './EvalBar';
import { EmptyReviewState } from './EmptyReviewState';
import { EvalGraph } from './EvalGraph';
import { HistoryPage } from './HistoryPage';
import { ImportHub } from './ImportHub';
import { LessonsWorkspace } from './LessonsWorkspace';
import { LocalPlayWorkspace } from './LocalPlayWorkspace';
import { MobileAnalysisView } from './MobileAnalysisView';
import { MobileAppHeader, MobileHeaderAction } from './MobileAppHeader';
import { MobileMorePage, type MoreDestination } from './MobileMorePage';
import { MobileReviewPlayer } from './MobileReviewPlayer';
import { MobileReviewSummary } from './MobileReviewSummary';
import { MobileTabBar, type MobileTabId } from './MobileTabBar';
import { MoveList } from './MoveList';
import { OpeningExplorerWorkspace } from './OpeningExplorerWorkspace';
import { PuzzleWorkspace } from './PuzzleWorkspace';
import {
  CloseIcon,
  FirstIcon,
  FlipBoardIcon,
  GameReviewCtaIcon,
  HistoryIcon,
  ImportIcon,
  LastIcon,
  LearnIcon,
  NextIcon,
  OpeningsIcon,
  PauseGlyphIcon,
  PlayGlyphIcon,
  PlayIcon,
  PrevIcon,
  PuzzleIcon,
  ReviewIcon,
  SettingsIcon,
  ThemesIcon,
} from './NavIcons';
import { PlayerBar } from './PlayerBar';
import { PromotionPicker } from './PromotionPicker';
import { SettingsPanel } from './SettingsPanel';
import { ThemeCustomizer } from './ThemeCustomizer';

type ViewId = 'review' | 'play' | 'puzzles' | 'lessons' | 'openings' | 'more' | 'import' | 'history' | 'themes' | 'settings';

/** Secondary destinations that live behind the bottom-bar "More" tab. */
const MORE_VIEWS: ReadonlySet<ViewId> = new Set<ViewId>(['lessons', 'import', 'history', 'themes', 'settings']);

const STARTING_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

interface PendingPromotion {
  orig: string;
  dest: string;
  color: Color;
}

interface VariationMove {
  fenBefore: string;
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
  isEngineBest?: boolean;
}

interface VariationState {
  basePly: number;
  moves: VariationMove[];
  /** Number of moves currently applied in the variation (1..moves.length). */
  index: number;
}

/** Interval (ms) between animated moves while Game Review is analyzing. */
const REVIEW_ANIM_STEP_MS = 140;
/** Faster catch-up interval once analysis is done and the board is finishing its playthrough. */
const REVIEW_ANIM_FAST_MS = 35;
/** Pause (ms) at the final position before returning to the starting position. */
const REVIEW_ANIM_RESET_PAUSE_MS = 220;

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

  const [retryState, setRetryState] = useState<'idle' | 'active' | 'success' | 'wrong'>('idle');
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
  const [summaryExpanded, setSummaryExpanded] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);

  const currentPlyRef = useRef(currentPly);
  currentPlyRef.current = currentPly;
  const preReviewPlyRef = useRef(0);

  const engineRef = useRef<StockfishWasmEngine | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const liveEngineRef = useRef<StockfishWasmEngine | null>(null);
  const liveAbortRef = useRef<AbortController | null>(null);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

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
      return next;
    });
  }, []);

  // Pre-load the Kokoro model in its worker (from browser cache) when it is the active voice.
  useEffect(() => {
    if (prefs.ttsTier !== 'kokoro' || !getKokoroState().downloaded) return;
    const timer = window.setTimeout(() => {
      ttsRef.current?.kokoro.warmup();
    }, 800);
    return () => window.clearTimeout(timer);
  }, [prefs.ttsTier]);

  // Background pre-fetch the next Game Review line for neural TTS so stepping plays instantaneously.
  useEffect(() => {
    if (!review || !prefs.ttsEnabled || !prefs.ttsAutoRead) return;
    if (prefs.ttsTier !== 'kokoro' && prefs.ttsTier !== 'piper') return;
    const nextMove = review.moves[currentPly];
    if (!nextMove?.coach?.spokenText) return;
    const timer = window.setTimeout(() => {
      ttsRef.current?.prefetch(prefs.ttsTier, nextMove.coach.spokenText, prefs.ttsVoiceId);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [review, currentPly, prefs.ttsAutoRead, prefs.ttsTier, prefs.ttsVoiceId]);

  const speakSeqRef = useRef(0);

  const speakText = useCallback((text: string, force = false) => {
    const ctrl = ttsRef.current;
    if (!ctrl || !text) return;
    if (!force && !prefsRef.current.ttsEnabled) return;
    const seq = ++speakSeqRef.current;
    ctrl.stopAll();
    setIsSpeaking(true);
    setSpeechPhase('generating');
    const adapter = ctrl.getAdapter(prefsRef.current.ttsTier);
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
        onError: () => {
          if (speakSeqRef.current === seq) {
            setIsSpeaking(false);
            setSpeechPhase('idle');
          }
        },
      })
      .catch(() => undefined)
      .finally(() => {
        if (speakSeqRef.current === seq) {
          setIsSpeaking(false);
          setSpeechPhase('idle');
        }
      });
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
      stopSpeak();
      setPendingPromotion(null);
      setView(next);
    },
    [stopSpeak]
  );

  // Push a More destination while remembering which tab (including 'more') to return to.
  const openMorePage = useCallback(
    (target: MoreDestination) => {
      setMoreReturnView((prev) => (MORE_VIEWS.has(view) ? prev : view));
      navigateTo(target);
    },
    [view, navigateTo]
  );

  const handleMoreBack = useCallback(() => {
    navigateTo(moreReturnView);
  }, [moreReturnView, navigateTo]);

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

  const exitVariation = useCallback(() => {
    setVariation(null);
    setVariationEval(null);
    setVariationLine(null);
  }, []);

  const activeFen = useMemo(() => {
    if (retryState === 'active' && currentMove) return currentMove.fenBefore;
    if (currentVarMove) return currentVarMove.fenAfter;
    return currentMove ? currentMove.fenAfter : gameInitialFen;
  }, [retryState, currentMove, currentVarMove, gameInitialFen]);

  const activeDests = useMemo(() => getLegalDests(activeFen), [activeFen]);
  const activeTurnColor: Color = activeFen.split(' ')[1] === 'b' ? 'black' : 'white';

  const currentScore = useMemo<EngineScore>(() => {
    // While exploring a "what-if" variation, follow live Stockfish evaluation for that line.
    if (inVariation) {
      if (currentVarMove?.isCheckmate) {
        return { type: 'mate', value: currentVarMove.color === 'white' ? 1 : -1 };
      }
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
    if (inVariation) return Boolean(variationEval || currentVarMove?.isCheckmate);
    return Boolean(review || reviewing || liveEvalByPly.has(currentPly) || currentMove?.isCheckmate);
  }, [inVariation, variationEval, currentVarMove, review, reviewing, liveEvalByPly, currentPly, currentMove]);

  // Real-time evaluation: whenever the viewed position changes (either in an unreviewed game
  // OR while exploring a "what-if" variation), stream Stockfish lines into the Eval Bar live.
  useEffect(() => {
    if (!game || view !== 'review' || reviewing) {
      setLiveEvalLoading(false);
      return;
    }

    if (inVariation) {
      if (currentVarMove?.isCheckmate) {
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

    // Debounce slightly so rapid arrow-key/tap stepping doesn't thrash the engine worker
    const timer = window.setTimeout(() => {
      if (ctrl.signal.aborted) return;
      void (async () => {
        try {
          if (!liveEngineRef.current) {
            liveEngineRef.current = acquireStockfishWorker();
          }
          const res = await liveEngineRef.current.analyze({
            fen: activeFen,
            depth: 14,
            multiPv: 1,
            signal: ctrl.signal,
            onProgress: (line) => {
              if (ctrl.signal.aborted) return;
              const enriched: EngineLine =
                line.pv.length > 0
                  ? { ...line, pvSan: uciLineToSan(activeFen, line.pv, 6) }
                  : line;
              if (forVariation) {
                setVariationEval(enriched.score);
                setVariationLine(enriched);
              } else {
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
            },
          });
          if (ctrl.signal.aborted) return;
          const top = res.lines[0];
          if (top) {
            const enriched: EngineLine =
              top.pv.length > 0
                ? { ...top, pvSan: uciLineToSan(activeFen, top.pv, 6) }
                : top;
            if (forVariation) {
              setVariationEval(enriched.score);
              setVariationLine(enriched);
            } else {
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
          }
          setLiveEvalLoading(false);
        } catch (err) {
          if (ctrl.signal.aborted) return;
          if (err instanceof Error && err.message.toLowerCase().includes('cancel')) return;
          setLiveEvalLoading(false);
        }
      })();
    }, 110);

    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
    // liveLineByPly intentionally omitted so streaming updates don't cancel the in-flight search
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, view, currentPly, activeFen, reviewing, review, currentMove?.isCheckmate, inVariation, currentVarMove?.isCheckmate]);

  const goToPly = useCallback(
    (ply: number, playAudio = true) => {
      const moves = game?.moves ?? [];
      const clamped = Math.max(0, Math.min(moves.length, ply));
      if (clamped === currentPly && !variation) return;
      setRetryState('idle');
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
      if (prefsRef.current.ttsEnabled && prefsRef.current.ttsAutoRead && review) {
        const a = review.moves.find((m) => m.ply === clamped);
        if (a) speakText(a.coach.spokenText);
      }
    },
    [game, currentPly, variation, exitVariation, review, speakText]
  );

  const stepPrev = useCallback(() => {
    setIsPlayingAuto(false);
    if (variation && variation.index > 0) {
      if (variation.index > 1) {
        const prevIdx = variation.index - 1;
        setVariation({ ...variation, index: prevIdx });
        setVariationEval(null);
        setVariationLine(null);
        const mv = variation.moves[prevIdx - 1];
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
    if (variation && variation.index > 0) {
      if (variation.index < variation.moves.length) {
        const nextIdx = variation.index + 1;
        setVariation({ ...variation, index: nextIdx });
        setVariationEval(null);
        setVariationLine(null);
        const mv = variation.moves[nextIdx - 1];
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

  // Keyboard navigation
  useEffect(() => {
    if (view !== 'review' || !game) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (reviewing) return;
      if (pendingPromotion) {
        if (e.key === 'Escape') {
          e.preventDefault();
          cancelPromotion();
        }
        return;
      }
      if (e.key === ' ') {
        e.preventDefault();
        if (currentPly < game.moves.length) setIsPlayingAuto((p) => !p);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepPrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepNext();
      } else if (e.key === 'Escape' && inVariation) {
        e.preventDefault();
        exitVariation();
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
  }, [view, game, currentPly, goToPly, stepPrev, stepNext, inVariation, exitVariation, pendingPromotion, cancelPromotion, reviewing]);

  // Compact (mobile/tablet) viewport detection — used to switch to the simplified app-style review player.
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1023px)');
    const onChange = () => setIsCompact(mq.matches);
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
    const total = game.moves.length;
    if (animPly < total) {
      const stride = analysisDone ? Math.max(1, Math.ceil((total - animPly) / 8)) : 1;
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
  }, [reviewing, animPly, analysisDone, game]);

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
      const ctrl = new AbortController();
      abortRef.current = ctrl;

      setReviewError(null);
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
        if (!engineRef.current) {
          engineRef.current = acquireStockfishWorker();
        }
        const summary = await runClientGameReview(
          engineRef.current,
          g,
          prefsRef.current.depthPreset,
          (prog) => {
            setProgress(prog);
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
      stopSpeak();
      setIsPlayingAuto(false);
      setRetryState('idle');
      exitVariation();
      setGame(imported);
      setReview(null);
      setLiveEvalByPly(new Map());
      setLiveLineByPly(new Map());
      setCurrentPly(imported.moves.length > 0 ? 1 : 0);
      setOrientation(resolveReviewPerspective(imported));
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
      setGame(rec.game);
      setReview(rec.review ?? null);
      setLiveEvalByPly(new Map());
      setLiveLineByPly(new Map());
      setCurrentPly(rec.game.moves.length > 0 ? 1 : 0);
      setOrientation(resolveReviewPerspective(rec.game));
      setRetryState('idle');
      exitVariation();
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
    if (retryState === 'active' && currentMove && currentAnalyzed) {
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
      const bestPrefix = currentAnalyzed.bestMoveUci?.slice(0, 4);
      if (bestPrefix && `${orig}${dest}` === bestPrefix) {
        setRetryState('success');
        audioEngine.playMove({
          isCapture: res.isCapture,
          isCheck: res.isCheck,
          isCheckmate: res.isCheckmate,
          isCastle: res.san.startsWith('O-O'),
          isPromotion: Boolean(promotion) || res.san.includes('='),
        });
      } else {
        setRetryState('wrong');
        void audioEngine.play('LowTime');
      }
      return;
    }

    // If not in a variation and the move matches the actual next game move, step forward cleanly.
    if (!inVariation) {
      const nextGameMove = game?.moves[currentPly];
      if (nextGameMove && nextGameMove.from === orig && nextGameMove.to === dest) {
        if (!promotion || !nextGameMove.promotion || promotion === nextGameMove.promotion) {
          goToPly(currentPly + 1, true);
          return;
        }
      }
    }

    // Otherwise, allow the user to freely play any legal move as an interactive variation!
    const fenBefore = activeFen;
    const moveColor: Color = fenBefore.split(' ')[1] === 'b' ? 'black' : 'white';
    const res = applyMoveToFen(fenBefore, orig, dest, promotion);
    if (!res && !promotion) {
      const promoProbe = applyMoveToFen(fenBefore, orig, dest, 'q');
      if (promoProbe) {
        setPendingPromotion({ orig, dest, color: moveColor });
        return;
      }
    }
    if (!res) {
      setBoardSyncNonce((n) => n + 1);
      return;
    }

    const playedPrefix = `${orig}${dest}`;
    const expectedBestUci = inVariation
      ? variationLine?.pv[0]
      : analyzedByPly.get(currentPly + 1)?.bestMoveUci ?? liveLineByPly.get(currentPly)?.pv[0];
    const isEngineBest = Boolean(expectedBestUci && expectedBestUci.slice(0, 4) === playedPrefix);

    const nextVarMove: VariationMove = {
      fenBefore,
      fenAfter: res.fen,
      from: orig,
      to: dest,
      san: res.san,
      uci: res.uci,
      color: moveColor,
      isCapture: res.isCapture,
      isCheck: res.isCheck,
      isCheckmate: res.isCheckmate,
      isCastle: res.san.startsWith('O-O'),
      isPromotion: Boolean(promotion) || res.san.includes('='),
      isEngineBest,
    };

    setIsPlayingAuto(false);
    setVariationEval(null);
    setVariationLine(null);
    setVariation((prev) => {
      if (prev && prev.index > 0) {
        const prefix = prev.moves.slice(0, prev.index);
        const moves = [...prefix, nextVarMove];
        return { basePly: prev.basePly, moves, index: moves.length };
      }
      return { basePly: currentPly, moves: [nextVarMove], index: 1 };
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
    if (retryState === 'active') return [];

    if (inVariation) {
      if (!prefs.showBestMoveArrow) return [];
      const topUci = variationLine?.pv[0];
      if (!topUci || topUci.length < 4) return [];
      return [
        {
          orig: topUci.slice(0, 2),
          dest: topUci.slice(2, 4),
          brush: 'best',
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
  }, [retryState, inVariation, variationLine, prefs.showBestMoveArrow, currentAnalyzed, bestHintOn]);

  const lastMovePair: [string, string] | undefined =
    retryState === 'active'
      ? undefined
      : currentVarMove
        ? [currentVarMove.from, currentVarMove.to]
        : currentMove
          ? [currentMove.from, currentMove.to]
          : undefined;

  const badge =
    retryState === 'active'
      ? undefined
      : inVariation
        ? currentVarMove?.isEngineBest
          ? { square: currentVarMove.to, classification: 'best' as const }
          : undefined
        : currentAnalyzed
          ? { square: currentAnalyzed.to, classification: currentAnalyzed.classification }
          : undefined;

  const activeCheckColor: Color | false = currentVarMove
    ? currentVarMove.isCheck || currentVarMove.isCheckmate
      ? currentVarMove.color === 'white'
        ? 'black'
        : 'white'
      : false
    : currentMove?.isCheck || currentMove?.isCheckmate
      ? currentMove.color === 'white'
        ? 'black'
        : 'white'
      : false;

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
  const boardCheckColor: Color | false = reviewing
    ? displayMove?.isCheck || displayMove?.isCheckmate
      ? displayMove.color === 'white'
        ? 'black'
        : 'white'
      : false
    : activeCheckColor;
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
  const matDiff = barMove?.materialDiff ?? 0;
  const capturedByWhite = barMove?.capturedByWhite ?? [];
  const capturedByBlack = barMove?.capturedByBlack ?? [];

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

  const summaryPills = useMemo(() => {
    if (!review) return [];
    const keys: MoveClassification[] = [
      'brilliant',
      'great',
      'best',
      'excellent',
      'inaccuracy',
      'mistake',
      'miss',
      'blunder',
    ];
    return keys
      .map((k) => ({
        key: k,
        count: review.whiteCounts[k] + review.blackCounts[k],
      }))
      .filter((x) => x.count > 0)
      .slice(0, 5);
  }, [review]);

  const navItems: Array<{ id: ViewId; label: string; icon: React.ReactNode }> = [
    { id: 'review', label: 'Review', icon: <ReviewIcon size={30} /> },
    { id: 'play', label: 'Play', icon: <PlayIcon size={32} /> },
    { id: 'puzzles', label: 'Puzzles', icon: <PuzzleIcon size={30} /> },
    { id: 'lessons', label: 'Lessons', icon: <LearnIcon size={30} /> },
    { id: 'openings', label: 'Openings', icon: <OpeningsIcon size={30} /> },
    { id: 'import', label: 'Import', icon: <ImportIcon size={29} /> },
    { id: 'history', label: 'History', icon: <HistoryIcon size={30} /> },
    { id: 'themes', label: 'Themes', icon: <ThemesIcon size={29} /> },
    { id: 'settings', label: 'Settings', icon: <SettingsIcon size={29} /> },
  ];

  // Mobile bottom tab bar: four primary destinations + "More" hub.
  const isMoreView = MORE_VIEWS.has(view);
  const showMobileTabBar = view === 'play' ? !playImmersive : true;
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

  const handleExplain = useCallback(() => {
    if (isSpeaking) {
      stopSpeak();
      return;
    }
    if (!currentAnalyzed) return;
    speakText(`${currentAnalyzed.coach.headline}. ${currentAnalyzed.coach.explanation}`);
  }, [isSpeaking, stopSpeak, currentAnalyzed, speakText]);

  const handleSharePgn = async () => {
    if (!game) return;
    try {
      await navigator.clipboard.writeText(game.pgn);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2000);
    } catch {
      // Clipboard unavailable — ignore quietly.
    }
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
    ? progress.phase === 'refining'
      ? 'Checking key tactics…'
      : `Analyzing ${Math.min(progress.totalPositions, progress.completedPositions)} / ${progress.totalPositions} positions`
    : 'Analyzing your game…';

  const depthShown =
    review?.targetDepth ??
    (prefs.depthPreset === 'fast' ? 14 : prefs.depthPreset === 'deep' ? 22 : 18);

  const panelSubtitle = reviewing
    ? 'Stockfish 19 Lite · analyzing…'
    : `Stockfish 19 Lite · Depth ${depthShown}`;

  const coachGender = resolveCoachGender(prefs);
  const canGoFirst = !reviewing && (inVariation || currentPly > 0);
  const canGoPrev = !reviewing && (inVariation || currentPly > 0);
  const canGoNext = !reviewing && (inVariation ? variation.index < variation.moves.length : currentPly < gameMoves.length);
  const canGoLast = !reviewing && (inVariation || currentPly < gameMoves.length);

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
        arrows={reviewing ? [] : arrows}
        arrowHue={prefs.arrowHue}
        arrowOpacity={prefs.arrowOpacity}
        highlightOpacity={prefs.highlightOpacity}
        interactive={Boolean(game) && !reviewing}
        movableColor={retryState === 'active' ? currentMove?.color : boardTurnColor}
        dests={activeDests}
        onMove={(orig, dest) => handleBoardMove(orig, dest)}
        syncKey={boardSyncNonce}
      />
      {inVariation && isCompact && (
        <div className="pb-status-pop pointer-events-auto absolute left-1/2 top-2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full border border-[#7fbf45]/45 bg-[#1f1e1c]/95 px-3 py-1.5 text-[11.5px] font-bold text-ink shadow-[0_6px_18px_rgba(0,0,0,0.45)]">
          <GitBranch size={13} className="shrink-0 text-[#a9d874]" />
          <span className="max-w-[150px] truncate font-mono">
            {variation.moves
              .slice(0, variation.index)
              .map((m) => m.san)
              .join(' ')}
          </span>
          <button
            type="button"
            onClick={exitVariation}
            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#364429] px-2 py-0.5 text-[10.5px] font-extrabold text-[#d9f0ba] hover:bg-[#445634]"
          >
            <RotateCcw size={10} />
            <span>Back</span>
          </button>
        </div>
      )}
      {pendingPromotion && (
        <PromotionPicker
          color={pendingPromotion.color}
          pieceSetId={prefs.pieceSetId}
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

  return (
    <div
      className={`flex flex-col md:flex-row bg-transparent text-ink ${
        view === 'play'
          ? 'h-[100dvh] overflow-hidden md:h-auto md:min-h-dvh md:overflow-visible'
          : isCompact
            ? 'h-[100dvh] overflow-hidden'
            : 'min-h-dvh'
      }`}
    >
      {/* Desktop Left Navigation Rail (Chess.com-style primary top, utilities bottom) */}
      <aside className="hidden md:sticky md:top-0 md:flex md:h-dvh md:w-[78px] md:shrink-0 md:self-start xl:w-[228px] flex-col overflow-y-auto border-r border-white/8 bg-[#22211f] px-2 py-4 xl:px-3">
        <button
          type="button"
          onClick={() => navigateTo('review')}
          aria-label="Project Brilliant home"
          className="mb-5 flex items-center justify-center rounded-[12px] px-0.5 py-1.5 text-left transition-colors hover:bg-white/[0.045] xl:justify-start xl:px-1.5"
        >
          <span className="xl:hidden">
            <BrilliantLogo size={46} compact />
          </span>
          <span className="hidden xl:inline-flex">
            <BrilliantLogo size={40} />
          </span>
        </button>

        <nav aria-label="Primary navigation" className="flex flex-1 flex-col justify-between gap-4">
          <div className="space-y-1.5">
            {navItems.slice(0, 7).map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  title={item.label}
                  aria-current={active ? 'page' : undefined}
                  className={`pb-press group relative flex w-full items-center justify-center gap-3 rounded-[9px] px-2 py-2.5 text-[15.5px] font-bold transition-colors xl:justify-start xl:px-3 ${
                    active
                      ? 'bg-[#37342f] text-ink ring-1 ring-white/10'
                      : 'text-ink-muted hover:bg-[#2c2a27] hover:text-ink'
                  }`}
                >
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center ${active ? '' : 'opacity-85 group-hover:opacity-100'}`}>
                    {item.icon}
                  </span>
                  <span className="hidden tracking-[-0.01em] xl:inline">{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="space-y-1.5 border-t border-white/8 pt-3">
            {navItems.slice(7).map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  title={item.label}
                  aria-current={active ? 'page' : undefined}
                  className={`pb-press group relative flex w-full items-center justify-center gap-3 rounded-[9px] px-2 py-2.5 text-[15.5px] font-bold transition-colors xl:justify-start xl:px-3 ${
                    active
                      ? 'bg-[#37342f] text-ink ring-1 ring-white/10'
                      : 'text-ink-muted hover:bg-[#2c2a27] hover:text-ink'
                  }`}
                >
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center ${active ? '' : 'opacity-85 group-hover:opacity-100'}`}>
                    {item.icon}
                  </span>
                  <span className="hidden tracking-[-0.01em] xl:inline">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </aside>

      {/* Mobile App Bar — brand + left-aligned title on tabs, back chevron on pushed pages */}
      {(view !== 'play' || !playImmersive) && (
        <MobileAppHeader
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
                  <MobileHeaderAction label="Switch to Analysis" onClick={() => setMobileSubMode('analysis')}>
                    <Search size={20} strokeWidth={2.3} />
                  </MobileHeaderAction>
                  <MobileHeaderAction label="Open settings" onClick={() => openMorePage('settings')}>
                    <SettingsIcon size={21} />
                  </MobileHeaderAction>
                </>
              ) : (
                <>
                  <MobileHeaderAction
                    label={`Stockfish depth ${depthShown}`}
                    onClick={() => openMorePage('settings')}
                  >
                    <span className="relative flex items-center justify-center">
                      <Cpu size={21} strokeWidth={1.75} className="opacity-75" aria-hidden="true" />
                      <span className="absolute rounded-[3px] bg-[#22211f] px-[2px] font-mono text-[9.5px] font-black leading-none text-ink tabular-nums">
                        {depthShown}
                      </span>
                    </span>
                  </MobileHeaderAction>
                  <MobileHeaderAction label="Open settings" onClick={() => openMorePage('settings')}>
                    <SettingsIcon size={21} />
                  </MobileHeaderAction>
                </>
              )
            ) : view === 'play' ? (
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
          (view === 'review' || view === 'puzzles' || view === 'openings') && isCompact
            ? 'flex min-h-0 flex-col overflow-hidden pb-0'
            : view === 'play'
              ? 'flex min-h-0 flex-col overflow-hidden pb-0 md:block md:overflow-visible'
              : isCompact
                ? 'min-h-0 overflow-y-auto overscroll-contain pb-5'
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
                  hideTitle
                />
              ) : (
                <div className="p-4 text-[13px] text-ink-muted">No review available yet.</div>
              )
            }
            canGoFirst={canGoFirst}
            canGoLast={canGoLast}
            onFirst={() => goToPly(0, false)}
            onPrev={stepPrev}
            onNext={stepNext}
            onLast={() => goToPly(game.moves.length, true)}
            onSelectPly={(ply) => goToPly(ply, true)}
            onExplain={handleExplain}
            onBest={() => setBestHintOn((v) => !v)}
            onStartRetry={() => {
              setPendingPromotion(null);
              setRetryState('active');
            }}
            onCancelRetry={() => {
              setPendingPromotion(null);
              setRetryState('idle');
            }}
            onStartReview={() => void startGameReview()}
            onCancelReview={cancelReview}
          />
          </div>
        )}

        {view === 'review' && game && isCompact && mobileSubMode === 'analysis' && (
          <div key="mobile-sub-analysis" className="pb-m3-fade-through flex min-h-0 flex-1 flex-col overflow-hidden">
          <MobileAnalysisView
            game={game}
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
              {/* Panel Header */}
              <div className="flex h-[54px] shrink-0 items-center justify-between gap-2 border-b border-white/8 bg-[#24221f] px-4">
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <ReviewIcon size={22} />
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-extrabold leading-tight tracking-[-0.015em] text-ink">
                      {game.opening?.name ?? 'Game Review'}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] font-medium text-ink-dim">
                      {game.opening?.eco && (
                        <span className="shrink-0 rounded-[4px] bg-[#37342f] px-1.5 py-[1px] font-mono text-[9.5px] font-bold text-ink-muted">
                          {game.opening.eco}
                        </span>
                      )}
                      {game.result !== '*' && (
                        <span className="shrink-0 rounded-[4px] bg-[#1c1b19] px-1.5 py-[1px] font-mono text-[9.5px] font-bold text-ink-muted tabular-nums">
                          {game.result}
                        </span>
                      )}
                      <span className="truncate font-mono">{panelSubtitle}</span>
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {review && !reviewing && (
                    <button
                      type="button"
                      onClick={() => void startGameReview()}
                      title="Re-run Game Review"
                      aria-label="Re-run Game Review"
                      className="pb-btn-secondary inline-flex h-9 items-center gap-1.5 rounded-[8px] px-2.5 text-[12px] font-bold"
                    >
                      <GameReviewCtaIcon size={17} />
                      <span>Re-run</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openMorePage('import')}
                    title="Import another game"
                    aria-label="Import another game"
                    className="pb-btn-secondary inline-flex h-9 items-center gap-1.5 rounded-[8px] px-3 text-[12.5px] font-bold"
                  >
                    <ImportIcon size={17} />
                    <span>Import</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
                    title="Flip board (F)"
                    aria-label="Flip board"
                    className="pb-btn-secondary flex h-9 w-9 items-center justify-center rounded-[8px] text-ink hover:text-white"
                  >
                    <FlipBoardIcon size={19} />
                  </button>
                </div>
              </div>

              {/* Review error */}
              {reviewError && (
                <div className="border-b border-white/8 bg-[#262421] px-4 py-2">
                  <div className="rounded-[7px] border border-[#ca3431]/50 bg-[#ca3431]/20 px-3 py-2 text-[12px] text-[#f5b4b2]">
                    {reviewError}
                  </div>
                </div>
              )}

              {/* Coach Card + Primary Green CTA directly underneath (Reference Image 1 layout) */}
              <div className="space-y-3 border-b border-white/8 bg-[#262421] px-4 pt-3.5 pb-3">
                {inVariation && variation && (
                  <div className="pb-status-pop flex items-center justify-between gap-2 rounded-[9px] border border-[#7fbf45]/40 bg-[#252e1e] px-3 py-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <GitBranch size={14} className="shrink-0 text-[#a9d874]" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-[#d9f0ba]">
                          <span>
                            {currentVarMove?.isEngineBest
                              ? 'Best move! Exploring line'
                              : 'Exploring variation'}
                          </span>
                          {hasEval && (
                            <span className="rounded-[4px] bg-black/30 px-1.5 py-[1px] font-mono text-[10.5px] font-extrabold tabular-nums text-white">
                              {formatScore(currentScore)}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 truncate font-mono text-[11.5px] text-ink-muted">
                          {variation.moves
                            .slice(0, variation.index)
                            .map((m) => m.san)
                            .join(' ')}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={exitVariation}
                      className="pb-press inline-flex shrink-0 items-center gap-1 rounded-[7px] bg-[#364429] px-2.5 py-1.5 text-[11.5px] font-extrabold text-[#d9f0ba] transition-colors hover:bg-[#445634]"
                    >
                      <RotateCcw size={12} />
                      <span>Back to game</span>
                    </button>
                  </div>
                )}
                <CoachCard
                  game={game}
                  move={currentMove}
                  analyzed={currentAnalyzed}
                  coachGender={coachGender}
                  byokCoach={prefs.byokCoach}
                  aiCoachAutoExplain={prefs.aiCoachAutoExplain}
                  retryState={retryState}
                  onStartRetry={() => {
                    setPendingPromotion(null);
                    exitVariation();
                    setRetryState('active');
                  }}
                  onCancelRetry={() => {
                    setPendingPromotion(null);
                    setRetryState('idle');
                  }}
                />

                {reviewing && progress ? (
                  <div className="space-y-2 rounded-[10px] border border-white/8 bg-[#1f1e1c] px-3 py-2.5">
                    <div className="flex items-center justify-between text-[12.5px] text-ink-muted">
                      <span className="inline-flex items-center gap-1.5 font-bold text-ink">
                        <Loader2 size={15} className="animate-spin text-[#a9d874]" />
                        {progressLabelText}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold tabular-nums text-[#a9d874]">{progressPct}%</span>
                        <button
                          type="button"
                          onClick={cancelReview}
                          aria-label="Cancel Game Review"
                          className="pb-btn-ghost flex h-7 w-7 items-center justify-center rounded-[6px]"
                        >
                          <CloseIcon size={16} />
                        </button>
                      </div>
                    </div>
                    <div className="relative h-2 w-full overflow-hidden rounded-full bg-[#141311]">
                      <div
                        className="h-full rounded-full bg-[#7fbf45] transition-all duration-200"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                ) : !review ? (
                  <button
                    type="button"
                    onClick={() => void startGameReview()}
                    disabled={game.moves.length === 0}
                    className="pb-btn-primary inline-flex h-[48px] w-full items-center justify-center gap-2.5 rounded-[10px] px-4 text-[16px] font-extrabold tracking-[-0.015em] disabled:opacity-45"
                  >
                    <GameReviewCtaIcon size={25} />
                    <span>Game Review</span>
                  </button>
                ) : currentPly < game.moves.length ? (
                  <button
                    type="button"
                    onClick={() => {
                      setIsPlayingAuto(false);
                      goToPly(currentPly + 1, true);
                    }}
                    className="pb-btn-primary inline-flex h-[48px] w-full items-center justify-center gap-2 rounded-[10px] px-4 text-[16px] font-extrabold tracking-[-0.015em]"
                  >
                    <NextIcon size={22} />
                    <span>Next</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void startGameReview()}
                    disabled={game.moves.length === 0}
                    className="pb-btn-primary inline-flex h-[48px] w-full items-center justify-center gap-2.5 rounded-[10px] px-4 text-[16px] font-extrabold tracking-[-0.015em] disabled:opacity-45"
                  >
                    <GameReviewCtaIcon size={25} />
                    <span>Re-run Game Review</span>
                  </button>
                )}
              </div>

              {/* Move List */}
              <div className="flex min-h-[160px] flex-1 flex-col overflow-hidden">
                <MoveList
                  moves={game.moves}
                  analyzedByPly={analyzedByPly}
                  currentPly={currentPly}
                  onSelectPly={(ply) => goToPly(ply, true)}
                  result={game.result}
                />
              </div>

              {/* Bottom Dock: Eval Graph + Summary Pills + Chunky 5-button Transport Bar */}
              <div className="shrink-0 space-y-2.5 border-t border-white/8 bg-[#22211f] px-4 py-3">
                {review && (
                  <EvalGraph
                    review={review}
                    currentPly={currentPly}
                    onSelectPly={(ply) => goToPly(ply, true)}
                  />
                )}

                {review && summaryPills.length > 0 && (
                  <div className="hidden flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[11px] font-bold lg:flex">
                    {summaryPills.map((p) => (
                      <span
                        key={p.key}
                        className="inline-flex items-center gap-1.5 text-[#dad6cd] tabular-nums"
                      >
                        <ClassificationBadge classification={p.key} size="sm" />
                        <span className="font-mono">{p.count}</span>
                        <span className="font-semibold text-ink-muted">{CLASSIFICATION_META[p.key].label}</span>
                      </span>
                    ))}
                  </div>
                )}

                {/* Chunky 5-button Quick Navigation transport bar */}
                <div role="group" aria-label="Move navigation" className="grid grid-cols-5 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsPlayingAuto(false);
                      goToPly(0, false);
                    }}
                    disabled={!canGoFirst}
                    aria-label="First move"
                    title="First move (Home)"
                    className="pb-btn-secondary flex h-[48px] w-full items-center justify-center rounded-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a3dd63]/70"
                  >
                    <FirstIcon size={23} />
                  </button>
                  <button
                    type="button"
                    onClick={stepPrev}
                    disabled={!canGoPrev}
                    aria-label="Previous move"
                    title="Previous move (←)"
                    className="pb-btn-secondary flex h-[48px] w-full items-center justify-center rounded-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a3dd63]/70"
                  >
                    <PrevIcon size={23} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsPlayingAuto((p) => !p)}
                    disabled={reviewing || inVariation || currentPly >= game.moves.length}
                    aria-label={isPlayingAuto ? 'Pause replay' : 'Auto-play replay'}
                    title={isPlayingAuto ? 'Pause replay (Space)' : 'Auto-play replay (Space)'}
                    className="pb-btn-secondary pb-btn-transport-play flex h-[48px] w-full items-center justify-center rounded-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a3dd63]/70"
                  >
                    {isPlayingAuto ? <PauseGlyphIcon size={25} /> : <PlayGlyphIcon size={25} />}
                  </button>
                  <button
                    type="button"
                    onClick={stepNext}
                    disabled={!canGoNext}
                    aria-label="Next move"
                    title="Next move (→)"
                    className="pb-btn-secondary flex h-[48px] w-full items-center justify-center rounded-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a3dd63]/70"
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
                    className="pb-btn-secondary flex h-[48px] w-full items-center justify-center rounded-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a3dd63]/70"
                  >
                    <LastIcon size={23} />
                  </button>
                </div>
              </div>
              </>
            }
          />
        )}

        {view === 'more' && (
          <div key="mobile-more-page" className="pb-view-enter md:hidden">
            <MobileMorePage onNavigate={openMorePage} />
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
            hideMobileHeader
          />
        )}

        {view === 'puzzles' && (
          <PuzzleWorkspace
            prefs={prefs}
            onAnalyzeGame={(g) => handleLoadGame(g, true)}
            onOpenSettings={() => openMorePage('settings')}
          />
        )}

        {view === 'lessons' && (
          <LessonsWorkspace
            prefs={prefs}
            onOpenSettings={() => openMorePage('settings')}
            onSpeakText={(t) => speakText(t)}
            onStopSpeak={stopSpeak}
          />
        )}

        {view === 'openings' && (
          <OpeningExplorerWorkspace
            prefs={prefs}
            onAnalyzeGame={(g) => handleLoadGame(g, true)}
            onOpenSettings={() => openMorePage('settings')}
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

      {/* Mobile Bottom Tab Bar — in-flow at the bottom of the phone shell */}
      {showMobileTabBar && (
        <MobileTabBar
          activeTab={activeMobileTab}
          onSelect={(tab) => navigateTo(tab)}
        />
      )}
    </div>
  );
}
