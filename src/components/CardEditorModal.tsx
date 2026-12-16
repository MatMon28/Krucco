import React, { useEffect, useState } from 'react';
import { Inbox, RotateCcw, X } from 'lucide-react';
import {
  INBOX_CATEGORY_ID,
  INBOX_CATEGORY_NAME,
  type Card,
  type CardOverride,
  type Discipline,
  type LevelNumber,
} from '../domain/types';
import { useSheetSwipeDismiss } from '../hooks/useSheetSwipeDismiss';
import type { CategoryOption } from './QuickAddWordModal';

interface CardEditorModalProps {
  card: Card;
  hasOverride: boolean;
  categories?: CategoryOption[];
  onSave: (override: CardOverride) => void;
  onResetOverride?: () => void;
  onClose: () => void;
}

const NEW_CATEGORY_SENTINEL = '__new_category__';

export const CardEditorModal: React.FC<CardEditorModalProps> = ({
  card,
  hasOverride,
  categories = [],
  onSave,
  onResetOverride,
  onClose,
}) => {
  const [german, setGerman] = useState(card.german);
  const [english, setEnglish] = useState(card.english);
  const [discipline, setDiscipline] = useState<Discipline>(card.discipline);
  const [level, setLevel] = useState<LevelNumber>(card.level);
  const [selectedCategory, setSelectedCategory] = useState<string>(card.category);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [abbrDe, setAbbrDe] = useState(card.abbrDe || '');
  const [abbrEn, setAbbrEn] = useState(card.abbrEn || '');
  const [usageDe, setUsageDe] = useState(card.usageDe || '');
  const [usageEn, setUsageEn] = useState(card.usageEn || '');
  const [explanation, setExplanation] = useState(card.explanation || '');
  const [error, setError] = useState<string | null>(null);
  const { dragHandleProps, sheetStyle, backdropStyle } = useSheetSwipeDismiss({ onClose });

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
      setError('Both German and English fields are required.');
      return;
    }

    let category = card.category;
    let categoryNameEn = card.categoryNameEn;
    let categoryNameDe = card.categoryNameDe;

    if (selectedCategory === NEW_CATEGORY_SENTINEL) {
      const trimmedNew = newCategoryName.trim();
      if (!trimmedNew) {
        setError('Enter a name for the new category.');
        return;
      }
      category =
        trimmedNew
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, '') || `custom_${Date.now()}`;
      categoryNameEn = trimmedNew;
      categoryNameDe = trimmedNew;
    } else if (selectedCategory === INBOX_CATEGORY_ID) {
      category = INBOX_CATEGORY_ID;
      categoryNameEn = INBOX_CATEGORY_NAME;
      categoryNameDe = INBOX_CATEGORY_NAME;
    } else if (selectedCategory !== card.category) {
      const found = categories.find((c) => c.id === selectedCategory);
      if (found) {
        category = found.id;
        categoryNameEn = found.nameEn;
        categoryNameDe = found.nameDe;
      }
    }

    onSave({
      german: cleanDe,
      english: cleanEn,
      discipline,
      level,
      category,
      categoryNameEn,
      categoryNameDe,
      abbrDe: abbrDe.trim() || null,
      abbrEn: abbrEn.trim() || null,
      usageDe: usageDe.trim() || null,
      usageEn: usageEn.trim() || null,
      explanation: explanation.trim() || null,
    });
    onClose();
  };

  const hasCurrentInOptions =
    card.category === INBOX_CATEGORY_ID || categories.some((c) => c.id === card.category);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="card-editor-title"
      data-testid="card-editor-modal"
      style={backdropStyle}
      className="krucco-backdrop-in fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-[2px] sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={sheetStyle}
        className="krucco-sheet-in flex flex-col w-full max-w-lg max-h-[90svh] rounded-t-3xl sm:rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl overflow-hidden"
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
          <div className="min-w-0">
            <h2
              id="card-editor-title"
              className="font-display text-base font-bold text-[var(--text-primary)]"
            >
              Edit Card
            </h2>
            <p className="text-xs text-[var(--text-muted)] truncate">
              {card.categoryNameEn} · {card.isCustom ? 'Custom term' : 'Official term'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close card editor"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-4 space-y-3.5 pb-safe">
          <div>
            <label htmlFor="edit-card-de" className="block text-xs font-medium text-[var(--text-muted)]">
              German
            </label>
            <input
              id="edit-card-de"
              type="text"
              value={german}
              onChange={(e) => {
                setGerman(e.target.value);
                if (error) setError(null);
              }}
              className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm font-medium text-[var(--text-primary)] min-h-[44px]"
            />
          </div>

          <div>
            <label htmlFor="edit-card-en" className="block text-xs font-medium text-[var(--text-muted)]">
              English
            </label>
            <input
              id="edit-card-en"
              type="text"
              value={english}
              onChange={(e) => {
                setEnglish(e.target.value);
                if (error) setError(null);
              }}
              className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm text-[var(--text-primary)] min-h-[44px]"
            />
          </div>

          <div>
            <label htmlFor="edit-card-cat" className="block text-xs font-medium text-[var(--text-muted)]">
              Category
            </label>
            <select
              id="edit-card-cat"
              value={selectedCategory}
              onChange={(e) => {
                setSelectedCategory(e.target.value);
                if (error) setError(null);
              }}
              className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm text-[var(--text-primary)] min-h-[44px]"
            >
              <option value={INBOX_CATEGORY_ID}>Inbox (unsorted)</option>
              {!hasCurrentInOptions && (
                <option value={card.category}>{card.categoryNameEn}</option>
              )}
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.nameEn}
                </option>
              ))}
              <option value={NEW_CATEGORY_SENTINEL}>+ Create new category…</option>
            </select>

            {selectedCategory === NEW_CATEGORY_SENTINEL && (
              <input
                id="edit-card-new-cat"
                type="text"
                value={newCategoryName}
                onChange={(e) => {
                  setNewCategoryName(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="New category name…"
                aria-label="New category name"
                className="mt-2 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] min-h-[44px]"
              />
            )}

            {selectedCategory === INBOX_CATEGORY_ID && (
              <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                <Inbox className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                <span>Pick a category above to finish this word and clear it from Inbox.</span>
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="edit-card-disc" className="block text-xs font-medium text-[var(--text-muted)]">
                Track
              </label>
              <select
                id="edit-card-disc"
                value={discipline}
                onChange={(e) => setDiscipline(e.target.value as Discipline)}
                className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm text-[var(--text-primary)] min-h-[44px]"
              >
                <option value="MAG">MAG</option>
                <option value="WAG">WAG</option>
                <option value="Both">Body &amp; Gym</option>
              </select>
            </div>
            <div>
              <label htmlFor="edit-card-level" className="block text-xs font-medium text-[var(--text-muted)]">
                Level
              </label>
              <select
                id="edit-card-level"
                value={level}
                onChange={(e) => setLevel(Number(e.target.value) as LevelNumber)}
                className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm text-[var(--text-primary)] min-h-[44px]"
              >
                <option value={1}>Level 1</option>
                <option value={2}>Level 2</option>
                <option value={3}>Level 3</option>
                <option value={4}>Level 4</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="edit-card-abbr-de" className="block text-xs font-medium text-[var(--text-muted)]">
                Abbr. (DE)
              </label>
              <input
                id="edit-card-abbr-de"
                type="text"
                value={abbrDe}
                onChange={(e) => setAbbrDe(e.target.value)}
                placeholder="Optional"
                className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] min-h-[42px]"
              />
            </div>
            <div>
              <label htmlFor="edit-card-abbr-en" className="block text-xs font-medium text-[var(--text-muted)]">
                Abbr. (EN)
              </label>
              <input
                id="edit-card-abbr-en"
                type="text"
                value={abbrEn}
                onChange={(e) => setAbbrEn(e.target.value)}
                placeholder="Optional"
                className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] min-h-[42px]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="edit-card-usage-de" className="block text-xs font-medium text-[var(--text-muted)]">
              Example sentence (DE)
            </label>
            <textarea
              id="edit-card-usage-de"
              rows={2}
              value={usageDe}
              onChange={(e) => setUsageDe(e.target.value)}
              placeholder="Optional German gym phrase…"
              className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] resize-none"
            />
          </div>

          <div>
            <label htmlFor="edit-card-usage-en" className="block text-xs font-medium text-[var(--text-muted)]">
              Example translation (EN)
            </label>
            <textarea
              id="edit-card-usage-en"
              rows={2}
              value={usageEn}
              onChange={(e) => setUsageEn(e.target.value)}
              placeholder="Optional English translation…"
              className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] resize-none"
            />
          </div>

          <div>
            <label htmlFor="edit-card-expl" className="block text-xs font-medium text-[var(--text-muted)]">
              Explanation / Gym context
            </label>
            <textarea
              id="edit-card-expl"
              rows={2}
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              placeholder="Optional nuance or gym confirmation…"
              className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] resize-none"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-[var(--accent)]">
              {error}
            </p>
          )}

          <div className="pt-2 flex flex-wrap items-center justify-between gap-2">
            {hasOverride && !card.isCustom && onResetOverride ? (
              <button
                type="button"
                onClick={() => {
                  onResetOverride();
                  onClose();
                }}
                data-testid="reset-card-override-btn"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] min-h-[42px] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restore original</span>
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-[var(--border-strong)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] min-h-[42px] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                data-testid="save-card-edit-btn"
                className="rounded-xl bg-[var(--accent)] px-5 py-2 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] min-h-[42px] cursor-pointer"
              >
                Save changes
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
