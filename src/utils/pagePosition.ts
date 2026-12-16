/**
 * Fractional horizontal page swipe position (e.g. 1.35 = 35% of the way from tab 1 to tab 2).
 * `null` means at rest. MobileBottomNav subscribes to move its active indicator smoothly
 * without triggering React re-renders during drag.
 */
let position: number | null = null;
const listeners = new Set<() => void>();

export function getPagePosition(): number | null {
  return position;
}

export function setPagePosition(next: number | null): void {
  if (next === position) return;
  position = next;
  listeners.forEach((listener) => listener());
}

export function subscribePagePosition(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}
