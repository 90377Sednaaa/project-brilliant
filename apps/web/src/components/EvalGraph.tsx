'use client';

import React, { useId, useMemo, useRef, useState } from 'react';
import {
  CLASSIFICATION_META,
  formatScore,
  type GameReviewSummary,
} from '@project-brilliant/chess-core';
import { ClassificationBadge } from './ClassificationBadge';

interface EvalGraphProps {
  review: GameReviewSummary;
  currentPly: number;
  onSelectPly: (ply: number) => void;
}

/**
 * Monotone cubic Hermite spline (Fritsch-Carlson): passes strictly through every
 * data point with zero overshoot on sharp blunder spikes so key-moment dots and
 * the active scrubber dot always sit dead-center on the curve.
 */
function buildSmoothLine(
  points: Array<[number, number]>,
  minY: number,
  maxY: number
): string {
  const n = points.length;
  if (n === 0) return '';
  const clampY = (y: number) => Math.max(minY, Math.min(maxY, y));
  const ys = points.map((p) => clampY(p[1]));
  if (n === 1) return `M ${points[0]![0].toFixed(2)} ${ys[0]!.toFixed(2)}`;
  if (n === 2) {
    return `M ${points[0]![0].toFixed(2)} ${ys[0]!.toFixed(2)} L ${points[1]![0].toFixed(2)} ${ys[1]!.toFixed(2)}`;
  }

  const slopes: number[] = new Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    const dx = points[i + 1]![0] - points[i]![0];
    slopes[i] = dx > 1e-6 ? (ys[i + 1]! - ys[i]!) / dx : 0;
  }

  const m: number[] = new Array(n);
  m[0] = slopes[0]!;
  m[n - 1] = slopes[n - 2]!;
  for (let i = 1; i < n - 1; i++) {
    const d0 = slopes[i - 1]!;
    const d1 = slopes[i]!;
    m[i] = d0 * d1 <= 0 ? 0 : (d0 + d1) / 2;
  }

  for (let i = 0; i < n - 1; i++) {
    const d = slopes[i]!;
    if (Math.abs(d) < 1e-6) {
      m[i] = 0;
      m[i + 1] = 0;
    } else {
      const a = m[i]! / d;
      const b = m[i + 1]! / d;
      const h = Math.hypot(a, b);
      if (h > 3) {
        const s = 3 / h;
        m[i] = s * a * d;
        m[i + 1] = s * b * d;
      }
    }
  }

  let d = `M ${points[0]![0].toFixed(2)} ${ys[0]!.toFixed(2)}`;
  for (let i = 0; i < n - 1; i++) {
    const x0 = points[i]![0];
    const y0 = ys[i]!;
    const x1 = points[i + 1]![0];
    const y1 = ys[i + 1]!;
    const dx = (x1 - x0) / 3;
    const cp1x = x0 + dx;
    const cp1y = clampY(y0 + m[i]! * dx);
    const cp2x = x1 - dx;
    const cp2y = clampY(y1 - m[i + 1]! * dx);
    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)} ${cp2x.toFixed(2)} ${cp2y.toFixed(2)} ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  }
  return d;
}

/**
 * Interactive advantage chart: white area above the midline, deep charcoal below,
 * key-moment medallions, smooth pointer-scrubbing, and a live move readout.
 */
export const EvalGraph = React.memo(function EvalGraph({ review, currentPly, onSelectPly }: EvalGraphProps) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const [hoverPly, setHoverPly] = useState<number | null>(null);
  const scrubbingRef = useRef(false);

  const series = review.evalSeries;

  const model = useMemo(() => {
    const W = 360;
    const H = 94;
    const PAD_X = 10;
    const PAD_Y = 10;
    const innerW = W - PAD_X * 2;
    const innerH = H - PAD_Y * 2;
    const midY = H / 2;
    const maxPly = Math.max(1, series[series.length - 1]?.ply ?? series.length - 1);
    const toX = (ply: number) => PAD_X + (Math.max(0, Math.min(maxPly, ply)) / maxPly) * innerW;
    const toY = (barPct: number) => {
      const safe = Number.isFinite(barPct) ? Math.max(0, Math.min(100, barPct)) : 50;
      return H - PAD_Y - (safe / 100) * innerH;
    };
    const byPly = new Map(series.map((pt) => [pt.ply, pt]));
    const movesByPly = new Map(review.moves.map((m) => [m.ply, m]));
    const points = series.map((pt) => [toX(pt.ply), toY(pt.barPercent)] as [number, number]);
    const line = buildSmoothLine(points, PAD_Y, H - PAD_Y);
    const firstX = points[0]?.[0] ?? PAD_X;
    const lastX = points[points.length - 1]?.[0] ?? W - PAD_X;
    const area = `${line} L ${lastX.toFixed(1)} ${midY.toFixed(1)} L ${firstX.toFixed(1)} ${midY.toFixed(1)} Z`;
    return { W, H, PAD_X, PAD_Y, innerW, innerH, midY, maxPly, toX, toY, byPly, movesByPly, line, area };
  }, [series, review.moves]);

  if (series.length < 2) return null;

  const { W, H, PAD_X, PAD_Y, innerH, midY, maxPly, toX, toY, byPly, movesByPly, line, area } = model;
  const activePly = hoverPly ?? currentPly;
  const activePt =
    byPly.get(activePly) ??
    series[Math.max(0, Math.min(series.length - 1, activePly))] ??
    series[0];
  const activeMove = movesByPly.get(activePly);
  const activeX = toX(activePly);
  const activeY = activePt ? toY(activePt.barPercent) : midY;

  const plyFromClientX = (svg: SVGSVGElement, clientX: number): number => {
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return currentPly;
    const padPx = (PAD_X / W) * rect.width;
    const usable = Math.max(1, rect.width - padPx * 2);
    const rel = Math.max(0, Math.min(1, (clientX - rect.left - padPx) / usable));
    return Math.round(rel * maxPly);
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    scrubbingRef.current = true;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic events
    }
    const ply = plyFromClientX(e.currentTarget, e.clientX);
    setHoverPly(ply);
    onSelectPly(ply);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const ply = plyFromClientX(e.currentTarget, e.clientX);
    setHoverPly(ply);
    if (scrubbingRef.current) {
      onSelectPly(ply);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    scrubbingRef.current = false;
    if (e.pointerType !== 'mouse') {
      setHoverPly(null);
    }
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<SVGSVGElement>) => {
    const step = e.shiftKey ? 4 : 1;
    let next: number | null = null;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = Math.max(0, activePly - step);
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = Math.min(maxPly, activePly + step);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = maxPly;
    if (next === null) return;
    e.preventDefault();
    setHoverPly(next);
    onSelectPly(next);
  };

  const keyMoments = review.moves.filter(
    (m) =>
      m.classification === 'brilliant' ||
      m.classification === 'great' ||
      m.classification === 'tricky' ||
      m.classification === 'blunder' ||
      m.classification === 'miss'
  );

  return (
    <div className="pb-subcard rounded-[10px] p-2">
      <div className="mb-1.5 flex items-center justify-between gap-2 px-0.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-dim">
            Advantage
          </span>
          {activeMove && (
            <span className="inline-flex items-center gap-1 rounded-[4px] bg-white/[0.07] px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-ink-muted">
              <ClassificationBadge classification={activeMove.classification} sizePx={13} />
              <span>
                {Math.ceil(activeMove.ply / 2)}.{activeMove.color === 'black' ? '..' : ''}{' '}
                {activeMove.san}
              </span>
            </span>
          )}
        </div>
        {activePt && (
          <span
            key={formatScore(activePt.score)}
            className="pb-score-flip inline-flex min-w-[42px] items-center justify-center rounded-[5px] border border-white/10 bg-[#131210] px-1.5 py-0.5 font-mono text-[11px] font-extrabold tabular-nums text-ink"
          >
            {formatScore(activePt.score)}
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => {
          if (!scrubbingRef.current) setHoverPly(null);
        }}
        onKeyDown={handleKeyDown}
        onBlur={() => setHoverPly(null)}
        tabIndex={0}
        role="slider"
        aria-label="Game evaluation advantage graph"
        aria-orientation="horizontal"
        aria-valuemin={0}
        aria-valuemax={maxPly}
        aria-valuenow={activePly}
        aria-valuetext={
          activeMove
            ? `Move ${Math.ceil(activeMove.ply / 2)}${activeMove.color === 'black' ? '...' : '.'} ${activeMove.san}, evaluation ${activePt ? formatScore(activePt.score) : 'unknown'}`
            : `Move ${activePly}`
        }
        aria-describedby={`${uid}-help`}
        className="block h-auto w-full cursor-pointer touch-none overflow-hidden rounded-[7px] bg-[#191816] ring-1 ring-white/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7fbf45]"
      >
        <desc id={`${uid}-help`}>
          Use Left and Right arrow keys to step through moves, Shift for four moves, Home and End to jump.
        </desc>
        <defs>
          <clipPath id={`${uid}-top`}>
            <rect x="0" y="0" width={W} height={midY} />
          </clipPath>
          <clipPath id={`${uid}-bottom`}>
            <rect x="0" y={midY} width={W} height={H - midY} />
          </clipPath>
        </defs>

        {/* Background + subtle quadrant guides */}
        <rect x="0" y="0" width={W} height={H} fill="#1b1a18" />
        <line
          x1={PAD_X}
          y1={PAD_Y + innerH * 0.25}
          x2={W - PAD_X}
          y2={PAD_Y + innerH * 0.25}
          stroke="#ffffff"
          strokeOpacity="0.045"
          strokeWidth="1"
          strokeDasharray="3 3"
        />
        <line
          x1={PAD_X}
          y1={PAD_Y + innerH * 0.75}
          x2={W - PAD_X}
          y2={PAD_Y + innerH * 0.75}
          stroke="#ffffff"
          strokeOpacity="0.045"
          strokeWidth="1"
          strokeDasharray="3 3"
        />
        <line x1="0" y1={midY} x2={W} y2={midY} stroke="#3c3934" strokeWidth="1" />

        {/* Filled advantage regions (flat 2D fills — no gradients) */}
        <path d={area} fill="#f2efe8" fillOpacity="0.9" clipPath={`url(#${uid}-top)`} />
        <path d={area} fill="#141311" fillOpacity="0.9" clipPath={`url(#${uid}-bottom)`} />

        {/* Advantage curve */}
        <path
          d={line}
          fill="none"
          stroke="#7fbf45"
          strokeWidth="1.9"
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {/* Key moment dots (never clipped thanks to PAD_X/PAD_Y) */}
        {keyMoments.map((m) => {
          const pt = byPly.get(m.ply);
          if (!pt) return null;
          const isCurrent = m.ply === activePly;
          return (
            <circle
              key={m.ply}
              cx={toX(m.ply)}
              cy={toY(pt.barPercent)}
              r={isCurrent ? '4.1' : '3.2'}
              fill={CLASSIFICATION_META[m.classification].color}
              stroke="#141311"
              strokeWidth={isCurrent ? '1.6' : '1.3'}
            />
          );
        })}

        {/* Active ply scrubber line + dot (native SVG viewBox coordinates for exact alignment) */}
        <g transform={`translate(${activeX.toFixed(2)} 0)`}>
          <line
            x1={0}
            y1={PAD_Y - 5}
            x2={0}
            y2={H - PAD_Y + 5}
            stroke="#f3f0e9"
            strokeWidth="1.4"
            strokeOpacity="0.82"
          />
          <circle cx={0} cy={activeY} r="6.2" fill="#7fbf45" fillOpacity="0.22" />
          <circle cx={0} cy={activeY} r="3.9" fill="#7fbf45" stroke="#f3f0e9" strokeWidth="1.4" />
        </g>
      </svg>
    </div>
  );
});
