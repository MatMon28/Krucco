import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { ChevronDown, Inbox, MessageCircleQuestion, X } from 'lucide-react';
import { findSimilarCards } from '../domain/search';
import {
  INBOX_CATEGORY_ID,
  INBOX_CATEGORY_NAME,
  type Card,
  type Discipline,
  type LevelNumber,
} from '../domain/types';
import { useSheetSwipeDismiss } from '../hooks/useSheetSwipeDismiss';

export interface CategoryOption {
  id: string;
  nameEn: string;
  nameDe: string;
}

interface QuickAddWordModalProps {
  categories: CategoryOption[];
  existingCards?: Card[];
  gymQuestionIds?: Set<string>;
  onToggleGymQuestion?: (cardId: string) => void;
  onSave: (card: Card, addToAskGym: boolean) => void;
  onClose: () => void;
}

const NEW_CATEGORY_SENTINEL = '__new_category__';

export const QuickAddWordModal: React.FC<QuickAddWordModalProps> = ({
  categories,
  existingCards = [],
  gymQuestionIds,
  onToggleGymQuestion,
  onSave,
  onClose,
}) => {
  const [german, setGerman] = useState('');
  const [english, setEnglish] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>(INBOX_CATEGORY_ID);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [showMore, setShowMore] = useState(false);
  const [discipline, setDiscipline] = useState<Discipline>('Both');
  const [level, setLevel] = useState<LevelNumber>(1);
  const [usageDe, setUsageDe] = useState('');
  const [askInGym, setAskInGym] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { dragHandleProps, sheetStyle, backdropStyle } = useSheetSwipeDismiss({ onClose });

  const deferredGerman = useDeferredValue(german);
  const deferredEnglish = useDeferredValue(english);

  const similarCards = useMemo(
    () => findSimilarCards(existingCards, deferredGerman, deferredEnglish, 3),
    [existingCards, deferredGerman, deferredEnglish]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanDe = german.trim();
    const cleanEn = english.trim();
    if (!cleanDe || !cleanEn) {
      setError('Enter both the German word and its English meaning.');
      return;
    }

    let catId = INBOX_CATEGORY_ID;
    let catNameEn = INBOX_CATEGORY_NAME;
    let catNameDe = INBOX_CATEGORY_NAME;

    if (selectedCategory === NEW_CATEGORY_SENTINEL) {
      const trimmedNew = newCategoryName.trim();
      if (!trimmedNew) {
        setError('Enter a category name or leave it in Inbox for later.');
        return;
      }
      catId =
        trimmedNew
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, '') || `custom_${Date.now()}`;
      catNameEn = trimmedNew;
      catNameDe = trimmedNew;
    } else if (selectedCategory !== INBOX_CATEGORY_ID) {
      const found = categories.find((c) => c.id === selectedCategory);
      if (found) {
        catId = found.id;
        catNameEn = found.nameEn;
        catNameDe = found.nameDe;
      }
    }

    const newCard: Card = {
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      discipline,
      level,
      category: catId,
      categoryNameEn: catNameEn,
      categoryNameDe: catNameDe,
      english: cleanEn,
      german: cleanDe,
      abbrDe: null,
      abbrEn: null,
      usageDe: usageDe.trim() || null,
      usageEn: null,
      explanation: null,
      isCustom: true,
    };

    onSave(newCard, askInGym);
    onClose();
  };

  const willGoToInbox = selectedCategory === INBOX_CATEGORY_ID;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-add-title"
      data-testid="quick-add-modal"
      style={backdropStyle}
      className="krucco-backdrop-in fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={sheetStyle}
        className="krucco-sheet-in flex flex-col w-full max-w-md max-h-[90svh] rounded-t-3xl sm:rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl overflow-hidden"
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
          className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3.5 touch-none"
        >
          <div>
            <h2
              id="quick-add-title"
              className="font-display text-base font-bold text-[var(--text-primary)]"
            >
              Add Word
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Save fast now, organize into a category anytime
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close add word modal"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-4 space-y-3.5 pb-safe">
          <div>
            <label htmlFor="quick-add-de" className="block text-xs font-medium text-[var(--text-muted)]">
              German
            </label>
            <input
              id="quick-add-de"
              type="text"
              autoFocus
              value={german}
              onChange={(e) => {
                setGerman(e.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g. der Abgang"
              className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm font-medium text-[var(--text-primary)] placeholder:text-[var(--text-muted)] min-h-[44px]"
            />
          </div>

          <div>
            <label htmlFor="quick-add-en" className="block text-xs font-medium text-[var(--text-muted)]">
              English
            </label>
            <input
              id="quick-add-en"
              type="text"
              value={english}
              onChange={(e) => {
                setEnglish(e.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g. dismount"
              className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] min-h-[44px]"
            />
          </div>

          {similarCards.length > 0 && (
            <div
              data-testid="quick-add-duplicates"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 space-y-2"
            >
              <p className="text-[11px] font-semibold text-[var(--text-muted)]">
                Already in deck ({similarCards.length})
              </p>
              <ul className="divide-y divide-[var(--border-subtle)]">
                {similarCards.map((match) => {
                  const flagged = gymQuestionIds?.has(match.id) ?? false;
                  return (
                    <li
                      key={match.id}
                      className="flex items-center justify-between gap-2 py-1.5 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {match.german}{' '}
                          <span className="font-normal text-[var(--text-secondary)]">
                            — {match.english}
                          </span>
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)] truncate">
                          {match.categoryNameEn}
                          {match.region ? ` · ${match.region}` : ''}
                        </p>
                      </div>
                      {onToggleGymQuestion && (
                        <button
                          type="button"
                          onClick={() => onToggleGymQuestion(match.id)}
                          aria-pressed={flagged}
                          className={`shrink-0 inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold min-h-[32px] whitespace-nowrap cursor-pointer transition-colors ${
                            flagged
                              ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                              : 'border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <MessageCircleQuestion className="w-3.5 h-3.5" />
                          <span>{flagged ? 'Flagged' : 'Ask in gym'}</span>
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <div>
            <label htmlFor="quick-add-cat" className="block text-xs font-medium text-[var(--text-muted)]">
              Category <span className="font-normal">(optional)</span>
            </label>
            <select
              id="quick-add-cat"
              value={selectedCategory}
              onChange={(e) => {
                setSelectedCategory(e.target.value);
                if (error) setError(null);
              }}
              className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm text-[var(--text-primary)] min-h-[44px]"
            >
              <option value={INBOX_CATEGORY_ID}>No category yet — save to Inbox</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.nameEn}
                </option>
              ))}
              <option value={NEW_CATEGORY_SENTINEL}>+ Create new category…</option>
            </select>

            {selectedCategory === NEW_CATEGORY_SENTINEL && (
              <input
                id="quick-add-new-cat"
                type="text"
                value={newCategoryName}
                onChange={(e) => {
                  setNewCategoryName(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="New category name…"
                aria-label="New category name"
                className="mt-2 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] min-h-[44px]"
              />
            )}

            {willGoToInbox && (
              <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                <Inbox className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                <span>Saved to Inbox with a reminder until you assign a category.</span>
              </p>
            )}
          </div>

          {/* Minimal Disclosure for Optional Details */}
          <div className="border-t border-[var(--border-subtle)] pt-2">
            <button
              type="button"
              onClick={() => setShowMore((v) => !v)}
              aria-expanded={showMore}
              className="flex w-full items-center justify-between py-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <span>More details (Track, Level, Example)</span>
              <ChevronDown
                className={`w-4 h-4 transition-transform duration-150 ${showMore ? 'rotate-180' : ''}`}
              />
            </button>

            {showMore && (
              <div className="mt-2.5 space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="quick-add-disc"
                      className="block text-xs font-medium text-[var(--text-muted)]"
                    >
                      Track
                    </label>
                    <select
                      id="quick-add-disc"
                      value={discipline}
                      onChange={(e) => setDiscipline(e.target.value as Discipline)}
                      className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] min-h-[42px]"
                    >
                      <option value="Both">Body &amp; Gym</option>
                      <option value="MAG">MAG</option>
                      <option value="WAG">WAG</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="quick-add-lvl"
                      className="block text-xs font-medium text-[var(--text-muted)]"
                    >
                      Level
                    </label>
                    <select
                      id="quick-add-lvl"
                      value={level}
                      onChange={(e) => setLevel(Number(e.target.value) as LevelNumber)}
                      className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] min-h-[42px]"
                    >
                      <option value={1}>Level 1</option>
                      <option value={2}>Level 2</option>
                      <option value={3}>Level 3</option>
                      <option value={4}>Level 4</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="quick-add-usage"
                    className="block text-xs font-medium text-[var(--text-muted)]"
                  >
                    Example sentence (DE)
                  </label>
                  <input
                    id="quick-add-usage"
                    type="text"
                    value={usageDe}
                    onChange={(e) => setUsageDe(e.target.value)}
                    placeholder="Optional German phrase…"
                    className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] min-h-[42px]"
                  />
                </div>

                <label className="flex items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5 text-xs text-[var(--text-primary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={askInGym}
                    onChange={(e) => setAskInGym(e.target.checked)}
                    className="h-4 w-4 accent-[var(--accent)]"
                  />
                  <MessageCircleQuestion className="w-4 h-4 text-[var(--accent)] shrink-0" />
                  <span>Also add to &ldquo;Ask in the gym&rdquo;</span>
                </label>
              </div>
            )}
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-[var(--accent)]">
              {error}
            </p>
          )}

          <div className="pt-1 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[var(--border-strong)] px-4 py-2.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] min-h-[44px] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="quick-add-save-btn"
              className="rounded-xl bg-[var(--accent)] px-5 py-2.5 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] min-h-[44px] cursor-pointer"
            >
              Save Word
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
