import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyEdgeResistance,
  cardSwipeCommitDistance,
  cardSwipeDeepDistance,
  classifyCardSwipeAxis,
  computeCardDragTransform,
  resolveCardSwipeAction,
  resolveCardSwipeOutcome,
  resolveCardSwipePreview,
  shouldCommitHorizontalSwipe,
  shouldDismissSheet,
  swipeCommitDistance,
} from './gestures';

test('tab swipe commit thresholds follow Kohei tuning across mobile and desktop widths', () => {
  assert.equal(swipeCommitDistance(390), 54.6);
  assert.equal(swipeCommitDistance(200), 44); // clamped to min
  assert.equal(swipeCommitDistance(1440), 72); // clamped to max

  // Slow drag past distance commits
  assert.equal(
    shouldCommitHorizontalSwipe({
      distance: 60,
      width: 390,
      elapsedMs: 500,
      instantVelocityPxPerMs: 0.05,
      mode: 'tab',
    }),
    true
  );

  // Short flick past velocity threshold commits
  assert.equal(
    shouldCommitHorizontalSwipe({
      distance: 30,
      width: 390,
      elapsedMs: 80,
      instantVelocityPxPerMs: 0.35,
      mode: 'tab',
    }),
    true
  );

  // Small jitter does not commit
  assert.equal(
    shouldCommitHorizontalSwipe({
      distance: 18,
      width: 390,
      elapsedMs: 120,
      instantVelocityPxPerMs: 0.1,
      mode: 'tab',
    }),
    false
  );
});

test('flashcard swipe thresholds and 4-tier SRS / 2-tier Test actions resolve cleanly', () => {
  assert.equal(cardSwipeCommitDistance(390), 70.2);
  assert.equal(cardSwipeDeepDistance(390), 140.4);

  // Deliberate drags in SRS mode map Hard / Again on left, Good / Easy on right
  assert.equal(resolveCardSwipeAction(85, false, { width: 390 }), 'good');
  assert.equal(resolveCardSwipeAction(150, false, { width: 390 }), 'easy');
  assert.equal(resolveCardSwipeAction(-85, false, { width: 390 }), 'hard');
  assert.equal(resolveCardSwipeAction(-150, false, { width: 390 }), 'again');

  // Fast left flick jumps straight to Again; fast right flick commits Good
  assert.equal(resolveCardSwipeAction(-52, false, { width: 390, isFastFlick: true }), 'again');
  assert.equal(resolveCardSwipeAction(52, false, { width: 390, isFastFlick: true }), 'good');

  // Test mode maps left to Missed and right to Got it
  assert.equal(resolveCardSwipeAction(85, true, { width: 390 }), 'got-it');
  assert.equal(resolveCardSwipeAction(-85, true, { width: 390 }), 'missed');
  assert.equal(resolveCardSwipeAction(0, false), null);

  assert.equal(
    shouldCommitHorizontalSwipe({
      distance: 78,
      width: 390,
      elapsedMs: 420,
      instantVelocityPxPerMs: 0.1,
      mode: 'card',
    }),
    true
  );

  assert.equal(
    shouldCommitHorizontalSwipe({
      distance: 46,
      width: 390,
      elapsedMs: 100,
      instantVelocityPxPerMs: 0.55,
      mode: 'card',
    }),
    true
  );

  assert.equal(
    shouldCommitHorizontalSwipe({
      distance: 32,
      width: 390,
      elapsedMs: 120,
      instantVelocityPxPerMs: 0.25,
      mode: 'card',
    }),
    false
  );
});

test('resolveCardSwipePreview provides progressive live feedback across deadzone, tier 1, and tier 2', () => {
  // Deadzone
  const idle = resolveCardSwipePreview({ dx: 8, width: 390, isTestMode: false });
  assert.equal(idle.action, null);
  assert.equal(idle.committed, false);
  assert.equal(idle.tier, 0);

  // Pre-commit right drag previews Good
  const preRight = resolveCardSwipePreview({ dx: 40, width: 390, isTestMode: false });
  assert.equal(preRight.action, 'good');
  assert.equal(preRight.committed, false);
  assert.equal(preRight.tier, 0);
  assert.ok(preRight.commitProgress > 0.5 && preRight.commitProgress < 1);

  // Inner right drag commits Good with Easy as next tier
  const tier1Right = resolveCardSwipePreview({ dx: 95, width: 390, isTestMode: false });
  assert.equal(tier1Right.action, 'good');
  assert.equal(tier1Right.committed, true);
  assert.equal(tier1Right.tier, 1);
  assert.equal(tier1Right.nextTierAction, 'easy');
  assert.ok(tier1Right.nextTierProgress > 0 && tier1Right.nextTierProgress < 1);

  // Deep right drag switches to Easy
  const tier2Right = resolveCardSwipePreview({ dx: 155, width: 390, isTestMode: false });
  assert.equal(tier2Right.action, 'easy');
  assert.equal(tier2Right.committed, true);
  assert.equal(tier2Right.tier, 2);
  assert.equal(tier2Right.nextTierAction, null);

  // Inner left drag commits Hard with Again as next tier
  const tier1Left = resolveCardSwipePreview({ dx: -95, width: 390, isTestMode: false });
  assert.equal(tier1Left.action, 'hard');
  assert.equal(tier1Left.committed, true);
  assert.equal(tier1Left.tier, 1);
  assert.equal(tier1Left.nextTierAction, 'again');

  // Deep left drag switches to Again
  const tier2Left = resolveCardSwipePreview({ dx: -155, width: 390, isTestMode: false });
  assert.equal(tier2Left.action, 'again');
  assert.equal(tier2Left.committed, true);
  assert.equal(tier2Left.tier, 2);

  // Test mode stays 2-tier (no nextTierAction)
  const testLeft = resolveCardSwipePreview({ dx: -160, width: 390, isTestMode: true });
  assert.equal(testLeft.action, 'missed');
  assert.equal(testLeft.committed, true);
  assert.equal(testLeft.nextTierAction, null);
});

test('edge resistance dampens drags past first/last tab and sheet dismiss honors distance/velocity', () => {
  assert.equal(applyEdgeResistance(100, false, 400), 20);
  assert.equal(applyEdgeResistance(300, false, 400), 28);
  assert.equal(applyEdgeResistance(100, true, 400), 90);

  assert.equal(shouldDismissSheet(100, 0.1), true);
  assert.equal(shouldDismissSheet(50, 0.6), true);
  assert.equal(shouldDismissSheet(30, 0.2), false);
  assert.equal(shouldDismissSheet(-20, 0.9), false);
});

test('cancelled gestures never commit a rating and directional outcomes match preview tiers', () => {
  // pointercancel / touchcancel with negative jump MUST NEVER commit Hard or Again
  assert.equal(
    resolveCardSwipeOutcome({
      dx: -100,
      width: 390,
      elapsedMs: 180,
      instantVelocityPxPerMs: -0.5,
      isTestMode: false,
      cancelled: true,
    }),
    null
  );
  assert.equal(
    resolveCardSwipeOutcome({
      dx: 165,
      width: 390,
      elapsedMs: 250,
      instantVelocityPxPerMs: 0.4,
      isTestMode: false,
      cancelled: true,
    }),
    null
  );

  // Pulling back right from deep left (-150 -> -95 with positive velocity) commits Hard, NOT Again
  assert.equal(
    resolveCardSwipeOutcome({
      dx: -95,
      width: 390,
      elapsedMs: 420,
      instantVelocityPxPerMs: 0.75,
      isTestMode: false,
    }),
    'hard'
  );

  // Deliberate drags across all 4 SRS outcomes
  assert.equal(
    resolveCardSwipeOutcome({
      dx: -95,
      width: 390,
      elapsedMs: 360,
      instantVelocityPxPerMs: -0.2,
      isTestMode: false,
    }),
    'hard'
  );
  assert.equal(
    resolveCardSwipeOutcome({
      dx: -165,
      width: 390,
      elapsedMs: 420,
      instantVelocityPxPerMs: -0.25,
      isTestMode: false,
    }),
    'again'
  );
  assert.equal(
    resolveCardSwipeOutcome({
      dx: 95,
      width: 390,
      elapsedMs: 360,
      instantVelocityPxPerMs: 0.2,
      isTestMode: false,
    }),
    'good'
  );
  assert.equal(
    resolveCardSwipeOutcome({
      dx: 165,
      width: 390,
      elapsedMs: 420,
      instantVelocityPxPerMs: 0.25,
      isTestMode: false,
    }),
    'easy'
  );

  // Quick left flick commits Again; quick right flick commits Good
  assert.equal(
    resolveCardSwipeOutcome({
      dx: -55,
      width: 390,
      elapsedMs: 110,
      instantVelocityPxPerMs: -0.65,
      isTestMode: false,
    }),
    'again'
  );
  assert.equal(
    resolveCardSwipeOutcome({
      dx: 55,
      width: 390,
      elapsedMs: 110,
      instantVelocityPxPerMs: 0.65,
      isTestMode: false,
    }),
    'good'
  );
});

test('classifyCardSwipeAxis and computeCardDragTransform support natural mobile thumb arcs', () => {
  // Natural slight diagonal thumb swipe on non-scrollable card locks horizontal
  assert.equal(
    classifyCardSwipeAxis({ dx: 14, dy: 12, canScrollVertically: false }),
    'horizontal'
  );
  // Steep vertical drag on scrollable card yields to vertical scroll
  assert.equal(
    classifyCardSwipeAxis({ dx: 6, dy: 18, canScrollVertically: true }),
    'vertical'
  );
  // Horizontal drag on scrollable card still locks horizontal
  assert.equal(
    classifyCardSwipeAxis({ dx: -16, dy: 6, canScrollVertically: true }),
    'horizontal'
  );

  const rightTransform = computeCardDragTransform(100);
  const leftTransform = computeCardDragTransform(-100);
  assert.equal(rightTransform.x, 100);
  assert.equal(leftTransform.x, -100);
  assert.equal(rightTransform.y, leftTransform.y);
  assert.ok(rightTransform.rotateDeg > 3.5);
  assert.equal(leftTransform.rotateDeg, -rightTransform.rotateDeg);
  // Clamping at extreme offsets
  assert.equal(computeCardDragTransform(500).x, 220);
  assert.equal(computeCardDragTransform(-500).x, -220);
});
