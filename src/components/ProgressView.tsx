import React, { useMemo, useState } from 'react';
import { ArrowRight, Check, Pencil, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import {
  computeStreak,
  getDifficultCardIds,
  getLast14DaysStats,
  getLocalDateKey,
  getNext7DaysForecast,
  getTodayRecord,
  isCardLearning,
  isCardMastered,
  type BulkCardTargetStatus,
} from '../domain/srs';
import type { Card, CardProgress, DailyStatsMap, LevelMeta, LevelNumber } from '../domain/types';
import { useSheetSwipeDismiss } from '../hooks/useSheetSwipeDismiss';
import { haptic } from '../utils/haptics';

interface ProgressViewProps {
  cards: Card[];
  levels: LevelMeta[];
  progressMap: Record<string, CardProgress>;
  dailyStats: DailyStatsMap;
  dailyGoal: number;
  onStartDifficultSession?: (cardIds: string[]) => void;
  onUpdateDailyGoal?: (goal: number) => void;
  onUpdateDayStats?: (
    dateKey: string,
    record: { reviewed: number; passed: number; newLearned: number } | null
  ) => void;
  onBulkUpdateCardsStatus?: (cardIds: string[], target: BulkCardTargetStatus) => void;
}

export const ProgressView: React.FC<ProgressViewProps> = ({
  cards,
  levels,
  progressMap,
  dailyStats,
  dailyGoal,
  onStartDifficultSession,
  onUpdateDailyGoal,
  onUpdateDayStats,
  onBulkUpdateCardsStatus,
}) => {
  const [breakdownTab, setBreakdownTab] = useState<'level' | 'category'>('level');
  const [chartTab, setChartTab] = useState<'history' | 'forecast'>('history');

  // Editable stats modal state (Daily Goal + 14-day Activity Editor)
  const [showStatsEditor, setShowStatsEditor] = useState(false);
  const [selectedDateKey, setSelectedDateKey] = useState<string>(() => getLocalDateKey());
  const [goalDraft, setGoalDraft] = useState<string>(String(dailyGoal));
  const [reviewedDraft, setReviewedDraft] = useState<string>('0');
  const [passedDraft, setPassedDraft] = useState<string>('0');
  const [newLearnedDraft, setNewLearnedDraft] = useState<string>('0');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Inline breakdown row editing (Levels / Categories bulk status controls)
  const [editingRowKey, setEditingRowKey] = useState<string | null>(null);
  const [confirmResetKey, setConfirmResetKey] = useState<string | null>(null);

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

  const loadDayIntoDraft = (dateKey: string) => {
    const rec = dailyStats[dateKey];
    setSelectedDateKey(dateKey);
    setReviewedDraft(String(rec?.reviewed ?? 0));
    setPassedDraft(String(rec?.passed ?? 0));
    setNewLearnedDraft(String(rec?.newLearned ?? 0));
    setSavedNotice(null);
  };

  const openStatsEditor = (dateKey?: string) => {
    haptic('light');
    const targetKey = dateKey || getLocalDateKey();
    setGoalDraft(String(dailyGoal));
    loadDayIntoDraft(targetKey);
    setShowStatsEditor(true);
  };

  const closeStatsEditor = () => {
    setShowStatsEditor(false);
    setSavedNotice(null);
  };

  const sheetSwipe = useSheetSwipeDismiss({
    onClose: closeStatsEditor,
    enabled: showStatsEditor,
  });

  const handleSaveStatsEditor = () => {
    const parsedGoal = Math.max(1, Math.min(200, Math.round(Number(goalDraft) || dailyGoal)));
    if (onUpdateDailyGoal && parsedGoal !== dailyGoal) {
      onUpdateDailyGoal(parsedGoal);
    }

    const rev = Math.max(0, Math.min(999, Math.round(Number(reviewedDraft) || 0)));
    const pass = Math.max(0, Math.min(rev, Math.round(Number(passedDraft) || 0)));
    const newly = Math.max(0, Math.min(rev, Math.round(Number(newLearnedDraft) || 0)));

    if (onUpdateDayStats) {
      onUpdateDayStats(
        selectedDateKey,
        rev === 0 ? null : { reviewed: rev, passed: pass, newLearned: newly }
      );
    }

    haptic('success');
    setSavedNotice('Stats updated');
    setTimeout(() => {
      setShowStatsEditor(false);
      setSavedNotice(null);
    }, 350);
  };

  const handleClearDay = () => {
    setReviewedDraft('0');
    setPassedDraft('0');
    setNewLearnedDraft('0');
    if (onUpdateDayStats) {
      onUpdateDayStats(selectedDateKey, null);
    }
    haptic('light');
    setSavedNotice('Day cleared');
  };

  const handleMarkGoalMet = () => {
    const target = Math.max(1, Math.round(Number(goalDraft) || dailyGoal));
    const currentRev = Math.max(0, Math.round(Number(reviewedDraft) || 0));
    const nextRev = Math.max(target, currentRev);
    setReviewedDraft(String(nextRev));
    setPassedDraft(String(nextRev));
    haptic('light');
  };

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
        key: `level-${lvl}`,
        level: lvl,
        name: meta?.name || `Level ${lvl}`,
        total: subset.length,
        cardIds: subset.map((c) => c.id),
        mastered,
        inProgress,
      };
    });
  }, [cards, levels, progressMap]);

  const categoryBreakdown = useMemo(() => {
    const map = new Map<
      string,
      {
        id: string;
        nameEn: string;
        total: number;
        cardIds: string[];
        mastered: number;
        learning: number;
      }
    >();
    for (const c of cards) {
      let item = map.get(c.category);
      if (!item) {
        item = {
          id: c.category,
          nameEn: c.categoryNameEn,
          total: 0,
          cardIds: [],
          mastered: 0,
          learning: 0,
        };
        map.set(c.category, item);
      }
      item.total += 1;
      item.cardIds.push(c.id);
      const p = progressMap[c.id];
      if (isCardMastered(p)) item.mastered += 1;
      else if (isCardLearning(p)) item.learning += 1;
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [cards, progressMap]);

  const totalCards = Math.max(1, cards.length);
  const masteredWidth = (totals.mastered / totalCards) * 100;
  const learningWidth = (totals.learning / totalCards) * 100;

  const canEditStats = Boolean(onUpdateDayStats || onUpdateDailyGoal);
  const canBulkEdit = Boolean(onBulkUpdateCardsStatus);

  const handleBulkAction = (
    rowKey: string,
    cardIds: string[],
    target: BulkCardTargetStatus
  ) => {
    if (!onBulkUpdateCardsStatus || cardIds.length === 0) return;
    if (target === 'new' && confirmResetKey !== rowKey) {
      haptic('light');
      setConfirmResetKey(rowKey);
      return;
    }
    haptic(target === 'mastered' ? 'success' : 'medium');
    onBulkUpdateCardsStatus(cardIds, target);
    setConfirmResetKey(null);
    setEditingRowKey(null);
  };

  return (
    <main className="mx-auto w-full max-w-4xl px-4 sm:px-6 pt-5 pb-28 md:py-10">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
            Progress
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm text-[var(--text-muted)] tabular-nums">
            {cards.length} terms · goal {dailyGoal}/day
          </p>
        </div>
        {canEditStats && (
          <button
            type="button"
            onClick={() => openStatsEditor()}
            data-testid="edit-stats-btn"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs sm:text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] min-h-[44px] whitespace-nowrap cursor-pointer shrink-0"
          >
            <SlidersHorizontal className="w-4 h-4 text-[var(--accent)]" />
            <span>Edit stats</span>
          </button>
        )}
      </div>

      {/* Compact 2x2 / 4-Column Quiet KPI Strip (tap Today or Streak to edit) */}
      <section aria-label="Key metrics" className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <button
          type="button"
          onClick={() => canEditStats && openStatsEditor()}
          className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-left hover:border-[var(--border-strong)] transition-colors cursor-pointer"
        >
          <p className="text-xs text-[var(--text-muted)]">Streak</p>
          <p className="mt-1 font-display tabular-nums text-xl sm:text-2xl font-bold text-[var(--text-primary)]">
            {streak}{' '}
            <span className="text-xs font-normal text-[var(--text-muted)]">
              {streak === 1 ? 'day' : 'days'}
            </span>
          </p>
        </button>

        <button
          type="button"
          onClick={() => canEditStats && openStatsEditor()}
          data-testid="kpi-today-btn"
          className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-left hover:border-[var(--border-strong)] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-1">
            <p className="text-xs text-[var(--text-muted)]">Today</p>
            {canEditStats && <Pencil className="w-3 h-3 text-[var(--text-muted)] opacity-60" />}
          </div>
          <p className="mt-1 font-display tabular-nums text-xl sm:text-2xl font-bold text-[var(--text-primary)]">
            {today.reviewed}{' '}
            <span className="text-xs font-normal text-[var(--text-muted)]">/ {dailyGoal}</span>
          </p>
        </button>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <p className="text-xs text-[var(--text-muted)]">Mastered</p>
          <p
            data-testid="kpi-mastered-value"
            className="mt-1 font-display tabular-nums text-xl sm:text-2xl font-bold text-[var(--text-primary)]"
          >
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
                  ? `${totals.totalReviewed} total reviews${canEditStats ? ' · tap any day to edit' : ''}`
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
                  <button
                    key={day.dateKey}
                    type="button"
                    onClick={() => canEditStats && openStatsEditor(day.dateKey)}
                    aria-label={`Edit ${day.dateKey}: ${day.reviewed} reviews`}
                    data-testid={`activity-day-${day.dateKey}`}
                    className="flex flex-col items-center justify-end h-full gap-1 cursor-pointer group rounded-sm focus-visible:outline-2"
                    title={`${day.dateKey}: ${day.reviewed} reviews (tap to edit)`}
                  >
                    <div className="w-full flex-1 flex items-end">
                      <div
                        className={`w-full rounded-t-sm transition-all duration-300 group-hover:opacity-85 ${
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
                  </button>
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

      {/* Editable Tabbed Breakdown (By Level | By Category) */}
      <section
        aria-label="Mastery breakdown"
        className="mt-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-sm font-bold text-[var(--text-primary)]">
              Breakdown
            </h2>
            {canBulkEdit && (
              <p className="text-[11px] text-[var(--text-muted)]">
                Tap any row to mark mastered or reset
              </p>
            )}
          </div>
          <div
            role="group"
            aria-label="Breakdown view"
            className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-0.5"
          >
            <button
              type="button"
              onClick={() => {
                setBreakdownTab('level');
                setEditingRowKey(null);
                setConfirmResetKey(null);
              }}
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
              onClick={() => {
                setBreakdownTab('category');
                setEditingRowKey(null);
                setConfirmResetKey(null);
              }}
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
          <div className="mt-4 space-y-2.5">
            {levelBreakdown.map((item) => {
              const isEditing = editingRowKey === item.key;
              const isConfirmingReset = confirmResetKey === item.key;
              const pct =
                item.total > 0
                  ? Math.round(((item.mastered + item.inProgress * 0.4) / item.total) * 100)
                  : 0;
              return (
                <div
                  key={item.key}
                  className="rounded-xl border border-transparent hover:border-[var(--border-subtle)] px-2 py-1.5 -mx-2 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (!canBulkEdit) return;
                      haptic('light');
                      setEditingRowKey((prev) => (prev === item.key ? null : item.key));
                      setConfirmResetKey(null);
                    }}
                    aria-expanded={isEditing}
                    data-testid={`breakdown-row-${item.key}`}
                    className="w-full text-left cursor-pointer"
                  >
                    <div className="flex items-baseline justify-between gap-2 text-xs sm:text-sm">
                      <span className="font-medium text-[var(--text-primary)] truncate">
                        L{item.level} · {item.name}
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-mono-num text-xs text-[var(--text-muted)] shrink-0">
                        <span>
                          {item.mastered}/{item.total}
                        </span>
                        {canBulkEdit && <Pencil className="w-3 h-3 opacity-60" />}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full rounded-full bg-[var(--ring-track)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </button>

                  {isEditing && canBulkEdit && (
                    <div
                      data-testid={`breakdown-actions-${item.key}`}
                      className="mt-2.5 flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-subtle)]"
                    >
                      <button
                        type="button"
                        onClick={() => handleBulkAction(item.key, item.cardIds, 'mastered')}
                        data-testid={`mark-mastered-${item.key}`}
                        className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold rating-btn-good min-h-[36px] cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Mark mastered</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleBulkAction(item.key, item.cardIds, 'learning')}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] min-h-[36px] cursor-pointer"
                      >
                        <span>Mark learning</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleBulkAction(item.key, item.cardIds, 'new')}
                        data-testid={`reset-status-${item.key}`}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold min-h-[36px] cursor-pointer ${
                          isConfirmingReset
                            ? 'rating-btn-again'
                            : 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                        }`}
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{isConfirmingReset ? 'Tap again to reset' : 'Reset'}</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="mt-4 space-y-2 max-h-96 overflow-y-auto pr-1">
            {categoryBreakdown.map((item) => {
              const rowKey = `cat-${item.id}`;
              const isEditing = editingRowKey === rowKey;
              const isConfirmingReset = confirmResetKey === rowKey;
              const activePct =
                item.total > 0
                  ? Math.round(((item.mastered + item.learning * 0.4) / item.total) * 100)
                  : 0;
              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-transparent hover:border-[var(--border-subtle)] px-2 py-1.5 -mx-2 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (!canBulkEdit) return;
                      haptic('light');
                      setEditingRowKey((prev) => (prev === rowKey ? null : rowKey));
                      setConfirmResetKey(null);
                    }}
                    aria-expanded={isEditing}
                    data-testid={`breakdown-row-${rowKey}`}
                    className="w-full text-left cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2 text-xs sm:text-sm">
                      <span className="font-medium leading-snug text-[var(--text-primary)] line-clamp-2">
                        {item.nameEn}
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-mono-num text-xs text-[var(--text-muted)] shrink-0">
                        <span>
                          {item.mastered}/{item.total}
                        </span>
                        {canBulkEdit && <Pencil className="w-3 h-3 opacity-60" />}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full rounded-full bg-[var(--ring-track)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
                        style={{ width: `${activePct}%` }}
                      />
                    </div>
                  </button>

                  {isEditing && canBulkEdit && (
                    <div
                      data-testid={`breakdown-actions-${rowKey}`}
                      className="mt-2.5 flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-subtle)]"
                    >
                      <button
                        type="button"
                        onClick={() => handleBulkAction(rowKey, item.cardIds, 'mastered')}
                        data-testid={`mark-mastered-${rowKey}`}
                        className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold rating-btn-good min-h-[36px] cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Mark mastered</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleBulkAction(rowKey, item.cardIds, 'learning')}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] min-h-[36px] cursor-pointer"
                      >
                        <span>Mark learning</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleBulkAction(rowKey, item.cardIds, 'new')}
                        data-testid={`reset-status-${rowKey}`}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold min-h-[36px] cursor-pointer ${
                          isConfirmingReset
                            ? 'rating-btn-again'
                            : 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                        }`}
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{isConfirmingReset ? 'Tap again to reset' : 'Reset'}</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Swipe-Down Editable Stats Bottom Sheet / Modal */}
      {showStatsEditor && (
        <div
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/50 backdrop-blur-[2px] md:p-4"
          style={sheetSwipe.backdropStyle}
          role="dialog"
          aria-modal="true"
          aria-label="Edit study stats"
          data-testid="stats-editor-sheet"
          data-no-swipe="true"
          onClick={closeStatsEditor}
        >
          <div
            style={sheetSwipe.sheetStyle}
            className="w-full max-w-lg rounded-t-3xl md:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl overflow-hidden pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Mobile Drag Handle */}
            <div
              {...sheetSwipe.dragHandleProps}
              data-testid="stats-editor-handle"
              className="flex justify-center pt-3 pb-1 md:hidden touch-none cursor-grab active:cursor-grabbing"
            >
              <span className="h-1 w-10 rounded-full bg-[var(--border-strong)]" />
            </div>

            <div
              {...sheetSwipe.dragHandleProps}
              className="flex items-center justify-between px-5 py-3 border-b border-[var(--border-subtle)] touch-none"
            >
              <div>
                <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
                  Edit Stats
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Adjust daily goal or log past practice days
                </p>
              </div>
              <button
                type="button"
                onClick={closeStatsEditor}
                aria-label="Close stats editor"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5 max-h-[75svh] overflow-y-auto">
              {/* Daily Goal */}
              <div className="flex items-center justify-between gap-4">
                <div>
                  <label
                    htmlFor="stats-daily-goal"
                    className="block text-sm font-semibold text-[var(--text-primary)]"
                  >
                    Daily goal
                  </label>
                  <p className="text-xs text-[var(--text-muted)]">Cards per day target</p>
                </div>
                <input
                  id="stats-daily-goal"
                  type="number"
                  min={1}
                  max={200}
                  value={goalDraft}
                  onChange={(e) => setGoalDraft(e.target.value)}
                  data-testid="stats-daily-goal-input"
                  className="w-24 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-center font-mono-num text-sm font-semibold text-[var(--text-primary)]"
                />
              </div>

              <div className="border-t border-[var(--border-subtle)] pt-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[var(--text-primary)]">
                    Day activity
                  </span>
                  <span className="font-mono-num text-xs text-[var(--text-muted)]">
                    {selectedDateKey}
                  </span>
                </div>

                {/* Scrollable 14-day picker */}
                <div
                  data-no-swipe="true"
                  className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1"
                >
                  {[...last14Days].reverse().map((day) => {
                    const active = day.dateKey === selectedDateKey;
                    const shortNum = day.dateKey.slice(8);
                    return (
                      <button
                        key={day.dateKey}
                        type="button"
                        onClick={() => {
                          haptic('light');
                          loadDayIntoDraft(day.dateKey);
                        }}
                        className={`flex flex-col items-center justify-center rounded-xl border px-2.5 py-1.5 min-w-[46px] min-h-[46px] shrink-0 transition-colors cursor-pointer ${
                          active
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                        }`}
                      >
                        <span className="text-[10px] font-medium leading-none">
                          {day.isToday ? 'Today' : day.dayLabel}
                        </span>
                        <span className="mt-1 font-mono-num text-xs font-bold leading-none">
                          {shortNum}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Numeric fields */}
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label
                      htmlFor="stats-day-reviewed"
                      className="block text-[11px] font-medium text-[var(--text-muted)] mb-1"
                    >
                      Reviewed
                    </label>
                    <input
                      id="stats-day-reviewed"
                      type="number"
                      min={0}
                      max={999}
                      value={reviewedDraft}
                      onChange={(e) => setReviewedDraft(e.target.value)}
                      data-testid="stats-day-reviewed-input"
                      className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-2 text-center font-mono-num text-sm font-semibold text-[var(--text-primary)]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="stats-day-passed"
                      className="block text-[11px] font-medium text-[var(--text-muted)] mb-1"
                    >
                      Passed
                    </label>
                    <input
                      id="stats-day-passed"
                      type="number"
                      min={0}
                      max={999}
                      value={passedDraft}
                      onChange={(e) => setPassedDraft(e.target.value)}
                      data-testid="stats-day-passed-input"
                      className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-2 text-center font-mono-num text-sm font-semibold text-[var(--text-primary)]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="stats-day-new"
                      className="block text-[11px] font-medium text-[var(--text-muted)] mb-1"
                    >
                      New learned
                    </label>
                    <input
                      id="stats-day-new"
                      type="number"
                      min={0}
                      max={999}
                      value={newLearnedDraft}
                      onChange={(e) => setNewLearnedDraft(e.target.value)}
                      data-testid="stats-day-new-input"
                      className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-2 text-center font-mono-num text-sm font-semibold text-[var(--text-primary)]"
                    />
                  </div>
                </div>

                {/* Quick preset chips */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleMarkGoalMet}
                    data-testid="stats-mark-goal-btn"
                    className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] min-h-[36px] cursor-pointer"
                  >
                    Mark goal met
                  </button>
                  <button
                    type="button"
                    onClick={handleClearDay}
                    data-testid="stats-clear-day-btn"
                    className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] min-h-[36px] cursor-pointer"
                  >
                    Clear day
                  </button>
                </div>
              </div>

              {savedNotice && (
                <p className="text-xs font-semibold text-[var(--accent)]">{savedNotice}</p>
              )}

              <button
                type="button"
                onClick={handleSaveStatsEditor}
                data-testid="stats-save-btn"
                className="w-full rounded-xl bg-[var(--accent)] py-3 text-sm font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] min-h-[48px] cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
