import assert from 'node:assert/strict';
import test from 'node:test';
import {
  loadCachedOfficialDeck,
  OFFICIAL_DECK_CACHE_KEY,
  OFFICIAL_DECK_CACHE_VERSION,
  saveCachedOfficialDeck,
  selectPracticeAheadIds,
} from './deckCache.ts';
import { DEFAULT_SETTINGS } from './srs.ts';
import type { Card, CardProgress, DayRecord, LevelMeta } from './types.ts';

function makeCard(id: string, overrides: Partial<Card> = {}): Card {
  return {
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
    ...overrides,
  };
}

function makeProgress(cardId: string, overrides: Partial<CardProgress> = {}): CardProgress {
  return {
    cardId,
    state: 'review',
    easeFactor: 2.5,
    intervalDays: 5,
    dueAt: 10_000_000,
    stepIndex: 0,
    reps: 3,
    lapses: 0,
    lastReviewedAt: 1_000_000,
    ...overrides,
  };
}

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
    raw: map,
  };
}

test('deckCache round-trips normalized official cards and levels', () => {
  const storage = createMemoryStorage();
  const cards = [makeCard('c1'), makeCard('c2')];
  const levels: LevelMeta[] = [{ level: 1, id: 'l1', name: 'Level 1', description: 'Basics' }];

  assert.equal(loadCachedOfficialDeck(storage), null);
  assert.equal(saveCachedOfficialDeck(cards, levels, storage), true);

  const loaded = loadCachedOfficialDeck(storage);
  assert.ok(loaded);
  assert.equal(loaded.cards.length, 2);
  assert.equal(loaded.cards[0].id, 'c1');
  assert.equal(loaded.levels.length, 1);
});

test('deckCache invalidates mismatched version or corrupted JSON safely', () => {
  const storage = createMemoryStorage();
  storage.setItem(
    OFFICIAL_DECK_CACHE_KEY,
    JSON.stringify({ version: 'stale-v1', cards: [makeCard('c1')], levels: [] })
  );
  assert.equal(loadCachedOfficialDeck(storage), null);

  storage.setItem(OFFICIAL_DECK_CACHE_KEY, '{not-valid-json');
  assert.equal(loadCachedOfficialDeck(storage), null);

  storage.setItem(
    OFFICIAL_DECK_CACHE_KEY,
    JSON.stringify({ version: OFFICIAL_DECK_CACHE_VERSION, cards: [], levels: [] })
  );
  assert.equal(loadCachedOfficialDeck(storage), null);
});

test('deckCache handles storage quota errors without throwing', () => {
  const throwingStorage = {
    setItem() {
      throw new Error('QuotaExceededError');
    },
  };
  assert.equal(saveCachedOfficialDeck([makeCard('c1')], [], throwingStorage), false);
});

test('selectPracticeAheadIds prioritizes soonest-due and harder studied cards when caught up', () => {
  const now = 1_000_000_000;
  const dayMs = 86_400_000;
  const cards = [
    makeCard('far-easy'),
    makeCard('soon-easy'),
    makeCard('soon-hard'),
    makeCard('buried-soon'),
    makeCard('out-of-scope', { level: 4 }),
  ];

  const progressMap: Record<string, CardProgress> = {
    'far-easy': makeProgress('far-easy', { dueAt: now + 10 * dayMs, easeFactor: 2.6 }),
    'soon-easy': makeProgress('soon-easy', { dueAt: now + 1 * dayMs, easeFactor: 2.5 }),
    'soon-hard': makeProgress('soon-hard', { dueAt: now + 1 * dayMs, easeFactor: 1.7, lapses: 2 }),
    'buried-soon': makeProgress('buried-soon', { dueAt: now + 1_000, easeFactor: 1.5 }),
    'out-of-scope': makeProgress('out-of-scope', { dueAt: now + 1_000, easeFactor: 1.5 }),
  };

  const todayRecord: DayRecord = { reviewed: 20, newLearned: 10, passed: 18 };
  const settings = { ...DEFAULT_SETTINGS, activeLevels: [1] as (1 | 2 | 3 | 4)[] };
  const buried = new Set(['buried-soon']);

  const picked = selectPracticeAheadIds(cards, progressMap, settings, todayRecord, now, buried, 15);
  assert.deepEqual(picked, ['soon-hard', 'soon-easy', 'far-easy']);
});

test('selectPracticeAheadIds pulls capped new cards first and respects limit', () => {
  const now = 1_000_000_000;
  const cards = [makeCard('n1'), makeCard('n2'), makeCard('n3'), makeCard('n4')];
  const todayRecord: DayRecord = { reviewed: 20, newLearned: 20, passed: 20 };
  const settings = { ...DEFAULT_SETTINGS, dailyNewLimit: 10 };

  const picked = selectPracticeAheadIds(cards, {}, settings, todayRecord, now, undefined, 2);
  assert.equal(picked.length, 2);
  assert.deepEqual(picked, ['n1', 'n2']);
});
