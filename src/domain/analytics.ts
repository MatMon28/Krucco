import { getLocalDateKey, isCardStudied } from './srs';
import type {
  Card,
  CardProgress,
  DailyStatsMap,
  DayRecord,
  Rating,
  RatingCounts,
} from './types';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_ENUMERATED_DAYS = 730;
const WEEKDAY_INITIALS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export type StatsRangePreset = 'day' | 'week' | 'month' | 'custom';

export function createEmptyRatings(): RatingCounts {
  return { again: 0, hard: 0, good: 0, easy: 0 };
}

/** Parses YYYY-MM-DD into a local-noon Date (immune to DST shifts). Returns null if invalid. */
export function parseDateKey(dateKey: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null;
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d, 12, 0, 0, 0);
  if (
    Number.isNaN(dt.getTime()) ||
    dt.getFullYear() !== y ||
    dt.getMonth() !== m - 1 ||
    dt.getDate() !== d
  ) {
    return null;
  }
  return dt;
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const base = parseDateKey(dateKey) ?? new Date();
  base.setHours(12, 0, 0, 0);
  return getLocalDateKey(base.getTime() + deltaDays * DAY_MS);
}

export function formatShortDate(dateKey: string): string {
  const dt = parseDateKey(dateKey);
  if (!dt) return dateKey;
  return `${MONTH_SHORT[dt.getMonth()]} ${dt.getDate()}`;
}

export function formatRangeLabel(startKey: string, endKey: string, todayKey: string): string {
  if (startKey === endKey) {
    if (startKey === todayKey) return `Today · ${formatShortDate(startKey)}`;
    if (startKey === shiftDateKey(todayKey, -1)) return `Yesterday · ${formatShortDate(startKey)}`;
    const dt = parseDateKey(startKey);
    if (!dt) return startKey;
    return `${MONTH_SHORT[dt.getMonth()]} ${dt.getDate()}, ${dt.getFullYear()}`;
  }
  const s = parseDateKey(startKey);
  const e = parseDateKey(endKey);
  if (!s || !e) return `${startKey} – ${endKey}`;
  if (s.getFullYear() !== e.getFullYear()) {
    return `${MONTH_SHORT[s.getMonth()]} ${s.getDate()}, ${s.getFullYear()} – ${MONTH_SHORT[e.getMonth()]} ${e.getDate()}, ${e.getFullYear()}`;
  }
  return `${MONTH_SHORT[s.getMonth()]} ${s.getDate()} – ${MONTH_SHORT[e.getMonth()]} ${e.getDate()}`;
}

/**
 * Records a single SRS button press into DailyStatsMap, tracking both total
 * review repetitions, unique cards studied on that day, and exact per-button counts.
 */
export function recordReviewInDailyStats(
  stats: DailyStatsMap,
  params: {
    dateKey: string;
    cardId: string;
    rating: Rating;
    wasNew: boolean;
    wasReview?: boolean;
  }
): { nextStats: DailyStatsMap; wasFirstCardToday: boolean } {
  const { dateKey, cardId, rating, wasNew, wasReview = false } = params;
  const existing: DayRecord = stats[dateKey] || { reviewed: 0, newLearned: 0, passed: 0 };
  const prevIds = Array.isArray(existing.studiedCardIds) ? existing.studiedCardIds : [];
  const alreadyStudied = prevIds.includes(cardId);
  const nextIds = alreadyStudied ? prevIds : [...prevIds, cardId];

  const prevRatings = existing.ratings || createEmptyRatings();
  const nextRatings: RatingCounts = {
    again: prevRatings.again || 0,
    hard: prevRatings.hard || 0,
    good: prevRatings.good || 0,
    easy: prevRatings.easy || 0,
    [rating]: (prevRatings[rating] || 0) + 1,
  };
  const nextReviewCardsDone = (existing.reviewCardsDone ?? 0) + (wasReview ? 1 : 0);

  return {
    nextStats: {
      ...stats,
      [dateKey]: {
        reviewed: existing.reviewed + 1,
        newLearned: existing.newLearned + (wasNew ? 1 : 0),
        passed: existing.passed + (rating === 'again' ? 0 : 1),
        reviewCardsDone: nextReviewCardsDone,
        studiedCardIds: nextIds,
        ratings: nextRatings,
      },
    },
    wasFirstCardToday: !alreadyStudied,
  };
}

/**
 * Reverses a single SRS button press inside DailyStatsMap when the user taps Undo.
 */
export function undoReviewInDailyStats(
  stats: DailyStatsMap,
  params: {
    dateKey: string;
    cardId: string;
    rating: Rating;
    wasNew: boolean;
    wasReview?: boolean;
    wasFirstCardToday?: boolean;
  }
): DailyStatsMap {
  const { dateKey, cardId, rating, wasNew, wasReview = false, wasFirstCardToday } = params;
  const existing = stats[dateKey];
  if (!existing) return stats;

  const prevIds = Array.isArray(existing.studiedCardIds) ? existing.studiedCardIds : [];
  const nextIds = wasFirstCardToday ? prevIds.filter((id) => id !== cardId) : prevIds;

  const prevRatings = existing.ratings;
  const nextRatings: RatingCounts | undefined = prevRatings
    ? {
        again: prevRatings.again || 0,
        hard: prevRatings.hard || 0,
        good: prevRatings.good || 0,
        easy: prevRatings.easy || 0,
        [rating]: Math.max(0, (prevRatings[rating] || 0) - 1),
      }
    : undefined;

  const nextReviewCardsDone =
    typeof existing.reviewCardsDone === 'number'
      ? Math.max(0, existing.reviewCardsDone - (wasReview ? 1 : 0))
      : undefined;

  return {
    ...stats,
    [dateKey]: {
      reviewed: Math.max(0, existing.reviewed - 1),
      newLearned: Math.max(0, existing.newLearned - (wasNew ? 1 : 0)),
      passed: Math.max(0, existing.passed - (rating === 'again' ? 0 : 1)),
      ...(nextReviewCardsDone !== undefined ? { reviewCardsDone: nextReviewCardsDone } : {}),
      ...(nextIds.length > 0 || existing.studiedCardIds ? { studiedCardIds: nextIds } : {}),
      ...(nextRatings ? { ratings: nextRatings } : {}),
    },
  };
}

/**
 * Indexes card IDs from progressMap by the local date of their last review.
 * Allows recovering accurate unique-card counts for today even for reviews logged
 * before studiedCardIds tracking existed.
 */
function buildProgressIdsByDate(progressMap: Record<string, CardProgress>): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const p of Object.values(progressMap)) {
    if (!p || p.lastReviewedAt === null) continue;
    const key = getLocalDateKey(p.lastReviewedAt);
    const list = map.get(key);
    if (list) list.push(p.cardId);
    else map.set(key, [p.cardId]);
  }
  return map;
}

/**
 * Returns the distinct card IDs studied on a given local date key, combining persisted
 * `studiedCardIds` with any `progressMap` records last reviewed on that date.
 */
export function getDayUniqueCardIds(
  dateKey: string,
  dailyStats: DailyStatsMap,
  progressMap: Record<string, CardProgress>,
  progressByDateCache?: Map<string, string[]>
): Set<string> {
  const set = new Set<string>();
  const rec = dailyStats[dateKey];
  if (rec && Array.isArray(rec.studiedCardIds)) {
    for (const id of rec.studiedCardIds) set.add(id);
  }
  const fromProgress = progressByDateCache
    ? progressByDateCache.get(dateKey)
    : Object.values(progressMap)
        .filter((p) => p && p.lastReviewedAt !== null && getLocalDateKey(p.lastReviewedAt) === dateKey)
        .map((p) => p.cardId);
  if (fromProgress) {
    for (const id of fromProgress) set.add(id);
  }
  return set;
}

/**
 * Returns the clear, human-friendly unique-card count for a specific date (used by Home ring & KPIs).
 */
export function getDayUniqueCardCount(
  dateKey: string,
  dailyStats: DailyStatsMap,
  progressMap: Record<string, CardProgress>
): number {
  const rec = dailyStats[dateKey];
  const ids = getDayUniqueCardIds(dateKey, dailyStats, progressMap);
  if (ids.size > 0) return ids.size;
  if (!rec || rec.reviewed <= 0) return 0;
  // Fallback for legacy days with no tracked IDs left in progressMap
  return Math.min(rec.reviewed, Math.max(rec.newLearned, 1));
}

export interface TodayProgressSummary {
  /** Unique cards studied today that are cleared (no longer due right now) */
  completedToday: number;
  /** Unique cards touched today that are still due in learning/relearning */
  inProgressToday: number;
  /** Total cards still remaining in today's active queue (due + new) */
  remainingToday: number;
  /** Exact total cards for today: completedToday + remainingToday */
  totalToday: number;
}

/**
 * Computes today's exact completed vs remaining card counts so that cards still in
 * learning/relearning (not memorized yet) are never double-counted as completed,
 * and `completedToday + remainingToday === totalToday` always holds.
 */
export function computeTodayProgressSummary(params: {
  todayKey: string;
  dailyStats: DailyStatsMap;
  progressMap: Record<string, CardProgress>;
  queueOrderedIds: readonly string[];
}): TodayProgressSummary {
  const { todayKey, dailyStats, progressMap, queueOrderedIds } = params;
  const studiedTodayIds = getDayUniqueCardIds(todayKey, dailyStats, progressMap);
  const inQueueSet = new Set(queueOrderedIds);

  let completedToday = 0;
  let inProgressToday = 0;

  if (studiedTodayIds.size > 0) {
    for (const id of studiedTodayIds) {
      if (inQueueSet.has(id)) {
        inProgressToday += 1;
      } else {
        completedToday += 1;
      }
    }
  } else {
    completedToday = getDayUniqueCardCount(todayKey, dailyStats, progressMap);
  }

  const remainingToday = inQueueSet.size;
  return {
    completedToday,
    inProgressToday,
    remainingToday,
    totalToday: completedToday + remainingToday,
  };
}

export function enumerateDateKeys(startKey: string, endKey: string): string[] {
  const s = parseDateKey(startKey);
  const e = parseDateKey(endKey);
  if (!s || !e) return [];
  const fromMs = Math.min(s.getTime(), e.getTime());
  const toMs = Math.max(s.getTime(), e.getTime());
  const totalDays = Math.floor((toMs - fromMs) / DAY_MS) + 1;
  const clampedStartMs =
    totalDays > MAX_ENUMERATED_DAYS ? toMs - (MAX_ENUMERATED_DAYS - 1) * DAY_MS : fromMs;

  const keys: string[] = [];
  for (let ms = clampedStartMs; ms <= toMs + 1000; ms += DAY_MS) {
    keys.push(getLocalDateKey(ms));
  }
  return keys;
}

export function resolveDateRange(
  preset: StatsRangePreset,
  options: {
    anchorDateKey?: string;
    customStart?: string;
    customEnd?: string;
    nowMs?: number;
  } = {}
): { startKey: string; endKey: string } {
  const todayKey = getLocalDateKey(options.nowMs ?? Date.now());

  if (preset === 'day') {
    const validAnchor = options.anchorDateKey && parseDateKey(options.anchorDateKey)
      ? options.anchorDateKey
      : todayKey;
    const clamped = validAnchor > todayKey ? todayKey : validAnchor;
    return { startKey: clamped, endKey: clamped };
  }

  if (preset === 'week') {
    return { startKey: shiftDateKey(todayKey, -6), endKey: todayKey };
  }

  if (preset === 'month') {
    return { startKey: shiftDateKey(todayKey, -29), endKey: todayKey };
  }

  const validStart = options.customStart && parseDateKey(options.customStart)
    ? options.customStart
    : shiftDateKey(todayKey, -13);
  const validEnd = options.customEnd && parseDateKey(options.customEnd)
    ? options.customEnd
    : todayKey;

  return validStart <= validEnd
    ? { startKey: validStart, endKey: validEnd }
    : { startKey: validEnd, endKey: validStart };
}

export interface PeriodDayPoint {
  dateKey: string;
  dayLabel: string;
  shortDate: string;
  reviewed: number;
  uniqueCards: number;
  passed: number;
  newLearned: number;
  ratings: RatingCounts;
  isToday: boolean;
}

export interface ChartBucket {
  id: string;
  label: string;
  rangeLabel: string;
  dateKey: string;
  reviewed: number;
  uniqueCards: number;
  passed: number;
  newLearned: number;
  ratings: RatingCounts;
  isCurrent: boolean;
  dayCount: number;
}

export interface PeriodAnalytics {
  startKey: string;
  endKey: string;
  dayCount: number;
  activeDays: number;
  uniqueCardsStudied: number;
  totalReviews: number;
  totalPassed: number;
  totalNewLearned: number;
  recallPct: number | null;
  ratings: RatingCounts;
  ratedReviewsTotal: number;
  untrackedRatingReviews: number;
  ratingPercents: Record<Rating, number>;
  avgReviewsPerActiveDay: number;
  avgCardsPerActiveDay: number;
  peakDay: PeriodDayPoint | null;
  dailySeries: PeriodDayPoint[];
  chartGranularity: 'day' | 'week' | 'month';
  chartBuckets: ChartBucket[];
}

export function computePeriodAnalytics(params: {
  dailyStats: DailyStatsMap;
  progressMap: Record<string, CardProgress>;
  startKey: string;
  endKey: string;
  nowMs?: number;
}): PeriodAnalytics {
  const { dailyStats, progressMap, startKey, endKey, nowMs = Date.now() } = params;
  const todayKey = getLocalDateKey(nowMs);
  const keys = enumerateDateKeys(startKey, endKey);
  const progressByDate = buildProgressIdsByDate(progressMap);

  const uniqueAcrossPeriod = new Set<string>();
  let fallbackUniqueSum = 0;
  let activeDays = 0;
  let totalReviews = 0;
  let totalPassed = 0;
  let totalNewLearned = 0;
  const ratings = createEmptyRatings();
  let peakDay: PeriodDayPoint | null = null;
  const dailySeries: PeriodDayPoint[] = [];

  for (const dateKey of keys) {
    const rec = dailyStats[dateKey];
    const reviewed = rec?.reviewed ?? 0;
    const passed = rec?.passed ?? 0;
    const newLearned = rec?.newLearned ?? 0;
    const dayRatings: RatingCounts = rec?.ratings
      ? {
          again: rec.ratings.again || 0,
          hard: rec.ratings.hard || 0,
          good: rec.ratings.good || 0,
          easy: rec.ratings.easy || 0,
        }
      : createEmptyRatings();

    const dayIdSet = getDayUniqueCardIds(dateKey, dailyStats, progressMap, progressByDate);
    let uniqueCards = dayIdSet.size;
    if (dayIdSet.size > 0) {
      for (const id of dayIdSet) uniqueAcrossPeriod.add(id);
    } else if (reviewed > 0) {
      uniqueCards = Math.min(reviewed, Math.max(newLearned, 1));
      fallbackUniqueSum += uniqueCards;
    }

    if (reviewed > 0) activeDays += 1;
    totalReviews += reviewed;
    totalPassed += passed;
    totalNewLearned += newLearned;
    ratings.again += dayRatings.again;
    ratings.hard += dayRatings.hard;
    ratings.good += dayRatings.good;
    ratings.easy += dayRatings.easy;

    const dt = parseDateKey(dateKey);
    const point: PeriodDayPoint = {
      dateKey,
      dayLabel: dt ? WEEKDAY_INITIALS[dt.getDay()] : '',
      shortDate: formatShortDate(dateKey),
      reviewed,
      uniqueCards,
      passed,
      newLearned,
      ratings: dayRatings,
      isToday: dateKey === todayKey,
    };
    dailySeries.push(point);

    if (reviewed > 0 && (!peakDay || reviewed > peakDay.reviewed)) {
      peakDay = point;
    }
  }

  const uniqueCardsStudied = uniqueAcrossPeriod.size + fallbackUniqueSum;
  const ratedReviewsTotal = ratings.again + ratings.hard + ratings.good + ratings.easy;
  const untrackedRatingReviews = Math.max(0, totalReviews - ratedReviewsTotal);
  const recallPct = totalReviews > 0 ? Math.round((totalPassed / totalReviews) * 100) : null;

  const ratingPercents: Record<Rating, number> =
    ratedReviewsTotal > 0
      ? {
          again: Math.round((ratings.again / ratedReviewsTotal) * 100),
          hard: Math.round((ratings.hard / ratedReviewsTotal) * 100),
          good: Math.round((ratings.good / ratedReviewsTotal) * 100),
          easy: Math.round((ratings.easy / ratedReviewsTotal) * 100),
        }
      : { again: 0, hard: 0, good: 0, easy: 0 };

  const avgReviewsPerActiveDay = activeDays > 0 ? Math.round(totalReviews / activeDays) : 0;
  const dailyCardsSum = dailySeries.reduce((sum, d) => sum + d.uniqueCards, 0);
  const avgCardsPerActiveDay = activeDays > 0 ? Math.round(dailyCardsSum / activeDays) : 0;

  let chartGranularity: 'day' | 'week' | 'month' = 'day';
  let chartBuckets: ChartBucket[] = [];

  if (dailySeries.length <= 31) {
    chartGranularity = 'day';
    chartBuckets = dailySeries.map((d) => ({
      id: d.dateKey,
      label: dailySeries.length <= 14 ? d.dayLabel : d.dateKey.slice(8),
      rangeLabel: d.shortDate,
      dateKey: d.dateKey,
      reviewed: d.reviewed,
      uniqueCards: d.uniqueCards,
      passed: d.passed,
      newLearned: d.newLearned,
      ratings: d.ratings,
      isCurrent: d.isToday,
      dayCount: 1,
    }));
  } else if (dailySeries.length <= 120) {
    chartGranularity = 'week';
    for (let i = 0; i < dailySeries.length; i += 7) {
      const slice = dailySeries.slice(i, i + 7);
      const first = slice[0];
      const last = slice[slice.length - 1];
      const aggRatings = createEmptyRatings();
      let rev = 0;
      let cards = 0;
      let pass = 0;
      let newly = 0;
      let hasToday = false;
      for (const item of slice) {
        rev += item.reviewed;
        cards += item.uniqueCards;
        pass += item.passed;
        newly += item.newLearned;
        aggRatings.again += item.ratings.again;
        aggRatings.hard += item.ratings.hard;
        aggRatings.good += item.ratings.good;
        aggRatings.easy += item.ratings.easy;
        if (item.isToday) hasToday = true;
      }
      chartBuckets.push({
        id: `${first.dateKey}_${last.dateKey}`,
        label: first.shortDate,
        rangeLabel: `${first.shortDate} – ${last.shortDate}`,
        dateKey: last.dateKey,
        reviewed: rev,
        uniqueCards: cards,
        passed: pass,
        newLearned: newly,
        ratings: aggRatings,
        isCurrent: hasToday,
        dayCount: slice.length,
      });
    }
  } else {
    chartGranularity = 'month';
    const byMonth = new Map<string, PeriodDayPoint[]>();
    for (const item of dailySeries) {
      const mk = item.dateKey.slice(0, 7);
      const list = byMonth.get(mk);
      if (list) list.push(item);
      else byMonth.set(mk, [item]);
    }
    for (const [mk, slice] of byMonth.entries()) {
      const first = slice[0];
      const last = slice[slice.length - 1];
      const dt = parseDateKey(first.dateKey);
      const aggRatings = createEmptyRatings();
      let rev = 0;
      let cards = 0;
      let pass = 0;
      let newly = 0;
      let hasToday = false;
      for (const item of slice) {
        rev += item.reviewed;
        cards += item.uniqueCards;
        pass += item.passed;
        newly += item.newLearned;
        aggRatings.again += item.ratings.again;
        aggRatings.hard += item.ratings.hard;
        aggRatings.good += item.ratings.good;
        aggRatings.easy += item.ratings.easy;
        if (item.isToday) hasToday = true;
      }
      chartBuckets.push({
        id: mk,
        label: dt ? MONTH_SHORT[dt.getMonth()] : mk,
        rangeLabel: dt ? `${MONTH_SHORT[dt.getMonth()]} ${dt.getFullYear()}` : mk,
        dateKey: last.dateKey,
        reviewed: rev,
        uniqueCards: cards,
        passed: pass,
        newLearned: newly,
        ratings: aggRatings,
        isCurrent: hasToday,
        dayCount: slice.length,
      });
    }
  }

  return {
    startKey: keys[0] ?? startKey,
    endKey: keys[keys.length - 1] ?? endKey,
    dayCount: keys.length,
    activeDays,
    uniqueCardsStudied,
    totalReviews,
    totalPassed,
    totalNewLearned,
    recallPct,
    ratings,
    ratedReviewsTotal,
    untrackedRatingReviews,
    ratingPercents,
    avgReviewsPerActiveDay,
    avgCardsPerActiveDay,
    peakDay,
    dailySeries,
    chartGranularity,
    chartBuckets,
  };
}

/** Computes the longest consecutive active-day streak across all recorded history. */
export function computeLongestStreak(dailyStats: DailyStatsMap): number {
  const activeDates = Object.entries(dailyStats)
    .filter(([, rec]) => (rec?.reviewed ?? 0) > 0)
    .map(([key]) => parseDateKey(key))
    .filter((d): d is Date => d !== null)
    .sort((a, b) => a.getTime() - b.getTime());

  if (activeDates.length === 0) return 0;

  let best = 1;
  let run = 1;
  for (let i = 1; i < activeDates.length; i++) {
    const diffDays = Math.round((activeDates[i].getTime() - activeDates[i - 1].getTime()) / DAY_MS);
    if (diffDays === 1) {
      run += 1;
      if (run > best) best = run;
    } else if (diffDays > 1) {
      run = 1;
    }
  }
  return best;
}

export interface DeckHealthSummary {
  studiedCount: number;
  avgEasePct: number | null;
  avgIntervalDays: number | null;
  totalLapses: number;
  totalStudyDays: number;
  allTimeReviews: number;
  earliestDateKey: string | null;
}

export function computeDeckHealth(
  cards: Card[],
  progressMap: Record<string, CardProgress>,
  dailyStats: DailyStatsMap
): DeckHealthSummary {
  let studiedCount = 0;
  let easeSum = 0;
  let reviewCards = 0;
  let intervalSum = 0;
  let totalLapses = 0;

  for (const card of cards) {
    const p = progressMap[card.id];
    if (!isCardStudied(p)) continue;
    studiedCount += 1;
    easeSum += p.easeFactor;
    totalLapses += p.lapses;
    if (p.intervalDays > 0) {
      reviewCards += 1;
      intervalSum += p.intervalDays;
    }
  }

  let totalStudyDays = 0;
  let allTimeReviews = 0;
  let earliestDateKey: string | null = null;

  for (const [key, rec] of Object.entries(dailyStats)) {
    if (!rec || rec.reviewed <= 0) continue;
    totalStudyDays += 1;
    allTimeReviews += rec.reviewed;
    if (!earliestDateKey || key < earliestDateKey) {
      earliestDateKey = key;
    }
  }

  return {
    studiedCount,
    avgEasePct: studiedCount > 0 ? Math.round((easeSum / studiedCount) * 100) : null,
    avgIntervalDays: reviewCards > 0 ? Math.round((intervalSum / reviewCards) * 10) / 10 : null,
    totalLapses,
    totalStudyDays,
    allTimeReviews,
    earliestDateKey,
  };
}

export interface HeatmapCell {
  dateKey: string;
  label: string;
  cardsCount: number;
  reviewsCount: number;
  level: 0 | 1 | 2 | 3 | 4;
  isToday: boolean;
  isFuture: boolean;
}

export interface HeatmapWeek {
  weekKey: string;
  monthLabel: string | null;
  days: HeatmapCell[];
}

export interface StudyHeatmapData {
  weeks: HeatmapWeek[];
  totalActiveDays: number;
  totalCards: number;
  totalReviews: number;
  todayKey: string;
}

/**
 * Builds an Anki-style Monday-aligned multi-week study heatmap ending on the current week.
 * Intensity levels (0..4) scale cleanly against the user's dailyGoal so reaching dailyGoal
 * lights up full intensity without being washed out by an outlier marathon day.
 */
export function buildStudyHeatmap(params: {
  dailyStats: DailyStatsMap;
  progressMap: Record<string, CardProgress>;
  dailyGoal: number;
  weeksCount?: number;
  nowMs?: number;
}): StudyHeatmapData {
  const { dailyStats, progressMap, dailyGoal, weeksCount = 12, nowMs = Date.now() } = params;
  const safeWeeks = Math.max(4, Math.min(26, weeksCount));
  const safeGoal = Math.max(1, dailyGoal);

  const todayKey = getLocalDateKey(nowMs);
  const todayDate = parseDateKey(todayKey) ?? new Date(nowMs);
  // Monday-based day index: Mon = 0, Tue = 1, ..., Sun = 6
  const mondayOffset = (todayDate.getDay() + 6) % 7;
  const currentWeekMonday = shiftDateKey(todayKey, -mondayOffset);
  const startKey = shiftDateKey(currentWeekMonday, -(safeWeeks - 1) * 7);

  const weeks: HeatmapWeek[] = [];
  let totalActiveDays = 0;
  let totalCards = 0;
  let totalReviews = 0;
  let lastLabeledMonth = -1;

  for (let w = 0; w < safeWeeks; w++) {
    const weekStartKey = shiftDateKey(startKey, w * 7);
    const weekStartDate = parseDateKey(weekStartKey);
    let monthLabel: string | null = null;
    if (weekStartDate) {
      const m = weekStartDate.getMonth();
      if (m !== lastLabeledMonth) {
        monthLabel = MONTH_SHORT[m];
        lastLabeledMonth = m;
      }
    }

    const days: HeatmapCell[] = [];
    for (let d = 0; d < 7; d++) {
      const dateKey = shiftDateKey(weekStartKey, d);
      const isFuture = dateKey > todayKey;
      const isToday = dateKey === todayKey;
      const rec = !isFuture ? dailyStats[dateKey] : undefined;
      const reviewsCount = rec?.reviewed ?? 0;
      const cardsCount = !isFuture
        ? getDayUniqueCardCount(dateKey, dailyStats, progressMap)
        : 0;

      if (!isFuture && (cardsCount > 0 || reviewsCount > 0)) {
        totalActiveDays += 1;
        totalCards += cardsCount;
        totalReviews += reviewsCount;
      }

      let level: 0 | 1 | 2 | 3 | 4 = 0;
      const activeMetric = Math.max(cardsCount, reviewsCount > 0 ? 1 : 0);
      if (!isFuture && activeMetric > 0) {
        const ratio = activeMetric / safeGoal;
        if (ratio >= 1) level = 4;
        else if (ratio >= 0.5) level = 3;
        else if (ratio >= 0.2) level = 2;
        else level = 1;
      }

      days.push({
        dateKey,
        label: formatShortDate(dateKey),
        cardsCount,
        reviewsCount,
        level,
        isToday,
        isFuture,
      });
    }

    weeks.push({
      weekKey: weekStartKey,
      monthLabel,
      days,
    });
  }

  return {
    weeks,
    totalActiveDays,
    totalCards,
    totalReviews,
    todayKey,
  };
}

