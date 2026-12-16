import type { Card } from './types';

/**
 * Normalizes German & English text for diacritic-tolerant, case-insensitive search.
 * Maps German umlauts and ß to ASCII equivalents so keyboards without ä/ö/ü/ß
 * match both "ueberschlag" and "uberschlag" against "Überschlag".
 */
export function normalizeSearchBase(input: string): string {
  return input
    .toLowerCase()
    .replace(/ä/g, 'a')
    .replace(/ö/g, 'o')
    .replace(/ü/g, 'u')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * Normalizes German digraph spellings (ae/oe/ue -> a/o/u) in addition to umlauts,
 * so both "ueberschlag" and "uberschlag" normalize identically to "uberschlag".
 */
export function normalizeGermanFolded(input: string): string {
  return normalizeSearchBase(input)
    .replace(/ae/g, 'a')
    .replace(/oe/g, 'o')
    .replace(/ue/g, 'u');
}

const GERMAN_ARTICLE_RE = /^(der|die|das|den|dem|des|ein|eine|einen|einem|einer)\s+/i;

/**
 * Strips leading German articles for duplicate term comparison.
 */
export function stripGermanArticle(input: string): string {
  return normalizeGermanFolded(input).replace(GERMAN_ARTICLE_RE, '').trim();
}

/**
 * Returns true if all whitespace-separated query tokens match anywhere in the card's
 * German/English text, category, abbreviations, usage examples, region, or notes.
 */
export function matchesCardSearch(card: Card, rawQuery: string): boolean {
  const trimmed = rawQuery.trim();
  if (!trimmed) return true;

  const haystackBase = normalizeSearchBase(
    [
      card.german,
      card.english,
      card.categoryNameEn,
      card.categoryNameDe,
      card.abbrDe ?? '',
      card.abbrEn ?? '',
      card.usageDe ?? '',
      card.usageEn ?? '',
      card.explanation ?? '',
      card.notes ?? '',
      card.region ?? '',
    ].join(' ')
  );
  const haystackFolded = normalizeGermanFolded(haystackBase);

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  return tokens.every((token) => {
    const baseToken = normalizeSearchBase(token);
    if (!baseToken) return true;
    const foldedToken = normalizeGermanFolded(token);
    return haystackBase.includes(baseToken) || haystackFolded.includes(foldedToken);
  });
}

/**
 * Finds existing cards in the deck that closely match the German or English text
 * currently being typed in Quick Add (helping avoid accidental duplicate cards).
 */
export function findSimilarCards(
  cards: Card[],
  germanInput: string,
  englishInput: string,
  limit = 3
): Card[] {
  const cleanDe = stripGermanArticle(germanInput);
  const cleanEn = normalizeGermanFolded(englishInput);
  const hasDe = cleanDe.length >= 3;
  const hasEn = cleanEn.length >= 3;
  if (!hasDe && !hasEn) return [];

  const scored: Array<{ card: Card; score: number }> = [];

  for (const card of cards) {
    const cardDe = stripGermanArticle(card.german);
    const cardEn = normalizeGermanFolded(card.english);
    let score = 0;

    if (hasDe) {
      if (cardDe === cleanDe) {
        score += 100;
      } else if (cardDe.startsWith(cleanDe) || cleanDe.startsWith(cardDe)) {
        if (Math.min(cardDe.length, cleanDe.length) >= 4) score += 60;
      } else if (cleanDe.length >= 4 && cardDe.includes(cleanDe)) {
        score += 40;
      }
    }

    if (hasEn) {
      if (cardEn === cleanEn) {
        score += 90;
      } else if (
        cleanEn.length >= 4 &&
        (cardEn.startsWith(cleanEn) || cardEn.includes(cleanEn))
      ) {
        score += 35;
      }
    }

    if (score >= 40) {
      scored.push({ card, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.card.german.length - b.card.german.length);
  return scored.slice(0, limit).map((item) => item.card);
}

/**
 * Formats an elapsed study session duration cleanly for the summary screen.
 */
export function formatSessionDuration(durationMs: number): string {
  const totalSeconds = Math.max(1, Math.round(durationMs / 1000));
  if (totalSeconds < 60) {
    return `${totalSeconds}s`;
  }
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes < 60) {
    return seconds > 0 ? `${minutes}m ${seconds}s` : `${minutes}m`;
  }
  const hours = Math.floor(minutes / 60);
  const remMinutes = minutes % 60;
  return remMinutes > 0 ? `${hours}h ${remMinutes}m` : `${hours}h`;
}
