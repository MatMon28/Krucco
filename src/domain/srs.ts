import { matchesStudyScope } from './commonTerms';
import type {
  Card,
  CardProgress,
  CardState,
  DailyStatsMap,
  DayRecord,
  KruccoSettings,
  Rating,
  StudyDirection,
} from './types';

export const MINUTE_MS = 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

export const DEFAULT_SETTINGS: KruccoSettings = {
  colorMode: 'light',
  accent: 'rose',
  fontSize: 'standard',

  learningStepsMinutes: [1, 10],
  relearningStepsMinutes: [10],
  graduatingIntervalDays: 1,
  easyIntervalDays: 4,
  startingEase: 2.5,
  hardIntervalMultiplier: 1.2,
  easyBonus: 1.3,
  intervalModifier: 1.0,
  lapseNewInterval: 0,
  maxIntervalDays: 365,

  dailyGoal: 20,
  dailyNewLimit: 15,
  dailyReviewLimit: 200,
  testCardLimit: 20,
  activeDisciplines: ['MAG', 'WAG', 'Both'],
  onlyCommonMagWag: false,
  activeLevels: [1, 2, 3, 4],
  activeCategories: [],
  newCardOrder: 'level',
  direction: 'en-de',

  showCategoryKicker: true,
  showAbbreviations: true,
  showExamples: true,
  showButtonIntervals: true,
  showRemainingCount: true,
  autoPlayAudio: false,
  speechRate: 0.9,
  enableSwipeGestures: true,
  enableHaptics: true,
  enableSoundEffects: false,
  typeAnswerMode: false,
};

export interface SrsPreset {
  id: 'default' | 'intensive' | 'relaxed';
  name: string;
  description: string;
  patch: Partial<KruccoSettings>;
}

export const SRS_PRESETS: SrsPreset[] = [
  {
    id: 'default',
    name: 'Anki Default',
    description: '1m, 10m steps · 1d grad · 250% ease',
    patch: {
      learningStepsMinutes: [1, 10],
      relearningStepsMinutes: [10],
      graduatingIntervalDays: 1,
      easyIntervalDays: 4,
      startingEase: 2.5,
      hardIntervalMultiplier: 1.2,
      easyBonus: 1.3,
      intervalModifier: 1.0,
      lapseNewInterval: 0,
      maxIntervalDays: 365,
    },
  },
  {
    id: 'intensive',
    name: 'Intensive',
    description: '1m, 5m, 15m steps · tighter spacing (85%)',
    patch: {
      learningStepsMinutes: [1, 5, 15],
      relearningStepsMinutes: [5, 15],
      graduatingIntervalDays: 1,
      easyIntervalDays: 3,
      startingEase: 2.3,
      hardIntervalMultiplier: 1.15,
      easyBonus: 1.25,
      intervalModifier: 0.85,
      lapseNewInterval: 0,
      maxIntervalDays: 180,
    },
  },
  {
    id: 'relaxed',
    name: 'Relaxed',
    description: '5m, 20m steps · 2d grad · wider spacing (115%)',
    patch: {
      learningStepsMinutes: [5, 20],
      relearningStepsMinutes: [15],
      graduatingIntervalDays: 2,
      easyIntervalDays: 5,
      startingEase: 2.6,
      hardIntervalMultiplier: 1.25,
      easyBonus: 1.35,
      intervalModifier: 1.15,
      lapseNewInterval: 0.2,
      maxIntervalDays: 365,
    },
  },
];

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clampDays(days: number, maxDays: number): number {
  return Math.max(1, Math.min(Math.max(1, Math.round(maxDays)), Math.round(days)));
}

/**
 * Parses a comma or space separated Anki step string such as "1m, 10m, 1d"
 * into an array of positive minutes.
 */
export function parseStepsString(input: string): { steps: number[]; error: string | null } {
  const trimmed = input.trim();
  if (!trimmed) {
    return { steps: [], error: 'Enter at least one step (e.g. 1m, 10m).' };
  }

  const tokens = trimmed.split(/[\s,]+/).filter(Boolean);
  const steps: number[] = [];

  for (const token of tokens) {
    const match = /^(\d+(?:\.\d+)?)([mhd]?)$/i.exec(token);
    if (!match) {
      return {
        steps: [],
        error: `Invalid step "${token}". Use formats like 1m, 10m, 2h, or 1d.`,
      };
    }
    const value = Number(match[1]);
    const unit = (match[2] || 'm').toLowerCase();
    if (!Number.isFinite(value) || value <= 0) {
      return { steps: [], error: `Step "${token}" must be greater than zero.` };
    }
    let minutes = value;
    if (unit === 'h') minutes = value * 60;
    else if (unit === 'd') minutes = value * 1440;

    if (minutes > 30 * 1440) {
      return { steps: [], error: `Step "${token}" exceeds the 30-day step limit.` };
    }
    steps.push(Math.max(1, Math.round(minutes)));
  }

  if (steps.length > 8) {
    return { steps: [], error: 'Use at most 8 learning steps.' };
  }

  return { steps, error: null };
}

export function formatStepsString(stepsMinutes: number[]): string {
  return stepsMinutes
    .map((m) => {
      if (m >= 1440 && m % 1440 === 0) return `${m / 1440}d`;
      if (m >= 60 && m % 60 === 0) return `${m / 60}h`;
      return `${m}m`;
    })
    .join(', ');
}

export function formatIntervalMinutes(minutes: number): string {
  if (minutes < 1) return '<1m';
  if (minutes < 60) return `${Math.round(minutes)}m`;
  const hours = minutes / 60;
  if (hours < 24) {
    const rounded = Math.round(hours * 10) / 10;
    return `${rounded}h`;
  }
  const days = minutes / 1440;
  if (days < 30) {
    return `${Math.max(1, Math.round(days))}d`;
  }
  if (days < 365) {
    const months = Math.round((days / 30) * 10) / 10;
    return `${months}mo`;
  }
  const years = Math.round((days / 365) * 10) / 10;
  return `${years}y`;
}

export function createInitialProgress(cardId: string, settings: KruccoSettings): CardProgress {
  return {
    cardId,
    state: 'new',
    stepIndex: 0,
    reps: 0,
    easeFactor: Math.max(1.3, settings.startingEase),
    intervalDays: 0,
    dueAt: 0,
    lapses: 0,
    lastReviewedAt: null,
  };
}

/** Returns local midnight (00:00:00.000) for the calendar day of `timestampMs`. */
export function getLocalDayStartMs(timestampMs: number): number {
  const d = new Date(timestampMs);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).getTime();
}

/**
 * Returns local midnight (00:00:00.000) `days` local calendar days after `timestampMs`.
 * Uses local calendar arithmetic so Daylight Saving Time transitions never shift 00:00.
 */
export function addLocalCalendarDaysStartMs(timestampMs: number, days: number): number {
  const d = new Date(timestampMs);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, 0, 0, 0, 0).getTime();
}

/**
 * Returns whole local calendar days elapsed from `fromMs` to `toMs` (DST-safe).
 * E.g. 23:50 on Dec 16 -> 00:05 on Dec 17 returns 1.
 */
export function diffLocalCalendarDays(fromMs: number, toMs: number): number {
  const a = new Date(fromMs);
  const b = new Date(toMs);
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / DAY_MS);
}

/**
 * Schedules a learning/relearning step: intraday steps (< 1d) use exact timestamps,
 * while interday steps (>= 1d) align to local 00:00 of the target calendar day (like Anki).
 */
function computeStepDueAt(nowMs: number, minutes: number): number {
  if (minutes >= 1440) {
    return addLocalCalendarDaysStartMs(nowMs, Math.max(1, Math.round(minutes / 1440)));
  }
  return nowMs + minutes * MINUTE_MS;
}

/**
 * Canonical Anki due check for a card at `nowMs`:
 * - New cards are always ready.
 * - Review cards become due at 00:00 of their scheduled local day (and also capture any
 *   legacy persisted timestamps falling earlier today).
 * - Intraday learning/relearning cards honor Anki's learn-ahead window (default 20m)
 *   without prematurely pulling interday steps scheduled for a future 00:00.
 */
export function isCardDueForStudy(
  progress: CardProgress | undefined,
  nowMs: number,
  learnAheadMinutes: number = 20
): boolean {
  if (!progress || progress.state === 'new') return true;
  const startOfTomorrowMs = addLocalCalendarDaysStartMs(nowMs, 1);
  if (progress.state === 'review') {
    return progress.dueAt < startOfTomorrowMs;
  }
  const isFutureDayMidnight =
    progress.dueAt >= startOfTomorrowMs && progress.dueAt === getLocalDayStartMs(progress.dueAt);
  if (isFutureDayMidnight) return false;
  return progress.dueAt <= nowMs + Math.max(0, learnAheadMinutes) * MINUTE_MS;
}

export interface ScheduleResult {
  next: CardProgress;
  intervalMinutes: number;
  label: string;
}

/**
 * Authentic progressive Anki SM-2 scheduler supporting custom learning steps,
 * relearning steps, graduating/easy intervals, ease adjustments, and max interval caps.
 */
export function scheduleCard(
  current: CardProgress,
  rating: Rating,
  settings: KruccoSettings,
  nowMs: number
): ScheduleResult {
  const learnSteps =
    settings.learningStepsMinutes.length > 0 ? settings.learningStepsMinutes : [1, 10];
  const relearnSteps =
    settings.relearningStepsMinutes.length > 0 ? settings.relearningStepsMinutes : [10];
  const maxDays = Math.max(1, settings.maxIntervalDays);
  const mod = Math.max(0.25, settings.intervalModifier);
  const ease = Math.max(1.3, current.easeFactor || settings.startingEase);

  const gradDays = clampDays(settings.graduatingIntervalDays * mod, maxDays);
  const easyDays = clampDays(
    Math.max(gradDays + 1, settings.easyIntervalDays * mod),
    maxDays
  );

  // 1. NEW or LEARNING phase
  if (current.state === 'new' || current.state === 'learning') {
    const stepIdx = current.state === 'new' ? 0 : Math.min(current.stepIndex, learnSteps.length - 1);

    if (rating === 'again') {
      const mins = learnSteps[0];
      return {
        next: {
          ...current,
          state: 'learning',
          stepIndex: 0,
          easeFactor: ease,
          dueAt: computeStepDueAt(nowMs, mins),
          lastReviewedAt: nowMs,
        },
        intervalMinutes: mins,
        label: formatIntervalMinutes(mins),
      };
    }

    if (rating === 'hard') {
      let mins: number;
      if (stepIdx === 0 && learnSteps.length >= 2) {
        mins = Math.max(1, Math.round((learnSteps[0] + learnSteps[1]) / 2));
      } else if (learnSteps.length === 1) {
        mins = Math.max(1, Math.round(learnSteps[0] * 1.5));
      } else {
        mins = learnSteps[stepIdx];
      }
      return {
        next: {
          ...current,
          state: 'learning',
          stepIndex: stepIdx,
          easeFactor: ease,
          dueAt: computeStepDueAt(nowMs, mins),
          lastReviewedAt: nowMs,
        },
        intervalMinutes: mins,
        label: formatIntervalMinutes(mins),
      };
    }

    if (rating === 'easy') {
      const mins = easyDays * 1440;
      return {
        next: {
          ...current,
          state: 'review',
          stepIndex: 0,
          reps: current.reps + 1,
          easeFactor: ease,
          intervalDays: easyDays,
          dueAt: addLocalCalendarDaysStartMs(nowMs, easyDays),
          lastReviewedAt: nowMs,
        },
        intervalMinutes: mins,
        label: formatIntervalMinutes(mins),
      };
    }

    // rating === 'good'
    const nextStep = stepIdx + 1;
    if (nextStep < learnSteps.length) {
      const mins = learnSteps[nextStep];
      return {
        next: {
          ...current,
          state: 'learning',
          stepIndex: nextStep,
          easeFactor: ease,
          dueAt: computeStepDueAt(nowMs, mins),
          lastReviewedAt: nowMs,
        },
        intervalMinutes: mins,
        label: formatIntervalMinutes(mins),
      };
    }

    // Graduate to review — due at 00:00 local time after `gradDays` calendar days
    const mins = gradDays * 1440;
    return {
      next: {
        ...current,
        state: 'review',
        stepIndex: 0,
        reps: current.reps + 1,
        easeFactor: ease,
        intervalDays: gradDays,
        dueAt: addLocalCalendarDaysStartMs(nowMs, gradDays),
        lastReviewedAt: nowMs,
      },
      intervalMinutes: mins,
      label: formatIntervalMinutes(mins),
    };
  }

  // 2. RELEARNING phase (after a lapse on a review card)
  if (current.state === 'relearning') {
    const stepIdx = Math.min(current.stepIndex, relearnSteps.length - 1);
    const pendingInterval = clampDays(Math.max(1, current.intervalDays), maxDays);

    if (rating === 'again') {
      const mins = relearnSteps[0];
      return {
        next: {
          ...current,
          state: 'relearning',
          stepIndex: 0,
          dueAt: computeStepDueAt(nowMs, mins),
          lastReviewedAt: nowMs,
        },
        intervalMinutes: mins,
        label: formatIntervalMinutes(mins),
      };
    }

    if (rating === 'hard') {
      let mins: number;
      if (stepIdx === 0 && relearnSteps.length >= 2) {
        mins = Math.max(1, Math.round((relearnSteps[0] + relearnSteps[1]) / 2));
      } else if (relearnSteps.length === 1) {
        mins = Math.max(1, Math.round(relearnSteps[0] * 1.5));
      } else {
        mins = relearnSteps[stepIdx];
      }
      return {
        next: {
          ...current,
          state: 'relearning',
          stepIndex: stepIdx,
          dueAt: computeStepDueAt(nowMs, mins),
          lastReviewedAt: nowMs,
        },
        intervalMinutes: mins,
        label: formatIntervalMinutes(mins),
      };
    }

    if (rating === 'easy') {
      const nextDays = clampDays(
        Math.max(pendingInterval + 1, Math.round(gradDays * settings.easyBonus)),
        maxDays
      );
      const mins = nextDays * 1440;
      return {
        next: {
          ...current,
          state: 'review',
          stepIndex: 0,
          reps: current.reps + 1,
          intervalDays: nextDays,
          dueAt: addLocalCalendarDaysStartMs(nowMs, nextDays),
          lastReviewedAt: nowMs,
        },
        intervalMinutes: mins,
        label: formatIntervalMinutes(mins),
      };
    }

    // rating === 'good'
    const nextStep = stepIdx + 1;
    if (nextStep < relearnSteps.length) {
      const mins = relearnSteps[nextStep];
      return {
        next: {
          ...current,
          state: 'relearning',
          stepIndex: nextStep,
          dueAt: computeStepDueAt(nowMs, mins),
          lastReviewedAt: nowMs,
        },
        intervalMinutes: mins,
        label: formatIntervalMinutes(mins),
      };
    }

    const mins = pendingInterval * 1440;
    return {
      next: {
        ...current,
        state: 'review',
        stepIndex: 0,
        reps: current.reps + 1,
        intervalDays: pendingInterval,
        dueAt: addLocalCalendarDaysStartMs(nowMs, pendingInterval),
        lastReviewedAt: nowMs,
      },
      intervalMinutes: mins,
      label: formatIntervalMinutes(mins),
    };
  }

  // 3. REVIEW phase — consecutive recalls dynamically grow the interval, including Anki overdue delay!
  const prevInterval = Math.max(1, current.intervalDays || gradDays);

  if (rating === 'again') {
    const nextEase = Math.max(1.3, round2(ease - 0.2));
    const lapsedInterval = clampDays(
      Math.max(1, Math.round(prevInterval * Math.max(0, settings.lapseNewInterval))),
      maxDays
    );
    const firstStepMins = relearnSteps[0];
    return {
      next: {
        ...current,
        state: 'relearning',
        stepIndex: 0,
        easeFactor: nextEase,
        intervalDays: lapsedInterval,
        lapses: current.lapses + 1,
        dueAt: computeStepDueAt(nowMs, firstStepMins),
        lastReviewedAt: nowMs,
      },
      intervalMinutes: firstStepMins,
      label: formatIntervalMinutes(firstStepMins),
    };
  }

  const overdueDays =
    current.dueAt > 0 ? Math.max(0, diffLocalCalendarDays(current.dueAt, nowMs)) : 0;

  const hardRaw = Math.round(prevInterval * settings.hardIntervalMultiplier * mod);
  const hardDays = clampDays(Math.max(prevInterval + 1, hardRaw), maxDays);

  const goodRaw = Math.round((prevInterval + overdueDays / 2) * ease * mod);
  const goodDays = clampDays(Math.max(hardDays + 1, goodRaw), maxDays);

  const easyRaw = Math.round((prevInterval + overdueDays) * ease * settings.easyBonus * mod);
  const easyReviewDays = clampDays(Math.max(goodDays + 1, easyRaw), maxDays);

  if (rating === 'hard') {
    const nextEase = Math.max(1.3, round2(ease - 0.15));
    return {
      next: {
        ...current,
        state: 'review',
        reps: current.reps + 1,
        easeFactor: nextEase,
        intervalDays: hardDays,
        dueAt: addLocalCalendarDaysStartMs(nowMs, hardDays),
        lastReviewedAt: nowMs,
      },
      intervalMinutes: hardDays * 1440,
      label: formatIntervalMinutes(hardDays * 1440),
    };
  }

  if (rating === 'good') {
    return {
      next: {
        ...current,
        state: 'review',
        reps: current.reps + 1,
        easeFactor: ease,
        intervalDays: goodDays,
        dueAt: addLocalCalendarDaysStartMs(nowMs, goodDays),
        lastReviewedAt: nowMs,
      },
      intervalMinutes: goodDays * 1440,
      label: formatIntervalMinutes(goodDays * 1440),
    };
  }

  // rating === 'easy'
  const nextEase = round2(ease + 0.15);
  return {
    next: {
      ...current,
      state: 'review',
      reps: current.reps + 1,
      easeFactor: nextEase,
      intervalDays: easyReviewDays,
      dueAt: addLocalCalendarDaysStartMs(nowMs, easyReviewDays),
      lastReviewedAt: nowMs,
    },
    intervalMinutes: easyReviewDays * 1440,
    label: formatIntervalMinutes(easyReviewDays * 1440),
  };
}

export function previewRatings(
  current: CardProgress,
  settings: KruccoSettings,
  nowMs: number
): Record<Rating, { intervalMinutes: number; label: string }> {
  const ratings: Rating[] = ['again', 'hard', 'good', 'easy'];
  const result = {} as Record<Rating, { intervalMinutes: number; label: string }>;
  for (const r of ratings) {
    const scheduled = scheduleCard(current, r, settings, nowMs);
    result[r] = {
      intervalMinutes: scheduled.intervalMinutes,
      label: scheduled.label,
    };
  }
  return result;
}

export interface GrowthPreviewStep {
  title: string;
  label: string;
  state: CardState;
}

/**
 * Simulates pressing "Good" consecutively from a new card through all learning
 * steps and 4 subsequent review repetitions to show progressive interval scaling.
 */
export function simulateRepetitionGrowth(settings: KruccoSettings): GrowthPreviewStep[] {
  let sim = createInitialProgress('__preview__', settings);
  let clock = 1_700_000_000_000;
  const steps: GrowthPreviewStep[] = [];
  let reviewCount = 0;

  for (let i = 0; i < 12 && reviewCount < 5; i++) {
    const res = scheduleCard(sim, 'good', settings, clock);
    sim = res.next;
    clock = sim.dueAt;

    if (sim.state === 'learning') {
      steps.push({
        title: `Learn ${i + 1}`,
        label: res.label,
        state: 'learning',
      });
    } else {
      reviewCount += 1;
      steps.push({
        title: reviewCount === 1 ? 'Grad' : `Rep ${reviewCount}`,
        label: res.label,
        state: 'review',
      });
    }
  }
  return steps;
}

export function getLocalDateKey(nowMs: number = Date.now()): string {
  const d = new Date(nowMs);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getTodayRecord(stats: DailyStatsMap, nowMs: number = Date.now()): DayRecord {
  const key = getLocalDateKey(nowMs);
  return stats[key] || { reviewed: 0, newLearned: 0, passed: 0 };
}

export function computeStreak(stats: DailyStatsMap, nowMs: number = Date.now()): number {
  let streak = 0;
  const today = new Date(nowMs);
  today.setHours(12, 0, 0, 0);

  const todayKey = getLocalDateKey(today.getTime());
  const todayCount = stats[todayKey]?.reviewed ?? 0;

  // If user hasn't studied today yet, check starting from yesterday so active streaks don't vanish at midnight
  const startOffset = todayCount > 0 ? 0 : 1;

  for (let i = startOffset; i < 3650; i++) {
    const d = new Date(today.getTime() - i * DAY_MS);
    const key = getLocalDateKey(d.getTime());
    if ((stats[key]?.reviewed ?? 0) > 0) {
      streak += 1;
    } else {
      break;
    }
  }
  return streak;
}

export interface DailyBarPoint {
  dateKey: string;
  dayLabel: string;
  reviewed: number;
  passed: number;
  isToday: boolean;
}

export function getLast14DaysStats(
  stats: DailyStatsMap,
  nowMs: number = Date.now()
): DailyBarPoint[] {
  const points: DailyBarPoint[] = [];
  const base = new Date(nowMs);
  base.setHours(12, 0, 0, 0);
  const weekdayNames = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

  for (let i = 13; i >= 0; i--) {
    const d = new Date(base.getTime() - i * DAY_MS);
    const dateKey = getLocalDateKey(d.getTime());
    const rec = stats[dateKey];
    points.push({
      dateKey,
      dayLabel: weekdayNames[d.getDay()],
      reviewed: rec?.reviewed ?? 0,
      passed: rec?.passed ?? 0,
      isToday: i === 0,
    });
  }
  return points;
}

export interface StudyQueueSummary {
  dueLearningIds: string[];
  dueReviewIds: string[];
  newIds: string[];
  orderedIds: string[];
  totalDueCount: number;
  totalNewAvailable: number;
  totalActiveCards: number;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Proportionally mixes due cards (from previous days / active learning) and new cards
 * across the entire daily session in a deterministic mixed order for the day.
 */
export function mixQueueCards(dueIds: string[], newIds: string[], seedKey: string): string[] {
  if (dueIds.length === 0) return [...newIds];
  if (newIds.length === 0) return [...dueIds];

  const total = dueIds.length + newIds.length;
  const result: string[] = [];
  let dueCursor = 0;
  let newCursor = 0;

  for (let slot = 0; slot < total; slot++) {
    if (dueCursor >= dueIds.length) {
      result.push(newIds[newCursor++]);
      continue;
    }
    if (newCursor >= newIds.length) {
      result.push(dueIds[dueCursor++]);
      continue;
    }

    const dueProgress = dueCursor / dueIds.length;
    const newProgress = newCursor / newIds.length;
    // Small deterministic daily jitter keeps the mix organic without losing balanced spacing
    const jitter = ((hashSeed(`${seedKey}:${slot}`) % 1000) / 1000 - 0.5) * 0.16;

    if (dueProgress + jitter <= newProgress) {
      result.push(dueIds[dueCursor++]);
    } else {
      result.push(newIds[newCursor++]);
    }
  }

  return result;
}

export function buildStudyQueue(
  cards: Card[],
  progressMap: Record<string, CardProgress>,
  settings: KruccoSettings,
  todayRecord: DayRecord,
  nowMs: number,
  options?: {
    ignoreScope?: boolean;
    ignoreLimits?: boolean;
    hiddenCardIds?: Set<string>;
    buriedCardIds?: Set<string>;
  }
): StudyQueueSummary {
  const hiddenSet = options?.hiddenCardIds;
  const buriedSet = options?.buriedCardIds;
  const visibleCards =
    (hiddenSet && hiddenSet.size > 0) || (buriedSet && buriedSet.size > 0)
      ? cards.filter((c) => !hiddenSet?.has(c.id) && !buriedSet?.has(c.id))
      : cards;

  const activeCards = options?.ignoreScope
    ? visibleCards
    : visibleCards.filter((c) => matchesStudyScope(c, settings));

  const startOfTomorrowMs = addLocalCalendarDaysStartMs(nowMs, 1);
  const dueLearning: { id: string; dueAt: number }[] = [];
  const dueReviews: { id: string; dueAt: number }[] = [];
  const unseenNew: Card[] = [];

  for (const card of activeCards) {
    const prog = progressMap[card.id];
    if (!prog || prog.state === 'new') {
      unseenNew.push(card);
    } else if (prog.state === 'learning' || prog.state === 'relearning') {
      const isFutureDayMidnight =
        prog.dueAt >= startOfTomorrowMs && prog.dueAt === getLocalDayStartMs(prog.dueAt);
      if (!isFutureDayMidnight && prog.dueAt <= nowMs + 20 * MINUTE_MS) {
        dueLearning.push({ id: card.id, dueAt: prog.dueAt });
      }
    } else if (prog.state === 'review') {
      // Review cards become due at 00:00 of their scheduled local calendar day (like Anki)
      if (prog.dueAt < startOfTomorrowMs) {
        dueReviews.push({ id: card.id, dueAt: prog.dueAt });
      }
    }
  }

  dueLearning.sort((a, b) => a.dueAt - b.dueAt);
  dueReviews.sort((a, b) => a.dueAt - b.dueAt);

  // Order new cards according to preference
  const sortedNew = [...unseenNew];
  if (settings.newCardOrder === 'level') {
    sortedNew.sort((a, b) => a.level - b.level || a.category.localeCompare(b.category) || a.id.localeCompare(b.id));
  } else if (settings.newCardOrder === 'category') {
    sortedNew.sort((a, b) => a.category.localeCompare(b.category) || a.level - b.level || a.id.localeCompare(b.id));
  } else {
    // Deterministic daily shuffle seeded by date so the queue stays stable across reloads today
    const seedStr = getLocalDateKey(nowMs);
    const hash = (s: string) => {
      let h = 2166136261;
      for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return h >>> 0;
    };
    sortedNew.sort((a, b) => hash(seedStr + a.id) - hash(seedStr + b.id));
  }

  const remainingNewQuota = options?.ignoreLimits
    ? sortedNew.length
    : Math.max(0, settings.dailyNewLimit - todayRecord.newLearned);
  const reviewsUsedToday =
    typeof todayRecord.reviewCardsDone === 'number'
      ? todayRecord.reviewCardsDone
      : Math.max(0, todayRecord.reviewed - todayRecord.newLearned);
  const remainingReviewQuota = options?.ignoreLimits
    ? dueReviews.length
    : Math.max(0, settings.dailyReviewLimit - reviewsUsedToday);

  const dueLearningIds = dueLearning.map((x) => x.id);
  const dueReviewIds = dueReviews.slice(0, remainingReviewQuota).map((x) => x.id);
  const newIds = sortedNew.slice(0, remainingNewQuota).map((c) => c.id);

  // Mix due cards from previous days (learning + reviews) with new cards across the session
  const orderedIds = mixQueueCards(
    [...dueLearningIds, ...dueReviewIds],
    newIds,
    getLocalDateKey(nowMs)
  );

  return {
    dueLearningIds,
    dueReviewIds,
    newIds,
    orderedIds,
    totalDueCount: dueLearningIds.length + dueReviewIds.length,
    totalNewAvailable: newIds.length,
    totalActiveCards: activeCards.length,
  };
}

export function isCardStudied(progress: CardProgress | undefined): boolean {
  return !!progress && (progress.state !== 'new' || progress.lastReviewedAt !== null || progress.reps > 0);
}

export function isCardMastered(progress: CardProgress | undefined): boolean {
  return !!progress && progress.state === 'review' && progress.intervalDays >= 21;
}

export function isCardLearning(progress: CardProgress | undefined): boolean {
  if (!progress || progress.state === 'new') return false;
  return !isCardMastered(progress);
}

export type SessionQueueBucket = 'new' | 'learning' | 'review';

export interface SessionQueueBucketCounts {
  newCount: number;
  learningCount: number;
  reviewCount: number;
  activeBucket: SessionQueueBucket | null;
}

/**
 * Classifies remaining cards in an active SRS session queue into Anki's three live
 * header counters (New, Learning/Relearning, Due Review) plus the active card's bucket.
 */
export function countSessionQueueBuckets(
  queue: readonly string[],
  progressMap: Record<string, CardProgress>
): SessionQueueBucketCounts {
  let newCount = 0;
  let learningCount = 0;
  let reviewCount = 0;
  const seen = new Set<string>();

  const classify = (cardId: string): SessionQueueBucket => {
    const p = progressMap[cardId];
    if (!p || p.state === 'new') return 'new';
    if (p.state === 'learning' || p.state === 'relearning') return 'learning';
    return 'review';
  };

  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    if (seen.has(id)) continue;
    seen.add(id);
    const bucket = classify(id);
    if (bucket === 'new') newCount += 1;
    else if (bucket === 'learning') learningCount += 1;
    else reviewCount += 1;
  }

  return {
    newCount,
    learningCount,
    reviewCount,
    activeBucket: queue.length > 0 ? classify(queue[0]) : null,
  };
}

/**
 * Resolves the concrete prompt direction for a card. When 'mixed' is active,
 * uses a deterministic hash of (dateKey, cardId) so recognition (DE→EN) and
 * recall (EN→DE) alternate evenly without flipping mid-reveal.
 */
export function resolveCardDirection(
  cardId: string,
  direction: StudyDirection,
  dateKey: string
): 'en-de' | 'de-en' {
  if (direction === 'en-de' || direction === 'de-en') return direction;
  const key = `${dateKey}:${cardId}`;
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) & 1) === 0 ? 'en-de' : 'de-en';
}

export function isCardLeech(progress: CardProgress | undefined): boolean {
  return !!progress && progress.lapses >= 4;
}

/**
 * Returns studied cards that have lapsed repeatedly or dropped to a low ease factor,
 * ordered hardest-first for focused Anki-style leech/difficult drills.
 */
export function getDifficultCardIds(
  cards: Card[],
  progressMap: Record<string, CardProgress>
): string[] {
  const difficult: Array<{ id: string; lapses: number; easeFactor: number }> = [];
  for (const c of cards) {
    const p = progressMap[c.id];
    if (!p || !isCardStudied(p)) continue;
    if (p.lapses >= 2 || p.easeFactor <= 1.9) {
      difficult.push({ id: c.id, lapses: p.lapses, easeFactor: p.easeFactor });
    }
  }
  difficult.sort(
    (a, b) => b.lapses - a.lapses || a.easeFactor - b.easeFactor || a.id.localeCompare(b.id)
  );
  return difficult.map((d) => d.id);
}

export interface ForecastBarPoint {
  dateKey: string;
  dayLabel: string;
  dueCount: number;
  isToday: boolean;
}

/**
 * Computes an Anki-style 7-day upcoming review workload forecast starting today.
 * Overdue cards are grouped into Today's bucket.
 */
export function getNext7DaysForecast(
  cards: Card[],
  progressMap: Record<string, CardProgress>,
  nowMs: number = Date.now()
): ForecastBarPoint[] {
  const weekdayShort = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const buckets: ForecastBarPoint[] = [];
  for (let i = 0; i < 7; i++) {
    const dayStartMs = addLocalCalendarDaysStartMs(nowMs, i);
    const d = new Date(dayStartMs);
    buckets.push({
      dateKey: getLocalDateKey(dayStartMs),
      dayLabel: i === 0 ? 'Today' : weekdayShort[d.getDay()],
      dueCount: 0,
      isToday: i === 0,
    });
  }

  for (const card of cards) {
    const p = progressMap[card.id];
    if (!p || p.state === 'new') continue;
    const dayOffset = diffLocalCalendarDays(nowMs, p.dueAt);
    if (dayOffset >= 7) continue;
    if (dayOffset <= 0) {
      buckets[0].dueCount += 1;
    } else {
      buckets[dayOffset].dueCount += 1;
    }
  }

  return buckets;
}

export type BulkCardTargetStatus = 'new' | 'learning' | 'mastered';

/**
 * Sanitizes manually edited daily activity stats so passed and newLearned never exceed reviewed.
 */
export function sanitizeDayRecord(input: {
  reviewed: number;
  passed: number;
  newLearned: number;
}): DayRecord | null {
  const reviewed = Math.max(0, Math.min(999, Math.round(Number(input.reviewed) || 0)));
  if (reviewed === 0) return null;
  const passed = Math.max(0, Math.min(reviewed, Math.round(Number(input.passed) || 0)));
  const newLearned = Math.max(0, Math.min(reviewed, Math.round(Number(input.newLearned) || 0)));
  return { reviewed, passed, newLearned };
}

/**
 * Bulk-updates card SRS progress records to New, Learning, or Mastered without mutating the input map.
 */
export function applyBulkCardStatus(
  progressMap: Record<string, CardProgress>,
  cardIds: string[],
  target: BulkCardTargetStatus,
  settings: KruccoSettings,
  nowMs: number = Date.now()
): Record<string, CardProgress> {
  const nextMap: Record<string, CardProgress> = { ...progressMap };
  for (const cardId of cardIds) {
    if (target === 'new') {
      delete nextMap[cardId];
      continue;
    }
    const prev = nextMap[cardId] || createInitialProgress(cardId, settings);
    if (target === 'learning') {
      nextMap[cardId] = {
        ...prev,
        state: 'learning',
        stepIndex: 0,
        reps: Math.max(1, prev.reps),
        intervalDays: 0,
        dueAt: nowMs,
        lastReviewedAt: prev.lastReviewedAt ?? nowMs,
      };
    } else {
      const masteredDays = Math.max(21, prev.intervalDays || 21);
      nextMap[cardId] = {
        ...prev,
        state: 'review',
        stepIndex: 0,
        reps: Math.max(3, prev.reps),
        easeFactor: Math.max(1.3, prev.easeFactor || settings.startingEase),
        intervalDays: masteredDays,
        dueAt: addLocalCalendarDaysStartMs(nowMs, masteredDays),
        lastReviewedAt: nowMs,
      };
    }
  }
  return nextMap;
}

