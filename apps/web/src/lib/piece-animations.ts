export type PieceAnimationStyle =
  | 'slow'
  | 'medium'
  | 'fast'
  | 'natural'
  | 'arcade'
  | 'dynamic'
  | 'playful';

export interface PieceAnimationFeel {
  /** Enable pendulum sway physics while dragging a piece. */
  dragSwayEnabled: boolean;
  /** Drag sway strength multiplier in percent (0..200, default 110). */
  dragSwayStrength: number;
  /** Enable bounce / squash-and-stretch on piece landings and hops. */
  pieceBouncinessEnabled: boolean;
  /** Motion trail / blur intensity in percent (0..200, default 100). */
  motionBlurStrength: number;
  /** Capture scale-up target in percent (115..220, default 160). */
  captureScalePct: number;
}

export const DEFAULT_ANIMATION_FEEL: PieceAnimationFeel = {
  dragSwayEnabled: true,
  dragSwayStrength: 110,
  pieceBouncinessEnabled: true,
  motionBlurStrength: 100,
  captureScalePct: 160,
};

export interface PieceAnimationPreset {
  id: PieceAnimationStyle;
  label: string;
  description: string;
  /** Chessground slide duration in ms (matches Chess.com --move-animation-duration). */
  durationMs: number;
  /** Extra duration multiplier per additional square beyond 1 (Natural = 0.22). */
  distanceScale: number;
  /** True for styles with extra VFX (trails, ripples, shadows, capture halo, sway). */
  expressive: boolean;
  /** Diagonal tapered ribbon trail style. */
  trailMode: 'none' | 'white' | 'cyan' | 'playful';
  /** Capture effect mode (all expressive modes use clean Chess.com scale-UP & fade). */
  captureMode: 'fade' | 'scale-fade' | 'arcade' | 'dynamic' | 'playful';
  /** Default capture scale-up percentage when selecting this preset. */
  defaultCaptureScalePct: number;
  /** Soft radial halo alpha behind scaling captured piece (0..0.3). */
  captureHaloAlpha: number;
  /** Upward pop fraction of a square on capture (0..0.06). */
  capturePopPct: number;
  /** Ripple ring on landing square. */
  rippleMode: 'none' | 'dynamic' | 'playful';
  /** Subtle landing dust ring on touchdown (Natural / Arcade). */
  hasLandingPuff: boolean;
  /** Subtle square pop + dust puffs + board micro-shake on Playful landings/captures. */
  hasSquarePop: boolean;
  hasLandingDust: boolean;
  hasBoardShake: boolean;
  /** Origin/destination highlight accent (Arcade uses cyan outlines). */
  cyanOutlineHighlights: boolean;
  /** Move flight/landing feel applied via individual CSS properties (safe with Chessground). */
  moveFeel: 'plain' | 'natural' | 'arcade' | 'dynamic' | 'playful';
  /** CSS easing curve for the 3x3 preview bishop slide. */
  previewEasing: string;
}

export const PIECE_ANIMATION_PRESETS: Record<PieceAnimationStyle, PieceAnimationPreset> = {
  slow: {
    id: 'slow',
    label: 'Slow',
    description: 'Smooth 500ms ease-in-out glide with clean capture fades.',
    durationMs: 500,
    distanceScale: 0,
    expressive: false,
    trailMode: 'none',
    captureMode: 'fade',
    defaultCaptureScalePct: 145,
    captureHaloAlpha: 0.12,
    capturePopPct: 0,
    rippleMode: 'none',
    hasLandingPuff: false,
    hasSquarePop: false,
    hasLandingDust: false,
    hasBoardShake: false,
    cyanOutlineHighlights: false,
    moveFeel: 'plain',
    previewEasing: 'ease-in-out',
  },
  medium: {
    id: 'medium',
    label: 'Medium (default)',
    description: 'Classic 180ms ease-in-out slide with no extra effects.',
    durationMs: 180,
    distanceScale: 0,
    expressive: false,
    trailMode: 'none',
    captureMode: 'fade',
    defaultCaptureScalePct: 145,
    captureHaloAlpha: 0.12,
    capturePopPct: 0,
    rippleMode: 'none',
    hasLandingPuff: false,
    hasSquarePop: false,
    hasLandingDust: false,
    hasBoardShake: false,
    cyanOutlineHighlights: false,
    moveFeel: 'plain',
    previewEasing: 'ease-in-out',
  },
  fast: {
    id: 'fast',
    label: 'Fast',
    description: 'Snappy 100ms ease-in-out slide for blitz and bullet.',
    durationMs: 100,
    distanceScale: 0,
    expressive: false,
    trailMode: 'none',
    captureMode: 'fade',
    defaultCaptureScalePct: 145,
    captureHaloAlpha: 0.1,
    capturePopPct: 0,
    rippleMode: 'none',
    hasLandingPuff: false,
    hasSquarePop: false,
    hasLandingDust: false,
    hasBoardShake: false,
    cyanOutlineHighlights: false,
    moveFeel: 'plain',
    previewEasing: 'ease-in-out',
  },
  natural: {
    id: 'natural',
    label: 'Natural',
    description: 'Distance-scaled parabolic arc with grounded shadow, soft landing puff, and wooden settle.',
    durationMs: 230,
    distanceScale: 0.22,
    expressive: true,
    trailMode: 'none',
    captureMode: 'scale-fade',
    defaultCaptureScalePct: 148,
    captureHaloAlpha: 0.16,
    capturePopPct: 0.02,
    rippleMode: 'none',
    hasLandingPuff: true,
    hasSquarePop: false,
    hasLandingDust: false,
    hasBoardShake: false,
    cyanOutlineHighlights: false,
    moveFeel: 'natural',
    previewEasing: 'cubic-bezier(0.65, 0, 0.35, 1)',
  },
  arcade: {
    id: 'arcade',
    label: 'Arcade',
    description: 'Cyan diagonal streak, glowing square outlines, and orange-red capture glow.',
    durationMs: 180,
    distanceScale: 0,
    expressive: true,
    trailMode: 'cyan',
    captureMode: 'arcade',
    defaultCaptureScalePct: 165,
    captureHaloAlpha: 0.2,
    capturePopPct: 0.05,
    rippleMode: 'dynamic',
    hasLandingPuff: true,
    hasSquarePop: false,
    hasLandingDust: false,
    hasBoardShake: false,
    cyanOutlineHighlights: true,
    moveFeel: 'arcade',
    previewEasing: 'cubic-bezier(0.2, 0.88, 0.28, 1)',
  },
  dynamic: {
    id: 'dynamic',
    label: 'Dynamic',
    description: 'Tilts into motion with rock-back settle, ribbon trail, ripple, and clean captures.',
    durationMs: 180,
    distanceScale: 0,
    expressive: true,
    trailMode: 'white',
    captureMode: 'dynamic',
    defaultCaptureScalePct: 162,
    captureHaloAlpha: 0.18,
    capturePopPct: 0.04,
    rippleMode: 'dynamic',
    hasLandingPuff: false,
    hasSquarePop: false,
    hasLandingDust: false,
    hasBoardShake: false,
    cyanOutlineHighlights: false,
    moveFeel: 'dynamic',
    previewEasing: 'ease-in-out',
  },
  playful: {
    id: 'playful',
    label: 'Playful',
    description: 'Big lift & landing squash, square pop, dust puffs, board shake, and bold captures.',
    durationMs: 180,
    distanceScale: 0,
    expressive: true,
    trailMode: 'playful',
    captureMode: 'playful',
    defaultCaptureScalePct: 165,
    captureHaloAlpha: 0.2,
    capturePopPct: 0.05,
    rippleMode: 'playful',
    hasLandingPuff: false,
    hasSquarePop: true,
    hasLandingDust: true,
    hasBoardShake: true,
    cyanOutlineHighlights: false,
    moveFeel: 'playful',
    previewEasing: 'cubic-bezier(0.22, 0.85, 0.32, 1)',
  },
};

export const PIECE_ANIMATION_LIST: PieceAnimationPreset[] = [
  PIECE_ANIMATION_PRESETS.slow,
  PIECE_ANIMATION_PRESETS.medium,
  PIECE_ANIMATION_PRESETS.fast,
  PIECE_ANIMATION_PRESETS.natural,
  PIECE_ANIMATION_PRESETS.arcade,
  PIECE_ANIMATION_PRESETS.dynamic,
  PIECE_ANIMATION_PRESETS.playful,
];

export function isPieceAnimationStyle(v: unknown): v is PieceAnimationStyle {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(PIECE_ANIMATION_PRESETS, v);
}

export function resolvePieceAnimationPreset(prefs: {
  pieceAnimationsEnabled?: boolean;
  pieceAnimationStyle?: PieceAnimationStyle;
  moveAnimationSpeed?: 'instant' | 'fast' | 'normal';
  expressiveAnimations?: boolean;
  dragSwayEnabled?: boolean;
  dragSwayStrength?: number;
  pieceBouncinessEnabled?: boolean;
  motionBlurStrength?: number;
  captureScalePct?: number;
}): { enabled: boolean; preset: PieceAnimationPreset; feel: PieceAnimationFeel } {
  const style: PieceAnimationStyle = isPieceAnimationStyle(prefs.pieceAnimationStyle)
    ? prefs.pieceAnimationStyle
    : prefs.moveAnimationSpeed === 'fast'
      ? 'fast'
      : prefs.expressiveAnimations
        ? 'dynamic'
        : 'medium';
  const enabled =
    typeof prefs.pieceAnimationsEnabled === 'boolean'
      ? prefs.pieceAnimationsEnabled
      : prefs.moveAnimationSpeed !== 'instant';
  const preset = PIECE_ANIMATION_PRESETS[style];
  const clampNum = (v: unknown, lo: number, hi: number, fallback: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
  const feel: PieceAnimationFeel = {
    dragSwayEnabled:
      typeof prefs.dragSwayEnabled === 'boolean'
        ? prefs.dragSwayEnabled
        : DEFAULT_ANIMATION_FEEL.dragSwayEnabled,
    dragSwayStrength: clampNum(
      prefs.dragSwayStrength,
      0,
      200,
      DEFAULT_ANIMATION_FEEL.dragSwayStrength
    ),
    pieceBouncinessEnabled:
      typeof prefs.pieceBouncinessEnabled === 'boolean'
        ? prefs.pieceBouncinessEnabled
        : DEFAULT_ANIMATION_FEEL.pieceBouncinessEnabled,
    motionBlurStrength: clampNum(
      prefs.motionBlurStrength,
      0,
      200,
      DEFAULT_ANIMATION_FEEL.motionBlurStrength
    ),
    captureScalePct: clampNum(
      prefs.captureScalePct,
      115,
      220,
      preset.defaultCaptureScalePct
    ),
  };
  return { enabled, preset, feel };
}
