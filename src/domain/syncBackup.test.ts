import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_SETTINGS, createInitialProgress } from './srs';
import { createBackupPayload } from './storage';
import {
  SYNC_CODE_GZIP_PREFIX,
  SYNC_CODE_RAW_PREFIX,
  encodeSyncCode,
  formatRelativeBackupTime,
  isSyncCode,
  mergeBackupPayloads,
  parseBackupOrSyncCode,
} from './syncBackup';
import type { Card, CardProgress } from './types';

function makeProgress(cardId: string, overrides: Partial<CardProgress>): CardProgress {
  return {
    ...createInitialProgress(cardId, DEFAULT_SETTINGS),
    ...overrides,
  };
}

function makeCustomCard(id: string, german: string, english: string): Card {
  return {
    id,
    discipline: 'Both',
    level: 1,
    category: 'custom_gym',
    categoryNameEn: 'Custom Gym',
    categoryNameDe: 'Eigene Begriffe',
    english,
    german,
    abbrDe: null,
    abbrEn: null,
    isCustom: true,
  };
}

test('mergeBackupPayloads keeps newer per-card reviews from both devices and preserves local settings', () => {
  const localSettings = { ...DEFAULT_SETTINGS, colorMode: 'dark' as const, fontSize: 'large' as const };
  const incomingSettings = { ...DEFAULT_SETTINGS, colorMode: 'light' as const, fontSize: 'compact' as const };

  const local = createBackupPayload(
    localSettings,
    {
      'card-local-newer': makeProgress('card-local-newer', {
        state: 'review',
        reps: 5,
        intervalDays: 14,
        lastReviewedAt: 2000,
      }),
      'card-incoming-newer': makeProgress('card-incoming-newer', {
        state: 'learning',
        reps: 1,
        intervalDays: 0,
        lastReviewedAt: 1000,
      }),
      'card-only-local': makeProgress('card-only-local', {
        state: 'review',
        reps: 3,
        intervalDays: 6,
        lastReviewedAt: 1500,
      }),
    },
    {
      '2026-12-15': {
        reviewed: 10,
        newLearned: 3,
        passed: 8,
        studiedCardIds: ['card-local-newer', 'card-only-local'],
        ratings: { again: 2, hard: 1, good: 6, easy: 1 },
      },
    },
    [makeCustomCard('custom-1', 'der Magnesiasack', 'chalk bag')],
    ['hidden-local'],
    { 'card-local-newer': 'Keep arms straight' },
    ['gym-local'],
    { 'card-only-local': { english: 'Local tweak' } }
  );

  const incoming = createBackupPayload(
    incomingSettings,
    {
      'card-local-newer': makeProgress('card-local-newer', {
        state: 'review',
        reps: 4,
        intervalDays: 8,
        lastReviewedAt: 1200,
      }),
      'card-incoming-newer': makeProgress('card-incoming-newer', {
        state: 'review',
        reps: 4,
        intervalDays: 10,
        lastReviewedAt: 3000,
      }),
      'card-only-incoming': makeProgress('card-only-incoming', {
        state: 'review',
        reps: 2,
        intervalDays: 4,
        lastReviewedAt: 2500,
      }),
    },
    {
      '2026-12-15': {
        reviewed: 12,
        newLearned: 5,
        passed: 10,
        studiedCardIds: ['card-incoming-newer', 'card-only-incoming'],
        ratings: { again: 1, hard: 3, good: 7, easy: 2 },
      },
      '2026-12-16': {
        reviewed: 4,
        newLearned: 2,
        passed: 4,
        studiedCardIds: ['card-only-incoming'],
      },
    },
    [
      makeCustomCard('custom-1', 'der Magnesiasack', 'chalk bag'),
      makeCustomCard('custom-2', 'die Riemchen', 'grips'),
    ],
    ['hidden-local', 'hidden-incoming'],
    {
      'card-local-newer': 'Different incoming note',
      'card-only-incoming': 'Watch hips on landing',
    },
    ['gym-incoming'],
    { 'card-only-incoming': { german: 'der Handstand' } }
  );

  const { merged, summary } = mergeBackupPayloads(local, incoming);

  // Preserves local settings on merge
  assert.equal(merged.settings.colorMode, 'dark');
  assert.equal(merged.settings.fontSize, 'large');

  // Keeps fresher per-card progress from each side
  assert.equal(merged.progress['card-local-newer'].reps, 5);
  assert.equal(merged.progress['card-incoming-newer'].reps, 4);
  assert.equal(merged.progress['card-incoming-newer'].intervalDays, 10);
  assert.equal(merged.progress['card-only-local'].reps, 3);
  assert.equal(merged.progress['card-only-incoming'].reps, 2);

  // Summary reflects exact diff
  assert.equal(summary.updatedCardsCount, 2);
  assert.equal(summary.keptLocalCardsCount, 1);
  assert.equal(summary.updatedDaysCount, 2);
  assert.equal(summary.addedCustomCardsCount, 1);
  assert.equal(summary.addedNotesCount, 1);
  assert.equal(summary.addedOverridesCount, 1);
  assert.equal(summary.addedHiddenCount, 1);
  assert.equal(summary.addedGymQuestionsCount, 1);

  // Daily stats union studiedCardIds and take max counts
  const day15 = merged.dailyStats['2026-12-15'];
  assert.equal(day15.studiedCardIds?.length, 4);
  assert.equal(day15.newLearned, 5);
  assert.equal(day15.passed, 10);
  assert.equal(day15.ratings?.again, 2);
  assert.equal(day15.ratings?.hard, 3);
  assert.equal(day15.ratings?.good, 7);
  assert.equal(day15.ratings?.easy, 2);
  assert.ok(day15.reviewed >= 14);
  assert.equal(merged.dailyStats['2026-12-16'].reviewed, 4);

  // Notes, custom cards, overrides, hidden, gym questions combined without clobbering local note
  assert.equal(merged.cardNotes?.['card-local-newer'], 'Keep arms straight');
  assert.equal(merged.cardNotes?.['card-only-incoming'], 'Watch hips on landing');
  assert.equal(merged.customCards.length, 2);
  assert.equal(merged.hiddenCardIds?.length, 2);
  assert.equal(merged.gymQuestionCardIds?.length, 2);
  assert.equal(Object.keys(merged.cardOverrides ?? {}).length, 2);
});

test('encodeSyncCode and parseBackupOrSyncCode round-trip both gzip and raw codes', async () => {
  const payload = createBackupPayload(
    DEFAULT_SETTINGS,
    {
      'wag-001': makeProgress('wag-001', {
        state: 'review',
        reps: 6,
        intervalDays: 24,
        lastReviewedAt: 1_760_000_000_000,
      }),
    },
    {
      '2026-12-16': {
        reviewed: 5,
        newLearned: 2,
        passed: 5,
        studiedCardIds: ['wag-001'],
      },
    },
    [makeCustomCard('custom-umlaut', 'die Überschlag-Übung (ß)', 'handspring drill')],
    ['wag-010'],
    { 'wag-001': 'Körper gespannt halten!' },
    ['wag-001'],
    {}
  );

  const gzipCode = await encodeSyncCode(payload);
  assert.equal(isSyncCode(gzipCode), true);
  assert.ok(gzipCode.startsWith(SYNC_CODE_GZIP_PREFIX));

  const decodedGzip = await parseBackupOrSyncCode(`  ${gzipCode}\n`);
  assert.equal(decodedGzip.error, null);
  assert.equal(decodedGzip.payload?.progress['wag-001'].intervalDays, 24);
  assert.equal(decodedGzip.payload?.customCards[0].german, 'die Überschlag-Übung (ß)');
  assert.equal(decodedGzip.payload?.cardNotes?.['wag-001'], 'Körper gespannt halten!');

  const rawCode = await encodeSyncCode(payload, true);
  assert.ok(rawCode.startsWith(SYNC_CODE_RAW_PREFIX));
  const decodedRaw = await parseBackupOrSyncCode(rawCode);
  assert.equal(decodedRaw.error, null);
  assert.equal(decodedRaw.payload?.progress['wag-001'].reps, 6);

  const invalid = await parseBackupOrSyncCode('KRUCCO1:not-valid-data!!!');
  assert.equal(invalid.payload, null);
  assert.ok(invalid.error);
});

test('formatRelativeBackupTime returns clean human labels', () => {
  const now = Date.parse('2026-12-16T14:00:00.000Z');
  assert.equal(formatRelativeBackupTime(null, now), 'Not backed up yet');
  assert.equal(formatRelativeBackupTime('2026-12-16T13:59:40.000Z', now), 'Just now');
  assert.equal(formatRelativeBackupTime('2026-12-16T13:45:00.000Z', now), '15m ago');
  assert.equal(formatRelativeBackupTime('2026-12-16T10:00:00.000Z', now), '4h ago');
  assert.equal(formatRelativeBackupTime('2026-12-15T12:00:00.000Z', now), 'Yesterday');
  assert.equal(formatRelativeBackupTime('2026-12-10T12:00:00.000Z', now), '6d ago');
});
