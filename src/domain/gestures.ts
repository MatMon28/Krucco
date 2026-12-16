/**
 * Pure gesture thresholds and directional intent math inspired by Kohei's spring/swipe tuning.
 * Zero React or DOM-rendering dependencies so every threshold can be unit-tested directly.
 */

export const SWIPE_LOCK_DISTANCE = 6;
export const SWIPE_LOCK_RATIO = 1.1;
export const SWIPE_FOLLOW = 0.9;
export const SWIPE_COMMIT_MIN = 44;
export const SWIPE_COMMIT_MAX = 72;
export const SWIPE_COMMIT_RATIO = 0.14;
export const SWIPE_FLICK_SPEED = 0.22; // px / ms
export const SWIPE_FLICK_MIN = 24;

export const CARD_SWIPE_COMMIT_MIN = 78;
export const CARD_SWIPE_COMMIT_MAX = 112;
export const CARD_SWIPE_COMMIT_RATIO = 0.24;
export const CARD_SWIPE_FLICK_SPEED = 0.42; // px / ms
export const CARD_SWIPE_FLICK_MIN = 42;

export const SHEET_DISMISS_DISTANCE = 92;
export const SHEET_DISMISS_VELOCITY = 0.45; // px / ms

/** Distance (px) required to commit a tab swipe for a given viewport width. */
export function swipeCommitDistance(width: number): number {
  const safeWidth = Math.max(0, width);
  const raw = Math.min(SWIPE_COMMIT_MAX, Math.max(SWIPE_COMMIT_MIN, safeWidth * SWIPE_COMMIT_RATIO));
  return Math.round(raw * 100) / 100;
}

/** Distance (px) required to commit a flashcard left/right rating swipe. */
export function cardSwipeCommitDistance(width: number): number {
  const safeWidth = Math.max(0, width);
  const raw = Math.min(
    CARD_SWIPE_COMMIT_MAX,
    Math.max(CARD_SWIPE_COMMIT_MIN, safeWidth * CARD_SWIPE_COMMIT_RATIO)
  );
  return Math.round(raw * 100) / 100;
}

/**
 * Evaluates whether a horizontal gesture has enough travel or flick speed to commit.
 */
export function shouldCommitHorizontalSwipe(params: {
  distance: number;
  width: number;
  elapsedMs: number;
  instantVelocityPxPerMs: number;
  mode?: 'tab' | 'card';
}): boolean {
  const distance = Math.abs(params.distance);
  const elapsed = Math.max(1, params.elapsedMs);
  const avgSpeed = distance / elapsed;
  const instantSpeed = Math.abs(params.instantVelocityPxPerMs);

  if (params.mode === 'card') {
    const threshold = cardSwipeCommitDistance(params.width);
    if (distance >= threshold) return true;
    return (
      distance >= CARD_SWIPE_FLICK_MIN &&
      (instantSpeed >= CARD_SWIPE_FLICK_SPEED || avgSpeed >= CARD_SWIPE_FLICK_SPEED)
    );
  }

  const threshold = swipeCommitDistance(params.width);
  if (distance >= threshold) return true;
  const minFlick = Math.max(SWIPE_FLICK_MIN, params.width * 0.06);
  return (
    distance >= minFlick &&
    (instantSpeed >= SWIPE_FLICK_SPEED || avgSpeed >= SWIPE_FLICK_SPEED)
  );
}

/**
 * Evaluates whether a vertical downward sheet drag should dismiss the bottom sheet.
 */
export function shouldDismissSheet(offsetY: number, velocityY: number): boolean {
  if (offsetY <= 0) return false;
  if (offsetY >= SHEET_DISMISS_DISTANCE) return true;
  return offsetY >= 40 && velocityY >= SHEET_DISMISS_VELOCITY;
}

export type CardSwipeAction = 'good' | 'again' | 'got-it' | 'missed';

/**
 * Resolves the semantic flashcard action for a horizontal swipe direction.
 * Right (+dx) = positive recall (Good / Got it); Left (-dx) = needs review (Again / Missed).
 */
export function resolveCardSwipeAction(dx: number, isTestMode: boolean): CardSwipeAction | null {
  if (dx === 0) return null;
  if (dx > 0) {
    return isTestMode ? 'got-it' : 'good';
  }
  return isTestMode ? 'missed' : 'again';
}

/**
 * Computes damped resistance when dragging past the first or last tab edge.
 */
export function applyEdgeResistance(pull: number, hasNeighbor: boolean, travel: number): number {
  if (hasNeighbor) {
    return Math.max(-travel, Math.min(travel, pull * SWIPE_FOLLOW));
  }
  return Math.max(-28, Math.min(28, pull * 0.2));
}
