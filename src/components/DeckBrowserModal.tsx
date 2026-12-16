import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Eye,
  EyeOff,
  MessageCircleQuestion,
  Pencil,
  Plus,
  Search,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { isCommonMagWagCard } from '../domain/commonTerms';
import { isInboxCard } from '../domain/importer';
import { compileCardSearchQuery, matchesCompiledCardSearch } from '../domain/search';
import { isSpeechSupported, speakGerman } from '../domain/speech';
import { isCardLearning, isCardMastered } from '../domain/srs';
import { getCardSubcategory, getSubcategoryName } from '../domain/subcategories';
import { useSheetSwipeDismiss } from '../hooks/useSheetSwipeDismiss';
import {
  INBOX_CATEGORY_ID,
  INBOX_CATEGORY_NAME,
  type ActiveSessionConfig,
  type Card,
  type CardOverride,
  type CardProgress,
  type Discipline,
  type LevelNumber,
} from '../domain/types';
import { CardEditorModal } from './CardEditorModal';
import type { CategoryOption } from './QuickAddWordModal';

export type BrowserFilter = 'ALL' | 'INBOX' | 'ASK_GYM' | 'COMMON' | 'HIDDEN' | Discipline;

interface DeckBrowserModalProps {
  cards: Card[];
  categories: CategoryOption[];
  progressMap?: Record<string, CardProgress>;
  hiddenCardIds: Set<string>;
  gymQuestionIds: Set<string>;
  overriddenCardIds: Set<string>;
  initialFilter?: BrowserFilter;
  initialCategory?: string | null;
  initialSubcategory?: string | null;
  speechRate: number;
  onAddCustomCard: (card: Card) => void;
  onDeleteCustomCard: (cardId: string) => void;
  onToggleHideCard: (cardId: string) => void;
  onToggleGymQuestion: (cardId: string) => void;
  onSaveCardOverride: (cardId: string, override: CardOverride) => void;
  onResetCardOverride: (cardId: string) => void;
  onStartStudySession?: (config: ActiveSessionConfig) => void;
  onClose: () => void;
}

const INITIAL_PAGE_SIZE = 40;
const LOAD_MORE_STEP = 60;

export const DeckBrowserModal: React.FC<DeckBrowserModalProps> = ({
  cards,
  categories,
  progressMap = {},
  hiddenCardIds,
  gymQuestionIds,
  overriddenCardIds,
  initialFilter = 'ALL',
  initialCategory = null,
  initialSubcategory = null,
  speechRate,
  onAddCustomCard,
  onDeleteCustomCard,
  onToggleHideCard,
  onToggleGymQuestion,
  onSaveCardOverride,
  onResetCardOverride,
  onStartStudySession,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [discFilter, setDiscFilter] = useState<BrowserFilter>(initialFilter);
  const [categoryFilter, setCategoryFilter] = useState<string | null>(initialCategory);
  const [subcategoryFilter, setSubcategoryFilter] = useState<string | null>(initialSubcategory);
  const [visibleLimit, setVisibleLimit] = useState(INITIAL_PAGE_SIZE);
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const { dragHandleProps, sheetStyle, backdropStyle } = useSheetSwipeDismiss({
    onClose,
    enabled: !editingCardId,
  });

  // Add Term form state
  const [english, setEnglish] = useState('');
  const [german, setGerman] = useState('');
  const [discipline, setDiscipline] = useState<Discipline>('Both');
  const [level, setLevel] = useState<LevelNumber>(1);
  const [categoryLabel, setCategoryLabel] = useState('');
  const [abbrDe, setAbbrDe] = useState('');
  const [abbrEn, setAbbrEn] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const speechAvailable = useMemo(() => isSpeechSupported(), []);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Auto-focus search input on desktop (fine pointer) so `/` or Cmd/Ctrl+K lets you type immediately
  useEffect(() => {
    if (window.matchMedia && window.matchMedia('(pointer: fine)').matches) {
      searchInputRef.current?.focus();
    }
  }, []);

  // Close on Escape (only when stacked CardEditorModal is not open)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !editingCardId) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingCardId, onClose]);

  // Reset visible pagination when filters change
  useEffect(() => {
    setVisibleLimit(INITIAL_PAGE_SIZE);
    setConfirmDeleteId(null);
  }, [deferredQuery, discFilter, categoryFilter, subcategoryFilter]);

  const activeCategoryName = useMemo(() => {
    if (!categoryFilter) return null;
    const match = cards.find((c) => c.category === categoryFilter);
    return match ? match.categoryNameEn : categoryFilter;
  }, [cards, categoryFilter]);

  const activeSubcategoryName = useMemo(() => {
    if (!subcategoryFilter) return null;
    return getSubcategoryName(subcategoryFilter) ?? subcategoryFilter;
  }, [subcategoryFilter]);

  const editingCard = useMemo(
    () => (editingCardId ? cards.find((c) => c.id === editingCardId) ?? null : null),
    [cards, editingCardId]
  );

  const inboxCount = useMemo(() => cards.filter(isInboxCard).length, [cards]);

  const compiledTokens = useMemo(() => compileCardSearchQuery(deferredQuery), [deferredQuery]);

  const filtered = useMemo(() => {
    return cards.filter((c) => {
      if (categoryFilter && c.category !== categoryFilter) {
        return false;
      }
      if (subcategoryFilter && getCardSubcategory(c)?.id !== subcategoryFilter) {
        return false;
      }
      if (discFilter === 'INBOX') {
        if (!isInboxCard(c)) return false;
      } else if (discFilter === 'ASK_GYM') {
        if (!gymQuestionIds.has(c.id)) return false;
      } else if (discFilter === 'HIDDEN') {
        if (!hiddenCardIds.has(c.id)) return false;
      } else if (discFilter === 'COMMON') {
        if (!isCommonMagWagCard(c)) return false;
      } else if (discFilter !== 'ALL' && c.discipline !== discFilter) {
        return false;
      }
      return matchesCompiledCardSearch(c, compiledTokens);
    });
  }, [
    cards,
    compiledTokens,
    discFilter,
    categoryFilter,
    subcategoryFilter,
    hiddenCardIds,
    gymQuestionIds,
  ]);

  const studyableFilteredIds = useMemo(
    () => filtered.filter((c) => !hiddenCardIds.has(c.id)).map((c) => c.id),
    [filtered, hiddenCardIds]
  );

  const displayed = useMemo(() => filtered.slice(0, visibleLimit), [filtered, visibleLimit]);
  const remainingCount = Math.max(0, filtered.length - displayed.length);

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const en = english.trim();
    const de = german.trim();
    if (!en || !de) {
      setFormError('Both English and German terms are required.');
      return;
    }

    const catText = categoryLabel.trim();
    const categoryId = catText
      ? catText.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || INBOX_CATEGORY_ID
      : INBOX_CATEGORY_ID;
    const resolvedCategoryName = catText || INBOX_CATEGORY_NAME;

    const newCard: Card = {
      id: `custom-${Date.now()}`,
      discipline,
      level,
      category: categoryId,
      categoryNameEn: resolvedCategoryName,
      categoryNameDe: resolvedCategoryName,
      english: en,
      german: de,
      abbrDe: abbrDe.trim() || null,
      abbrEn: abbrEn.trim() || null,
      isCustom: true,
    };

    onAddCustomCard(newCard);
    setEnglish('');
    setGerman('');
    setCategoryLabel('');
    setAbbrDe('');
    setAbbrEn('');
    setFormError(null);
    setShowAddForm(false);
  };

  const titleText =
    discFilter === 'INBOX'
      ? `${INBOX_CATEGORY_NAME} (${inboxCount})`
      : discFilter === 'ASK_GYM'
        ? `Ask in the gym (${gymQuestionIds.size})`
        : activeSubcategoryName
          ? `${activeSubcategoryName} (${filtered.length})`
          : activeCategoryName
            ? `${activeCategoryName} (${filtered.length})`
            : `Card Browser (${cards.length} terms)`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="deck-browser-title"
      data-testid="deck-browser-modal"
      style={backdropStyle}
      className="krucco-backdrop-in fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget && !editingCard) onClose();
      }}
    >
      <div
        style={sheetStyle}
        className="krucco-sheet-in flex flex-col w-full max-w-3xl max-h-[92svh] rounded-t-3xl sm:rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl overflow-hidden"
      >
        <div
          {...dragHandleProps}
          className="sm:hidden pt-3 pb-1 flex justify-center touch-none cursor-grab active:cursor-grabbing"
          aria-hidden="true"
        >
          <div className="h-1 w-10 rounded-full bg-[var(--border-strong)]" />
        </div>

        {/* Header */}
        <div
          {...dragHandleProps}
          className="flex items-center justify-between gap-4 border-b border-[var(--border-subtle)] px-5 sm:px-6 py-3.5 sm:py-4 touch-none"
        >
          <div className="min-w-0">
            <h2
              id="deck-browser-title"
              className="font-display text-lg font-bold leading-snug text-[var(--text-primary)] line-clamp-2"
            >
              {titleText}
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              {discFilter === 'INBOX'
                ? 'Words saved without a category — tap edit to organize them'
                : discFilter === 'ASK_GYM'
                  ? 'Cards flagged to confirm with coaches or teammates in the gym'
                  : 'Browse, edit, flag, or search every card without starting a session'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close card browser"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search & Filter Controls */}
        <div className="border-b border-[var(--border-subtle)] px-5 sm:px-6 py-3.5 space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-muted)]" />
              <label htmlFor="deck-search-input" className="sr-only">
                Search terms
              </label>
              <input
                ref={searchInputRef}
                id="deck-search-input"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search German, English, category, or abbr…"
                className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] py-2.5 pl-10 pr-4 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] min-h-[44px]"
              />
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="deck-disc-filter" className="sr-only">
                Filter cards
              </label>
              <select
                id="deck-disc-filter"
                value={discFilter}
                onChange={(e) => setDiscFilter(e.target.value as BrowserFilter)}
                className="flex-1 sm:flex-none rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm text-[var(--text-primary)] min-h-[44px]"
              >
                <option value="ALL">All ({cards.length})</option>
                <option value="INBOX">Inbox ({inboxCount})</option>
                <option value="ASK_GYM">Ask in the gym ({gymQuestionIds.size})</option>
                <option value="COMMON">Common MAG+WAG</option>
                <option value="MAG">MAG</option>
                <option value="WAG">WAG</option>
                <option value="Both">Body &amp; Pain</option>
                <option value="HIDDEN">Hidden ({hiddenCardIds.size})</option>
              </select>

              <button
                type="button"
                onClick={() => setShowAddForm((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 sm:px-4 py-2.5 text-sm font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] min-h-[44px] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add</span>
              </button>
            </div>
          </div>

          {(activeCategoryName || activeSubcategoryName) && (
            <div
              data-testid="browser-active-scope"
              className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg-subtle)] px-3 py-2 text-xs"
            >
              <span className="text-[var(--text-secondary)] truncate">
                {activeSubcategoryName ? (
                  <>
                    Subtopic: <strong className="text-[var(--text-primary)]">{activeSubcategoryName}</strong>
                    {activeCategoryName ? ` · ${activeCategoryName}` : ''}
                  </>
                ) : (
                  <>
                    Category: <strong className="text-[var(--text-primary)]">{activeCategoryName}</strong>
                  </>
                )}
              </span>
              <div className="flex items-center gap-2.5 shrink-0">
                {activeSubcategoryName && activeCategoryName && (
                  <button
                    type="button"
                    onClick={() => setSubcategoryFilter(null)}
                    className="font-semibold text-[var(--accent)] hover:underline whitespace-nowrap cursor-pointer"
                  >
                    Whole category
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setCategoryFilter(null);
                    setSubcategoryFilter(null);
                  }}
                  className="font-semibold text-[var(--accent)] hover:underline whitespace-nowrap cursor-pointer"
                >
                  Show all
                </button>
              </div>
            </div>
          )}

          {showAddForm && (
            <form
              onSubmit={handleAddSubmit}
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="add-term-en" className="block text-xs font-medium text-[var(--text-muted)]">
                    English term
                  </label>
                  <input
                    id="add-term-en"
                    type="text"
                    value={english}
                    onChange={(e) => setEnglish(e.target.value)}
                    placeholder="e.g. giant swing"
                    className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] min-h-[40px]"
                  />
                </div>
                <div>
                  <label htmlFor="add-term-de" className="block text-xs font-medium text-[var(--text-muted)]">
                    German term
                  </label>
                  <input
                    id="add-term-de"
                    type="text"
                    value={german}
                    onChange={(e) => setGerman(e.target.value)}
                    placeholder="e.g. die Riesenfelge"
                    className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] min-h-[40px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="add-term-disc" className="block text-xs font-medium text-[var(--text-muted)]">
                    Discipline
                  </label>
                  <select
                    id="add-term-disc"
                    value={discipline}
                    onChange={(e) => setDiscipline(e.target.value as Discipline)}
                    className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-2 text-sm text-[var(--text-primary)] min-h-[40px]"
                  >
                    <option value="MAG">MAG</option>
                    <option value="WAG">WAG</option>
                    <option value="Both">Both</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="add-term-lvl" className="block text-xs font-medium text-[var(--text-muted)]">
                    Level
                  </label>
                  <select
                    id="add-term-lvl"
                    value={level}
                    onChange={(e) => setLevel(Number(e.target.value) as LevelNumber)}
                    className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-2 text-sm text-[var(--text-primary)] min-h-[40px]"
                  >
                    <option value={1}>Level 1</option>
                    <option value={2}>Level 2</option>
                    <option value={3}>Level 3</option>
                    <option value={4}>Level 4</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="add-term-cat" className="block text-xs font-medium text-[var(--text-muted)]">
                    Category
                  </label>
                  <input
                    id="add-term-cat"
                    type="text"
                    value={categoryLabel}
                    onChange={(e) => setCategoryLabel(e.target.value)}
                    placeholder="Leave empty for Inbox"
                    className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] min-h-[40px]"
                  />
                </div>
                <div>
                  <label htmlFor="add-term-abbr" className="block text-xs font-medium text-[var(--text-muted)]">
                    Abbr. (DE / EN)
                  </label>
                  <div className="mt-1 flex gap-1.5">
                    <input
                      id="add-term-abbr"
                      type="text"
                      value={abbrDe}
                      onChange={(e) => setAbbrDe(e.target.value)}
                      placeholder="DE"
                      aria-label="German abbreviation"
                      className="w-1/2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-2 text-xs text-[var(--text-primary)] min-h-[40px]"
                    />
                    <input
                      type="text"
                      value={abbrEn}
                      onChange={(e) => setAbbrEn(e.target.value)}
                      placeholder="EN"
                      aria-label="English abbreviation"
                      className="w-1/2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-2 text-xs text-[var(--text-primary)] min-h-[40px]"
                    />
                  </div>
                </div>
              </div>

              {formError && (
                <p role="alert" className="text-xs font-medium text-[var(--accent)]">
                  {formError}
                </p>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddForm(false);
                    setFormError(null);
                  }}
                  className="rounded-xl border border-[var(--border-strong)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] min-h-[38px] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] min-h-[38px] cursor-pointer"
                >
                  Save Term
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Term List */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-2 pb-safe">
          <div className="flex items-center justify-between gap-2 py-2">
            <p className="text-xs text-[var(--text-muted)] tabular-nums" data-testid="browser-count">
              Showing {displayed.length} of {filtered.length} matching terms
            </p>
            {onStartStudySession &&
              discFilter !== 'HIDDEN' &&
              studyableFilteredIds.length > 0 &&
              (query.trim().length > 0 ||
                discFilter !== 'ALL' ||
                activeCategoryName !== null ||
                activeSubcategoryName !== null) && (
                <button
                  type="button"
                  data-testid="browser-study-filtered-btn"
                  onClick={() => {
                    const label = query.trim()
                      ? `Search · ${query.trim()}`
                      : activeSubcategoryName ||
                        activeCategoryName ||
                        (discFilter === 'ASK_GYM'
                          ? 'Ask in the gym'
                          : discFilter === 'INBOX'
                            ? 'Inbox'
                            : 'Filtered Deck');
                    onStartStudySession({
                      mode: 'filtered-srs',
                      title: label,
                      cardIds: studyableFilteredIds.slice(0, 30),
                    });
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft-hover)] min-h-[36px] whitespace-nowrap cursor-pointer shrink-0"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>
                    Study {Math.min(studyableFilteredIds.length, 30)}
                    {studyableFilteredIds.length > 30 ? '+' : ''}
                  </span>
                </button>
              )}
          </div>

          {filtered.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                {discFilter === 'INBOX'
                  ? 'Inbox is clear'
                  : discFilter === 'ASK_GYM'
                    ? 'No cards in "Ask in the gym" yet'
                    : 'No matching cards found'}
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                {discFilter === 'INBOX'
                  ? 'Every saved word has been assigned to a category.'
                  : discFilter === 'ASK_GYM'
                    ? 'Tap the question icon during a session or on any card here to flag translations to confirm at training.'
                    : 'Try clearing your search or switching the filter.'}
              </p>
              {(query.trim().length > 0 ||
                discFilter !== 'ALL' ||
                categoryFilter !== null ||
                subcategoryFilter !== null) && (
                <button
                  type="button"
                  data-testid="browser-clear-filters-btn"
                  onClick={() => {
                    setQuery('');
                    setDiscFilter('ALL');
                    setCategoryFilter(null);
                    setSubcategoryFilter(null);
                  }}
                  className="mt-4 inline-flex items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] min-h-[40px] cursor-pointer"
                >
                  Clear filters
                </button>
              )}
            </div>
          ) : (
            <>
              <ul className="divide-y divide-[var(--border-subtle)]">
                {displayed.map((card) => {
                  const isHidden = hiddenCardIds.has(card.id);
                  const isGymQuestion = gymQuestionIds.has(card.id);
                  const isEdited = overriddenCardIds.has(card.id);
                  const prog = progressMap[card.id];
                  const statusLabel = isCardMastered(prog)
                    ? 'Mastered'
                    : isCardLearning(prog)
                      ? 'Learning'
                      : null;
                  const confirmingDelete = confirmDeleteId === card.id;
                  return (
                    <li
                      key={card.id}
                      className={`flex items-start sm:items-center justify-between gap-2.5 py-3 ${isHidden ? 'opacity-65' : ''}`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs text-[var(--text-muted)]">
                          {card.categoryNameEn} · {card.discipline === 'Both' ? 'Body & Gym' : card.discipline} · L{card.level}
                          {card.region ? ` · ${card.region}` : ''}
                          {card.abbrDe ? ` · ${card.abbrDe}` : ''}
                          {statusLabel ? ` · ${statusLabel}` : ''}
                          {isGymQuestion ? ' · Ask in gym' : ''}
                          {isEdited ? ' · Edited' : ''}
                          {card.isCustom ? ' · Custom' : ''}
                          {isHidden ? ' · Hidden' : ''}
                        </p>
                        <p className="mt-0.5 text-sm font-semibold text-[var(--text-primary)]">
                          {card.german}
                        </p>
                        <p className="text-sm text-[var(--text-secondary)]">{card.english}</p>
                        {card.usageDe && (
                          <p className="mt-1 text-xs text-[var(--text-muted)] italic">
                            “{card.usageDe}”
                          </p>
                        )}
                        {(card.explanation || card.notes) && (
                          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                            {card.explanation || card.notes}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {confirmingDelete ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] min-h-[38px] cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteCustomCard(card.id);
                                setConfirmDeleteId(null);
                              }}
                              data-testid={`browser-confirm-delete-${card.id}`}
                              className="rounded-lg border px-2.5 py-1.5 text-xs font-semibold rating-btn-again min-h-[38px] cursor-pointer"
                            >
                              Delete
                            </button>
                          </div>
                        ) : (
                          <>
                            {speechAvailable && (
                              <button
                                type="button"
                                onClick={() => speakGerman(card.german, speechRate)}
                                aria-label={`Listen to ${card.german}`}
                                className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent-soft-hover)] cursor-pointer"
                              >
                                <Volume2 className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onToggleGymQuestion(card.id)}
                              aria-pressed={isGymQuestion}
                              aria-label={
                                isGymQuestion
                                  ? `Remove ${card.english} from Ask in the gym`
                                  : `Add ${card.english} to Ask in the gym`
                              }
                              title={isGymQuestion ? 'Remove from Ask in the gym' : 'Add to Ask in the gym'}
                              data-testid={`browser-gym-${card.id}`}
                              className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors cursor-pointer ${
                                isGymQuestion
                                  ? 'bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent-soft-hover)]'
                                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              <MessageCircleQuestion className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingCardId(card.id)}
                              aria-label={`Edit ${card.english}`}
                              title="Edit card"
                              data-testid={`browser-edit-${card.id}`}
                              className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors cursor-pointer ${
                                isEdited
                                  ? 'bg-[var(--bg-subtle)] text-[var(--accent)] hover:bg-[var(--accent-soft)]'
                                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onToggleHideCard(card.id)}
                              aria-label={isHidden ? `Unhide ${card.english}` : `Hide ${card.english}`}
                              title={isHidden ? 'Restore card to study deck' : 'Hide card from study deck'}
                              className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors cursor-pointer ${
                                isHidden
                                  ? 'bg-[var(--bg-subtle)] text-[var(--accent)] hover:bg-[var(--accent-soft)]'
                                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              {isHidden ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                            </button>
                            {card.isCustom && (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(card.id)}
                                aria-label={`Delete custom term ${card.english}`}
                                data-testid={`browser-delete-${card.id}`}
                                className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--accent)] cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>

              {remainingCount > 0 && (
                <div className="py-4 flex items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((n) => n + LOAD_MORE_STEP)}
                    data-testid="browser-load-more-btn"
                    className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-2.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] min-h-[42px] cursor-pointer"
                  >
                    Show more ({remainingCount} remaining)
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibleLimit(filtered.length)}
                    className="rounded-xl px-3 py-2.5 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)] min-h-[42px] cursor-pointer"
                  >
                    Show all
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {editingCard && (
        <CardEditorModal
          card={editingCard}
          categories={categories}
          hasOverride={overriddenCardIds.has(editingCard.id)}
          onSave={(override) => onSaveCardOverride(editingCard.id, override)}
          onResetOverride={() => onResetCardOverride(editingCard.id)}
          onClose={() => setEditingCardId(null)}
        />
      )}
    </div>
  );
};
