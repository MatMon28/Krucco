import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  ChevronRight,
  ClipboardCheck,
  Inbox,
  MessageCircleQuestion,
  Search,
} from 'lucide-react';
import { isCommonMagWagCard } from '../domain/commonTerms';
import { isInboxCard } from '../domain/importer';
import { isCardMastered, isCardStudied } from '../domain/srs';
import type {
  ActiveSessionConfig,
  Card,
  CardProgress,
  Discipline,
  LevelNumber,
} from '../domain/types';
import type { BrowserFilter } from './DeckBrowserModal';

interface CategoriesViewProps {
  cards: Card[];
  progressMap: Record<string, CardProgress>;
  testCardLimit: number;
  gymQuestionIds: string[];
  inboxCardIds: string[];
  onStartCustomSession: (config: ActiveSessionConfig) => void;
  onOpenBrowser: (opts?: { filter?: BrowserFilter; categoryId?: string | null }) => void;
}

type CategoryTrackFilter = 'ALL' | 'COMMON' | Discipline;

const TRACK_TABS: Array<{ value: CategoryTrackFilter; label: string }> = [
  { value: 'ALL', label: 'All' },
  { value: 'COMMON', label: 'Common' },
  { value: 'MAG', label: 'MAG' },
  { value: 'WAG', label: 'WAG' },
  { value: 'Both', label: 'Body' },
];

export const CategoriesView: React.FC<CategoriesViewProps> = ({
  cards,
  progressMap,
  testCardLimit,
  gymQuestionIds,
  inboxCardIds,
  onStartCustomSession,
  onOpenBrowser,
}) => {
  const [trackFilter, setTrackFilter] = useState<CategoryTrackFilter>('ALL');
  const [levelFilter, setLevelFilter] = useState<'ALL' | LevelNumber>('ALL');

  const now = Date.now();
  const safeTestLimit = Math.max(1, testCardLimit);

  const filteredCards = useMemo(() => {
    return cards.filter((c) => {
      let trackOk = true;
      if (trackFilter === 'COMMON') {
        trackOk = isCommonMagWagCard(c);
      } else if (trackFilter !== 'ALL') {
        trackOk = c.discipline === trackFilter;
      }
      const lvlOk = levelFilter === 'ALL' || c.level === levelFilter;
      return trackOk && lvlOk;
    });
  }, [cards, trackFilter, levelFilter]);

  const categoryGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        id: string;
        nameEn: string;
        disciplines: Set<Discipline>;
        cards: Card[];
        dueIds: string[];
        studiedIds: string[];
        masteredCount: number;
      }
    >();

    for (const card of filteredCards) {
      if (isInboxCard(card)) continue;
      let group = map.get(card.category);
      if (!group) {
        group = {
          id: card.category,
          nameEn: card.categoryNameEn,
          disciplines: new Set(),
          cards: [],
          dueIds: [],
          studiedIds: [],
          masteredCount: 0,
        };
        map.set(card.category, group);
      }
      group.disciplines.add(card.discipline);
      group.cards.push(card);

      const prog = progressMap[card.id];
      if (!prog || prog.state === 'new' || prog.dueAt <= now) {
        group.dueIds.push(card.id);
      }
      if (isCardStudied(prog)) {
        group.studiedIds.push(card.id);
      }
      if (isCardMastered(prog)) {
        group.masteredCount += 1;
      }
    }

    return Array.from(map.values()).sort((a, b) => b.cards.length - a.cards.length);
  }, [filteredCards, progressMap, now]);

  const totalDueInFilter = useMemo(() => {
    return filteredCards.filter((c) => {
      const prog = progressMap[c.id];
      return !prog || prog.state === 'new' || prog.dueAt <= now;
    });
  }, [filteredCards, progressMap, now]);

  const studiedInFilter = useMemo(() => {
    return filteredCards.filter((c) => isCardStudied(progressMap[c.id]));
  }, [filteredCards, progressMap]);

  const shuffleIds = (ids: string[]) => {
    const arr = [...ids];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  const trackTitle =
    trackFilter === 'ALL'
      ? 'All'
      : trackFilter === 'COMMON'
        ? 'Common MAG+WAG'
        : trackFilter === 'Both'
          ? 'Body & Pain'
          : trackFilter;

  const filterTestCount = Math.min(studiedInFilter.length, safeTestLimit);
  const gymQuestionCount = gymQuestionIds.length;

  return (
    <main className="mx-auto w-full max-w-4xl px-4 sm:px-6 pt-5 pb-28 md:py-10">
      {/* Minimal Header with 1-Tap Browse All Cards */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
            Categories
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm text-[var(--text-muted)] tabular-nums">
            {filteredCards.length} terms · {studiedInFilter.length} studied
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            onOpenBrowser({
              filter: trackFilter === 'ALL' ? 'ALL' : trackFilter,
              categoryId: null,
            })
          }
          data-testid="browse-all-btn"
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs sm:text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] min-h-[42px] whitespace-nowrap cursor-pointer shrink-0"
        >
          <Search className="w-4 h-4 text-[var(--accent)]" />
          <span>Browse Cards</span>
        </button>
      </div>

      {/* Dedicated "Inbox" Folder (shown with accent cue whenever unsorted words need a category) */}
      {inboxCardIds.length > 0 && (
        <section
          aria-label="Inbox folder"
          data-testid="inbox-folder"
          className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-[var(--accent)]/45 bg-[var(--accent-soft)]/45 px-4 py-3 sm:px-5"
        >
          <button
            type="button"
            onClick={() => onOpenBrowser({ filter: 'INBOX', categoryId: null })}
            data-testid="browse-inbox-folder-btn"
            className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
          >
            <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-surface)] text-[var(--accent)]">
              <Inbox className="w-5 h-5" />
              <span
                aria-hidden="true"
                className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-[var(--accent)]"
              />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors">
                Inbox
              </h2>
              <p className="text-xs text-[var(--text-muted)] tabular-nums">
                {inboxCardIds.length}{' '}
                {inboxCardIds.length === 1 ? 'word needs' : 'words need'} a category
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onOpenBrowser({ filter: 'INBOX', categoryId: null })}
            className="rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] min-h-[40px] whitespace-nowrap cursor-pointer shrink-0"
          >
            Finish
          </button>
        </section>
      )}

      {/* Dedicated "Ask in the gym" Folder */}
      <section
        aria-label="Ask in the gym folder"
        data-testid="ask-gym-folder"
        className={`${inboxCardIds.length > 0 ? 'mt-2.5' : 'mt-4'} flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 sm:px-5`}
      >
        <button
          type="button"
          onClick={() => onOpenBrowser({ filter: 'ASK_GYM', categoryId: null })}
          data-testid="browse-gym-folder-btn"
          className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <MessageCircleQuestion className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-sm sm:text-base font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors truncate">
              Ask in the gym
            </h2>
            <p className="text-xs text-[var(--text-muted)] tabular-nums truncate">
              {gymQuestionCount > 0
                ? `${gymQuestionCount} ${gymQuestionCount === 1 ? 'card' : 'cards'} to confirm`
                : 'Flag cards to confirm'}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onOpenBrowser({ filter: 'ASK_GYM', categoryId: null })}
            className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] min-h-[40px] whitespace-nowrap cursor-pointer"
          >
            Browse
          </button>
          {gymQuestionCount > 0 && (
            <button
              type="button"
              onClick={() =>
                onStartCustomSession({
                  mode: 'filtered-srs',
                  title: 'Ask in the gym',
                  cardIds: gymQuestionIds,
                })
              }
              className="rounded-xl bg-[var(--accent-soft)] px-3 py-2 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft-hover)] min-h-[40px] whitespace-nowrap cursor-pointer"
            >
              Study
            </button>
          )}
        </div>
      </section>

      {/* Symmetrical 2-Row Thumb-Friendly Filters */}
      <div className="mt-4 space-y-2.5 sm:flex sm:items-center sm:justify-between sm:space-y-0 sm:gap-3">
        <div
          role="group"
          aria-label="Filter by track"
          className="grid grid-cols-5 sm:inline-flex rounded-xl bg-[var(--bg-subtle)] p-1"
        >
          {TRACK_TABS.map((opt) => {
            const active = trackFilter === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setTrackFilter(opt.value)}
                aria-pressed={active}
                className={`rounded-lg px-2 sm:px-3 py-2 text-xs font-semibold transition-colors min-h-[38px] whitespace-nowrap cursor-pointer ${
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

        <div
          role="group"
          aria-label="Filter by level"
          className="grid grid-cols-5 sm:inline-flex rounded-xl bg-[var(--bg-subtle)] p-1"
        >
          <button
            type="button"
            onClick={() => setLevelFilter('ALL')}
            aria-pressed={levelFilter === 'ALL'}
            className={`rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors min-h-[38px] whitespace-nowrap cursor-pointer ${
              levelFilter === 'ALL'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            All
          </button>
          {([1, 2, 3, 4] as LevelNumber[]).map((lvl) => {
            const active = levelFilter === lvl;
            return (
              <button
                key={lvl}
                type="button"
                onClick={() => setLevelFilter(lvl)}
                aria-pressed={active}
                className={`rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors min-h-[38px] whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                L{lvl}
              </button>
            );
          })}
        </div>
      </div>

      {/* 1-Tap Launch for Current Filter (Tests restricted strictly to studied cards) */}
      <div className="mt-3.5 grid grid-cols-2 gap-2.5 sm:flex sm:items-center">
        <button
          type="button"
          disabled={totalDueInFilter.length === 0}
          onClick={() =>
            onStartCustomSession({
              mode: 'filtered-srs',
              title: `${trackTitle}${levelFilter === 'ALL' ? '' : ` · L${levelFilter}`}`,
              cardIds: totalDueInFilter.slice(0, 30).map((c) => c.id),
            })
          }
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-xs sm:text-sm font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] disabled:opacity-45 min-h-[44px] whitespace-nowrap cursor-pointer"
        >
          <BookOpen className="w-4 h-4 shrink-0" />
          <span>Study Filter</span>
        </button>
        <button
          type="button"
          disabled={studiedInFilter.length === 0}
          title={
            studiedInFilter.length === 0
              ? 'Study cards first to unlock tests'
              : `Test up to ${safeTestLimit} studied cards`
          }
          onClick={() =>
            onStartCustomSession({
              mode: 'category-test',
              title: `Test · ${trackTitle}${levelFilter === 'ALL' ? '' : ` · L${levelFilter}`}`,
              cardIds: shuffleIds(studiedInFilter.map((c) => c.id)).slice(0, safeTestLimit),
            })
          }
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs sm:text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-45 disabled:cursor-not-allowed min-h-[44px] whitespace-nowrap cursor-pointer"
        >
          <ClipboardCheck className="w-4 h-4 text-[var(--accent)] shrink-0" />
          <span>
            {studiedInFilter.length > 0 ? `Test (${filterTestCount})` : 'Test (0 studied)'}
          </span>
        </button>
      </div>

      {/* Ultra-Minimal Hairline-Divided Category List — Tap any title to browse cards directly */}
      {categoryGroups.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center">
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            No matching terms in this filter
          </p>
        </div>
      ) : (
        <section
          aria-label="Category list"
          className="mt-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)] overflow-hidden"
        >
          {categoryGroups.map((group) => {
            const masteryPct =
              group.cards.length > 0
                ? Math.round((group.masteredCount / group.cards.length) * 100)
                : 0;
            const discLabel =
              trackFilter === 'COMMON'
                ? 'Common'
                : Array.from(group.disciplines)
                    .map((d) => (d === 'Both' ? 'Body' : d))
                    .join(' / ');
            const hasStudied = group.studiedIds.length > 0;

            return (
              <div
                key={group.id}
                className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5"
              >
                <button
                  type="button"
                  onClick={() => onOpenBrowser({ filter: 'ALL', categoryId: group.id })}
                  aria-label={`Browse ${group.nameEn} cards`}
                  className="min-w-0 flex-1 text-left cursor-pointer group"
                >
                  <div className="flex items-start gap-1 min-w-0">
                    <h2 className="font-display text-sm sm:text-base font-semibold leading-snug text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors line-clamp-2">
                      {group.nameEn}
                    </h2>
                    <ChevronRight className="w-3.5 h-3.5 mt-1 shrink-0 text-[var(--text-muted)] opacity-65 group-hover:text-[var(--accent)] transition-colors" />
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)] tabular-nums truncate">
                    {discLabel} · {group.cards.length} terms · {group.studiedIds.length} studied
                    {masteryPct > 0 ? ` · ${masteryPct}% mastered` : ''}
                  </p>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={group.dueIds.length === 0}
                    onClick={() =>
                      onStartCustomSession({
                        mode: 'filtered-srs',
                        title: group.nameEn,
                        cardIds: group.dueIds.slice(0, 25),
                      })
                    }
                    aria-label={`Study ${group.nameEn}`}
                    className="rounded-xl bg-[var(--accent-soft)] px-3 py-2 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft-hover)] disabled:opacity-40 min-h-[40px] whitespace-nowrap cursor-pointer"
                  >
                    Study
                  </button>
                  <button
                    type="button"
                    disabled={!hasStudied}
                    title={
                      hasStudied
                        ? `Test up to ${Math.min(group.studiedIds.length, safeTestLimit)} studied cards`
                        : 'Study cards in this category first to unlock tests'
                    }
                    onClick={() =>
                      onStartCustomSession({
                        mode: 'category-test',
                        title: `Test · ${group.nameEn}`,
                        cardIds: shuffleIds(group.studiedIds).slice(0, safeTestLimit),
                      })
                    }
                    aria-label={`Test ${group.nameEn}`}
                    className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-40 disabled:cursor-not-allowed min-h-[40px] whitespace-nowrap cursor-pointer"
                  >
                    Test
                  </button>
                </div>
              </div>
            );
          })}
        </section>
      )}
    </main>
  );
};
