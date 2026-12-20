'use client';

import React from 'react';
import type { BotStars as BotStarCount } from '@project-brilliant/chess-core';

interface BotStarsProps {
  stars: BotStarCount | number;
  size?: number;
  className?: string;
  variant?: 'star' | 'crown';
}

const STAR_PATH =
  'M12 2.4L14.95 8.38L21.55 9.34L16.77 14L17.9 20.57L12 17.46L6.1 20.57L7.23 14L2.45 9.34L9.05 8.38L12 2.4Z';

const CROWN_PATH =
  'M3 18.5L5.2 7.2L9.8 11.4L12 5.4L14.2 11.4L18.8 7.2L21 18.5H3ZM4.5 20.5H19.5V22H4.5V20.5Z';

/**
 * Flat 2D 3-star or 3-crown indicator used across the Bot Picker and live match bar.
 * Clean borderless fills: gold (#f2c230) for earned/active marks, muted warm slate (#4c4842) for unearned.
 */
export function BotStars({ stars, size = 13, className = '', variant = 'star' }: BotStarsProps) {
  const safeStars = Math.max(0, Math.min(3, Math.floor(Number.isFinite(stars) ? stars : 0)));
  const path = variant === 'crown' ? CROWN_PATH : STAR_PATH;
  const noun = variant === 'crown' ? 'crowns' : 'stars';

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-[2px] ${className}`}
      role="img"
      aria-label={`${safeStars} out of 3 ${noun}`}
    >
      {[1, 2, 3].map((idx) => {
        const filled = idx <= safeStars;
        return (
          <svg
            key={idx}
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="none"
            shapeRendering="geometricPrecision"
            aria-hidden="true"
          >
            <path
              d={path}
              fill={filled ? '#f2c230' : '#4c4842'}
            />
          </svg>
        );
      })}
    </span>
  );
}
