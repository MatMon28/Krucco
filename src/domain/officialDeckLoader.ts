import { RAW_OFFICIAL_DECKS } from 'virtual:krucco-official-decks';
import { mergeCards, normalizeFigDataset } from './importer';
import type { Card, LevelMeta } from './types';

export interface LoadedOfficialDecks {
  cards: Card[];
  levels: LevelMeta[];
}

let cachedDecks: LoadedOfficialDecks | null = null;

/**
 * Synchronously normalizes and returns all 1,112 bundled official terms directly from
 * the statically embedded datasets — zero runtime fetch(), zero network dependency,
 * and identical startup behavior offline, on weak WiFi, or online.
 */
export function getBundledOfficialDecks(): LoadedOfficialDecks {
  if (cachedDecks) return cachedDecks;

  const mag = normalizeFigDataset(RAW_OFFICIAL_DECKS.mag, 'MAG');
  const wag = normalizeFigDataset(RAW_OFFICIAL_DECKS.wag, 'WAG');
  const body = normalizeFigDataset(RAW_OFFICIAL_DECKS.body, 'Both');
  const hall = normalizeFigDataset(RAW_OFFICIAL_DECKS.hall, 'Both');

  const magWag = mergeCards(mag.cards, wag.cards).merged;
  const withBody = mergeCards(magWag, body.cards).merged;
  const mergedOfficial = mergeCards(withBody, hall.cards).merged;
  const levels = mag.levels.length > 0 ? mag.levels : wag.levels;

  cachedDecks = { cards: mergedOfficial, levels };
  return cachedDecks;
}

/**
 * Retained for backwards compatibility; resolves immediately from the embedded decks.
 */
export function preloadOfficialDecks(): Promise<LoadedOfficialDecks> {
  return Promise.resolve(getBundledOfficialDecks());
}
