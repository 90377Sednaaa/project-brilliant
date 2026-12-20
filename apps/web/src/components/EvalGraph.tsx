'use client';

import React, { useId, useMemo, useRef, useState } from 'react';
import {
  CLASSIFICATION_META,
  formatScore,
  type GameReviewSummary,
} from '@project-brilliant/chess-core';

interface EvalGraphProps {
  review: GameReviewSummary;
  currentPly: number;
  onSelectPly: (ply: number) => void;
}

function mid(a: [number, number], b: [number, number]): [number, number] {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

function buildSmoothLine(points: Array<[number, number]>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0]![0]} ${points[0]![1]}`;
  let d = `M ${points[0]![0].toFixed(1)} ${points[0]![1].toFixed(1)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const cur = points[i]!;
    const next = points[i + 1]!;
    const m = mid(cur, next);
    d += ` Q ${cur[0].toFixed(1)} ${cur[1].toFixed(1)} ${m[0].toFixed(1)} ${m[1].toFixed(1)}`;
  }
  const last = points[points.length - 1]!;
  d += ` L ${last[0].toFixed(1)} ${last[1].toFixed(1)}`;
  return d;
}

/**
 * Interactive advantage chart: white area above the midline, deep charcoal below,
 * key-moment medallions, smooth pointer-scrubbing, and a live move readout.
 */
export function EvalGraph({ review, currentPly, onSelectPly }: EvalGraphProps) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const [hoverPly, setHoverPly] = useState<number | null>(null);
  const scrubbingRef = useRef(false);

  const series = review.evalSeries;

  const model = useMemo(() => {
    const W = 360;
    const H = 82;
    const PAD_X = 6;
    const innerW = W - PAD_X * 2;
    const midY = H / 2;
    const maxPly = Math.max(1, series[series.length - 1]?.ply ?? series.length - 1);
    const toX = (ply: number) => PAD_X + (Math.max(0, Math.min(maxPly, ply)) / maxPly) * innerW;
    const toY = (barPct: number) => {
      const safe = Number.isFinite(barPct) ? Math.max(0, Math.min(100, barPct)) : 50;
      return H - (safe / 100) * H;
    };
    const byPly = new Map(series.map((pt) => [pt.ply, pt]));
    const movesByPly = new Map(review.moves.map((m) => [m.ply, m]));
    const points = series.map((pt) => [toX(pt.ply), toY(pt.barPercent)] as [number, number]);
    const line = buildSmoothLine(points);
    const firstX = points[0]?.[0] ?? PAD_X;
    const lastX = points[points.length - 1]?.[0] ?? W - PAD_X;
    const area = `${line} L ${lastX.toFixed(1)} ${midY} L ${firstX.toFixed(1)} ${midY} Z`;
    return { W, H, PAD_X, innerW, midY, maxPly, toX, toY, byPly, movesByPly, line, area };
  }, [series, review.moves]);

  if (series.length < 2) return null;

  const { W, H, PAD_X, innerW, midY, maxPly, toX, toY, byPly, movesByPly, line, area } = model;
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
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
  };

  const keyMoments = review.moves.filter(
    (m) =>
      m.classification === 'brilliant' ||
      m.classification === 'great' ||
      m.classification === 'blunder' ||
      m.classification === 'miss'
  );

  return (
    <div className="pb-subcard rounded-[10px] p-2">
      <div className="mb-1 flex items-center justify-between gap-2 px-0.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-dim">
            Advantage
          </span>
          {activeMove && (
            <span className="inline-flex items-center gap-1 rounded-[4px] bg-white/[0.07] px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-ink-muted">
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: CLASSIFICATION_META[activeMove.classification].color }}
              />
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
        role="img"
        aria-label="Game evaluation advantage graph. Click or drag to scrub through moves."
        className="block h-auto w-full cursor-pointer touch-none overflow-hidden rounded-[6px] bg-[#191816] ring-1 ring-black/40"
      >
        <defs>
          <clipPath id={`${uid}-top`}>
            <rect x="0" y="0" width={W} height={midY} />
          </clipPath>
          <clipPath id={`${uid}-bottom`}>
            <rect x="0" y={midY} width={W} height={midY} />
          </clipPath>
        </defs>

        <rect x="0" y="0" width={W} height={H} fill="#1b1a18" />
        <line x1="0" y1={midY} x2={W} y2={midY} stroke="#34312d" strokeWidth="1" />

        <path d={area} fill="#e9e6df" clipPath={`url(#${uid}-top)`} />
        <path d={area} fill="#121110" clipPath={`url(#${uid}-bottom)`} />

        <path
          d={line}
          fill="none"
          stroke="#27c6bb"
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {keyMoments.map((m) => {
          const pt = byPly.get(m.ply);
          if (!pt) return null;
          return (
            <circle
              key={m.ply}
              cx={toX(m.ply)}
              cy={toY(pt.barPercent)}
              r={m.ply === activePly ? '4.2' : '3.3'}
              fill={CLASSIFICATION_META[m.classification].color}
              stroke="#121110"
              strokeWidth={m.ply === activePly ? '1.6' : '1.1'}
            />
          );
        })}

        <g
          style={{
            transform: `translateX(${activeX}px)`,
            transition: scrubbingRef.current ? 'none' : 'transform 130ms cubic-bezier(0.2, 0.8, 0.2, 1)',
          }}
        >
          <line x1={0} y1={0} x2={0} y2={H} stroke="#f3f0e9" strokeWidth="1.5" strokeOpacity="0.85" />
          <circle cx={0} cy={activeY} r="4.2" fill="#27c6bb" stroke="#f3f0e9" strokeWidth="1.4" />
        </g>
      </svg>
    </div>
  );
}
