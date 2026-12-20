'use client';

import React from 'react';

interface BrilliantLogoProps {
  compact?: boolean;
  size?: number;
  subtitle?: boolean;
  className?: string;
}

/**
 * Project Brilliant brand emblem: custom rounded teal squircle with two white
 * pawns forming `!!`, served from the optimized `/icons/logo.webp` asset.
 * Wordmark and gap scale proportionally with `size` for consistent Desktop & Mobile branding.
 */
export function BrilliantLogo({
  compact = false,
  size = 46,
  subtitle: _subtitle = false,
  className = '',
}: BrilliantLogoProps) {
  const gapPx = size >= 40 ? 10 : size >= 32 ? 8 : 7;
  const titlePx = Math.max(14, Math.min(18, Math.round(size * 0.37)));

  return (
    <div
      style={{ gap: compact ? 0 : gapPx }}
      className={`inline-flex shrink-0 items-center select-none ${className}`}
    >
      <img
        src="/icons/logo.webp"
        alt=""
        aria-hidden="true"
        width={size}
        height={size}
        draggable={false}
        style={{ width: size, height: size }}
        className="block shrink-0 select-none object-contain"
      />
      {!compact && (
        <span
          style={{ fontSize: titlePx }}
          className="whitespace-nowrap font-extrabold leading-none tracking-[-0.03em] text-ink"
        >
          Project Brilliant
        </span>
      )}
    </div>
  );
}
