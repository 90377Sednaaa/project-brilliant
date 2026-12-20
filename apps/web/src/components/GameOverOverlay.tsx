'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Check, Eye, Share2, Users } from 'lucide-react';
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
  onReview: () => void;
  onRematch: () => void;
  onChangeBot?: () => void;
  onPlayBots?: () => void;
  onDismiss: () => void;
  /** Copies the game PGN (or opens the native share sheet). */
  onShare?: () => void;
  /** Avatar shown beside the coach/bot speech bubble. */
  avatar?: React.ReactNode;
  coachGender?: CoachGender;
}

/** How long the classification badges shuffle before the outcome is revealed. */
const RESULT_EVAL_REVEAL_MS = 1350;
/** Cadence of the badge shuffle during the evaluating phase. */
const EVAL_SHUFFLE_MS = 165;

/**
 * Triples of classifications the loading state flips through (Great / Best /
 * Excellent / Brilliant … with the occasional blunder for suspense) before the
 * real result chips settle in.
 */
const EVAL_SHUFFLE_FRAMES: ReadonlyArray<
  readonly [MoveClassification, MoveClassification, MoveClassification]
> = [
  ['great', 'best', 'excellent'],
  ['brilliant', 'great', 'best'],
  ['excellent', 'brilliant', 'best'],
  ['best', 'great', 'excellent'],
  ['great', 'excellent', 'brilliant'],
  ['inaccuracy', 'mistake', 'blunder'],
  ['excellent', 'best', 'great'],
  ['brilliant', 'excellent', 'best'],
  ['best', 'brilliant', 'great'],
];

const PILL_ORDER: MoveClassification[] = [
  'brilliant',
  'great',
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
  { dx: -145, dy: 96, rot: -220, delay: 30, dur: 1120, color: '#FBBF24', w: 9, h: 5 },
  { dx: -102, dy: 128, rot: 190, delay: 80, dur: 1240, color: '#7FBF45', w: 7, h: 7 },
  { dx: -56, dy: 110, rot: -150, delay: 15, dur: 1050, color: '#56E3DC', w: 10, h: 5 },
  { dx: -18, dy: 138, rot: 260, delay: 105, dur: 1300, color: '#F1EFE9', w: 6, h: 6 },
  { dx: 24, dy: 112, rot: -240, delay: 55, dur: 1150, color: '#FBBF24', w: 8, h: 5 },
  { dx: 66, dy: 134, rot: 210, delay: 120, dur: 1260, color: '#A9D874', w: 7, h: 7 },
  { dx: 110, dy: 102, rot: -180, delay: 45, dur: 1090, color: '#56E3DC', w: 9, h: 5 },
  { dx: 146, dy: 122, rot: 290, delay: 95, dur: 1210, color: '#F1EFE9', w: 6, h: 6 },
  { dx: -124, dy: 72, rot: 140, delay: 140, dur: 980, color: '#A9D874', w: 8, h: 4 },
  { dx: 124, dy: 78, rot: -140, delay: 155, dur: 980, color: '#FDE68A', w: 8, h: 4 },
] as const;

function WinConfetti() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 h-[190px] overflow-hidden rounded-t-[16px]"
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
function AnimatedCount({ value }: { value: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (value <= 0) {
      setShown(0);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const duration = Math.min(440, 190 + value * 18);
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(Math.round(eased * value));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{shown}</>;
}

/**
 * Post-game result modal: Chess.com-inspired dark dialog that first shuffles
 * classification badges (Great / Best / Excellent …) back and forth as its
 * loading state, then reveals the outcome (custom flat-2D emblem, 64px avatar +
 * pure-white speech bubble, three dark stat cards with staggered entrance, and
 * tactile 3D CTAs).
 */
export function GameOverOverlay({
  summary,
  stats,
  showStars = false,
  stars = 0,
  isBotMatch,
  canReview,
  onReview,
  onRematch,
  onChangeBot,
  onPlayBots,
  onDismiss,
  onShare,
  avatar,
  coachGender = 'male',
}: GameOverOverlayProps) {
  const [shared, setShared] = useState(false);
  const [closing, setClosing] = useState(false);
  const [phase, setPhase] = useState<'evaluating' | 'result'>('evaluating');
  const [shuffleFrame, setShuffleFrame] = useState(0);
  const shareTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const closingRef = useRef(false);

  // Flip through classification badges for a beat before revealing the outcome.
  useEffect(() => {
    if (phase !== 'evaluating') return;
    const revealTimer = window.setTimeout(() => setPhase('result'), RESULT_EVAL_REVEAL_MS);
    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const shuffleTimer = reduceMotion
      ? null
      : window.setInterval(
          () => setShuffleFrame((frame) => (frame + 1) % EVAL_SHUFFLE_FRAMES.length),
          EVAL_SHUFFLE_MS
        );
    return () => {
      window.clearTimeout(revealTimer);
      if (shuffleTimer !== null) window.clearInterval(shuffleTimer);
    };
  }, [phase]);

  const evaluating = phase === 'evaluating';
  const shuffleSlot = EVAL_SHUFFLE_FRAMES[shuffleFrame % EVAL_SHUFFLE_FRAMES.length]!;

  const requestDismiss = React.useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      onDismiss();
    }, 180);
  }, [onDismiss]);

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
  const outcomeEmblem =
    summary.tone === 'win' ? (
      <TrophyEmblemIcon size={38} className="pb-emblem-pop shrink-0" />
    ) : summary.tone === 'draw' ? (
      <DrawHandshakeIcon size={36} className="pb-emblem-pop shrink-0" />
    ) : isResign ? (
      <WhiteFlagEmblemIcon size={36} className="pb-emblem-pop shrink-0" />
    ) : (
      <DefeatCrownIcon size={36} className="pb-emblem-pop shrink-0" />
    );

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

  const handleShare = () => {
    if (!onShare) return;
    onShare();
    setShared(true);
    if (shareTimerRef.current !== null) window.clearTimeout(shareTimerRef.current);
    shareTimerRef.current = window.setTimeout(() => setShared(false), 1600);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-busy={evaluating || undefined}
      aria-label={
        evaluating
          ? 'Game over: evaluating final position'
          : `Game over: ${summary.title}, ${summary.reason}`
      }
      onPointerDown={requestDismiss}
      className={`${closing ? 'pb-backdrop-exit' : 'pb-backdrop-enter'} fixed inset-0 z-[60] flex items-center justify-center bg-black/72 p-4 backdrop-blur-[2px] md:absolute md:z-40`}
    >
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className={`${closing ? 'pb-dialog-exit' : 'pb-dialog-enter'} relative max-h-full w-full max-w-[392px] overflow-y-auto rounded-[24px] border border-white/10 bg-[#262421] shadow-[0_24px_60px_rgba(0,0,0,0.65)]`}
      >
        {!evaluating && summary.tone === 'win' && <WinConfetti />}

        {/* Top utility bar: Share on left (once the result is revealed), Close X on right */}
        <div className="relative flex items-center justify-between px-3.5 pt-3">
          <div className="flex items-center gap-0.5">
            {!evaluating && (
              <button
                type="button"
                onClick={handleShare}
                disabled={!onShare}
                aria-label={shared ? 'PGN copied' : 'Share game PGN'}
                title={shared ? 'Copied!' : 'Share game'}
                className="pb-press flex h-9 w-9 items-center justify-center rounded-[8px] text-ink-dim transition-colors hover:bg-white/[0.08] hover:text-ink disabled:opacity-30"
              >
                {shared ? <Check size={19} className="pb-chip-pop text-[#a9d874]" /> : <Share2 size={19} />}
              </button>
            )}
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

        {evaluating ? (
          /* Phase 1: classification chips shuffle back and forth while the final result is read */
          <div className="px-5 pb-6 pt-1.5" aria-live="polite">
            <span className="sr-only">Evaluating final position…</span>
            {/* Preload every medallion so shuffled tiles never flash on first appearance. */}
            <div className="hidden" aria-hidden="true">
              {PILL_ORDER.map((classification) => (
                <ClassificationBadge key={classification} classification={classification} size="md" />
              ))}
            </div>
            <div aria-hidden="true" className="grid grid-cols-3 gap-2.5">
              {shuffleSlot.map((classification, idx) => {
                const meta = CLASSIFICATION_META[classification];
                return (
                  <div
                    key={idx}
                    className="flex min-w-0 flex-col items-center justify-center rounded-[10px] border border-white/[0.05] bg-[#312e2b] px-2 py-3"
                  >
                    <div
                      key={`${shuffleFrame}-${idx}`}
                      className="pb-eval-swap flex min-w-0 flex-col items-center justify-center gap-1.5"
                    >
                      <ClassificationBadge classification={classification} size="md" />
                      <span
                        className="max-w-full truncate text-[12px] font-bold leading-none"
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
        ) : (
          /* Phase 2: the actual outcome */
          <div className="pb-result-reveal">
            {/* Full-width centered emblem + title + subtitle */}
            <div className="relative -mt-1 px-5 text-center">
              <div className="flex items-center justify-center gap-2.5">
                {outcomeEmblem}
                <h2 className="text-[26px] font-black leading-[1.1] tracking-[-0.02em] text-white">
                  {summary.title}
                </h2>
              </div>
              <p className="mt-1.5 text-[14px] font-bold leading-none text-ink-muted">
                {summary.reason}
              </p>
              {showStars && (
                <div className="mt-2 flex justify-center">
                  <BotStars stars={stars} size={16} />
                </div>
              )}
            </div>

            {/* Body */}
            <div className="relative px-5 pb-5 pt-5">
              {/* 64px Avatar + crisp white speech bubble */}
              <div className="flex items-end gap-3.5 text-left">
                <div className="shrink-0">{avatar ?? <CoachAvatar gender={coachGender} size={64} />}</div>
                <ModalSpeechBubble>
                  <p className="relative text-[14px] font-semibold leading-[1.35] text-[#262421]">
                    {summary.tip}
                  </p>
                </ModalSpeechBubble>
              </div>

              {/* 3 horizontal dark stat cards: badge + big count on top, colored label below */}
              {pills.length > 0 && (
                <div className="mt-4 grid grid-cols-3 gap-2.5">
                  {pills.map(({ id, count }, idx) => {
                    const meta = CLASSIFICATION_META[id];
                    return (
                      <div
                        key={id}
                        style={{ animationDelay: `${110 + idx * 70}ms` }}
                        className="pb-stat-enter flex min-w-0 flex-col items-center justify-center gap-1.5 rounded-[10px] border border-white/[0.05] bg-[#312e2b] px-2 py-3 transition-colors hover:bg-[#383531]"
                      >
                        <div className="flex items-center justify-center gap-1.5">
                          <ClassificationBadge classification={id} size="sm" animate />
                          <span
                            className="font-mono text-[20px] font-black leading-none tabular-nums"
                            style={{ color: meta.textColor }}
                          >
                            <AnimatedCount value={count} />
                          </span>
                        </div>
                        <span
                          className="truncate text-[12px] font-bold leading-none"
                          style={{ color: meta.textColor }}
                        >
                          {meta.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Tall 3D green CTA + 2-column secondary actions */}
              <div className="mt-4 flex flex-col gap-2.5">
                <button
                  type="button"
                  disabled={!canReview}
                  onClick={onReview}
                  className="pb-btn-primary inline-flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-[10px] px-5 py-3.5 text-[18px] font-black tracking-[-0.015em] disabled:opacity-45"
                >
                  <GameReviewCtaIcon size={24} />
                  <span>Game Review</span>
                </button>
                <div className="grid w-full grid-cols-2 gap-2.5">
                  {isBotMatch ? (
                    <>
                      {onChangeBot && (
                        <button
                          type="button"
                          onClick={onChangeBot}
                          className="pb-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] px-3 py-2.5 text-[14.5px] font-extrabold"
                        >
                          <NewBotIcon size={20} />
                          <span>New Bot</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={onRematch}
                        className="pb-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] px-3 py-2.5 text-[14.5px] font-extrabold"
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
                        className="pb-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] px-3 py-2.5 text-[14.5px] font-extrabold"
                      >
                        <RematchIcon size={20} />
                        <span>New Game</span>
                      </button>
                      {onPlayBots && (
                        <button
                          type="button"
                          onClick={onPlayBots}
                          className="pb-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] px-3 py-2.5 text-[14.5px] font-extrabold"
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
        )}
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

  const requestCancel = React.useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      onCancel();
    }, 180);
  }, [onCancel]);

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
      className={`${closing ? 'pb-backdrop-exit' : 'pb-backdrop-enter'} fixed inset-0 z-[60] flex items-center justify-center bg-black/72 p-4 backdrop-blur-[2px]`}
    >
      <div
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
              <ResignIcon size={19} className="brightness-0 invert" />
              <span>Resign game</span>
            </button>
            <button
              type="button"
              autoFocus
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
