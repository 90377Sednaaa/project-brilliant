'use client';

import React from 'react';

interface IconProps {
  size?: number;
  className?: string;
}

/**
 * Custom flat 2D vector icon set.
 *
 * Every glyph is drawn on a 24x24 grid with bold, integer-aligned geometry and
 * as few tiny strokes as possible so it rasterises crisply at 24px (and at
 * fractional Windows display scaling) without looking muddy or pixelated.
 */

function starPath(cx: number, cy: number, outer: number, inner: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (Math.PI / 5) * i - Math.PI / 2;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`);
  }
  return `M${pts.join('L')}Z`;
}

const STAR_CTA = starPath(12, 12.2, 5.8, 2.55);

interface AssetNavIconProps extends IconProps {
  src: string;
}

function AssetNavIcon({ src, size = 24, className = '' }: AssetNavIconProps) {
  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      draggable={false}
      style={{ width: size, height: size }}
      className={`block shrink-0 select-none object-contain ${className}`}
    />
  );
}

export function ReviewIcon({ size = 24, className = '' }: IconProps) {
  return <AssetNavIcon src="/icons/review.webp" size={size} className={className} />;
}

export function ImportIcon({ size = 24, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" shapeRendering="geometricPrecision" aria-hidden="true" className={className}>
      <path
        d="M3 14H7.6L9.1 16.6H14.9L16.4 14H21V18.4C21 19.8 19.8 21 18.4 21H5.6C4.2 21 3 19.8 3 18.4V14Z"
        fill="#6c665e"
        stroke="#141311"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M12 3V10" stroke="#8fcd55" strokeWidth="3.4" strokeLinecap="round" />
      <path
        d="M6.8 10.2H17.2L12 15.8L6.8 10.2Z"
        fill="#8fcd55"
        stroke="#8fcd55"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function PlayIcon({ size = 28, className = '' }: IconProps) {
  return <AssetNavIcon src="/icons/play.webp" size={size} className={className} />;
}

export function ThemesIcon({ size = 24, className = '' }: IconProps) {
  return <AssetNavIcon src="/icons/themes.webp" size={size} className={className} />;
}

export function SettingsIcon({ size = 24, className = '' }: IconProps) {
  return <AssetNavIcon src="/icons/settings.webp" size={size} className={className} />;
}

export function PuzzleIcon({ size = 24, className = '' }: IconProps) {
  return <AssetNavIcon src="/icons/puzzle.webp" size={size} className={className} />;
}

export function DailyPuzzleIcon({ size = 24, className = '' }: IconProps) {
  return <AssetNavIcon src="/icons/daily-puzzle.webp" size={size} className={className} />;
}

export function PuzzleRushIcon({ size = 24, className = '' }: IconProps) {
  return <AssetNavIcon src="/icons/puzzle-rush.webp" size={size} className={className} />;
}

export function CustomPuzzlesIcon({ size = 24, className = '' }: IconProps) {
  return <AssetNavIcon src="/icons/custom-puzzles.webp" size={size} className={className} />;
}

export function SurvivalIcon({ size = 24, className = '' }: IconProps) {
  return <AssetNavIcon src="/icons/survival.webp" size={size} className={className} />;
}

export function PassPlayIcon({ size = 24, className = '' }: IconProps) {
  return <AssetNavIcon src="/icons/pass-play.webp" size={size} className={className} />;
}

export function PlayFriendIcon({ size = 24, className = '' }: IconProps) {
  return <AssetNavIcon src="/icons/play-friend.webp" size={size} className={className} />;
}

export function LearnIcon({ size = 24, className = '' }: IconProps) {
  return <AssetNavIcon src="/icons/learn.webp" size={size} className={className} />;
}

export function HistoryIcon({ size = 24, className = '' }: IconProps) {
  return <AssetNavIcon src="/icons/history.webp" size={size} className={className} />;
}

export function OpeningsIcon({ size = 24, className = '' }: IconProps) {
  return <AssetNavIcon src="/icons/openings.webp" size={size} className={className} />;
}

export function GameReviewCtaIcon({ size = 24, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" shapeRendering="geometricPrecision" aria-hidden="true" className={className}>
      <circle cx="12" cy="12" r="9.6" fill="#fffdf5" />
      <path d={STAR_CTA} fill="#62a02f" />
    </svg>
  );
}

/** Supplied action glyphs: inline currentColor SVGs so hover/active states tint cleanly. */
export function GameReviewIcon({ size = 18, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" shapeRendering="geometricPrecision" aria-hidden="true" className={`shrink-0 ${className}`}>
      <path fillRule="evenodd" d="M 10.5 2.5 A 8 8 0 1 0 10.5 18.5 A 8 8 0 1 0 10.5 2.5 Z M 10.5 4.75 A 5.75 5.75 0 1 1 10.5 16.25 A 5.75 5.75 0 1 1 10.5 4.75 Z" />
      <path d="M 16.5 14.7 L 21.3 19.5 A 1.27 1.27 0 0 1 19.5 21.3 L 14.7 16.5 Z" />
      <circle cx="10.5" cy="8.1" r="1.7" />
      <path d="M 9.1 9.7 H 11.9 C 12.2 9.7 12.2 10.6 11.6 10.7 C 11.5 11.9 12.2 12.9 13.2 13.4 Q 13.6 13.5 13.6 13.9 V 14.2 Q 13.6 14.6 13.2 14.6 H 7.8 Q 7.4 14.6 7.4 14.2 V 13.9 Q 7.4 13.5 7.8 13.4 C 8.8 12.9 9.5 11.9 9.4 10.7 C 8.8 10.6 8.8 9.7 9.1 9.7 Z" />
    </svg>
  );
}

export function NewBotIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" shapeRendering="geometricPrecision" aria-hidden="true" className={`shrink-0 ${className}`}>
      <path d="M 10 6 A 2 2 0 0 1 14 6 V 10 H 18 A 2 2 0 0 1 18 14 H 14 V 18 A 2 2 0 0 1 10 18 V 14 H 6 A 2 2 0 0 1 6 10 H 10 Z" />
    </svg>
  );
}

export function RematchIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" shapeRendering="geometricPrecision" aria-hidden="true" className={`shrink-0 ${className}`}>
      <path d="M 5.04 17.05 A 8.6 8.6 0 1 0 5.81 6.03 L 4.91 5.16 Q 4.27 4.53 4.09 5.42 L 3.14 10.18 Q 2.97 11.06 3.84 10.85 L 8.57 9.74 Q 9.45 9.53 8.80 8.91 L 7.90 8.04 A 5.7 5.7 0 1 1 7.39 15.35 A 1.45 1.45 0 1 0 5.04 17.05 Z" />
    </svg>
  );
}

export function BotGlyphIcon({ size = 16, className = '' }: IconProps) {
  return <AssetNavIcon src="/icons/bot.svg" size={size} className={className} />;
}

export function StarGlyphIcon({ size = 14, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="#FBBF24" shapeRendering="geometricPrecision" aria-hidden="true" className={`shrink-0 ${className}`}>
      <path d="M 11.60 3.72 Q 12.00 2.80 12.40 3.72 L 14.25 8.04 Q 14.65 8.96 15.65 9.05 L 20.32 9.48 Q 21.32 9.57 20.56 10.23 L 17.04 13.33 Q 16.28 13.99 16.50 14.97 L 17.54 19.55 Q 17.76 20.53 16.90 20.02 L 12.86 17.61 Q 12.00 17.10 11.14 17.61 L 7.10 20.02 Q 6.24 20.53 6.46 19.55 L 7.50 14.97 Q 7.72 13.99 6.96 13.33 L 3.44 10.23 Q 2.68 9.57 3.68 9.48 L 8.35 9.05 Q 9.35 8.96 9.75 8.04 Z" />
    </svg>
  );
}

export function CheckmateIcon({ size = 20, className = '' }: IconProps) {
  return <AssetNavIcon src="/icons/checkmate.webp" size={size} className={className} />;
}

/** Supplied control glyphs: inline currentColor SVGs for uniform tinting and contrast. */
export function BackIcon({ size = 24, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" shapeRendering="geometricPrecision" aria-hidden="true" className={`shrink-0 ${className}`}>
      <path d="M 3.6 10.9 L 9.8 4.7 A 1.55 1.55 0 0 1 12.0 6.9 L 8.5 10.4 H 18.85 A 1.6 1.6 0 0 1 18.85 13.6 H 8.5 L 12.0 17.1 A 1.55 1.55 0 0 1 9.8 19.3 L 3.6 13.1 C 3.0 12.5 3.0 11.5 3.6 10.9 Z" />
    </svg>
  );
}

export function CloseIcon({ size = 18, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" shapeRendering="geometricPrecision" aria-hidden="true" className={`shrink-0 ${className}`}>
      <path d="M 16.57 5.1 A 1.65 1.65 0 0 1 18.9 7.43 L 14.33 12 L 18.9 16.57 A 1.65 1.65 0 0 1 16.57 18.9 L 12 14.33 L 7.43 18.9 A 1.65 1.65 0 0 1 5.1 16.57 L 9.67 12 L 5.1 7.43 A 1.65 1.65 0 0 1 7.43 5.1 L 12 9.67 Z" />
    </svg>
  );
}

export function HintIcon({ size = 20, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" shapeRendering="geometricPrecision" aria-hidden="true" className={`shrink-0 ${className}`}>
      <path d="M 12 2.25 C 15.59 2.25, 18.5 5.16, 18.5 8.75 C 18.5 11.15, 17.25 13.15, 15.8 14.35 C 15.25 14.8, 14.9 15.25, 14.9 15.75 Q 14.9 16.25, 14.4 16.25 H 9.6 Q 9.1 16.25, 9.1 15.75 C 9.1 15.25, 8.75 14.8, 8.2 14.35 C 6.75 13.15, 5.5 11.15, 5.5 8.75 C 5.5 5.16, 8.41 2.25, 12 2.25 Z" />
      <rect x="9.1" y="17.4" width="5.8" height="1.65" rx="0.825" />
      <path d="M 9.8 20.05 H 14.2 A 2.2 1.7 0 0 1 9.8 20.05 Z" />
    </svg>
  );
}

export function ResignIcon({ size = 20, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" shapeRendering="geometricPrecision" aria-hidden="true" className={`shrink-0 ${className}`}>
      <rect x="5" y="3.5" width="2" height="17" rx="1" />
      <path d="M 6.5 5.0 C 9.5 3.3, 12.5 3.5, 14.2 4.8 C 15.8 6.0, 17.4 5.9, 18.6 5.1 Q 19.5 4.5, 19.5 5.7 V 13.1 Q 19.5 13.9, 18.7 14.3 C 17.2 15.0, 15.5 15.0, 13.8 13.8 C 12.0 12.5, 9.2 12.4, 6.5 14.0 Z" />
    </svg>
  );
}

export function UndoIcon({ size = 20, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" shapeRendering="geometricPrecision" aria-hidden="true" className={`shrink-0 ${className}`}>
      <path d="M 9.5 8.25 H 14 A 6 6 0 0 1 14 20.25 H 9.5 A 1.25 1.25 0 0 1 9.5 17.75 H 14 A 3.5 3.5 0 0 0 14 10.75 H 9.5 V 13.8 Q 9.5 14.5 8.96 14.05 L 4.04 9.95 Q 3.35 9.5 4.04 9.05 L 8.96 4.95 Q 9.5 4.5 9.5 5.2 Z" />
    </svg>
  );
}

export function RedoIcon({ size = 14, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" shapeRendering="geometricPrecision" aria-hidden="true" className={`shrink-0 ${className}`}>
      <path d="M 14.5 8.25 H 10 A 6 6 0 0 0 10 20.25 H 14.5 A 1.25 1.25 0 0 0 14.5 17.75 H 10 A 3.5 3.5 0 0 1 10 10.75 H 14.5 V 13.8 Q 14.5 14.5 15.04 14.05 L 19.96 9.95 Q 20.65 9.5 19.96 9.05 L 15.04 4.95 Q 14.5 4.5 14.5 5.2 Z" />
    </svg>
  );
}


/** Two bold opposing vertical arrows for flipping the board (swap top and bottom). */
export function FlipBoardIcon({ size = 18, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" shapeRendering="geometricPrecision" aria-hidden="true" className={className}>
      <path
        d="M7.5 3.5L11.3 9.4H9.1V20.5H5.9V9.4H3.7L7.5 3.5Z"
        fill="#f1ede4"
        stroke="#f1ede4"
        strokeWidth="1"
        strokeLinejoin="round"
      />
      <path
        d="M16.5 20.5L12.7 14.6H14.9V3.5H18.1V14.6H20.3L16.5 20.5Z"
        fill="#f1ede4"
        stroke="#f1ede4"
        strokeWidth="1"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function FirstIcon({ size = 18, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" shapeRendering="geometricPrecision" aria-hidden="true" className={`shrink-0 ${className}`}>
      <rect x="4.5" y="4.5" width="3.3" height="15" rx="1.2" />
      <path d="M 17.6 4.7 C 17.0 4.1 16.0 4.1 15.4 4.7 L 9.5 10.9 C 8.9 11.5 8.9 12.5 9.5 13.1 L 15.4 19.3 C 16.0 19.9 17.0 19.9 17.6 19.3 L 18.6 18.3 C 19.2 17.7 19.2 16.7 18.6 16.1 L 14.7 12 L 18.6 7.9 C 19.2 7.3 19.2 6.3 18.6 5.7 Z" />
    </svg>
  );
}

export function LastIcon({ size = 18, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" shapeRendering="geometricPrecision" aria-hidden="true" className={`shrink-0 ${className}`}>
      <path d="M 6.4 4.7 C 7.0 4.1 8.0 4.1 8.6 4.7 L 14.5 10.9 C 15.1 11.5 15.1 12.5 14.5 13.1 L 8.6 19.3 C 8.0 19.9 7.0 19.9 6.4 19.3 L 5.4 18.3 C 4.8 17.7 4.8 16.7 5.4 16.1 L 9.3 12 L 5.4 7.9 C 4.8 7.3 4.8 6.3 5.4 5.7 Z" />
      <rect x="16.2" y="4.5" width="3.3" height="15" rx="1.2" />
    </svg>
  );
}

export function PrevIcon({ size = 18, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" shapeRendering="geometricPrecision" aria-hidden="true" className={`shrink-0 ${className}`}>
      <path d="M 15.6 4.6 C 15.0 4.0 14.0 4.0 13.4 4.6 L 7.1 10.9 C 6.5 11.5 6.5 12.5 7.1 13.1 L 13.4 19.4 C 14.0 20.0 15.0 20.0 15.6 19.4 L 16.6 18.4 C 17.2 17.8 17.2 16.8 16.6 16.2 L 12.4 12 L 16.6 7.8 C 17.2 7.2 17.2 6.2 16.6 5.6 Z" />
    </svg>
  );
}

export function NextIcon({ size = 18, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" shapeRendering="geometricPrecision" aria-hidden="true" className={`shrink-0 ${className}`}>
      <path d="M 8.4 4.6 C 9.0 4.0 10.0 4.0 10.6 4.6 L 16.9 10.9 C 17.5 11.5 17.5 12.5 16.9 13.1 L 10.6 19.4 C 10.0 20.0 9.0 20.0 8.4 19.4 L 7.4 18.4 C 6.8 17.8 6.8 16.8 7.4 16.2 L 11.6 12 L 7.4 7.8 C 6.8 7.2 6.8 6.2 7.4 5.6 Z" />
    </svg>
  );
}

export function PlayGlyphIcon({ size = 22, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" shapeRendering="geometricPrecision" aria-hidden="true" className={`shrink-0 ${className}`}>
      <path d="M 5.2 5.1 V 18.9 Q 5.2 20.6 6.8 19.7 L 19.4 12.95 Q 20.8 12 19.4 11.05 L 6.8 4.3 Q 5.2 3.4 5.2 5.1 Z" />
    </svg>
  );
}

export function PauseGlyphIcon({ size = 22, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" shapeRendering="geometricPrecision" aria-hidden="true" className={className}>
      <rect x="5.5" y="4" width="4.8" height="16" rx="1.8" fill="#a3dd63" />
      <rect x="13.7" y="4" width="4.8" height="16" rx="1.8" fill="#a3dd63" />
    </svg>
  );
}

/** Victory trophy emblem (36x36) — flat gold bowl with darker right-side shading and base band. */
export function TrophyEmblemIcon({ size = 36, className = '' }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      shapeRendering="geometricPrecision"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M9.5 8.5H6.2C4.7 8.5 3.6 9.8 3.8 11.3C4.2 14.8 6.5 17.6 10.2 18.2L10.8 15.2C8.6 14.8 7.1 13.3 6.9 11.5H9.5V8.5Z"
        fill="#D9930F"
      />
      <path
        d="M26.5 8.5H29.8C31.3 8.5 32.4 9.8 32.2 11.3C31.8 14.8 29.5 17.6 25.8 18.2L25.2 15.2C27.4 14.8 28.9 13.3 29.1 11.5H26.5V8.5Z"
        fill="#B87609"
      />
      <rect x="15" y="21.5" width="6" height="5.5" fill="#D9930F" />
      <rect x="18" y="21.5" width="3" height="5.5" fill="#B87609" />
      <path d="M11 27H25L26.5 30H9.5L11 27Z" fill="#FBBF24" />
      <path d="M18 27H25L26.5 30H18V27Z" fill="#D9930F" />
      <rect x="8.5" y="30" width="19" height="3" rx="1.2" fill="#8A5A0A" />
      <path
        d="M9 5.5H27V13.5C27 18.8 23.1 22.8 18 22.8C12.9 22.8 9 18.8 9 13.5V5.5Z"
        fill="#FBBF24"
      />
      <path
        d="M18 5.5H27V13.5C27 18.8 23.1 22.8 18 22.8V5.5Z"
        fill="#D9930F"
      />
      <rect x="8" y="4.5" width="20" height="3.2" rx="1.4" fill="#FDE68A" />
      <rect x="18" y="4.5" width="10" height="3.2" rx="1.2" fill="#FBBF24" />
      <rect x="11.6" y="10" width="2.6" height="6.8" rx="1.3" fill="#FDE68A" />
    </svg>
  );
}

/** Resignation white flag emblem (36x36) — bold cream banner with folded shadow and grounded pole. */
export function WhiteFlagEmblemIcon({ size = 36, className = '' }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      shapeRendering="geometricPrecision"
      aria-hidden="true"
      className={className}
    >
      <rect x="5" y="29.5" width="9" height="3" rx="1.5" fill="#57534C" />
      <rect x="7.8" y="5" width="3.2" height="25.5" rx="1.6" fill="#8C867B" />
      <circle cx="9.4" cy="5.2" r="2.1" fill="#C9C4BA" />
      <path
        d="M11 8.5C14.8 6.4 18.8 6.6 22 8.4C24.9 10.1 27.9 10.2 30.8 8.7V20.5C27.9 22 24.9 21.9 22 20.2C18.8 18.4 14.8 18.2 11 20.3V8.5Z"
        fill="#C9C4BA"
      />
      <path
        d="M11 8.5C14.5 6.6 17.8 6.6 20.5 7.7V19.5C17.8 18.4 14.5 18.4 11 20.3V8.5Z"
        fill="#F1EFE9"
      />
      <path d="M20.5 7.7L22.8 8.8V20.6L20.5 19.5V7.7Z" fill="#B5B0A6" />
      <rect x="10.4" y="8" width="1.2" height="12.6" fill="#141311" fillOpacity="0.22" />
    </svg>
  );
}

/** Defeat tilted crown emblem (36x36) — coral-red crown with danger-red inner shade. */
export function DefeatCrownIcon({ size = 36, className = '' }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      shapeRendering="geometricPrecision"
      aria-hidden="true"
      className={className}
    >
      <g transform="rotate(-10 18 19)">
        <path
          d="M5.5 23.5L7.5 11.5L13.5 16.5L18 9.5L22.5 16.5L28.5 11.5L30.5 23.5H5.5Z"
          fill="#CA3431"
        />
        <path
          d="M5.5 23.5L7.5 11.5L13.5 16.5L18 9.5V23.5H5.5Z"
          fill="#F27977"
        />
        <rect x="5" y="23.5" width="26" height="4.8" rx="1.6" fill="#8F2321" />
        <rect x="5" y="23.5" width="13" height="4.8" rx="1.6" fill="#A92A27" />
        <circle cx="7.5" cy="10.6" r="2.1" fill="#F8A5A3" />
        <circle cx="18" cy="8.5" r="2.3" fill="#F8A5A3" />
        <circle cx="28.5" cy="10.6" r="2.1" fill="#F27977" />
        <rect x="16.2" y="24.9" width="3.6" height="2" rx="1" fill="#F8A5A3" />
      </g>
    </svg>
  );
}

/** Draw handshake emblem (36x36) — cyan/teal geometric clasp matching draw tone. */
export function DrawHandshakeIcon({ size = 36, className = '' }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      shapeRendering="geometricPrecision"
      aria-hidden="true"
      className={className}
    >
      <path d="M2.5 13.5L7.5 10.5L11.5 18.5L6.5 21.5L2.5 13.5Z" fill="#E7FCFA" />
      <path d="M33.5 13.5L28.5 10.5L24.5 18.5L29.5 21.5L33.5 13.5Z" fill="#167F7B" />
      <path
        d="M28.2 11.2L22.5 10.2C20.9 9.9 19.4 10.5 18.3 11.6L14.8 15.2C14.1 15.9 14.2 17 15 17.6C15.7 18.2 16.8 18.1 17.5 17.4L20.1 14.7L25.8 19.8L28.2 11.2Z"
        fill="#1BACA6"
      />
      <path
        d="M7.8 11.2L14 10.2C15.4 10 16.8 10.4 17.8 11.4L25.2 18.6C26 19.4 26 20.6 25.2 21.4C24.5 22.1 23.4 22.2 22.6 21.5L22 22.6C21.3 23.7 19.9 24 18.9 23.2L18.1 24.1C17.4 24.9 16.1 25 15.2 24.2L14.3 24.9C13.4 25.6 12.1 25.5 11.4 24.6L7.8 19.5V11.2Z"
        fill="#56E3DC"
      />
      <path d="M18.2 19.4L21.3 22.2" stroke="#167F7B" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M15.4 21.2L18.2 23.7" stroke="#167F7B" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M12.6 22.8L15.1 24.6" stroke="#167F7B" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

/** Crisp 4-point sparkle burst (24x24) — flat gold star + companion diamonds. */
export function SparkleBurstIcon({ size = 24, className = '' }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      shapeRendering="geometricPrecision"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M11 2.5L13.1 8.9L19.5 11L13.1 13.1L11 19.5L8.9 13.1L2.5 11L8.9 8.9L11 2.5Z"
        fill="#FBBF24"
      />
      <path d="M11 11H19.5L13.1 13.1L11 19.5V11Z" fill="#D9930F" />
      <path d="M11 7.2L12 10L14.8 11L12 12L11 14.8L10 12L7.2 11L10 10L11 7.2Z" fill="#FDE68A" />
      <path d="M18.8 2.8L19.8 5.2L22.2 6.2L19.8 7.2L18.8 9.6L17.8 7.2L15.4 6.2L17.8 5.2L18.8 2.8Z" fill="#FDE68A" />
      <path d="M18.2 16.5L19 18.2L20.7 19L19 19.8L18.2 21.5L17.4 19.8L15.7 19L17.4 18.2L18.2 16.5Z" fill="#FBBF24" />
    </svg>
  );
}
