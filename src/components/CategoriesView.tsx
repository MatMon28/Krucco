import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Inbox,
  MessageCircleQuestion,
  Search,
} from 'lucide-react';
import { isCommonMagWagCard } from '../domain/commonTerms';
import { isInboxCard } from '../domain/importer';
import { isCardMastered, isCardStudied } from '../domain/srs';
import {
  getCardSubcategory,
  getCategorySection,
  getCategorySortOrder,
} from '../domain/subcategories';
import type {
  ActiveSessionConfig,
  Card,
  CardProgress,
  Discipline,
  LevelNumber,
} from '../domain/types';
import { haptic } from '../utils/haptics';
import type { BrowserFilter } from './DeckBrowserModal';

interface CategoriesViewProps {
  cards: Card[];
  progressMap: Record<string, CardProgress>;
  testCardLimit: number;
  gymQuestionIds: string[];
  inboxCardIds: string[];
  nowMs?: number;
  onStartCustomSession: (config: ActiveSessionConfig) => void;
  onOpenBrowser: (opts?: {
    filter?: BrowserFilter;
    categoryId?: string | null;
    subcategoryId?: string | null;
  }) => void;
}

type CategoryTrackFilter = 'ALL' | 'COMMON' | Discipline;

const TRACK_TABS: Array<{ value: CategoryTrackFilter; label: string }> = [
  { value: 'ALL', label: 'All' },
  { value: 'COMMON', label: 'Common' },
  { value: 'MAG', label: 'MAG' },
  { value: 'WAG', label: 'WAG' },
  { value: 'Both', label: 'Body' },
];

interface SubcategoryBucket {
  id: string;
  name: string;
  order: number;
  cards: Card[];
  dueIds: string[];
  studiedIds: string[];
  masteredCount: number;
}

interface CategoryGroup {
  id: string;
  nameEn: string;
  sectionId: string;
  sectionTitle: string;
  sectionOrder: number;
  sortOrder: number;
  disciplines: Set<Discipline>;
  cards: Card[];
  dueIds: string[];
  studiedIds: string[];
  masteredCount: number;
  subcategories: SubcategoryBucket[];
}

export const CategoriesView: React.FC<CategoriesViewProps> = React.memo(({
  cards,
  progressMap,
  testCardLimit,
  gymQuestionIds,
  inboxCardIds,
  nowMs,
  onStartCustomSession,
  onOpenBrowser,
}) => {
  const [trackFilter, setTrackFilter] = useState<CategoryTrackFilter>('ALL');
  const [levelFilter, setLevelFilter] = useState<'ALL' | LevelNumber>('ALL');
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({});
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({});
  const [fallbackNow] = useState(() => Date.now());

  const now = nowMs ?? fallbackNow;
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

  const sectionedCategories = useMemo(() => {
    const map = new Map<
      string,
      Omit<CategoryGroup, 'subcategories'> & { subMap: Map<string, SubcategoryBucket> }
    >();

    for (const card of filteredCards) {
      if (isInboxCard(card)) continue;
      let group = map.get(card.category);
      if (!group) {
        const sec = getCategorySection(card.category);
        group = {
          id: card.category,
          nameEn: card.categoryNameEn,
          sectionId: sec.id,
          sectionTitle: sec.title,
          sectionOrder: sec.order,
          sortOrder: getCategorySortOrder(card.category),
          disciplines: new Set(),
          cards: [],
          dueIds: [],
          studiedIds: [],
          masteredCount: 0,
          subMap: new Map(),
        };
        map.set(card.category, group);
      }
      group.disciplines.add(card.discipline);
      group.cards.push(card);

      const prog = progressMap[card.id];
      const isDue = !prog || prog.state === 'new' || prog.dueAt <= now;
      const studied = isCardStudied(prog);
      const mastered = isCardMastered(prog);

      if (isDue) group.dueIds.push(card.id);
      if (studied) group.studiedIds.push(card.id);
      if (mastered) group.masteredCount += 1;

      const subMeta = getCardSubcategory(card);
      if (subMeta) {
        let sub = group.subMap.get(subMeta.id);
        if (!sub) {
          sub = {
            id: subMeta.id,
            name: subMeta.name,
            order: subMeta.order,
            cards: [],
            dueIds: [],
            studiedIds: [],
            masteredCount: 0,
          };
          group.subMap.set(subMeta.id, sub);
        }
        sub.cards.push(card);
        if (isDue) sub.dueIds.push(card.id);
        if (studied) sub.studiedIds.push(card.id);
        if (mastered) sub.masteredCount += 1;
      }
    }

    const sectionsMap = new Map<
      string,
      {
        id: string;
        title: string;
        order: number;
        termCount: number;
        dueIds: string[];
        studiedIds: string[];
        masteredCount: number;
        groups: CategoryGroup[];
      }
    >();

    for (const raw of map.values()) {
      const subcategories = Array.from(raw.subMap.values()).sort((a, b) => a.order - b.order);
      const group: CategoryGroup = {
        id: raw.id,
        nameEn: raw.nameEn,
        sectionId: raw.sectionId,
        sectionTitle: raw.sectionTitle,
        sectionOrder: raw.sectionOrder,
        sortOrder: raw.sortOrder,
        disciplines: raw.disciplines,
        cards: raw.cards,
        dueIds: raw.dueIds,
        studiedIds: raw.studiedIds,
        masteredCount: raw.masteredCount,
        subcategories,
      };

      let sec = sectionsMap.get(group.sectionId);
      if (!sec) {
        sec = {
          id: group.sectionId,
          title: group.sectionTitle,
          order: group.sectionOrder,
          termCount: 0,
          dueIds: [],
          studiedIds: [],
          masteredCount: 0,
          groups: [],
        };
        sectionsMap.set(group.sectionId, sec);
      }
      sec.termCount += group.cards.length;
      sec.dueIds.push(...group.dueIds);
      sec.studiedIds.push(...group.studiedIds);
      sec.masteredCount += group.masteredCount;
      sec.groups.push(group);
    }

    const sections = Array.from(sectionsMap.values()).sort((a, b) => a.order - b.order);
    for (const sec of sections) {
      sec.groups.sort((a, b) => a.sortOrder - b.sortOrder || b.cards.length - a.cards.length);
    }
    return sections;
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

  const toggleSectionExpand = (sectionId: string) => {
    haptic('light');
    setExpandedSections((prev) => ({ ...prev, [sectionId]: !prev[sectionId] }));
  };

  const toggleCategoryExpand = (catId: string) => {
    haptic('light');
    setExpandedCategories((prev) => ({ ...prev, [catId]: !prev[catId] }));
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
          <p className="mt-0.5 flex items-center gap-2 text-xs sm:text-sm text-[var(--text-muted)] tabular-nums">
            <span>
              {filteredCards.length} terms · {studiedInFilter.length} studied
            </span>
            {(trackFilter !== 'ALL' || levelFilter !== 'ALL') && (
              <button
                type="button"
                onClick={() => {
                  haptic('light');
                  setTrackFilter('ALL');
                  setLevelFilter('ALL');
                }}
                data-testid="categories-reset-filters-btn"
                className="font-semibold text-[var(--accent)] hover:underline cursor-pointer"
              >
                Reset
              </button>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            onOpenBrowser({
              filter: trackFilter === 'ALL' ? 'ALL' : trackFilter,
              categoryId: null,
              subcategoryId: null,
            })
          }
          data-testid="browse-all-btn"
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs sm:text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] min-h-[44px] whitespace-nowrap cursor-pointer shrink-0"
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
            onClick={() => onOpenBrowser({ filter: 'INBOX', categoryId: null, subcategoryId: null })}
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
            onClick={() => onOpenBrowser({ filter: 'INBOX', categoryId: null, subcategoryId: null })}
            className="rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] min-h-[44px] whitespace-nowrap cursor-pointer shrink-0"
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
          onClick={() => onOpenBrowser({ filter: 'ASK_GYM', categoryId: null, subcategoryId: null })}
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
            onClick={() =>
              onOpenBrowser({ filter: 'ASK_GYM', categoryId: null, subcategoryId: null })
            }
            className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] min-h-[44px] whitespace-nowrap cursor-pointer"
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
              className="rounded-xl bg-[var(--accent-soft)] px-3 py-2 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft-hover)] min-h-[44px] whitespace-nowrap cursor-pointer"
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
                onClick={() => {
                  haptic('light');
                  setTrackFilter(opt.value);
                }}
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
            onClick={() => {
              haptic('light');
              setLevelFilter('ALL');
            }}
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
                onClick={() => {
                  haptic('light');
                  setLevelFilter(lvl);
                }}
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

      {/* Expandable Thematic Groups (Select Whole Group to Study/Test or Expand Categories) */}
      {sectionedCategories.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center">
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            No matching terms in this filter
          </p>
        </div>
      ) : (
        <div className="mt-5 space-y-3" data-testid="category-sections">
          {sectionedCategories.map((section) => {
            const isSectionExpanded = Boolean(expandedSections[section.id]);
            const sectionHasStudied = section.studiedIds.length > 0;
            const sectionMasteryPct =
              section.termCount > 0
                ? Math.round((section.masteredCount / section.termCount) * 100)
                : 0;
            const sectionTestCount = Math.min(section.studiedIds.length, safeTestLimit);

            return (
              <section
                key={section.id}
                aria-labelledby={`section-heading-${section.id}`}
                data-testid={`category-section-${section.id}`}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden"
              >
                {/* Expandable Group Header with Whole-Group Study & Test */}
                <div className="flex items-center justify-between gap-2.5 px-4 py-3.5 sm:px-5">
                  <button
                    type="button"
                    onClick={() => toggleSectionExpand(section.id)}
                    aria-expanded={isSectionExpanded}
                    aria-controls={`section-body-${section.id}`}
                    data-testid={`expand-section-${section.id}`}
                    className="min-w-0 flex-1 text-left cursor-pointer min-h-[44px] flex flex-col justify-center"
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      <ChevronDown
                        className={`w-4 h-4 mt-0.5 shrink-0 transition-transform duration-200 ${
                          isSectionExpanded
                            ? 'rotate-180 text-[var(--accent)]'
                            : 'text-[var(--text-muted)]'
                        }`}
                      />
                      <h2
                        id={`section-heading-${section.id}`}
                        className="font-display text-sm sm:text-base font-bold leading-snug text-[var(--text-primary)] line-clamp-2"
                      >
                        {section.title}
                      </h2>
                    </div>
                    <p className="mt-0.5 pl-6 text-xs text-[var(--text-muted)] tabular-nums truncate">
                      {section.studiedIds.length > 0 ? (
                        <>
                          {section.termCount} terms · {section.studiedIds.length} studied
                          {sectionMasteryPct > 0 ? ` · ${sectionMasteryPct}%` : ''}
                        </>
                      ) : (
                        <>
                          {section.groups.length}{' '}
                          {section.groups.length === 1 ? 'category' : 'categories'} ·{' '}
                          {section.termCount} terms
                        </>
                      )}
                    </p>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={section.dueIds.length === 0}
                      onClick={() =>
                        onStartCustomSession({
                          mode: 'filtered-srs',
                          title: section.title,
                          cardIds: section.dueIds.slice(0, 30),
                        })
                      }
                      aria-label={`Study ${section.title}`}
                      data-testid={`study-section-${section.id}`}
                      className="rounded-xl bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] disabled:opacity-40 min-h-[44px] whitespace-nowrap cursor-pointer"
                    >
                      Study
                    </button>
                    <button
                      type="button"
                      disabled={!sectionHasStudied}
                      title={
                        sectionHasStudied
                          ? `Test up to ${sectionTestCount} studied cards across ${section.title}`
                          : 'Study cards in this group first to unlock tests'
                      }
                      onClick={() =>
                        onStartCustomSession({
                          mode: 'category-test',
                          title: `Test · ${section.title}`,
                          cardIds: shuffleIds(section.studiedIds).slice(0, safeTestLimit),
                        })
                      }
                      aria-label={`Test ${section.title}`}
                      data-testid={`test-section-${section.id}`}
                      className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-40 disabled:cursor-not-allowed min-h-[44px] whitespace-nowrap cursor-pointer"
                    >
                      Test
                    </button>
                  </div>
                </div>

                {isSectionExpanded && (
                  <div
                    id={`section-body-${section.id}`}
                    data-testid={`section-panel-${section.id}`}
                    className="border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)]/40 divide-y divide-[var(--border-subtle)]"
                  >
                    {section.groups.map((group) => {
                      const masteryPct =
                        group.cards.length > 0
                          ? Math.round((group.masteredCount / group.cards.length) * 100)
                          : 0;
                      const discLabel =
                        trackFilter === 'COMMON'
                          ? 'Common'
                          : Array.from(group.disciplines)
                              .map((d) => (d === 'Both' ? 'Hall & Body' : d))
                              .join(' / ');
                  const hasStudied = group.studiedIds.length > 0;
                  const hasSubcategories = group.subcategories.length > 1;
                  const isExpanded = Boolean(expandedCategories[group.id]);

                  return (
                    <div key={group.id} data-testid={`category-row-${group.id}`}>
                      <div className="flex items-center justify-between gap-2.5 px-4 py-3.5 sm:px-5">
                        {hasSubcategories ? (
                          <button
                            type="button"
                            onClick={() => toggleCategoryExpand(group.id)}
                            aria-expanded={isExpanded}
                            aria-controls={`subcategories-${group.id}`}
                            data-testid={`expand-category-${group.id}`}
                            className="min-w-0 flex-1 text-left cursor-pointer group min-h-[44px] flex flex-col justify-center"
                          >
                            <div className="flex items-start gap-1.5 min-w-0">
                              <ChevronDown
                                className={`w-4 h-4 mt-0.5 shrink-0 transition-transform duration-200 ${
                                  isExpanded
                                    ? 'rotate-180 text-[var(--accent)]'
                                    : 'text-[var(--text-muted)]'
                                }`}
                              />
                              <h3 className="font-display text-sm sm:text-base font-semibold leading-snug text-[var(--text-primary)] line-clamp-2">
                                {group.nameEn}
                              </h3>
                            </div>
                            <p className="mt-0.5 pl-5.5 text-xs text-[var(--text-muted)] tabular-nums truncate">
                              {group.subcategories.length} topics · {group.cards.length} terms ·{' '}
                              {group.studiedIds.length} studied
                              {masteryPct > 0 ? ` · ${masteryPct}%` : ''}
                            </p>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              onOpenBrowser({
                                filter: trackFilter === 'ALL' ? 'ALL' : trackFilter,
                                categoryId: group.id,
                                subcategoryId: null,
                              })
                            }
                            aria-label={`Browse ${group.nameEn} cards`}
                            className="min-w-0 flex-1 text-left cursor-pointer group min-h-[44px] flex flex-col justify-center"
                          >
                            <div className="flex items-start gap-1 min-w-0">
                              <h3 className="font-display text-sm sm:text-base font-semibold leading-snug text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors line-clamp-2">
                                {group.nameEn}
                              </h3>
                              <ChevronRight className="w-3.5 h-3.5 mt-1 shrink-0 text-[var(--text-muted)] opacity-65 group-hover:text-[var(--accent)] transition-colors" />
                            </div>
                            <p className="mt-0.5 text-xs text-[var(--text-muted)] tabular-nums truncate">
                              {discLabel} · {group.cards.length} terms · {group.studiedIds.length}{' '}
                              studied
                              {masteryPct > 0 ? ` · ${masteryPct}%` : ''}
                            </p>
                          </button>
                        )}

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
                            className="rounded-xl bg-[var(--accent-soft)] px-3 py-2 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft-hover)] disabled:opacity-40 min-h-[44px] whitespace-nowrap cursor-pointer"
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
                            className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-40 disabled:cursor-not-allowed min-h-[44px] whitespace-nowrap cursor-pointer"
                          >
                            Test
                          </button>
                        </div>
                      </div>

                      {/* Expandable Subcategories Drawer */}
                      {hasSubcategories && isExpanded && (
                        <div
                          id={`subcategories-${group.id}`}
                          data-testid={`subcategories-panel-${group.id}`}
                          className="border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)]/75 divide-y divide-[var(--border-subtle)]/80"
                        >
                          {group.subcategories.map((sub) => {
                            const subMasteryPct =
                              sub.cards.length > 0
                                ? Math.round((sub.masteredCount / sub.cards.length) * 100)
                                : 0;
                            const subHasStudied = sub.studiedIds.length > 0;
                            const subTestCount = Math.min(sub.studiedIds.length, safeTestLimit);

                            return (
                              <div
                                key={sub.id}
                                data-testid={`subcategory-row-${sub.id}`}
                                className="flex items-center justify-between gap-2.5 pl-9 pr-4 py-3 sm:pl-11 sm:pr-5"
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    onOpenBrowser({
                                      filter: trackFilter === 'ALL' ? 'ALL' : trackFilter,
                                      categoryId: group.id,
                                      subcategoryId: sub.id,
                                    })
                                  }
                                  aria-label={`Browse ${sub.name} cards`}
                                  data-testid={`browse-subcategory-${sub.id}`}
                                  className="min-w-0 flex-1 text-left cursor-pointer group min-h-[44px] flex flex-col justify-center"
                                >
                                  <div className="flex items-start gap-1 min-w-0">
                                    <span className="text-xs sm:text-sm font-medium leading-snug text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors line-clamp-2">
                                      {sub.name}
                                    </span>
                                    <ChevronRight className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[var(--text-muted)] opacity-60 group-hover:text-[var(--accent)] transition-colors" />
                                  </div>
                                  <p className="mt-0.5 text-[11px] text-[var(--text-muted)] tabular-nums truncate">
                                    {sub.cards.length} terms · {sub.studiedIds.length} studied
                                    {subMasteryPct > 0 ? ` · ${subMasteryPct}%` : ''}
                                  </p>
                                </button>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    disabled={sub.dueIds.length === 0}
                                    onClick={() =>
                                      onStartCustomSession({
                                        mode: 'filtered-srs',
                                        title: sub.name,
                                        cardIds: sub.dueIds.slice(0, 25),
                                      })
                                    }
                                    aria-label={`Study ${sub.name}`}
                                    data-testid={`study-subcategory-${sub.id}`}
                                    className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft-hover)] disabled:opacity-40 min-h-[42px] whitespace-nowrap cursor-pointer"
                                  >
                                    Study
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!subHasStudied}
                                    title={
                                      subHasStudied
                                        ? `Test up to ${subTestCount} studied cards`
                                        : 'Study cards in this subtopic first to unlock tests'
                                    }
                                    onClick={() =>
                                      onStartCustomSession({
                                        mode: 'category-test',
                                        title: `Test · ${sub.name}`,
                                        cardIds: shuffleIds(sub.studiedIds).slice(0, safeTestLimit),
                                      })
                                    }
                                    aria-label={`Test ${sub.name}`}
                                    data-testid={`test-subcategory-${sub.id}`}
                                    className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-40 disabled:cursor-not-allowed min-h-[42px] whitespace-nowrap cursor-pointer"
                                  >
                                    Test
                                  </button>
                                </div>
                              </div>
                            );
                          })}

                          {/* Quick Browse All Cards in This Category */}
                          <div className="pl-9 pr-4 py-2 sm:pl-11 sm:pr-5 flex items-center justify-between gap-2">
                            <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                              {discLabel} · {group.cards.length} total
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                onOpenBrowser({
                                  filter: trackFilter === 'ALL' ? 'ALL' : trackFilter,
                                  categoryId: group.id,
                                  subcategoryId: null,
                                })
                              }
                              aria-label={`Browse all ${group.nameEn} cards`}
                              className="inline-flex items-center gap-1 py-1.5 text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer min-h-[36px]"
                            >
                              <span>Browse all {group.cards.length}</span>
                              <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </main>
  );
});
