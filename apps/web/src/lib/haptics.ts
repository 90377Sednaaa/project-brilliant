export type HapticStyle = 'light' | 'medium' | 'heavy' | 'success' | 'error';

const HAPTIC_PATTERNS: Record<HapticStyle, number | number[]> = {
  light: 10,
  medium: 20,
  heavy: 35,
  success: [12, 40, 20],
  error: [25, 35, 25, 35, 40],
};

/**
 * Triggers a subtle device vibration via the Web Vibration API.
 * Safe no-op when unsupported (e.g. desktop / iOS Safari) or when the user
 * prefers reduced motion.
 */
export function triggerHaptic(style: HapticStyle): void {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
  if (typeof navigator.vibrate !== 'function') return;
  if (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return;
  }
  try {
    navigator.vibrate(HAPTIC_PATTERNS[style]);
  } catch {
    // Ignore security or platform rejections
  }
}
