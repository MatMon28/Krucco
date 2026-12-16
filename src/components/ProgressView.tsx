import React, { useMemo, useState } from 'react';
import { ArrowRight, Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  buildStudyHeatmap,
  computeDeckHealth,
  computeLongestStreak,
  computePeriodAnalytics,
  formatRangeLabel,
  resolveDateRange,
  shiftDateKey,
  type ChartBucket,
  type HeatmapCell,
  type StatsRangePreset,
} from '../domain/analytics';
import {
  computeStreak,
  getDifficultCardIds,
  getLocalDateKey,
  getNext7DaysForecast,
  isCardLearning,
  isCardMastered,
} from '../domain/srs';
import type {
  Card,
  CardProgress,
  DailyStatsMap,
  LevelMeta,
  LevelNumber,
  Rating,
} from '../domain/types';
import { haptic } from '../utils/haptics';

interface ProgressViewProps {
  cards: Card[];
  levels: LevelMeta[];
  progressMap: Record<string, CardProgress>;
  dailyStats: DailyStatsMap;
  dailyGoal: number;
  todayCompletedCount?: number;
  todayTargetCount?: number;
  todayInProgressCount?: number;
  nowMs?: number;
  onStartDifficultSession?: (cardIds: string[]) => void;
}

const RANGE_OPTIONS: Array<{ value: StatsRangePreset; label: string }> = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
  { value: 'custom', label: 'Custom' },
];

const RATING_META: Array<{
  rating: Rating;
  label: string;
  tileClass: string;
  barClass: string;
}> = [
  { rating: 'again', label: 'Again', tileClass: 'rating-btn-again', barClass: 'swipe-fill-again' },
  { rating: 'hard', label: 'Hard', tileClass: 'rating-btn-hard', barClass: 'swipe-fill-hard' },
  { rating: 'good', label: 'Good', tileClass: 'rating-btn-good', barClass: 'swipe-fill-good' },
  { rating: 'easy', label: 'Easy', tileClass: 'rating-btn-easy', barClass: 'swipe-fill-easy' },
];

export const ProgressView: React.FC<ProgressViewProps> = React.memo(({
  cards,
  levels,
  progressMap,
  dailyStats,
  dailyGoal,
  todayCompletedCount,
  todayTargetCount,
  todayInProgressCount = 0,
  nowMs,
  onStartDifficultSession,
}) => {
  const [fallbackNow] = useState(() => Date.now());
  const now = nowMs ?? fallbackNow;
  const todayKey = useMemo(() => getLocalDateKey(now), [now]);

  const [rangePreset, setRangePreset] = useState<StatsRangePreset>('day');
  const [dayAnchor, setDayAnchor] = useState<string>(todayKey);
  const [customStart, setCustomStart] = useState<string>(() => shiftDateKey(todayKey, -13));
  const [customEnd, setCustomEnd] = useState<string>(todayKey);
  const [chartTab, setChartTab] = useState<'activity' | 'forecast'>('activity');
  const [chartMetric, setChartMetric] = useState<'cards' | 'reviews'>('cards');
  const [selectedBucketId, setSelectedBucketId] = useState<string | null>(null);
  const [selectedHeatmapDate, setSelectedHeatmapDate] = useState<string | null>(null);
  const [breakdownTab, setBreakdownTab] = useState<'level' | 'category'>('level');

  const heatmap = useMemo(
    () =>
      buildStudyHeatmap({
        dailyStats,
        progressMap,
        dailyGoal,
        weeksCount: 12,
        nowMs: now,
      }),
    [dailyStats, progressMap, dailyGoal, now]
  );

  const selectedHeatmapCell = useMemo<HeatmapCell | null>(() => {
    const targetKey = selectedHeatmapDate ?? heatmap.todayKey;
    for (const week of heatmap.weeks) {
      for (const day of week.days) {
        if (day.dateKey === targetKey) return day;
      }
    }
    return null;
  }, [heatmap, selectedHeatmapDate]);

  const activeRange = useMemo(
    () =>
      resolveDateRange(rangePreset, {
        anchorDateKey: dayAnchor,
        customStart,
        customEnd,
        nowMs: now,
      }),
    [rangePreset, dayAnchor, customStart, customEnd, now]
  );

  const period = useMemo(
    () =>
      computePeriodAnalytics({
        dailyStats,
        progressMap,
        startKey: activeRange.startKey,
        endKey: activeRange.endKey,
        nowMs: now,
      }),
    [dailyStats, progressMap, activeRange, now]
  );

  // In Day mode, show a 7-day context window ending on the selected day (or today) for the bar chart
  const dayContextPeriod = useMemo(() => {
    if (rangePreset !== 'day') return null;
    const endKey = activeRange.endKey;
    const startKey = shiftDateKey(endKey, -6);
    return computePeriodAnalytics({
      dailyStats,
      progressMap,
      startKey,
      endKey,
      nowMs: now,
    });
  }, [rangePreset, activeRange.endKey, dailyStats, progressMap, now]);

  const streak = useMemo(() => computeStreak(dailyStats, now), [dailyStats, now]);
  const longestStreak = useMemo(() => computeLongestStreak(dailyStats), [dailyStats]);
  const deckHealth = useMemo(
    () => computeDeckHealth(cards, progressMap, dailyStats),
    [cards, progressMap, dailyStats]
  );
  const next7Days = useMemo(
    () => (chartTab === 'forecast' ? getNext7DaysForecast(cards, progressMap, now) : []),
    [chartTab, cards, progressMap, now]
  );
  const difficultCardIds = useMemo(
    () => getDifficultCardIds(cards, progressMap),
    [cards, progressMap]
  );

  const { maturityTotals, levelBreakdown } = useMemo(() => {
    let mastered = 0;
    let learning = 0;
    let unseen = 0;
    const byLevel: Record<LevelNumber, { total: number; mastered: number; inProgress: number }> = {
      1: { total: 0, mastered: 0, inProgress: 0 },
      2: { total: 0, mastered: 0, inProgress: 0 },
      3: { total: 0, mastered: 0, inProgress: 0 },
      4: { total: 0, mastered: 0, inProgress: 0 },
    };

    for (const c of cards) {
      const p = progressMap[c.id];
      const bucket = byLevel[c.level];
      if (bucket) bucket.total += 1;
      if (isCardMastered(p)) {
        mastered += 1;
        if (bucket) bucket.mastered += 1;
      } else if (isCardLearning(p)) {
        learning += 1;
        if (bucket) bucket.inProgress += 1;
      } else {
        unseen += 1;
      }
    }

    const levelMetaMap = new Map(levels.map((l) => [l.level, l.name]));
    return {
      maturityTotals: { mastered, learning, unseen },
      levelBreakdown: ([1, 2, 3, 4] as LevelNumber[]).map((lvl) => ({
        level: lvl,
        name: levelMetaMap.get(lvl) || `Level ${lvl}`,
        total: byLevel[lvl].total,
        mastered: byLevel[lvl].mastered,
        inProgress: byLevel[lvl].inProgress,
      })),
    };
  }, [cards, levels, progressMap]);

  const categoryBreakdown = useMemo(() => {
    if (breakdownTab !== 'category') return [];
    const map = new Map<
      string,
      { id: string; nameEn: string; total: number; mastered: number; learning: number }
    >();
    for (const c of cards) {
      let item = map.get(c.category);
      if (!item) {
        item = { id: c.category, nameEn: c.categoryNameEn, total: 0, mastered: 0, learning: 0 };
        map.set(c.category, item);
      }
      item.total += 1;
      const p = progressMap[c.id];
      if (isCardMastered(p)) item.mastered += 1;
      else if (isCardLearning(p)) item.learning += 1;
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [breakdownTab, cards, progressMap]);

  const chartSource = rangePreset === 'day' && dayContextPeriod ? dayContextPeriod : period;
  const chartBuckets = chartSource.chartBuckets;
  const maxBarValue = useMemo(() => {
    const values = chartBuckets.map((b) => (chartMetric === 'cards' ? b.uniqueCards : b.reviewed));
    return Math.max(5, ...values);
  }, [chartBuckets, chartMetric]);

  const selectedBucket: ChartBucket | null = useMemo(() => {
    if (!selectedBucketId) return null;
    return chartBuckets.find((b) => b.id === selectedBucketId) ?? null;
  }, [chartBuckets, selectedBucketId]);

  const forecastTotal = useMemo(
    () => next7Days.reduce((sum, d) => sum + d.dueCount, 0),
    [next7Days]
  );
  const maxForecastCount = Math.max(5, ...next7Days.map((d) => d.dueCount));

  const totalCards = Math.max(1, cards.length);
  const masteredWidth = (maturityTotals.mastered / totalCards) * 100;
  const learningWidth = (maturityTotals.learning / totalCards) * 100;
  const rangeLabel = formatRangeLabel(activeRange.startKey, activeRange.endKey, todayKey);
  const isViewingToday = rangePreset === 'day' && activeRange.startKey === todayKey;

  const handleSelectRange = (next: StatsRangePreset) => {
    haptic('light');
    setRangePreset(next);
    setSelectedBucketId(null);
  };

  const handleApplyQuickCustom = (daysBack: number | 'all') => {
    haptic('light');
    setSelectedBucketId(null);
    if (daysBack === 'all') {
      setCustomStart(deckHealth.earliestDateKey || shiftDateKey(todayKey, -29));
      setCustomEnd(todayKey);
      return;
    }
    setCustomStart(shiftDateKey(todayKey, -(daysBack - 1)));
    setCustomEnd(todayKey);
  };

  const showBucketLabelsEvery = chartBuckets.length > 16 ? 5 : chartBuckets.length > 10 ? 2 : 1;

  return (
    <main className="mx-auto w-full max-w-4xl px-4 sm:px-6 pt-5 pb-28 md:py-10">
      {/* Header */}
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
            Progress
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm text-[var(--text-muted)] tabular-nums">
            {deckHealth.studiedCount} of {cards.length} terms studied · {rangeLabel}
          </p>
        </div>
      </div>

      {/* Timeframe Switcher (Day | Week | Month | Custom) */}
      <section aria-label="Timeframe filter" className="mt-4 space-y-2.5">
        <div
          role="group"
          aria-label="Stats timeframe"
          data-testid="stats-range-switcher"
          className="grid grid-cols-4 sm:inline-flex rounded-xl bg-[var(--bg-subtle)] p-1"
        >
          {RANGE_OPTIONS.map((opt) => {
            const active = rangePreset === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => handleSelectRange(opt.value)}
                aria-pressed={active}
                data-testid={`range-tab-${opt.value}`}
                className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors min-h-[38px] whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Day Navigator Bar */}
        {rangePreset === 'day' && (
          <div
            data-testid="day-navigator"
            className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2"
          >
            <button
              type="button"
              onClick={() => {
                haptic('light');
                setDayAnchor((prev) => shiftDateKey(prev, -1));
                setSelectedBucketId(null);
              }}
              aria-label="Previous day"
              data-testid="day-prev-btn"
              className="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer shrink-0"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2 min-w-0">
              <Calendar className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
              <span
                data-testid="active-range-label"
                className="text-xs sm:text-sm font-semibold text-[var(--text-primary)] truncate"
              >
                {rangeLabel}
              </span>
              {!isViewingToday && (
                <button
                  type="button"
                  onClick={() => {
                    haptic('light');
                    setDayAnchor(todayKey);
                    setSelectedBucketId(null);
                  }}
                  className="rounded-lg bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft-hover)] cursor-pointer shrink-0"
                >
                  Today
                </button>
              )}
            </div>

            <button
              type="button"
              disabled={isViewingToday}
              onClick={() => {
                haptic('light');
                setDayAnchor((prev) => {
                  const next = shiftDateKey(prev, 1);
                  return next > todayKey ? todayKey : next;
                });
                setSelectedBucketId(null);
              }}
              aria-label="Next day"
              data-testid="day-next-btn"
              className="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer shrink-0"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Custom Date Range Controls */}
        {rangePreset === 'custom' && (
          <div
            data-testid="custom-range-controls"
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 space-y-2.5"
          >
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="stats-custom-start"
                  className="block text-[11px] font-medium text-[var(--text-muted)] mb-1"
                >
                  From
                </label>
                <input
                  id="stats-custom-start"
                  type="date"
                  max={todayKey}
                  value={customStart}
                  onChange={(e) => {
                    if (e.target.value) {
                      setCustomStart(e.target.value);
                      setSelectedBucketId(null);
                    }
                  }}
                  data-testid="custom-start-input"
                  className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs font-mono-num font-medium text-[var(--text-primary)] min-h-[40px]"
                />
              </div>
              <div>
                <label
                  htmlFor="stats-custom-end"
                  className="block text-[11px] font-medium text-[var(--text-muted)] mb-1"
                >
                  To
                </label>
                <input
                  id="stats-custom-end"
                  type="date"
                  max={todayKey}
                  value={customEnd}
                  onChange={(e) => {
                    if (e.target.value) {
                      setCustomEnd(e.target.value);
                      setSelectedBucketId(null);
                    }
                  }}
                  data-testid="custom-end-input"
                  className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs font-mono-num font-medium text-[var(--text-primary)] min-h-[40px]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleApplyQuickCustom(14)}
                className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] min-h-[32px] cursor-pointer"
              >
                Last 14d
              </button>
              <button
                type="button"
                onClick={() => handleApplyQuickCustom(90)}
                data-testid="custom-preset-90d"
                className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] min-h-[32px] cursor-pointer"
              >
                Last 90d
              </button>
              <button
                type="button"
                onClick={() => handleApplyQuickCustom('all')}
                data-testid="custom-preset-all"
                className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] min-h-[32px] cursor-pointer"
              >
                All time
              </button>
              <span className="ml-auto font-mono-num text-[11px] text-[var(--text-muted)]">
                {period.dayCount}d · {period.activeDays} active
              </span>
            </div>
          </div>
        )}
      </section>

      {/* Period Summary KPI Strip (Cards vs Reviews clearly separated) */}
      <section aria-label="Period metrics" className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <p className="text-xs text-[var(--text-muted)]">Cards studied</p>
          <p
            data-testid="kpi-cards-value"
            className="mt-1 font-display tabular-nums text-xl sm:text-2xl font-bold text-[var(--text-primary)]"
          >
            {rangePreset === 'day' && dayAnchor === todayKey && todayCompletedCount !== undefined
              ? todayCompletedCount
              : period.uniqueCardsStudied}
            {rangePreset === 'day' && (
              <span className="text-xs font-normal text-[var(--text-muted)]">
                {' '}/{' '}
                {dayAnchor === todayKey && todayTargetCount !== undefined
                  ? todayTargetCount
                  : dailyGoal}
              </span>
            )}
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--text-muted)] tabular-nums truncate">
            {rangePreset === 'day'
              ? dayAnchor === todayKey && todayInProgressCount > 0
                ? `+${period.totalNewLearned} new · ${todayInProgressCount} learning`
                : `+${period.totalNewLearned} new learned`
              : `${period.activeDays} of ${period.dayCount} active days`}
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <p className="text-xs text-[var(--text-muted)]">Total reviews</p>
          <p
            data-testid="kpi-reviews-value"
            className="mt-1 font-display tabular-nums text-xl sm:text-2xl font-bold text-[var(--text-primary)]"
          >
            {period.totalReviews}
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--text-muted)] tabular-nums truncate">
            {rangePreset === 'day'
              ? period.uniqueCardsStudied > 0
                ? `${(period.totalReviews / period.uniqueCardsStudied).toFixed(1)}× per card`
                : 'No repeats yet'
              : period.activeDays > 0
                ? `${period.avgReviewsPerActiveDay}/active day`
                : 'No activity'}
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <p className="text-xs text-[var(--text-muted)]">Recall rate</p>
          <p
            data-testid="kpi-recall-value"
            className="mt-1 font-display tabular-nums text-xl sm:text-2xl font-bold text-[var(--text-primary)]"
          >
            {period.recallPct !== null ? `${period.recallPct}%` : '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--text-muted)] tabular-nums truncate">
            {period.totalReviews > 0
              ? `${period.totalPassed} / ${period.totalReviews} passed`
              : 'No reviews yet'}
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <p className="text-xs text-[var(--text-muted)]">Streak</p>
          <p className="mt-1 font-display tabular-nums text-xl sm:text-2xl font-bold text-[var(--text-primary)]">
            {streak}{' '}
            <span className="text-xs font-normal text-[var(--text-muted)]">
              {streak === 1 ? 'day' : 'days'}
            </span>
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--text-muted)] tabular-nums truncate">
            Best {longestStreak} {longestStreak === 1 ? 'day' : 'days'}
          </p>
        </div>
      </section>

      {/* Answer Ratings Breakdown (Again / Hard / Good / Easy) */}
      <section
        aria-label="Answer rating breakdown"
        data-testid="rating-breakdown-card"
        className="mt-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
      >
        <div className="flex items-baseline justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-bold text-[var(--text-primary)]">
              Answer Buttons
            </h2>
            <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
              {period.ratedReviewsTotal > 0
                ? `${period.ratedReviewsTotal} ${period.ratedReviewsTotal === 1 ? 'press' : 'presses'} · ${rangeLabel}`
                : `No button presses recorded in ${rangeLabel}`}
            </p>
          </div>
          {period.peakDay && rangePreset !== 'day' && (
            <span className="text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
              Peak {period.peakDay.shortDate} ({period.peakDay.reviewed})
            </span>
          )}
        </div>

        {/* Proportional 4-Color Stacked Bar */}
        <div
          className="mt-3.5 flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--ring-track)]"
          role="img"
          aria-label={`Again ${period.ratings.again}, Hard ${period.ratings.hard}, Good ${period.ratings.good}, Easy ${period.ratings.easy}`}
        >
          {period.ratedReviewsTotal > 0 &&
            RATING_META.map((item) => {
              const count = period.ratings[item.rating];
              if (count <= 0) return null;
              const widthPct = (count / period.ratedReviewsTotal) * 100;
              return (
                <div
                  key={item.rating}
                  className={`h-full transition-all duration-300 ${item.barClass}`}
                  style={{ width: `${widthPct}%` }}
                />
              );
            })}
        </div>

        {/* 4 Semantic Rating Tiles */}
        <div className="mt-3.5 grid grid-cols-4 gap-2 sm:gap-3">
          {RATING_META.map((item) => {
            const count = period.ratings[item.rating];
            const pct = period.ratingPercents[item.rating];
            return (
              <div
                key={item.rating}
                data-testid={`rating-stat-${item.rating}`}
                className={`rounded-xl border px-2 py-2.5 sm:px-3 sm:py-3 text-center ${item.tileClass}`}
              >
                <div className="text-[11px] sm:text-xs font-semibold">{item.label}</div>
                <div
                  data-testid={`rating-count-${item.rating}`}
                  className="mt-1 font-display tabular-nums text-lg sm:text-xl font-bold leading-none"
                >
                  {count}
                </div>
                <div className="mt-1 font-mono-num text-[10px] sm:text-[11px] opacity-85">
                  {period.ratedReviewsTotal > 0 ? `${pct}%` : '—'}
                </div>
              </div>
            );
          })}
        </div>

        {period.untrackedRatingReviews > 0 && (
          <p className="mt-2.5 text-[11px] text-[var(--text-muted)]">
            {period.untrackedRatingReviews} earlier{' '}
            {period.untrackedRatingReviews === 1 ? 'review was' : 'reviews were'} logged before
            per-button tracking was enabled.
          </p>
        )}
      </section>

      {/* Conditional Difficult / Leech Cards Drill */}
      {difficultCardIds.length > 0 && onStartDifficultSession && (
        <button
          type="button"
          onClick={() => onStartDifficultSession(difficultCardIds)}
          data-testid="difficult-cards-btn"
          className="mt-4 flex w-full items-center justify-between gap-3 rounded-2xl border border-[var(--accent)]/40 bg-[var(--accent-soft)]/50 px-4 py-3.5 text-left transition-colors hover:bg-[var(--accent-soft)] min-h-[54px] cursor-pointer"
        >
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              Difficult cards ({difficultCardIds.length})
            </p>
            <p className="text-xs text-[var(--text-muted)]">
              Repeated lapses or low ease · drill hardest first
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] shrink-0">
            <span>Study</span>
            <ArrowRight className="w-4 h-4" />
          </span>
        </button>
      )}

      {/* Activity / Forecast Chart + Deck Maturity & Health */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section
          aria-label={chartTab === 'activity' ? 'Study activity chart' : '7-day upcoming forecast'}
          className="lg:col-span-7 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold text-[var(--text-primary)]">
                {chartTab === 'activity' ? 'Activity' : 'Forecast'}
              </h2>
              <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
                {chartTab === 'activity'
                  ? rangePreset === 'day'
                    ? '7-day context · tap any bar to switch day'
                    : chartSource.chartGranularity === 'day'
                      ? `${chartSource.dayCount} days · tap any bar for details`
                      : chartSource.chartGranularity === 'week'
                        ? `Grouped by week · tap a bar for details`
                        : `Grouped by month · tap a bar for details`
                  : `${forecastTotal} due next 7 days`}
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              {chartTab === 'activity' && (
                <div
                  role="group"
                  aria-label="Chart metric"
                  data-testid="chart-metric-toggle"
                  className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-0.5 shrink-0"
                >
                  <button
                    type="button"
                    onClick={() => setChartMetric('cards')}
                    aria-pressed={chartMetric === 'cards'}
                    className={`rounded-lg px-2 py-1 text-[11px] font-semibold min-h-[28px] whitespace-nowrap cursor-pointer ${
                      chartMetric === 'cards'
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    Cards
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartMetric('reviews')}
                    aria-pressed={chartMetric === 'reviews'}
                    className={`rounded-lg px-2 py-1 text-[11px] font-semibold min-h-[28px] whitespace-nowrap cursor-pointer ${
                      chartMetric === 'reviews'
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    Reviews
                  </button>
                </div>
              )}

              <div
                role="group"
                aria-label="Chart view"
                className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-0.5 shrink-0"
              >
                <button
                  type="button"
                  onClick={() => setChartTab('activity')}
                  aria-pressed={chartTab === 'activity'}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold min-h-[28px] whitespace-nowrap cursor-pointer ${
                    chartTab === 'activity'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  History
                </button>
                <button
                  type="button"
                  onClick={() => setChartTab('forecast')}
                  aria-pressed={chartTab === 'forecast'}
                  data-testid="forecast-tab-btn"
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold min-h-[28px] whitespace-nowrap cursor-pointer ${
                    chartTab === 'forecast'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  Next 7d
                </button>
              </div>
            </div>
          </div>

          {chartTab === 'activity' ? (
            <>
              <div
                data-testid="activity-chart"
                className="mt-4 flex items-end gap-1 sm:gap-1.5 h-32 pt-2"
              >
                {chartBuckets.map((bucket, idx) => {
                  const val = chartMetric === 'cards' ? bucket.uniqueCards : bucket.reviewed;
                  const heightPct = val > 0 ? Math.max(12, Math.round((val / maxBarValue) * 86)) : 5;
                  const isFocused =
                    rangePreset === 'day'
                      ? bucket.dateKey === activeRange.startKey
                      : selectedBucketId === bucket.id;
                  const showLabel =
                    idx === chartBuckets.length - 1 || idx % showBucketLabelsEvery === 0;

                  return (
                    <button
                      key={bucket.id}
                      type="button"
                      onClick={() => {
                        haptic('light');
                        if (rangePreset === 'day') {
                          setDayAnchor(bucket.dateKey);
                        } else {
                          setSelectedBucketId((prev) => (prev === bucket.id ? null : bucket.id));
                        }
                      }}
                      aria-label={`${bucket.rangeLabel}: ${bucket.uniqueCards} cards, ${bucket.reviewed} reviews`}
                      title={`${bucket.rangeLabel}: ${bucket.uniqueCards} cards · ${bucket.reviewed} reviews`}
                      className="flex-1 min-w-0 flex flex-col items-center justify-end h-full gap-1 cursor-pointer group focus-visible:outline-2"
                    >
                      <div className="w-full flex-1 flex flex-col items-center justify-end gap-0.5">
                        {chartBuckets.length <= 10 && val > 0 && (
                          <span className="font-mono-num text-[10px] font-semibold text-[var(--text-secondary)] leading-none">
                            {val}
                          </span>
                        )}
                        <div
                          className={`w-full rounded-t-sm transition-all duration-200 ${
                            val === 0
                              ? 'bg-[var(--ring-track)]'
                              : isFocused || (rangePreset !== 'day' && bucket.isCurrent)
                                ? 'bg-[var(--accent)]'
                                : 'bg-[var(--accent)]/60 group-hover:bg-[var(--accent)]/85'
                          }`}
                          style={{ height: `${heightPct}%` }}
                        />
                      </div>
                      <span
                        className={`text-[10px] leading-none truncate max-w-full ${
                          isFocused || bucket.isCurrent
                            ? 'font-bold text-[var(--accent)]'
                            : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {showLabel ? bucket.label : '\u00A0'}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Selected Bar Inspection Pill (for Week / Month / Custom) */}
              {selectedBucket && rangePreset !== 'day' && (
                <div
                  data-testid="selected-bucket-detail"
                  className="mt-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2 tabular-nums"
                >
                  <span className="font-semibold text-[var(--text-primary)]">
                    {selectedBucket.rangeLabel}
                  </span>
                  <span className="text-[var(--text-secondary)]">
                    {selectedBucket.uniqueCards} cards · {selectedBucket.reviewed} reviews
                    {selectedBucket.ratings.again +
                      selectedBucket.ratings.hard +
                      selectedBucket.ratings.good +
                      selectedBucket.ratings.easy >
                      0 && (
                      <>
                        {' '}
                        · A:{selectedBucket.ratings.again} H:{selectedBucket.ratings.hard} G:
                        {selectedBucket.ratings.good} E:{selectedBucket.ratings.easy}
                      </>
                    )}
                  </span>
                </div>
              )}
            </>
          ) : (
            <div
              className="mt-4 grid grid-cols-7 gap-2 items-end h-32 pt-1"
              data-testid="forecast-chart"
            >
              {next7Days.map((day) => {
                const heightPct =
                  day.dueCount > 0
                    ? Math.max(16, Math.round((day.dueCount / maxForecastCount) * 82))
                    : 6;
                return (
                  <div
                    key={day.dateKey}
                    className="flex flex-col items-center justify-end h-full gap-1.5"
                    title={`${day.dateKey}: ${day.dueCount} due`}
                  >
                    <div className="w-full flex-1 flex flex-col items-center justify-end gap-1">
                      {day.dueCount > 0 && (
                        <span className="font-mono-num text-[10px] font-semibold text-[var(--text-secondary)] leading-none">
                          {day.dueCount}
                        </span>
                      )}
                      <div
                        className={`w-full rounded-t-md transition-all duration-300 ${
                          day.dueCount === 0
                            ? 'bg-[var(--ring-track)]'
                            : day.isToday
                              ? 'bg-[var(--accent)]'
                              : 'bg-[var(--accent)]/60'
                        }`}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span
                      className={`text-[10px] leading-none ${
                        day.isToday
                          ? 'font-bold text-[var(--accent)]'
                          : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {day.dayLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Deck Maturity & Anki Health */}
        <section
          aria-label="Deck maturity and health"
          className="lg:col-span-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 flex flex-col justify-between"
        >
          <div>
            <div className="flex items-baseline justify-between">
              <h2 className="font-display text-sm font-bold text-[var(--text-primary)]">
                Deck Health
              </h2>
              <span className="text-xs text-[var(--text-muted)]">21d+ = mastered</span>
            </div>

            <div
              className="mt-4 flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--ring-track)]"
              role="img"
              aria-label={`${maturityTotals.mastered} mastered, ${maturityTotals.learning} learning, ${maturityTotals.unseen} new`}
            >
              {masteredWidth > 0 && (
                <div
                  className="h-full swipe-fill-good"
                  style={{ width: `${masteredWidth}%` }}
                />
              )}
              {learningWidth > 0 && (
                <div
                  className="h-full bg-[var(--accent)]"
                  style={{ width: `${learningWidth}%` }}
                />
              )}
            </div>

            <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
              <div>
                <dt className="text-[11px] text-[var(--text-muted)]">Mastered</dt>
                <dd className="mt-0.5 font-display tabular-nums text-sm font-bold text-[var(--text-primary)]">
                  {maturityTotals.mastered}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-[var(--text-muted)]">Learning</dt>
                <dd className="mt-0.5 font-display tabular-nums text-sm font-bold text-[var(--text-primary)]">
                  {maturityTotals.learning}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-[var(--text-muted)]">New</dt>
                <dd className="mt-0.5 font-display tabular-nums text-sm font-bold text-[var(--text-primary)]">
                  {maturityTotals.unseen}
                </dd>
              </div>
            </dl>
          </div>

          <dl className="mt-5 pt-4 border-t border-[var(--border-subtle)] grid grid-cols-2 gap-y-2.5 gap-x-4 text-xs">
            <div className="flex items-baseline justify-between gap-2">
              <dt className="text-[var(--text-muted)]">Avg ease</dt>
              <dd className="font-mono-num font-semibold text-[var(--text-primary)]">
                {deckHealth.avgEasePct !== null ? `${deckHealth.avgEasePct}%` : '—'}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <dt className="text-[var(--text-muted)]">Avg interval</dt>
              <dd className="font-mono-num font-semibold text-[var(--text-primary)]">
                {deckHealth.avgIntervalDays !== null ? `${deckHealth.avgIntervalDays}d` : '—'}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <dt className="text-[var(--text-muted)]">Total lapses</dt>
              <dd className="font-mono-num font-semibold text-[var(--text-primary)]">
                {deckHealth.totalLapses}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <dt className="text-[var(--text-muted)]">Study days</dt>
              <dd className="font-mono-num font-semibold text-[var(--text-primary)]">
                {deckHealth.totalStudyDays}
              </dd>
            </div>
          </dl>
        </section>
      </div>

      {/* Anki-Style 12-Week Study Heatmap */}
      <section
        aria-label="12-week study heatmap"
        data-testid="study-heatmap"
        className="mt-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-bold text-[var(--text-primary)]">
              Study Heatmap
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)] tabular-nums">
              {heatmap.totalActiveDays} active {heatmap.totalActiveDays === 1 ? 'day' : 'days'} ·{' '}
              {heatmap.totalCards} {heatmap.totalCards === 1 ? 'card' : 'cards'} in the last 12 weeks
            </p>
          </div>
          {selectedHeatmapCell && (
            <p
              data-testid="heatmap-selected-detail"
              className="font-mono-num text-[11px] font-medium text-[var(--text-secondary)] bg-[var(--bg-subtle)] rounded-lg px-2.5 py-1"
            >
              {selectedHeatmapCell.isToday ? 'Today' : selectedHeatmapCell.label}:{' '}
              <span className="text-[var(--text-primary)] font-semibold">
                {selectedHeatmapCell.cardsCount}
              </span>{' '}
              {selectedHeatmapCell.cardsCount === 1 ? 'card' : 'cards'}
              {selectedHeatmapCell.reviewsCount > selectedHeatmapCell.cardsCount
                ? ` · ${selectedHeatmapCell.reviewsCount} rev`
                : ''}
            </p>
          )}
        </div>

        {/* 12-Week × 7-Day Grid (Mon–Sun rows, fits 390px cleanly without horizontal overflow) */}
        <div className="mt-4 flex gap-2">
          <div
            aria-hidden="true"
            className="grid grid-rows-7 gap-1 pt-4 text-[10px] text-[var(--text-muted)] shrink-0 leading-none select-none"
          >
            <span className="flex items-center">Mon</span>
            <span className="flex items-center" />
            <span className="flex items-center">Wed</span>
            <span className="flex items-center" />
            <span className="flex items-center">Fri</span>
            <span className="flex items-center" />
            <span className="flex items-center">Sun</span>
          </div>

          <div className="flex-1 min-w-0">
            <div className="grid grid-cols-12 gap-1 mb-1 h-3 items-end">
              {heatmap.weeks.map((week) => (
                <span
                  key={week.weekKey}
                  className="text-[10px] text-[var(--text-muted)] leading-none truncate"
                >
                  {week.monthLabel ?? ''}
                </span>
              ))}
            </div>

            <div className="grid grid-cols-12 gap-1">
              {heatmap.weeks.map((week) => (
                <div key={week.weekKey} className="grid grid-rows-7 gap-1">
                  {week.days.map((day) => {
                    const isSelected = selectedHeatmapCell?.dateKey === day.dateKey;
                    const levelClass = `heatmap-cell-${day.level}`;
                    return (
                      <button
                        key={day.dateKey}
                        type="button"
                        disabled={day.isFuture}
                        onClick={() => {
                          haptic('light');
                          setSelectedHeatmapDate(day.dateKey);
                        }}
                        aria-label={`${day.label}: ${day.cardsCount} cards studied`}
                        title={`${day.label}: ${day.cardsCount} cards (${day.reviewsCount} reviews)`}
                        className={`aspect-square w-full rounded-[4px] transition-transform ${
                          day.isFuture
                            ? 'opacity-25 bg-[var(--ring-track)] cursor-default'
                            : `${levelClass} cursor-pointer hover:scale-110`
                        } ${
                          isSelected
                            ? 'ring-2 ring-[var(--text-primary)] ring-offset-1 ring-offset-[var(--bg-surface)]'
                            : day.isToday
                              ? 'ring-1 ring-[var(--accent)]'
                              : ''
                        }`}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between text-[11px] text-[var(--text-muted)]">
          <span>Tap any day to inspect</span>
          <div className="flex items-center gap-1" aria-hidden="true">
            <span className="mr-0.5">Less</span>
            <span className="h-2.5 w-2.5 rounded-[3px] heatmap-cell-0" />
            <span className="h-2.5 w-2.5 rounded-[3px] heatmap-cell-1" />
            <span className="h-2.5 w-2.5 rounded-[3px] heatmap-cell-2" />
            <span className="h-2.5 w-2.5 rounded-[3px] heatmap-cell-3" />
            <span className="h-2.5 w-2.5 rounded-[3px] heatmap-cell-4" />
            <span className="ml-0.5">More</span>
          </div>
        </div>
      </section>

      {/* Clean Read-Only Mastery Breakdown (By Level | By Category) */}
      <section
        aria-label="Mastery breakdown"
        className="mt-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-sm font-bold text-[var(--text-primary)]">Breakdown</h2>
          <div
            role="group"
            aria-label="Breakdown view"
            className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-0.5"
          >
            <button
              type="button"
              onClick={() => setBreakdownTab('level')}
              aria-pressed={breakdownTab === 'level'}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold min-h-[32px] cursor-pointer ${
                breakdownTab === 'level'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              Levels
            </button>
            <button
              type="button"
              onClick={() => setBreakdownTab('category')}
              aria-pressed={breakdownTab === 'category'}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold min-h-[32px] cursor-pointer ${
                breakdownTab === 'category'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              Categories
            </button>
          </div>
        </div>

        {breakdownTab === 'level' ? (
          <div className="mt-4 space-y-3">
            {levelBreakdown.map((item) => {
              const pct =
                item.total > 0
                  ? Math.round(((item.mastered + item.inProgress * 0.4) / item.total) * 100)
                  : 0;
              return (
                <div key={item.level}>
                  <div className="flex items-baseline justify-between gap-2 text-xs sm:text-sm">
                    <span className="font-medium text-[var(--text-primary)] truncate">
                      L{item.level} · {item.name}
                    </span>
                    <span className="font-mono-num text-xs text-[var(--text-muted)] shrink-0">
                      {item.mastered}/{item.total}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full rounded-full bg-[var(--ring-track)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="mt-4 space-y-2.5 max-h-96 overflow-y-auto pr-1">
            {categoryBreakdown.map((item) => {
              const activePct =
                item.total > 0
                  ? Math.round(((item.mastered + item.learning * 0.4) / item.total) * 100)
                  : 0;
              return (
                <div key={item.id}>
                  <div className="flex items-start justify-between gap-2 text-xs sm:text-sm">
                    <span className="font-medium leading-snug text-[var(--text-primary)] line-clamp-2">
                      {item.nameEn}
                    </span>
                    <span className="font-mono-num text-xs text-[var(--text-muted)] shrink-0">
                      {item.mastered}/{item.total}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full rounded-full bg-[var(--ring-track)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
                      style={{ width: `${activePct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
});
