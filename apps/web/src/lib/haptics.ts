export type HapticStyle = 'light' | 'medium' | 'heavy' | 'success' | 'error';

const HAPTIC_PATTERNS: Record<HapticStyle, number | number[]> = {
  light: 8,
  medium: 16,
  heavy: 30,
  success: [10, 35, 16],
  error: [20, 30, 20, 30, 34],
};

let reducedMotionQuery: MediaQueryList | null | undefined;

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  if (reducedMotionQuery === undefined) {
    reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  }
  return Boolean(reducedMotionQuery?.matches);
}

/**
 * Triggers a subtle device vibration via the Web Vibration API.
 * Safe no-op when unsupported (e.g. desktop / iOS Safari) or when the user
 * prefers reduced motion.
 */
export function triggerHaptic(style: HapticStyle): void {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
  if (typeof navigator.vibrate !== 'function') return;
  if (prefersReducedMotion()) return;
  try {
    navigator.vibrate(HAPTIC_PATTERNS[style]);
  } catch {
    // Ignore security or platform rejections
  }
}
