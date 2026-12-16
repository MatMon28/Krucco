export type Discipline = 'MAG' | 'WAG' | 'Both';
export type LevelNumber = 1 | 2 | 3 | 4;

export interface LevelMeta {
  level: LevelNumber;
  id: string;
  name: string;
  description: string;
}

export interface CategoryMeta {
  id: string;
  nameEn: string;
  nameDe: string;
  disciplines: Discipline[];
}

export type CardKind = 'term' | 'sentence';
export type CardRegion = 'DACH' | 'DE' | 'CH' | 'AT';

export const INBOX_CATEGORY_ID = '__inbox__';
export const INBOX_CATEGORY_NAME = 'Inbox';

export interface Card {
  id: string;
  discipline: Discipline;
  level: LevelNumber;
  category: string;
  categoryNameEn: string;
  categoryNameDe: string;
  english: string;
  german: string;
  abbrDe: string | null;
  abbrEn: string | null;
  kind?: CardKind;
  region?: CardRegion | null;
  usageDe?: string | null;
  usageEn?: string | null;
  explanation?: string | null;
  notes?: string;
  isCustom?: boolean;
}

export type CardState = 'new' | 'learning' | 'review' | 'relearning';
export type Rating = 'again' | 'hard' | 'good' | 'easy';

export interface CardProgress {
  cardId: string;
  state: CardState;
  stepIndex: number;
  reps: number;
  easeFactor: number;
  intervalDays: number;
  dueAt: number;
  lapses: number;
  lastReviewedAt: number | null;
}

export interface RatingCounts {
  again: number;
  hard: number;
  good: number;
  easy: number;
}

export interface DayRecord {
  reviewed: number;
  newLearned: number;
  passed: number;
  /** Review-state cards answered today (optional; isolates dailyReviewLimit from learning reps) */
  reviewCardsDone?: number;
  /** Distinct card IDs studied on this local date (optional for backward compatibility) */
  studiedCardIds?: string[];
  /** Per-button press counts for this local date (optional for backward compatibility) */
  ratings?: RatingCounts;
}

export type DailyStatsMap = Record<string, DayRecord>;

export type ColorMode = 'light' | 'dark' | 'system';
export type AccentPreset = 'rose' | 'coral' | 'crimson' | 'cobalt';
export type FontSizePreset = 'compact' | 'standard' | 'large';
export type NewCardOrder = 'level' | 'category' | 'random';
export type StudyDirection = 'en-de' | 'de-en' | 'mixed';
export type BuriedCardsMap = Record<string, string>;
export type CardNotesMap = Record<string, string>;

export interface CardOverride {
  english?: string;
  german?: string;
  discipline?: Discipline;
  level?: LevelNumber;
  category?: string;
  categoryNameEn?: string;
  categoryNameDe?: string;
  abbrDe?: string | null;
  abbrEn?: string | null;
  usageDe?: string | null;
  usageEn?: string | null;
  explanation?: string | null;
}

export type CardOverridesMap = Record<string, CardOverride>;

export interface KruccoSettings {
  // Appearance
  colorMode: ColorMode;
  accent: AccentPreset;
  fontSize: FontSizePreset;

  // Anki SM-2 Timesteps & Scaling
  learningStepsMinutes: number[];
  relearningStepsMinutes: number[];
  graduatingIntervalDays: number;
  easyIntervalDays: number;
  startingEase: number;
  hardIntervalMultiplier: number;
  easyBonus: number;
  intervalModifier: number;
  lapseNewInterval: number;
  maxIntervalDays: number;

  // Scope & Daily Limits
  dailyGoal: number;
  dailyNewLimit: number;
  dailyReviewLimit: number;
  testCardLimit: number;
  activeDisciplines: Discipline[];
  /** When true, MAG/WAG cards are restricted to terms common to both MAG and WAG */
  onlyCommonMagWag: boolean;
  activeLevels: LevelNumber[];
  /** Empty array means all categories are included */
  activeCategories: string[];
  newCardOrder: NewCardOrder;
  direction: StudyDirection;

  // Card Display & Audio
  showCategoryKicker: boolean;
  showAbbreviations: boolean;
  showExamples: boolean;
  showButtonIntervals: boolean;
  showRemainingCount: boolean;
  autoPlayAudio: boolean;
  speechRate: number;
  enableSwipeGestures: boolean;
  enableHaptics: boolean;
  enableSoundEffects: boolean;
  typeAnswerMode: boolean;
}

export interface BackupPayload {
  version: 1;
  app: 'Krucco';
  exportedAt: string;
  settings: KruccoSettings;
  progress: Record<string, CardProgress>;
  dailyStats: DailyStatsMap;
  customCards: Card[];
  hiddenCardIds?: string[];
  cardNotes?: CardNotesMap;
  gymQuestionCardIds?: string[];
  cardOverrides?: CardOverridesMap;
}

export type AppTab = 'learn' | 'categories' | 'progress' | 'settings';

export type SessionMode = 'srs' | 'filtered-srs' | 'category-test';

export interface ActiveSessionConfig {
  mode: SessionMode;
  title: string;
  cardIds: string[];
}
