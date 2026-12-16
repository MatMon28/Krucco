import { matchesStudyScope } from './commonTerms';
import { buildStudyQueue, isCardStudied } from './srs';
import type {
  Card,
  CardProgress,
  DayRecord,
  KruccoSettings,
  LevelMeta,
} from './types';

/**
 * Fingerprint tied to the 4 bundled official JSON dataset hashes.
 * Automatically invalidates cached deck if any official JSON file changes.
 */
export const OFFICIAL_DECK_CACHE_VERSION = 'v4-951ec2a7-6e0f3446-f08eeb05-ce79538b';
export const OFFICIAL_DECK_CACHE_KEY = 'krucco_official_deck_cache_v1';

export interface CachedOfficialDeck {
  version: string;
  cards: Card[];
  levels: LevelMeta[];
}

export interface MinimalStorageRead {
  getItem(key: string): string | null;
}

export interface MinimalStorageWrite {
  setItem(key: string, value: string): void;
}

function getBrowserStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function loadCachedOfficialDeck(
  storage: MinimalStorageRead | null = getBrowserStorage()
): { cards: Card[]; levels: LevelMeta[] } | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(OFFICIAL_DECK_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedOfficialDeck>;
    if (
      !parsed ||
      parsed.version !== OFFICIAL_DECK_CACHE_VERSION ||
      !Array.isArray(parsed.cards) ||
      parsed.cards.length === 0 ||
      !Array.isArray(parsed.levels)
    ) {
      return null;
    }
    return { cards: parsed.cards, levels: parsed.levels };
  } catch {
    return null;
  }
}

export function saveCachedOfficialDeck(
  cards: Card[],
  levels: LevelMeta[],
  storage: MinimalStorageWrite | null = getBrowserStorage()
): boolean {
  if (!storage || cards.length === 0) return false;
  try {
    const payload: CachedOfficialDeck = {
      version: OFFICIAL_DECK_CACHE_VERSION,
      cards,
      levels,
    };
    storage.setItem(OFFICIAL_DECK_CACHE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    // Gracefully skip caching if quota is exceeded or private mode blocks storage
    return false;
  }
}

/**
 * Selects up to `limit` smart extra-practice cards when today's scheduled queue is finished:
 * 1. First pulls any due/learning/new cards beyond today's daily cap (`ignoreLimits: true`).
 * 2. Then fills remaining slots from in-scope non-buried cards, prioritizing studied cards
 *    by soonest `dueAt` (with harder/lower-ease cards breaking ties), followed by unseen cards.
 */
export function selectPracticeAheadIds(
  visibleCards: Card[],
  progressMap: Record<string, CardProgress>,
  settings: KruccoSettings,
  todayRecord: DayRecord,
  nowMs: number,
  buriedCardIds?: Set<string>,
  limit: number = 15
): string[] {
  const safeLimit = Math.max(1, limit);
  const extraQueue = buildStudyQueue(visibleCards, progressMap, settings, todayRecord, nowMs, {
    ignoreLimits: true,
    buriedCardIds,
  });

  const picked: string[] = [];
  const pickedSet = new Set<string>();

  for (const id of extraQueue.orderedIds) {
    if (picked.length >= safeLimit) return picked;
    if (!pickedSet.has(id)) {
      picked.push(id);
      pickedSet.add(id);
    }
  }

  const remainingStudied: Array<{ card: Card; progress: CardProgress }> = [];
  const remainingUnseen: Card[] = [];

  for (const card of visibleCards) {
    if (pickedSet.has(card.id)) continue;
    if (buriedCardIds?.has(card.id)) continue;
    if (!matchesStudyScope(card, settings)) continue;

    const prog = progressMap[card.id];
    if (prog && isCardStudied(prog)) {
      remainingStudied.push({ card, progress: prog });
    } else {
      remainingUnseen.push(card);
    }
  }

  // Prioritize cards coming due soonest, then lowest ease factor (hardest), then most lapses
  remainingStudied.sort((a, b) => {
    const dueDiff = a.progress.dueAt - b.progress.dueAt;
    if (dueDiff !== 0) return dueDiff;
    const easeDiff = a.progress.easeFactor - b.progress.easeFactor;
    if (Math.abs(easeDiff) > 0.001) return easeDiff;
    return b.progress.lapses - a.progress.lapses;
  });

  for (const entry of remainingStudied) {
    if (picked.length >= safeLimit) return picked;
    picked.push(entry.card.id);
    pickedSet.add(entry.card.id);
  }

  for (const card of remainingUnseen) {
    if (picked.length >= safeLimit) return picked;
    picked.push(card.id);
    pickedSet.add(card.id);
  }

  return picked;
}
