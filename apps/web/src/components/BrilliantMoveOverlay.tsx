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
/** Stage 1 hold duration (ms) for the "Tricky" board callout. */
export const TRICKY_CALLOUT_HOLD_MS = 960;
/** Stage 1 hold duration (ms) for the "Great" board callout (slightly brisker than Brilliant). */
export const GREAT_CALLOUT_HOLD_MS = 920;
/** Duration (ms) for the glyph to glide from square center into the corner badge. */
export const BRILLIANT_MORPH_MS = CHECKMATE_MORPH_MS;

export type MoveCalloutVariant = 'brilliant' | 'great' | 'tricky';

const VARIANT_CONFIG: Record<
  MoveCalloutVariant,
  { bg: string; pillColor: string; label: string; halfWidthSquares: number }
> = {
  brilliant: {
    bg: '#1BACA6',
    pillColor: '#13948f',
    label: 'Brilliant',
    halfWidthSquares: 0.7,
  },
  tricky: {
    bg: '#A855F7',
    pillColor: '#8B3FD9',
    label: 'Tricky',
    halfWidthSquares: 0.62,
  },
  great: {
    bg: '#5C8BB0',
    pillColor: '#467397',
    label: 'Great',
    halfWidthSquares: 0.58,
  },
};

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

/**
 * Exact white "!?" glyph from public/badges/tricky.svg on the same
 * `-4 -4 108 108` viewBox so it never clips and never shifts during the morph.
 */
function TrickyGlyphGroup() {
  return (
    <g transform="translate(6.8 6.8) scale(3.6)">
      <rect x="4.6" y="4.2" width="3.7" height="10.2" rx="1.3" fill="#FFFFFF" />
      <rect x="4.6" y="16.2" width="3.7" height="3.7" rx="1.3" fill="#FFFFFF" />
      <path
        d="M11.6 7.8C11.6 5.4 13.4 3.9 15.9 3.9C18.3 3.9 20.0 5.3 20.0 7.5C20.0 9.4 18.8 10.6 17.3 11.4C16.3 12.0 16.0 12.6 16.0 13.6V14.4H13.1V13.2C13.1 11.4 13.8 10.2 15.4 9.3C16.5 8.7 16.9 8.2 16.9 7.5C16.9 6.8 16.4 6.3 15.6 6.3C14.8 6.3 14.3 6.9 14.3 7.8H11.6Z"
        fill="#FFFFFF"
      />
      <rect x="12.7" y="16.2" width="3.7" height="3.7" rx="1.3" fill="#FFFFFF" />
    </g>
  );
}

interface BrilliantMoveOverlayProps {
  variant?: MoveCalloutVariant;
  square: string;
  orientation: Color;
  phase: 'intro' | 'settled';
  pillMounted: boolean;
  squarePx: number;
  badgeSizePx: number;
  reducedMotion?: boolean;
}

/**
 * Two-stage brilliant / tricky / great move board animation matching Chess.com:
 * 1. 'intro': rich translucent tile wash (#1BACA6 Brilliant, #A855F7 Tricky,
 *    #5C8BB0 Great) at ~80% opacity so the piece silhouette stays vaguely visible
 *    underneath, plus popping white "!!" / "!?" / "!" glyph and floating callout pill.
 * 2. 'settled': the glyph glides into the top-right square corner inside its
 *    circular medallion while the over-piece wash fades out to reveal the pure
 *    classification-colored tile underneath the piece (zero yellow tint).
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
      {/* Translucent colored wash above the piece (0.80 opacity so piece remains vaguely visible, like Chess.com) */}
      <div
        aria-hidden="true"
        data-brilliant-wash={variant === 'brilliant' ? 'true' : undefined}
        data-tricky-wash={variant === 'tricky' ? 'true' : undefined}
        data-great-wash={variant === 'great' ? 'true' : undefined}
        className="pb-mate-wash pointer-events-none absolute z-[12]"
        style={{
          left: `${cr.col * 12.5}%`,
          top: `${cr.row * 12.5}%`,
          width: '12.5%',
          height: '12.5%',
          backgroundColor: cfg.bg,
          backgroundImage: 'none',
          opacity: isIntro ? 0.8 : 0,
          transition: reducedMotion ? 'none' : 'opacity 460ms ease',
        }}
      />

      {/* Morphing glyph -> corner circular medallion */}
      <div
        data-move-badge="true"
        data-brilliant-badge={variant === 'brilliant' ? 'true' : undefined}
        data-tricky-badge={variant === 'tricky' ? 'true' : undefined}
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
            {variant === 'great' ? (
              <GreatGlyphGroup />
            ) : variant === 'tricky' ? (
              <TrickyGlyphGroup />
            ) : (
              <BrilliantGlyphGroup />
            )}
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
