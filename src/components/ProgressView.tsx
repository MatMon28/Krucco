import React, { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import {
  computeStreak,
  getDifficultCardIds,
  getLast14DaysStats,
  getNext7DaysForecast,
  getTodayRecord,
  isCardLearning,
  isCardMastered,
} from '../domain/srs';
import type { Card, CardProgress, DailyStatsMap, LevelMeta, LevelNumber } from '../domain/types';

interface ProgressViewProps {
  cards: Card[];
  levels: LevelMeta[];
  progressMap: Record<string, CardProgress>;
  dailyStats: DailyStatsMap;
  onStartDifficultSession?: (cardIds: string[]) => void;
}

export const ProgressView: React.FC<ProgressViewProps> = ({
  cards,
  levels,
  progressMap,
  dailyStats,
  onStartDifficultSession,
}) => {
  const [breakdownTab, setBreakdownTab] = useState<'level' | 'category'>('level');
  const [chartTab, setChartTab] = useState<'history' | 'forecast'>('history');

  const now = Date.now();
  const streak = useMemo(() => computeStreak(dailyStats, now), [dailyStats, now]);
  const today = useMemo(() => getTodayRecord(dailyStats, now), [dailyStats, now]);
  const last14Days = useMemo(() => getLast14DaysStats(dailyStats, now), [dailyStats, now]);
  const next7Days = useMemo(
    () => getNext7DaysForecast(cards, progressMap, now),
    [cards, progressMap, now]
  );
  const difficultCardIds = useMemo(
    () => getDifficultCardIds(cards, progressMap),
    [cards, progressMap]
  );

  const totals = useMemo(() => {
    let mastered = 0;
    let learning = 0;
    let unseen = 0;

    for (const c of cards) {
      const p = progressMap[c.id];
      if (isCardMastered(p)) mastered += 1;
      else if (isCardLearning(p)) learning += 1;
      else unseen += 1;
    }

    let totalReviewed = 0;
    let totalPassed = 0;
    for (const rec of Object.values(dailyStats)) {
      totalReviewed += rec.reviewed;
      totalPassed += rec.passed;
    }

    const retentionPct = totalReviewed > 0 ? Math.round((totalPassed / totalReviewed) * 100) : null;
    return { mastered, learning, unseen, totalReviewed, retentionPct };
  }, [cards, progressMap, dailyStats]);

  const maxDayCount = Math.max(10, ...last14Days.map((d) => d.reviewed));
  const forecastTotal = useMemo(
    () => next7Days.reduce((sum, d) => sum + d.dueCount, 0),
    [next7Days]
  );
  const maxForecastCount = Math.max(5, ...next7Days.map((d) => d.dueCount));

  const levelBreakdown = useMemo(() => {
    return ([1, 2, 3, 4] as LevelNumber[]).map((lvl) => {
      const subset = cards.filter((c) => c.level === lvl);
      const mastered = subset.filter((c) => isCardMastered(progressMap[c.id])).length;
      const inProgress = subset.filter((c) => isCardLearning(progressMap[c.id])).length;
      const meta = levels.find((l) => l.level === lvl);
      return {
        level: lvl,
        name: meta?.name || `Level ${lvl}`,
        total: subset.length,
        mastered,
        inProgress,
      };
    });
  }, [cards, levels, progressMap]);

  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, { nameEn: string; total: number; mastered: number; learning: number }>();
    for (const c of cards) {
      let item = map.get(c.category);
      if (!item) {
        item = { nameEn: c.categoryNameEn, total: 0, mastered: 0, learning: 0 };
        map.set(c.category, item);
      }
      item.total += 1;
      const p = progressMap[c.id];
      if (isCardMastered(p)) item.mastered += 1;
      else if (isCardLearning(p)) item.learning += 1;
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [cards, progressMap]);

  const totalCards = Math.max(1, cards.length);
  const masteredWidth = (totals.mastered / totalCards) * 100;
  const learningWidth = (totals.learning / totalCards) * 100;

  return (
    <main className="mx-auto w-full max-w-4xl px-4 sm:px-6 pt-5 pb-28 md:py-10">
      <div className="flex items-baseline justify-between gap-3">
        <h1 className="font-display text-2xl md:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
          Progress
        </h1>
        <p className="text-xs sm:text-sm text-[var(--text-muted)] tabular-nums">
          {cards.length} terms
        </p>
      </div>

      {/* Compact 2x2 / 4-Column Quiet KPI Strip */}
      <section aria-label="Key metrics" className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <p className="text-xs text-[var(--text-muted)]">Streak</p>
          <p className="mt-1 font-display tabular-nums text-xl sm:text-2xl font-bold text-[var(--text-primary)]">
            {streak} <span className="text-xs font-normal text-[var(--text-muted)]">{streak === 1 ? 'day' : 'days'}</span>
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <p className="text-xs text-[var(--text-muted)]">Today</p>
          <p className="mt-1 font-display tabular-nums text-xl sm:text-2xl font-bold text-[var(--text-primary)]">
            {today.reviewed}
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <p className="text-xs text-[var(--text-muted)]">Mastered</p>
          <p className="mt-1 font-display tabular-nums text-xl sm:text-2xl font-bold text-[var(--text-primary)]">
            {totals.mastered}
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <p className="text-xs text-[var(--text-muted)]">Recall</p>
          <p className="mt-1 font-display tabular-nums text-xl sm:text-2xl font-bold text-[var(--text-primary)]">
            {totals.retentionPct !== null ? `${totals.retentionPct}%` : '—'}
          </p>
        </div>
      </section>

      {/* Conditional Anki Difficult / Leech Cards Drill */}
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

      {/* Maturity & Activity / 7-Day Forecast */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section
          aria-label="Card maturity"
          className="lg:col-span-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
        >
          <div className="flex items-baseline justify-between">
            <h2 className="font-display text-sm font-bold text-[var(--text-primary)]">
              Maturity
            </h2>
            <span className="text-xs text-[var(--text-muted)]">21d+ = mastered</span>
          </div>

          <div
            className="mt-4 flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--ring-track)]"
            role="img"
            aria-label={`${totals.mastered} mastered, ${totals.learning} learning, ${totals.unseen} new`}
          >
            {masteredWidth > 0 && (
              <div
                className="h-full bg-[#1d6b45] dark:bg-[#6fd1a0]"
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
                {totals.mastered}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-[var(--text-muted)]">Learning</dt>
              <dd className="mt-0.5 font-display tabular-nums text-sm font-bold text-[var(--text-primary)]">
                {totals.learning}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-[var(--text-muted)]">New</dt>
              <dd className="mt-0.5 font-display tabular-nums text-sm font-bold text-[var(--text-primary)]">
                {totals.unseen}
              </dd>
            </div>
          </dl>
        </section>

        <section
          aria-label={chartTab === 'history' ? '14-day review activity' : '7-day upcoming forecast'}
          className="lg:col-span-7 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold text-[var(--text-primary)]">
                {chartTab === 'history' ? 'Activity' : 'Forecast'}
              </h2>
              <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
                {chartTab === 'history'
                  ? `${totals.totalReviewed} total reviews`
                  : `${forecastTotal} due next 7 days`}
              </p>
            </div>

            <div
              role="group"
              aria-label="Chart range"
              className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-0.5 shrink-0"
            >
              <button
                type="button"
                onClick={() => setChartTab('history')}
                aria-pressed={chartTab === 'history'}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold min-h-[30px] whitespace-nowrap cursor-pointer ${
                  chartTab === 'history'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                Last 14d
              </button>
              <button
                type="button"
                onClick={() => setChartTab('forecast')}
                aria-pressed={chartTab === 'forecast'}
                data-testid="forecast-tab-btn"
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold min-h-[30px] whitespace-nowrap cursor-pointer ${
                  chartTab === 'forecast'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                Next 7d
              </button>
            </div>
          </div>

          {chartTab === 'history' ? (
            <div className="mt-4 grid grid-cols-14 gap-1 sm:gap-1.5 items-end h-28 pt-3">
              {last14Days.map((day) => {
                const heightPct =
                  day.reviewed > 0 ? Math.max(12, Math.round((day.reviewed / maxDayCount) * 100)) : 5;
                return (
                  <div
                    key={day.dateKey}
                    className="flex flex-col items-center justify-end h-full gap-1"
                    title={`${day.dateKey}: ${day.reviewed} reviews`}
                  >
                    <div className="w-full flex-1 flex items-end">
                      <div
                        className={`w-full rounded-t-sm transition-all duration-300 ${
                          day.reviewed === 0
                            ? 'bg-[var(--ring-track)]'
                            : day.isToday
                              ? 'bg-[var(--accent)]'
                              : 'bg-[var(--accent)]/65'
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
          ) : (
            <div
              className="mt-4 grid grid-cols-7 gap-2 items-end h-28 pt-1"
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
      </div>

      {/* Minimal Tabbed Breakdown (By Level | By Category) */}
      <section
        aria-label="Mastery breakdown"
        className="mt-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-sm font-bold text-[var(--text-primary)]">
            Breakdown
          </h2>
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
          <div className="mt-4 space-y-3.5">
            {levelBreakdown.map((item) => (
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
                    style={{
                      width: `${item.total > 0 ? Math.round(((item.mastered + item.inProgress * 0.4) / item.total) * 100) : 0}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-4 space-y-3 max-h-80 overflow-y-auto pr-1">
            {categoryBreakdown.map((item) => {
              const activePct =
                item.total > 0
                  ? Math.round(((item.mastered + item.learning * 0.4) / item.total) * 100)
                  : 0;
              return (
                <div key={item.nameEn}>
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
};
