import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { mergeCards, normalizeFigDataset, parseImportedFile } from './importer';

test('loads all 870 official MAG, WAG & Body/Pain terms without data loss', () => {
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

  const mag = normalizeFigDataset(magRaw, 'MAG');
  const wag = normalizeFigDataset(wagRaw, 'WAG');
  const body = normalizeFigDataset(bodyRaw, 'Both');

  assert.equal(mag.cards.length, 284);
  assert.equal(wag.cards.length, 306);
  assert.equal(body.cards.length, 280);

  const combined = mergeCards(mergeCards(mag.cards, wag.cards).merged, body.cards).merged;
  assert.equal(combined.length, 870);

  assert.equal(mag.cards[0].discipline, 'MAG');
  assert.equal(wag.cards[0].discipline, 'WAG');
  assert.equal(body.cards[0].discipline, 'Both');
  assert.equal(mag.cards[2].abbrDe, 'PP');
  assert.equal(mag.cards[2].abbrEn, 'PH');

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
