import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compileCardSearchQuery,
  findSimilarCards,
  formatSessionDuration,
  matchesCardSearch,
  matchesCompiledCardSearch,
  normalizeGermanFolded,
  stripGermanArticle,
} from './search';
import type { Card } from './types';

const SAMPLE_CARDS: Card[] = [
  {
    id: 'c-1',
    discipline: 'MAG',
    level: 1,
    category: 'vault',
    categoryNameEn: 'Vault',
    categoryNameDe: 'Sprung',
    english: 'handspring',
    german: 'der Überschlag',
    usageDe: 'Drück die Schultern beim Überschlag kräftig ab.',
    usageEn: 'Push strongly through the shoulders during the handspring.',
    abbrDe: 'ÜS',
    abbrEn: 'HS',
  },
  {
    id: 'c-2',
    discipline: 'Both',
    level: 1,
    category: 'body_anatomy',
    categoryNameEn: 'Body & Anatomy',
    categoryNameDe: 'Körper & Anatomie',
    english: 'feet',
    german: 'die Füße',
    abbrDe: null,
    abbrEn: null,
    region: 'CH',
  },
  {
    id: 'c-3',
    discipline: 'MAG',
    level: 2,
    category: 'dismounts',
    categoryNameEn: 'Dismounts',
    categoryNameDe: 'Abgänge',
    english: 'dismount',
    german: 'der Abgang',
    abbrDe: null,
    abbrEn: null,
    explanation: 'Final element leaving the apparatus.',
  },
];

test('matchesCardSearch matches German umlauts, digraphs (ue/ae/oe), ß, and multi-word queries', () => {
  assert.equal(matchesCardSearch(SAMPLE_CARDS[0], 'uberschlag'), true);
  assert.equal(matchesCardSearch(SAMPLE_CARDS[0], 'ueberschlag'), true);
  assert.equal(matchesCardSearch(SAMPLE_CARDS[0], 'Überschlag'), true);
  assert.equal(matchesCardSearch(SAMPLE_CARDS[0], 'vault shoulders'), true);
  assert.equal(matchesCardSearch(SAMPLE_CARDS[0], 'kraftig'), true);

  assert.equal(matchesCardSearch(SAMPLE_CARDS[1], 'fusse'), true);
  assert.equal(matchesCardSearch(SAMPLE_CARDS[1], 'fuesse'), true);
  assert.equal(matchesCardSearch(SAMPLE_CARDS[1], 'Füße'), true);
  assert.equal(matchesCardSearch(SAMPLE_CARDS[1], 'CH'), true);

  assert.equal(matchesCardSearch(SAMPLE_CARDS[2], 'nonexistent'), false);
});

test('compileCardSearchQuery and WeakMap search cache match accurately across repeated queries', () => {
  const emptyTokens = compileCardSearchQuery('   ');
  assert.equal(emptyTokens.length, 0);
  assert.equal(matchesCompiledCardSearch(SAMPLE_CARDS[0], emptyTokens), true);

  const tokens = compileCardSearchQuery('Überschlag vault');
  assert.equal(tokens.length, 2);
  assert.equal(matchesCompiledCardSearch(SAMPLE_CARDS[0], tokens), true);
  assert.equal(matchesCompiledCardSearch(SAMPLE_CARDS[0], tokens), true);
  assert.equal(matchesCompiledCardSearch(SAMPLE_CARDS[1], tokens), false);

  // Verify updated card text is never served stale results
  const editableCard: Card = { ...SAMPLE_CARDS[1] };
  assert.equal(matchesCardSearch(editableCard, 'Füße'), true);
  editableCard.german = 'die Hände';
  assert.equal(matchesCardSearch(editableCard, 'Hände'), true);
  assert.equal(matchesCardSearch(editableCard, 'Füße'), false);
});

test('findSimilarCards detects existing cards ignoring German articles and umlauts', () => {
  assert.equal(stripGermanArticle('der Überschlag'), 'uberschlag');
  assert.equal(normalizeGermanFolded('Füße'), 'fusse');

  const byGerman = findSimilarCards(SAMPLE_CARDS, 'Abgang', '');
  assert.equal(byGerman.length, 1);
  assert.equal(byGerman[0].id, 'c-3');

  const byUmlautless = findSimilarCards(SAMPLE_CARDS, 'Uberschlag', '');
  assert.equal(byUmlautless.length, 1);
  assert.equal(byUmlautless[0].id, 'c-1');

  const byEnglish = findSimilarCards(SAMPLE_CARDS, '', 'dismount');
  assert.equal(byEnglish.length, 1);
  assert.equal(byEnglish[0].id, 'c-3');

  // Short fragments (<3 chars) should not trigger noisy duplicate alerts
  assert.equal(findSimilarCards(SAMPLE_CARDS, 'ab', '').length, 0);
});

test('formatSessionDuration formats seconds, minutes, and hours cleanly', () => {
  assert.equal(formatSessionDuration(800), '1s');
  assert.equal(formatSessionDuration(45_000), '45s');
  assert.equal(formatSessionDuration(120_000), '2m');
  assert.equal(formatSessionDuration(134_000), '2m 14s');
  assert.equal(formatSessionDuration(3_720_000), '1h 2m');
});
