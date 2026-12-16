import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  applyCardOverrides,
  isInboxCard,
  mergeCards,
  normalizeFigDataset,
  parseImportedFile,
} from './importer';
import { INBOX_CATEGORY_ID, INBOX_CATEGORY_NAME } from './types';

test('loads all 1,112 official MAG, WAG, Body & Hall terms without data loss or source links', () => {
  const magRaw = JSON.parse(
    fs.readFileSync(
      path.resolve(process.cwd(), 'public/assets/aistudio/mag_german_english_vocab_951ec2a7.json'),
      'utf8'
    )
  );
  const wagRaw = JSON.parse(
    fs.readFileSync(
      path.resolve(process.cwd(), 'public/assets/aistudio/wag_german_english_vocab_6e0f3446.json'),
      'utf8'
    )
  );
  const bodyRaw = JSON.parse(
    fs.readFileSync(
      path.resolve(
        process.cwd(),
        'public/assets/aistudio/body_conditioning_pain_german_english_f08eeb05.json'
      ),
      'utf8'
    )
  );
  const hallText = fs.readFileSync(
    path.resolve(
      process.cwd(),
      'public/assets/aistudio/gym_hall_cues_conditioning_german_english_ce79538b.json'
    ),
    'utf8'
  );
  const hallRaw = JSON.parse(hallText);

  assert.equal('sources' in hallRaw, false, 'Top-level sources array should be removed');
  assert.equal(/https?:\/\//i.test(hallText), false, 'External source URLs should be removed');

  const mag = normalizeFigDataset(magRaw, 'MAG');
  const wag = normalizeFigDataset(wagRaw, 'WAG');
  const body = normalizeFigDataset(bodyRaw, 'Both');
  const hall = normalizeFigDataset(hallRaw, 'Both');

  assert.equal(mag.cards.length, 284);
  assert.equal(wag.cards.length, 306);
  assert.equal(body.cards.length, 280);
  assert.equal(hall.cards.length, 242);

  const combined = mergeCards(
    mergeCards(mergeCards(mag.cards, wag.cards).merged, body.cards).merged,
    hall.cards
  ).merged;
  assert.equal(combined.length, 1112);

  assert.equal(mag.cards[0].discipline, 'MAG');
  assert.equal(wag.cards[0].discipline, 'WAG');
  assert.equal(body.cards[0].discipline, 'Both');
  assert.equal(hall.cards[0].discipline, 'Both');
  assert.equal(mag.cards[2].abbrDe, 'PP');
  assert.equal(mag.cards[2].abbrEn, 'PH');

  // Verify Swiss (CH) and Austrian (AT) regional notes are preserved
  const chCard = hall.cards.find((c) => c.id === 'hall-005');
  assert.equal(chCard?.region, 'CH');
  assert.ok(chCard?.explanation && /Switzerland/i.test(chCard.explanation));
  const atCard = hall.cards.find((c) => c.id === 'hall-196');
  assert.equal(atCard?.region, 'AT');
  assert.ok(atCard?.explanation && /Austria/i.test(atCard.explanation));

  // Verify rich Body/Conditioning/Pain fields (usage examples, explanation, sentence kind)
  const bodyFirst = body.cards.find((c) => c.id === 'body-001');
  assert.ok(bodyFirst?.usageDe && bodyFirst?.usageEn);
  const bodyWithExplanation = body.cards.find((c) => c.explanation && c.explanation.length > 0);
  assert.ok(bodyWithExplanation);
  const sentenceCard = body.cards.find((c) => c.kind === 'sentence');
  assert.ok(sentenceCard);
});

test('parseImportedFile parses quoted CSV and merges without duplicating existing terms', () => {
  const csv = [
    'english,german,discipline,level,category,abbr_de,abbr_en',
    '"giant swing, backward","die Riesenfelge rückwärts",MAG,2,horizontal_bar,RF,GS',
    'cartwheel,das Rad,Both,1,floor,,',
  ].join('\n');

  const parsed = parseImportedFile(csv, 'custom_terms.csv', 'Both');
  assert.equal(parsed.error, null);
  assert.equal(parsed.cards.length, 2);
  assert.equal(parsed.cards[0].english, 'giant swing, backward');
  assert.equal(parsed.cards[0].discipline, 'MAG');
  assert.equal(parsed.cards[0].level, 2);

  // Merging the same cards a second time skips duplicates
  const firstMerge = mergeCards([], parsed.cards);
  assert.equal(firstMerge.addedCount, 2);
  const secondMerge = mergeCards(firstMerge.merged, parsed.cards);
  assert.equal(secondMerge.addedCount, 0);
  assert.equal(secondMerge.skippedCount, 2);
});

test('parseImportedFile rejects malformed CSV missing required columns', () => {
  const badCsv = 'foo,bar\n1,2';
  const res = parseImportedFile(badCsv, 'bad.csv');
  assert.ok(res.error);
  assert.equal(res.cards.length, 0);
});

test('applyCardOverrides updates bundled card fields without mutating originals', () => {
  const base = [
    {
      id: 'mag-001',
      discipline: 'MAG' as const,
      level: 1 as const,
      category: 'pommel_horse',
      categoryNameEn: 'Pommel Horse',
      categoryNameDe: 'Pauschenpferd',
      english: 'Pommel horse',
      german: 'das Pauschenpferd',
      abbrDe: 'PP',
      abbrEn: 'PH',
      usageDe: null,
      usageEn: null,
      explanation: null,
    },
  ];

  const overridden = applyCardOverrides(base, {
    'mag-001': {
      german: 'Pauschenpferd (im Training)',
      level: 2,
      usageDe: 'Ich übe Kreisflanken am Pauschenpferd.',
      explanation: 'Confirmed with coach',
    },
  });

  assert.equal(overridden[0].id, 'mag-001');
  assert.equal(overridden[0].category, 'pommel_horse');
  assert.equal(overridden[0].english, 'Pommel horse');
  assert.equal(overridden[0].german, 'Pauschenpferd (im Training)');
  assert.equal(overridden[0].level, 2);
  assert.equal(overridden[0].usageDe, 'Ich übe Kreisflanken am Pauschenpferd.');
  assert.equal(overridden[0].explanation, 'Confirmed with coach');
  // Original array remains untouched
  assert.equal(base[0].german, 'das Pauschenpferd');
  assert.equal(base[0].level, 1);

  // Removing override restores original cleanly
  const restored = applyCardOverrides(base, {});
  assert.equal(restored[0].german, 'das Pauschenpferd');
});

test('isInboxCard identifies unsorted words and category override moves them out of Inbox', () => {
  const draft = {
    id: 'custom-1',
    discipline: 'Both' as const,
    level: 1 as const,
    category: INBOX_CATEGORY_ID,
    categoryNameEn: INBOX_CATEGORY_NAME,
    categoryNameDe: INBOX_CATEGORY_NAME,
    english: 'dismount',
    german: 'der Abgang',
    abbrDe: null,
    abbrEn: null,
    isCustom: true,
  };

  assert.equal(isInboxCard(draft), true);

  const categorized = applyCardOverrides([draft], {
    'custom-1': {
      category: 'horizontal_bar',
      categoryNameEn: 'Horizontal Bar (HB)',
      categoryNameDe: 'Reck',
    },
  });

  assert.equal(isInboxCard(categorized[0]), false);
  assert.equal(categorized[0].category, 'horizontal_bar');
  assert.equal(categorized[0].categoryNameEn, 'Horizontal Bar (HB)');
});
