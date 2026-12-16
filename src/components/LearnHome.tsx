import React from 'react';
import { ArrowRight, ChevronDown, ChevronRight, Inbox, Plus, SlidersHorizontal } from 'lucide-react';
import type { StudyQueueSummary } from '../domain/srs';
import type { AppTab, KruccoSettings } from '../domain/types';

interface LearnHomeProps {
  todayCardsStudied: number;
  todayReviewsCount: number;
  todayTarget: number;
  streak: number;
  masteredCount: number;
  learningCount: number;
  totalDeckCount: number;
  inboxCount: number;
  queue: StudyQueueSummary;
  settings: KruccoSettings;
  isDeckLoading?: boolean;
  onStartSession: () => void;
  onPracticeAhead: () => void;
  onOpenScope: () => void;
  onOpenQuickAdd: () => void;
  onOpenInbox: () => void;
  onNavigate: (tab: AppTab) => void;
}

export const LearnHome: React.FC<LearnHomeProps> = React.memo(({
  todayCardsStudied,
  todayReviewsCount,
  todayTarget,
  streak,
  masteredCount,
  learningCount,
  totalDeckCount,
  inboxCount,
  queue,
  settings,
  isDeckLoading = false,
  onStartSession,
  onPracticeAhead,
  onOpenScope,
  onOpenQuickAdd,
  onOpenInbox,
  onNavigate,
}) => {
  const safeTarget = Math.max(0, todayTarget);
  const progressRatio = safeTarget > 0 ? Math.min(1, todayCardsStudied / safeTarget) : 0;
  const ringRadius = 78;
  const circumference = 2 * Math.PI * ringRadius;
  const strokeDashoffset = circumference * (1 - progressRatio);

  const hasQueue = queue.orderedIds.length > 0;

  const trackLabel = settings.onlyCommonMagWag
    ? settings.activeDisciplines.includes('Both')
      ? 'Common & Body'
      : 'Common MAG+WAG'
    : settings.activeDisciplines.length === 3
      ? 'All tracks'
      : settings.activeDisciplines
          .map((d) => (d === 'Both' ? 'Body' : d))
          .join(' & ');

  const levelLabel =
    settings.activeLevels.length === 4
      ? 'L1–L4'
      : settings.activeLevels
          .slice()
          .sort()
          .map((l) => `L${l}`)
          .join(', ');

  const categoryLabel =
    settings.activeCategories.length === 0
      ? 'All topics'
      : settings.activeCategories.length === 1
        ? '1 topic'
        : `${settings.activeCategories.length} topics`;

  const hasCustomScope =
    settings.onlyCommonMagWag ||
    settings.activeDisciplines.length < 3 ||
    settings.activeLevels.length < 4 ||
    settings.activeCategories.length > 0;

  return (
    <main className="mx-auto w-full max-w-5xl px-5 pt-0 pb-24 md:px-6 md:py-14">
      <div className="grid grid-cols-1 gap-10 md:grid-cols-12 md:items-center">
        {/* Primary Focal Anchor: Pure Minimal Style 3 Hero */}
        <section
          aria-label="Today's study session"
          className="md:col-span-7 min-h-[calc(100svh-5.75rem)] md:min-h-0 flex flex-col items-center text-center md:rounded-3xl md:border md:border-[var(--border-subtle)] md:bg-[var(--bg-surface)] md:px-10 md:py-12"
        >
          {/* Quiet Notification Banner when unsorted words sit in Inbox */}
          {inboxCount > 0 && (
            <button
              type="button"
              onClick={onOpenInbox}
              data-testid="inbox-reminder"
              className="mt-4 md:mt-0 mb-1 w-full max-w-xs flex items-center justify-between gap-2.5 rounded-2xl border border-[var(--accent)]/40 bg-[var(--accent-soft)]/70 px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--accent-soft)] min-h-[44px] cursor-pointer shrink-0"
            >
              <span className="flex items-center gap-2 min-w-0">
                <span className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-surface)] text-[var(--accent)]">
                  <Inbox className="w-3.5 h-3.5" />
                  <span
                    aria-hidden="true"
                    className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-[var(--accent)]"
                  />
                </span>
                <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                  <strong>Inbox:</strong> {inboxCount}{' '}
                  {inboxCount === 1 ? 'word needs' : 'words need'} a category
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-[var(--accent)] shrink-0" />
            </button>
          )}

          {/* Entire area above Start Session is tappable to launch the session */}
          <button
            type="button"
            onClick={hasQueue ? onStartSession : onPracticeAhead}
            disabled={isDeckLoading || (!hasQueue && queue.totalActiveCards === 0)}
            aria-label={
              isDeckLoading
                ? 'Loading vocabulary'
                : hasQueue
                  ? 'Start study session'
                  : 'Practice extra cards'
            }
            data-testid="hero-start-trigger"
            className="w-full flex-1 md:flex-none flex flex-col items-center justify-end pt-6 pb-7 text-center rounded-2xl transition-transform duration-150 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:cursor-default disabled:active:scale-100 cursor-pointer"
          >
            {/* Mobile Wordmark */}
            <h1 className="md:hidden font-display text-[2.25rem] font-extrabold tracking-tight text-[var(--text-primary)] mb-7">
              Krucco
            </h1>
            <h1 className="hidden md:block font-display text-2xl font-bold tracking-tight text-[var(--text-primary)] mb-6">
              Today&apos;s Session
            </h1>

            {/* Circular Daily Progress Ring */}
            <div
              className={`relative flex items-center justify-center ${
                progressRatio >= 1 ? 'krucco-ring-complete' : ''
              }`}
              data-testid="daily-progress-ring"
            >
              <svg
                width="196"
                height="196"
                viewBox="0 0 196 196"
                className="-rotate-90"
                aria-hidden="true"
              >
                <circle
                  cx="98"
                  cy="98"
                  r={ringRadius}
                  fill="none"
                  stroke="var(--ring-track)"
                  strokeWidth="12"
                />
                <circle
                  cx="98"
                  cy="98"
                  r={ringRadius}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  className="transition-[stroke-dashoffset] duration-500 ease-out"
                />
              </svg>

              <div className="absolute inset-0 flex flex-col items-center justify-center px-4">
                <span
                  data-testid="daily-ring-cards"
                  className="font-display tabular-nums text-[1.65rem] font-bold tracking-tight text-[var(--text-primary)] leading-tight"
                >
                  {todayCardsStudied} of {safeTarget}
                </span>
                <span className="mt-0.5 text-sm text-[var(--text-muted)]">
                  {todayCardsStudied === 1 ? 'card today' : 'cards today'}
                </span>
                {todayReviewsCount > todayCardsStudied && (
                  <span
                    data-testid="daily-ring-reviews"
                    className="mt-1 font-mono-num text-[11px] text-[var(--text-muted)] opacity-85"
                  >
                    {todayReviewsCount} reviews
                  </span>
                )}
              </div>
            </div>

            {/* Quiet Unboxed Queue Summary */}
            <div className="mt-7 space-y-1">
              <p className="text-base font-medium text-[var(--text-primary)]">
                {isDeckLoading
                  ? 'Preparing your deck…'
                  : hasQueue
                    ? 'Ready to study'
                    : 'All caught up for today'}
              </p>
              <p
                className="text-sm text-[var(--text-muted)] tabular-nums"
                data-testid="queue-summary"
              >
                {isDeckLoading ? (
                  <span>Loading official vocabulary</span>
                ) : (
                  <>
                    <span>{queue.totalDueCount} due</span>
                    <span className="mx-2" aria-hidden="true">·</span>
                    <span>{queue.totalNewAvailable} new</span>
                    {streak > 0 && (
                      <>
                        <span className="mx-2" aria-hidden="true">·</span>
                        <span>{streak}d streak</span>
                      </>
                    )}
                  </>
                )}
              </p>
            </div>
          </button>

          {/* 1-Tap Primary CTA in Natural Thumb Zone */}
          <div className="w-full max-w-xs space-y-3 shrink-0">
            {isDeckLoading ? (
              <button
                type="button"
                disabled
                className="w-full min-h-[52px] rounded-2xl bg-[var(--accent)] px-6 py-3.5 text-base font-semibold text-[var(--accent-contrast)] opacity-60 cursor-default"
              >
                Loading Deck…
              </button>
            ) : hasQueue ? (
              <button
                type="button"
                onClick={onStartSession}
                className="w-full min-h-[52px] rounded-2xl bg-[var(--accent)] px-6 py-3.5 text-base font-semibold text-[var(--accent-contrast)] transition-all duration-150 hover:bg-[var(--accent-hover)] active:scale-[0.985] cursor-pointer"
              >
                Start Session
              </button>
            ) : (
              <button
                type="button"
                onClick={onPracticeAhead}
                disabled={queue.totalActiveCards === 0}
                className="w-full min-h-[52px] rounded-2xl bg-[var(--accent)] px-6 py-3.5 text-base font-semibold text-[var(--accent-contrast)] transition-all duration-150 hover:bg-[var(--accent-hover)] active:scale-[0.985] disabled:opacity-45 cursor-pointer"
              >
                Practice Extra Cards
              </button>
            )}

            {/* 1-Tap Study Scope + Quick Add Word Row */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onOpenScope}
                aria-label="Change study scope: levels, tracks, and categories"
                className={`flex-1 min-w-0 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                  hasCustomScope
                    ? 'border-[var(--accent)]/45 bg-[var(--accent-soft)]/60 text-[var(--text-primary)] hover:bg-[var(--accent-soft)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                <span className="truncate">
                  {trackLabel} · {levelLabel} · {categoryLabel}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
              </button>

              <button
                type="button"
                onClick={onOpenQuickAdd}
                aria-label="Add new word"
                data-testid="quick-add-word-btn"
                className="shrink-0 min-h-[44px] inline-flex items-center justify-center gap-1 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[var(--accent)]" />
                <span>Word</span>
              </button>
            </div>
          </div>

          {/* Balanced bottom spacer on mobile so hero sits optically centered while entire area above Start Session is tappable */}
          <div className="h-24 shrink-0 md:hidden" aria-hidden="true" />
        </section>

        {/* Desktop-only Supporting Overview (hidden on mobile to keep phone home ultra-minimal) */}
        <aside
          aria-label="Study overview"
          className="hidden md:flex md:col-span-5 flex-col justify-between space-y-6"
        >
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
            <h2 className="font-display text-sm font-semibold text-[var(--text-primary)]">
              Study Overview
            </h2>

            <dl className="mt-5 divide-y divide-[var(--border-subtle)]">
              <div className="flex items-baseline justify-between py-3 first:pt-0">
                <dt className="text-sm text-[var(--text-muted)]">Today</dt>
                <dd className="font-display tabular-nums text-base font-semibold text-[var(--text-primary)]">
                  {todayCardsStudied} {todayCardsStudied === 1 ? 'card' : 'cards'}
                  {todayReviewsCount > 0 && (
                    <span className="ml-1.5 text-xs font-normal text-[var(--text-muted)]">
                      ({todayReviewsCount} rev)
                    </span>
                  )}
                </dd>
              </div>
              <div className="flex items-baseline justify-between py-3">
                <dt className="text-sm text-[var(--text-muted)]">Current streak</dt>
                <dd className="font-display tabular-nums text-base font-semibold text-[var(--text-primary)]">
                  {streak} {streak === 1 ? 'day' : 'days'}
                </dd>
              </div>
              <div className="flex items-baseline justify-between py-3">
                <dt className="text-sm text-[var(--text-muted)]">Mastered terms</dt>
                <dd className="font-display tabular-nums text-base font-semibold text-[var(--text-primary)]">
                  {masteredCount} / {totalDeckCount}
                </dd>
              </div>
              <div className="flex items-baseline justify-between py-3">
                <dt className="text-sm text-[var(--text-muted)]">In progress</dt>
                <dd className="font-display tabular-nums text-base font-semibold text-[var(--text-primary)]">
                  {learningCount}
                </dd>
              </div>
              <div className="flex items-baseline justify-between py-3 last:pb-0">
                <dt className="text-sm text-[var(--text-muted)]">Active scope</dt>
                <dd className="font-display tabular-nums text-base font-semibold text-[var(--text-primary)]">
                  {queue.totalActiveCards} terms
                </dd>
              </div>
            </dl>
          </div>

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('categories')}
              className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-4 text-left transition-colors hover:bg-[var(--bg-subtle)] min-h-[52px] cursor-pointer"
            >
              <div>
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  Categories &amp; Quick Tests
                </p>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  MAG, WAG, and Body &amp; Pain drills
                </p>
              </div>
              <ArrowRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-4 text-left transition-colors hover:bg-[var(--bg-subtle)] min-h-[52px] cursor-pointer"
            >
              <div>
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  Timesteps &amp; Appearance
                </p>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  Anki intervals, dark mode, and backups
                </p>
              </div>
              <ArrowRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
            </button>
          </div>
        </aside>
      </div>
    </main>
  );
});
