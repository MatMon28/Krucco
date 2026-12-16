import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyEdgeResistance,
  cardSwipeCommitDistance,
  resolveCardSwipeAction,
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

test('flashcard swipe thresholds and directional actions map cleanly for SRS and Test modes', () => {
  assert.equal(cardSwipeCommitDistance(390), 93.6);

  assert.equal(resolveCardSwipeAction(80, false), 'good');
  assert.equal(resolveCardSwipeAction(-80, false), 'again');
  assert.equal(resolveCardSwipeAction(80, true), 'got-it');
  assert.equal(resolveCardSwipeAction(-80, true), 'missed');
  assert.equal(resolveCardSwipeAction(0, false), null);

  assert.equal(
    shouldCommitHorizontalSwipe({
      distance: 98,
      width: 390,
      elapsedMs: 420,
      instantVelocityPxPerMs: 0.1,
      mode: 'card',
    }),
    true
  );

  assert.equal(
    shouldCommitHorizontalSwipe({
      distance: 48,
      width: 390,
      elapsedMs: 100,
      instantVelocityPxPerMs: 0.55,
      mode: 'card',
    }),
    true
  );

  assert.equal(
    shouldCommitHorizontalSwipe({
      distance: 35,
      width: 390,
      elapsedMs: 120,
      instantVelocityPxPerMs: 0.25,
      mode: 'card',
    }),
    false
  );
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
