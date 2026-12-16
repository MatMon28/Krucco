import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStudyHeatmap } from './analytics';
import { countSessionQueueBuckets, DEFAULT_SETTINGS } from './srs';
import { evaluateTypedAnswer } from './typeAnswer';
import type { CardProgress, DailyStatsMap } from './types';

test('evaluateTypedAnswer handles exact matches and slash-separated German variants', () => {
  const exact = evaluateTypedAnswer('der Überschlag', 'der Überschlag', true);
  assert.equal(exact.verdict, 'exact');
  assert.equal(exact.accuracyPct, 100);
  assert.equal(exact.hint, null);
  assert.deepEqual(exact.segments, [{ text: 'der Überschlag', kind: 'match' }]);

  const secondVariant = evaluateTypedAnswer(
    'der Parallelbarren',
    'der Barren / der Parallelbarren',
    true
  );
  assert.equal(secondVariant.verdict, 'exact');
  assert.equal(secondVariant.matchedTarget, 'der Parallelbarren');

  const firstVariant = evaluateTypedAnswer('  der   Barren ', 'der Barren / der Parallelbarren', true);
  assert.equal(firstVariant.verdict, 'exact');
  assert.equal(firstVariant.matchedTarget, 'der Barren');
});

test('evaluateTypedAnswer classifies umlaut, capitalization, and missing article as close with helpful hints', () => {
  const missingUmlaut = evaluateTypedAnswer('der Uberschlag', 'der Überschlag', true);
  assert.equal(missingUmlaut.verdict, 'close');
  assert.equal(missingUmlaut.hint, 'Check umlauts / spelling');
  assert.ok(missingUmlaut.segments.some((s) => s.kind === 'wrong'));
  assert.ok(missingUmlaut.segments.some((s) => s.kind === 'missing'));

  const caseOnly = evaluateTypedAnswer('der überschlag', 'der Überschlag', true);
  assert.equal(caseOnly.verdict, 'close');
  assert.equal(caseOnly.hint, 'Check capitalization');

  const missingArticle = evaluateTypedAnswer('Überschlag', 'der Überschlag', true);
  assert.equal(missingArticle.verdict, 'close');
  assert.equal(missingArticle.hint, 'Check article (der / die / das)');
});

test('evaluateTypedAnswer marks wrong words as mismatch with character-level diff segments', () => {
  const wrong = evaluateTypedAnswer('die Ringe', 'das Pauschenpferd', true);
  assert.equal(wrong.verdict, 'mismatch');
  assert.ok(wrong.accuracyPct < 50);
  assert.ok(wrong.segments.some((s) => s.kind === 'wrong'));
  assert.ok(wrong.segments.some((s) => s.kind === 'missing'));
});

test('countSessionQueueBuckets classifies live SRS queue into Anki New, Learn, and Due counters', () => {
  const progressMap: Record<string, CardProgress> = {
    c2: {
      cardId: 'c2',
      state: 'learning',
      stepIndex: 0,
      reps: 1,
      easeFactor: DEFAULT_SETTINGS.startingEase,
      intervalDays: 0,
      dueAt: 0,
      lapses: 0,
      lastReviewedAt: 1000,
    },
    c3: {
      cardId: 'c3',
      state: 'relearning',
      stepIndex: 0,
      reps: 3,
      easeFactor: 2.3,
      intervalDays: 1,
      dueAt: 0,
      lapses: 1,
      lastReviewedAt: 1000,
    },
    c4: {
      cardId: 'c4',
      state: 'review',
      stepIndex: 0,
      reps: 5,
      easeFactor: 2.5,
      intervalDays: 12,
      dueAt: 0,
      lapses: 0,
      lastReviewedAt: 1000,
    },
  };

  const buckets = countSessionQueueBuckets(['c2', 'c1', 'c3', 'c4', 'c2'], progressMap);
  assert.equal(buckets.newCount, 1);
  assert.equal(buckets.learningCount, 2);
  assert.equal(buckets.reviewCount, 1);
  assert.equal(buckets.activeBucket, 'learning');

  const empty = countSessionQueueBuckets([], progressMap);
  assert.equal(empty.activeBucket, null);
  assert.equal(empty.newCount + empty.learningCount + empty.reviewCount, 0);
});

test('buildStudyHeatmap builds a Monday-aligned 12-week grid scaled to dailyGoal', () => {
  // 2026-06-10 is a Wednesday
  const nowMs = new Date(2026, 5, 10, 12, 0, 0).getTime();
  const dailyStats: DailyStatsMap = {
    '2026-06-10': { reviewed: 25, newLearned: 10, passed: 22, studiedCardIds: Array.from({ length: 20 }, (_, i) => `c${i}`) },
    '2026-06-09': { reviewed: 12, newLearned: 5, passed: 10, studiedCardIds: Array.from({ length: 10 }, (_, i) => `c${i}`) },
    '2026-06-08': { reviewed: 2, newLearned: 1, passed: 2, studiedCardIds: ['c1', 'c2'] },
  };

  const heatmap = buildStudyHeatmap({
    dailyStats,
    progressMap: {},
    dailyGoal: 20,
    weeksCount: 12,
    nowMs,
  });

  assert.equal(heatmap.weeks.length, 12);
  assert.equal(heatmap.weeks[0].days.length, 7);
  assert.equal(heatmap.totalActiveDays, 3);
  assert.equal(heatmap.totalCards, 32);

  const lastWeek = heatmap.weeks[11];
  // Mon=0 (Jun 8), Tue=1 (Jun 9), Wed=2 (Jun 10 = today), Thu=3..Sun=6 (future)
  assert.equal(lastWeek.days[0].dateKey, '2026-06-08');
  assert.equal(lastWeek.days[0].level, 1);
  assert.equal(lastWeek.days[1].dateKey, '2026-06-09');
  assert.equal(lastWeek.days[1].level, 3);
  assert.equal(lastWeek.days[2].dateKey, '2026-06-10');
  assert.equal(lastWeek.days[2].isToday, true);
  assert.equal(lastWeek.days[2].level, 4);
  assert.equal(lastWeek.days[3].isFuture, true);
  assert.equal(lastWeek.days[3].level, 0);
});
