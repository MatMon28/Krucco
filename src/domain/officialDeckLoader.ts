import { saveCachedOfficialDeck } from './deckCache';
import { mergeCards, normalizeFigDataset } from './importer';
import type { Card, LevelMeta } from './types';

export interface LoadedOfficialDecks {
  cards: Card[];
  levels: LevelMeta[];
}

declare global {
  interface Window {
    __kruccoBootFetch?: Promise<unknown[]>;
  }
}

const BASE_URL = import.meta.env.BASE_URL || './';

export const OFFICIAL_DECK_URLS = {
  mag: `${BASE_URL}assets/aistudio/mag_german_english_vocab_951ec2a7.json`,
  wag: `${BASE_URL}assets/aistudio/wag_german_english_vocab_6e0f3446.json`,
  body: `${BASE_URL}assets/aistudio/body_conditioning_pain_german_english_f08eeb05.json`,
  hall: `${BASE_URL}assets/aistudio/gym_hall_cues_conditioning_german_english_ce79538b.json`,
} as const;

let inflightPromise: Promise<LoadedOfficialDecks> | null = null;

async function fetchRawDeckJsons(): Promise<[unknown, unknown, unknown, unknown]> {
  if (typeof window !== 'undefined' && window.__kruccoBootFetch) {
    const bootPromise = window.__kruccoBootFetch;
    delete window.__kruccoBootFetch;
    try {
      const results = await bootPromise;
      if (Array.isArray(results) && results.length === 4) {
        return results as [unknown, unknown, unknown, unknown];
      }
    } catch {
      // Fall through to standard BASE_URL fetch below
    }
  }

  const [magRes, wagRes, bodyRes, hallRes] = await Promise.all([
    fetch(OFFICIAL_DECK_URLS.mag),
    fetch(OFFICIAL_DECK_URLS.wag),
    fetch(OFFICIAL_DECK_URLS.body),
    fetch(OFFICIAL_DECK_URLS.hall),
  ]);

  if (!magRes.ok || !wagRes.ok || !bodyRes.ok || !hallRes.ok) {
    throw new Error('Could not load official vocabulary datasets.');
  }

  return Promise.all([magRes.json(), wagRes.json(), bodyRes.json(), hallRes.json()]);
}

async function fetchAndNormalizeDecks(): Promise<LoadedOfficialDecks> {
  const [magJson, wagJson, bodyJson, hallJson] = await fetchRawDeckJsons();

  const mag = normalizeFigDataset(magJson, 'MAG');
  const wag = normalizeFigDataset(wagJson, 'WAG');
  const body = normalizeFigDataset(bodyJson, 'Both');
  const hall = normalizeFigDataset(hallJson, 'Both');
  const magWag = mergeCards(mag.cards, wag.cards).merged;
  const withBody = mergeCards(magWag, body.cards).merged;
  const mergedOfficial = mergeCards(withBody, hall.cards).merged;
  const levels = mag.levels.length > 0 ? mag.levels : wag.levels;

  // Persist normalized official deck for synchronous 0ms hydration on repeat opens
  saveCachedOfficialDeck(mergedOfficial, levels);

  return { cards: mergedOfficial, levels };
}

/**
 * Starts (or returns the in-flight) fetch + normalization of all 4 bundled official decks.
 * Safe to call at app boot before React mounts so network I/O overlaps with JS execution.
 */
export function preloadOfficialDecks(): Promise<LoadedOfficialDecks> {
  if (!inflightPromise) {
    inflightPromise = fetchAndNormalizeDecks().catch((err) => {
      inflightPromise = null;
      throw err;
    });
  }
  return inflightPromise;
}
