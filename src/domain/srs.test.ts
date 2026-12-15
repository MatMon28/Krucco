import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SETTINGS,
  DAY_MS,
  buildStudyQueue,
  computeStreak,
  createInitialProgress,
  formatIntervalMinutes,
  formatStepsString,
  getLocalDateKey,
  isCardStudied,
  parseStepsString,
  previewRatings,
  scheduleCard,
  simulateRepetitionGrowth,
} from './srs';
import { isCommonMagWagCard, matchesStudyScope } from './commonTerms';
import type { Card } from './types';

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
