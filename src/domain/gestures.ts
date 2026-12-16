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

export const CARD_SWIPE_PREVIEW_MIN = 12;
export const CARD_SWIPE_COMMIT_MIN = 64;
export const CARD_SWIPE_COMMIT_MAX = 96;
export const CARD_SWIPE_COMMIT_RATIO = 0.18;
export const CARD_SWIPE_DEEP_MIN = 128;
export const CARD_SWIPE_DEEP_MAX = 164;
export const CARD_SWIPE_DEEP_RATIO = 0.36;
export const CARD_SWIPE_FLICK_SPEED = 0.42; // px / ms
export const CARD_SWIPE_FLICK_MIN = 40;

export const SHEET_DISMISS_DISTANCE = 92;
export const SHEET_DISMISS_VELOCITY = 0.45; // px / ms

/** Distance (px) required to commit a tab swipe for a given viewport width. */
export function swipeCommitDistance(width: number): number {
  const safeWidth = Math.max(0, width);
  const raw = Math.min(SWIPE_COMMIT_MAX, Math.max(SWIPE_COMMIT_MIN, safeWidth * SWIPE_COMMIT_RATIO));
  return Math.round(raw * 100) / 100;
}

/** Distance (px) required to commit the primary (inner) flashcard rating swipe. */
export function cardSwipeCommitDistance(width: number): number {
  const safeWidth = Math.max(0, width);
  const raw = Math.min(
    CARD_SWIPE_COMMIT_MAX,
    Math.max(CARD_SWIPE_COMMIT_MIN, safeWidth * CARD_SWIPE_COMMIT_RATIO)
  );
  return Math.round(raw * 100) / 100;
}

/** Distance (px) required to reach the secondary (deep) SRS swipe tier (Again / Easy). */
export function cardSwipeDeepDistance(width: number): number {
  const safeWidth = Math.max(0, width);
  const inner = cardSwipeCommitDistance(safeWidth);
  const raw = Math.min(
    CARD_SWIPE_DEEP_MAX,
    Math.max(CARD_SWIPE_DEEP_MIN, inner + 56, safeWidth * CARD_SWIPE_DEEP_RATIO)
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

export type CardSwipeAction = 'again' | 'hard' | 'good' | 'easy' | 'got-it' | 'missed';

export interface CardSwipePreview {
  action: CardSwipeAction | null;
  committed: boolean;
  tier: 0 | 1 | 2;
  commitProgress: number;
  nextTierAction: CardSwipeAction | null;
  nextTierProgress: number;
}

/**
 * Resolves live visual feedback while dragging a revealed flashcard.
 *
 * SRS mode maps symmetrically from center to match the [Again | Hard | Good | Easy] bar:
 * - Drag left:  inner tier = Hard, deep tier = Again
 * - Drag right: inner tier = Good, deep tier = Easy
 *
 * Test mode uses 2 directions:
 * - Drag left = Missed, drag right = Got it
 */
export function resolveCardSwipePreview(params: {
  dx: number;
  width: number;
  isTestMode: boolean;
}): CardSwipePreview {
  const absDx = Math.abs(params.dx);
  if (absDx < CARD_SWIPE_PREVIEW_MIN) {
    return {
      action: null,
      committed: false,
      tier: 0,
      commitProgress: 0,
      nextTierAction: null,
      nextTierProgress: 0,
    };
  }

  const inner = cardSwipeCommitDistance(params.width);
  const deep = cardSwipeDeepDistance(params.width);
  const isRight = params.dx > 0;
  const commitProgress = Math.min(1, absDx / inner);

  if (params.isTestMode) {
    const action: CardSwipeAction = isRight ? 'got-it' : 'missed';
    const committed = absDx >= inner;
    return {
      action,
      committed,
      tier: committed ? 1 : 0,
      commitProgress,
      nextTierAction: null,
      nextTierProgress: 0,
    };
  }

  if (absDx >= deep) {
    return {
      action: isRight ? 'easy' : 'again',
      committed: true,
      tier: 2,
      commitProgress: 1,
      nextTierAction: null,
      nextTierProgress: 1,
    };
  }

  if (absDx >= inner) {
    const span = Math.max(1, deep - inner);
    const nextTierProgress = Math.min(1, Math.max(0, (absDx - inner) / span));
    return {
      action: isRight ? 'good' : 'hard',
      committed: true,
      tier: 1,
      commitProgress: 1,
      nextTierAction: isRight ? 'easy' : 'again',
      nextTierProgress,
    };
  }

  return {
    action: isRight ? 'good' : 'hard',
    committed: false,
    tier: 0,
    commitProgress,
    nextTierAction: isRight ? 'easy' : 'again',
    nextTierProgress: 0,
  };
}

/**
 * Resolves the committed semantic flashcard action when a swipe ends.
 * - Fast left flick commits Again (or Missed in Test mode).
 * - Fast right flick commits Good (or Got it in Test mode).
 * - Slow/deliberate drags use the 2-tier distance mapping in SRS mode (Hard/Again left, Good/Easy right).
 */
export function resolveCardSwipeAction(
  dx: number,
  isTestMode: boolean,
  options?: { width?: number; isFastFlick?: boolean }
): CardSwipeAction | null {
  if (dx === 0) return null;
  const isRight = dx > 0;
  if (isTestMode) {
    return isRight ? 'got-it' : 'missed';
  }

  const width = options?.width ?? 390;
  const deep = cardSwipeDeepDistance(width);
  const absDx = Math.abs(dx);

  if (isRight) {
    return absDx >= deep ? 'easy' : 'good';
  }

  if (absDx >= deep || options?.isFastFlick) {
    return 'again';
  }
  return 'hard';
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

export type CardSwipeAxis = 'none' | 'horizontal' | 'vertical';

/**
 * Classifies whether an initial touch/pointer move on a revealed flashcard should lock
 * to horizontal rating swipe or yield to vertical scrolling.
 * On non-scrollable cards, natural curved thumb arcs still lock horizontally reliably.
 */
export function classifyCardSwipeAxis(params: {
  dx: number;
  dy: number;
  canScrollVertically: boolean;
}): CardSwipeAxis {
  const absDx = Math.abs(params.dx);
  const absDy = Math.abs(params.dy);

  if (params.canScrollVertically) {
    if (absDy > 12 && absDy > absDx * 1.15) return 'vertical';
    if (absDx >= SWIPE_LOCK_DISTANCE && absDx >= absDy * SWIPE_LOCK_RATIO) {
      return 'horizontal';
    }
    return 'none';
  }

  // Card fits on screen without vertical scrolling: only yield to unmistakable vertical drags
  if (absDy > 28 && absDy > absDx * 1.8) return 'vertical';
  if (absDx >= SWIPE_LOCK_DISTANCE && absDx >= absDy * 0.9) {
    return 'horizontal';
  }
  return 'none';
}

export interface CardDragTransform {
  x: number;
  y: number;
  rotateDeg: number;
}

export const CARD_DRAG_MAX_OFFSET = 220;

/**
 * Computes smooth physical card translation and rotation for a given horizontal drag delta.
 */
export function computeCardDragTransform(dx: number): CardDragTransform {
  const clamped = Math.max(-CARD_DRAG_MAX_OFFSET, Math.min(CARD_DRAG_MAX_OFFSET, dx));
  const x = Math.round(clamped * 10) / 10;
  const y = Math.round(Math.min(18, Math.abs(clamped) * 0.05) * 10) / 10;
  const rotateDeg = Math.round(clamped * 0.042 * 100) / 100;
  return { x, y, rotateDeg };
}

/**
 * Resolves the final flashcard swipe rating when a gesture ends or cancels.
 * Cancelled gestures (pointercancel / touchcancel / blur) ALWAYS return null.
 * Fast flicks require movement in the same direction as dx so pulling back from a deep tier
 * to an inner tier never misfires the deep rating.
 */
export function resolveCardSwipeOutcome(params: {
  dx: number;
  width: number;
  elapsedMs: number;
  instantVelocityPxPerMs: number;
  isTestMode: boolean;
  cancelled?: boolean;
}): CardSwipeAction | null {
  if (params.cancelled) return null;
  if (params.dx === 0) return null;

  const absDx = Math.abs(params.dx);
  const elapsed = Math.max(1, params.elapsedMs);
  const avgSpeed = absDx / elapsed;
  const dir = Math.sign(params.dx);
  // Only count instant velocity that moves in the same direction as the drag
  const directionalVelocity = Math.max(0, params.instantVelocityPxPerMs * dir);

  const committed = shouldCommitHorizontalSwipe({
    distance: params.dx,
    width: params.width,
    elapsedMs: elapsed,
    instantVelocityPxPerMs: directionalVelocity,
    mode: 'card',
  });

  if (!committed) return null;

  const isFastFlick =
    absDx >= CARD_SWIPE_FLICK_MIN &&
    elapsed <= 280 &&
    (directionalVelocity >= CARD_SWIPE_FLICK_SPEED || avgSpeed >= CARD_SWIPE_FLICK_SPEED);

  return resolveCardSwipeAction(params.dx, params.isTestMode, {
    width: params.width,
    isFastFlick,
  });
}

