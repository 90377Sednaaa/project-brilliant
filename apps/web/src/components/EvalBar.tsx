'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  evalToBarPercent,
  formatScore,
  type Color,
  type EngineScore,
} from '@project-brilliant/chess-core';
import { usePrefersReducedMotion } from '@/lib/use-reduced-motion';

/**
 * Time constant (ms) for exponential smoothing of the eval bar fill.
 * ~63% of a change completes in 250ms and ~95% in ~750ms. Because smoothing is
 * frame-rate independent and never resets velocity when a new Stockfish line
 * arrives, bursts of depth updates blend into one continuous glide instead of
 * snapping from value to value like a front-loaded ease-out transition.
 */
const EVAL_SMOOTHING_TAU_MS = 250;
const EVAL_SETTLE_EPSILON = 0.015;

function useSmoothEvalPercent(targetPct: number): number {
  const reducedMotion = usePrefersReducedMotion();
  const clampedTarget = Number.isFinite(targetPct) ? Math.max(0, Math.min(100, targetPct)) : 50;
  const [displayPct, setDisplayPct] = useState(clampedTarget);
  const currentRef = useRef(clampedTarget);
  const targetRef = useRef(clampedTarget);
  const rafRef = useRef<number | null>(null);

  targetRef.current = clampedTarget;

  useEffect(() => {
    const stop = () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };

    if (reducedMotion) {
      stop();
      currentRef.current = targetRef.current;
      setDisplayPct(targetRef.current);
      return undefined;
    }

    stop();
    if (Math.abs(targetRef.current - currentRef.current) < EVAL_SETTLE_EPSILON) {
      currentRef.current = targetRef.current;
      setDisplayPct(targetRef.current);
      return undefined;
    }

    let lastTime: number | null = null;
    const step = (now: number) => {
      const dt = lastTime === null ? 16.67 : Math.min(64, Math.max(0, now - lastTime));
      lastTime = now;
      const target = targetRef.current;
      const diff = target - currentRef.current;
      if (Math.abs(diff) < EVAL_SETTLE_EPSILON) {
        currentRef.current = target;
        setDisplayPct(target);
        rafRef.current = null;
        return;
      }
      const alpha = 1 - Math.exp(-dt / EVAL_SMOOTHING_TAU_MS);
      const next = currentRef.current + diff * alpha;
      currentRef.current = next;
      setDisplayPct(next);
      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
    return stop;
  }, [clampedTarget, reducedMotion]);

  return displayPct;
}

interface EvalBarProps {
  score: EngineScore;
  orientation: Color;
  isAnalyzing?: boolean;
  hasEval?: boolean;
  /** Flush-left 12px mobile variant (pure dark charcoal + pure white, no text or outer border). */
  slim?: boolean;
}

/**
 * Animated vertical white-and-charcoal Stockfish Evaluation Bar that flips cleanly
 * with board orientation. Pure neutral contrast with zero cyan seam or glow.
 */
export const EvalBar = React.memo(function EvalBar({
  score,
  orientation,
  isAnalyzing = false,
  hasEval = true,
  slim = false,
}: EvalBarProps) {
  const rawPct = hasEval ? evalToBarPercent(score) : 50;
  const whitePct = Number.isFinite(rawPct) ? Math.max(0, Math.min(100, rawPct)) : 50;
  const smoothPct = useSmoothEvalPercent(whitePct);
  const label = hasEval ? formatScore(score) : '—';
  const whiteAhead = hasEval ? (score.type === 'mate' ? score.value > 0 : score.value >= 0) : true;

  // When oriented as White, White fill scales from the bottom; when flipped as Black, from the top.
  const scaleY = smoothPct / 100;
  const whiteStyle: React.CSSProperties =
    orientation === 'white'
      ? { bottom: 0, height: '100%', transformOrigin: 'bottom', transform: `scaleY(${scaleY})` }
      : { top: 0, height: '100%', transformOrigin: 'top', transform: `scaleY(${scaleY})` };

  const labelOnTop =
    (orientation === 'white' && !whiteAhead) || (orientation === 'black' && whiteAhead);
  const labelDarkText = whiteAhead;

  if (slim) {
    return (
      <div
        role="meter"
        aria-label="Position evaluation"
        aria-valuemin={-100}
        aria-valuemax={100}
        aria-valuenow={Math.round(whitePct * 2 - 100)}
        aria-valuetext={label}
        aria-busy={isAnalyzing || undefined}
        className="relative h-full w-[12px] shrink-0 select-none overflow-hidden bg-[#403d39]"
      >
        <div
          key={orientation}
          data-eval-fill="white"
          className="pb-eval-fill absolute inset-x-0 bg-[#f0eee9]"
          style={whiteStyle}
        />
      </div>
    );
  }

  return (
    <div
      role="meter"
      aria-label="Position evaluation"
      aria-valuemin={-100}
      aria-valuemax={100}
      aria-valuenow={Math.round(whitePct * 2 - 100)}
      aria-valuetext={label}
      aria-busy={isAnalyzing || undefined}
      className="relative h-full w-8 shrink-0 select-none overflow-hidden rounded-[7px] border border-white/10 bg-[#403d39] sm:w-9"
    >
      {/* Dark side base */}
      <div className="absolute inset-0 bg-[#403d39]" />

      {/* Crisp white side fill — zero cyan seam */}
      <div
        key={orientation}
        data-eval-fill="white"
        className="pb-eval-fill absolute inset-x-0 bg-[#f0eee9]"
        style={whiteStyle}
      />

      <div
        key={`${labelOnTop ? 'top' : 'bot'}-${whiteAhead ? 'w' : 'b'}-${score.type}`}
        className={`pb-score-flip absolute inset-x-0 z-10 flex justify-center px-0.5 font-mono text-[10px] font-extrabold leading-none tabular-nums tracking-[-0.04em] transition-colors duration-200 ${
          labelOnTop ? 'top-1.5' : 'bottom-1.5'
        } ${labelDarkText ? 'text-[#262421]' : 'text-[#f0eee9]'}`}
      >
        <span>{label}</span>
      </div>
    </div>
  );
});

interface HorizontalEvalBarProps {
  score: EngineScore;
  orientation?: Color;
  isAnalyzing?: boolean;
  hasEval?: boolean;
  /**
   * 'default': label header row + compact horizontal bar.
   * 'embedded': Chess.com mobile Analysis bar — 22px tall, dark charcoal left / crisp white right,
   * score label embedded cleanly inside the winning side, zero cyan.
   */
  variant?: 'default' | 'embedded';
}

/**
 * Compact horizontal Stockfish evaluation bar for mobile/tablet layouts.
 * Pure dark charcoal & crisp white with zero cyan seam.
 */
export const HorizontalEvalBar = React.memo(function HorizontalEvalBar({
  score,
  orientation = 'white',
  isAnalyzing = false,
  hasEval = true,
  variant = 'default',
}: HorizontalEvalBarProps) {
  const rawPct = hasEval ? evalToBarPercent(score) : 50;
  const whitePct = Number.isFinite(rawPct) ? Math.max(0, Math.min(100, rawPct)) : 50;
  const smoothPct = useSmoothEvalPercent(whitePct);
  const label = hasEval ? formatScore(score) : '—';
  const whiteAhead = hasEval ? (score.type === 'mate' ? score.value > 0 : score.value >= 0) : true;
  const fillOrigin = orientation === 'black' ? 'origin-left' : 'origin-right';
  const labelOnRight = (orientation === 'white' && whiteAhead) || (orientation === 'black' && !whiteAhead);

  if (variant === 'embedded') {
    return (
      <div
        role="meter"
        aria-label="Position evaluation"
        aria-valuemin={-100}
        aria-valuemax={100}
        aria-valuenow={Math.round(whitePct * 2 - 100)}
        aria-valuetext={label}
        aria-busy={isAnalyzing || undefined}
        className="relative h-[22px] w-full select-none overflow-hidden rounded-[4px] bg-[#403d39]"
      >
        {/* Crisp white fill anchored right for White orientation, left when flipped to Black */}
        <div
          key={orientation}
          data-eval-fill="white"
          className={`pb-eval-fill absolute inset-0 ${fillOrigin} bg-[#f0eee9]`}
          style={{ transform: `scaleX(${smoothPct / 100})` }}
        />
        <span
          key={`${orientation}-${whiteAhead ? 'w' : 'b'}-${score.type}`}
          className={`pb-score-flip pointer-events-none absolute top-1/2 z-10 -translate-y-1/2 font-mono text-[11px] font-extrabold leading-none tabular-nums tracking-[-0.02em] ${
            labelOnRight ? 'right-2' : 'left-2'
          } ${whiteAhead ? 'text-[#1f1e1c]' : 'text-[#f0eee9]'}`}
        >
          {label}
        </span>
      </div>
    );
  }

  return (
    <div
      role="meter"
      aria-label="Position evaluation"
      aria-valuemin={-100}
      aria-valuemax={100}
      aria-valuenow={Math.round(whitePct * 2 - 100)}
      aria-valuetext={label}
      aria-busy={isAnalyzing || undefined}
      className="w-full select-none"
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="text-[10.5px] font-bold uppercase tracking-[0.06em] text-ink-muted">
          Stockfish 19 Lite
        </span>
        <span
          key={`${whiteAhead ? 'w' : 'b'}-${score.type}`}
          className="pb-score-flip font-mono text-[12px] font-bold leading-none tabular-nums tracking-[-0.02em] text-ink"
        >
          {label}
        </span>
      </div>
      <div className="relative h-2.5 w-full overflow-hidden rounded-full border border-white/10 bg-[#403d39]">
        <div
          key={orientation}
          data-eval-fill="white"
          className={`pb-eval-fill absolute inset-0 ${fillOrigin} bg-[#f0eee9]`}
          style={{ transform: `scaleX(${smoothPct / 100})` }}
        />
      </div>
    </div>
  );
});
