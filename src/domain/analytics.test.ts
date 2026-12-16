import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDeckHealth,
  computeLongestStreak,
  computePeriodAnalytics,
  computeTodayProgressSummary,
  getDayUniqueCardCount,
  recordReviewInDailyStats,
  resolveDateRange,
  shiftDateKey,
  undoReviewInDailyStats,
} from './analytics';
import { createInitialProgress, DEFAULT_SETTINGS, getLocalDateKey } from './srs';
import type { Card, CardProgress, DailyStatsMap } from './types';

test('recordReviewInDailyStats separates unique cards studied from repeated review presses and supports exact Undo', () => {
  const dateKey = '2026-12-16';
  let stats: DailyStatsMap = {};

  // Card A pressed Again, then Hard, then Good (1 unique card, 3 reviews)
  const r1 = recordReviewInDailyStats(stats, { dateKey, cardId: 'card-a', rating: 'again', wasNew: true });
  assert.equal(r1.wasFirstCardToday, true);
  stats = r1.nextStats;

  const r2 = recordReviewInDailyStats(stats, { dateKey, cardId: 'card-a', rating: 'hard', wasNew: false });
  assert.equal(r2.wasFirstCardToday, false);
  stats = r2.nextStats;

  const r3 = recordReviewInDailyStats(stats, { dateKey, cardId: 'card-a', rating: 'good', wasNew: false });
  assert.equal(r3.wasFirstCardToday, false);
  stats = r3.nextStats;

  // Card B pressed Easy (2 unique cards total, 4 reviews total)
  const r4 = recordReviewInDailyStats(stats, { dateKey, cardId: 'card-b', rating: 'easy', wasNew: true });
  assert.equal(r4.wasFirstCardToday, true);
  stats = r4.nextStats;

  assert.equal(stats[dateKey].reviewed, 4);
  assert.equal(stats[dateKey].passed, 3);
  assert.equal(stats[dateKey].newLearned, 2);
  assert.deepEqual(stats[dateKey].studiedCardIds, ['card-a', 'card-b']);
  assert.deepEqual(stats[dateKey].ratings, { again: 1, hard: 1, good: 1, easy: 1 });
  assert.equal(getDayUniqueCardCount(dateKey, stats, {}), 2);

  // Undo Card B (wasFirstCardToday = true) removes card-b from studiedCardIds and decrements easy
  stats = undoReviewInDailyStats(stats, {
    dateKey,
    cardId: 'card-b',
    rating: 'easy',
    wasNew: true,
    wasFirstCardToday: r4.wasFirstCardToday,
  });
  assert.equal(stats[dateKey].reviewed, 3);
  assert.deepEqual(stats[dateKey].studiedCardIds, ['card-a']);
  assert.deepEqual(stats[dateKey].ratings, { again: 1, hard: 1, good: 1, easy: 0 });
  assert.equal(getDayUniqueCardCount(dateKey, stats, {}), 1);
});

test('getDayUniqueCardCount recovers unique cards from progressMap for legacy today records', () => {
  const nowMs = new Date(2026, 11, 16, 14, 0, 0).getTime();
  const todayKey = getLocalDateKey(nowMs);
  // Legacy DayRecord with 43 reviews and no studiedCardIds
  const stats: DailyStatsMap = {
    [todayKey]: { reviewed: 43, newLearned: 14, passed: 31 },
  };
  const progressMap: Record<string, CardProgress> = {};
  for (let i = 1; i <= 14; i++) {
    progressMap[`c-${i}`] = {
      ...createInitialProgress(`c-${i}`, DEFAULT_SETTINGS),
      state: 'learning',
      reps: 3,
      lastReviewedAt: nowMs - i * 1000,
    };
  }
  assert.equal(getDayUniqueCardCount(todayKey, stats, progressMap), 14);
});

test('computePeriodAnalytics aggregates Day, Week, Month, and Custom ranges with rating distributions and adaptive bucketing', () => {
  const nowMs = new Date(2026, 11, 16, 12, 0, 0).getTime();
  const todayKey = getLocalDateKey(nowMs);
  const d1 = shiftDateKey(todayKey, -1);
  const d5 = shiftDateKey(todayKey, -5);
  const d20 = shiftDateKey(todayKey, -20);

  const stats: DailyStatsMap = {
    [todayKey]: {
      reviewed: 10,
      passed: 8,
      newLearned: 4,
      studiedCardIds: ['c1', 'c2', 'c3', 'c4'],
      ratings: { again: 2, hard: 1, good: 5, easy: 2 },
    },
    [d1]: {
      reviewed: 6,
      passed: 5,
      newLearned: 2,
      studiedCardIds: ['c3', 'c4', 'c5'],
      ratings: { again: 1, hard: 2, good: 2, easy: 1 },
    },
    [d5]: {
      reviewed: 4,
      passed: 4,
      newLearned: 1,
      studiedCardIds: ['c6'],
      ratings: { again: 0, hard: 0, good: 3, easy: 1 },
    },
    [d20]: {
      reviewed: 5,
      passed: 4,
      newLearned: 2,
      // Legacy day without ratings split
      studiedCardIds: ['c7', 'c8'],
    },
  };

  // Week range (7d): includes today, d1, d5 (excludes d20)
  const weekRange = resolveDateRange('week', { nowMs });
  const week = computePeriodAnalytics({
    dailyStats: stats,
    progressMap: {},
    startKey: weekRange.startKey,
    endKey: weekRange.endKey,
    nowMs,
  });
  assert.equal(week.dayCount, 7);
  assert.equal(week.activeDays, 3);
  assert.equal(week.uniqueCardsStudied, 6); // c1..c6 deduplicated
  assert.equal(week.totalReviews, 20);
  assert.equal(week.recallPct, 85); // 17 / 20
  assert.deepEqual(week.ratings, { again: 3, hard: 3, good: 10, easy: 4 });
  assert.deepEqual(week.ratingPercents, { again: 15, hard: 15, good: 50, easy: 20 });
  assert.equal(week.untrackedRatingReviews, 0);
  assert.equal(week.chartGranularity, 'day');

  // Month range (30d): includes d20 legacy reviews cleanly
  const monthRange = resolveDateRange('month', { nowMs });
  const month = computePeriodAnalytics({
    dailyStats: stats,
    progressMap: {},
    startKey: monthRange.startKey,
    endKey: monthRange.endKey,
    nowMs,
  });
  assert.equal(month.dayCount, 30);
  assert.equal(month.totalReviews, 25);
  assert.equal(month.ratedReviewsTotal, 20);
  assert.equal(month.untrackedRatingReviews, 5);
  assert.equal(month.uniqueCardsStudied, 8);

  // Long custom range (90d) automatically switches to weekly chart buckets
  const custom90 = computePeriodAnalytics({
    dailyStats: stats,
    progressMap: {},
    startKey: shiftDateKey(todayKey, -89),
    endKey: todayKey,
    nowMs,
  });
  assert.equal(custom90.chartGranularity, 'week');
  assert.ok(custom90.chartBuckets.length >= 12 && custom90.chartBuckets.length <= 14);
});

test('computeLongestStreak and computeDeckHealth summarize historical consistency and ease', () => {
  const stats: DailyStatsMap = {
    '2026-12-01': { reviewed: 5, passed: 5, newLearned: 2 },
    '2026-12-02': { reviewed: 8, passed: 7, newLearned: 2 },
    '2026-12-03': { reviewed: 10, passed: 9, newLearned: 3 },
    '2026-12-04': { reviewed: 6, passed: 6, newLearned: 1 },
    '2026-12-10': { reviewed: 4, passed: 4, newLearned: 1 },
    '2026-12-11': { reviewed: 4, passed: 4, newLearned: 1 },
  };
  assert.equal(computeLongestStreak(stats), 4);

  const cards: Card[] = [
    {
      id: 'c1',
      discipline: 'MAG',
      level: 1,
      category: 'basics',
      categoryNameEn: 'Basics',
      categoryNameDe: 'Grundlagen',
      english: 'handstand',
      german: 'der Handstand',
      abbrDe: null,
      abbrEn: null,
    },
    {
      id: 'c2',
      discipline: 'MAG',
      level: 1,
      category: 'basics',
      categoryNameEn: 'Basics',
      categoryNameDe: 'Grundlagen',
      english: 'cartwheel',
      german: 'das Rad',
      abbrDe: null,
      abbrEn: null,
    },
  ];
  const progressMap: Record<string, CardProgress> = {
    c1: {
      ...createInitialProgress('c1', DEFAULT_SETTINGS),
      state: 'review',
      reps: 4,
      easeFactor: 2.5,
      intervalDays: 12,
      lapses: 1,
      lastReviewedAt: Date.now(),
    },
    c2: {
      ...createInitialProgress('c2', DEFAULT_SETTINGS),
      state: 'review',
      reps: 3,
      easeFactor: 2.3,
      intervalDays: 4,
      lapses: 2,
      lastReviewedAt: Date.now(),
    },
  };

  const health = computeDeckHealth(cards, progressMap, stats);
  assert.equal(health.studiedCount, 2);
  assert.equal(health.avgEasePct, 240);
  assert.equal(health.avgIntervalDays, 8);
  assert.equal(health.totalLapses, 3);
  assert.equal(health.totalStudyDays, 6);
  assert.equal(health.allTimeReviews, 37);
  assert.equal(health.earliestDateKey, '2026-12-01');
});

test('computeTodayProgressSummary excludes still-due learning cards from completed count so done + remaining === total', () => {
  const todayKey = '2026-12-16';
  const fifteenIds = Array.from({ length: 15 }, (_, i) => `card-${i + 1}`);
  const stats: DailyStatsMap = {
    [todayKey]: {
      reviewed: 24,
      passed: 18,
      newLearned: 15,
      studiedCardIds: fifteenIds,
    },
  };

  // User saw all 15 new cards; 12 graduated and 3 are still due in learning
  const stillLearning = ['card-13', 'card-14', 'card-15'];
  const partial = computeTodayProgressSummary({
    todayKey,
    dailyStats: stats,
    progressMap: {},
    queueOrderedIds: stillLearning,
  });
  assert.equal(partial.completedToday, 12);
  assert.equal(partial.inProgressToday, 3);
  assert.equal(partial.remainingToday, 3);
  assert.equal(partial.totalToday, 15);
  assert.equal(partial.completedToday + partial.remainingToday, partial.totalToday);

  // Once those 3 remaining learning cards are memorized, queue is empty -> 15 of 15
  const done = computeTodayProgressSummary({
    todayKey,
    dailyStats: stats,
    progressMap: {},
    queueOrderedIds: [],
  });
  assert.equal(done.completedToday, 15);
  assert.equal(done.inProgressToday, 0);
  assert.equal(done.remainingToday, 0);
  assert.equal(done.totalToday, 15);

  // Mid-session with 15 completed + 3 still due from previous days = 18 total
  const mixed = computeTodayProgressSummary({
    todayKey,
    dailyStats: stats,
    progressMap: {},
    queueOrderedIds: ['old-1', 'old-2', 'old-3'],
  });
  assert.equal(mixed.completedToday, 15);
  assert.equal(mixed.inProgressToday, 0);
  assert.equal(mixed.remainingToday, 3);
  assert.equal(mixed.totalToday, 18);
  assert.equal(mixed.completedToday + mixed.remainingToday, mixed.totalToday);
});

