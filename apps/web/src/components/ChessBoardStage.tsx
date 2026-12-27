'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Config } from 'chessground/config';
import { renderResized, updateBounds } from 'chessground/render';
import type { Key } from 'chessground/types';
import {
  BOARD_THEME_MAP,
  DEFAULT_HIGHLIGHT_OPACITY,
  HIGHLIGHT_RED_HEX,
  getPieceAssetUrl,
  highlightAlphaForOpacity,
  type BoardThemeId,
  type Color,
  type MoveClassification,
  type PieceSetId,
} from '@project-brilliant/chess-core';
import { BoardArrowOverlay, type CustomBoardArrow } from './BoardArrowOverlay';
import { ClassificationBadge } from './ClassificationBadge';
import {
  BRILLIANT_CALLOUT_HOLD_MS,
  GREAT_CALLOUT_HOLD_MS,
  BrilliantMoveOverlay,
} from './BrilliantMoveOverlay';
import {
  CHECKMATE_CALLOUT_HOLD_MS,
  CHECKMATE_SEQUENCE_TOTAL_MS,
  MateResultOverlay,
  WinnerGlyphSvg,
} from './MateResultOverlay';

export { CHECKMATE_SEQUENCE_TOTAL_MS };
import { usePrefersReducedMotion } from '@/lib/use-reduced-motion';

export type BoardArrow = CustomBoardArrow;

export interface BoardKingBadge {
  square: string;
  kind: 'win' | 'loss' | 'draw';
}

/** Locate the algebraic square (e.g. "e1") of the given side's king in a FEN. */
export function findKingSquare(fen: string, color: Color): string | null {
  const board = fen.split(' ')[0] ?? '';
  const target = color === 'white' ? 'K' : 'k';
  const ranks = board.split('/');
  for (let r = 0; r < ranks.length; r++) {
    const row = ranks[r] ?? '';
    let col = 0;
    for (const ch of row) {
      if (ch >= '1' && ch <= '8') {
        col += Number(ch);
      } else {
        if (ch === target) {
          const rank = 8 - r;
          return `${String.fromCharCode(97 + col)}${rank}`;
        }
        col++;
      }
    }
  }
  return null;
}

/** Map the user's move-animation preference to Chessground duration (ms). */
export function moveSpeedToDurationMs(speed?: 'instant' | 'fast' | 'normal'): number {
  if (speed === 'instant') return 0;
  if (speed === 'fast') return 110;
  return 170;
}

type HighlightColor = 'red' | 'orange' | 'blue' | 'green';
type UserArrowBrush = 'user' | 'mod-red' | 'mod-blue' | 'mod-green' | 'mod-orange';

const HIGHLIGHT_CLASS_MAP: Record<HighlightColor, string> = {
  red: 'rc-highlight',
  orange: 'rc-highlight-orange',
  blue: 'rc-highlight-blue',
  green: 'rc-highlight-green',
};

function resolveAnnotationStyle(e: {
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}): { brush: UserArrowBrush; highlightColor: HighlightColor } {
  if (e.ctrlKey) return { brush: 'mod-red', highlightColor: 'orange' };
  if (e.altKey) return { brush: 'mod-blue', highlightColor: 'blue' };
  if (e.shiftKey) return { brush: 'mod-green', highlightColor: 'green' };
  return { brush: 'user', highlightColor: 'red' };
}

interface BoardAnnotations {
  highlights: Record<string, HighlightColor>;
  arrows: CustomBoardArrow[];
}

const EMPTY_ANNOTATIONS: BoardAnnotations = { highlights: {}, arrows: [] };

interface AnnotationDraft {
  orig: string;
  dest: string | null;
  brush: UserArrowBrush;
}

interface AnnotationDrag {
  pointerId: number;
  orig: string;
  hover: string | null;
  brush: UserArrowBrush;
  highlightColor: HighlightColor;
}

interface ChessBoardStageProps {
  fen: string;
  orientation: Color;
  boardThemeId: BoardThemeId;
  useCustomBoardColors?: boolean;
  customLightHex?: string;
  customDarkHex?: string;
  pieceSetId: PieceSetId;
  lastMove?: [string, string];
  checkColor?: Color | false;
  badge?: { square: string; classification: MoveClassification };
  /** End-of-game medallions rendered on top-right of the king squares. */
  kingBadges?: BoardKingBadge[];
  /** True when the current game-over badges represent a checkmate (plays Checkmate/Winner sequence). */
  isCheckmate?: boolean;
  /** Piece slide animation duration in ms (0 disables; automatically 0 under prefers-reduced-motion). */
  animationDurationMs?: number;
  arrows?: CustomBoardArrow[];
  /** Hue (0–359) for the best-move arrow. */
  arrowHue?: number;
  /** Opacity (0.20–1.00) for board arrows. */
  arrowOpacity?: number;
  /** Opacity (0.10–0.90) for semi-transparent red right-click highlights. */
  highlightOpacity?: number;
  interactive?: boolean;
  movableColor?: Color | 'both';
  dests?: Map<string, string[]>;
  onMove?: (orig: string, dest: string, meta?: { premove: boolean }) => void;
  /** Allow setting a premove while it is not the movable side's turn (e.g. opponent's turn). */
  premovable?: boolean;
  /** Increment to discard any queued premove and clear Chessground's premove state. */
  premoveResetKey?: number;
  /** Reports the premove currently armed on the board (or null once cleared). */
  onPremoveChange?: (premove: { orig: string; dest: string } | null) => void;
  /** Increment to force Chessground to re-sync from `fen` (e.g. after cancelling a promotion). */
  syncKey?: number;
  /** Face-to-Face tabletop mode: rotates the top side's pieces 180deg for an opponent across the table. */
  tabletopMirrored?: boolean;
}

function hexWithAlpha(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

const ROLE_TO_PIECE_CODE: Record<string, string> = {
  pawn: 'P',
  knight: 'N',
  bishop: 'B',
  rook: 'R',
  queen: 'Q',
  king: 'K',
};

interface PeekDragState {
  pointerId: number;
  orig: string;
  pieceUrl: string;
  rotated: boolean;
  origX: number;
  origY: number;
  x: number;
  y: number;
  size: number;
  snapping: boolean;
}

function findChessgroundPieceEl(boardEl: HTMLElement | null | undefined, key: string): HTMLElement | null {
  if (!boardEl) return null;
  let el = boardEl.firstChild;
  while (el) {
    const htmlEl = el as HTMLElement & { cgKey?: string };
    if (htmlEl.cgKey === key && htmlEl.tagName === 'PIECE') return htmlEl;
    el = el.nextSibling;
  }
  return null;
}

function squareToPercentPosition(
  square: string,
  orientation: Color,
  squarePx = 0,
  badgeSizePx = 0
): { left: string; top: string; translateX: string; translateY: string } | null {
  if (square.length < 2) return null;
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;

  const col = orientation === 'white' ? file : 7 - file;
  const row = orientation === 'white' ? 7 - rank : rank;

  // Seat the medallion near the square's top-right corner (Chess.com's .effect
  // anchor at 94%, 6%). On the board's outer edges (col 7 / row 0), dynamically
  // clamp based on the visible circle radius (100/108 of the SVG viewBox) so
  // the circle edge sits 2% of a square inside the board frame.
  const edgeMargin = 0.02;
  const visibleHalfRatio = squarePx > 0 ? (badgeSizePx * (100 / 108)) / (2 * squarePx) : 0.19;
  const xInSquare = col === 7 ? Math.min(0.94, 1 - edgeMargin - visibleHalfRatio) : 0.94;
  const yInSquare = row === 0 ? Math.max(0.06, edgeMargin + visibleHalfRatio) : 0.06;
  return {
    left: `${(col + xInSquare) * 12.5}%`,
    top: `${(row + yInSquare) * 12.5}%`,
    translateX: '-50%',
    translateY: '-50%',
  };
}

export const ChessBoardStage = React.memo(function ChessBoardStage({
  fen,
  orientation,
  boardThemeId,
  useCustomBoardColors = false,
  customLightHex = '#eeeed2',
  customDarkHex = '#769656',
  pieceSetId,
  lastMove,
  checkColor = false,
  badge,
  kingBadges = [],
  isCheckmate = false,
  animationDurationMs = 170,
  arrows = [],
  arrowHue,
  arrowOpacity,
  highlightOpacity = DEFAULT_HIGHLIGHT_OPACITY,
  interactive = false,
  movableColor,
  dests,
  onMove,
  premovable = false,
  premoveResetKey = 0,
  onPremoveChange,
  syncKey = 0,
  tabletopMirrored = false,
}: ChessBoardStageProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const apiRef = useRef<Api | null>(null);
  const cgContainerRef = useRef<HTMLElement | null>(null);
  const boardRectRef = useRef<DOMRect | null>(null);
  const reducedMotion = usePrefersReducedMotion();
  const effectiveAnimMs = reducedMotion ? 0 : Math.max(0, Math.round(animationDurationMs));
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;
  const onPremoveChangeRef = useRef(onPremoveChange);
  onPremoveChangeRef.current = onPremoveChange;
  const premoveRef = useRef<{ orig: string; dest: string } | null>(null);
  const playTimerRef = useRef<number | null>(null);

  // Chessground rounds each square down to an integer pixel size (e.g. 674px wrapper →
  // 672px board), so the actual board can be a few pixels smaller than this wrapper.
  // Overlays and the move badge are positioned against the measured board box so the
  // red tile, arrows and badge sit exactly on the squares at every viewport width.
  const [boardBox, setBoardBox] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);

  // Right-click annotations live per position: red square tints + hue-aware arrows.
  const [annotations, setAnnotations] = useState<BoardAnnotations>(EMPTY_ANNOTATIONS);
  const [draftAnnotation, setDraftAnnotation] = useState<AnnotationDraft | null>(null);
  const annotationDragRef = useRef<AnnotationDrag | null>(null);
  // Whitish target-tile tint under the pointer while dragging or aiming a piece.
  const [dropHoverSquare, setDropHoverSquare] = useState<string | null>(null);
  // Visual-only drag/hold animation for opponent or locked pieces (snaps back on release).
  const [peekDrag, setPeekDrag] = useState<PeekDragState | null>(null);
  const peekDragRef = useRef<PeekDragState | null>(null);
  const peekElRef = useRef<HTMLImageElement | null>(null);
  const peekHiddenElRef = useRef<HTMLElement | null>(null);
  const peekSnapTimerRef = useRef<number | null>(null);

  const clearPeekDrag = React.useCallback(() => {
    if (peekSnapTimerRef.current !== null) {
      window.clearTimeout(peekSnapTimerRef.current);
      peekSnapTimerRef.current = null;
    }
    if (peekHiddenElRef.current) {
      peekHiddenElRef.current.style.opacity = '';
      peekHiddenElRef.current = null;
    }
    peekDragRef.current = null;
    setPeekDrag(null);
  }, []);

  const theme = BOARD_THEME_MAP[boardThemeId] ?? BOARD_THEME_MAP['classic-green'];

  const boardStyle = useMemo<React.CSSProperties>(() => {
    const light = useCustomBoardColors ? customLightHex : theme.lightSquare;
    const dark = useCustomBoardColors ? customDarkHex : theme.darkSquare;
    const rcAlpha = highlightAlphaForOpacity(highlightOpacity);
    return {
      ['--board-light' as string]: light,
      ['--board-dark' as string]: dark,
      ['--board-last-light' as string]: theme.lastMoveLight,
      ['--board-last-dark' as string]: theme.lastMoveDark,
      ['--board-selected' as string]: theme.selected,
      ['--board-rc-alpha' as string]: String(rcAlpha),
      ['--board-rc-color' as string]: hexWithAlpha(HIGHLIGHT_RED_HEX, rcAlpha),
      ['--coord-light' as string]: useCustomBoardColors ? dark : theme.coordLight,
      ['--coord-dark' as string]: useCustomBoardColors ? light : theme.coordDark,
      ['--piece-wp' as string]: `url('${getPieceAssetUrl(pieceSetId, 'wP')}')`,
      ['--piece-wn' as string]: `url('${getPieceAssetUrl(pieceSetId, 'wN')}')`,
      ['--piece-wb' as string]: `url('${getPieceAssetUrl(pieceSetId, 'wB')}')`,
      ['--piece-wr' as string]: `url('${getPieceAssetUrl(pieceSetId, 'wR')}')`,
      ['--piece-wq' as string]: `url('${getPieceAssetUrl(pieceSetId, 'wQ')}')`,
      ['--piece-wk' as string]: `url('${getPieceAssetUrl(pieceSetId, 'wK')}')`,
      ['--piece-bp' as string]: `url('${getPieceAssetUrl(pieceSetId, 'bP')}')`,
      ['--piece-bn' as string]: `url('${getPieceAssetUrl(pieceSetId, 'bN')}')`,
      ['--piece-bb' as string]: `url('${getPieceAssetUrl(pieceSetId, 'bB')}')`,
      ['--piece-br' as string]: `url('${getPieceAssetUrl(pieceSetId, 'bR')}')`,
      ['--piece-bq' as string]: `url('${getPieceAssetUrl(pieceSetId, 'bQ')}')`,
      ['--piece-bk' as string]: `url('${getPieceAssetUrl(pieceSetId, 'bK')}')`,
      borderColor: theme.border,
    };
  }, [theme, useCustomBoardColors, customLightHex, customDarkHex, pieceSetId, highlightOpacity]);

  useEffect(() => {
    if (!hostRef.current) return;
    const api = Chessground(hostRef.current, {
      fen,
      orientation,
      coordinates: true,
      animation: { enabled: effectiveAnimMs > 0, duration: effectiveAnimMs },
      highlight: { lastMove: true, check: true },
      // Right-click annotations are rendered by BoardArrowOverlay so knight
      // arrows bend in an L and follow the user's arrow hue. Disable
      // Chessground's built-in green circles/straight arrows.
      drawable: { enabled: false, visible: false },
      // No faded "ghost" copy of the grabbed piece on its origin square —
      // the dragged piece itself follows the pointer and the target tile is
      // highlighted by BoardArrowOverlay instead.
      // `distance: 0` + `autoDistance: false` grabs immediately on touch/click
      // like Chess.com (zero deadzone where only the tile highlights).
      blockTouchScroll: true,
      draggable: { enabled: true, showGhost: false, distance: 0, autoDistance: false },
      movable: {
        free: false,
        color: undefined,
        showDests: true,
        rookCastle: true,
        events: {
          after: (orig, dest, metadata) => {
            onMoveRef.current?.(orig, dest, { premove: !!metadata.premove });
          },
        },
      },
      premovable: {
        enabled: false,
        showDests: true,
        castle: true,
        events: {
          set: (orig, dest) => {
            const next = { orig, dest };
            premoveRef.current = next;
            onPremoveChangeRef.current?.(next);
          },
          unset: () => {
            if (!premoveRef.current) return;
            premoveRef.current = null;
            onPremoveChangeRef.current?.(null);
          },
        },
      },
    });
    apiRef.current = api;
    // Chessground snaps the board down to whole multiples of 8 device pixels, which
    // can leave it a few pixels narrower than its wrapper on fractional-DPR phones.
    // Centering the cg-container splits that hairline evenly instead of leaving a
    // dark sliver on the right edge of a full-bleed mobile board.
    const container = api.state.dom.elements.container;
    if (container) {
      container.style.left = '50%';
      container.style.transform = 'translateX(-50%)';
    }
    return () => {
      if (playTimerRef.current !== null) {
        window.clearTimeout(playTimerRef.current);
        playTimerRef.current = null;
      }
      api.destroy();
      apiRef.current = null;
    };
  }, []);

  // Track the real board box (cg-container) inside the wrapper and keep
  // Chessground's absolute pixel positions in sync with the final layout.
  useEffect(() => {
    const wrap = wrapRef.current;
    const host = hostRef.current;
    if (!wrap || !host) return;
    let raf = 0;
    let syncRaf = 0;
    let ro: ResizeObserver | null = null;

    const getBoardEl = () =>
      (host.querySelector('cg-container') as HTMLElement | null) ??
      (host.querySelector('cg-board') as HTMLElement | null) ??
      host;

    // Chessground positions every piece and square in absolute pixels measured from
    // the board's bounding rect at init/resize. If that measurement happens while an
    // ancestor is transformed (e.g. a scale-in view transition) or before layout
    // settles, pieces and last-move tiles drift off their real squares for the rest
    // of the session. Re-measure against the untransformed layout box and reposition.
    const syncBoardToLayout = (): boolean => {
      const api = apiRef.current;
      if (!api) return false;
      const wrapRect = wrap.getBoundingClientRect();
      const layoutW = wrap.clientWidth;
      const layoutH = wrap.clientHeight;
      if (layoutW <= 0 || layoutH <= 0) return false;
      // A scaled ancestor is still animating: wait for it to finish before measuring.
      if (Math.abs(wrapRect.width - layoutW) > 0.5 || Math.abs(wrapRect.height - layoutH) > 0.5) {
        return false;
      }
      updateBounds(api.state);
      api.state.dom.bounds.clear();
      renderResized(api.state);
      return true;
    };

    const measure = () => {
      // Skip while an ancestor transform is active so the overlay box stays unscaled.
      if (Math.abs(wrap.clientWidth - wrap.getBoundingClientRect().width) > 0.5) return;
      const target = getBoardEl();
      cgContainerRef.current = target;
      const wrapRect = wrap.getBoundingClientRect();
      const rect = target.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      boardRectRef.current = rect;
      const next = {
        left: rect.left - wrapRect.left,
        top: rect.top - wrapRect.top,
        width: rect.width,
        height: rect.height,
      };
      apiRef.current?.state.dom.bounds.clear();
      setBoardBox((prev) =>
        prev &&
        Math.abs(prev.left - next.left) < 0.01 &&
        Math.abs(prev.top - next.top) < 0.01 &&
        Math.abs(prev.width - next.width) < 0.01 &&
        Math.abs(prev.height - next.height) < 0.01
          ? prev
          : next
      );
    };
    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        syncBoardToLayout();
        measure();
      });
    };

    // Retry until the board settles (layout ready and any ancestor animation finished).
    const settleDeadline = performance.now() + 1500;
    const settleLoop = () => {
      if (syncBoardToLayout()) {
        measure();
        return;
      }
      if (performance.now() < settleDeadline) {
        syncRaf = requestAnimationFrame(settleLoop);
      }
    };
    settleLoop();

    // Chessground writes cg-container's size asynchronously after mount/resize.
    const t1 = window.setTimeout(schedule, 50);
    const t2 = window.setTimeout(schedule, 220);
    const t3 = window.setTimeout(schedule, 420);

    // Clear Chessground's cached bounding rect right before any touch/mouse
    // interaction (capture phase). ResizeObserver does not fire when the board
    // shifts vertically without changing size (e.g. mobile header hiding, coach
    // bubble height changing, or browser address bar collapsing), which would
    // otherwise offset every hit target by up to a full square.
    const clearCgBounds = () => {
      apiRef.current?.state.dom.bounds.clear();
    };
    wrap.addEventListener('touchstart', clearCgBounds, { capture: true, passive: true });
    wrap.addEventListener('mousedown', clearCgBounds, { capture: true });
    wrap.addEventListener('pointerdown', clearCgBounds, { capture: true, passive: true });

    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(schedule);
      ro.observe(wrap);
      ro.observe(host);
      const container = host.querySelector('cg-container');
      if (container) ro.observe(container);
    }
    window.addEventListener('resize', schedule);
    window.addEventListener('orientationchange', schedule);
    window.addEventListener('scroll', measure, { passive: true });
    window.visualViewport?.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(syncRaf);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      wrap.removeEventListener('touchstart', clearCgBounds, true);
      wrap.removeEventListener('mousedown', clearCgBounds, true);
      wrap.removeEventListener('pointerdown', clearCgBounds, true);
      ro?.disconnect();
      window.removeEventListener('resize', schedule);
      window.removeEventListener('orientationchange', schedule);
      window.removeEventListener('scroll', measure);
      window.visualViewport?.removeEventListener('resize', schedule);
    };
  }, []);

  const lastMoveFrom = lastMove?.[0];
  const lastMoveTo = lastMove?.[1];
  const canPremove = premovable && interactive;
  const renderedHighlights = annotations.highlights;

  // Checkmate & Winner sequence: Stage 1 ("Checkmate" / "Winner" callout on squares)
  // holds, then morphs into Stage 2 (corner king medallions, check tile cleared).
  const winBadge = kingBadges.find((kb) => kb.kind === 'win');
  const lossBadge = kingBadges.find((kb) => kb.kind === 'loss');
  const isMateSequence = Boolean(isCheckmate && winBadge && lossBadge);
  const matePositionKey =
    isMateSequence && winBadge && lossBadge
      ? `${fen.split(' ').slice(0, 4).join(' ')}:${winBadge.square}:${lossBadge.square}`
      : '';
  const introPlayedRef = useRef<Set<string>>(new Set());
  const [mateSequence, setMateSequence] = useState<{
    key: string;
    phase: 'intro' | 'settled';
    showPills: boolean;
  }>({ key: '', phase: 'settled', showPills: false });

  useEffect(() => {
    if (!isMateSequence || !matePositionKey) return;
    const alreadyPlayed = introPlayedRef.current.has(matePositionKey);
    if (alreadyPlayed || reducedMotion) {
      introPlayedRef.current.add(matePositionKey);
      setMateSequence((prev) =>
        prev.key === matePositionKey && prev.phase === 'settled' && !prev.showPills
          ? prev
          : { key: matePositionKey, phase: 'settled', showPills: false }
      );
      return;
    }

    setMateSequence({ key: matePositionKey, phase: 'intro', showPills: true });
    const holdTimer = window.setTimeout(() => {
      introPlayedRef.current.add(matePositionKey);
      setMateSequence((prev) =>
        prev.key === matePositionKey ? { ...prev, phase: 'settled', showPills: true } : prev
      );
    }, CHECKMATE_CALLOUT_HOLD_MS);
    const removePillsTimer = window.setTimeout(() => {
      setMateSequence((prev) =>
        prev.key === matePositionKey ? { ...prev, showPills: false } : prev
      );
    }, CHECKMATE_CALLOUT_HOLD_MS + 380);

    return () => {
      window.clearTimeout(holdTimer);
      window.clearTimeout(removePillsTimer);
    };
  }, [matePositionKey, isMateSequence, reducedMotion]);

  const effectiveMatePhase: 'intro' | 'settled' = !isMateSequence
    ? 'settled'
    : mateSequence.key === matePositionKey
      ? mateSequence.phase
      : introPlayedRef.current.has(matePositionKey) || reducedMotion
        ? 'settled'
        : 'intro';
  const matePillsMounted = Boolean(
    isMateSequence &&
      mateSequence.key === matePositionKey &&
      mateSequence.showPills &&
      !reducedMotion
  );
  const settledMate = isMateSequence && effectiveMatePhase === 'settled';
  const effectiveCheckColor: Color | false = settledMate ? false : checkColor;

  // Brilliant / Great move sequence: matches the Checkmate / Winner two-stage morph
  // (flat square wash + popping "!!"/"!" glyph + callout pill -> corner medallion).
  const calloutVariant: 'brilliant' | 'great' | null =
    badge?.classification === 'brilliant'
      ? 'brilliant'
      : badge?.classification === 'great'
        ? 'great'
        : null;
  const collidesWithMateKing = Boolean(
    isMateSequence &&
      badge &&
      (badge.square === winBadge?.square || badge.square === lossBadge?.square)
  );
  const isBrilliantSequence = Boolean(calloutVariant && badge && !collidesWithMateKing);
  const brilliantPositionKey =
    isBrilliantSequence && badge && calloutVariant
      ? `${calloutVariant}:${fen.split(' ').slice(0, 4).join(' ')}:${badge.square}`
      : '';
  const brilliantPlayedRef = useRef<Set<string>>(new Set());
  const [brilliantSequence, setBrilliantSequence] = useState<{
    key: string;
    phase: 'intro' | 'settled';
    showPill: boolean;
  }>({ key: '', phase: 'settled', showPill: false });

  useEffect(() => {
    if (!isBrilliantSequence || !brilliantPositionKey) {
      brilliantPlayedRef.current.clear();
      setBrilliantSequence((prev) =>
        prev.key === '' && prev.phase === 'settled' && !prev.showPill
          ? prev
          : { key: '', phase: 'settled', showPill: false }
      );
      return;
    }
    const alreadyPlayed = brilliantPlayedRef.current.has(brilliantPositionKey);
    if (alreadyPlayed || reducedMotion) {
      brilliantPlayedRef.current.add(brilliantPositionKey);
      setBrilliantSequence((prev) =>
        prev.key === brilliantPositionKey && prev.phase === 'settled' && !prev.showPill
          ? prev
          : { key: brilliantPositionKey, phase: 'settled', showPill: false }
      );
      return;
    }

    const holdMs = calloutVariant === 'great' ? GREAT_CALLOUT_HOLD_MS : BRILLIANT_CALLOUT_HOLD_MS;
    setBrilliantSequence({ key: brilliantPositionKey, phase: 'intro', showPill: true });
    const holdTimer = window.setTimeout(() => {
      brilliantPlayedRef.current.add(brilliantPositionKey);
      setBrilliantSequence((prev) =>
        prev.key === brilliantPositionKey ? { ...prev, phase: 'settled', showPill: true } : prev
      );
    }, holdMs);
    const removePillTimer = window.setTimeout(() => {
      setBrilliantSequence((prev) =>
        prev.key === brilliantPositionKey ? { ...prev, showPill: false } : prev
      );
    }, holdMs + 380);

    return () => {
      window.clearTimeout(holdTimer);
      window.clearTimeout(removePillTimer);
    };
  }, [brilliantPositionKey, calloutVariant, isBrilliantSequence, reducedMotion]);

  const effectiveBrilliantPhase: 'intro' | 'settled' = !isBrilliantSequence
    ? 'settled'
    : brilliantSequence.key === brilliantPositionKey
      ? brilliantSequence.phase
      : brilliantPlayedRef.current.has(brilliantPositionKey) || reducedMotion
        ? 'settled'
        : 'intro';
  const brilliantPillMounted = Boolean(
    isBrilliantSequence &&
      brilliantSequence.key === brilliantPositionKey &&
      brilliantSequence.showPill &&
      !reducedMotion
  );

  useEffect(() => {
    const api = apiRef.current;
    if (!api) return;
    if (playTimerRef.current !== null) {
      window.clearTimeout(playTimerRef.current);
      playTimerRef.current = null;
    }
    const turnColor: Color = fen.split(' ')[1] === 'b' ? 'black' : 'white';
    const destsMap: Map<Key, Key[]> =
      interactive && dests ? (dests as Map<Key, Key[]>) : new Map();
    // Right-click tiles are native Chessground <square> highlights so they sit
    // on the exact square geometry underneath pieces (never tinting the piece).
    const customSquares = new Map<Key, string>();
    for (const [sq, color] of Object.entries(renderedHighlights)) {
      customSquares.set(sq as Key, HIGHLIGHT_CLASS_MAP[color]);
    }
    const config: Config = {
      fen,
      orientation,
      turnColor,
      lastMove: lastMoveFrom && lastMoveTo ? ([lastMoveFrom, lastMoveTo] as Key[]) : undefined,
      check: effectiveCheckColor || false,
      highlight: { lastMove: true, check: true, custom: customSquares },
      animation: { enabled: effectiveAnimMs > 0, duration: effectiveAnimMs },
      movable: {
        free: false,
        color: interactive ? (movableColor ?? turnColor) : undefined,
        dests: destsMap,
        showDests: interactive,
        rookCastle: true,
      },
      premovable: {
        enabled: canPremove,
        showDests: true,
        castle: true,
      },
      drawable: {
        enabled: false,
        visible: false,
        autoShapes: [],
      },
    };
    api.set(config);

    // A queued premove can only be played once it's the premovable side's turn and
    // legal destinations have synced. Wait out the opponent's move animation so
    // Chessground can animate the premove cleanly afterwards.
    if (playTimerRef.current !== null) {
      window.clearTimeout(playTimerRef.current);
      playTimerRef.current = null;
    }
    if (
      canPremove &&
      movableColor === turnColor &&
      destsMap.size > 0 &&
      premoveRef.current !== null
    ) {
      const tryPlay = () => {
        playTimerRef.current = null;
        const current = apiRef.current;
        if (!current || !premoveRef.current) return;
        if (current.state.draggable.current) {
          playTimerRef.current = window.setTimeout(tryPlay, 60);
          return;
        }
        current.playPremove();
      };
      const playDelayMs = effectiveAnimMs > 0 ? effectiveAnimMs + 20 : 16;
      playTimerRef.current = window.setTimeout(tryPlay, playDelayMs);
    }
  }, [
    fen,
    orientation,
    lastMoveFrom,
    lastMoveTo,
    effectiveCheckColor,
    renderedHighlights,
    interactive,
    movableColor,
    dests,
    canPremove,
    effectiveAnimMs,
    syncKey,
    premoveResetKey,
  ]);

  // Explicit resets (new game, rematch, undo, resign, history view, promotion cancel)
  // discard any armed premove and its pending auto-play timer.
  useEffect(() => {
    if (playTimerRef.current !== null) {
      window.clearTimeout(playTimerRef.current);
      playTimerRef.current = null;
    }
    if (premoveRef.current) {
      premoveRef.current = null;
      onPremoveChangeRef.current?.(null);
    }
    apiRef.current?.cancelPremove();
  }, [premoveResetKey]);

  // If premove support is switched off (e.g. game over or leaving bot play), clear too.
  useEffect(() => {
    if (canPremove) return;
    if (playTimerRef.current !== null) {
      window.clearTimeout(playTimerRef.current);
      playTimerRef.current = null;
    }
    if (premoveRef.current) {
      premoveRef.current = null;
      onPremoveChangeRef.current?.(null);
    }
    apiRef.current?.cancelPremove();
  }, [canPremove]);

  // Annotations belong to the current position; step/move to a new FEN clears them.
  useEffect(() => {
    setAnnotations(EMPTY_ANNOTATIONS);
    setDraftAnnotation(null);
    annotationDragRef.current = null;
    setDropHoverSquare(null);
    clearPeekDrag();
  }, [fen, orientation, pieceSetId, clearPeekDrag]);

  useEffect(() => () => clearPeekDrag(), [clearPeekDrag]);

  // Track pointer movement and smooth snap-back for non-movable piece peek/hold drag.
  useEffect(() => {
    if (!peekDrag || peekDrag.snapping) return;

    const onMove = (e: PointerEvent) => {
      const cur = peekDragRef.current;
      if (!cur || cur.snapping || cur.pointerId !== e.pointerId) return;
      const rect = boardRectRef.current;
      if (!rect || rect.width <= 0) return;
      const sq = cur.size;
      const pad = sq * 0.35;
      const nextX = Math.max(-pad, Math.min(rect.width - sq + pad, e.clientX - rect.left - sq / 2));
      const nextY = Math.max(-pad, Math.min(rect.height - sq + pad, e.clientY - rect.top - sq / 2));
      cur.x = nextX;
      cur.y = nextY;
      const img = peekElRef.current;
      if (img) {
        img.style.transform = `translate3d(${nextX}px, ${nextY}px, 0) scale(1.12)${cur.rotated ? ' rotate(180deg)' : ''}`;
      }
    };

    const finish = (e: PointerEvent) => {
      const cur = peekDragRef.current;
      if (!cur || cur.snapping || cur.pointerId !== e.pointerId) return;
      if (reducedMotion) {
        clearPeekDrag();
        return;
      }
      cur.snapping = true;
      setPeekDrag({ ...cur, snapping: true });
      const img = peekElRef.current;
      if (img) {
        img.style.transition = 'transform 140ms cubic-bezier(0.2, 0.9, 0.3, 1), filter 140ms ease';
        img.style.transform = `translate3d(${cur.origX}px, ${cur.origY}px, 0) scale(1)${cur.rotated ? ' rotate(180deg)' : ''}`;
        img.style.filter = 'none';
      }
      peekSnapTimerRef.current = window.setTimeout(() => {
        clearPeekDrag();
      }, 145);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
    };
  }, [peekDrag, reducedMotion, clearPeekDrag]);

  useEffect(() => {
    if (!interactive) setDropHoverSquare(null);
  }, [interactive]);

  // Clear the target tint if the pointer is released outside the board.
  useEffect(() => {
    const clear = () => setDropHoverSquare(null);
    window.addEventListener('pointerup', clear);
    window.addEventListener('pointercancel', clear);
    return () => {
      window.removeEventListener('pointerup', clear);
      window.removeEventListener('pointercancel', clear);
    };
  }, []);

  // Escape clears temporary annotations or an active right-click draft.
  const highlightCount = Object.keys(annotations.highlights).length;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (annotationDragRef.current || highlightCount > 0 || annotations.arrows.length > 0) {
        annotationDragRef.current = null;
        setDraftAnnotation(null);
        setAnnotations(EMPTY_ANNOTATIONS);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [highlightCount, annotations.arrows.length]);

  const refreshBoardRect = () => {
    const host = hostRef.current;
    if (!host) return null;
    const target =
      cgContainerRef.current && cgContainerRef.current.isConnected
        ? cgContainerRef.current
        : (host.querySelector('cg-container') as HTMLElement | null) ??
          (host.querySelector('cg-board') as HTMLElement | null) ??
          host;
    cgContainerRef.current = target;
    const rect = target.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) boardRectRef.current = rect;
    return rect;
  };

  const squareFromPoint = (clientX: number, clientY: number): string | null => {
    const rect = boardRectRef.current ?? refreshBoardRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    const relX = clientX - rect.left;
    const relY = clientY - rect.top;
    if (relX < 0 || relY < 0 || relX >= rect.width || relY >= rect.height) return null;
    const col = Math.min(7, Math.floor((relX / rect.width) * 8));
    const row = Math.min(7, Math.floor((relY / rect.height) * 8));
    const file = orientation === 'white' ? col : 7 - col;
    const rank = orientation === 'white' ? 7 - row : row;
    return `${String.fromCharCode(97 + file)}${rank + 1}`;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = refreshBoardRect();
    // A normal left click clears temporary annotations, like a standard board.
    if (e.button === 0) {
      if (highlightCount > 0 || annotations.arrows.length > 0) {
        setAnnotations(EMPTY_ANNOTATIONS);
      }
      // Visual-only drag/hold feedback when grabbing a piece that cannot currently be moved
      // (opponent piece, bot turn, or locked board). Never interferes with real moves or premoves.
      const api = apiRef.current;
      if (api && rect && rect.width > 0) {
        const orig = squareFromPoint(e.clientX, e.clientY);
        if (orig) {
          // Tapping the premoved piece takes the premove back. This is the cancel
          // gesture on touch screens, where the floating "Premove …" chip is hidden.
          const armedPremove = premoveRef.current;
          if (armedPremove && orig === armedPremove.dest) {
            api.cancelPremove();
            return;
          }
          const piece = api.state.pieces.get(orig as Key);
          if (piece) {
            const sel = api.state.selected;
            const isClickCapture = Boolean(sel && interactive && dests?.get(sel)?.includes(orig));
            const isClickPremove = Boolean(
              sel &&
                canPremove &&
                api.state.pieces.get(sel)?.color === movableColor &&
                sel !== orig
            );
            const turnColor: Color = fen.split(' ')[1] === 'b' ? 'black' : 'white';
            const activeMovable = interactive ? (movableColor ?? turnColor) : undefined;
            const cgWillDrag = Boolean(
              interactive &&
                (activeMovable === 'both' ||
                  (activeMovable === piece.color && (turnColor === piece.color || canPremove)))
            );
            if (!isClickCapture && !isClickPremove && !cgWillDrag) {
              clearPeekDrag();
              const pieceCode = `${piece.color === 'white' ? 'w' : 'b'}${ROLE_TO_PIECE_CODE[piece.role] ?? 'P'}`;
              const file = orig.charCodeAt(0) - 97;
              const rank = Number(orig[1]) - 1;
              const col = orientation === 'white' ? file : 7 - file;
              const row = orientation === 'white' ? 7 - rank : rank;
              const sq = rect.width / 8;
              const origX = col * sq;
              const origY = row * sq;
              const curX = e.clientX - rect.left - sq / 2;
              const curY = e.clientY - rect.top - sq / 2;
              const rotated = Boolean(
                tabletopMirrored &&
                  ((orientation === 'white' && piece.color === 'black') ||
                    (orientation === 'black' && piece.color === 'white'))
              );
              const hiddenEl = findChessgroundPieceEl(api.state.dom.elements.board, orig);
              if (hiddenEl) {
                hiddenEl.style.opacity = '0';
                peekHiddenElRef.current = hiddenEl;
              }
              const nextState: PeekDragState = {
                pointerId: e.pointerId,
                orig,
                pieceUrl: getPieceAssetUrl(pieceSetId, pieceCode),
                rotated,
                origX,
                origY,
                x: curX,
                y: curY,
                size: sq,
                snapping: false,
              };
              peekDragRef.current = nextState;
              setPeekDrag(nextState);
            }
          }
        }
      }
      return;
    }
    if (e.button !== 2) return;

    const square = squareFromPoint(e.clientX, e.clientY);
    if (!square) return;
    e.preventDefault();
    const { brush, highlightColor } = resolveAnnotationStyle(e);
    annotationDragRef.current = {
      pointerId: e.pointerId,
      orig: square,
      hover: square,
      brush,
      highlightColor,
    };
    setDraftAnnotation({ orig: square, dest: null, brush });
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Pointer capture can fail for synthetic events; dragging still works inside the board.
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = annotationDragRef.current;
    if (drag && drag.pointerId === e.pointerId) {
      const square = squareFromPoint(e.clientX, e.clientY);
      if (square === drag.hover) return;
      drag.hover = square;
      setDraftAnnotation({
        orig: drag.orig,
        dest: square && square !== drag.orig ? square : null,
        brush: drag.brush,
      });
      return;
    }

    // Destination tile indicator: highlight the legal square currently under the
    // pointer while a piece is being dragged or aimed (click-to-move).
    const api = apiRef.current;
    if (!api || !interactive) return;
    const orig = api.state.draggable.current?.orig ?? api.state.selected;
    const square = squareFromPoint(e.clientX, e.clientY);
    const isLegalTarget = !!(
      orig &&
      square &&
      square !== orig &&
      dests?.get(orig)?.includes(square)
    );
    const next = isLegalTarget ? square : null;
    setDropHoverSquare((prev) => (prev === next ? prev : next));
  };

  const finishAnnotationDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = annotationDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    annotationDragRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore synthetic pointer release failures
    }
    const hover = squareFromPoint(e.clientX, e.clientY);
    const orig = drag.orig;
    setDraftAnnotation(null);
    // Releasing outside the board cancels the annotation.
    if (!hover) return;

    if (hover !== orig) {
      setAnnotations((prev) => {
        const withoutSameSegment = prev.arrows.filter(
          (a) => !(a.orig === orig && a.dest === hover)
        );
        const sameBrushExists = prev.arrows.some(
          (a) => a.orig === orig && a.dest === hover && a.brush === drag.brush
        );
        return {
          ...prev,
          arrows: sameBrushExists
            ? withoutSameSegment
            : [...withoutSameSegment, { orig, dest: hover, brush: drag.brush, isDraft: true }],
        };
      });
      return;
    }

    setAnnotations((prev) => {
      const nextHighlights = { ...prev.highlights };
      if (nextHighlights[orig] === drag.highlightColor) {
        delete nextHighlights[orig];
      } else {
        nextHighlights[orig] = drag.highlightColor;
      }
      return { ...prev, highlights: nextHighlights };
    });
  };

  const cancelAnnotationDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = annotationDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    annotationDragRef.current = null;
    setDraftAnnotation(null);
  };

  const renderedArrows = useMemo<CustomBoardArrow[]>(() => {
    const draft =
      draftAnnotation && draftAnnotation.dest
        ? [
            {
              orig: draftAnnotation.orig,
              dest: draftAnnotation.dest,
              brush: draftAnnotation.brush,
              isDraft: true,
            },
          ]
        : [];
    const seen = new Set<string>();
    const out: CustomBoardArrow[] = [];
    for (const a of [...arrows, ...annotations.arrows, ...draft]) {
      const key = `${a.orig}-${a.dest}-${a.brush ?? 'best'}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(a);
    }
    return out;
  }, [arrows, annotations.arrows, draftAnnotation]);

  // Right-click drag previews an arrow only — the origin tile must not flash red while
  // dragging. A plain right-click (no drag) toggles the red tile on release
  // (applied via Chessground's native highlight.custom squares above).

  // Board medallion scales proportionally with the square (41.5% of square width
  // to compensate for the 4/108 SVG transparent padding -> ~38.4% visible circle,
  // floored at 16px for small phones and capped at 44px on large desktops).
  const squarePx = boardBox ? boardBox.width / 8 : 0;
  const badgeSizePx = squarePx > 0 ? Math.max(16, Math.min(44, Math.round(squarePx * 0.415))) : 34;
  const badgePos = badge ? squareToPercentPosition(badge.square, orientation, squarePx, badgeSizePx) : null;

  return (
    <div
      ref={wrapRef}
      style={boardStyle}
      data-piece-set={pieceSetId}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => {
        finishAnnotationDrag(e);
        setDropHoverSquare(null);
      }}
      onPointerCancel={(e) => {
        cancelAnnotationDrag(e);
        setDropHoverSquare(null);
      }}
      onPointerLeave={() => setDropHoverSquare(null)}
      onContextMenu={(e) => e.preventDefault()}
      className={`pb-board-wrap pb-board-shell relative aspect-square w-full h-full select-none touch-none${
        peekDrag && !peekDrag.snapping ? ' cursor-grabbing' : ''
      }${
        tabletopMirrored
          ? orientation === 'black'
            ? ' pb-tabletop-mirrored pb-tabletop-flip-white'
            : ' pb-tabletop-mirrored'
          : ''
      }`}
    >
      <div ref={hostRef} className="w-full h-full" />

      {boardBox && (
        <div
          className="pointer-events-none absolute"
          style={{
            left: boardBox.left,
            top: boardBox.top,
            width: boardBox.width,
            height: boardBox.height,
          }}
        >
          <BoardArrowOverlay
            arrows={renderedArrows}
            orientation={orientation}
            arrowHue={arrowHue}
            arrowOpacity={arrowOpacity}
            dropTarget={dropHoverSquare}
          />

          {peekDrag && (
            <img
              ref={peekElRef}
              src={peekDrag.pieceUrl}
              alt=""
              aria-hidden="true"
              draggable={false}
              style={{
                width: peekDrag.size,
                height: peekDrag.size,
                transform: `translate3d(${peekDrag.snapping ? peekDrag.origX : peekDrag.x}px, ${
                  peekDrag.snapping ? peekDrag.origY : peekDrag.y
                }px, 0) scale(${peekDrag.snapping ? 1 : 1.12})${peekDrag.rotated ? ' rotate(180deg)' : ''}`,
                filter: peekDrag.snapping ? 'none' : 'drop-shadow(0 8px 14px rgba(0,0,0,0.38))',
              }}
              className="pointer-events-none absolute left-0 top-0 z-30 select-none will-change-transform"
            />
          )}

          {badge && badgePos && (
            isBrilliantSequence && calloutVariant ? (
              <BrilliantMoveOverlay
                key={`callout-${brilliantPositionKey}`}
                variant={calloutVariant}
                square={badge.square}
                orientation={orientation}
                phase={effectiveBrilliantPhase}
                pillMounted={brilliantPillMounted}
                squarePx={squarePx}
                badgeSizePx={badgeSizePx}
                reducedMotion={reducedMotion}
              />
            ) : (
              <div
                key={`${badge.square}-${badge.classification}-${orientation}`}
                data-move-badge="true"
                style={{
                  left: badgePos.left,
                  top: badgePos.top,
                  transform: `translate(${badgePos.translateX}, ${badgePos.translateY})`,
                }}
                className="pointer-events-none absolute z-20 leading-none"
              >
                <div className="pb-badge-pop flex">
                  <ClassificationBadge classification={badge.classification} sizePx={badgeSizePx} onBoard />
                </div>
              </div>
            )
          )}

          {isMateSequence && winBadge && lossBadge ? (
            <MateResultOverlay
              winSquare={winBadge.square}
              lossSquare={lossBadge.square}
              orientation={orientation}
              phase={effectiveMatePhase}
              pillsMounted={matePillsMounted}
              squarePx={squarePx}
              badgeSizePx={badgeSizePx}
              reducedMotion={reducedMotion}
            />
          ) : (
            kingBadges.map((kb) => {
            const kbPos = squareToPercentPosition(kb.square, orientation, squarePx, badgeSizePx);
            if (!kbPos) return null;
            const bg = kb.kind === 'win' ? '#81b64c' : kb.kind === 'loss' ? '#ca3431' : '#6b6862';
            const symbol = kb.kind === 'win' ? (
              <WinnerGlyphSvg className="h-[68%] w-[68%]" />
            ) : kb.kind === 'loss' ? (
              <span className="font-mono font-black leading-none text-white" style={{ fontSize: Math.max(11, Math.round(badgeSizePx * 0.58)) }}>
                #
              </span>
            ) : (
              <span className="font-mono font-black leading-none text-white" style={{ fontSize: Math.max(11, Math.round(badgeSizePx * 0.56)) }}>
                ½
              </span>
            );
            return (
              <div
                key={`king-${kb.square}-${kb.kind}-${orientation}`}
                data-king-badge={kb.kind}
                style={{
                  left: kbPos.left,
                  top: kbPos.top,
                  transform: `translate(${kbPos.translateX}, ${kbPos.translateY})`,
                }}
                className="pointer-events-none absolute z-20 leading-none"
              >
                <div
                  className="pb-badge-pop flex items-center justify-center rounded-full"
                  style={{ width: badgeSizePx, height: badgeSizePx, backgroundColor: bg }}
                  aria-label={kb.kind === 'win' ? 'Winning king' : kb.kind === 'loss' ? 'Defeated king' : 'Drawn game'}
                >
                  {symbol}
                </div>
              </div>
            );
            })
          )}
        </div>
      )}
    </div>
  );
});
