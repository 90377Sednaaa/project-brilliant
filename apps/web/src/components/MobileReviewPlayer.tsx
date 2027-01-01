'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  CLASSIFICATION_META,
  formatRetryPieceHint,
  formatSanReadable,
  type AnalyzedMove,
  type Color,
  type EngineLine,
  type GameReviewSummary,
  type ImportedGame,
  type MoveClassification,
  type ParsedMove,
  type StockfishVariant,
} from '@project-brilliant/chess-core';
import { GitBranch, Loader2, MoreHorizontal } from 'lucide-react';
import { formatClassificationHeadline, isRetryableClassification } from '@/lib/review-insights';
import { ClassificationBadge } from './ClassificationBadge';
import { CoachAvatar, type CoachGender } from './CoachAvatar';
import { CoachSpeechBubble } from './CoachSpeechBubble';
import { triggerHaptic } from '@/lib/haptics';
import { MobileFullPage } from './MobileFullPage';
import {
  FlipBoardIcon,
  NextIcon,
  PauseGlyphIcon,
  PlayGlyphIcon,
  PrevIcon,
  RematchIcon,
} from './NavIcons';

export interface MobileReviewPlayerProps {
  game: ImportedGame;
  review: GameReviewSummary | null;
  reviewing: boolean;
  progressPct: number;
  progressLabel: string;
  currentPly: number;
  currentMove?: ParsedMove;
  currentAnalyzed?: AnalyzedMove;
  currentScoreLabel: string;
  hasEval: boolean;
  isSpeaking: boolean;
  bestHintOn: boolean;
  retryState: 'idle' | 'active' | 'success' | 'wrong';
  retryChecking?: boolean;
  retrySolvedSan?: string;
  retrySolvedIsBest?: boolean;
  inVariation?: boolean;
  variationMove?: {
    san: string;
    color: Color;
    moveNumber: number;
    classification?: MoveClassification;
    isDubiousBook?: boolean;
    bestMoveSan?: string;
    bestLineSan?: string[];
  };
  variationEvaluating?: boolean;
  variationMovesSan?: string[];
  variationLine?: EngineLine;
  onExitVariation?: () => void;
  coachExpanded?: boolean;
  ttsNotice?: string | null;
  coachGender: CoachGender;
  board: React.ReactNode;
  /** Flush-left 12px slim vertical Stockfish eval bar docked to the board. */
  evalBar?: React.ReactNode;
  /** Optional compact top/bottom player bars to balance vertical rhythm cleanly. */
  topPlayerBar?: React.ReactNode;
  bottomPlayerBar?: React.ReactNode;
  summary: React.ReactNode;
  /** Optional render prop so the summary can dismiss the full-screen overlay after jumping to a move or retrying. */
  renderSummary?: (close: () => void) => React.ReactNode;
  canGoFirst: boolean;
  canGoPrev?: boolean;
  canGoNext?: boolean;
  canGoLast: boolean;
  onFirst: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSmartNext?: () => void;
  isSmartNextPlaying?: boolean;
  onLast: () => void;
  onSelectPly: (ply: number) => void;
  onExplain: () => void;
  onBest: () => void;
  onStartRetry?: () => void;
  onCancelRetry?: () => void;
  onFlip?: () => void;
  isPlayingAuto?: boolean;
  onToggleAutoPlay?: () => void;
  onOpenMore?: () => void;
  onStartReview: () => void;
  onCancelReview: () => void;
  stockfishVariant?: StockfishVariant;
  onChangeStockfishVariant?: (variant: StockfishVariant) => void;
}

/** Inline currentColor Lightbulb icon for Explain dock button. */
function ExplainLightbulbIcon({ size = 21 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2.5C7.9 2.5 4.8 5.6 4.8 9.6C4.8 12.2 6.1 14.3 8 15.6C8.6 16 9 16.7 9 17.4V17.8C9 18.4 9.5 18.8 10 18.8H14C14.5 18.8 15 18.4 15 17.8V17.4C15 16.7 15.4 16 16 15.6C17.9 14.3 19.2 12.2 19.2 9.6C19.2 5.6 16.1 2.5 12 2.5Z" />
      <rect x="9.3" y="19.8" width="5.4" height="1.8" rx="0.9" opacity="0.85" />
    </svg>
  );
}

/** Inline currentColor Magnifying-glass-with-star icon for Best dock button. */
function BestSearchStarIcon({ size = 21 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="10.5" cy="10.5" r="7" stroke="currentColor" strokeWidth="2.1" />
      <path d="M15.8 15.8L20.6 20.6" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      <path
        d="M10.5 6.8L11.55 9.1L14 9.35L12.15 11L12.68 13.45L10.5 12.18L8.32 13.45L8.85 11L7 9.35L9.45 9.1L10.5 6.8Z"
        fill="currentColor"
      />
    </svg>
  );
}

/** Inline currentColor 5-point Star icon for Skills dock button. */
function SkillsStarIcon({ size = 21 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2.8L14.75 8.38L20.9 9.28L16.45 13.62L17.5 19.74L12 16.85L6.5 19.74L7.55 13.62L3.1 9.28L9.25 8.38L12 2.8Z" />
    </svg>
  );
}

const SMALL_ACTION_BASE =
  'pb-press flex h-12 min-w-0 flex-col items-center justify-center gap-[3px] rounded-[10px] px-1 text-[11px] font-semibold leading-none tracking-[0.01em] transition-colors disabled:cursor-not-allowed disabled:opacity-35';
const SMALL_ACTION_IDLE = 'text-[#989795] hover:bg-white/5 hover:text-ink';
const SMALL_ACTION_ACTIVE = 'bg-[#2c3823] text-[#a9d874]';

/**
 * Chess.com-authentic Zero-Scroll 100dvh Mobile Game Review player:
 * flush transparent Male/Female coach portrait + pure white speech bubble,
 * flush-left 12px slim zero-cyan Stockfish eval bar + full square board,
 * single-row horizontal move filmstrip with `<` / `>` chevrons (long-press = First/Last),
 * and 4-slot bottom dock (`Explain`, `Best`, `Skills`, Chess.com green `Next` / `Game Review`).
 */
export function MobileReviewPlayer({
  game,
  review,
  reviewing,
  progressPct,
  progressLabel,
  currentPly,
  currentMove,
  currentAnalyzed,
  currentScoreLabel,
  hasEval,
  isSpeaking,
  bestHintOn,
  retryState,
  retryChecking = false,
  retrySolvedSan,
  retrySolvedIsBest = true,
  inVariation = false,
  variationMove,
  variationEvaluating = false,
  variationMovesSan,
  variationLine,
  onExitVariation,
  coachExpanded = false,
  ttsNotice = null,
  coachGender,
  board,
  evalBar,
  topPlayerBar,
  bottomPlayerBar,
  summary,
  renderSummary,
  canGoFirst,
  canGoPrev,
  canGoNext,
  canGoLast,
  onFirst,
  onPrev,
  onNext,
  onSmartNext,
  isSmartNextPlaying = false,
  onLast,
  onSelectPly,
  onExplain,
  onBest,
  onStartRetry,
  onCancelRetry,
  onFlip,
  isPlayingAuto = false,
  onToggleAutoPlay,
  onOpenMore,
  onStartReview,
  onCancelReview,
  stockfishVariant = 'lite',
  onChangeStockfishVariant,
}: MobileReviewPlayerProps) {
  const [skillsOpen, setSkillsOpen] = useState(false);
  const [boardPx, setBoardPx] = useState<number | null>(null);
  const [coachH, setCoachH] = useState(76);
  const [compactLandscape, setCompactLandscape] = useState(false);
  const coachSwipeRef = useRef<{ x: number; y: number; active: boolean }>({ x: 0, y: 0, active: false });
  const [cgHeight, setCgHeight] = useState<number | null>(null);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const boardStageRef = useRef<HTMLDivElement | null>(null);
  const stripRef = useRef<HTMLDivElement | null>(null);
  const moveRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const longPressTimerRef = useRef<number | null>(null);
  const longPressFiredRef = useRef(false);

  // Snap the board slot to the same grid Chessground uses (whole multiples of 8
  // *device* pixels) plus a 0.01px hairline so Chessground's own floor() lands on
  // the exact same multiple despite floating-point round-trips. That keeps the
  // cg-container pixel-flush with the 12px slim EvalBar at every DPR.
  useEffect(() => {
    const el = stageContainerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const evalWidth = evalBar ? 12 : 0;
    const chromeHeight = 76 + (topPlayerBar ? 32 : 0) + (bottomPlayerBar ? 32 : 0);
    const compute = () => {
      const availW = el.clientWidth - evalWidth;
      const availH = el.clientHeight - chromeHeight;
      setCompactLandscape(availH < 200);
      const raw = Math.max(200, Math.min(availW, availH));
      const dpr = window.devicePixelRatio || 1;
      const snapped = (Math.floor((raw * dpr) / 8) * 8) / dpr;
      setBoardPx(Math.round((snapped + 0.01) * 1000) / 1000);
      // When the board is width-limited (e.g. 390px phone), absorb most of the
      // leftover stage height into the coach row instead of leaving dead bands
      // above the coach and above the filmstrip. On short phones leftover is 0.
      const leftover = el.clientHeight - (chromeHeight + snapped);
      const extra = Math.max(0, Math.min(84, leftover - 24));
      setCoachH(76 + extra);
    };
    compute();
    const ro = new ResizeObserver(compute);
    ro.observe(el);
    return () => ro.disconnect();
  }, [evalBar, topPlayerBar, bottomPlayerBar]);

  // Observe Chessground's actual rendered cg-container height so the slim EvalBar
  // matches rank 8 top and rank 1 bottom down to the exact pixel. Only the height
  // feeds back into layout — resizing the stage from this would create a loop.
  useEffect(() => {
    const wrap = boardStageRef.current;
    if (!wrap || typeof ResizeObserver === 'undefined') return;
    let rafId: number | null = null;
    let observedCg: Element | null = null;
    const measure = () => {
      const cg = wrap.querySelector('cg-container');
      if (!cg) return;
      const rect = cg.getBoundingClientRect();
      const height = Math.round(rect.height * 100) / 100;
      if (height <= 0) return;
      setCgHeight((prev) => (prev !== null && Math.abs(prev - height) < 0.01 ? prev : height));
    };
    const scheduleMeasure = () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        measure();
      });
    };
    const ro = new ResizeObserver(scheduleMeasure);
    ro.observe(wrap);
    const syncObservedCg = () => {
      const nextCg = wrap.querySelector('cg-container');
      if (nextCg && nextCg !== observedCg) {
        if (observedCg) ro.unobserve(observedCg);
        ro.observe(nextCg);
        observedCg = nextCg;
        return true;
      }
      return Boolean(observedCg);
    };
    const foundCg = syncObservedCg();
    measure();
    scheduleMeasure();
    // Only watch for cg-container mounting — never observe style attributes on the
    // board subtree, because Chessground mutates piece transform styles every drag frame.
    let mo: MutationObserver | null = null;
    if (!foundCg) {
      mo = new MutationObserver(() => {
        if (syncObservedCg()) {
          scheduleMeasure();
          mo?.disconnect();
          mo = null;
        }
      });
      mo.observe(wrap, {
        subtree: true,
        childList: true,
      });
    }
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      ro.disconnect();
      mo?.disconnect();
    };
  }, [boardPx]);

  const moves = game.moves;
  const clampedPct = Math.max(0, Math.min(100, progressPct));

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  useEffect(() => () => clearLongPress(), []);

  const makeStepHandlers = (
    canStep: boolean,
    onStep: () => void,
    canJump: boolean,
    onJump: () => void,
  ) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0 || !canJump) return;
      longPressFiredRef.current = false;
      clearLongPress();
      longPressTimerRef.current = window.setTimeout(() => {
        longPressFiredRef.current = true;
        triggerHaptic('medium');
        onJump();
      }, 450);
    },
    onPointerUp: clearLongPress,
    onPointerLeave: clearLongPress,
    onPointerCancel: clearLongPress,
    onContextMenu: (e: React.MouseEvent<HTMLButtonElement>) => e.preventDefault(),
    onClick: () => {
      if (longPressFiredRef.current) {
        longPressFiredRef.current = false;
        return;
      }
      if (canStep) {
        triggerHaptic('light');
        onStep();
      }
    },
  });

  // Keep the active move centered in the horizontal strip.
  // Use instant scrolling while Smart Next auto-plays so rapid steps don't fight smooth-scroll inertia.
  useEffect(() => {
    const container = stripRef.current;
    if (!container) return;
    const el = moveRefs.current[currentPly];
    if (!el) return;
    const left = el.offsetLeft - container.clientWidth / 2 + el.offsetWidth / 2;
    const maxScroll = Math.max(0, container.scrollWidth - container.clientWidth);
    const target = Math.max(0, Math.min(maxScroll, left));
    if (typeof container.scrollTo === 'function') {
      container.scrollTo({ left: target, behavior: isSmartNextPlaying ? 'auto' : 'smooth' });
    } else {
      container.scrollLeft = target;
    }
  }, [currentPly, isSmartNextPlaying]);

  // Close the skills sheet if review data goes away or analysis restarts.
  useEffect(() => {
    if ((!review || reviewing) && skillsOpen) setSkillsOpen(false);
  }, [review, reviewing, skillsOpen]);

  // Close the summary sheet when a retry is launched from a key moment.
  useEffect(() => {
    if ((retryState === 'active' || retryState === 'wrong') && skillsOpen) setSkillsOpen(false);
  }, [retryState, skillsOpen]);

  const canRetryMove = Boolean(
    currentAnalyzed &&
      !reviewing &&
      (currentAnalyzed.classification === 'inaccuracy' ||
        currentAnalyzed.classification === 'mistake' ||
        currentAnalyzed.classification === 'miss' ||
        currentAnalyzed.classification === 'blunder')
  );

  const evalChip = hasEval ? (
    <span className="shrink-0 rounded-[6px] bg-[#f1f1f1] px-1.5 py-[3px] font-mono text-[11px] font-bold leading-none text-[#262522] tabular-nums">
      {currentScoreLabel}
    </span>
  ) : null;

  const inlineRetryAction =
    canRetryMove && retryState === 'idle' && onStartRetry ? (
      <button
        type="button"
        onClick={onStartRetry}
        className="pb-m3-state relative shrink-0 rounded-full bg-[#e6f3d8] px-2.5 py-1.5 text-[11px] font-extrabold leading-none text-[#365314] before:absolute before:-inset-x-1 before:-inset-y-[11px] before:content-[''] hover:bg-[#d7eac2]"
      >
        Retry
      </button>
    ) : null;

  const retryRow =
    retryState === 'active' ? (
      <div className="mt-0.5 truncate rounded-[5px] bg-[#e6f3d8] px-1.5 py-0.5 text-[11px] font-semibold leading-tight text-[#365314]">
        Play a stronger move directly on the board.
      </div>
    ) : retryState === 'wrong' ? (
      <div className="mt-0.5 truncate rounded-[5px] bg-[#fae3e2] px-1.5 py-0.5 text-[11px] font-semibold leading-tight text-[#8f1d1d]">
        Not the top move — try again
        {currentAnalyzed?.bestMoveSan ? ` (hint: ${formatRetryPieceHint(currentAnalyzed.bestMoveSan)})` : ''}.
      </div>
    ) : retryChecking ? (
      <div className="mt-0.5 truncate rounded-[5px] bg-[#efede8] px-1.5 py-0.5 text-[11px] font-semibold leading-tight text-[#3a3833]">
        Checking your move…
      </div>
    ) : retryState === 'success' ? (
      <div className="mt-0.5 truncate rounded-[5px] bg-[#e6f3d8] px-1.5 py-0.5 text-[11px] font-semibold leading-tight text-[#365314]">
        {retrySolvedIsBest === false
          ? `Good move! ${formatSanReadable(retrySolvedSan ?? currentAnalyzed?.bestMoveSan ?? '') || (retrySolvedSan ?? currentAnalyzed?.bestMoveSan)} is just as strong.`
          : `Nice find! ${formatSanReadable(retrySolvedSan ?? currentAnalyzed?.bestMoveSan ?? '') || (retrySolvedSan ?? currentAnalyzed?.bestMoveSan)} keeps you on track.`}
      </div>
    ) : null;

  let bubbleBody: React.ReactNode;
  if (reviewing) {
    bubbleBody = (
      <div className="min-w-0">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-[12.5px] font-extrabold text-[#1f1e1c]">
            Analyzing game…
          </span>
          <span className="font-mono text-[13.5px] font-extrabold tabular-nums text-[#4e7a28]">
            {Math.round(clampedPct)}%
          </span>
        </div>
        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#e6e3dc]">
          <div
            className="h-full w-full origin-left rounded-full bg-[#4f7f24] transition-transform duration-150"
            style={{ transform: `scaleX(${Math.max(0, Math.min(1, clampedPct / 100))})` }}
          />
        </div>
        <p className="mt-0.5 truncate text-[11px] font-semibold text-[#5a5751]">
          {progressLabel}
        </p>
      </div>
    );
  } else if (inVariation) {
    const branchMoves = variationMovesSan ?? [];
    const replyLine = variationLine?.pvSan ?? [];
    const varClass = variationMove?.classification;
    const showBetterMove = Boolean(
      varClass &&
        isRetryableClassification(varClass) &&
        variationMove?.bestMoveSan &&
        variationMove.bestMoveSan !== variationMove.san
    );
    const headline =
      variationMove && varClass
        ? formatClassificationHeadline(variationMove.san, varClass)
        : variationMove && variationEvaluating
          ? `Evaluating ${formatSanReadable(variationMove.san) || variationMove.san}…`
          : 'Exploring What-If';
    bubbleBody = (
      <div className="min-w-0">
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex min-w-0 items-center gap-1.5">
            {varClass ? (
              <ClassificationBadge classification={varClass} size="xs" animate />
            ) : variationEvaluating ? (
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#dff3f1] text-[#0f5f5a]">
                <Loader2 size={11} className="animate-spin" />
              </span>
            ) : (
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#dff3f1] text-[#0f5f5a]">
                <GitBranch size={11} />
              </span>
            )}
            <span className="truncate text-[12.5px] font-extrabold text-[#1f1e1c]">
              {headline}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <span className="shrink-0 rounded-[4px] bg-[#dff3f1] px-1 py-[2px] font-mono text-[9.5px] font-extrabold uppercase tracking-[0.04em] text-[#0f5f5a]">
              What-If
            </span>
            {evalChip}
          </div>
        </div>
        {showBetterMove && variationMove?.bestMoveSan ? (
          <p className="mt-0.5 truncate text-[11px] font-semibold text-[#3a3833]">
            Best was <span className="font-bold text-[#1f1e1c]">{formatSanReadable(variationMove.bestMoveSan) || variationMove.bestMoveSan}</span>
            {replyLine.length > 0 ? ` · Reply ${replyLine.slice(0, 3).join(' ')}` : ''}
          </p>
        ) : branchMoves.length > 0 ? (
          <p className="mt-0.5 truncate font-mono text-[11px] font-semibold text-[#3a3833]">
            {branchMoves.join(' ')}
          </p>
        ) : null}
        {!showBetterMove && replyLine.length > 0 && (
          <p className="mt-0.5 truncate font-mono text-[11px] font-semibold text-[#4c4842]">
            Best · {replyLine.slice(0, 4).join(' ')}
          </p>
        )}
      </div>
    );
  } else if (!review) {
    bubbleBody = (
      <div className="min-w-0">
        <div className="flex items-center justify-between gap-1.5">
          <span className="truncate text-[12.5px] font-extrabold text-[#1f1e1c]">
            Ready to review
          </span>
          <div className="flex shrink-0 items-center gap-1">
            {onChangeStockfishVariant && (
              <div
                role="radiogroup"
                aria-label="Stockfish engine"
                className="inline-flex rounded-[6px] bg-[#e7e4dc] p-[2px]"
              >
                {(['lite', 'full'] as StockfishVariant[]).map((v) => {
                  const active = stockfishVariant === v;
                  return (
                    <button
                      key={v}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => onChangeStockfishVariant(v)}
                      className={`rounded-[4px] px-1.5 py-[2px] text-[10px] font-extrabold leading-none transition-colors ${
                        active ? 'bg-[#365314] text-white' : 'text-[#5a5751]'
                      }`}
                    >
                      {v === 'lite' ? 'Lite' : 'Full'}
                    </button>
                  );
                })}
              </div>
            )}
            {evalChip}
          </div>
        </div>
        <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-[#3a3833]">
          Tap Game Review to analyze every move with Stockfish 19 {stockfishVariant === 'full' ? 'Full' : 'Lite'}.
        </p>
      </div>
    );
  } else if (currentMove && currentAnalyzed) {
    bubbleBody = (
      <div className="min-w-0">
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <ClassificationBadge classification={currentAnalyzed.classification} size="xs" />
            <span className="truncate text-[12.5px] font-extrabold text-[#1f1e1c]">
              {currentAnalyzed.coach.headline ||
                formatClassificationHeadline(currentMove.san, currentAnalyzed.classification)}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {inlineRetryAction}
            {evalChip}
          </div>
        </div>
        <p
          className={`mt-0.5 text-[11.5px] leading-snug text-[#3a3833] ${
            coachExpanded ? '' : coachH <= 84 && retryState !== 'idle' ? 'line-clamp-1' : 'line-clamp-2'
          }`}
        >
          {currentAnalyzed.coach.explanation}
        </p>
        {coachExpanded && currentAnalyzed.bestLineSan.length > 0 && (
          <p className="mt-1 truncate font-mono text-[11px] font-semibold text-[#4c4842]">
            Best line · {currentAnalyzed.bestLineSan.join(' ')}
          </p>
        )}
        {retryRow}
        {ttsNotice && (
          <p role="status" className="mt-0.5 truncate text-[11px] font-semibold text-[#6b4e16]">
            {ttsNotice}
          </p>
        )}
      </div>
    );
  } else {
    bubbleBody = (
      <div className="min-w-0">
        <div className="flex items-center justify-between gap-1.5">
          <span className="truncate text-[12.5px] font-extrabold text-[#1f1e1c]">
            {currentPly === 0 ? 'Starting position' : 'Game reviewed'}
          </span>
          {evalChip}
        </div>
        <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-[#3a3833]">
          {game.opening
            ? `${game.opening.name} (${game.opening.eco}) · ${moves.length} moves.`
            : `${moves.length} moves reviewed. Step forward to inspect each move.`}
        </p>
      </div>
    );
  }

  const canPrev = canGoPrev ?? (currentPly > 0 && !reviewing);
  const canNext = canGoNext ?? (currentPly < moves.length && !reviewing);
  const atEnd = currentPly >= moves.length;

  let primaryLabel: string;
  let primaryOnClick: () => void;
  let primaryVariant: 'primary' | 'secondary' = 'primary';
  if (reviewing) {
    primaryLabel = 'Cancel';
    primaryOnClick = onCancelReview;
    primaryVariant = 'secondary';
  } else if (inVariation) {
    primaryLabel = 'Resume';
    primaryOnClick = onExitVariation ?? (() => undefined);
  } else if (!review) {
    primaryLabel = 'Game Review';
    primaryOnClick = onStartReview;
  } else if (retryState === 'active' || retryState === 'wrong') {
    primaryLabel = 'Resume';
    primaryOnClick = onCancelRetry ?? (() => undefined);
  } else if (atEnd) {
    primaryLabel = 'Summary';
    primaryOnClick = () => setSkillsOpen(true);
  } else {
    primaryLabel = 'Next';
    primaryOnClick = onSmartNext ?? onNext;
  }

  const primaryCtaClasses =
    primaryVariant === 'primary'
      ? 'pb-cta-green bg-[#4f7f24] text-white border border-white/15 shadow-[0_4px_0_#2f4d14] hover:bg-[#588b2a] active:translate-y-[3px] active:shadow-[0_1px_0_#2f4d14] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/85 focus-visible:ring-offset-1 focus-visible:ring-offset-[#1f1e1c]'
      : 'pb-btn-secondary';

  const evalW = evalBar ? 12 : 0;
  const fallbackBoardSize = `min(calc(100vw - ${evalW}px), calc(100dvh - 360px - env(safe-area-inset-top) - env(safe-area-inset-bottom)))`;

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden overscroll-none bg-[#262421]">
      {/* 1 & 2. Coach Row + Top PlayerBar + Pixel-flush Board & 12px EvalBar + Bottom PlayerBar */}
      <div
        ref={stageContainerRef}
        className={`flex min-h-0 w-full flex-1 flex-col ${
          compactLandscape ? 'justify-start overflow-y-auto' : 'justify-center overflow-hidden'
        }`}
      >
        <div
          className="mx-auto flex w-full flex-col"
          style={
            boardPx
              ? { width: `${boardPx + evalW}px` }
              : { maxWidth: `calc(${fallbackBoardSize} + ${evalW}px)` }
          }
        >
          {/* Coach Speech Bubble Row aligned cleanly with board edges — swipe left/right steps moves */}
          <div
            className="flex shrink-0 items-end px-3 pb-0.5 pt-1 touch-pan-y"
            style={{ height: `${coachH}px` }}
            onPointerDown={(e) => {
              if (e.pointerType === 'mouse' || reviewing) return;
              coachSwipeRef.current = { x: e.clientX, y: e.clientY, active: true };
            }}
            onPointerUp={(e) => {
              const s = coachSwipeRef.current;
              coachSwipeRef.current.active = false;
              if (!s.active || reviewing) return;
              const dx = e.clientX - s.x;
              const dy = e.clientY - s.y;
              if (Math.abs(dx) >= 44 && Math.abs(dx) > Math.abs(dy) * 1.4) {
                if (dx < 0 && canNext) {
                  triggerHaptic('light');
                  onNext();
                } else if (dx > 0 && canPrev) {
                  triggerHaptic('light');
                  onPrev();
                }
              }
            }}
            onPointerCancel={() => {
              coachSwipeRef.current.active = false;
            }}
          >
            <div className="flex h-full w-full items-end gap-2.5">
              <div className="flex h-[66px] w-[58px] shrink-0 items-end justify-center overflow-visible">
                <CoachAvatar gender={coachGender} size={60} />
              </div>
              <CoachSpeechBubble
                aria-live="polite"
                compact={coachH <= 84}
                className="mb-1.5 flex max-h-[min(100%,116px)] min-h-[60px] min-w-0 flex-1 flex-col justify-center self-end overflow-y-auto"
              >
                <div key={reviewing ? 'rev' : inVariation ? `var-${variationMovesSan?.length ?? 0}` : `${currentPly}-${retryState}`} className="pb-bubble-swap min-h-0">
                  {bubbleBody}
                </div>
              </CoachSpeechBubble>
            </div>
          </div>

          {topPlayerBar && (
            <div className="flex h-[32px] shrink-0 items-center gap-1.5 px-3">
              <div className="min-w-0 flex-1">{topPlayerBar}</div>
              {onFlip && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    onFlip();
                  }}
                  aria-label="Flip board"
                  title="Flip board"
                  className="pb-press relative flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] text-[#a5a3a1] transition-colors before:absolute before:-inset-2 before:content-[''] hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a3dd63]"
                >
                  <FlipBoardIcon size={15} />
                </button>
              )}
            </div>
          )}

          <div
            className={
              evalBar
                ? 'grid w-full grid-cols-[12px_minmax(0,1fr)] items-start gap-0'
                : 'w-full'
            }
          >
            {evalBar && (
              <div
                className="shrink-0 overflow-hidden"
                style={
                  cgHeight
                    ? { height: `${cgHeight}px` }
                    : boardPx
                      ? { height: `${boardPx}px` }
                      : undefined
                }
              >
                {evalBar}
              </div>
            )}
            <div
              ref={boardStageRef}
              className="pb-play-stage aspect-square w-full min-w-0 shrink-0"
              style={
                boardPx
                  ? {
                      width: `${boardPx}px`,
                      height: `${cgHeight ? Math.min(cgHeight, boardPx) : boardPx}px`,
                    }
                  : undefined
              }
            >
              {board}
            </div>
          </div>

          {bottomPlayerBar && (
            <div className="flex h-[32px] shrink-0 items-center px-3">{bottomPlayerBar}</div>
          )}
        </div>
      </div>

      {/* 3. Chess.com-native Horizontal Move Filmstrip (48px — 44px tap targets) */}
      <nav
        aria-label="Move history"
        className="flex h-12 w-full shrink-0 items-center border-t border-white/[0.06] bg-[#262421] px-1 [contain:layout_style]"
      >
        {onToggleAutoPlay && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onToggleAutoPlay();
            }}
            disabled={reviewing || moves.length === 0}
            aria-label={isPlayingAuto ? 'Pause replay' : 'Auto-play replay'}
            aria-pressed={isPlayingAuto}
            title={isPlayingAuto ? 'Pause replay' : 'Auto-play replay'}
            className={`pb-press flex h-11 w-11 shrink-0 select-none items-center justify-center rounded-[8px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a3dd63] disabled:cursor-not-allowed disabled:opacity-30 ${
              isPlayingAuto
                ? 'bg-[#2c3823] text-[#a9d874]'
                : 'text-[#a5a3a1] hover:bg-white/[0.06] hover:text-white'
            }`}
          >
            {isPlayingAuto ? <PauseGlyphIcon size={18} /> : <PlayGlyphIcon size={18} />}
          </button>
        )}
        <button
          type="button"
          disabled={!canPrev}
          aria-label="Previous move"
          title="Previous move (hold for start)"
          {...makeStepHandlers(canPrev, onPrev, canGoFirst, onFirst)}
          className="pb-press flex h-11 w-11 shrink-0 select-none items-center justify-center rounded-[8px] text-[#a5a3a1] transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a3dd63] disabled:cursor-not-allowed disabled:opacity-30"
        >
          <PrevIcon size={20} />
        </button>

        <div
          ref={stripRef}
          role="list"
          aria-label="Moves"
          className="pb-strip-fade pb-no-scrollbar relative flex h-full min-w-0 flex-1 touch-pan-x items-center gap-0.5 overflow-x-auto px-3.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <div role="listitem" className="shrink-0">
            <button
              ref={(el) => {
                moveRefs.current[0] = el;
              }}
              type="button"
              onClick={() => onSelectPly(0)}
              disabled={reviewing}
              aria-label="Starting position"
              aria-current={currentPly === 0 ? 'step' : undefined}
              className={`pb-press relative inline-flex h-11 shrink-0 items-center rounded-[7px] px-2.5 text-[11.5px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a3dd63] disabled:opacity-40 ${
                currentPly === 0
                  ? 'border border-white/15 bg-[#3c3a37] text-white after:absolute after:inset-x-1.5 after:bottom-0.5 after:h-[2px] after:rounded-full after:bg-white/75'
                  : 'border border-transparent text-[#a09a90] hover:bg-white/[0.06] hover:text-white'
              }`}
            >
              Start
            </button>
          </div>

          {moves.map((mv) => {
            const active = currentPly === mv.ply;
            const analyzed = review?.moves[mv.ply - 1];
            const classificationLabel = analyzed
              ? `, ${CLASSIFICATION_META[analyzed.classification].label.toLowerCase()}`
              : '';
            const turnPrefix =
              mv.color === 'white' ? `${mv.moveNumber}. ` : `${mv.moveNumber}... `;

            return (
              <div
                key={mv.ply}
                role="listitem"
                className="inline-flex shrink-0 items-center"
              >
                {mv.color === 'white' && (
                  <span
                    aria-hidden="true"
                    className="ml-1.5 mr-0.5 shrink-0 select-none font-mono text-[11px] font-semibold text-[#a09a90] tabular-nums"
                  >
                    {mv.moveNumber}.
                  </span>
                )}
                <button
                  ref={(el) => {
                    moveRefs.current[mv.ply] = el;
                  }}
                  type="button"
                  onClick={() => onSelectPly(mv.ply)}
                  disabled={reviewing}
                  aria-label={`Move ${turnPrefix}${mv.san}${classificationLabel}`}
                  aria-current={active ? 'step' : undefined}
                  className={`pb-press relative inline-flex h-11 shrink-0 items-center gap-1 rounded-[7px] px-2.5 font-mono text-[12.5px] font-bold leading-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a3dd63] disabled:opacity-40 ${
                    active
                      ? 'border border-white/15 bg-[#3c3a37] text-white after:absolute after:inset-x-1.5 after:bottom-0.5 after:h-[2px] after:rounded-full after:bg-white/75'
                      : 'border border-transparent text-[#d2cec6] hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  {analyzed ? (
                    <ClassificationBadge
                      classification={analyzed.classification}
                      size="xs"
                      className="shrink-0"
                    />
                  ) : (
                    <span aria-hidden="true" className="h-[18px] w-[18px] shrink-0" />
                  )}
                  <span>{mv.san}</span>
                </button>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          disabled={!canNext}
          aria-label="Next move"
          title="Next move (hold for last)"
          {...makeStepHandlers(canNext, onNext, canGoLast, onLast)}
          className="pb-press flex h-11 w-11 shrink-0 select-none items-center justify-center rounded-[8px] text-[#a5a3a1] transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a3dd63] disabled:cursor-not-allowed disabled:opacity-30"
        >
          <NextIcon size={20} />
        </button>
      </nav>

      {/* 4. Bottom 4/5-Slot Action Dock (62px + safe-area-inset-bottom) */}
      <div
        className={`grid h-[calc(62px+var(--pb-safe-bottom,env(safe-area-inset-bottom)))] shrink-0 items-center gap-1 border-t border-white/8 bg-[#1f1e1c] px-2 pb-[calc(4px+var(--pb-safe-bottom,env(safe-area-inset-bottom)))] [contain:layout_style_paint] ${
          onOpenMore ? 'grid-cols-[1fr_1fr_1fr_1fr_1.9fr]' : 'grid-cols-[1fr_1fr_1fr_1.85fr]'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            onExplain();
          }}
          disabled={!currentAnalyzed || reviewing}
          aria-label="Explain this move"
          aria-pressed={isSpeaking || coachExpanded}
          className={`${SMALL_ACTION_BASE} ${isSpeaking || coachExpanded ? SMALL_ACTION_ACTIVE : SMALL_ACTION_IDLE}`}
        >
          <ExplainLightbulbIcon size={21} />
          <span>Explain</span>
        </button>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            onBest();
          }}
          disabled={!currentAnalyzed || reviewing}
          aria-label="Show the best move"
          aria-pressed={bestHintOn}
          className={`${SMALL_ACTION_BASE} ${bestHintOn ? SMALL_ACTION_ACTIVE : SMALL_ACTION_IDLE}`}
        >
          <BestSearchStarIcon size={21} />
          <span>Best</span>
        </button>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            setSkillsOpen(true);
          }}
          disabled={!review || reviewing}
          aria-label={review && !reviewing ? 'Open Game Review summary' : 'Open review skills'}
          className={`${SMALL_ACTION_BASE} ${
            skillsOpen ? 'bg-[#362f1c] text-[#f0c74d]' : SMALL_ACTION_IDLE
          }`}
        >
          <SkillsStarIcon size={21} />
          <span>{review && !reviewing ? 'Summary' : 'Skills'}</span>
        </button>

        {onOpenMore && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onOpenMore();
            }}
            aria-label="More review options"
            className={`${SMALL_ACTION_BASE} ${SMALL_ACTION_IDLE}`}
          >
            <MoreHorizontal size={21} />
            <span>More</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            primaryOnClick();
          }}
          className={`${primaryCtaClasses} relative -mt-[2px] flex h-[46px] min-w-0 select-none items-center justify-center gap-1 rounded-[10px] px-1.5 whitespace-nowrap transition-[transform,background-color,box-shadow] duration-[85ms] [-webkit-tap-highlight-color:transparent] ${
            primaryLabel === 'Next' || primaryLabel === 'Resume' ? 'text-[13.5px]' : 'text-[12px]'
          } font-extrabold leading-none`}
        >
          {reviewing ? (
            <>
              <Loader2 size={15} className="shrink-0 animate-spin" />
              <span>{primaryLabel}</span>
            </>
          ) : (
            <>
              <span>{primaryLabel}</span>
              {(primaryLabel === 'Next' || primaryLabel === 'Resume') && (
                inVariation || retryState === 'active' || retryState === 'wrong'
                  ? <RematchIcon size={17} />
                  : isSmartNextPlaying
                    ? <span className="inline-flex animate-pulse"><NextIcon size={17} /></span>
                    : <NextIcon size={17} />
              )}
            </>
          )}
        </button>
      </div>

      {/* Full-page Game Review Summary */}
      <MobileFullPage
        open={skillsOpen && Boolean(review) && !reviewing}
        onClose={() => setSkillsOpen(false)}
        title="Game Review"
        backLabel="Back to review player"
        bodyClassName="!pb-0"
      >
        {renderSummary ? renderSummary(() => setSkillsOpen(false)) : summary}
      </MobileFullPage>
    </div>
  );
}
