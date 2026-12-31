'use client';

import React from 'react';
import type { Color } from '@project-brilliant/chess-core';
import {
  CHECKMATE_MORPH_MS,
  CalloutPill,
  cornerCenterPx,
  squareColRow,
} from './MateResultOverlay';

/** Stage 1 hold duration (ms) for the "Brilliant" board callout. */
export const BRILLIANT_CALLOUT_HOLD_MS = 1150;
/** Stage 1 hold duration (ms) for the "Great" board callout (slightly brisker than Brilliant). */
export const GREAT_CALLOUT_HOLD_MS = 920;
/** Duration (ms) for the glyph to glide from square center into the corner badge. */
export const BRILLIANT_MORPH_MS = CHECKMATE_MORPH_MS;

const VARIANT_CONFIG = {
  brilliant: {
    bg: '#1BACA6',
    pillColor: '#13948f',
    label: 'Brilliant',
    halfWidthSquares: 0.7,
  },
  great: {
    bg: '#5C8BB0',
    pillColor: '#467397',
    label: 'Great',
    halfWidthSquares: 0.58,
  },
} as const;

/**
 * Exact white "!!" glyph from public/badges/brilliant.svg on the same
 * `-4 -4 108 108` viewBox so it never clips and never shifts during the morph.
 */
function BrilliantGlyphGroup() {
  return (
    <g transform="translate(6.8 6.8) scale(3.6)">
      <rect x="6.1" y="4.2" width="3.7" height="10.2" rx="1.2" fill="#FFFFFF" />
      <rect x="6.1" y="16.1" width="3.7" height="3.7" rx="1.2" fill="#FFFFFF" />
      <rect x="14.2" y="4.2" width="3.7" height="10.2" rx="1.2" fill="#FFFFFF" />
      <rect x="14.2" y="16.1" width="3.7" height="3.7" rx="1.2" fill="#FFFFFF" />
    </g>
  );
}

/**
 * Exact white "!" glyph from public/badges/great.svg on the same
 * `-4 -4 108 108` viewBox so it never clips and never shifts during the morph.
 */
function GreatGlyphGroup() {
  return (
    <g transform="translate(6.8 6.8) scale(3.6)">
      <rect x="9.9" y="4.2" width="4.2" height="10.4" rx="1.4" fill="#FFFFFF" />
      <rect x="9.9" y="16.2" width="4.2" height="3.7" rx="1.4" fill="#FFFFFF" />
    </g>
  );
}

interface BrilliantMoveOverlayProps {
  variant?: 'brilliant' | 'great';
  square: string;
  orientation: Color;
  phase: 'intro' | 'settled';
  pillMounted: boolean;
  squarePx: number;
  badgeSizePx: number;
  reducedMotion?: boolean;
}

/**
 * Two-stage brilliant / great move board animation matching MateResultOverlay:
 * 1. 'intro': flat tile wash (#1BACA6 for Brilliant, #5C8BB0 for Great) + popping
 *    white "!!" / "!" glyph centered on the destination square, with a floating
 *    callout pill above.
 * 2. 'settled': the glyph glides into the top-right square corner inside its
 *    circular medallion as the tile wash fades out, rendered as pure inline
 *    vector <svg> with no persistent CSS transform or filter.
 */
export const BrilliantMoveOverlay = React.memo(function BrilliantMoveOverlay({
  variant = 'brilliant',
  square,
  orientation,
  phase,
  pillMounted,
  squarePx,
  badgeSizePx,
  reducedMotion = false,
}: BrilliantMoveOverlayProps) {
  const cr = squareColRow(square, orientation);
  if (!cr) return null;

  const cfg = VARIANT_CONFIG[variant];
  const isIntro = phase === 'intro';
  const sq = squarePx > 0 ? squarePx : 80;
  const corner = cornerCenterPx(cr.col, cr.row, sq, badgeSizePx);
  const introBoxPx = Math.round(sq * 0.72);
  const introCx = (cr.col + 0.5) * sq;
  const introCy = (cr.row + 0.5) * sq;
  const sizePx = isIntro ? introBoxPx : badgeSizePx;
  const centerX = isIntro ? introCx : corner.cx;
  const centerY = isIntro ? introCy : corner.cy;

  return (
    <>
      {/* Solid flat tile wash on the destination square (above sliding piece.anim z-8, fades out when settled) */}
      <div
        aria-hidden="true"
        data-brilliant-wash={variant === 'brilliant' ? 'true' : undefined}
        data-great-wash={variant === 'great' ? 'true' : undefined}
        className="pb-mate-wash pointer-events-none absolute z-[12]"
        style={{
          left: `${cr.col * 12.5}%`,
          top: `${cr.row * 12.5}%`,
          width: '12.5%',
          height: '12.5%',
          backgroundColor: cfg.bg,
          backgroundImage: 'none',
          opacity: isIntro ? 1 : 0,
          transition: reducedMotion ? 'none' : 'opacity 460ms ease',
        }}
      />

      {/* Morphing glyph -> corner circular medallion */}
      <div
        data-move-badge="true"
        data-brilliant-badge={variant === 'brilliant' ? 'true' : undefined}
        data-great-badge={variant === 'great' ? 'true' : undefined}
        className="pb-mate-badge-morph pointer-events-none absolute z-20 leading-none"
        style={{
          left: Math.round(centerX - sizePx / 2),
          top: Math.round(centerY - sizePx / 2),
          width: sizePx,
          height: sizePx,
          transition: reducedMotion
            ? 'none'
            : `left ${BRILLIANT_MORPH_MS}ms cubic-bezier(0.22, 1, 0.36, 1), top ${BRILLIANT_MORPH_MS}ms cubic-bezier(0.22, 1, 0.36, 1), width ${BRILLIANT_MORPH_MS}ms cubic-bezier(0.22, 1, 0.36, 1), height ${BRILLIANT_MORPH_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`,
        }}
      >
        <div
          className={`h-full w-full ${isIntro && !reducedMotion ? 'pb-mate-icon-pop' : ''}`}
          aria-label={cfg.label}
        >
          <svg viewBox="-4 -4 108 108" className="block h-full w-full" aria-hidden="true">
            <circle
              cx="50"
              cy="50"
              r="50"
              fill={cfg.bg}
              style={{
                opacity: isIntro ? 0 : 1,
                transition: reducedMotion ? 'none' : 'opacity 380ms ease 90ms',
              }}
            />
            {variant === 'great' ? <GreatGlyphGroup /> : <BrilliantGlyphGroup />}
          </svg>
        </div>
      </div>

      {pillMounted && (
        <CalloutPill
          label={cfg.label}
          color={cfg.pillColor}
          square={square}
          orientation={orientation}
          squarePx={sq}
          exiting={!isIntro}
          delayMs={40}
          halfWidthSquares={cfg.halfWidthSquares}
          fontScale={0.2}
        />
      )}
    </>
  );
});
