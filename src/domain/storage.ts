import { DEFAULT_SETTINGS, getLocalDateKey } from './srs';
import type {
  BackupPayload,
  BuriedCardsMap,
  Card,
  CardNotesMap,
  CardOverride,
  CardOverridesMap,
  CardProgress,
  DailyStatsMap,
  KruccoSettings,
} from './types';

const KEYS = {
  settings: 'krucco_settings_v1',
  progress: 'krucco_progress_v1',
  dailyStats: 'krucco_daily_stats_v1',
  customCards: 'krucco_custom_cards_v1',
  hiddenCards: 'krucco_hidden_cards_v1',
  buriedCards: 'krucco_buried_cards_v1',
  cardNotes: 'krucco_card_notes_v1',
  gymQuestions: 'krucco_gym_questions_v1',
  cardOverrides: 'krucco_card_overrides_v1',
  lastBackupAt: 'krucco_last_backup_at_v1',
};

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota issues gracefully
  }
}

export function loadSettings(): KruccoSettings {
  const stored = safeRead<Partial<KruccoSettings>>(KEYS.settings, {});
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    learningStepsMinutes:
      Array.isArray(stored.learningStepsMinutes) && stored.learningStepsMinutes.length > 0
        ? stored.learningStepsMinutes
        : DEFAULT_SETTINGS.learningStepsMinutes,
    relearningStepsMinutes:
      Array.isArray(stored.relearningStepsMinutes) && stored.relearningStepsMinutes.length > 0
        ? stored.relearningStepsMinutes
        : DEFAULT_SETTINGS.relearningStepsMinutes,
    activeDisciplines:
      Array.isArray(stored.activeDisciplines) && stored.activeDisciplines.length > 0
        ? stored.activeDisciplines
        : DEFAULT_SETTINGS.activeDisciplines,
    activeLevels:
      Array.isArray(stored.activeLevels) && stored.activeLevels.length > 0
        ? stored.activeLevels
        : DEFAULT_SETTINGS.activeLevels,
    activeCategories: Array.isArray(stored.activeCategories)
      ? stored.activeCategories
      : DEFAULT_SETTINGS.activeCategories,
    onlyCommonMagWag:
      typeof stored.onlyCommonMagWag === 'boolean'
        ? stored.onlyCommonMagWag
        : DEFAULT_SETTINGS.onlyCommonMagWag,
    testCardLimit:
      typeof stored.testCardLimit === 'number' && Number.isFinite(stored.testCardLimit)
        ? Math.max(1, Math.min(200, Math.round(stored.testCardLimit)))
        : DEFAULT_SETTINGS.testCardLimit,
    enableSwipeGestures:
      typeof stored.enableSwipeGestures === 'boolean'
        ? stored.enableSwipeGestures
        : DEFAULT_SETTINGS.enableSwipeGestures,
    enableHaptics:
      typeof stored.enableHaptics === 'boolean'
        ? stored.enableHaptics
        : DEFAULT_SETTINGS.enableHaptics,
    enableSoundEffects:
      typeof stored.enableSoundEffects === 'boolean'
        ? stored.enableSoundEffects
        : DEFAULT_SETTINGS.enableSoundEffects,
    typeAnswerMode:
      typeof stored.typeAnswerMode === 'boolean'
        ? stored.typeAnswerMode
        : DEFAULT_SETTINGS.typeAnswerMode,
  };
}

export function saveSettings(settings: KruccoSettings): void {
  safeWrite(KEYS.settings, settings);
}

export function loadProgressMap(): Record<string, CardProgress> {
  return safeRead<Record<string, CardProgress>>(KEYS.progress, {});
}

export function saveProgressMap(progress: Record<string, CardProgress>): void {
  safeWrite(KEYS.progress, progress);
}

export function loadDailyStats(): DailyStatsMap {
  return safeRead<DailyStatsMap>(KEYS.dailyStats, {});
}

export function saveDailyStats(stats: DailyStatsMap): void {
  safeWrite(KEYS.dailyStats, stats);
}

export function loadCustomCards(): Card[] {
  const cards = safeRead<Card[]>(KEYS.customCards, []);
  return Array.isArray(cards) ? cards : [];
}

export function saveCustomCards(cards: Card[]): void {
  safeWrite(KEYS.customCards, cards);
}

export function loadHiddenCardIds(): string[] {
  const ids = safeRead<string[]>(KEYS.hiddenCards, []);
  return Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : [];
}

export function saveHiddenCardIds(ids: string[]): void {
  safeWrite(KEYS.hiddenCards, ids);
}

export function loadBuriedCards(todayKey: string = getLocalDateKey()): BuriedCardsMap {
  const raw = safeRead<BuriedCardsMap>(KEYS.buriedCards, {});
  if (!raw || typeof raw !== 'object') return {};
  const activeToday: BuriedCardsMap = {};
  for (const [cardId, buriedDate] of Object.entries(raw)) {
    if (typeof buriedDate === 'string' && buriedDate === todayKey) {
      activeToday[cardId] = buriedDate;
    }
  }
  return activeToday;
}

export function saveBuriedCards(buried: BuriedCardsMap): void {
  safeWrite(KEYS.buriedCards, buried);
}

export function loadCardNotes(): CardNotesMap {
  const raw = safeRead<CardNotesMap>(KEYS.cardNotes, {});
  if (!raw || typeof raw !== 'object') return {};
  const clean: CardNotesMap = {};
  for (const [cardId, note] of Object.entries(raw)) {
    if (typeof note === 'string' && note.trim().length > 0) {
      clean[cardId] = note;
    }
  }
  return clean;
}

export function saveCardNotes(notes: CardNotesMap): void {
  safeWrite(KEYS.cardNotes, notes);
}

export function loadGymQuestionCardIds(): string[] {
  const ids = safeRead<string[]>(KEYS.gymQuestions, []);
  return Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : [];
}

export function saveGymQuestionCardIds(ids: string[]): void {
  safeWrite(KEYS.gymQuestions, ids);
}

function sanitizeCardOverrides(raw: unknown): CardOverridesMap {
  if (!raw || typeof raw !== 'object') return {};
  const clean: CardOverridesMap = {};
  for (const [cardId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!value || typeof value !== 'object') continue;
    const rec = value as Record<string, unknown>;
    const ov: CardOverride = {};
    if (typeof rec.english === 'string' && rec.english.trim()) ov.english = rec.english.trim();
    if (typeof rec.german === 'string' && rec.german.trim()) ov.german = rec.german.trim();
    if (rec.discipline === 'MAG' || rec.discipline === 'WAG' || rec.discipline === 'Both') {
      ov.discipline = rec.discipline;
    }
    if (rec.level === 1 || rec.level === 2 || rec.level === 3 || rec.level === 4) {
      ov.level = rec.level;
    }
    if (typeof rec.category === 'string' && rec.category.trim()) ov.category = rec.category.trim();
    if (typeof rec.categoryNameEn === 'string' && rec.categoryNameEn.trim()) {
      ov.categoryNameEn = rec.categoryNameEn.trim();
    }
    if (typeof rec.categoryNameDe === 'string' && rec.categoryNameDe.trim()) {
      ov.categoryNameDe = rec.categoryNameDe.trim();
    }
    if (rec.abbrDe === null || typeof rec.abbrDe === 'string') ov.abbrDe = rec.abbrDe;
    if (rec.abbrEn === null || typeof rec.abbrEn === 'string') ov.abbrEn = rec.abbrEn;
    if (rec.usageDe === null || typeof rec.usageDe === 'string') ov.usageDe = rec.usageDe;
    if (rec.usageEn === null || typeof rec.usageEn === 'string') ov.usageEn = rec.usageEn;
    if (rec.explanation === null || typeof rec.explanation === 'string') ov.explanation = rec.explanation;
    if (Object.keys(ov).length > 0) {
      clean[cardId] = ov;
    }
  }
  return clean;
}

export function loadCardOverrides(): CardOverridesMap {
  return sanitizeCardOverrides(safeRead<unknown>(KEYS.cardOverrides, {}));
}

export function saveCardOverrides(overrides: CardOverridesMap): void {
  safeWrite(KEYS.cardOverrides, overrides);
}

export function loadLastBackupAt(): string | null {
  try {
    const raw = localStorage.getItem(KEYS.lastBackupAt);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return typeof parsed === 'string' && parsed.trim().length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function saveLastBackupAt(isoTimestamp: string): void {
  safeWrite(KEYS.lastBackupAt, isoTimestamp);
}

export function createBackupPayload(
  settings: KruccoSettings,
  progress: Record<string, CardProgress>,
  dailyStats: DailyStatsMap,
  customCards: Card[],
  hiddenCardIds: string[] = [],
  cardNotes: CardNotesMap = {},
  gymQuestionCardIds: string[] = [],
  cardOverrides: CardOverridesMap = {}
): BackupPayload {
  return {
    version: 1,
    app: 'Krucco',
    exportedAt: new Date().toISOString(),
    settings,
    progress,
    dailyStats,
    customCards,
    hiddenCardIds,
    cardNotes,
    gymQuestionCardIds,
    cardOverrides,
  };
}

export function parseBackupPayload(rawText: string): {
  payload: BackupPayload | null;
  error: string | null;
} {
  try {
    const data = JSON.parse(rawText);
    if (!data || typeof data !== 'object' || data.app !== 'Krucco' || data.version !== 1) {
      return {
        payload: null,
        error: 'This file is not a valid Krucco backup (.json).',
      };
    }
    const parsedNotes: CardNotesMap = {};
    if (data.cardNotes && typeof data.cardNotes === 'object') {
      for (const [k, v] of Object.entries(data.cardNotes)) {
        if (typeof v === 'string' && v.trim().length > 0) {
          parsedNotes[k] = v;
        }
      }
    }
    return {
      payload: {
        version: 1,
        app: 'Krucco',
        exportedAt: String(data.exportedAt || new Date().toISOString()),
        settings: { ...DEFAULT_SETTINGS, ...(data.settings || {}) },
        progress: data.progress && typeof data.progress === 'object' ? data.progress : {},
        dailyStats: data.dailyStats && typeof data.dailyStats === 'object' ? data.dailyStats : {},
        customCards: Array.isArray(data.customCards) ? data.customCards : [],
        hiddenCardIds: Array.isArray(data.hiddenCardIds)
          ? data.hiddenCardIds.filter((id: unknown) => typeof id === 'string')
          : [],
        cardNotes: parsedNotes,
        gymQuestionCardIds: Array.isArray(data.gymQuestionCardIds)
          ? data.gymQuestionCardIds.filter((id: unknown) => typeof id === 'string')
          : [],
        cardOverrides: sanitizeCardOverrides(data.cardOverrides),
      },
      error: null,
    };
  } catch {
    return { payload: null, error: 'Could not read backup file. Make sure it is valid JSON.' };
  }
}
