import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { mergeCards, normalizeFigDataset } from './importer';
import {
  getCardSubcategory,
  getCategorySection,
  getSubcategoriesForCategory,
  getSubcategoryName,
} from './subcategories';
import type { Card } from './types';

function loadAllOfficialCards(): Card[] {
  const dir = path.resolve(process.cwd(), 'public/assets/aistudio');
  const mag = normalizeFigDataset(
    JSON.parse(fs.readFileSync(path.join(dir, 'mag_german_english_vocab_951ec2a7.json'), 'utf8')),
    'MAG'
  );
  const wag = normalizeFigDataset(
    JSON.parse(fs.readFileSync(path.join(dir, 'wag_german_english_vocab_6e0f3446.json'), 'utf8')),
    'WAG'
  );
  const body = normalizeFigDataset(
    JSON.parse(
      fs.readFileSync(path.join(dir, 'body_conditioning_pain_german_english_f08eeb05.json'), 'utf8')
    ),
    'Both'
  );
  const hall = normalizeFigDataset(
    JSON.parse(
      fs.readFileSync(
        path.join(dir, 'gym_hall_cues_conditioning_german_english_ce79538b.json'),
        'utf8'
      )
    ),
    'Both'
  );
  const magWag = mergeCards(mag.cards, wag.cards).merged;
  const withBody = mergeCards(magWag, body.cards).merged;
  return mergeCards(withBody, hall.cards).merged;
}

test('all 1,112 official bundled terms resolve to a non-empty subcategory and section', () => {
  const cards = loadAllOfficialCards();
  assert.equal(cards.length, 1112);

  const countsBySub = new Map<string, number>();

  for (const card of cards) {
    const section = getCategorySection(card.category);
    assert.notEqual(section.id, 'custom', `Official category ${card.category} should not be custom`);

    const sub = getCardSubcategory(card);
    assert.ok(sub, `Official card ${card.id} (${card.category}) must have a subcategory`);
    assert.equal(sub.categoryId, card.category);
    assert.equal(getSubcategoryName(sub.id), sub.name);
    countsBySub.set(sub.id, (countsBySub.get(sub.id) ?? 0) + 1);
  }

  // Every defined subcategory across all bundled categories should contain at least 1 official card
  const bundledCats = new Set(cards.map((c) => c.category));
  for (const catId of bundledCats) {
    const subs = getSubcategoriesForCategory(catId);
    assert.ok(subs.length >= 2, `Category ${catId} should define at least 2 subcategories`);
    for (const sub of subs) {
      const count = countsBySub.get(sub.id) ?? 0;
      assert.ok(count > 0, `Subcategory ${sub.id} in ${catId} should not be empty`);
    }
  }
});

test('custom user categories resolve to custom section and gracefully return null subcategory', () => {
  const customCard: Card = {
    id: 'custom-1',
    discipline: 'Both',
    level: 1,
    category: 'club_slang',
    categoryNameEn: 'Club Slang',
    categoryNameDe: 'Club Slang',
    english: 'chalk bucket',
    german: 'der Magnesia-Eimer',
    abbrDe: null,
    abbrEn: null,
    isCustom: true,
  };

  assert.equal(getCategorySection(customCard.category).id, 'custom');
  assert.equal(getCardSubcategory(customCard), null);

  // Verify WeakMap cache recomputes if category or english changes
  customCard.category = 'floor';
  customCard.english = 'salto backward';
  assert.equal(getCardSubcategory(customCard)?.id, 'floor_tumbling_saltos');
  customCard.english = 'handstand hold';
  assert.equal(getCardSubcategory(customCard)?.id, 'floor_strength_circles');
});
