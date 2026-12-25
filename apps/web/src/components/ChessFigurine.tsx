'use client';

import React from 'react';
import type { Color } from '@project-brilliant/chess-core';

const PIECE_PATHS: Record<string, string> = {
  // King: cross + crown silhouette on 24x24 grid
  K: 'M11 3h2v2.4h2.4v2H13v1.9c1.9.4 3.4 1.6 3.7 3.7l.7 4.4H6.6l.7-4.4c.3-2.1 1.8-3.3 3.7-3.7V7.4H8.6v-2H11V3Zm-5 15.8h12v2.2H6v-2.2Z',
  // Queen: 5-point coronet + base
  Q: 'M4.5 7.5a1.5 1.5 0 1 1 2.2 1.3L9.3 12 12 6.8l2.7 5.2 2.6-3.2a1.5 1.5 0 1 1 2.2-1.3c0 .8-.6 1.4-1.3 1.5L17.1 17H6.9L5.8 9c-.7-.1-1.3-.7-1.3-1.5Zm1.7 11.1h11.6v2.4H6.2v-2.4Z',
  // Rook: crenellated turret + base
  R: 'M6 4h2.6v2.6h2.1V4h2.6v2.6h2.1V4H18v4.8l-1.9 1.6.9 6.6H7l.9-6.6L6 8.8V4Zm-.2 14.6h12.4V21H5.8v-2.4Z',
  // Bishop: mitre + cross slit + base
  B: 'M12 3a1.5 1.5 0 0 1 .9 2.7C15.1 7.2 16.6 9.8 16.6 12.2c0 1.8-.9 3.3-2.1 4.4H9.5c-1.2-1.1-2.1-2.6-2.1-4.4 0-2.4 1.5-5 3.7-6.5A1.5 1.5 0 0 1 12 3Zm-5.8 15.6h11.6V21H6.2v-2.4Z',
  // Knight: classic chess horse profile
  N: 'M9.8 4.2c1.1 0 2.4.5 3.1 1.4 2.8.8 5 3.5 5 7.4v4.2H6.5c0-2.3 1.4-3.7 2.8-4.9l.8-.7-.9-.6c-.8.7-1.8 1-2.7.7-.8-.3-1.1-1.2-.8-2.2.3-1 1.6-2.2 2.4-3.4l.1-1.9h1.6Zm-3.8 14.4h12V21H6v-2.4Z',
};

/**
 * Cross-platform flat 2D inline SVG chess figurine for SAN move notation.
 * White pieces use warm ivory fill with a dark outline; black pieces use deep
 * charcoal fill with a light outline so both read sharply on dark move rows.
 */
export function renderFigurineSan(san: string, color: Color, size = 15): React.ReactNode {
  const first = san[0];
  if (!first || !(first in PIECE_PATHS)) return san;
  const d = PIECE_PATHS[first]!;
  const isWhite = color === 'white';
  return (
    <>
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        shapeRendering="geometricPrecision"
        className="mr-[2px] inline-block shrink-0 align-[-2px]"
      >
        <path
          d={d}
          fill={isWhite ? '#f4f1ea' : '#262421'}
          stroke={isWhite ? '#1a1917' : '#d2cec6'}
          strokeWidth={isWhite ? '1.15' : '1.45'}
          strokeLinejoin="round"
        />
      </svg>
      <span>{san.slice(1)}</span>
    </>
  );
}
