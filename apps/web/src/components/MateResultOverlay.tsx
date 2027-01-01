'use client';

import React from 'react';
import type { Color } from '@project-brilliant/chess-core';

/** Stage 1 hold duration (ms) for the "Checkmate" / "Winner" board callout. */
export const CHECKMATE_CALLOUT_HOLD_MS = 1600;
/** Duration (ms) for icons to glide from square centers into the corner badges. */
export const CHECKMATE_MORPH_MS = 540;
/** Total unobstructed time (ms) before the post-game modal may cover the board. */
export const CHECKMATE_SEQUENCE_TOTAL_MS =
  CHECKMATE_CALLOUT_HOLD_MS + CHECKMATE_MORPH_MS + 360;

const WIN_BADGE_BG = '#81B64C';
const LOSS_BADGE_BG = '#DE2A2A';

const CHECKMATE_GLYPH_PATH =
  'M 16.0 48.0 Q 16.0 46.25 17.75 46.25 L 22.5 46.25 L 22.5 41.0 Q 22.5 39.25 24.25 39.25 L 28.25 39.25 Q 30.0 39.25 30.0 41.0 L 30.0 46.25 L 33.8 46.25 C 35.2 46.25 36.2 44.8 36.2 42.5 L 35.8 31.5 C 35.6 27.2 38.5 25.0 43.0 25.5 C 49.0 26.2 53.5 32.0 60.5 32.2 C 66.5 32.4 71.0 28.5 73.5 24.8 Q 74.5 23.5 76.2 23.5 L 78.2 23.5 Q 80.5 23.5 80.5 26.0 L 80.5 74.0 Q 80.5 76.5 78.2 76.5 L 76.2 76.5 Q 74.5 76.5 73.5 75.2 C 71.0 71.5 66.5 67.6 60.5 67.8 C 53.5 68.0 49.0 73.8 43.0 74.5 C 38.5 75.0 35.6 72.8 35.8 68.5 L 36.2 57.5 C 36.2 55.2 35.2 53.75 33.8 53.75 L 30.0 53.75 L 30.0 59.0 Q 30.0 60.75 28.25 60.75 L 24.25 60.75 Q 22.5 60.75 22.5 59.0 L 22.5 53.75 L 17.75 53.75 Q 16.0 53.75 16.0 52.0 Z M 44.4 40.2 A 4.6 4.6 0 1 0 53.6 40.2 A 4.6 4.6 0 1 0 44.4 40.2 Z M 44.4 59.8 A 4.6 4.6 0 1 0 53.6 59.8 A 4.6 4.6 0 1 0 44.4 59.8 Z';

const WINNER_CROWN_PATH =
  'M 27.5 61.5 Q 24.5 61.5 23.8 58.58 L 18.89 38.19 Q 18.0 34.5 21.13 36.65 L 31.79 43.95 Q 35.5 46.5 37.86 42.67 L 47.9 26.4 Q 50.0 23.0 52.1 26.4 L 62.14 42.67 Q 64.5 46.5 68.21 43.95 L 78.87 36.65 Q 82.0 34.5 81.11 38.19 L 76.2 58.58 Q 75.5 61.5 72.5 61.5 Z';

/**
 * White checkmate glyph on transparent background (from public/badges/checkmate.svg).
 * Kept on a 0 0 100 100 viewBox so its position never shifts during the badge morph.
 */
function CheckmateGlyphGroup() {
  return <path fillRule="evenodd" d={CHECKMATE_GLYPH_PATH} fill="#FFFFFF" />;
}

/** White winner crown + base bar group (centered vertically around y=50 inside the 0..100 box). */
function WinnerGlyphGroup() {
  return (
    <g transform="translate(0 2)">
      <path d={WINNER_CROWN_PATH} fill="#FFFFFF" />
      <rect x="24.5" y="66" width="51" height="7" rx="3.5" fill="#FFFFFF" />
    </g>
  );
}

/** Standalone winner glyph for the non-checkmate win corner badge. */
export function WinnerGlyphSvg({
  className,
  style,
}: {
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <svg viewBox="14 22 72 56" className={className} style={style} aria-hidden="true">
      <WinnerGlyphGroup />
    </svg>
  );
}

export function squareColRow(square: string, orientation: Color): { col: number; row: number } | null {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  return {
    col: orientation === 'white' ? file : 7 - file,
    row: orientation === 'white' ? 7 - rank : rank,
  };
}

/** Corner center in pixel offsets from board top-left (matches squareToPercentPosition). */
export function cornerCenterPx(
  col: number,
  row: number,
  squarePx: number,
  badgeSizePx: number
): { cx: number; cy: number } {
  const edgeMargin = 0.02;
  const visibleHalfRatio = squarePx > 0 ? (badgeSizePx * (100 / 108)) / (2 * squarePx) : 0.19;
  const xInSquare = col === 7 ? Math.min(0.94, 1 - edgeMargin - visibleHalfRatio) : 0.94;
  const yInSquare = row === 0 ? Math.max(0.06, edgeMargin + visibleHalfRatio) : 0.06;
  return { cx: (col + xInSquare) * squarePx, cy: (row + yInSquare) * squarePx };
}

export function CalloutPill({
  label,
  color,
  square,
  orientation,
  squarePx,
  exiting,
  delayMs,
  halfWidthSquares,
  fontScale,
}: {
  label: string;
  color: string;
  square: string;
  orientation: Color;
  squarePx: number;
  exiting: boolean;
  delayMs: number;
  halfWidthSquares?: number;
  fontScale?: number;
}) {
  const cr = squareColRow(square, orientation);
  if (!cr) return null;
  const { col, row } = cr;
  // Anchor near the square's top-right corner (matches Chess.com callout placement),
  // clamped horizontally so the pill never extends past the board's outer edges.
  const hw = halfWidthSquares ?? (label === 'Checkmate' ? 0.78 : 0.58);
  const scale = fontScale ?? (label === 'Checkmate' ? 0.21 : 0.2);
  const minFrac = hw / 8 + 0.012;
  const desiredFrac = (col + 0.95) / 8;
  const centerFrac = Math.min(1 - minFrac, Math.max(minFrac, desiredFrac));
  const topPct = Math.max(2.8, (row + 0.07) * 12.5);
  const fontPx = Math.max(11, Math.min(22, Math.round(squarePx * scale)));

  return (
    <div
      data-mate-pill={label.toLowerCase()}
      className="pointer-events-none absolute z-30 leading-none"
      style={{ left: `${centerFrac * 100}%`, top: `${topPct}%`, transform: 'translate(-50%, -50%)' }}
    >
      <div
        className={`flex items-center justify-center whitespace-nowrap rounded-full bg-white font-extrabold ${
          exiting ? 'pb-mate-pill-out' : 'pb-mate-pill-in'
        }`}
        style={{
          color,
          fontSize: fontPx,
          padding: `${Math.round(fontPx * 0.34)}px ${Math.round(fontPx * 0.82)}px`,
          boxShadow: '0 4px 14px rgba(0, 0, 0, 0.2), 0 1px 3px rgba(0, 0, 0, 0.12)',
          animationDelay: exiting ? '0ms' : `${delayMs}ms`,
          letterSpacing: '-0.01em',
        }}
      >
        {label}
      </div>
    </div>
  );
}

interface MateResultOverlayProps {
  winSquare: string;
  lossSquare: string;
  orientation: Color;
  phase: 'intro' | 'settled';
  pillsMounted: boolean;
  squarePx: number;
  badgeSizePx: number;
  reducedMotion?: boolean;
}

/**
 * Two-stage checkmate & winner board animation using the supplied checkmate.svg
 * and winner.svg medallions inline as pure vector <svg>:
 * 1. 'intro': white glyphs centered on the mated king's red tile and the winner's
 *    soft green glow, with "Checkmate" / "Winner" pills above.
 * 2. 'settled': the glyphs glide to the top-right king-square corners inside their
 *    colored circle backgrounds (the exact supplied medallion SVGs), positioned
 *    with pixel left/top/width/height and no persistent CSS transform or filter so
 *    they render razor-sharp at every size.
 */
export const MateResultOverlay = React.memo(function MateResultOverlay({
  winSquare,
  lossSquare,
  orientation,
  phase,
  pillsMounted,
  squarePx,
  badgeSizePx,
  reducedMotion = false,
}: MateResultOverlayProps) {
  const isIntro = phase === 'intro';
  const winCr = squareColRow(winSquare, orientation);
  const lossCr = squareColRow(lossSquare, orientation);
  const sq = squarePx > 0 ? squarePx : 80;
  // Glyph width inside the 100x100 viewBox is ~64.5 units; 0.68*sq gives a ~0.44*sq glyph.
  const introBoxPx = Math.round(sq * 0.68);

  const renderKing = (kind: 'win' | 'loss', cr: { col: number; row: number } | null) => {
    if (!cr) return null;
    const corner = cornerCenterPx(cr.col, cr.row, sq, badgeSizePx);
    const introCx = (cr.col + 0.5) * sq;
    const introCy = (cr.row + 0.5) * sq;
    const sizePx = isIntro ? introBoxPx : badgeSizePx;
    const centerX = isIntro ? introCx : corner.cx;
    const centerY = isIntro ? introCy : corner.cy;

    return (
      <div
        key={`mate-morph-${kind}`}
        data-mate-badge={kind}
        className="pb-mate-badge-morph pointer-events-none absolute z-[22] leading-none"
        style={{
          left: Math.round(centerX - sizePx / 2),
          top: Math.round(centerY - sizePx / 2),
          width: sizePx,
          height: sizePx,
          transition: reducedMotion
            ? 'none'
            : `left ${CHECKMATE_MORPH_MS}ms cubic-bezier(0.22, 1, 0.36, 1), top ${CHECKMATE_MORPH_MS}ms cubic-bezier(0.22, 1, 0.36, 1), width ${CHECKMATE_MORPH_MS}ms cubic-bezier(0.22, 1, 0.36, 1), height ${CHECKMATE_MORPH_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`,
        }}
      >
        <div
          className={`h-full w-full ${isIntro && !reducedMotion ? 'pb-mate-icon-pop' : ''}`}
          style={{
            animationDelay: isIntro ? (kind === 'win' ? '80ms' : '0ms') : '0ms',
          }}
        >
          <svg viewBox="-4 -4 108 108" className="block h-full w-full" aria-hidden="true">
            <circle
              cx="50"
              cy="50"
              r="50"
              fill={kind === 'win' ? WIN_BADGE_BG : LOSS_BADGE_BG}
              style={{
                opacity: isIntro ? 0 : 1,
                transition: reducedMotion ? 'none' : 'opacity 380ms ease 90ms',
              }}
            />
            {kind === 'win' ? <WinnerGlyphGroup /> : <CheckmateGlyphGroup />}
          </svg>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* High-opacity translucent red wash on the mated king's square (king stays vaguely visible, like Chess.com) */}
      {lossCr && (
        <div
          aria-hidden="true"
          data-mate-wash="loss"
          className="pb-mate-wash pointer-events-none absolute z-[12]"
          style={{
            left: `${lossCr.col * 12.5}%`,
            top: `${lossCr.row * 12.5}%`,
            width: '12.5%',
            height: '12.5%',
            backgroundColor: '#e5483d',
            opacity: isIntro ? 0.8 : 0,
            transition: reducedMotion ? 'none' : 'opacity 460ms ease',
          }}
        />
      )}

      {/* High-opacity translucent green wash on the winner's square (king stays vaguely visible, like Chess.com) */}
      {winCr && (
        <div
          aria-hidden="true"
          data-mate-wash="win"
          className="pb-mate-wash pointer-events-none absolute z-[12]"
          style={{
            left: `${winCr.col * 12.5}%`,
            top: `${winCr.row * 12.5}%`,
            width: '12.5%',
            height: '12.5%',
            backgroundColor: WIN_BADGE_BG,
            backgroundImage: 'none',
            opacity: isIntro ? 0.8 : 0,
            transition: reducedMotion ? 'none' : 'opacity 480ms ease',
          }}
        />
      )}

      {renderKing('loss', lossCr)}
      {renderKing('win', winCr)}

      {pillsMounted && (
        <>
          <CalloutPill
            label="Checkmate"
            color="#e23535"
            square={lossSquare}
            orientation={orientation}
            squarePx={sq}
            exiting={!isIntro}
            delayMs={40}
          />
          <CalloutPill
            label="Winner"
            color="#79b14a"
            square={winSquare}
            orientation={orientation}
            squarePx={sq}
            exiting={!isIntro}
            delayMs={120}
          />
        </>
      )}
    </>
  );
});
