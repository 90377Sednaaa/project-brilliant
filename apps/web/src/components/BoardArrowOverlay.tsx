'use client';

import React from 'react';
import {
  DEFAULT_ARROW_HUE,
  DEFAULT_ARROW_OPACITY,
  DEFAULT_HIGHLIGHT_OPACITY,
  HIGHLIGHT_RED_HEX,
  arrowColorForHue,
  buildBoardArrowGeometry,
  highlightAlphaForOpacity,
  normalizeArrowOpacity,
  squareToBoardPoint,
  type BoardArrowGeometry,
  type BoardArrowInput,
  type Color,
} from '@project-brilliant/chess-core';

export type CustomBoardArrow = BoardArrowInput & { isDraft?: boolean };

interface BoardArrowOverlayProps {
  arrows: CustomBoardArrow[];
  orientation: Color;
  /** Hue (0–359) for the best-move arrow. Other brushes keep semantic colors. */
  arrowHue?: number;
  /** Opacity (0.20–1.00) for board arrows. */
  arrowOpacity?: number;
  /** Algebraic squares tinted red (semi-transparent) as right-click annotations. */
  highlights?: string[];
  /** Opacity (0.10–0.90) for red square highlights. */
  highlightOpacity?: number;
  /** Legal destination square currently under the pointer while dragging/aiming a piece. */
  dropTarget?: string | null;
}

const HIGHLIGHT_COLOR = HIGHLIGHT_RED_HEX;

/**
 * Clean, flat 2D board annotations:
 * - Red semi-transparent square tints sit above the board but under the pieces.
 * - Arrows sit above the pieces with a user-tunable opacity and no outlines or gradients.
 */
export const BoardArrowOverlay = React.memo(function BoardArrowOverlay({
  arrows,
  orientation,
  arrowHue = DEFAULT_ARROW_HUE,
  arrowOpacity = DEFAULT_ARROW_OPACITY,
  highlights = [],
  highlightOpacity = DEFAULT_HIGHLIGHT_OPACITY,
  dropTarget = null,
}: BoardArrowOverlayProps) {
  const resolvedArrowOpacity = normalizeArrowOpacity(arrowOpacity);
  const resolvedHighlightOpacity = highlightAlphaForOpacity(highlightOpacity);
  const geometries = React.useMemo(
    () =>
      arrows
        .map((arrow) => {
          const geo = buildBoardArrowGeometry(arrow, orientation);
          return geo ? { geo, isDraft: Boolean(arrow.isDraft) } : null;
        })
        .filter((item): item is { geo: BoardArrowGeometry; isDraft: boolean } => item !== null),
    [arrows, orientation]
  );

  const highlightPoints = React.useMemo(
    () =>
      highlights
        .map((square) => ({ square, point: squareToBoardPoint(square, orientation) }))
        .filter(
          (item): item is { square: string; point: { x: number; y: number } } => item.point !== null
        ),
    [highlights, orientation]
  );
  const dropPoint = React.useMemo(
    () => (dropTarget ? squareToBoardPoint(dropTarget, orientation) : null),
    [dropTarget, orientation]
  );

  if (geometries.length === 0 && highlightPoints.length === 0 && !dropPoint) return null;

  return (
    <>
      {(highlightPoints.length > 0 || dropPoint) && (
        <svg
          viewBox="0 0 800 800"
          className="pointer-events-none absolute inset-0 z-[1] h-full w-full"
          aria-hidden="true"
        >
          {highlightPoints.map(({ square, point }) => (
            <rect
              key={square}
              x={point.x - 50}
              y={point.y - 50}
              width="100"
              height="100"
              fill={HIGHLIGHT_COLOR}
              fillOpacity={resolvedHighlightOpacity}
            />
          ))}
          {dropPoint && (
            <rect
              data-drop-target="true"
              x={dropPoint.x - 48}
              y={dropPoint.y - 48}
              width="96"
              height="96"
              fill="#ffffff"
              fillOpacity="0.34"
              stroke="#ffffff"
              strokeOpacity="0.6"
              strokeWidth="4"
            />
          )}
        </svg>
      )}

      {geometries.length > 0 && (
        <svg
          viewBox="0 0 800 800"
          className="pointer-events-none absolute inset-0 z-10 h-full w-full overflow-hidden"
          aria-hidden="true"
        >
          {geometries.map(({ geo, isDraft }) => {
            const color = arrowColorForHue(arrowHue, geo.brush);
            return (
              // Outer group carries the user's Arrow intensity. Inner group scales
              // smoothly from the arrow origin in viewBox space with zero mask or
              // opacity flash.
              <g key={`${geo.brush}:${geo.outlinePath}`} opacity={resolvedArrowOpacity}>
                <g
                  className={isDraft ? undefined : 'pb-arrow-in'}
                  style={
                    isDraft
                      ? undefined
                      : {
                          transformBox: 'view-box',
                          transformOrigin: `${geo.originPoint.x}px ${geo.originPoint.y}px`,
                        }
                  }
                >
                  <path d={geo.outlinePath} fill={color} />
                </g>
              </g>
            );
          })}
        </svg>
      )}
    </>
  );
});
