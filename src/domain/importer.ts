import { INBOX_CATEGORY_ID } from './types';
import type {
  Card,
  CardOverridesMap,
  CardRegion,
  CategoryMeta,
  Discipline,
  LevelMeta,
  LevelNumber,
} from './types';

export function isInboxCard(card: Card): boolean {
  return card.category === INBOX_CATEGORY_ID;
}

interface RawFigTerm {
  id?: string;
  type?: string;
  level?: number;
  category?: string;
  region?: string | null;
  german?: string;
  english?: string;
  abbr_de?: string | null;
  abbr_en?: string | null;
  usage_de?: string | null;
  usage_en?: string | null;
  explanation?: string | null;
  discipline?: string;
  notes?: string;
}

interface RawFigDataset {
  discipline?: string;
  levels?: Array<{
    level: number;
    id: string;
    name: string;
    description: string;
  }>;
  categories?: Array<{
    id: string;
    name_en: string;
    name_de: string;
  }>;
  terms?: RawFigTerm[];
}

export function normalizeDiscipline(value: unknown, fallback: Discipline = 'Both'): Discipline {
  if (typeof value !== 'string') return fallback;
  const upper = value.trim().toUpperCase();
  if (upper === 'MAG') return 'MAG';
  if (upper === 'WAG') return 'WAG';
  if (upper === 'BOTH' || upper === 'ALL' || upper === 'MAG/WAG') return 'Both';
  return fallback;
}

export function normalizeLevel(value: unknown): LevelNumber {
  const num = Number(value);
  if (num === 1 || num === 2 || num === 3 || num === 4) return num;
  return 1;
}

function humanizeCategoryId(id: string): string {
  return id
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (m) => m.toUpperCase());
}

export function normalizeFigDataset(
  raw: unknown,
  fallbackDiscipline: Discipline = 'Both'
): { cards: Card[]; levels: LevelMeta[]; categories: CategoryMeta[] } {
  if (!raw || typeof raw !== 'object') {
    return { cards: [], levels: [], categories: [] };
  }

  const ds = raw as RawFigDataset;
  const datasetDiscipline = normalizeDiscipline(ds.discipline, fallbackDiscipline);

  const catLookup = new Map<string, { nameEn: string; nameDe: string }>();
  const categories: CategoryMeta[] = [];

  if (Array.isArray(ds.categories)) {
    for (const c of ds.categories) {
      if (!c || typeof c.id !== 'string') continue;
      const nameEn = c.name_en || humanizeCategoryId(c.id);
      const nameDe = c.name_de || nameEn;
      catLookup.set(c.id, { nameEn, nameDe });
      categories.push({
        id: c.id,
        nameEn,
        nameDe,
        disciplines: [datasetDiscipline],
      });
    }
  }

  const levels: LevelMeta[] = Array.isArray(ds.levels)
    ? ds.levels.map((l) => ({
        level: normalizeLevel(l.level),
        id: l.id || `level_${l.level}`,
        name: l.name || `Level ${l.level}`,
        description: l.description || '',
      }))
    : [];

  const cards: Card[] = [];
  if (Array.isArray(ds.terms)) {
    ds.terms.forEach((t, idx) => {
      if (!t || typeof t.english !== 'string' || typeof t.german !== 'string') return;
      const english = t.english.trim();
      const german = t.german.trim();
      if (!english || !german) return;

      const catId = (t.category || 'general_equipment').trim();
      const catInfo = catLookup.get(catId) || {
        nameEn: humanizeCategoryId(catId),
        nameDe: humanizeCategoryId(catId),
      };
      const discipline = t.discipline
        ? normalizeDiscipline(t.discipline, datasetDiscipline)
        : datasetDiscipline;

      const rawRegion = typeof t.region === 'string' ? t.region.trim().toUpperCase() : '';
      const region: CardRegion | null =
        rawRegion === 'DACH' || rawRegion === 'DE' || rawRegion === 'CH' || rawRegion === 'AT'
          ? rawRegion
          : null;

      cards.push({
        id: (t.id && String(t.id).trim()) || `${discipline.toLowerCase()}-${idx + 1}`,
        discipline,
        level: normalizeLevel(t.level),
        category: catId,
        categoryNameEn: catInfo.nameEn,
        categoryNameDe: catInfo.nameDe,
        english,
        german,
        abbrDe: t.abbr_de ? String(t.abbr_de).trim() : null,
        abbrEn: t.abbr_en ? String(t.abbr_en).trim() : null,
        kind: t.type === 'sentence' ? 'sentence' : 'term',
        region,
        usageDe: t.usage_de ? String(t.usage_de).trim() : null,
        usageEn: t.usage_en ? String(t.usage_en).trim() : null,
        explanation: t.explanation ? String(t.explanation).trim() : null,
        notes: t.notes ? String(t.notes).trim() : undefined,
      });
    });
  }

  return { cards, levels, categories };
}

/**
 * RFC-4180 compliant CSV parser handling quoted commas, escaped quotes, and CRLF.
 */
export function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  const clean = text.replace(/^\uFEFF/, '');

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',' || ch === ';') {
        row.push(field.trim());
        field = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(field.trim());
        if (row.some((cell) => cell.length > 0)) rows.push(row);
        row = [];
        field = '';
        i += 1;
      } else if (ch === '\n' || ch === '\r') {
        row.push(field.trim());
        if (row.some((cell) => cell.length > 0)) rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell.length > 0)) rows.push(row);
  }

  return rows;
}

export interface ParsedImportResult {
  cards: Card[];
  warnings: string[];
  error: string | null;
}

export function parseImportedFile(
  content: string,
  filename: string,
  defaultDiscipline: Discipline = 'Both'
): ParsedImportResult {
  const trimmed = content.trim();
  if (!trimmed) {
    return { cards: [], warnings: [], error: 'The selected file is empty.' };
  }

  const lower = filename.toLowerCase();
  const looksJson = lower.endsWith('.json') || trimmed.startsWith('{') || trimmed.startsWith('[');

  if (looksJson) {
    try {
      const parsed = JSON.parse(trimmed);
      // 1. Official FIG schema: { discipline, categories, terms: [...] }
      if (parsed && !Array.isArray(parsed) && Array.isArray(parsed.terms)) {
        const normalized = normalizeFigDataset(parsed, defaultDiscipline);
        if (normalized.cards.length === 0) {
          return { cards: [], warnings: [], error: 'JSON file contains no valid term entries.' };
        }
        return {
          cards: normalized.cards.map((c) => ({ ...c, isCustom: true })),
          warnings: [],
          error: null,
        };
      }

      // 2. Flat JSON array of terms
      if (Array.isArray(parsed)) {
        const cards: Card[] = [];
        const warnings: string[] = [];
        parsed.forEach((item, idx) => {
          if (!item || typeof item !== 'object') return;
          const rec = item as Record<string, unknown>;
          const english = String(rec.english ?? rec.en ?? rec.front ?? '').trim();
          const german = String(rec.german ?? rec.de ?? rec.back ?? '').trim();
          if (!english || !german) {
            warnings.push(`Row ${idx + 1} skipped: missing English or German text.`);
            return;
          }
          const category = String(rec.category ?? 'custom').trim() || 'custom';
          const disc = normalizeDiscipline(rec.discipline, defaultDiscipline);
          cards.push({
            id: String(rec.id ?? `custom-${Date.now()}-${idx}`),
            discipline: disc,
            level: normalizeLevel(rec.level ?? 1),
            category,
            categoryNameEn: String(rec.categoryNameEn ?? rec.category_en ?? humanizeCategoryId(category)),
            categoryNameDe: String(rec.categoryNameDe ?? rec.category_de ?? humanizeCategoryId(category)),
            english,
            german,
            abbrDe: rec.abbr_de || rec.abbrDe ? String(rec.abbr_de ?? rec.abbrDe).trim() : null,
            abbrEn: rec.abbr_en || rec.abbrEn ? String(rec.abbr_en ?? rec.abbrEn).trim() : null,
            notes: rec.notes ? String(rec.notes).trim() : undefined,
            isCustom: true,
          });
        });

        if (cards.length === 0) {
          return {
            cards: [],
            warnings,
            error: 'No valid cards found. Expected "english" and "german" fields.',
          };
        }
        return { cards, warnings, error: null };
      }

      return {
        cards: [],
        warnings: [],
        error: 'Unrecognized JSON structure. Use FIG JSON ({ terms: [...] }) or an array of cards.',
      };
    } catch {
      return { cards: [], warnings: [], error: 'Could not parse JSON file. Check syntax.' };
    }
  }

  // CSV parsing
  const rows = parseCsvRows(trimmed);
  if (rows.length < 2) {
    return {
      cards: [],
      warnings: [],
      error: 'CSV needs a header row (e.g. english,german,discipline,level,category) and at least one term row.',
    };
  }

  const headers = rows[0].map((h) => h.toLowerCase().replace(/[^a-z0-9_]/g, ''));
  const col = (aliases: string[]) => headers.findIndex((h) => aliases.includes(h));

  const enIdx = col(['english', 'en', 'front', 'prompt', 'term_en']);
  const deIdx = col(['german', 'de', 'back', 'answer', 'term_de']);
  if (enIdx === -1 || deIdx === -1) {
    return {
      cards: [],
      warnings: [],
      error: 'CSV must include "english" and "german" column headers.',
    };
  }

  const idIdx = col(['id']);
  const discIdx = col(['discipline', 'disc', 'track']);
  const levelIdx = col(['level', 'lvl', 'difficulty']);
  const catIdx = col(['category', 'apparatus', 'topic']);
  const abbrDeIdx = col(['abbr_de', 'abbrde', 'short_de']);
  const abbrEnIdx = col(['abbr_en', 'abbren', 'short_en']);
  const notesIdx = col(['notes', 'note', 'comment']);

  const cards: Card[] = [];
  const warnings: string[] = [];

  for (let r = 1; r < rows.length; r++) {
    const cells = rows[r];
    const english = (cells[enIdx] || '').trim();
    const german = (cells[deIdx] || '').trim();
    if (!english || !german) {
      warnings.push(`Line ${r + 1} skipped: empty English or German value.`);
      continue;
    }
    const category = (catIdx >= 0 && cells[catIdx] ? cells[catIdx].trim() : 'custom').toLowerCase().replace(/\s+/g, '_');
    const categoryLabel = catIdx >= 0 && cells[catIdx] ? cells[catIdx].trim() : 'Custom Deck';
    const disc = discIdx >= 0 ? normalizeDiscipline(cells[discIdx], defaultDiscipline) : defaultDiscipline;
    const id =
      idIdx >= 0 && cells[idIdx]
        ? cells[idIdx].trim()
        : `csv-${disc.toLowerCase()}-${r}-${english.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10)}`;

    cards.push({
      id,
      discipline: disc,
      level: levelIdx >= 0 ? normalizeLevel(cells[levelIdx]) : 1,
      category,
      categoryNameEn: humanizeCategoryId(categoryLabel),
      categoryNameDe: humanizeCategoryId(categoryLabel),
      english,
      german,
      abbrDe: abbrDeIdx >= 0 && cells[abbrDeIdx] ? cells[abbrDeIdx].trim() : null,
      abbrEn: abbrEnIdx >= 0 && cells[abbrEnIdx] ? cells[abbrEnIdx].trim() : null,
      notes: notesIdx >= 0 && cells[notesIdx] ? cells[notesIdx].trim() : undefined,
      isCustom: true,
    });
  }

  if (cards.length === 0) {
    return { cards: [], warnings, error: 'No valid rows found in CSV file.' };
  }

  return { cards, warnings, error: null };
}

export function mergeCards(
  existing: Card[],
  incoming: Card[]
): { merged: Card[]; addedCount: number; updatedCount: number; skippedCount: number } {
  const byId = new Map<string, number>();
  const byPair = new Map<string, number>();
  const merged = [...existing];

  const pairKey = (c: Card) =>
    `${c.discipline}|${c.english.toLowerCase().trim()}|${c.german.toLowerCase().trim()}`;

  merged.forEach((c, idx) => {
    byId.set(c.id, idx);
    byPair.set(pairKey(c), idx);
  });

  let addedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;

  for (const card of incoming) {
    const existingById = byId.get(card.id);
    if (existingById !== undefined) {
      const prev = merged[existingById];
      if (
        prev.english === card.english &&
        prev.german === card.german &&
        prev.category === card.category &&
        prev.level === card.level
      ) {
        skippedCount += 1;
      } else {
        merged[existingById] = { ...prev, ...card };
        updatedCount += 1;
      }
      continue;
    }

    const existingByPair = byPair.get(pairKey(card));
    if (existingByPair !== undefined) {
      skippedCount += 1;
      continue;
    }

    const nextIdx = merged.length;
    merged.push(card);
    byId.set(card.id, nextIdx);
    byPair.set(pairKey(card), nextIdx);
    addedCount += 1;
  }

  return { merged, addedCount, updatedCount, skippedCount };
}

export function buildUnifiedCategories(cards: Card[]): CategoryMeta[] {
  const map = new Map<string, CategoryMeta>();
  for (const card of cards) {
    const existing = map.get(card.category);
    if (!existing) {
      map.set(card.category, {
        id: card.category,
        nameEn: card.categoryNameEn,
        nameDe: card.categoryNameDe,
        disciplines: [card.discipline],
      });
    } else if (!existing.disciplines.includes(card.discipline)) {
      existing.disciplines.push(card.discipline);
    }
  }
  return Array.from(map.values());
}

/**
 * Applies user-saved overrides on top of bundled or custom cards without mutating originals.
 */
export function applyCardOverrides(cards: Card[], overrides: CardOverridesMap): Card[] {
  const keys = Object.keys(overrides);
  if (keys.length === 0) return cards;
  return cards.map((card) => {
    const ov = overrides[card.id];
    if (!ov) return card;
    const english = typeof ov.english === 'string' && ov.english.trim() ? ov.english.trim() : card.english;
    const german = typeof ov.german === 'string' && ov.german.trim() ? ov.german.trim() : card.german;
    const category =
      typeof ov.category === 'string' && ov.category.trim() ? ov.category.trim() : card.category;
    const categoryNameEn =
      typeof ov.categoryNameEn === 'string' && ov.categoryNameEn.trim()
        ? ov.categoryNameEn.trim()
        : category !== card.category
          ? humanizeCategoryId(category)
          : card.categoryNameEn;
    const categoryNameDe =
      typeof ov.categoryNameDe === 'string' && ov.categoryNameDe.trim()
        ? ov.categoryNameDe.trim()
        : category !== card.category
          ? categoryNameEn
          : card.categoryNameDe;
    return {
      ...card,
      english,
      german,
      discipline: ov.discipline ? normalizeDiscipline(ov.discipline, card.discipline) : card.discipline,
      level: ov.level !== undefined ? normalizeLevel(ov.level) : card.level,
      category,
      categoryNameEn,
      categoryNameDe,
      abbrDe: ov.abbrDe !== undefined ? (ov.abbrDe ? ov.abbrDe.trim() : null) : card.abbrDe,
      abbrEn: ov.abbrEn !== undefined ? (ov.abbrEn ? ov.abbrEn.trim() : null) : card.abbrEn,
      usageDe: ov.usageDe !== undefined ? (ov.usageDe ? ov.usageDe.trim() : null) : card.usageDe,
      usageEn: ov.usageEn !== undefined ? (ov.usageEn ? ov.usageEn.trim() : null) : card.usageEn,
      explanation:
        ov.explanation !== undefined ? (ov.explanation ? ov.explanation.trim() : null) : card.explanation,
    };
  });
}
