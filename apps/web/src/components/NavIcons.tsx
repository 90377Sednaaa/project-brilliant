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

/** Supplied action glyphs: Game Review, New Bot, Rematch, Bot, Star and Checkmate. */
export function GameReviewIcon({ size = 18, className = '' }: IconProps) {
  return <AssetNavIcon src="/icons/game-review.svg" size={size} className={className} />;
}

export function NewBotIcon({ size = 16, className = '' }: IconProps) {
  return <AssetNavIcon src="/icons/new-bot.svg" size={size} className={className} />;
}

export function RematchIcon({ size = 16, className = '' }: IconProps) {
  return <AssetNavIcon src="/icons/rematch.svg" size={size} className={className} />;
}

export function BotGlyphIcon({ size = 16, className = '' }: IconProps) {
  return <AssetNavIcon src="/icons/bot.svg" size={size} className={className} />;
}

export function StarGlyphIcon({ size = 14, className = '' }: IconProps) {
  return <AssetNavIcon src="/icons/star.svg" size={size} className={className} />;
}

export function CheckmateIcon({ size = 20, className = '' }: IconProps) {
  return <AssetNavIcon src="/icons/checkmate.webp" size={size} className={className} />;
}

/** Supplied control glyphs: back, close, hint, resign, undo, redo. */
export function BackIcon({ size = 24, className = '' }: IconProps) {
  return <AssetNavIcon src="/icons/back.svg" size={size} className={className} />;
}

export function CloseIcon({ size = 18, className = '' }: IconProps) {
  return <AssetNavIcon src="/icons/close.svg" size={size} className={className} />;
}

export function HintIcon({ size = 20, className = '' }: IconProps) {
  return <AssetNavIcon src="/icons/hint.svg" size={size} className={className} />;
}

export function ResignIcon({ size = 20, className = '' }: IconProps) {
  return <AssetNavIcon src="/icons/resign.svg" size={size} className={className} />;
}

export function UndoIcon({ size = 20, className = '' }: IconProps) {
  return <AssetNavIcon src="/icons/undo.svg" size={size} className={className} />;
}

export function RedoIcon({ size = 14, className = '' }: IconProps) {
  return <AssetNavIcon src="/icons/redo.svg" size={size} className={className} />;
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
  return <AssetNavIcon src="/icons/first-move.svg" size={size} className={className} />;
}

export function LastIcon({ size = 18, className = '' }: IconProps) {
  return <AssetNavIcon src="/icons/last-move.svg" size={size} className={className} />;
}

export function PrevIcon({ size = 18, className = '' }: IconProps) {
  return <AssetNavIcon src="/icons/previous-move.svg" size={size} className={className} />;
}

export function NextIcon({ size = 18, className = '' }: IconProps) {
  return <AssetNavIcon src="/icons/next-move.svg" size={size} className={className} />;
}

export function PlayGlyphIcon({ size = 22, className = '' }: IconProps) {
  return <AssetNavIcon src="/icons/play-glyph.svg" size={size} className={className} />;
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
