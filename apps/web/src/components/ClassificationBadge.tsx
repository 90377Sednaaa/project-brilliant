'use client';

import React, { useState } from 'react';
import { CLASSIFICATION_META, type MoveClassification } from '@project-brilliant/chess-core';

interface ClassificationBadgeProps {
  classification: MoveClassification;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  /** Explicit pixel size (overrides `size`) — used for board badges that scale with the square. */
  sizePx?: number;
  className?: string;
  animate?: boolean;
  /** Optional board-specific flag (kept clean/flat with no dark outline rim). */
  onBoard?: boolean;
}

const SIZE_PX = {
  xs: 20,
  sm: 25,
  md: 32,
  lg: 44,
} as const;

const BADGE_FILE: Record<MoveClassification, string> = {
  brilliant: 'brilliant.svg',
  great: 'great.svg',
  tricky: 'tricky.svg',
  best: 'best.svg',
  excellent: 'excellent.svg',
  good: 'good.svg',
  book: 'book.svg',
  inaccuracy: 'inaccuracy.svg',
  mistake: 'mistake.svg',
  miss: 'miss.svg',
  blunder: 'blunder.svg',
};

/**
 * Move-classification medallion rendered from the supplied SVG badge set,
 * with a crisp flat-color symbol fallback if an icon fails to load.
 */
export function ClassificationBadge({
  classification,
  size = 'md',
  sizePx,
  className = '',
  animate = false,
  onBoard = false,
}: ClassificationBadgeProps) {
  const [failed, setFailed] = useState(false);
  const meta = CLASSIFICATION_META[classification];
  const boxPx = sizePx ?? SIZE_PX[size];

  return (
    <span
      title={meta.label}
      aria-label={meta.label}
      style={{ width: boxPx, height: boxPx }}
      className={`inline-flex shrink-0 items-center justify-center ${
        onBoard ? 'rounded-full' : ''
      } ${animate ? 'pb-badge-pop' : ''} ${className}`}
    >
      {failed ? (
        <span
          aria-hidden="true"
          style={{
            width: boxPx,
            height: boxPx,
            backgroundColor: meta.color,
            fontSize: Math.max(9, Math.round(boxPx * 0.48)),
          }}
          className="inline-flex items-center justify-center rounded-full font-extrabold leading-none text-white"
        >
          {meta.symbol}
        </span>
      ) : (
        <img
          src={`/badges/${BADGE_FILE[classification]}`}
          alt=""
          aria-hidden="true"
          width={boxPx}
          height={boxPx}
          draggable={false}
          style={{ width: boxPx, height: boxPx }}
          className="block shrink-0 select-none object-contain"
          onError={() => setFailed(true)}
        />
      )}
    </span>
  );
}
