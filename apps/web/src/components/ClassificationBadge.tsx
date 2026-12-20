'use client';

import React, { useState } from 'react';
import { CLASSIFICATION_META, type MoveClassification } from '@project-brilliant/chess-core';

interface ClassificationBadgeProps {
  classification: MoveClassification;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  animate?: boolean;
}

const SIZE_PX = {
  sm: 22,
  md: 28,
  lg: 40,
} as const;

const BADGE_FILE: Record<MoveClassification, string> = {
  brilliant: 'brilliant',
  great: 'great',
  best: 'best',
  excellent: 'excellent',
  good: 'good',
  book: 'book',
  inaccuracy: 'inaccuracy',
  mistake: 'mistake',
  miss: 'miss',
  blunder: 'blunder',
};

/**
 * Move-classification medallion rendered from the supplied SVG badge set,
 * with a crisp flat-color symbol fallback if an icon fails to load.
 */
export function ClassificationBadge({
  classification,
  size = 'md',
  className = '',
  animate = false,
}: ClassificationBadgeProps) {
  const [failed, setFailed] = useState(false);
  const meta = CLASSIFICATION_META[classification];
  const boxPx = SIZE_PX[size];

  return (
    <span
      title={meta.label}
      aria-label={meta.label}
      style={{ width: boxPx, height: boxPx }}
      className={`inline-flex shrink-0 items-center justify-center ${animate ? 'pb-badge-pop' : ''} ${className}`}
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
          src={`/badges/${BADGE_FILE[classification]}.svg`}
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
