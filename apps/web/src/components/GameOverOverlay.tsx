'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Check, Eye, Share2, Users } from 'lucide-react';
import { useMobileBack } from '@/lib/mobile-back';
import {
  CLASSIFICATION_META,
  type BotStars as BotStarCount,
  type MoveClassification,
} from '@project-brilliant/chess-core';
import { BotStars } from './BotStars';
import { ClassificationBadge } from './ClassificationBadge';
import { CoachAvatar, type CoachGender } from './CoachAvatar';
import {
  BotGlyphIcon,
  CloseIcon,
  DefeatCrownIcon,
  DrawHandshakeIcon,
  GameReviewCtaIcon,
  NewBotIcon,
  RematchIcon,
  ResignIcon,
  TrophyEmblemIcon,
  WhiteFlagEmblemIcon,
} from './NavIcons';

export type GameOverTone = 'win' | 'loss' | 'draw';

export interface GameOverSummary {
  title: string;
  reason: string;
  tip: string;
  tone: GameOverTone;
}

export type GameOverStats = Partial<Record<MoveClassification, number>>;

interface GameOverOverlayProps {
  summary: GameOverSummary;
  stats: GameOverStats | null;
  showStars?: boolean;
  stars?: BotStarCount;
  isBotMatch: boolean;
  canReview: boolean;
  /** When true on a friend match, highlights that the opponent requested a rematch. */
  friendRequestedRematch?: boolean;
  onReview: () => void;
  onRematch: () => void;
  onChangeBot?: () => void;
  onPlayBots?: () => void;
  onDismiss: () => void;
  /** Copies the game PGN (or opens the native share sheet). Return false if copying failed. */
  onShare?: () => void | boolean | Promise<void | boolean>;
  /** Avatar shown beside the coach/bot speech bubble. */
  avatar?: React.ReactNode;
  coachGender?: CoachGender;
  /** When true, skip the one-time evaluation shuffle & confetti (e.g. when reopening the result modal). */
  skipEvalAnimation?: boolean;
  /** Called once the initial evaluation reveal animation finishes. */
  onEvalAnimationDone?: () => void;
}

/** Staggered lock-in timestamps (ms) for each of the 3 stat cards. */
const LOCK_IN_DELAYS_MS = [520, 800, 1080] as const;
/** Cadence of the badge reel during the evaluating phase (~5.5 frames/sec, calmer than 115ms). */
const EVAL_SHUFFLE_MS = 180;

/** Trap Tab focus inside an open dialog and restore focus to the opener on close. */
export function useDialogFocusTrap(ref: React.RefObject<HTMLElement | null>, active = true) {
  useEffect(() => {
    if (!active) return;
    const node = ref.current;
    if (!node) return;
    const previous = document.activeElement as HTMLElement | null;
    const getFocusable = () =>
      Array.from(
        node.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.getClientRects().length > 0);
    const initial =
      node.querySelector<HTMLElement>('[data-autofocus]:not([disabled])') ?? getFocusable()[0];
    initial?.focus({ preventScroll: true });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const items = getFocusable();
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const active = document.activeElement;
      if (e.shiftKey) {
        if (active === first || !node.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else if (active === last || !node.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    };
    node.addEventListener('keydown', onKeyDown);
    return () => {
      node.removeEventListener('keydown', onKeyDown);
      previous?.focus?.({ preventScroll: true });
    };
  }, [ref, active]);
}

/**
 * Triples of classifications the loading state flips through (Great / Best /
 * Excellent / Brilliant … with the occasional blunder for suspense) before the
 * real result chips settle in.
 */
const EVAL_SHUFFLE_FRAMES: ReadonlyArray<
  readonly [MoveClassification, MoveClassification, MoveClassification]
> = [
  ['great', 'best', 'excellent'],
  ['brilliant', 'tricky', 'best'],
  ['excellent', 'brilliant', 'best'],
  ['best', 'great', 'tricky'],
  ['great', 'excellent', 'brilliant'],
  ['inaccuracy', 'mistake', 'blunder'],
  ['tricky', 'best', 'great'],
  ['brilliant', 'excellent', 'best'],
  ['best', 'brilliant', 'great'],
];

const PILL_ORDER: MoveClassification[] = [
  'brilliant',
  'great',
  'tricky',
  'best',
  'excellent',
  'good',
  'inaccuracy',
  'mistake',
  'blunder',
];

const PRIMARY_PILLS: ReadonlySet<MoveClassification> = new Set([
  'best',
  'excellent',
  'blunder',
]);

const CONFETTI_PIECES = [
  { dx: -150, dy: 96, rot: -230, delay: 30, dur: 1120, color: '#FBBF24', w: 9, h: 5 },
  { dx: -112, dy: 132, rot: 200, delay: 75, dur: 1240, color: '#7FBF45', w: 7, h: 7 },
  { dx: -68, dy: 110, rot: -160, delay: 15, dur: 1050, color: '#56E3DC', w: 10, h: 5 },
  { dx: -24, dy: 142, rot: 260, delay: 100, dur: 1300, color: '#F1EFE9', w: 6, h: 6 },
  { dx: 24, dy: 116, rot: -240, delay: 50, dur: 1150, color: '#FBBF24', w: 8, h: 5 },
  { dx: 68, dy: 136, rot: 220, delay: 115, dur: 1260, color: '#A9D874', w: 7, h: 7 },
  { dx: 112, dy: 104, rot: -190, delay: 40, dur: 1090, color: '#56E3DC', w: 9, h: 5 },
  { dx: 150, dy: 124, rot: 290, delay: 90, dur: 1210, color: '#F1EFE9', w: 6, h: 6 },
  { dx: -128, dy: 70, rot: 140, delay: 135, dur: 980, color: '#A9D874', w: 8, h: 4 },
  { dx: 128, dy: 76, rot: -140, delay: 150, dur: 980, color: '#FDE68A', w: 8, h: 4 },
  { dx: -86, dy: 44, rot: -120, delay: 60, dur: 940, color: '#FDE68A', w: 6, h: 6 },
  { dx: 86, dy: 48, rot: 130, delay: 70, dur: 960, color: '#FBBF24', w: 6, h: 6 },
] as const;

const LOSS_EMBERS = [
  { ex: -34, ey: 44, rot: -45, delay: 220, dur: 1080, color: '#CA3431', s: 5 },
  { ex: -18, ey: 54, rot: 60, delay: 290, dur: 1180, color: '#F27977', s: 4 },
  { ex: -4, ey: 40, rot: -30, delay: 340, dur: 1020, color: '#8F2321', s: 5 },
  { ex: 14, ey: 50, rot: 55, delay: 250, dur: 1140, color: '#CA3431', s: 4 },
  { ex: 30, ey: 42, rot: -65, delay: 310, dur: 1100, color: '#F27977', s: 5 },
  { ex: 40, ey: 34, rot: 40, delay: 370, dur: 980, color: '#8F2321', s: 4 },
] as const;

function WinConfetti() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 h-[190px] overflow-hidden rounded-t-[24px]"
    >
      {CONFETTI_PIECES.map((p, i) => (
        <span
          key={i}
          className="pb-confetti-piece rounded-[2px]"
          style={
            {
              width: p.w,
              height: p.h,
              backgroundColor: p.color,
              '--pb-dx': `${p.dx}px`,
              '--pb-dy': `${p.dy}px`,
              '--pb-rot': `${p.rot}deg`,
              '--pb-delay': `${p.delay}ms`,
              '--pb-dur': `${p.dur}ms`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

function LossEmbers() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 h-[130px] overflow-hidden rounded-t-[24px]"
    >
      {LOSS_EMBERS.map((e, i) => (
        <span
          key={i}
          className="pb-loss-ember rounded-[1.5px]"
          style={
            {
              width: e.s,
              height: e.s,
              backgroundColor: e.color,
              '--pb-ex': `${e.ex}px`,
              '--pb-ey': `${e.ey}px`,
              '--pb-erot': `${e.rot}deg`,
              '--pb-edelay': `${e.delay}ms`,
              '--pb-edur': `${e.dur}ms`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

function ModalSpeechBubble({ children }: { children: React.ReactNode }) {
  return (
    <div className="pb-speech-pop relative min-w-0 flex-1 rounded-[16px] bg-white px-4 py-3 text-[#262421] shadow-[0_6px_18px_rgba(0,0,0,0.34)]">
      <svg
        aria-hidden="true"
        viewBox="0 0 12 16"
        fill="none"
        className="pointer-events-none absolute -left-[9px] bottom-[16px] h-[16px] w-[12px]"
      >
        <path d="M12 0L2 7C0.8 7.8 0.8 9.4 2 10.2L12 16V0Z" fill="#ffffff" />
      </svg>
      {children}
    </div>
  );
}

/**
 * Animated integer counter for the post-game classification stat cards.
 */
function AnimatedCount({ value, instant = false }: { value: number; instant?: boolean }) {
  const [shown, setShown] = useState(instant ? value : 0);
  useEffect(() => {
    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (instant || reduceMotion || value <= 0) {
      setShown(value);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const duration = Math.min(480, 220 + value * 14);
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(Math.round(eased * value));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, instant]);
  return <>{shown}</>;
}

/**
 * Post-game result modal: Chess.com-inspired dark dialog showing the outcome
 * immediately (custom flat-2D emblem, 64px avatar + pure-white speech bubble,
 * three dark stat cards, and tactile 3D CTAs). While move stats settle in, the
 * three stat-card tiles flip through classification badges (Great / Best /
 * Excellent …) in place before revealing the real counts.
 */
export function GameOverOverlay({
  summary,
  stats,
  showStars = false,
  stars = 0,
  isBotMatch,
  canReview,
  friendRequestedRematch = false,
  onReview,
  onRematch,
  onChangeBot,
  onPlayBots,
  onDismiss,
  onShare,
  avatar,
  coachGender = 'male',
  skipEvalAnimation = false,
  onEvalAnimationDone,
}: GameOverOverlayProps) {
  const [shared, setShared] = useState(false);
  const [shareFailed, setShareFailed] = useState(false);
  const [closing, setClosing] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useDialogFocusTrap(dialogRef);
  const pills = stats
    ? PILL_ORDER.filter(
        (classification) =>
          PRIMARY_PILLS.has(classification) || (stats[classification] ?? 0) > 0
      )
        .map((classification) => ({
          id: classification,
          count: stats[classification] ?? 0,
        }))
        .slice(0, 3)
    : [];

  const hasStats = pills.length > 0;
  const [lockedCount, setLockedCount] = useState<number>(() =>
    skipEvalAnimation || !hasStats ? pills.length : 0
  );
  const [shuffleFrame, setShuffleFrame] = useState(0);
  const shareTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const closingRef = useRef(false);
  const doneCallbackRef = useRef(onEvalAnimationDone);
  doneCallbackRef.current = onEvalAnimationDone;

  const evaluating = hasStats && lockedCount < pills.length;

  // Staggered slot-reel lock-in: cards spin smoothly, then snap into their real counts left-to-right.
  useEffect(() => {
    if (!hasStats) {
      if (!skipEvalAnimation) doneCallbackRef.current?.();
      return;
    }
    if (skipEvalAnimation) {
      setLockedCount(pills.length);
      return;
    }
    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) {
      setLockedCount(pills.length);
      doneCallbackRef.current?.();
      return;
    }

    const timers: number[] = [];
    for (let i = 0; i < pills.length; i++) {
      const delay = LOCK_IN_DELAYS_MS[i] ?? 560 + i * 280;
      timers.push(
        window.setTimeout(() => {
          setLockedCount((prev) => Math.max(prev, i + 1));
          if (i === pills.length - 1) {
            doneCallbackRef.current?.();
          }
        }, delay)
      );
    }

    return () => {
      for (const t of timers) window.clearTimeout(t);
    };
  }, [hasStats, pills.length, skipEvalAnimation]);

  // Run the badge reel only while the evaluation is unresolved. Clearing it when
  // `evaluating` flips false prevents an endless re-render loop while the modal stays open.
  useEffect(() => {
    if (!evaluating) return;
    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return;
    const id = window.setInterval(
      () => setShuffleFrame((frame) => (frame + 1) % EVAL_SHUFFLE_FRAMES.length),
      EVAL_SHUFFLE_MS
    );
    return () => window.clearInterval(id);
  }, [evaluating]);

  const shuffleSlot = EVAL_SHUFFLE_FRAMES[shuffleFrame % EVAL_SHUFFLE_FRAMES.length]!;

  const requestDismiss = React.useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      onDismiss();
    }, 180);
  }, [onDismiss]);

  // Native back gesture dismisses the result card instead of leaving the app.
  useMobileBack(() => {
    requestDismiss();
    return true;
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        requestDismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (shareTimerRef.current !== null) window.clearTimeout(shareTimerRef.current);
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    };
  }, [requestDismiss]);

  const isResign = /resign/i.test(summary.reason);
  const ringBorderColor =
    summary.tone === 'win'
      ? 'rgba(251, 191, 36, 0.72)'
      : summary.tone === 'draw'
        ? 'rgba(86, 227, 220, 0.58)'
        : 'rgba(202, 52, 49, 0.68)';
  const outcomeEmblem =
    summary.tone === 'win' ? (
      <TrophyEmblemIcon size={38} className="pb-emblem-pop shrink-0" />
    ) : summary.tone === 'draw' ? (
      <DrawHandshakeIcon size={36} className="pb-draw-shake shrink-0" />
    ) : isResign ? (
      <WhiteFlagEmblemIcon size={36} className="pb-emblem-pop pb-flag-wave shrink-0" />
    ) : (
      <DefeatCrownIcon size={36} className="pb-crown-defeat shrink-0" />
    );

  const handleShare = async () => {
    if (!onShare) return;
    setShareFailed(false);
    let result: void | boolean;
    try {
      result = await onShare();
    } catch {
      result = false;
    }
    if (result === false) {
      setShareFailed(true);
      if (shareTimerRef.current !== null) window.clearTimeout(shareTimerRef.current);
      shareTimerRef.current = window.setTimeout(() => setShareFailed(false), 2200);
      return;
    }
    setShared(true);
    if (shareTimerRef.current !== null) window.clearTimeout(shareTimerRef.current);
    shareTimerRef.current = window.setTimeout(() => setShared(false), 1600);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Game over: ${summary.title}, ${summary.reason}`}
      onPointerDown={requestDismiss}
      className={`${closing ? 'pb-backdrop-exit' : 'pb-backdrop-enter'} fixed inset-0 z-[60] flex items-center justify-center bg-black/76 p-4 md:absolute md:z-40 md:backdrop-blur-[2px]`}
    >
      <div
        ref={dialogRef}
        onPointerDown={(e) => e.stopPropagation()}
        className={`${closing ? 'pb-dialog-exit' : 'pb-dialog-enter'} relative max-h-full w-full max-w-[392px] overflow-y-auto rounded-[24px] border border-white/10 bg-[#262421] shadow-[0_24px_60px_rgba(0,0,0,0.65)]`}
      >
        {summary.tone === 'win' && !skipEvalAnimation && <WinConfetti />}
        {summary.tone === 'loss' && !isResign && !skipEvalAnimation && <LossEmbers />}

        {/* Top utility bar: Share on left, Close X on right */}
        <div className="relative flex items-center justify-between px-3.5 pt-3">
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => void handleShare()}
              disabled={!onShare}
              aria-label={shared ? 'PGN copied' : shareFailed ? 'Copy failed' : 'Share game PGN'}
              title={shared ? 'Copied!' : shareFailed ? 'Copy failed — copy PGN from History' : 'Share game'}
              className="pb-press flex h-9 w-9 items-center justify-center rounded-[8px] text-ink-dim transition-colors hover:bg-white/[0.08] hover:text-ink disabled:opacity-30"
            >
              {shared ? <Check size={19} className="pb-chip-pop text-[#a9d874]" /> : <Share2 size={19} />}
            </button>
          </div>

          <button
            type="button"
            onClick={requestDismiss}
            aria-label="Close result"
            title="View board"
            className="pb-m3-state flex h-9 w-9 items-center justify-center rounded-full text-ink-dim hover:bg-white/[0.08] hover:text-ink"
          >
            <CloseIcon size={22} />
          </button>
        </div>

        {/* Full-width centered emblem + title + subtitle */}
        <div className="relative -mt-2 flex flex-col items-center px-5 text-center">
          <div className="relative flex items-center justify-center">
            {!skipEvalAnimation && (
              <span
                aria-hidden="true"
                className="pb-outcome-ring"
                style={{ border: `2.5px solid ${ringBorderColor}` }}
              />
            )}
            <div className="relative z-10 flex items-center justify-center">{outcomeEmblem}</div>
          </div>
          <h2 className="pb-result-title-in mt-1.5 w-full text-center text-[25px] font-black leading-[1.12] tracking-[-0.02em] text-white">
            {summary.title}
          </h2>
          <p className="pb-result-sub-in mt-1.5 w-full text-center text-[13.5px] font-bold leading-none text-ink-muted">
            {summary.reason}
          </p>
          {showStars && (
            <div className="pb-result-sub-in mt-2 flex w-full justify-center">
              <BotStars stars={stars} size={16} />
            </div>
          )}
        </div>

        {/* Body */}
        <div className="relative px-5 pb-5 pt-5">
          {/* 64px Avatar + crisp white speech bubble */}
          <div className="flex items-end gap-3.5 text-left">
            <div className="pb-avatar-pop shrink-0">{avatar ?? <CoachAvatar gender={coachGender} size={64} />}</div>
            <ModalSpeechBubble>
              <p className="relative text-[14px] font-semibold leading-[1.35] text-[#262421]">
                {summary.tip}
              </p>
            </ModalSpeechBubble>
          </div>

          {/* 3 horizontal dark stat cards: shuffles classification medallions in place, then settles into real counts */}
          {hasStats && (
            <div
              className="mt-4"
              aria-live="polite"
              aria-busy={evaluating || undefined}
            >
              {evaluating && (
                <>
                  <span className="sr-only">Evaluating move classifications…</span>
                  {/* Preload every medallion so shuffled tiles never flash on first appearance. */}
                  <div className="hidden" aria-hidden="true">
                    {PILL_ORDER.map((classification) => (
                      <ClassificationBadge key={classification} classification={classification} size="sm" />
                    ))}
                  </div>
                </>
              )}
              <div className="grid grid-cols-3 gap-2.5">
                {pills.map(({ id, count }, idx) => {
                  const isLocked = idx < lockedCount;
                  if (!isLocked) {
                    const spinClass = shuffleSlot[idx % shuffleSlot.length]!;
                    const spinMeta = CLASSIFICATION_META[spinClass];
                    return (
                      <div
                        key={idx}
                        aria-hidden="true"
                        className="pb-eval-shimmer relative flex min-h-[78px] min-w-0 flex-col items-center justify-center overflow-hidden rounded-[10px] border border-white/[0.06] bg-[#312e2b] px-2 py-3 text-center"
                      >
                        <div
                          key={`${shuffleFrame}-${idx}`}
                          className="pb-eval-slot flex w-full min-w-0 flex-col items-center justify-center gap-1.5 text-center"
                        >
                          <ClassificationBadge classification={spinClass} size="sm" />
                          <span
                            className="w-full truncate text-center text-[12px] font-bold leading-none"
                            style={{ color: spinMeta.textColor }}
                          >
                            {spinMeta.label}
                          </span>
                        </div>
                      </div>
                    );
                  }
                  const meta = CLASSIFICATION_META[id];
                  return (
                    <div
                      key={idx}
                      style={
                        !skipEvalAnimation
                          ? ({
                              '--pb-card-color': `${meta.color}cc`,
                              '--pb-card-tint': `${meta.color}22`,
                            } as React.CSSProperties)
                          : undefined
                      }
                      className={`${
                        !skipEvalAnimation ? 'pb-eval-card-glow' : ''
                      } flex min-h-[78px] min-w-0 flex-col items-center justify-center rounded-[10px] border border-white/[0.06] bg-[#312e2b] px-2 py-3 text-center transition-colors hover:bg-[#383531]`}
                    >
                      <div
                        key={`${id}-locked`}
                        className={`${
                          !skipEvalAnimation ? 'pb-eval-lock' : ''
                        } flex w-full min-w-0 flex-col items-center justify-center gap-1.5 text-center`}
                      >
                        <div className="flex items-center justify-center gap-1.5">
                          <ClassificationBadge
                            classification={id}
                            size="sm"
                            animate={!skipEvalAnimation}
                          />
                          <span
                            className="font-mono text-[20px] font-black leading-none tabular-nums"
                            style={{ color: meta.textColor }}
                          >
                            <AnimatedCount value={count} instant={skipEvalAnimation} />
                          </span>
                        </div>
                        <span
                          className="w-full truncate text-center text-[12px] font-bold leading-none"
                          style={{ color: meta.textColor }}
                        >
                          {meta.label}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Tall 3D green CTA + 2-column secondary actions */}
          <div className="mt-4 flex flex-col gap-2.5">
            {!isBotMatch && friendRequestedRematch && (
              <div
                role="status"
                aria-live="polite"
                className="flex items-center justify-center gap-2 rounded-[10px] border border-[#81b64c]/35 bg-[#26321f] px-3 py-2 text-[12.5px] font-bold text-[#d4ecbb]"
              >
                <span>Friend wants a rematch</span>
              </div>
            )}
            <button
              type="button"
              disabled={!canReview}
              data-autofocus={canReview ? 'true' : undefined}
              onClick={onReview}
              style={
                {
                  '--pb-cta-delay': '320ms',
                  '--pb-sheen-delay': hasStats && !skipEvalAnimation ? '1280ms' : '620ms',
                } as React.CSSProperties
              }
              className={`pb-btn-primary pb-cta-in ${
                canReview && !skipEvalAnimation ? 'pb-cta-sheen relative overflow-hidden' : ''
              } inline-flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-[10px] px-5 py-3.5 text-center text-[18px] font-black leading-none tracking-[-0.015em] disabled:opacity-45`}
            >
              <GameReviewCtaIcon size={24} />
              <span>Game Review</span>
            </button>
            <div
              style={{ '--pb-cta-delay': '390ms' } as React.CSSProperties}
              className="pb-cta-in grid w-full grid-cols-2 gap-2.5"
            >
              {isBotMatch ? (
                <>
                  {onChangeBot && (
                    <button
                      type="button"
                      onClick={onChangeBot}
                      className="pb-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] px-3 py-2.5 text-center text-[14.5px] font-extrabold leading-none"
                    >
                      <NewBotIcon size={20} />
                      <span>New Bot</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onRematch}
                    className="pb-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] px-3 py-2.5 text-center text-[14.5px] font-extrabold leading-none"
                  >
                    <RematchIcon size={20} />
                    <span>Rematch</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onRematch}
                    className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] px-3 py-2.5 text-center text-[14.5px] font-extrabold leading-none ${
                      friendRequestedRematch ? 'pb-btn-primary' : 'pb-btn-secondary'
                    }`}
                  >
                    <RematchIcon size={20} />
                    <span>{friendRequestedRematch ? 'Accept Rematch' : 'New Game'}</span>
                  </button>
                  {onPlayBots && (
                    <button
                      type="button"
                      onClick={onPlayBots}
                      className="pb-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] px-3 py-2.5 text-center text-[14.5px] font-extrabold leading-none"
                    >
                      <BotGlyphIcon size={20} />
                      <span>Play Bots</span>
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Confirmation shown before a resignation is submitted. */
interface ResignConfirmDialogProps {
  coachGender?: CoachGender;
  isBotMatch: boolean;
  opponentName?: string;
  avatar?: React.ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ResignConfirmDialog({
  isBotMatch,
  opponentName,
  avatar,
  onConfirm,
  onCancel,
  coachGender = 'male',
}: ResignConfirmDialogProps) {
  const [closing, setClosing] = useState(false);
  const closeTimerRef = useRef<number | null>(null);
  const closingRef = useRef(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useDialogFocusTrap(dialogRef);

  const requestCancel = React.useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      onCancel();
    }, 180);
  }, [onCancel]);

  // Native back gesture cancels the resignation confirmation.
  useMobileBack(() => {
    requestCancel();
    return true;
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        requestCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    };
  }, [requestCancel]);

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label="Confirm resignation"
      onPointerDown={requestCancel}
      className={`${closing ? 'pb-backdrop-exit' : 'pb-backdrop-enter'} fixed inset-0 z-[60] flex items-center justify-center bg-black/76 p-4 md:backdrop-blur-[2px]`}
    >
      <div
        ref={dialogRef}
        onPointerDown={(e) => e.stopPropagation()}
        className={`${closing ? 'pb-dialog-exit' : 'pb-dialog-enter'} w-full max-w-[368px] overflow-hidden rounded-[24px] border border-white/10 bg-[#262421] shadow-[0_24px_60px_rgba(0,0,0,0.65)]`}
      >
        {/* Header: close right, centered animated white flag + title */}
        <div className="relative px-5 pt-4 text-center">
          <button
            type="button"
            onClick={requestCancel}
            aria-label="Close resignation dialog"
            className="pb-m3-state absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full text-ink-dim hover:bg-white/[0.08] hover:text-ink"
          >
            <CloseIcon size={22} />
          </button>
          <div className="flex justify-center pt-1">
            <WhiteFlagEmblemIcon size={48} className="pb-flag-wave" />
          </div>
          <h2 className="mt-2.5 text-[23px] font-black leading-tight tracking-[-0.02em] text-white">
            Resign this game?
          </h2>
          <p className="mt-1 text-[13.5px] font-bold text-ink-muted">
            {isBotMatch ? `${opponentName ?? 'Opponent'} wins by resignation` : 'Opponent wins by resignation'}
          </p>
        </div>

        <div className="px-5 pb-5 pt-5">
          <div className="flex items-end gap-3.5 text-left">
            <div className="shrink-0">{avatar ?? <CoachAvatar gender={coachGender} size={64} />}</div>
            <ModalSpeechBubble>
              <p className="relative text-[13.5px] font-semibold leading-[1.35] text-[#262421]">
                Still have a plan? Keep playing — you can always resign on the next move.
              </p>
            </ModalSpeechBubble>
          </div>

          <div className="mt-5 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onConfirm}
              className="pb-btn-danger inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[10px] px-4 py-3 text-[15.5px] font-black"
            >
              <ResignIcon size={19} />
              <span>Resign game</span>
            </button>
            <button
              type="button"
              autoFocus
              data-autofocus="true"
              onClick={requestCancel}
              className="pb-btn-secondary inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[10px] px-4 py-2.5 text-[14.5px] font-extrabold"
            >
              {isBotMatch ? <BotGlyphIcon size={19} /> : <Users size={18} aria-hidden="true" />}
              <span>Keep playing</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Compact floating pill that brings the result card back after dismissing it. */
export function GameOverReopenChip({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="pb-chip-pop pb-press absolute left-1/2 top-2.5 z-20 inline-flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full border border-white/14 px-3.5 py-1.5 text-[12px] font-extrabold text-ink shadow-[0_4px_14px_rgba(0,0,0,0.4)] hover:bg-[#2f2d29]"
      style={{ backgroundColor: 'rgba(31, 30, 28, 0.95)' }}
    >
      <Eye size={15} aria-hidden="true" />
      <span>Show result</span>
    </button>
  );
}
