'use client';

import React from 'react';
import {
  evalToBarPercent,
  formatScore,
  type Color,
  type EngineScore,
} from '@project-brilliant/chess-core';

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
  const label = hasEval ? formatScore(score) : '—';
  const whiteAhead = hasEval ? (score.type === 'mate' ? score.value > 0 : score.value >= 0) : true;

  // When oriented as White, White fill scales from the bottom; when flipped as Black, from the top.
  const scaleY = whitePct / 100;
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
  isAnalyzing = false,
  hasEval = true,
  variant = 'default',
}: HorizontalEvalBarProps) {
  const rawPct = hasEval ? evalToBarPercent(score) : 50;
  const whitePct = Number.isFinite(rawPct) ? Math.max(0, Math.min(100, rawPct)) : 50;
  const label = hasEval ? formatScore(score) : '—';
  const whiteAhead = hasEval ? (score.type === 'mate' ? score.value > 0 : score.value >= 0) : true;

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
        {/* Crisp white fill anchored right (dark left / white right matching Chess.com Analysis) */}
        <div
          className="absolute inset-0 origin-right bg-[#f0eee9] transition-transform duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform"
          style={{ transform: `scaleX(${whitePct / 100})` }}
        />
        <span
          key={`${whiteAhead ? 'w' : 'b'}-${score.type}`}
          className={`pb-score-flip pointer-events-none absolute top-1/2 z-10 -translate-y-1/2 font-mono text-[11px] font-extrabold leading-none tabular-nums tracking-[-0.02em] ${
            whiteAhead ? 'right-2 text-[#1f1e1c]' : 'left-2 text-[#f0eee9]'
          }`}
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
          className="absolute inset-0 origin-right bg-[#f0eee9] transition-transform duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform"
          style={{ transform: `scaleX(${whitePct / 100})` }}
        />
      </div>
    </div>
  );
});
