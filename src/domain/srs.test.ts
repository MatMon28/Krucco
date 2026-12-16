import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SETTINGS,
  DAY_MS,
  MINUTE_MS,
  SRS_PRESETS,
  addLocalCalendarDaysStartMs,
  applyBulkCardStatus,
  buildStudyQueue,
  computeStreak,
  createInitialProgress,
  diffLocalCalendarDays,
  formatIntervalMinutes,
  formatStepsString,
  getDifficultCardIds,
  getLocalDateKey,
  getLocalDayStartMs,
  getNext7DaysForecast,
  getTodayRecord,
  isCardDueForStudy,
  isCardLearning,
  isCardLeech,
  isCardMastered,
  isCardStudied,
  mixQueueCards,
  parseStepsString,
  previewRatings,
  resolveCardDirection,
  sanitizeDayRecord,
  scheduleCard,
  simulateRepetitionGrowth,
} from './srs';
import { computeTodayProgressSummary, recordReviewInDailyStats } from './analytics';
import { isCommonMagWagCard, matchesStudyScope } from './commonTerms';
import type { Card, CardProgress, DailyStatsMap, KruccoSettings, Rating } from './types';

test('parseStepsString parses m, h, d tokens and rejects invalid syntax', () => {
  const ok = parseStepsString('1m, 10m, 2h, 1d');
  assert.equal(ok.error, null);
  assert.deepEqual(ok.steps, [1, 10, 120, 1440]);
  assert.equal(formatStepsString(ok.steps), '1m, 10m, 2h, 1d');

  const bad = parseStepsString('1m, abc');
  assert.ok(bad.error);
  assert.deepEqual(bad.steps, []);

  const empty = parseStepsString('   ');
  assert.ok(empty.error);
});

test('Anki SM-2 learning progression matches authentic step scaling', () => {
  const now = 1_700_000_000_000;
  const init = createInitialProgress('mag-001', DEFAULT_SETTINGS);

  // Preview on brand-new card with default [1, 10] learning steps
  const previews = previewRatings(init, DEFAULT_SETTINGS, now);
  assert.equal(previews.again.label, '1m');
  assert.equal(previews.hard.label, '6m');
  assert.equal(previews.good.label, '10m');
  assert.equal(previews.easy.label, '4d');

  // Press Good once -> moves to learning step 1 (10m)
  const step1 = scheduleCard(init, 'good', DEFAULT_SETTINGS, now);
  assert.equal(step1.next.state, 'learning');
  assert.equal(step1.next.stepIndex, 1);
  assert.equal(step1.label, '10m');

  // Press Good again -> graduates to review (1d)
  const grad = scheduleCard(step1.next, 'good', DEFAULT_SETTINGS, step1.next.dueAt);
  assert.equal(grad.next.state, 'review');
  assert.equal(grad.next.intervalDays, 1);
  assert.equal(grad.label, '1d');

  // Consecutive Good presses dynamically grow interval: 1d -> 3d -> 8d -> 20d -> 50d
  const rep2 = scheduleCard(grad.next, 'good', DEFAULT_SETTINGS, grad.next.dueAt);
  assert.equal(rep2.next.intervalDays, 3);
  assert.equal(rep2.label, '3d');

  const rep3 = scheduleCard(rep2.next, 'good', DEFAULT_SETTINGS, rep2.next.dueAt);
  assert.equal(rep3.next.intervalDays, 8);
  assert.equal(rep3.label, '8d');

  const rep4 = scheduleCard(rep3.next, 'good', DEFAULT_SETTINGS, rep3.next.dueAt);
  assert.equal(rep4.next.intervalDays, 20);
  assert.equal(rep4.label, '20d');

  // Easy boosts easeFactor and produces longer interval than Good
  const easyBranch = scheduleCard(rep3.next, 'easy', DEFAULT_SETTINGS, rep3.next.dueAt);
  assert.ok(easyBranch.next.intervalDays > rep4.next.intervalDays);
  assert.equal(easyBranch.next.easeFactor, 2.65);

  // Lapse (Again on review card) sends card to relearning and lowers ease
  const lapsed = scheduleCard(rep4.next, 'again', DEFAULT_SETTINGS, rep4.next.dueAt);
  assert.equal(lapsed.next.state, 'relearning');
  assert.equal(lapsed.next.lapses, 1);
  assert.equal(lapsed.next.easeFactor, 2.3);
  assert.equal(lapsed.label, '10m');
});

test('simulateRepetitionGrowth reflects custom user timesteps and modifiers', () => {
  const custom = {
    ...DEFAULT_SETTINGS,
    learningStepsMinutes: [1, 15, 60],
    graduatingIntervalDays: 2,
    intervalModifier: 1.0,
  };
  const growth = simulateRepetitionGrowth(custom);
  assert.equal(growth[0].label, '15m');
  assert.equal(growth[1].label, '1h');
  assert.equal(growth[2].label, '2d');
  assert.equal(growth[3].label, '5d');
});

test('buildStudyQueue enforces discipline, level, and daily new limits', () => {
  const now = 1_700_000_000_000;
  const cards: Card[] = [
    {
      id: 'm1',
      discipline: 'MAG',
      level: 1,
      category: 'floor',
      categoryNameEn: 'Floor',
      categoryNameDe: 'Boden',
      english: 'handstand',
      german: 'der Handstand',
      abbrDe: null,
      abbrEn: null,
    },
    {
      id: 'w1',
      discipline: 'WAG',
      level: 2,
      category: 'uneven_bars',
      categoryNameEn: 'Uneven Bars',
      categoryNameDe: 'Stufenbarren',
      english: 'kip',
      german: 'die Kippe',
      abbrDe: null,
      abbrEn: null,
    },
    {
      id: 'm2',
      discipline: 'MAG',
      level: 1,
      category: 'rings',
      categoryNameEn: 'Rings',
      categoryNameDe: 'Ringe',
      english: 'iron cross',
      german: 'der Kreuzhang',
      abbrDe: null,
      abbrEn: null,
    },
  ];

  const queue = buildStudyQueue(
    cards,
    {},
    { ...DEFAULT_SETTINGS, activeDisciplines: ['MAG'], activeLevels: [1], dailyNewLimit: 1 },
    { reviewed: 0, newLearned: 0, passed: 0 },
    now
  );

  assert.equal(queue.totalActiveCards, 2);
  assert.equal(queue.newIds.length, 1);
  assert.equal(queue.orderedIds[0], 'm1');

  // activeCategories narrows scope cleanly to selected category only
  const scopedQueue = buildStudyQueue(
    cards,
    {},
    {
      ...DEFAULT_SETTINGS,
      activeDisciplines: ['MAG'],
      activeLevels: [1],
      activeCategories: ['rings'],
      dailyNewLimit: 5,
    },
    { reviewed: 0, newLearned: 0, passed: 0 },
    now
  );
  assert.equal(scopedQueue.totalActiveCards, 1);
  assert.deepEqual(scopedQueue.orderedIds, ['m2']);
});

test('computeStreak counts consecutive active days and preserves yesterday streak', () => {
  const now = new Date('2026-12-15T14:00:00').getTime();
  const d0 = getLocalDateKey(now);
  const d1 = getLocalDateKey(now - DAY_MS);
  const d2 = getLocalDateKey(now - 2 * DAY_MS);

  assert.equal(
    computeStreak(
      {
        [d1]: { reviewed: 5, newLearned: 2, passed: 4 },
        [d2]: { reviewed: 8, newLearned: 3, passed: 7 },
      },
      now
    ),
    2
  );

  assert.equal(
    computeStreak(
      {
        [d0]: { reviewed: 1, newLearned: 1, passed: 1 },
        [d1]: { reviewed: 5, newLearned: 2, passed: 4 },
        [d2]: { reviewed: 8, newLearned: 3, passed: 7 },
      },
      now
    ),
    3
  );

  assert.equal(formatIntervalMinutes(90), '1.5h');
  assert.equal(formatIntervalMinutes(1440 * 45), '1.5mo');
});

test('isCommonMagWagCard and matchesStudyScope filter strictly to shared MAG/WAG terms', () => {
  const sharedVault: Card = {
    id: 'wag-003',
    discipline: 'WAG',
    level: 1,
    category: 'vault',
    categoryNameEn: 'Vault (VT)',
    categoryNameDe: 'Sprung',
    english: 'Vault',
    german: 'der Sprung',
    abbrDe: 'VT',
    abbrEn: 'VT',
  };
  const sharedFault: Card = {
    id: 'mag-115',
    discipline: 'MAG',
    level: 2,
    category: 'execution_artistry_faults',
    categoryNameEn: 'Execution & Faults',
    categoryNameDe: 'Ausführung',
    english: 'arm bend',
    german: 'die Armbeugung',
    abbrDe: null,
    abbrEn: null,
  };
  const magOnlyRings: Card = {
    id: 'mag-004',
    discipline: 'MAG',
    level: 1,
    category: 'general_equipment',
    categoryNameEn: 'General & Equipment',
    categoryNameDe: 'Allgemein',
    english: 'Rings',
    german: 'die Ringe',
    abbrDe: 'RI',
    abbrEn: 'SR',
  };
  const wagOnlyBeam: Card = {
    id: 'wag-236',
    discipline: 'WAG',
    level: 3,
    category: 'execution_artistry_faults',
    categoryNameEn: 'Execution, Artistry & Faults',
    categoryNameDe: 'Ausführung',
    english: 'grasp of beam',
    german: 'das Festklammern am Balken',
    abbrDe: null,
    abbrEn: null,
  };
  const bodyCard: Card = {
    id: 'body-001',
    discipline: 'Both',
    level: 1,
    category: 'external_body_joints',
    categoryNameEn: 'External Body Parts & Joints',
    categoryNameDe: 'Körperteile',
    english: 'wrist',
    german: 'das Handgelenk',
    abbrDe: null,
    abbrEn: null,
  };

  assert.equal(isCommonMagWagCard(sharedVault), true);
  assert.equal(isCommonMagWagCard(sharedFault), true);
  assert.equal(isCommonMagWagCard(magOnlyRings), false);
  assert.equal(isCommonMagWagCard(wagOnlyBeam), false);
  assert.equal(isCommonMagWagCard(bodyCard), false);

  const commonOnlySettings = {
    ...DEFAULT_SETTINGS,
    onlyCommonMagWag: true,
    activeDisciplines: ['MAG', 'WAG'] as ('MAG' | 'WAG' | 'Both')[],
  };

  assert.equal(matchesStudyScope(sharedVault, commonOnlySettings), true);
  assert.equal(matchesStudyScope(sharedFault, commonOnlySettings), true);
  assert.equal(matchesStudyScope(magOnlyRings, commonOnlySettings), false);
  assert.equal(matchesStudyScope(wagOnlyBeam, commonOnlySettings), false);
  assert.equal(matchesStudyScope(bodyCard, commonOnlySettings), false);

  // Hidden cards are excluded from buildStudyQueue
  const queueWithHidden = buildStudyQueue(
    [sharedVault, sharedFault],
    {},
    commonOnlySettings,
    { reviewed: 0, newLearned: 0, passed: 0 },
    1_700_000_000_000,
    { hiddenCardIds: new Set(['wag-003']) }
  );
  assert.equal(queueWithHidden.totalActiveCards, 1);
  assert.deepEqual(queueWithHidden.orderedIds, ['mag-115']);
});

test('isCardStudied distinguishes unseen cards from studied cards', () => {
  const unseen = createInitialProgress('mag-115', DEFAULT_SETTINGS);
  assert.equal(isCardStudied(undefined), false);
  assert.equal(isCardStudied(unseen), false);

  const afterReview = scheduleCard(unseen, 'again', DEFAULT_SETTINGS, 1_700_000_000_000).next;
  assert.equal(isCardStudied(afterReview), true);
});

test('resolveCardDirection handles en-de, de-en, and deterministic mixed mode', () => {
  assert.equal(resolveCardDirection('mag-001', 'en-de', '2026-12-15'), 'en-de');
  assert.equal(resolveCardDirection('mag-001', 'de-en', '2026-12-15'), 'de-en');

  const d1 = resolveCardDirection('mag-001', 'mixed', '2026-12-15');
  const d2 = resolveCardDirection('mag-001', 'mixed', '2026-12-15');
  assert.equal(d1, d2);

  // Across 20 distinct IDs, mixed mode produces both en-de and de-en
  const results = new Set(
    Array.from({ length: 20 }, (_, i) => resolveCardDirection(`card-${i}`, 'mixed', '2026-12-15'))
  );
  assert.equal(results.has('en-de'), true);
  assert.equal(results.has('de-en'), true);
});

test('buildStudyQueue excludes buriedCardIds and getNext7DaysForecast buckets upcoming reviews', () => {
  const now = new Date('2026-12-15T14:00:00').getTime();
  const makeCard = (id: string): Card => ({
    id,
    discipline: 'MAG',
    level: 1,
    category: 'floor',
    categoryNameEn: 'Floor',
    categoryNameDe: 'Boden',
    english: `term ${id}`,
    german: `Begriff ${id}`,
    abbrDe: null,
    abbrEn: null,
  });

  const cards = [makeCard('c1'), makeCard('c2'), makeCard('c3'), makeCard('c4')];

  const queue = buildStudyQueue(
    cards,
    {},
    DEFAULT_SETTINGS,
    { reviewed: 0, newLearned: 0, passed: 0 },
    now,
    { buriedCardIds: new Set(['c1', 'c3']) }
  );
  assert.deepEqual(queue.orderedIds, ['c2', 'c4']);

  const progressMap = {
    c1: {
      ...createInitialProgress('c1', DEFAULT_SETTINGS),
      state: 'review' as const,
      reps: 3,
      dueAt: now - DAY_MS, // overdue -> Today bucket (index 0)
      lastReviewedAt: now - 2 * DAY_MS,
    },
    c2: {
      ...createInitialProgress('c2', DEFAULT_SETTINGS),
      state: 'review' as const,
      reps: 2,
      dueAt: now + 2 * DAY_MS, // 2 days from today -> index 2
      lastReviewedAt: now - DAY_MS,
    },
    c3: {
      ...createInitialProgress('c3', DEFAULT_SETTINGS),
      state: 'review' as const,
      reps: 5,
      dueAt: now + 10 * DAY_MS, // outside 7-day window
      lastReviewedAt: now - DAY_MS,
    },
  };

  const forecast = getNext7DaysForecast(cards, progressMap, now);
  assert.equal(forecast.length, 7);
  assert.equal(forecast[0].dayLabel, 'Today');
  assert.equal(forecast[0].dueCount, 1);
  assert.equal(forecast[2].dueCount, 1);
  assert.equal(
    forecast.reduce((sum, d) => sum + d.dueCount, 0),
    2
  );
});

test('isCardLeech and getDifficultCardIds prioritize lapsed and low-ease cards', () => {
  const now = 1_700_000_000_000;
  const cards: Card[] = ['easy', 'lowEase', 'leech'].map((id) => ({
    id,
    discipline: 'MAG',
    level: 1,
    category: 'floor',
    categoryNameEn: 'Floor',
    categoryNameDe: 'Boden',
    english: id,
    german: id,
    abbrDe: null,
    abbrEn: null,
  }));

  const progressMap = {
    easy: {
      ...createInitialProgress('easy', DEFAULT_SETTINGS),
      state: 'review' as const,
      reps: 4,
      lapses: 0,
      easeFactor: 2.5,
      lastReviewedAt: now,
    },
    lowEase: {
      ...createInitialProgress('lowEase', DEFAULT_SETTINGS),
      state: 'review' as const,
      reps: 4,
      lapses: 1,
      easeFactor: 1.85,
      lastReviewedAt: now,
    },
    leech: {
      ...createInitialProgress('leech', DEFAULT_SETTINGS),
      state: 'relearning' as const,
      reps: 5,
      lapses: 4,
      easeFactor: 1.7,
      lastReviewedAt: now,
    },
  };

  assert.equal(isCardLeech(progressMap.easy), false);
  assert.equal(isCardLeech(progressMap.lowEase), false);
  assert.equal(isCardLeech(progressMap.leech), true);

  assert.deepEqual(getDifficultCardIds(cards, progressMap), ['leech', 'lowEase']);
});

test('buildStudyQueue mixes due cards from previous days with new cards across the session', () => {
  const now = new Date('2026-12-15T14:00:00').getTime();
  const makeCard = (id: string): Card => ({
    id,
    discipline: 'MAG',
    level: 1,
    category: 'floor',
    categoryNameEn: 'Floor',
    categoryNameDe: 'Boden',
    english: `term ${id}`,
    german: `Begriff ${id}`,
    abbrDe: null,
    abbrEn: null,
  });

  const dueCards = ['d1', 'd2', 'd3', 'd4', 'd5'].map(makeCard);
  const newCards = ['n1', 'n2', 'n3', 'n4', 'n5'].map(makeCard);
  const progressMap = Object.fromEntries(
    dueCards.map((c, idx) => [
      c.id,
      {
        ...createInitialProgress(c.id, DEFAULT_SETTINGS),
        state: 'review' as const,
        reps: 2,
        intervalDays: 1,
        dueAt: now - (idx + 1) * DAY_MS,
        lastReviewedAt: now - (idx + 2) * DAY_MS,
      },
    ])
  );

  const queue = buildStudyQueue(
    [...dueCards, ...newCards],
    progressMap,
    { ...DEFAULT_SETTINGS, dailyNewLimit: 5 },
    { reviewed: 0, newLearned: 0, passed: 0 },
    now
  );

  assert.equal(queue.dueReviewIds.length, 5);
  assert.equal(queue.newIds.length, 5);
  assert.equal(queue.orderedIds.length, 10);

  // Every due and new card appears once
  assert.equal(new Set(queue.orderedIds).size, 10);

  // First half MUST contain both previous-day reviews and new cards (not concatenated!)
  const firstHalf = queue.orderedIds.slice(0, 5);
  const secondHalf = queue.orderedIds.slice(5);
  assert.ok(firstHalf.some((id) => id.startsWith('d')));
  assert.ok(firstHalf.some((id) => id.startsWith('n')));
  assert.ok(secondHalf.some((id) => id.startsWith('d')));
  assert.ok(secondHalf.some((id) => id.startsWith('n')));

  // Deterministic for the same date
  const mixedAgain = mixQueueCards(queue.dueReviewIds, queue.newIds, getLocalDateKey(now));
  assert.deepEqual(queue.orderedIds, mixedAgain);
});

test('applyBulkCardStatus and sanitizeDayRecord cleanly edit mastery and daily activity stats', () => {
  const now = 1_750_000_000_000;
  const masteredMap = applyBulkCardStatus({}, ['c1', 'c2'], 'mastered', DEFAULT_SETTINGS, now);
  assert.equal(isCardMastered(masteredMap['c1']), true);
  assert.equal(isCardMastered(masteredMap['c2']), true);
  assert.equal(isCardStudied(masteredMap['c1']), true);

  const learningMap = applyBulkCardStatus(masteredMap, ['c2'], 'learning', DEFAULT_SETTINGS, now);
  assert.equal(isCardMastered(learningMap['c1']), true);
  assert.equal(isCardLearning(learningMap['c2']), true);
  assert.equal(isCardMastered(learningMap['c2']), false);

  const resetMap = applyBulkCardStatus(learningMap, ['c1', 'c2'], 'new', DEFAULT_SETTINGS, now);
  assert.equal(resetMap['c1'], undefined);
  assert.equal(resetMap['c2'], undefined);

  assert.equal(sanitizeDayRecord({ reviewed: 0, passed: 5, newLearned: 2 }), null);
  assert.deepEqual(sanitizeDayRecord({ reviewed: 12, passed: 15, newLearned: 20 }), {
    reviewed: 12,
    passed: 12,
    newLearned: 12,
  });
});

test('Anki 00:00 calendar-day rollover: late-night study (23:50) becomes due at 00:00 next day, not 24h later', () => {
  const makeCard = (idx: number): Card => ({
    id: `c-${idx}`,
    discipline: 'MAG',
    level: 1,
    category: 'floor',
    categoryNameEn: 'Floor',
    categoryNameDe: 'Boden',
    english: `term ${idx}`,
    german: `Begriff ${idx}`,
    abbrDe: null,
    abbrEn: null,
  });

  const deck = Array.from({ length: 40 }, (_, i) => makeCard(i + 1));
  const settings: KruccoSettings = { ...DEFAULT_SETTINGS, dailyNewLimit: 15, dailyReviewLimit: 200 };
  const progressMap: Record<string, CardProgress> = {};
  let dailyStats: DailyStatsMap = {};

  // Day 1 late night: Dec 16 at 23:50:00
  const day1Late = new Date(2026, 11, 16, 23, 50, 0, 0).getTime();
  const day1Key = getLocalDateKey(day1Late);
  const day2Midnight = new Date(2026, 11, 17, 0, 0, 0, 0).getTime();
  const day5Midnight = new Date(2026, 11, 20, 0, 0, 0, 0).getTime();

  const answerCard = (cardId: string, rating: Rating, ts: number) => {
    const prev = progressMap[cardId] || createInitialProgress(cardId, settings);
    const wasNew = prev.state === 'new';
    const wasReview = prev.state === 'review';
    const res = scheduleCard(prev, rating, settings, ts);
    progressMap[cardId] = res.next;
    dailyStats = recordReviewInDailyStats(dailyStats, {
      dateKey: getLocalDateKey(ts),
      cardId,
      rating,
      wasNew,
      wasReview,
    }).nextStats;
    return res;
  };

  const qDay1Start = buildStudyQueue(deck, progressMap, settings, getTodayRecord(dailyStats, day1Late), day1Late);
  assert.equal(qDay1Start.newIds.length, 15);
  assert.equal(qDay1Start.dueReviewIds.length, 0);

  // Study all 15 new cards at 23:50:
  // - 10 graduate via Good -> Good (1d -> Dec 17 00:00)
  // - 2 graduate via Easy (4d -> Dec 20 00:00)
  // - 3 pressed Again (left unmemorized in learning)
  for (let i = 0; i < 10; i++) {
    const id = qDay1Start.newIds[i];
    answerCard(id, 'good', day1Late); // step 1: 10m
    const grad = answerCard(id, 'good', day1Late + 60_000); // graduates: 1d
    assert.equal(grad.next.state, 'review');
    assert.equal(grad.next.intervalDays, 1);
    assert.equal(grad.next.dueAt, day2Midnight);
  }
  for (let i = 10; i < 12; i++) {
    const id = qDay1Start.newIds[i];
    const easy = answerCard(id, 'easy', day1Late);
    assert.equal(easy.next.state, 'review');
    assert.equal(easy.next.intervalDays, 4);
    assert.equal(easy.next.dueAt, day5Midnight);
  }
  for (let i = 12; i < 15; i++) {
    const id = qDay1Start.newIds[i];
    answerCard(id, 'again', day1Late);
  }

  // Still Day 1 at 23:59:59 -> graduated cards MUST NOT be due yet; 3 learning cards remain
  const day1End = new Date(2026, 11, 16, 23, 59, 59, 999).getTime();
  const qDay1End = buildStudyQueue(deck, progressMap, settings, getTodayRecord(dailyStats, day1End), day1End);
  assert.equal(qDay1End.dueReviewIds.length, 0);
  assert.equal(qDay1End.dueLearningIds.length, 3);
  assert.equal(qDay1End.newIds.length, 0);

  const summaryDay1End = computeTodayProgressSummary({
    todayKey: day1Key,
    dailyStats,
    progressMap,
    queueOrderedIds: qDay1End.orderedIds,
  });
  assert.equal(summaryDay1End.completedToday, 12);
  assert.equal(summaryDay1End.remainingToday, 3);
  assert.equal(summaryDay1End.totalToday, 15);

  // Exactly 1 millisecond later: Day 2 at 00:00:00.000 (10 minutes after studying, NOT 24 hours!)
  const qDay2Midnight = buildStudyQueue(
    deck,
    progressMap,
    settings,
    getTodayRecord(dailyStats, day2Midnight),
    day2Midnight
  );
  assert.equal(qDay2Midnight.dueReviewIds.length, 10, 'All 10 1d cards must be due at 00:00');
  assert.equal(qDay2Midnight.dueLearningIds.length, 3, 'All 3 unfinished learning cards stay due');
  assert.equal(qDay2Midnight.newIds.length, 15, 'Fresh daily new quota unlocks at 00:00');
  assert.equal(qDay2Midnight.orderedIds.length, 28);
  assert.equal(isCardDueForStudy(progressMap[qDay1Start.newIds[0]], day2Midnight), true);
  assert.equal(isCardDueForStudy(progressMap[qDay1Start.newIds[10]], day2Midnight), false);

  // Day 5 at 00:00:00 -> the 2 Easy (4d) cards become due right at 00:00
  assert.equal(isCardDueForStudy(progressMap[qDay1Start.newIds[10]], day5Midnight - 1), false);
  assert.equal(isCardDueForStudy(progressMap[qDay1Start.newIds[10]], day5Midnight), true);
});

test('Legacy 24h persisted timestamps become due at 00:00 of their due day, and interday learning steps never leak early at 23:45', () => {
  const card: Card = {
    id: 'legacy-1',
    discipline: 'WAG',
    level: 1,
    category: 'vault',
    categoryNameEn: 'Vault',
    categoryNameDe: 'Sprung',
    english: 'vault',
    german: 'der Sprung',
    abbrDe: null,
    abbrEn: null,
  };
  const interdayCard: Card = { ...card, id: 'interday-1' };

  // Simulate a card saved BEFORE this fix when studied Dec 16 at 22:30 -> dueAt = Dec 17 22:30
  const legacyDueAt = new Date(2026, 11, 17, 22, 30, 0, 0).getTime();
  const dec17Morning = new Date(2026, 11, 17, 8, 0, 0, 0).getTime();
  const dec17Midnight = new Date(2026, 11, 17, 0, 0, 0, 0).getTime();

  const legacyProgress: CardProgress = {
    ...createInitialProgress('legacy-1', DEFAULT_SETTINGS),
    state: 'review',
    reps: 1,
    intervalDays: 1,
    dueAt: legacyDueAt,
    lastReviewedAt: new Date(2026, 11, 16, 22, 30, 0, 0).getTime(),
  };

  assert.equal(isCardDueForStudy(legacyProgress, dec17Midnight), true);
  assert.equal(isCardDueForStudy(legacyProgress, dec17Morning), true);

  // Interday learning step [1, 10, 1440] studied at 23:45 -> 1d step must NOT leak early via 20m learn-ahead
  const interdaySettings: KruccoSettings = {
    ...DEFAULT_SETTINGS,
    learningStepsMinutes: [1, 10, 1440],
  };
  const dec16At2345 = new Date(2026, 11, 16, 23, 45, 0, 0).getTime();
  const step1 = scheduleCard(createInitialProgress('interday-1', interdaySettings), 'good', interdaySettings, dec16At2345);
  assert.equal(step1.label, '10m');
  const step2 = scheduleCard(step1.next, 'good', interdaySettings, dec16At2345 + 60_000);
  assert.equal(step2.next.state, 'learning');
  assert.equal(step2.label, '1d');
  assert.equal(step2.next.dueAt, dec17Midnight);

  // At 23:46 (only 14m before midnight, inside 20m window), interday 1d step MUST NOT appear due yet!
  const qBeforeMidnight = buildStudyQueue(
    [card, interdayCard],
    { 'legacy-1': legacyProgress, 'interday-1': step2.next },
    interdaySettings,
    { reviewed: 0, newLearned: 0, passed: 0 },
    dec16At2345 + 60_000
  );
  assert.deepEqual(qBeforeMidnight.dueLearningIds, []);
  assert.deepEqual(qBeforeMidnight.dueReviewIds, []);

  // At 00:00:00 on Dec 17 -> BOTH legacy review card and interday learning card are immediately due!
  const qAtMidnight = buildStudyQueue(
    [card, interdayCard],
    { 'legacy-1': legacyProgress, 'interday-1': step2.next },
    interdaySettings,
    { reviewed: 0, newLearned: 0, passed: 0 },
    dec17Midnight
  );
  assert.deepEqual(qAtMidnight.dueReviewIds, ['legacy-1']);
  assert.deepEqual(qAtMidnight.dueLearningIds, ['interday-1']);
});

test('14-day multi-configuration Anki simulation verifies Default, Intensive, Relaxed presets, quotas, lapses, overdue bonus, and forecasts', () => {
  const makeDeck = (count: number): Card[] =>
    Array.from({ length: count }, (_, i) => ({
      id: `sim-${String(i + 1).padStart(3, '0')}`,
      discipline: i % 2 === 0 ? 'MAG' : 'WAG',
      level: ((i % 4) + 1) as 1 | 2 | 3 | 4,
      category: 'floor',
      categoryNameEn: 'Floor',
      categoryNameDe: 'Boden',
      english: `term ${i + 1}`,
      german: `Begriff ${i + 1}`,
      abbrDe: null,
      abbrEn: null,
    }));

  const deck = makeDeck(120);

  for (const preset of SRS_PRESETS) {
    const settings: KruccoSettings = {
      ...DEFAULT_SETTINGS,
      ...preset.patch,
      dailyNewLimit: 10,
      dailyReviewLimit: 12, // Tight limit to verify learning reps NEVER steal review quota!
    };
    const progressMap: Record<string, CardProgress> = {};
    let dailyStats: DailyStatsMap = {};
    const buriedMap: Record<string, string> = {};

    // Vary study times across days: evening (22:30), early morning (06:15), afternoon (15:00), late night (23:40)
    const studyHours = [22, 6, 15, 23, 7, 19, 8, 21, 9, 13, 23, 7, 16, 10];
    const studyMinutes = [30, 15, 0, 40, 5, 45, 0, 20, 30, 10, 50, 0, 30, 0];

    for (let dayIdx = 0; dayIdx < 14; dayIdx++) {
      const dayMidnight = addLocalCalendarDaysStartMs(new Date(2026, 2, 1, 12, 0, 0).getTime(), dayIdx);
      const dayKey = getLocalDateKey(dayMidnight);
      const studyTime = dayMidnight + studyHours[dayIdx] * 60 * MINUTE_MS + studyMinutes[dayIdx] * MINUTE_MS;

      // Active buried set only includes cards buried TODAY (yesterday's buried cards auto-unbury at 00:00!)
      const todayBuried = new Set(
        Object.entries(buriedMap)
          .filter(([, date]) => date === dayKey)
          .map(([id]) => id)
      );

      // Verify forecast[0] (Today) at 00:00 matches ALL due cards (uncapped) at 00:00!
      const uncappedAtMidnight = buildStudyQueue(
        deck,
        progressMap,
        settings,
        getTodayRecord(dailyStats, dayMidnight),
        dayMidnight,
        { ignoreLimits: true, buriedCardIds: todayBuried }
      );
      const forecastAtMidnight = getNext7DaysForecast(deck, progressMap, dayMidnight);
      assert.equal(
        forecastAtMidnight[0].dueCount,
        uncappedAtMidnight.dueLearningIds.length + uncappedAtMidnight.dueReviewIds.length,
        `${preset.id} day ${dayIdx}: forecast Today bucket must match uncapped due count at 00:00`
      );

      // Start session for the day
      const startQueue = buildStudyQueue(
        deck,
        progressMap,
        settings,
        getTodayRecord(dailyStats, studyTime),
        studyTime,
        { buriedCardIds: todayBuried }
      );
      assert.ok(startQueue.newIds.length <= settings.dailyNewLimit);
      assert.ok(startQueue.dueReviewIds.length <= settings.dailyReviewLimit);

      // On Day 2, bury the very first card to verify it stays excluded today and returns at 00:00 on Day 3
      const sessionQueue = [...startQueue.orderedIds];
      if (dayIdx === 2 && sessionQueue.length > 0) {
        const buriedId = sessionQueue.shift()!;
        buriedMap[buriedId] = dayKey;
      }

      // Simulate completing the session (with realistic Good / Hard / Easy / occasional Again lapses)
      let stepClock = studyTime;
      let guard = 0;
      while (sessionQueue.length > 0 && guard < 400) {
        guard += 1;
        const cardId = sessionQueue.shift()!;
        const prev = progressMap[cardId] || createInitialProgress(cardId, settings);
        const wasNew = prev.state === 'new';
        const wasReview = prev.state === 'review';

        // Deterministic varied rating pattern: lapse every 7th review card, mix Hard/Easy/Good
        let rating: Rating = 'good';
        if (wasReview && guard % 7 === 0) rating = 'again';
        else if (wasNew && guard % 5 === 0) rating = 'easy';
        else if (!wasNew && guard % 6 === 0) rating = 'hard';

        const res = scheduleCard(prev, rating, settings, stepClock);
        progressMap[cardId] = res.next;
        dailyStats = recordReviewInDailyStats(dailyStats, {
          dateKey: dayKey,
          cardId,
          rating,
          wasNew,
          wasReview,
        }).nextStats;

        if (
          (res.next.state === 'learning' || res.next.state === 'relearning') &&
          res.intervalMinutes <= 20
        ) {
          sessionQueue.push(cardId);
        } else if (
          (res.next.state === 'learning' || res.next.state === 'relearning') &&
          res.intervalMinutes < 1440
        ) {
          // Intraday step beyond 20m learn-ahead (e.g. Relaxed 15m relearn Hard -> 23m) stays intraday
          assert.equal(res.next.dueAt, stepClock + res.intervalMinutes * MINUTE_MS);
        } else {
          // Graduated, reviewed, or >=1d interday cards MUST align to exact 00:00 local midnight of a future day
          assert.equal(
            res.next.dueAt,
            getLocalDayStartMs(res.next.dueAt),
            `${preset.id}: scheduled review dueAt must be exact 00:00 local midnight`
          );
          assert.ok(
            diffLocalCalendarDays(studyTime, res.next.dueAt) >= 1,
            `${preset.id}: review interval must advance at least 1 calendar day`
          );
        }
        stepClock += 5_000;
      }

      // After completing session, verify learning reps did NOT starve review quota
      const todayRec = getTodayRecord(dailyStats, stepClock);
      const afterQueue = buildStudyQueue(deck, progressMap, settings, todayRec, stepClock, {
        buriedCardIds: new Set(
          Object.entries(buriedMap)
            .filter(([, date]) => date === dayKey)
            .map(([id]) => id)
        ),
      });
      assert.equal(afterQueue.dueLearningIds.length, 0, `${preset.id} day ${dayIdx}: no immediate learning left`);
      assert.equal(afterQueue.newIds.length, 0, `${preset.id} day ${dayIdx}: daily new quota used`);

      // Verify exact today summary math: completed + remaining === total
      const summary = computeTodayProgressSummary({
        todayKey: dayKey,
        dailyStats,
        progressMap,
        queueOrderedIds: afterQueue.orderedIds,
      });
      assert.equal(summary.completedToday + summary.remainingToday, summary.totalToday);
    }

    // After 14 continuous days of training, streak MUST be 14
    const finalDayMs = addLocalCalendarDaysStartMs(new Date(2026, 2, 1, 12, 0, 0).getTime(), 13);
    assert.equal(computeStreak(dailyStats, finalDayMs), 14, `${preset.id}: 14-day streak`);
  }

  // Verify Anki overdue delay bonus (card due Dec 10 with 2d interval, reviewed 6 days late on Dec 16)
  const dueDec10 = new Date(2026, 11, 10, 0, 0, 0, 0).getTime();
  const revDec16 = new Date(2026, 11, 16, 9, 0, 0, 0).getTime();
  const overdueCard: CardProgress = {
    ...createInitialProgress('overdue-1', DEFAULT_SETTINGS),
    state: 'review',
    reps: 2,
    easeFactor: 2.5,
    intervalDays: 2,
    dueAt: dueDec10,
    lastReviewedAt: new Date(2026, 11, 8, 9, 0, 0, 0).getTime(),
  };
  const goodOverdue = scheduleCard(overdueCard, 'good', DEFAULT_SETTINGS, revDec16);
  const easyOverdue = scheduleCard(overdueCard, 'easy', DEFAULT_SETTINGS, revDec16);
  // (2 + 6/2) * 2.5 = 12.5 -> 13d; Easy: (2 + 6) * 2.5 * 1.3 = 26d
  assert.equal(goodOverdue.next.intervalDays, 13);
  assert.equal(goodOverdue.next.dueAt, addLocalCalendarDaysStartMs(revDec16, 13));
  assert.equal(easyOverdue.next.intervalDays, 26);
  assert.equal(easyOverdue.next.dueAt, addLocalCalendarDaysStartMs(revDec16, 26));

  // Verify DST-safe 7-day forecast across spring-forward (Mar 8 2026) and fall-back (Nov 1 2026)
  for (const dstAnchor of [new Date(2026, 2, 6, 12, 0, 0).getTime(), new Date(2026, 9, 30, 12, 0, 0).getTime()]) {
    const fc = getNext7DaysForecast(deck.slice(0, 5), {}, dstAnchor);
    assert.equal(fc.length, 7);
    const uniqueKeys = new Set(fc.map((b) => b.dateKey));
    assert.equal(uniqueKeys.size, 7, 'Forecast must always have 7 distinct consecutive dates across DST');
  }
});


