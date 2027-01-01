'use client';

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
  TRICKY_CALLOUT_HOLD_MS,
  BrilliantMoveOverlay,
  type MoveCalloutVariant,
} from './BrilliantMoveOverlay';
import {
  CHECKMATE_CALLOUT_HOLD_MS,
  CHECKMATE_SEQUENCE_TOTAL_MS,
  MateResultOverlay,
  WinnerGlyphSvg,
} from './MateResultOverlay';

export { CHECKMATE_SEQUENCE_TOTAL_MS };
import { usePrefersReducedMotion } from '@/lib/use-reduced-motion';
import {
  DEFAULT_ANIMATION_FEEL,
  PIECE_ANIMATION_PRESETS,
  type PieceAnimationFeel,
  type PieceAnimationStyle,
} from '@/lib/piece-animations';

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
  /** Expressive board animations: capture burst, motion blur trail, and drag sway physics. */
  expressiveAnimations?: boolean;
  /** Piece animation style preset (Slow, Medium, Fast, Natural, Arcade, Dynamic, Playful). */
  animationStyle?: PieceAnimationStyle;
  /** Fine-tuning options for drag sway, bounciness, trail blur, and capture scale. */
  animationFeel?: PieceAnimationFeel;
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

interface CaptureBurstState {
  id: number;
  square: string;
  pieceUrl: string;
  x: number;
  y: number;
  size: number;
  scaleTarget: number;
  popY: number;
  haloAlpha: number;
  impactDelayMs: number;
}

interface MoveVfxState {
  id: number;
  fromCenterX: number;
  fromCenterY: number;
  toCenterX: number;
  toCenterY: number;
  toX: number;
  toY: number;
  lengthPx: number;
  angleRad: number;
  size: number;
  durationMs: number;
  impactDelayMs: number;
  puffDelayMs: number;
  showTrail: boolean;
  showLandingPuff: boolean;
  isCapture: boolean;
  movedColor: 'white' | 'black';
}

interface FlightOverlayState {
  id: number;
  destSq: string;
  pieceUrl: string;
  rotated: boolean;
  isKnight: boolean;
  distSquares: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  size: number;
  slideMs: number;
  totalMs: number;
  dirSign: number;
  moveFeel: 'natural' | 'arcade' | 'dynamic' | 'playful';
  bounceOn: boolean;
  trailMult: number;
  easing: string;
}

interface SettleOverlayState {
  id: number;
  sq: string;
  pieceUrl: string;
  rotated: boolean;
  x: number;
  y: number;
  size: number;
  moveFeel: 'natural' | 'arcade' | 'dynamic' | 'playful';
}

const FEN_CODE_MAP: Record<string, string> = {
  P: 'wP',
  N: 'wN',
  B: 'wB',
  R: 'wR',
  Q: 'wQ',
  K: 'wK',
  p: 'bP',
  n: 'bN',
  b: 'bB',
  r: 'bR',
  q: 'bQ',
  k: 'bK',
};

function parseFenPieces(fen: string): Map<string, string> {
  const map = new Map<string, string>();
  const placement = fen.split(' ')[0] ?? '';
  const ranks = placement.split('/');
  for (let r = 0; r < ranks.length && r < 8; r++) {
    const row = ranks[r] ?? '';
    let col = 0;
    for (const ch of row) {
      if (ch >= '1' && ch <= '8') {
        col += Number(ch);
      } else {
        const code = FEN_CODE_MAP[ch];
        if (code && col < 8) {
          map.set(`${String.fromCharCode(97 + col)}${8 - r}`, code);
        }
        col++;
      }
    }
  }
  return map;
}

function squareToTopLeftPx(
  square: string,
  orientation: Color,
  squarePx: number
): { x: number; y: number } | null {
  if (square.length < 2 || squarePx <= 0) return null;
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  const col = orientation === 'white' ? file : 7 - file;
  const row = orientation === 'white' ? 7 - rank : rank;
  return { x: col * squarePx, y: row * squarePx };
}

function findChessgroundPieceEl(boardEl: HTMLElement | null | undefined, key: string): HTMLElement | null {
  if (!boardEl) return null;
  let el = boardEl.firstChild;
  while (el) {
    const htmlEl = el as HTMLElement & { cgKey?: string };
    if (
      htmlEl.cgKey === key &&
      htmlEl.tagName === 'PIECE' &&
      !htmlEl.classList.contains('fading')
    ) {
      return htmlEl;
    }
    el = el.nextSibling;
  }
  return null;
}

/** Infer (orig, dest) for a single-ply diff when `lastMove` is absent or points to a prior move (e.g. undo/step-back). */
function inferSingleMoveFromDiff(
  prev: Map<string, string>,
  next: Map<string, string>
): { orig: string; dest: string } | null {
  const removed: Array<{ sq: string; code: string }> = [];
  const added: Array<{ sq: string; code: string }> = [];
  const allKeys = new Set([...prev.keys(), ...next.keys()]);
  for (const sq of allKeys) {
    const a = prev.get(sq);
    const b = next.get(sq);
    if (a === b) continue;
    if (a && !b) {
      removed.push({ sq, code: a });
    } else if (!a && b) {
      added.push({ sq, code: b });
    } else if (a && b) {
      removed.push({ sq, code: a });
      added.push({ sq, code: b });
    }
  }
  if (removed.length === 0 || added.length === 0) return null;
  // Prefer matching piece code (king first for castling).
  for (const a of added) {
    if (a.code[1] === 'K') {
      const m = removed.find((r) => r.code === a.code);
      if (m) return { orig: m.sq, dest: a.sq };
    }
  }
  for (const a of added) {
    const m = removed.find((r) => r.code === a.code && !next.has(r.sq));
    if (m) return { orig: m.sq, dest: a.sq };
  }
  for (const a of added) {
    const m = removed.find((r) => r.code === a.code);
    if (m) return { orig: m.sq, dest: a.sq };
  }
  // Promotion / un-promotion fallback: same color pawn <-> promoted piece
  for (const a of added) {
    const m = removed.find((r) => r.code[0] === a.code[0] && !next.has(r.sq));
    if (m) return { orig: m.sq, dest: a.sq };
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
  expressiveAnimations = false,
  animationStyle,
  animationFeel,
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
  const resolvedPreset = animationStyle
    ? PIECE_ANIMATION_PRESETS[animationStyle]
    : expressiveAnimations
      ? PIECE_ANIMATION_PRESETS.dynamic
      : PIECE_ANIMATION_PRESETS.medium;
  const feel: PieceAnimationFeel = animationFeel ?? DEFAULT_ANIMATION_FEEL;
  const expressiveActive = Boolean(
    effectiveAnimMs > 0 && resolvedPreset.expressive && !reducedMotion
  );
  const swayActive = Boolean(
    effectiveAnimMs > 0 &&
      !reducedMotion &&
      feel.dragSwayEnabled &&
      feel.dragSwayStrength > 0
  );
  const trailMultiplier = Math.max(0, Math.min(2, feel.motionBlurStrength / 100));
  const swayStrength = Math.max(0, Math.min(2, feel.dragSwayStrength / 100));
  const bounceOn = feel.pieceBouncinessEnabled;
  const captureScaleTarget = Math.max(1.15, Math.min(2.2, feel.captureScalePct / 100));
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
  // Kept purely imperative (no React state) so crossing squares during touch drag never re-renders the board.
  const dropHoverRef = useRef<string | null>(null);
  const customHighlightDepsRef = useRef<{
    highlights: Record<string, HighlightColor>;
    arcade: boolean;
    lastMoveFrom?: string;
    lastMoveTo?: string;
    calloutVariant: MoveCalloutVariant | null;
    badgeSquare?: string;
    winSquare?: string;
    lossSquare?: string;
  }>({ highlights: {}, arcade: false, calloutVariant: null });
  // Mobile/touch GPU fast-path: skips per-frame CSS `filter: drop-shadow` blur rasterization
  // so touch drags and piece flights stay on the GPU compositor thread at 60/120fps.
  const isCoarsePointerRef = useRef(false);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(pointer: coarse), (max-width: 767px)');
    const sync = () => {
      isCoarsePointerRef.current = mq.matches;
    };
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  // Visual-only drag/hold animation for opponent or locked pieces (snaps back on release).
  const [peekDrag, setPeekDrag] = useState<PeekDragState | null>(null);
  const peekDragRef = useRef<PeekDragState | null>(null);
  const peekElRef = useRef<HTMLDivElement | null>(null);
  const peekInnerRef = useRef<HTMLDivElement | null>(null);
  const peekHiddenElRef = useRef<HTMLElement | null>(null);
  const peekSnapTimerRef = useRef<number | null>(null);

  // 2-layer pendulum drag sway overlay (outer translates pointer position, inner rotates/lifts around 50% 18%).
  const swayPosRef = useRef<HTMLDivElement | null>(null);
  const swayInnerRef = useRef<HTMLDivElement | null>(null);
  const swayImgRef = useRef<HTMLImageElement | null>(null);

  // Expressive animations: capture VFX, 2-layer flight overlay, grounded shadow, landing settle, trails, ripples, dust, shake, and drag sway.
  const [captureBurst, setCaptureBurst] = useState<CaptureBurstState | null>(null);
  const [moveVfx, setMoveVfx] = useState<MoveVfxState | null>(null);
  const [flightOverlay, setFlightOverlay] = useState<FlightOverlayState | null>(null);
  const [settleOverlay, setSettleOverlay] = useState<SettleOverlayState | null>(null);
  const flightPosRef = useRef<HTMLDivElement | null>(null);
  const flightInnerRef = useRef<HTMLDivElement | null>(null);
  const flightShadowRef = useRef<HTMLDivElement | null>(null);
  const flightEchoRefs = useRef<(HTMLDivElement | null)[]>([]);
  const flightHiddenElRef = useRef<HTMLElement | null>(null);
  const flightTimerRef = useRef<number | null>(null);
  const flightRafRef = useRef<number>(0);
  const settleInnerRef = useRef<HTMLDivElement | null>(null);
  const settleHiddenElRef = useRef<HTMLElement | null>(null);
  const settleRafRef = useRef<number>(0);
  const draggedOrigSqRef = useRef<string | null>(null);
  const snapBackTimerRef = useRef<number | null>(null);
  const [boardShaking, setBoardShaking] = useState(false);
  const fxSeqRef = useRef(0);
  const captureTimerRef = useRef<number | null>(null);
  const shakeTimerRef = useRef<number | null>(null);
  const trailTimerRef = useRef<number | null>(null);
  const prevBoardSnapRef = useRef<{
    fen: string;
    orientation: Color;
    pieces: Map<string, string>;
  } | null>(null);
  const dragOriginRef = useRef<{ x: number; y: number; movedPx: number; active: boolean }>({
    x: 0,
    y: 0,
    movedPx: 0,
    active: false,
  });
  const lastDragReleaseRef = useRef<{ time: number; destSq: string | null }>({
    time: 0,
    destSq: null,
  });
  const swayStateRef = useRef<{
    active: boolean;
    isPeek: boolean;
    isTouch: boolean;
    pointerX: number;
    pointerY: number;
    pendingDx: number;
    pendingDy: number;
    hasMoved: boolean;
    vx: number;
    vy: number;
    prevVx: number;
    ax: number;
    theta: number;
    omega: number;
    z: number;
    zVel: number;
    liftOffset: number;
    liftVel: number;
    squash: number;
    lastFrameT: number;
    raf: number;
  }>({
    active: false,
    isPeek: false,
    isTouch: false,
    pointerX: 0,
    pointerY: 0,
    pendingDx: 0,
    pendingDy: 0,
    hasMoved: false,
    vx: 0,
    vy: 0,
    prevVx: 0,
    ax: 0,
    theta: 0,
    omega: 0,
    z: 0,
    zVel: 0,
    liftOffset: 0,
    liftVel: 0,
    squash: 0,
    lastFrameT: 0,
    raf: 0,
  });

  const clearSettleOverlay = React.useCallback(() => {
    if (settleRafRef.current) {
      cancelAnimationFrame(settleRafRef.current);
      settleRafRef.current = 0;
    }
    if (settleHiddenElRef.current) {
      settleHiddenElRef.current.style.opacity = '';
      settleHiddenElRef.current = null;
    }
    setSettleOverlay(null);
  }, []);

  const clearFlightOverlay = React.useCallback(() => {
    if (flightRafRef.current) {
      cancelAnimationFrame(flightRafRef.current);
      flightRafRef.current = 0;
    }
    if (flightTimerRef.current !== null) {
      window.clearTimeout(flightTimerRef.current);
      flightTimerRef.current = null;
    }
    if (flightHiddenElRef.current) {
      flightHiddenElRef.current.style.opacity = '';
      flightHiddenElRef.current = null;
    }
    setFlightOverlay(null);
  }, []);

  const triggerLandingSettle = React.useCallback(
    (
      sq: string,
      pieceUrl: string,
      rotated: boolean,
      x: number,
      y: number,
      size: number,
      moveFeel: 'natural' | 'arcade' | 'dynamic' | 'playful'
    ) => {
      if (reducedMotion || effectiveAnimMs <= 0 || !bounceOn) return;
      clearSettleOverlay();
      fxSeqRef.current += 1;
      setSettleOverlay({
        id: fxSeqRef.current,
        sq,
        pieceUrl,
        rotated,
        x,
        y,
        size,
        moveFeel,
      });
    },
    [reducedMotion, effectiveAnimMs, bounceOn, clearSettleOverlay]
  );

  const resetSway = React.useCallback(() => {
    const s = swayStateRef.current;
    if (s.raf) {
      cancelAnimationFrame(s.raf);
      s.raf = 0;
    }
    if (wrapRef.current) {
      delete wrapRef.current.dataset.swayDragging;
    }
    if (swayPosRef.current) {
      swayPosRef.current.style.display = 'none';
    }
    if (swayInnerRef.current) {
      swayInnerRef.current.style.transform = '';
      swayInnerRef.current.style.filter = '';
    }
    if (peekInnerRef.current && !peekDragRef.current?.snapping) {
      peekInnerRef.current.style.transform = '';
      peekInnerRef.current.style.filter = '';
    }
    s.active = false;
    s.isPeek = false;
    s.isTouch = false;
    s.pendingDx = 0;
    s.pendingDy = 0;
    s.hasMoved = false;
    s.vx = 0;
    s.vy = 0;
    s.prevVx = 0;
    s.ax = 0;
    s.theta = 0;
    s.omega = 0;
    s.z = 0;
    s.zVel = 0;
    s.liftOffset = 0;
    s.liftVel = 0;
    s.squash = 0;
  }, []);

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
    let measureRaf = 0;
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
      // While the board is scrolled out of view, skip overlay state updates so
      // scrolling the rest of the page stays free of per-frame React renders.
      if (
        rect.bottom < -80 ||
        rect.top > window.innerHeight + 80 ||
        rect.right < -80 ||
        rect.left > window.innerWidth + 80
      ) {
        return;
      }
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
    // Coalesce scroll events into one measurement per frame instead of reading
    // layout and re-rendering on every scroll tick.
    const scheduleMeasure = () => {
      if (measureRaf) return;
      measureRaf = requestAnimationFrame(() => {
        measureRaf = 0;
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
    window.addEventListener('scroll', scheduleMeasure, { passive: true });
    window.visualViewport?.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(syncRaf);
      cancelAnimationFrame(measureRaf);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      wrap.removeEventListener('touchstart', clearCgBounds, true);
      wrap.removeEventListener('mousedown', clearCgBounds, true);
      wrap.removeEventListener('pointerdown', clearCgBounds, true);
      ro?.disconnect();
      window.removeEventListener('resize', schedule);
      window.removeEventListener('orientationchange', schedule);
      window.removeEventListener('scroll', scheduleMeasure);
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

  // Brilliant / Tricky / Great move sequence: matches the Checkmate / Winner two-stage morph
  // (translucent colored tile wash + popping "!!"/"!?"/"!" glyph + callout pill -> corner medallion).
  const calloutVariant: MoveCalloutVariant | null =
    badge?.classification === 'brilliant'
      ? 'brilliant'
      : badge?.classification === 'tricky'
        ? 'tricky'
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

    const holdMs =
      calloutVariant === 'great'
        ? GREAT_CALLOUT_HOLD_MS
        : calloutVariant === 'tricky'
          ? TRICKY_CALLOUT_HOLD_MS
          : BRILLIANT_CALLOUT_HOLD_MS;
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
    // Right-click tiles and the active drop-target tile are native Chessground
    // <square> highlights so they always sit underneath pieces (even when
    // cg-container creates a stacking context via `transform`).
    const appendSquareClass = (map: Map<Key, string>, sq: string, cls: string) => {
      const existing = map.get(sq as Key);
      map.set(sq as Key, existing ? `${existing} ${cls}` : cls);
    };
    const winSq = winBadge?.square;
    const lossSq = lossBadge?.square;
    const outcomeOverridesLastMove = Boolean(
      calloutVariant ||
        (lastMoveFrom && (lastMoveFrom === winSq || lastMoveFrom === lossSq)) ||
        (lastMoveTo && (lastMoveTo === winSq || lastMoveTo === lossSq))
    );

    const customSquares = new Map<Key, string>();
    // Pure colored move tiles for Brilliant, Tricky, Great (replaces yellow last-move tint completely).
    if (calloutVariant) {
      const cls = `pb-tile-${calloutVariant}`;
      const moveSquares = new Set<string>();
      if (lastMoveFrom) moveSquares.add(lastMoveFrom);
      if (lastMoveTo) moveSquares.add(lastMoveTo);
      if (badge?.square) moveSquares.add(badge.square);
      for (const sq of moveSquares) {
        if (sq !== winSq && sq !== lossSq) {
          appendSquareClass(customSquares, sq, cls);
        }
      }
    } else if (outcomeOverridesLastMove) {
      // Preserve last-move highlight on whichever square is NOT a win/loss king tile.
      if (lastMoveFrom && lastMoveFrom !== winSq && lastMoveFrom !== lossSq) {
        appendSquareClass(customSquares, lastMoveFrom, 'pb-tile-lastmove');
      }
      if (lastMoveTo && lastMoveTo !== winSq && lastMoveTo !== lossSq) {
        appendSquareClass(customSquares, lastMoveTo, 'pb-tile-lastmove');
      }
    }
    // Pure green/red tiles for Win & Lose king squares (no yellow tint bleed).
    if (winSq) appendSquareClass(customSquares, winSq, 'pb-tile-win');
    if (lossSq) appendSquareClass(customSquares, lossSq, 'pb-tile-loss');

    for (const [sq, color] of Object.entries(renderedHighlights)) {
      appendSquareClass(customSquares, sq, HIGHLIGHT_CLASS_MAP[color]);
    }
    if (dropHoverRef.current) {
      appendSquareClass(customSquares, dropHoverRef.current, 'pb-drop-target');
    }
    if (expressiveActive && resolvedPreset.cyanOutlineHighlights && lastMoveFrom && lastMoveTo) {
      for (const sq of [lastMoveFrom, lastMoveTo]) {
        appendSquareClass(customSquares, sq, 'pb-arcade-outline');
      }
    }
    const config: Config = {
      fen,
      orientation,
      turnColor,
      lastMove:
        !outcomeOverridesLastMove && lastMoveFrom && lastMoveTo
          ? ([lastMoveFrom, lastMoveTo] as Key[])
          : undefined,
      check: effectiveCheckColor || false,
      highlight: { lastMove: !outcomeOverridesLastMove, check: true, custom: customSquares },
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
    calloutVariant,
    badge?.square,
    winBadge?.square,
    lossBadge?.square,
    interactive,
    movableColor,
    dests,
    canPremove,
    effectiveAnimMs,
    syncKey,
    premoveResetKey,
  ]);

  const applyCustomSquaresToBoard = React.useCallback((hoverSq: string | null) => {
    const api = apiRef.current;
    if (!api) return;
    const {
      highlights,
      arcade,
      lastMoveFrom: lmFrom,
      lastMoveTo: lmTo,
      calloutVariant: cv,
      badgeSquare,
      winSquare: wSq,
      lossSquare: lSq,
    } = customHighlightDepsRef.current;
    const appendSquareClass = (map: Map<Key, string>, sq: string, cls: string) => {
      const existing = map.get(sq as Key);
      map.set(sq as Key, existing ? `${existing} ${cls}` : cls);
    };
    const outcomeOverridesLastMove = Boolean(
      cv ||
        (lmFrom && (lmFrom === wSq || lmFrom === lSq)) ||
        (lmTo && (lmTo === wSq || lmTo === lSq))
    );
    const customSquares = new Map<Key, string>();
    if (cv) {
      const cls = `pb-tile-${cv}`;
      const moveSquares = new Set<string>();
      if (lmFrom) moveSquares.add(lmFrom);
      if (lmTo) moveSquares.add(lmTo);
      if (badgeSquare) moveSquares.add(badgeSquare);
      for (const sq of moveSquares) {
        if (sq !== wSq && sq !== lSq) {
          appendSquareClass(customSquares, sq, cls);
        }
      }
    } else if (outcomeOverridesLastMove) {
      if (lmFrom && lmFrom !== wSq && lmFrom !== lSq) {
        appendSquareClass(customSquares, lmFrom, 'pb-tile-lastmove');
      }
      if (lmTo && lmTo !== wSq && lmTo !== lSq) {
        appendSquareClass(customSquares, lmTo, 'pb-tile-lastmove');
      }
    }
    if (wSq) appendSquareClass(customSquares, wSq, 'pb-tile-win');
    if (lSq) appendSquareClass(customSquares, lSq, 'pb-tile-loss');
    for (const [sq, color] of Object.entries(highlights)) {
      appendSquareClass(customSquares, sq, HIGHLIGHT_CLASS_MAP[color]);
    }
    if (hoverSq) {
      appendSquareClass(customSquares, hoverSq, 'pb-drop-target');
    }
    if (arcade && lmFrom && lmTo) {
      for (const sq of [lmFrom, lmTo]) {
        appendSquareClass(customSquares, sq, 'pb-arcade-outline');
      }
    }
    api.set({
      highlight: { lastMove: !outcomeOverridesLastMove, check: true, custom: customSquares },
    });
  }, []);

  const setDropHoverImperative = React.useCallback(
    (next: string | null) => {
      if (dropHoverRef.current === next) return;
      dropHoverRef.current = next;
      applyCustomSquaresToBoard(next);
    },
    [applyCustomSquaresToBoard]
  );

  // Sync non-drag highlight inputs (right-click tiles, arcade outlines, classification/outcome tiles) into Chessground.
  useEffect(() => {
    customHighlightDepsRef.current = {
      highlights: renderedHighlights,
      arcade: Boolean(expressiveActive && resolvedPreset.cyanOutlineHighlights),
      lastMoveFrom,
      lastMoveTo,
      calloutVariant,
      badgeSquare: badge?.square,
      winSquare: winBadge?.square,
      lossSquare: lossBadge?.square,
    };
    applyCustomSquaresToBoard(dropHoverRef.current);
  }, [
    renderedHighlights,
    expressiveActive,
    resolvedPreset.cyanOutlineHighlights,
    lastMoveFrom,
    lastMoveTo,
    calloutVariant,
    badge?.square,
    winBadge?.square,
    lossBadge?.square,
    applyCustomSquaresToBoard,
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
    setDropHoverImperative(null);
    clearPeekDrag();
  }, [fen, orientation, pieceSetId, clearPeekDrag, setDropHoverImperative]);

  useEffect(() => () => clearPeekDrag(), [clearPeekDrag]);

  // Clear expressive animation timers and sway state on unmount or disable.
  useEffect(() => {
    if (!swayActive) {
      resetSway();
    }
  }, [swayActive, resetSway]);

  useEffect(() => {
    if (!expressiveActive) {
      clearFlightOverlay();
      clearSettleOverlay();
      if (shakeTimerRef.current !== null) {
        window.clearTimeout(shakeTimerRef.current);
        shakeTimerRef.current = null;
      }
      setBoardShaking(false);
      setCaptureBurst(null);
      setMoveVfx(null);
    }
  }, [expressiveActive, clearFlightOverlay, clearSettleOverlay]);

  useEffect(() => {
    if (!bounceOn) {
      clearSettleOverlay();
    }
  }, [bounceOn, clearSettleOverlay]);

  useEffect(() => {
    return () => {
      resetSway();
      clearFlightOverlay();
      clearSettleOverlay();
      if (captureTimerRef.current !== null) window.clearTimeout(captureTimerRef.current);
      if (shakeTimerRef.current !== null) window.clearTimeout(shakeTimerRef.current);
      if (trailTimerRef.current !== null) window.clearTimeout(trailTimerRef.current);
      if (snapBackTimerRef.current !== null) window.clearTimeout(snapBackTimerRef.current);
    };
  }, [resetSway, clearFlightOverlay, clearSettleOverlay]);

  // Exact base-anchored (50% 88%) Piece Bounciness landing settle (natural / arcade / dynamic / playful).
  // Runs on a 2-layer overlay so Chessground's <piece> never has scale/rotate applied directly.
  useLayoutEffect(() => {
    if (!settleOverlay) return;
    const innerEl = settleInnerRef.current;
    if (!innerEl) return;

    const boardEl = apiRef.current?.state.dom.elements.board;
    const hiddenEl = findChessgroundPieceEl(boardEl, settleOverlay.sq);
    if (hiddenEl) {
      hiddenEl.style.opacity = '0';
      settleHiddenElRef.current = hiddenEl;
    }

    const durationMs =
      settleOverlay.moveFeel === 'playful'
        ? 200
        : settleOverlay.moveFeel === 'dynamic'
          ? 160
          : 130;
    const curId = settleOverlay.id;
    const startTs = performance.now();

    const tickSettle = (now: number) => {
      const elapsed = now - startTs;
      if (elapsed >= durationMs) {
        innerEl.style.transform = '';
        if (settleHiddenElRef.current) {
          settleHiddenElRef.current.style.opacity = '';
          settleHiddenElRef.current = null;
        }
        settleRafRef.current = 0;
        setSettleOverlay((cur) => (cur && cur.id === curId ? null : cur));
        return;
      }

      const u = elapsed / durationMs;
      const decay = Math.exp(-u * 4.5);
      if (settleOverlay.moveFeel === 'playful') {
        const wob = Math.sin(u * Math.PI * 3.5) * decay * 6.5;
        const sqw = Math.sin(u * Math.PI * 2) * decay * 0.065;
        innerEl.style.transform = `rotate(${wob.toFixed(2)}deg) scale(${(1 + sqw).toFixed(4)}, ${(1 - sqw).toFixed(4)})`;
      } else if (settleOverlay.moveFeel === 'dynamic') {
        const wob = Math.sin(u * Math.PI * 2.5) * decay * 3.8;
        const sqw = Math.sin(u * Math.PI * 2) * decay * 0.04;
        innerEl.style.transform = `rotate(${wob.toFixed(2)}deg) scale(${(1 + sqw).toFixed(4)}, ${(1 - sqw).toFixed(4)})`;
      } else if (settleOverlay.moveFeel === 'arcade') {
        const pop = Math.sin(u * Math.PI) * 0.08;
        innerEl.style.transform = `scale(${(1 + pop).toFixed(4)}, ${(1 + pop).toFixed(4)})`;
      } else {
        const sqw = Math.sin(u * Math.PI) * 0.035;
        innerEl.style.transform = `scale(${(1 + sqw).toFixed(4)}, ${(1 - sqw).toFixed(4)})`;
      }

      settleRafRef.current = requestAnimationFrame(tickSettle);
    };

    settleRafRef.current = requestAnimationFrame(tickSettle);

    return () => {
      if (settleRafRef.current) {
        cancelAnimationFrame(settleRafRef.current);
        settleRafRef.current = 0;
      }
      if (settleHiddenElRef.current) {
        settleHiddenElRef.current.style.opacity = '';
        settleHiddenElRef.current = null;
      }
    };
  }, [settleOverlay]);

  // Run 2-layer flight animation:
  // - Natural: exact parabolic lift arc z(t), grounded elliptical contact shadow, subtle directional lean, soft echoes, and base-anchored wooden settle.
  // - Arcade / Dynamic / Playful: crisp 2-layer flight + directional motion-blur echoes + base-anchored landing settle when Piece Bounciness is enabled.
  useLayoutEffect(() => {
    if (!flightOverlay) return;
    const posEl = flightPosRef.current;
    const innerEl = flightInnerRef.current;
    if (!posEl || !innerEl) return;

    const boardEl = apiRef.current?.state.dom.elements.board;
    const hiddenEl = findChessgroundPieceEl(boardEl, flightOverlay.destSq);
    if (hiddenEl) {
      hiddenEl.style.opacity = '0';
      flightHiddenElRef.current = hiddenEl;
    }

    const curId = flightOverlay.id;

    if (flightOverlay.moveFeel === 'natural') {
      const easeInOutCubic = (t: number) =>
        t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const dx = flightOverlay.toX - flightOverlay.fromX;
      const dy = flightOverlay.toY - flightOverlay.fromY;
      const sq = Math.max(1, flightOverlay.size);
      const isKnight = flightOverlay.isKnight;
      const knightArc = isKnight ? 0.36 : 0;
      const slideArc = !isKnight
        ? flightOverlay.bounceOn
          ? 0.11
          : 0.11 * 0.25
        : 0;
      const distBoost = Math.max(0.72, Math.min(1.35, flightOverlay.distSquares / 3));
      const peakLift =
        ((flightOverlay.bounceOn ? 0.13 : 0.13 * 0.35) + knightArc + slideArc) *
        (isKnight ? 1 : distBoost);
      const durationMs = Math.max(40, flightOverlay.totalMs);
      const durationSec = durationMs / 1000;
      const startTs = performance.now();

      const sampleAt = (rawT: number) => {
        const s = Math.max(0, Math.min(1, rawT));
        const eased = easeInOutCubic(s);
        const x = flightOverlay.fromX + dx * eased;
        const y = flightOverlay.fromY + dy * eased;
        const z = s > 0 && s < 1 ? Math.sin(s * Math.PI) * peakLift : 0;
        return { x, y, z };
      };

      const tickNatural = (now: number) => {
        const t = Math.max(0, Math.min(1, (now - startTs) / durationMs));
        const eps = 0.008;
        const curr = sampleAt(t);
        const prev = sampleAt(Math.max(0, t - eps));
        const next = sampleAt(Math.min(1, t + eps));

        const spanSec = (Math.min(1, t + eps) - Math.max(0, t - eps)) * durationSec;
        const vx = spanSec > 0 ? (next.x - prev.x) / spanSec : 0;
        const vy = spanSec > 0 ? (next.y - next.z * sq - (prev.y - prev.z * sq)) / spanSec : 0;
        const speedPx = Math.hypot(vx, vy);
        const rotRad = Math.max(-1, Math.min(1, vx / sq / 18)) * 0.04;
        const rotDeg = rotRad * (180 / Math.PI);

        const headX = curr.x;
        const headY = curr.y - curr.z * sq;
        posEl.style.transform = `translate3d(${headX.toFixed(2)}px, ${headY.toFixed(2)}px, 0)`;
        innerEl.style.transform = `rotate(${rotDeg.toFixed(2)}deg)`;

        // Grounded elliptical contact shadow on the board plane
        const shEl = flightShadowRef.current;
        if (shEl) {
          if (curr.z > 0.002) {
            const liftRatio = Math.max(0, Math.min(1, curr.z / 0.45));
            const sx = curr.x + sq * 0.5;
            const sy = curr.y + sq * 0.5 + sq * (0.3 + liftRatio * 0.2);
            const rx = sq * (0.28 + liftRatio * 0.14);
            const ry = sq * (0.1 + liftRatio * 0.14 * 0.45);
            const alpha = 0.26 * (1 - liftRatio * 0.35);
            shEl.style.display = 'block';
            shEl.style.width = `${(rx * 2).toFixed(2)}px`;
            shEl.style.height = `${(ry * 2).toFixed(2)}px`;
            shEl.style.transform = `translate3d(${(sx - rx).toFixed(2)}px, ${(sy - ry).toFixed(2)}px, 0)`;
            shEl.style.backgroundColor = `rgba(12, 14, 10, ${alpha.toFixed(3)})`;
          } else {
            shEl.style.display = 'none';
          }
        }

        // Subtle directional motion-blur echoes along -v̂
        const echoEls = flightEchoRefs.current;
        if (flightOverlay.trailMult > 0.01 && speedPx >= 120) {
          const effStrength = 0.55 * flightOverlay.trailMult;
          const echoCount = Math.max(
            1,
            Math.min(echoEls.length, Math.round(3 * Math.min(1.35, flightOverlay.trailMult)))
          );
          const invSpd = 1 / speedPx;
          const dirX = -vx * invSpd;
          const dirY = -vy * invSpd;
          const trailPx = Math.max(
            4,
            Math.min(sq * 1.15, (speedPx / 55) * 0.42 * effStrength * 2.4)
          );
          for (let i = 0; i < echoEls.length; i++) {
            const eEl = echoEls[i];
            if (!eEl) continue;
            if (i >= echoCount) {
              eEl.style.opacity = '0';
              continue;
            }
            const frac = (i + 1) / (echoCount + 1);
            const alpha = Math.max(
              0,
              Math.min(0.42, Math.pow(1 - frac, 1.45) * 0.36 * effStrength)
            );
            if (alpha < 0.02) {
              eEl.style.opacity = '0';
              continue;
            }
            eEl.style.opacity = alpha.toFixed(3);
            eEl.style.transform = `translate3d(${(headX + dirX * trailPx * frac).toFixed(2)}px, ${(headY + dirY * trailPx * frac).toFixed(2)}px, 0) rotate(${rotDeg.toFixed(2)}deg)`;
          }
        } else {
          for (let i = 0; i < echoEls.length; i++) {
            const eEl = echoEls[i];
            if (eEl) eEl.style.opacity = '0';
          }
        }

        if (t >= 1) {
          flightRafRef.current = 0;
          if (flightHiddenElRef.current) {
            flightHiddenElRef.current.style.opacity = '';
            flightHiddenElRef.current = null;
          }
          setFlightOverlay((cur) => (cur && cur.id === curId ? null : cur));
          if (flightOverlay.bounceOn) {
            triggerLandingSettle(
              flightOverlay.destSq,
              flightOverlay.pieceUrl,
              flightOverlay.rotated,
              flightOverlay.toX,
              flightOverlay.toY,
              flightOverlay.size,
              'natural'
            );
          }
          return;
        }

        flightRafRef.current = requestAnimationFrame(tickNatural);
      };

      flightRafRef.current = requestAnimationFrame(tickNatural);

      return () => {
        if (flightRafRef.current) {
          cancelAnimationFrame(flightRafRef.current);
          flightRafRef.current = 0;
        }
        if (flightHiddenElRef.current) {
          flightHiddenElRef.current.style.opacity = '';
          flightHiddenElRef.current = null;
        }
      };
    }

    if (typeof posEl.animate !== 'function') return;

    const posAnim = posEl.animate(
      [
        { transform: `translate3d(${flightOverlay.fromX}px, ${flightOverlay.fromY}px, 0)` },
        { transform: `translate3d(${flightOverlay.toX}px, ${flightOverlay.toY}px, 0)` },
      ],
      {
        duration: flightOverlay.slideMs,
        easing: 'ease-in-out',
        fill: 'forwards',
      }
    );

    const { moveFeel, bounceOn: flightBounce, dirSign, totalMs, easing } = flightOverlay;
    const useFilters = !isCoarsePointerRef.current;
    let innerKeyframes: Keyframe[];
    if (moveFeel === 'playful') {
      innerKeyframes = flightBounce
        ? useFilters
          ? [
              { transform: 'scale(1)', filter: 'drop-shadow(0 0 0 rgba(0,0,0,0))', offset: 0 },
              { transform: 'scale(1.46)', filter: 'drop-shadow(0 14px 12px rgba(0,0,0,0.34))', offset: 0.22 },
              { transform: 'scale(0.88)', filter: 'drop-shadow(0 2px 3px rgba(0,0,0,0.2))', offset: 0.38 },
              { transform: 'scale(1.12)', filter: 'drop-shadow(0 4px 5px rgba(0,0,0,0.12))', offset: 0.56 },
              { transform: 'scale(0.98)', filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.06))', offset: 0.78 },
              { transform: 'scale(1)', filter: 'drop-shadow(0 0 0 rgba(0,0,0,0))', offset: 1 },
            ]
          : [
              { transform: 'scale(1)', offset: 0 },
              { transform: 'scale(1.42)', offset: 0.22 },
              { transform: 'scale(0.89)', offset: 0.38 },
              { transform: 'scale(1.11)', offset: 0.56 },
              { transform: 'scale(0.98)', offset: 0.78 },
              { transform: 'scale(1)', offset: 1 },
            ]
        : useFilters
          ? [
              { transform: 'scale(1)', filter: 'drop-shadow(0 0 0 rgba(0,0,0,0))', offset: 0 },
              { transform: 'scale(1.18)', filter: 'drop-shadow(0 12px 10px rgba(0,0,0,0.34))', offset: 0.48 },
              { transform: 'scale(1)', filter: 'drop-shadow(0 0 0 rgba(0,0,0,0))', offset: 1 },
            ]
          : [
              { transform: 'scale(1)', offset: 0 },
              { transform: 'scale(1.18)', offset: 0.48 },
              { transform: 'scale(1)', offset: 1 },
            ];
    } else if (moveFeel === 'dynamic') {
      innerKeyframes = useFilters
        ? [
            { transform: 'rotate(0deg) scale(1)', filter: 'drop-shadow(0 0 0 rgba(0,0,0,0))', offset: 0 },
            { transform: `rotate(${dirSign * 7.25}deg) scale(1.1)`, filter: 'drop-shadow(0 6px 8px rgba(0,0,0,0.28))', offset: 0.5 },
            { transform: 'rotate(0deg) scale(1)', filter: 'drop-shadow(0 0 0 rgba(0,0,0,0))', offset: 1 },
          ]
        : [
            { transform: 'rotate(0deg) scale(1)', offset: 0 },
            { transform: `rotate(${dirSign * 7.25}deg) scale(1.1)`, offset: 0.5 },
            { transform: 'rotate(0deg) scale(1)', offset: 1 },
          ];
    } else {
      innerKeyframes = useFilters
        ? [
            { transform: 'scale(1)', filter: 'drop-shadow(0 0 0 rgba(34,211,238,0))', offset: 0 },
            { transform: 'scale(1.1)', filter: 'drop-shadow(0 0 10px rgba(34,211,238,0.55))', offset: 0.5 },
            { transform: 'scale(1)', filter: 'drop-shadow(0 0 0 rgba(34,211,238,0))', offset: 1 },
          ]
        : [
            { transform: 'scale(1)', offset: 0 },
            { transform: 'scale(1.1)', offset: 0.5 },
            { transform: 'scale(1)', offset: 1 },
          ];
    }

    const innerAnim = innerEl.animate(innerKeyframes, {
      duration: totalMs,
      easing,
      fill: 'forwards',
    });

    // Directional motion-blur ghost echoes along -v̂ for Arcade / Dynamic / Playful slides
    const echoEls = flightEchoRefs.current;
    if (flightOverlay.trailMult > 0.01 && flightOverlay.slideMs > 0) {
      const dx = flightOverlay.toX - flightOverlay.fromX;
      const dy = flightOverlay.toY - flightOverlay.fromY;
      const dist = Math.hypot(dx, dy);
      const sq = Math.max(1, flightOverlay.size);
      const baseStrength = moveFeel === 'dynamic' ? 1.0 : moveFeel === 'arcade' ? 0.85 : 0.7;
      const effStrength = baseStrength * flightOverlay.trailMult;
      const echoCount = Math.max(
        1,
        Math.min(echoEls.length, Math.round(3.2 * Math.min(1.3, flightOverlay.trailMult)))
      );
      const dirX = dist > 1 ? -dx / dist : 0;
      const dirY = dist > 1 ? -dy / dist : 0;
      const maxLagPx = Math.min(sq * 1.15, dist * 0.42) * Math.min(1.4, flightOverlay.trailMult);
      const startTs = performance.now();
      const slideDur = Math.max(40, flightOverlay.slideMs);
      const easeInOut = (u: number) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);

      const tickEchoes = (now: number) => {
        const u = Math.max(0, Math.min(1, (now - startTs) / slideDur));
        const p = easeInOut(u);
        const speedEnv = Math.sin(u * Math.PI);
        const hx = flightOverlay.fromX + dx * p;
        const hy = flightOverlay.fromY + dy * p;
        const rotDeg = moveFeel === 'dynamic' ? dirSign * 7.25 * speedEnv : 0;
        for (let i = 0; i < echoEls.length; i++) {
          const eEl = echoEls[i];
          if (!eEl) continue;
          if (i >= echoCount || u >= 1 || speedEnv < 0.06) {
            eEl.style.opacity = '0';
            continue;
          }
          const frac = (i + 1) / (echoCount + 1);
          const alpha = Math.max(
            0,
            Math.min(0.46, Math.pow(1 - frac, 1.35) * 0.34 * effStrength * speedEnv)
          );
          eEl.style.opacity = alpha.toFixed(3);
          eEl.style.transform = `translate3d(${(hx + dirX * maxLagPx * frac * speedEnv).toFixed(2)}px, ${(hy + dirY * maxLagPx * frac * speedEnv).toFixed(2)}px, 0) rotate(${rotDeg.toFixed(2)}deg)`;
        }
        if (u < 1) {
          flightRafRef.current = requestAnimationFrame(tickEchoes);
        } else {
          flightRafRef.current = 0;
        }
      };
      flightRafRef.current = requestAnimationFrame(tickEchoes);
    }

    flightTimerRef.current = window.setTimeout(() => {
      if (flightRafRef.current) {
        cancelAnimationFrame(flightRafRef.current);
        flightRafRef.current = 0;
      }
      if (flightHiddenElRef.current) {
        flightHiddenElRef.current.style.opacity = '';
        flightHiddenElRef.current = null;
      }
      setFlightOverlay((cur) => (cur && cur.id === curId ? null : cur));
      flightTimerRef.current = null;
      if (flightBounce && (moveFeel === 'arcade' || moveFeel === 'dynamic')) {
        triggerLandingSettle(
          flightOverlay.destSq,
          flightOverlay.pieceUrl,
          flightOverlay.rotated,
          flightOverlay.toX,
          flightOverlay.toY,
          flightOverlay.size,
          moveFeel
        );
      }
    }, totalMs + 8);

    return () => {
      posAnim.cancel();
      innerAnim.cancel();
      if (flightRafRef.current) {
        cancelAnimationFrame(flightRafRef.current);
        flightRafRef.current = 0;
      }
      if (flightTimerRef.current !== null) {
        window.clearTimeout(flightTimerRef.current);
        flightTimerRef.current = null;
      }
      if (flightHiddenElRef.current) {
        flightHiddenElRef.current.style.opacity = '';
        flightHiddenElRef.current = null;
      }
    };
  }, [flightOverlay, triggerLandingSettle]);

  // Detect single-ply moves & captures for expressive capture burst + motion blur trail.
  useEffect(() => {
    const nextPieces = parseFenPieces(fen);
    const prev = prevBoardSnapRef.current;
    prevBoardSnapRef.current = { fen, orientation, pieces: nextPieces };

    if (!prev || prev.fen === fen || prev.orientation !== orientation) {
      if (prev && prev.orientation !== orientation) {
        clearFlightOverlay();
        clearSettleOverlay();
      }
      return;
    }
    if (snapBackTimerRef.current !== null) {
      window.clearTimeout(snapBackTimerRef.current);
      snapBackTimerRef.current = null;
    }
    draggedOrigSqRef.current = null;

    if (!expressiveActive || !boardBox || boardBox.width <= 0) {
      lastDragReleaseRef.current = { time: 0, destSq: null };
      return;
    }

    const countDelta = nextPieces.size - prev.pieces.size;
    // Guard against multi-ply jumps or loading a brand new game.
    let changedCount = 0;
    const allKeys = new Set([...prev.pieces.keys(), ...nextPieces.keys()]);
    for (const k of allKeys) {
      if (prev.pieces.get(k) !== nextPieces.get(k)) changedCount++;
    }
    if (changedCount === 0 || changedCount > 4) {
      lastDragReleaseRef.current = { time: 0, destSq: null };
      return;
    }

    // Resolve actual (orig, dest): prefer lastMove when it matches the piece diff,
    // otherwise infer from the diff (handles stepping backward in review & undo!).
    let moveOrig: string | null = null;
    let moveDest: string | null = null;
    if (
      lastMoveFrom &&
      lastMoveTo &&
      prev.pieces.get(lastMoveFrom) &&
      nextPieces.get(lastMoveTo) &&
      !nextPieces.has(lastMoveFrom)
    ) {
      moveOrig = lastMoveFrom;
      moveDest = lastMoveTo;
    } else {
      const inferred = inferSingleMoveFromDiff(prev.pieces, nextPieces);
      if (inferred) {
        moveOrig = inferred.orig;
        moveDest = inferred.dest;
      }
    }
    if (!moveOrig || !moveDest) {
      lastDragReleaseRef.current = { time: 0, destSq: null };
      return;
    }

    const dragRel = lastDragReleaseRef.current;
    const wasDragged =
      dragRel.time > 0 &&
      performance.now() - dragRel.time < 220 &&
      (!dragRel.destSq || dragRel.destSq === moveDest);
    lastDragReleaseRef.current = { time: 0, destSq: null };

    const sqPx = boardBox.width / 8;
    const prevPieceAtOrig = prev.pieces.get(moveOrig);
    const nextPieceAtDest = nextPieces.get(moveDest);
    const prevPieceAtDest = prev.pieces.get(moveDest);
    if (!prevPieceAtOrig || !nextPieceAtDest) return;

    const fromPos = squareToTopLeftPx(moveOrig, orientation, sqPx);
    const toPos = squareToTopLeftPx(moveDest, orientation, sqPx);
    if (!fromPos || !toPos) return;

    const vx = toPos.x - fromPos.x;
    const vy = toPos.y - fromPos.y;
    const lengthPx = Math.hypot(vx, vy);
    const distSquares = lengthPx / Math.max(1, sqPx);
    const isKnight = prevPieceAtOrig[1] === 'N';
    const dirSign = Math.abs(vx) > 2 ? (vx > 0 ? 1 : -1) : 1;
    const moveFeel = resolvedPreset.moveFeel;
    const movedColor = nextPieceAtDest[0] === 'w' ? 'white' : 'black';
    const rotated = Boolean(
      tabletopMirrored &&
        ((orientation === 'white' && movedColor === 'black') ||
          (orientation === 'black' && movedColor === 'white'))
    );
    const movedPieceUrl = getPieceAssetUrl(pieceSetId, nextPieceAtDest);
    const naturalFlightMs = Math.round(
      effectiveAnimMs * (1 + resolvedPreset.distanceScale * Math.max(0, distSquares - 1))
    );

    // 1. Capture burst (normal capture or en passant)
    let capturedSquare: string | null = null;
    let capturedCode: string | null = null;
    if (
      countDelta === -1 &&
      prevPieceAtDest &&
      prevPieceAtDest[0] !== prevPieceAtOrig[0]
    ) {
      capturedSquare = moveDest;
      capturedCode = prevPieceAtDest;
    } else if (countDelta === -1 && prevPieceAtOrig[1] === 'P') {
      const epSq = `${moveDest[0]}${moveOrig[1]}`;
      const epPrev = prev.pieces.get(epSq);
      if (epPrev && epPrev[0] !== prevPieceAtOrig[0] && !nextPieces.has(epSq)) {
        capturedSquare = epSq;
        capturedCode = epPrev;
      }
    }

    const capMode = resolvedPreset.captureMode;
    const isCapture = Boolean(capturedSquare && capturedCode);
    const impactDelayMs =
      wasDragged || effectiveAnimMs <= 0
        ? 0
        : moveFeel === 'natural'
          ? Math.round(naturalFlightMs * 0.82)
          : moveFeel === 'playful'
            ? 148
            : Math.round(effectiveAnimMs * 0.72);
    const puffDelayMs =
      wasDragged || effectiveAnimMs <= 0
        ? 0
        : moveFeel === 'natural'
          ? naturalFlightMs
          : effectiveAnimMs;

    if (isCapture && capturedSquare && capturedCode && capMode !== 'fade') {
      const capPos = squareToTopLeftPx(capturedSquare, orientation, sqPx);
      if (capPos) {
        const popY = bounceOn ? -sqPx * resolvedPreset.capturePopPct : 0;
        fxSeqRef.current += 1;
        const id = fxSeqRef.current;
        if (captureTimerRef.current !== null) window.clearTimeout(captureTimerRef.current);
        setCaptureBurst({
          id,
          square: capturedSquare,
          pieceUrl: getPieceAssetUrl(pieceSetId, capturedCode),
          x: capPos.x,
          y: capPos.y,
          size: sqPx,
          scaleTarget: captureScaleTarget,
          popY,
          haloAlpha: resolvedPreset.captureHaloAlpha,
          impactDelayMs,
        });
        captureTimerRef.current = window.setTimeout(() => {
          setCaptureBurst((cur) => (cur && cur.id === id ? null : cur));
          captureTimerRef.current = null;
        }, impactDelayMs + 280);
      }
    }

    // Playful whole-board micro-shake on captures
    if (isCapture && resolvedPreset.hasBoardShake && bounceOn) {
      if (shakeTimerRef.current !== null) window.clearTimeout(shakeTimerRef.current);
      shakeTimerRef.current = window.setTimeout(() => {
        setBoardShaking(true);
        shakeTimerRef.current = window.setTimeout(() => {
          setBoardShaking(false);
          shakeTimerRef.current = null;
        }, 185);
      }, impactDelayMs);
    }

    // 2. Flight curve on click/auto moves, OR immediate base-anchored Piece Bounciness settle on drag drop
    if (wasDragged && effectiveAnimMs > 0 && moveFeel !== 'plain') {
      clearFlightOverlay();
      if (bounceOn) {
        triggerLandingSettle(
          moveDest,
          movedPieceUrl,
          rotated,
          toPos.x,
          toPos.y,
          sqPx,
          moveFeel
        );
      }
    } else if (!wasDragged && effectiveAnimMs > 0 && moveFeel !== 'plain') {
      clearFlightOverlay();
      clearSettleOverlay();
      fxSeqRef.current += 1;
      const totalMs =
        moveFeel === 'natural'
          ? naturalFlightMs
          : moveFeel === 'playful'
            ? bounceOn
              ? 520
              : 210
            : effectiveAnimMs;
      setFlightOverlay({
        id: fxSeqRef.current,
        destSq: moveDest,
        pieceUrl: movedPieceUrl,
        rotated,
        isKnight,
        distSquares,
        fromX: fromPos.x,
        fromY: fromPos.y,
        toX: toPos.x,
        toY: toPos.y,
        size: sqPx,
        slideMs: moveFeel === 'natural' ? naturalFlightMs : effectiveAnimMs,
        totalMs,
        dirSign,
        moveFeel,
        bounceOn,
        trailMult: trailMultiplier,
        easing: resolvedPreset.previewEasing,
      });
    }

    // 3. Tapered ribbon trail, landing dust ring, ripple, square pop, and landing dust VFX
    const hasTrail =
      !wasDragged &&
      effectiveAnimMs > 0 &&
      resolvedPreset.trailMode !== 'none' &&
      trailMultiplier > 0.01 &&
      lengthPx >= sqPx * 0.9;
    const showLandingPuff = Boolean(effectiveAnimMs > 0 && resolvedPreset.hasLandingPuff);
    const hasOverlayVfx =
      hasTrail ||
      showLandingPuff ||
      resolvedPreset.rippleMode !== 'none' ||
      resolvedPreset.hasSquarePop ||
      resolvedPreset.hasLandingDust ||
      (isCapture && resolvedPreset.captureMode === 'arcade');
    if (hasOverlayVfx) {
      fxSeqRef.current += 1;
      const id = fxSeqRef.current;
      if (trailTimerRef.current !== null) window.clearTimeout(trailTimerRef.current);
      setMoveVfx({
        id,
        fromCenterX: fromPos.x + sqPx / 2,
        fromCenterY: fromPos.y + sqPx / 2,
        toCenterX: toPos.x + sqPx / 2,
        toCenterY: toPos.y + sqPx / 2,
        toX: toPos.x,
        toY: toPos.y,
        lengthPx,
        angleRad: Math.atan2(vy, vx),
        size: sqPx,
        durationMs: moveFeel === 'natural' ? naturalFlightMs : effectiveAnimMs,
        impactDelayMs,
        puffDelayMs,
        showTrail: hasTrail,
        showLandingPuff,
        isCapture,
        movedColor,
      });
      trailTimerRef.current = window.setTimeout(() => {
        setMoveVfx((cur) => (cur && cur.id === id ? null : cur));
        trailTimerRef.current = null;
      }, Math.max(effectiveAnimMs, puffDelayMs) + impactDelayMs + 480);
    }
  }, [fen, orientation, lastMoveFrom, lastMoveTo, pieceSetId, expressiveActive, effectiveAnimMs, boardBox, resolvedPreset, bounceOn, trailMultiplier, captureScaleTarget, tabletopMirrored, clearFlightOverlay, clearSettleOverlay, triggerLandingSettle]);

  // Exact ChessSwayPhysics pendulum drag-sway (outer translates pointer position,
  // inner rotates/lifts/scales around 50% 18% — ZERO orbit drift on any square).
  // Also tracks manual drag drops even when sway is disabled so dragged drops
  // never replay a click-move flight overlay.
  useEffect(() => {
    if (!swayActive && !expressiveActive) return;

    const MAX_TILT_DEG = 35;
    const STIFFNESS = 220;
    const DAMPING = 10.5;
    const VEL_TAU = 0.02;
    const ACCEL_TAU = 0.03;
    const LIFT_SCALE = 1.15;

    const syncCgDragTarget = (clientX: number, clientY: number): boolean => {
      if (!swayActive) return false;
      const api = apiRef.current;
      const cur = api?.state.draggable.current;
      const rect = boardRectRef.current ?? refreshBoardRect();
      const posEl = swayPosRef.current;
      const imgEl = swayImgRef.current;
      if (!cur || !cur.started || !rect || rect.width <= 0 || !posEl || !imgEl) {
        return false;
      }
      const sq = rect.width / 8;
      const piece = cur.piece;
      const code = `${piece.color === 'white' ? 'w' : 'b'}${ROLE_TO_PIECE_CODE[piece.role] ?? 'P'}`;
      const url = getPieceAssetUrl(pieceSetId, code);
      if (imgEl.dataset.code !== `${pieceSetId}:${code}`) {
        imgEl.src = url;
        imgEl.dataset.code = `${pieceSetId}:${code}`;
      }
      const rotated = Boolean(
        tabletopMirrored &&
          ((orientation === 'white' && piece.color === 'black') ||
            (orientation === 'black' && piece.color === 'white'))
      );
      imgEl.style.transform = rotated ? 'rotate(180deg)' : '';
      const px = (cur.pos ? cur.pos[0] : clientX) - rect.left - sq / 2;
      const py = (cur.pos ? cur.pos[1] : clientY) - rect.top - sq / 2;
      posEl.style.width = `${sq}px`;
      posEl.style.height = `${sq}px`;
      posEl.style.transform = `translate3d(${px.toFixed(2)}px, ${py.toFixed(2)}px, 0)`;
      posEl.style.display = 'block';
      if (wrapRef.current) wrapRef.current.dataset.swayDragging = 'true';
      return true;
    };

    const tickSway = (now: number) => {
      const s = swayStateRef.current;
      const dt = Math.min(0.05, Math.max(0.001, (now - s.lastFrameT) / 1000));
      s.lastFrameT = now;

      const isPeekActive = Boolean(peekDragRef.current && !peekDragRef.current.snapping && peekInnerRef.current);
      const isCgActive = !isPeekActive && syncCgDragTarget(s.pointerX, s.pointerY);

      if (!isCgActive && !isPeekActive) {
        resetSway();
        return;
      }
      s.isPeek = isPeekActive;
      const innerEl = isPeekActive ? peekInnerRef.current : swayInnerRef.current;
      if (!innerEl) {
        resetSway();
        return;
      }

      let rawVx = 0;
      let rawVy = 0;
      if (s.hasMoved) {
        rawVx = Math.max(-3500, Math.min(3500, s.pendingDx / dt));
        rawVy = Math.max(-3500, Math.min(3500, s.pendingDy / dt));
        s.pendingDx = 0;
        s.pendingDy = 0;
        s.hasMoved = false;
      }

      const vAlpha = 1 - Math.exp(-dt / VEL_TAU);
      s.prevVx = s.vx;
      s.vx += (rawVx - s.vx) * vAlpha;
      s.vy += (rawVy - s.vy) * vAlpha;

      const rawAx = Math.max(-18000, Math.min(18000, (s.vx - s.prevVx) / dt));
      const aAlpha = 1 - Math.exp(-dt / ACCEL_TAU);
      s.ax += (rawAx - s.ax) * aAlpha;

      if (Math.abs(s.vx) < 0.5 && !s.hasMoved) s.vx = 0;
      if (Math.abs(s.vy) < 0.5 && !s.hasMoved) s.vy = 0;
      if (Math.abs(s.ax) < 5 && s.vx === 0) s.ax = 0;

      const velocityScale = 420 / Math.max(0.05, swayStrength);
      const targetDeg =
        MAX_TILT_DEG * Math.tanh((s.vx * 0.85 + s.ax * 0.025) / velocityScale);
      const targetRad = targetDeg * (Math.PI / 180);

      const steps = Math.max(1, Math.ceil(dt * 120));
      const h = dt / steps;
      const liftTarget = Math.max(-8, Math.min(8, -s.vy * 0.008));
      const squashTarget = Math.max(0, Math.min(0.055, Math.abs(s.vy) / 1800));

      for (let i = 0; i < steps; i++) {
        const alpha = STIFFNESS * (targetRad - s.theta) - DAMPING * s.omega;
        s.omega += alpha * h;
        s.theta += s.omega * h;

        const zAcc = 280 * (1 - s.z) - 24 * s.zVel;
        s.zVel += zAcc * h;
        s.z = Math.max(0, Math.min(1.08, s.z + s.zVel * h));

        const liftAcc = 180 * (liftTarget - s.liftOffset) - 16 * s.liftVel;
        s.liftVel += liftAcc * h;
        s.liftOffset += s.liftVel * h;
      }

      const sqAlpha = 1 - Math.exp(-dt / 0.05);
      s.squash += (squashTarget - s.squash) * sqAlpha;

      const tiltDeg = s.theta * (180 / Math.PI);
      const curScale = 1 + (LIFT_SCALE - 1) * s.z;
      const sx = curScale * (1 - s.squash * 0.55);
      const sy = curScale * (1 + s.squash);
      // Lift slightly higher on touch so your thumb doesn't obscure the dragged piece.
      const baseLift = s.isTouch ? -14 : -7;
      const ty = baseLift * s.z + s.liftOffset * s.z;

      innerEl.style.transform = `translate3d(0px, ${ty.toFixed(2)}px, 0px) rotate(${tiltDeg.toFixed(2)}deg) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
      // Skip per-frame drop-shadow blur rasterization on mobile/touch GPUs to keep 60/120fps locked.
      if (!s.isTouch && !isCoarsePointerRef.current) {
        const sinT = Math.sin(s.theta);
        const shX = -sinT * 18 * s.z;
        const shY = 3 + 13 * s.z + Math.max(0, s.liftOffset * 0.35) + Math.abs(sinT) * 4;
        const shBlur = 4 + 12 * s.z + Math.abs(sinT) * 5;
        const shAlpha = Math.max(0.16, Math.min(0.34, 0.32 - Math.abs(sinT) * 0.06)) * s.z;
        innerEl.style.filter = `drop-shadow(${shX.toFixed(1)}px ${shY.toFixed(1)}px ${shBlur.toFixed(1)}px rgba(10, 8, 5, ${shAlpha.toFixed(3)}))`;
      } else if (innerEl.style.filter) {
        innerEl.style.filter = '';
      }

      s.raf = requestAnimationFrame(tickSway);
    };

    const startLoop = (x: number, y: number, isTouch: boolean) => {
      const s = swayStateRef.current;
      s.active = true;
      s.isTouch = isTouch;
      s.pointerX = x;
      s.pointerY = y;
      s.pendingDx = 0;
      s.pendingDy = 0;
      s.hasMoved = false;
      s.vx = 0;
      s.vy = 0;
      s.prevVx = 0;
      s.ax = 0;
      s.theta = 0;
      s.omega = 0;
      s.z = 0;
      s.zVel = 0;
      s.liftOffset = 0;
      s.liftVel = 0;
      s.squash = 0;
      if (!s.raf) {
        s.lastFrameT = performance.now();
        s.raf = requestAnimationFrame(tickSway);
      }
    };

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      clearFlightOverlay();
      clearSettleOverlay();
      lastDragReleaseRef.current = { time: 0, destSq: null };
      if (snapBackTimerRef.current !== null) {
        window.clearTimeout(snapBackTimerRef.current);
        snapBackTimerRef.current = null;
      }
      draggedOrigSqRef.current = null;
      dragOriginRef.current = { x: e.clientX, y: e.clientY, movedPx: 0, active: true };
      // Start sway immediately after Chessground's own mousedown/touchstart runs
      requestAnimationFrame(() => {
        if (!dragOriginRef.current.active) return;
        const cgOrig = apiRef.current?.state.draggable.current?.orig ?? null;
        if (cgOrig) draggedOrigSqRef.current = cgOrig;
        if (!swayActive) return;
        const hasCg = Boolean(apiRef.current?.state.draggable.current?.started);
        const hasPeek = Boolean(peekDragRef.current && !peekDragRef.current.snapping);
        if (hasCg || hasPeek) {
          startLoop(e.clientX, e.clientY, e.pointerType === 'touch');
        }
      });
    };

    const onMove = (e: PointerEvent) => {
      const d = dragOriginRef.current;
      if (!d.active) return;
      d.movedPx = Math.max(d.movedPx, Math.hypot(e.clientX - d.x, e.clientY - d.y));
      if (!draggedOrigSqRef.current) {
        const cgOrig = apiRef.current?.state.draggable.current?.orig ?? null;
        if (cgOrig) draggedOrigSqRef.current = cgOrig;
      }
      if (!swayActive) return;
      const s = swayStateRef.current;
      if (!s.active) {
        const hasCg = Boolean(apiRef.current?.state.draggable.current?.started);
        const hasPeek = Boolean(peekDragRef.current && !peekDragRef.current.snapping);
        if (hasCg || hasPeek) {
          startLoop(e.clientX, e.clientY, e.pointerType === 'touch');
        }
        return;
      }
      s.pendingDx += e.clientX - s.pointerX;
      s.pendingDy += e.clientY - s.pointerY;
      s.pointerX = e.clientX;
      s.pointerY = e.clientY;
      s.hasMoved = true;
      if (!s.isPeek) {
        syncCgDragTarget(e.clientX, e.clientY);
      }
    };

    const onUp = (e: PointerEvent) => {
      const d = dragOriginRef.current;
      const wasDragged = d.active && d.movedPx > 14;
      const origSq = draggedOrigSqRef.current;
      d.active = false;
      d.movedPx = 0;
      if (wasDragged) {
        const rect = boardRectRef.current;
        let destSq: string | null = null;
        if (rect && rect.width > 0 && rect.height > 0) {
          const rx = e.clientX - rect.left;
          const ry = e.clientY - rect.top;
          if (rx >= 0 && ry >= 0 && rx < rect.width && ry < rect.height) {
            const col = Math.min(7, Math.floor((rx / rect.width) * 8));
            const row = Math.min(7, Math.floor((ry / rect.height) * 8));
            const file = orientation === 'white' ? col : 7 - col;
            const rank = orientation === 'white' ? 7 - row : row;
            destSq = `${String.fromCharCode(97 + file)}${rank + 1}`;
          }
        }
        lastDragReleaseRef.current = { time: performance.now(), destSq };
        // If the piece snaps back to its origin square without changing FEN,
        // play the Piece Bounciness base-anchored settle on the origin square.
        if (origSq && expressiveActive && bounceOn && resolvedPreset.moveFeel !== 'plain') {
          const snapFen = prevBoardSnapRef.current?.fen;
          const feelId = resolvedPreset.moveFeel;
          if (snapBackTimerRef.current !== null) window.clearTimeout(snapBackTimerRef.current);
          snapBackTimerRef.current = window.setTimeout(() => {
            snapBackTimerRef.current = null;
            if (prevBoardSnapRef.current?.fen !== snapFen) return;
            const r = boardRectRef.current;
            const code = prevBoardSnapRef.current?.pieces.get(origSq);
            if (!r || r.width <= 0 || !code) return;
            const sqPx = r.width / 8;
            const pos = squareToTopLeftPx(origSq, orientation, sqPx);
            if (!pos) return;
            const col = code[0] === 'w' ? 'white' : 'black';
            const rot = Boolean(
              tabletopMirrored &&
                ((orientation === 'white' && col === 'black') ||
                  (orientation === 'black' && col === 'white'))
            );
            triggerLandingSettle(
              origSq,
              getPieceAssetUrl(pieceSetId, code),
              rot,
              pos.x,
              pos.y,
              sqPx,
              feelId
            );
          }, 24);
        }
      }
      resetSway();
    };

    const wrap = wrapRef.current;
    wrap?.addEventListener('pointerdown', onDown, { passive: true });
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp, { capture: true, passive: true });
    window.addEventListener('pointercancel', onUp, { capture: true, passive: true });
    return () => {
      wrap?.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('pointercancel', onUp, true);
      resetSway();
    };
  }, [swayActive, expressiveActive, bounceOn, resolvedPreset.moveFeel, swayStrength, pieceSetId, orientation, tabletopMirrored, resetSway, clearFlightOverlay, clearSettleOverlay, triggerLandingSettle]);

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
      const posEl = peekElRef.current;
      if (posEl) {
        posEl.style.transform = `translate3d(${nextX}px, ${nextY}px, 0)`;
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
      const posEl = peekElRef.current;
      const innerEl = peekInnerRef.current;
      if (posEl) {
        posEl.style.transition = 'transform 140ms cubic-bezier(0.2, 0.9, 0.3, 1)';
        posEl.style.transform = `translate3d(${cur.origX}px, ${cur.origY}px, 0)`;
      }
      if (innerEl) {
        innerEl.style.transition = 'transform 140ms cubic-bezier(0.22, 1.35, 0.36, 1), filter 140ms ease';
        innerEl.style.transform = 'translate3d(0px, 0px, 0px) rotate(0deg) scale(1)';
        innerEl.style.filter = 'none';
      }
      peekSnapTimerRef.current = window.setTimeout(() => {
        const settleOrig = cur.orig;
        const settleUrl = cur.pieceUrl;
        const settleRot = cur.rotated;
        const settleX = cur.origX;
        const settleY = cur.origY;
        const settleSize = cur.size;
        clearPeekDrag();
        if (expressiveActive && bounceOn && resolvedPreset.moveFeel !== 'plain') {
          triggerLandingSettle(
            settleOrig,
            settleUrl,
            settleRot,
            settleX,
            settleY,
            settleSize,
            resolvedPreset.moveFeel
          );
        }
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
  }, [peekDrag, reducedMotion, clearPeekDrag, expressiveActive, bounceOn, resolvedPreset.moveFeel, triggerLandingSettle]);

  useEffect(() => {
    if (!interactive) setDropHoverImperative(null);
  }, [interactive, setDropHoverImperative]);

  // Clear the target tint if the pointer is released outside the board.
  useEffect(() => {
    const clear = () => setDropHoverImperative(null);
    window.addEventListener('pointerup', clear);
    window.addEventListener('pointercancel', clear);
    return () => {
      window.removeEventListener('pointerup', clear);
      window.removeEventListener('pointercancel', clear);
    };
  }, [setDropHoverImperative]);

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
    setDropHoverImperative(next);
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
  const badgeSizePx = squarePx > 0 ? Math.max(20, Math.min(54, Math.round(squarePx * 0.50))) : 42;
  const badgePos = badge ? squareToPercentPosition(badge.square, orientation, squarePx, badgeSizePx) : null;
  const trailRgb = moveVfx?.movedColor === 'black' ? '0,0,0' : '255,255,255';

  return (
    <div
      ref={wrapRef}
      style={boardStyle}
      data-piece-set={pieceSetId}
      data-expressive={expressiveActive ? 'true' : undefined}
      data-sway={swayActive ? 'true' : undefined}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => {
        finishAnnotationDrag(e);
        setDropHoverImperative(null);
      }}
      onPointerCancel={(e) => {
        cancelAnnotationDrag(e);
        setDropHoverImperative(null);
      }}
      onPointerLeave={() => setDropHoverImperative(null)}
      onContextMenu={(e) => e.preventDefault()}
      className={`pb-board-wrap pb-board-shell relative aspect-square w-full h-full select-none touch-none${
        boardShaking ? ' pb-board-shake' : ''
      }${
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
          />

          {expressiveActive && moveVfx && (
            <div key={`vfx-${moveVfx.id}`} aria-hidden="true" className="pointer-events-none absolute inset-0 z-[7]">
              {moveVfx.showTrail && resolvedPreset.trailMode !== 'none' && (
                <div
                  className="pb-trail-ribbon pointer-events-none absolute"
                  style={{
                    left: moveVfx.fromCenterX,
                    top: moveVfx.fromCenterY,
                    width: moveVfx.lengthPx,
                    height: moveVfx.size * (resolvedPreset.trailMode === 'cyan' ? 0.38 : 0.54),
                    borderRadius: 999,
                    background:
                      resolvedPreset.trailMode === 'cyan'
                        ? `linear-gradient(to right, rgba(34,211,238,0) 0%, rgba(34,211,238,${Math.min(0.75, 0.34 * trailMultiplier).toFixed(3)}) 52%, rgba(34,211,238,${Math.min(0.95, 0.88 * trailMultiplier).toFixed(3)}) 100%)`
                        : `linear-gradient(to right, rgba(${trailRgb},0) 0%, rgba(${trailRgb},${Math.min(0.45, 0.18 * trailMultiplier).toFixed(3)}) 48%, rgba(${trailRgb},${Math.min(0.88, 0.56 * trailMultiplier).toFixed(3)}) 100%)`,
                    filter: isCoarsePointerRef.current
                      ? undefined
                      : resolvedPreset.trailMode === 'cyan'
                        ? 'drop-shadow(0 0 8px rgba(34,211,238,0.55))'
                        : 'drop-shadow(0 0 6px rgba(0,0,0,0.22))',
                    ['--pb-trail-rot' as string]: `${moveVfx.angleRad}rad`,
                    ['--pb-trail-dur' as string]: `${moveVfx.durationMs}ms`,
                  }}
                />
              )}

              {moveVfx.showLandingPuff && (
                <div
                  className="pb-landing-puff pointer-events-none absolute rounded-full opacity-0"
                  style={{
                    left: moveVfx.toCenterX,
                    top: moveVfx.toCenterY + moveVfx.size * 0.12,
                    width: moveVfx.size * 1.04,
                    height: moveVfx.size * 1.04,
                    borderStyle: 'solid',
                    borderColor: 'rgba(255, 252, 240, 1)',
                    ['--pb-vfx-delay' as string]: `${moveVfx.puffDelayMs}ms`,
                  }}
                />
              )}

              {resolvedPreset.hasSquarePop && bounceOn && (
                <div
                  className="pb-playful-square-pop pointer-events-none absolute rounded-[2px]"
                  style={{
                    left: moveVfx.toX,
                    top: moveVfx.toY,
                    width: moveVfx.size,
                    height: moveVfx.size,
                    backgroundColor: theme.lastMoveLight,
                    ['--pb-vfx-delay' as string]: `${moveVfx.impactDelayMs}ms`,
                  }}
                />
              )}

              {moveVfx.isCapture && resolvedPreset.captureMode === 'arcade' && (
                <div
                  className="pb-arcade-capture-glow pointer-events-none absolute rounded-full opacity-0"
                  style={{
                    left: moveVfx.toCenterX,
                    top: moveVfx.toCenterY,
                    width: moveVfx.size * 1.4,
                    height: moveVfx.size * 1.4,
                    background:
                      'radial-gradient(circle, rgba(255,95,45,0.85) 0%, rgba(255,140,35,0.45) 45%, rgba(255,95,45,0) 75%)',
                    ['--pb-vfx-delay' as string]: `${moveVfx.impactDelayMs}ms`,
                  }}
                />
              )}

              {resolvedPreset.rippleMode !== 'none' && (
                <div
                  className={`pointer-events-none absolute rounded-full border-2 border-white opacity-0 ${
                    resolvedPreset.rippleMode === 'playful' ? 'pb-ripple-playful' : 'pb-ripple-dynamic'
                  }`}
                  style={{
                    left: moveVfx.toCenterX,
                    top: moveVfx.toCenterY,
                    width: moveVfx.size * 0.85,
                    height: moveVfx.size * 0.85,
                    ['--pb-vfx-delay' as string]: `${moveVfx.impactDelayMs}ms`,
                  }}
                />
              )}

              {resolvedPreset.hasLandingDust &&
                bounceOn &&
                [0, 60, 120, 180, 240, 300].map((deg) => (
                  <span
                    key={deg}
                    className="pb-dust-puff pointer-events-none absolute h-2 w-2 rounded-full bg-[#e9e6de]/80 opacity-0"
                    style={{
                      left: moveVfx.toCenterX,
                      top: moveVfx.toCenterY,
                      ['--pb-dust-angle' as string]: `${deg}deg`,
                      ['--pb-dust-dist' as string]: `${moveVfx.size * 0.56}px`,
                      ['--pb-vfx-delay' as string]: `${moveVfx.impactDelayMs}ms`,
                    }}
                  />
                ))}
            </div>
          )}

          {expressiveActive && captureBurst && resolvedPreset.captureMode !== 'fade' && (
            <div key={`capture-${captureBurst.id}`} aria-hidden="true" className="pointer-events-none absolute inset-0 z-[9]">
              {captureBurst.haloAlpha > 0 && (
                <div
                  className="pb-capture-halo pointer-events-none absolute rounded-full opacity-0"
                  style={{
                    left: captureBurst.x + captureBurst.size / 2,
                    top: captureBurst.y + captureBurst.size / 2,
                    width: captureBurst.size * 0.92,
                    height: captureBurst.size * 0.92,
                    background:
                      'radial-gradient(circle, rgba(255,255,255,1) 0%, rgba(255,255,255,0.45) 45%, rgba(255,255,255,0) 78%)',
                    ['--pb-vfx-delay' as string]: `${captureBurst.impactDelayMs}ms`,
                    ['--pb-cap-scale' as string]: String(captureBurst.scaleTarget),
                    ['--pb-cap-halo' as string]: String(captureBurst.haloAlpha),
                  }}
                />
              )}
              <img
                src={captureBurst.pieceUrl}
                alt=""
                draggable={false}
                style={{
                  left: captureBurst.x,
                  top: captureBurst.y,
                  width: captureBurst.size,
                  height: captureBurst.size,
                  ['--pb-vfx-delay' as string]: `${captureBurst.impactDelayMs}ms`,
                  ['--pb-cap-scale' as string]: String(captureBurst.scaleTarget),
                  ['--pb-cap-pop-y' as string]: `${captureBurst.popY}px`,
                }}
                className="pb-capture-piece-fade pointer-events-none absolute select-none"
              />
            </div>
          )}

          {expressiveActive && flightOverlay && (
            <>
              {/* Grounded elliptical contact shadow under lifted Natural piece */}
              {flightOverlay.moveFeel === 'natural' && (
                <div
                  key={`fsh-${flightOverlay.id}`}
                  ref={flightShadowRef}
                  aria-hidden="true"
                  style={{ display: 'none' }}
                  className="pointer-events-none absolute left-0 top-0 z-[10] rounded-full will-change-transform"
                />
              )}

              {/* Directional motion-blur piece echoes for Natural / Arcade / Dynamic / Playful */}
              {flightOverlay.trailMult > 0.01 &&
                [0, 1, 2, 3].map((idx) => (
                  <div
                    key={`fecho-${flightOverlay.id}-${idx}`}
                    ref={(el) => {
                      flightEchoRefs.current[idx] = el;
                    }}
                    aria-hidden="true"
                    style={{
                      width: flightOverlay.size,
                      height: flightOverlay.size,
                      opacity: 0,
                      transformOrigin: '50% 50%',
                      filter:
                        !isCoarsePointerRef.current && flightOverlay.moveFeel === 'arcade'
                          ? 'drop-shadow(0 0 6px rgba(34,211,238,0.55))'
                          : undefined,
                    }}
                    className="pointer-events-none absolute left-0 top-0 z-[11] select-none will-change-transform"
                  >
                    <img
                      src={flightOverlay.pieceUrl}
                      alt=""
                      draggable={false}
                      style={{
                        transform: flightOverlay.rotated ? 'rotate(180deg)' : undefined,
                      }}
                      className="h-full w-full select-none object-contain"
                    />
                  </div>
                ))}

              <div
                key={`flight-${flightOverlay.id}`}
                ref={flightPosRef}
                aria-hidden="true"
                style={{
                  width: flightOverlay.size,
                  height: flightOverlay.size,
                  transform: `translate3d(${flightOverlay.fromX}px, ${flightOverlay.fromY}px, 0)`,
                }}
                className="pointer-events-none absolute left-0 top-0 z-[12] select-none will-change-transform"
              >
                <div
                  ref={flightInnerRef}
                  style={{
                    transformOrigin: flightOverlay.moveFeel === 'playful' ? '50% 60%' : '50% 50%',
                  }}
                  className="h-full w-full will-change-transform"
                >
                  <img
                    src={flightOverlay.pieceUrl}
                    alt=""
                    draggable={false}
                    style={{
                      transform: flightOverlay.rotated ? 'rotate(180deg)' : undefined,
                    }}
                    className="h-full w-full select-none object-contain"
                  />
                </div>
              </div>
            </>
          )}

          {/* 2-layer base-anchored (50% 88%) Piece Bounciness landing settle */}
          {expressiveActive && settleOverlay && (
            <div
              key={`settle-${settleOverlay.id}`}
              aria-hidden="true"
              style={{
                width: settleOverlay.size,
                height: settleOverlay.size,
                transform: `translate3d(${settleOverlay.x}px, ${settleOverlay.y}px, 0)`,
              }}
              className="pointer-events-none absolute left-0 top-0 z-[12] select-none will-change-transform"
            >
              <div
                ref={settleInnerRef}
                style={{ transformOrigin: '50% 88%' }}
                className="h-full w-full will-change-transform"
              >
                <img
                  src={settleOverlay.pieceUrl}
                  alt=""
                  draggable={false}
                  style={{
                    transform: settleOverlay.rotated ? 'rotate(180deg)' : undefined,
                  }}
                  className="h-full w-full select-none object-contain"
                />
              </div>
            </div>
          )}

          {/* 2-layer pendulum sway overlay for active Chessground piece drags */}
          <div
            ref={swayPosRef}
            aria-hidden="true"
            style={{ display: 'none' }}
            className="pointer-events-none absolute left-0 top-0 z-30 select-none will-change-transform"
          >
            <div
              ref={swayInnerRef}
              style={{ transformOrigin: '50% 18%' }}
              className="h-full w-full will-change-transform"
            >
              <img
                ref={swayImgRef}
                src={getPieceAssetUrl(pieceSetId, 'wP')}
                data-code={`${pieceSetId}:wP`}
                alt=""
                draggable={false}
                className="h-full w-full select-none object-contain"
              />
            </div>
          </div>

          {peekDrag && (
            <div
              ref={peekElRef}
              aria-hidden="true"
              style={{
                width: peekDrag.size,
                height: peekDrag.size,
                transform: `translate3d(${peekDrag.snapping ? peekDrag.origX : peekDrag.x}px, ${
                  peekDrag.snapping ? peekDrag.origY : peekDrag.y
                }px, 0)`,
              }}
              className="pointer-events-none absolute left-0 top-0 z-30 select-none will-change-transform"
            >
              <div
                ref={peekInnerRef}
                style={{
                  transformOrigin: '50% 18%',
                  transform: peekDrag.snapping ? 'scale(1)' : 'scale(1.12)',
                  filter:
                    peekDrag.snapping || isCoarsePointerRef.current
                      ? 'none'
                      : 'drop-shadow(0 8px 14px rgba(0,0,0,0.38))',
                }}
                className="h-full w-full will-change-transform"
              >
                <img
                  src={peekDrag.pieceUrl}
                  alt=""
                  draggable={false}
                  style={{
                    transform: peekDrag.rotated ? 'rotate(180deg)' : undefined,
                  }}
                  className="h-full w-full select-none object-contain"
                />
              </div>
            </div>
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
