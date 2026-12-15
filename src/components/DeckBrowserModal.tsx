import React, { useMemo, useState } from 'react';
import { Eye, EyeOff, Plus, Search, Trash2, Volume2, X } from 'lucide-react';
import { isCommonMagWagCard } from '../domain/commonTerms';
import { isSpeechSupported, speakGerman } from '../domain/speech';
import type { Card, Discipline, LevelNumber } from '../domain/types';

type BrowserFilter = 'ALL' | 'COMMON' | 'HIDDEN' | Discipline;

interface DeckBrowserModalProps {
  cards: Card[];
  hiddenCardIds: Set<string>;
  initialFilter?: 'ALL' | 'HIDDEN';
  speechRate: number;
  onAddCustomCard: (card: Card) => void;
  onDeleteCustomCard: (cardId: string) => void;
  onToggleHideCard: (cardId: string) => void;
  onClose: () => void;
}

export const DeckBrowserModal: React.FC<DeckBrowserModalProps> = ({
  cards,
  hiddenCardIds,
  initialFilter = 'ALL',
  speechRate,
  onAddCustomCard,
  onDeleteCustomCard,
  onToggleHideCard,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [discFilter, setDiscFilter] = useState<BrowserFilter>(initialFilter);
  const [showAddForm, setShowAddForm] = useState(false);

  // Add Term form state
  const [english, setEnglish] = useState('');
  const [german, setGerman] = useState('');
  const [discipline, setDiscipline] = useState<Discipline>('Both');
  const [level, setLevel] = useState<LevelNumber>(1);
  const [categoryLabel, setCategoryLabel] = useState('Custom Terms');
  const [abbrDe, setAbbrDe] = useState('');
  const [abbrEn, setAbbrEn] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const speechAvailable = isSpeechSupported();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return cards.filter((c) => {
      if (discFilter === 'HIDDEN') {
        if (!hiddenCardIds.has(c.id)) return false;
      } else if (discFilter === 'COMMON') {
        if (!isCommonMagWagCard(c)) return false;
      } else if (discFilter !== 'ALL' && c.discipline !== discFilter) {
        return false;
      }
      if (!q) return true;
      return (
        c.english.toLowerCase().includes(q) ||
        c.german.toLowerCase().includes(q) ||
        c.categoryNameEn.toLowerCase().includes(q) ||
        (c.abbrDe && c.abbrDe.toLowerCase().includes(q)) ||
        (c.abbrEn && c.abbrEn.toLowerCase().includes(q))
      );
    });
  }, [cards, query, discFilter, hiddenCardIds]);

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const en = english.trim();
    const de = german.trim();
    if (!en || !de) {
      setFormError('Both English and German terms are required.');
      return;
    }

    const catText = categoryLabel.trim() || 'Custom Terms';
    const newCard: Card = {
      id: `custom-${Date.now()}`,
      discipline,
      level,
      category: catText.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
      categoryNameEn: catText,
      categoryNameDe: catText,
      english: en,
      german: de,
      abbrDe: abbrDe.trim() || null,
      abbrEn: abbrEn.trim() || null,
      isCustom: true,
    };

    onAddCustomCard(newCard);
    setEnglish('');
    setGerman('');
    setAbbrDe('');
    setAbbrEn('');
    setFormError(null);
    setShowAddForm(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="deck-browser-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs sm:p-6"
    >
      <div className="flex flex-col w-full max-w-3xl max-h-[90vh] rounded-t-3xl sm:rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-[var(--border-subtle)] px-6 py-4">
          <div>
            <h2
              id="deck-browser-title"
              className="font-display text-lg font-bold text-[var(--text-primary)]"
            >
              Deck Browser ({cards.length} terms)
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Search official MAG, WAG &amp; Body terms or add your own
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close deck browser"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search & Add Controls */}
        <div className="border-b border-[var(--border-subtle)] px-6 py-3.5 space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-muted)]" />
              <label htmlFor="deck-search-input" className="sr-only">
                Search terms
              </label>
              <input
                id="deck-search-input"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search English, German, apparatus, or abbreviation…"
                className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] py-2.5 pl-10 pr-4 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] min-h-[44px]"
              />
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="deck-disc-filter" className="sr-only">
                Filter by discipline
              </label>
              <select
                id="deck-disc-filter"
                value={discFilter}
                onChange={(e) => setDiscFilter(e.target.value as BrowserFilter)}
                className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm text-[var(--text-primary)] min-h-[44px]"
              >
                <option value="ALL">All</option>
                <option value="COMMON">Common MAG+WAG</option>
                <option value="MAG">MAG</option>
                <option value="WAG">WAG</option>
                <option value="Both">Body &amp; Pain</option>
                <option value="HIDDEN">Hidden ({hiddenCardIds.size})</option>
              </select>

              <button
                type="button"
                onClick={() => setShowAddForm((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] min-h-[44px] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Term</span>
              </button>
            </div>
          </div>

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
                    className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-2 text-sm text-[var(--text-primary)] min-h-[40px]"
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
                <p role="alert" className="text-xs font-medium text-[#9e2a38] dark:text-[#fca5af]">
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
        <div className="flex-1 overflow-y-auto px-6 py-2">
          <p className="py-2 text-xs text-[var(--text-muted)] tabular-nums">
            Showing {Math.min(filtered.length, 120)} of {filtered.length} matching terms
          </p>
          <ul className="divide-y divide-[var(--border-subtle)]">
            {filtered.slice(0, 120).map((card) => {
              const isHidden = hiddenCardIds.has(card.id);
              return (
                <li
                  key={card.id}
                  className={`flex items-center justify-between gap-3 py-3 ${isHidden ? 'opacity-65' : ''}`}
                >
                  <div className="min-w-0">
                    <p className="text-xs text-[var(--text-muted)]">
                      {card.categoryNameEn} · {card.discipline === 'Both' ? 'Body & Gym' : card.discipline} · L{card.level}
                      {card.abbrDe ? ` · ${card.abbrDe}` : ''}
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
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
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
                        onClick={() => onDeleteCustomCard(card.id)}
                        aria-label={`Delete custom term ${card.english}`}
                        className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[#9e2a38] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
};
