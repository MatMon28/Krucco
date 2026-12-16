/**
 * Lightweight tactile feedback helper inspired by Kohei's haptics.ts.
 * Gracefully degrades to a no-op on browsers or devices without navigator.vibrate.
 */

export type HapticPattern = 'light' | 'medium' | 'success' | 'warning';

const PATTERN_MS: Record<HapticPattern, number | number[]> = {
  light: 12,
  medium: 22,
  success: [16, 40, 26],
  warning: [18, 42, 18],
};

let hapticsEnabled = true;

export function setHapticsEnabled(enabled: boolean): void {
  hapticsEnabled = enabled;
}

export function haptic(pattern: HapticPattern = 'light'): void {
  if (!hapticsEnabled) return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(PATTERN_MS[pattern]);
    }
  } catch {
    // Ignore unsupported vibration calls
  }
}
