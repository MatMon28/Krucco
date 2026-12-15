import { DEFAULT_SETTINGS } from './srs';
import type { BackupPayload, Card, CardProgress, DailyStatsMap, KruccoSettings } from './types';

const KEYS = {
  settings: 'krucco_settings_v1',
  progress: 'krucco_progress_v1',
  dailyStats: 'krucco_daily_stats_v1',
  customCards: 'krucco_custom_cards_v1',
  hiddenCards: 'krucco_hidden_cards_v1',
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

export function createBackupPayload(
  settings: KruccoSettings,
  progress: Record<string, CardProgress>,
  dailyStats: DailyStatsMap,
  customCards: Card[],
  hiddenCardIds: string[] = []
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
      },
      error: null,
    };
  } catch {
    return { payload: null, error: 'Could not read backup file. Make sure it is valid JSON.' };
  }
}
