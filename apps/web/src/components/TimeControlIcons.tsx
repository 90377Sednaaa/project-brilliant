'use client';

import React from 'react';

export type TimeControlCategory = 'bullet' | 'blitz' | 'rapid' | 'classical';

export interface TimeControlPreset {
  id: string;
  category: TimeControlCategory;
  label: string;
  /** Starting clock per side in seconds (0 when unlimited). */
  initialSec: number;
  /** Fischer increment per move in seconds. */
  incrementSec: number;
  unlimited?: boolean;
}

export const TIME_CONTROL_CATEGORIES: Array<{
  id: TimeControlCategory;
  label: string;
  subtitle?: string;
}> = [
  { id: 'bullet', label: 'Bullet' },
  { id: 'blitz', label: 'Blitz' },
  { id: 'rapid', label: 'Rapid' },
  { id: 'classical', label: 'Classical', subtitle: 'Long & untimed' },
];

export const TIME_CONTROL_PRESETS: TimeControlPreset[] = [
  // Bullet
  { id: 'bullet-1-0', category: 'bullet', label: '1 min', initialSec: 60, incrementSec: 0 },
  { id: 'bullet-1-1', category: 'bullet', label: '1 + 1', initialSec: 60, incrementSec: 1 },
  { id: 'bullet-2-1', category: 'bullet', label: '2 + 1', initialSec: 120, incrementSec: 1 },
  // Blitz
  { id: 'blitz-3-0', category: 'blitz', label: '3 min', initialSec: 180, incrementSec: 0 },
  { id: 'blitz-3-2', category: 'blitz', label: '3 + 2', initialSec: 180, incrementSec: 2 },
  { id: 'blitz-5-0', category: 'blitz', label: '5 min', initialSec: 300, incrementSec: 0 },
  // Rapid
  { id: 'rapid-10-0', category: 'rapid', label: '10 min', initialSec: 600, incrementSec: 0 },
  { id: 'rapid-10-5', category: 'rapid', label: '10 + 5', initialSec: 600, incrementSec: 5 },
  { id: 'rapid-15-10', category: 'rapid', label: '15 + 10', initialSec: 900, incrementSec: 10 },
  // Classical / Untimed
  { id: 'classical-30-0', category: 'classical', label: '30 min', initialSec: 1800, incrementSec: 0 },
  { id: 'classical-30-20', category: 'classical', label: '30 + 20', initialSec: 1800, incrementSec: 20 },
  { id: 'classical-unlimited', category: 'classical', label: 'Unlimited', initialSec: 0, incrementSec: 0, unlimited: true },
];

export const DEFAULT_TIME_CONTROL: TimeControlPreset =
  TIME_CONTROL_PRESETS.find((tc) => tc.id === 'rapid-10-0') ?? TIME_CONTROL_PRESETS[6]!;

interface IconProps {
  size?: number;
  className?: string;
}

/**
 * Custom Bullet SVG — sculpted golden-bronze angled bullet shell with metallic
 * highlight facet and twin aerodynamic speed trails.
 */
export function BulletIcon({ size = 22, className = '' }: IconProps) {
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
      <path d="M3.2 17.5L7.4 13.3" stroke="#B98A42" strokeWidth="1.9" strokeLinecap="round" />
      <path d="M6.5 20.8L10.7 16.6" stroke="#B98A42" strokeWidth="1.9" strokeLinecap="round" />
      <path d="M4.3 21.1L7.8 17.6" stroke="#D4A657" strokeWidth="1.4" strokeLinecap="round" opacity="0.75" />
      <path
        d="M19.8 4.2C17.2 4.3 14.3 5.4 12.1 7.6L8.2 11.5L12.5 15.8L16.4 11.9C18.6 9.7 19.7 6.8 19.8 4.2Z"
        fill="#C99B4E"
      />
      <path
        d="M19.8 4.2C17.2 4.3 14.3 5.4 12.1 7.6L8.2 11.5L10.35 13.65L19.8 4.2Z"
        fill="#E5BC72"
      />
      <path d="M7.6 12.1L11.9 16.4L10.6 17.7L6.3 13.4L7.6 12.1Z" fill="#8E682B" />
      <path
        d="M13.3 8.1C14.7 6.8 16.4 6 18 5.7"
        stroke="#FFF2CE"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.85"
      />
    </svg>
  );
}

/**
 * Custom Blitz SVG — bold sculpted electric-gold lightning bolt with bright
 * upper-left facet and deep amber shadow edge.
 */
export function BlitzIcon({ size = 22, className = '' }: IconProps) {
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
        d="M14.2 2.4L6.1 13.1C5.7 13.6 6.1 14.3 6.7 14.3H11.4L9.7 21.3C9.6 21.9 10.3 22.3 10.8 21.8L18.4 11.4C18.8 10.9 18.4 10.2 17.8 10.2H13.2L15.1 3.1C15.3 2.5 14.6 2 14.2 2.4Z"
        fill="#F4B41A"
      />
      <path
        d="M14.2 2.4L6.1 13.1C5.7 13.6 6.1 14.3 6.7 14.3H11.4L12.6 10.2L15.1 3.1C15.3 2.5 14.6 2 14.2 2.4Z"
        fill="#FFD54F"
      />
      <path
        d="M13.2 10.2H17.8C18.4 10.2 18.8 10.9 18.4 11.4L10.8 21.8C10.5 22.1 10 22 9.8 21.7L13.2 10.2Z"
        fill="#E0960E"
        opacity="0.7"
      />
    </svg>
  );
}

/**
 * Custom Rapid SVG — crisp Chess.com-style green precision stopwatch with top
 * crown button, side plunger, clean white dial face, and dark indicator hand.
 */
export function RapidIcon({ size = 22, className = '' }: IconProps) {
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
      <rect x="10.4" y="3.8" width="3.2" height="2.4" rx="0.6" fill="#5D8C32" />
      <rect x="8.8" y="2.2" width="6.4" height="2.2" rx="1.1" fill="#81B64C" />
      <path d="M17.3 5.5L19.1 7.3L17.9 8.5L16.1 6.7L17.3 5.5Z" fill="#6D9E3B" />
      <circle cx="12" cy="13.5" r="7.8" fill="#81B64C" />
      <circle cx="12" cy="13.5" r="5.4" fill="#F6F5F1" />
      <rect x="11.4" y="8.8" width="1.2" height="1.8" rx="0.6" fill="#A3A09A" />
      <path d="M12 13.5V9.8" stroke="#2E2C29" strokeWidth="1.9" strokeLinecap="round" />
      <circle cx="12" cy="13.5" r="1.4" fill="#2E2C29" />
    </svg>
  );
}

/**
 * Custom Classical SVG — warm golden-amber sunburst emblem with layered inner
 * disc and crisp geometric rays.
 */
export function ClassicalIcon({ size = 22, className = '' }: IconProps) {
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
        d="M12 1.8L14.1 5.3L18.1 4.2L17.9 8.3L21.6 10.1L19.3 13.4L21 17.2L17 17.7L15.8 21.6L12 19.7L8.2 21.6L7 17.7L3 17.2L4.7 13.4L2.4 10.1L6.1 8.3L5.9 4.2L9.9 5.3L12 1.8Z"
        fill="#F2A91E"
      />
      <circle cx="12" cy="12" r="5.6" fill="#262421" />
      <circle cx="12" cy="12" r="4.1" fill="#FFD147" />
      <path
        d="M9.6 10.2C10.3 9.3 11.4 8.9 12.6 9.1"
        stroke="#FFF4C2"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Custom Unlimited SVG — layered infinity loop with cool silver-slate sheen. */
export function UnlimitedIcon({ size = 22, className = '' }: IconProps) {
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
        d="M7.5 8.5C5.015 8.5 3 10.067 3 12C3 13.933 5.015 15.5 7.5 15.5C9.55 15.5 10.9 13.85 12 12C13.1 10.15 14.45 8.5 16.5 8.5C18.985 8.5 21 10.067 21 12C21 13.933 18.985 15.5 16.5 15.5C14.45 15.5 13.1 13.85 12 12C10.9 10.15 9.55 8.5 7.5 8.5Z"
        stroke="#6B7280"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M7.5 8.5C5.015 8.5 3 10.067 3 12C3 13.933 5.015 15.5 7.5 15.5C9.55 15.5 10.9 13.85 12 12C13.1 10.15 14.45 8.5 16.5 8.5C18.985 8.5 21 10.067 21 12C21 13.933 18.985 15.5 16.5 15.5C14.45 15.5 13.1 13.85 12 12C10.9 10.15 9.55 8.5 7.5 8.5Z"
        stroke="#D8D4CC"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M5.4 10.1C6.0 9.6 6.75 9.35 7.5 9.35"
        stroke="#FFFFFF"
        strokeWidth="1.0"
        strokeLinecap="round"
        opacity="0.7"
      />
    </svg>
  );
}

/** Unified dispatcher for rendering any time control category's custom SVG. */
export function TimeControlIcon({
  category,
  unlimited = false,
  size = 20,
  className = '',
}: {
  category: TimeControlCategory;
  unlimited?: boolean;
  size?: number;
  className?: string;
}) {
  if (unlimited) {
    return <UnlimitedIcon size={size} className={className} />;
  }
  switch (category) {
    case 'bullet':
      return <BulletIcon size={size} className={className} />;
    case 'blitz':
      return <BlitzIcon size={size} className={className} />;
    case 'rapid':
      return <RapidIcon size={size} className={className} />;
    case 'classical':
      return <ClassicalIcon size={size} className={className} />;
  }
}
