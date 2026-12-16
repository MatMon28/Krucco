import React, { useEffect, useMemo } from 'react';
import { Check, RotateCcw, X } from 'lucide-react';
import { matchesStudyScope } from '../domain/commonTerms';
import { buildStudyQueue } from '../domain/srs';
import { getCategorySection, getCategorySortOrder } from '../domain/subcategories';
import { useSheetSwipeDismiss } from '../hooks/useSheetSwipeDismiss';
import type {
  Card,
  CardProgress,
  DayRecord,
  Discipline,
  KruccoSettings,
  LevelNumber,
  StudyDirection,
} from '../domain/types';

interface ScopeSheetProps {
  cards: Card[];
  progressMap: Record<string, CardProgress>;
  todayRecord: DayRecord;
  buriedCardIds?: Set<string>;
  settings: KruccoSettings;
  onUpdateSettings: (patch: Partial<KruccoSettings>) => void;
  onClose: () => void;
}

const TRACK_OPTIONS: Array<{ id: Discipline; label: string }> = [
  { id: 'MAG', label: 'MAG' },
  { id: 'WAG', label: 'WAG' },
  { id: 'Both', label: 'Body & Pain' },
];

const LEVEL_OPTIONS: Array<{ level: LevelNumber; short: string; label: string }> = [
  { level: 1, short: 'L1', label: 'Basics' },
  { level: 2, short: 'L2', label: 'Core' },
  { level: 3, short: 'L3', label: 'Advanced' },
  { level: 4, short: 'L4', label: 'Elite' },
];

export const ScopeSheet: React.FC<ScopeSheetProps> = ({
  cards,
  progressMap,
  todayRecord,
  buriedCardIds,
  settings,
  onUpdateSettings,
  onClose,
}) => {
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

  const groupedCategories = useMemo(() => {
    const catMap = new Map<
      string,
      {
        id: string;
        nameEn: string;
        count: number;
        sectionId: string;
        sectionTitle: string;
        sectionOrder: number;
        sortOrder: number;
      }
    >();
    const scopeWithoutCats = {
      activeDisciplines: settings.activeDisciplines,
      onlyCommonMagWag: settings.onlyCommonMagWag,
      activeLevels: settings.activeLevels,
      activeCategories: [] as string[],
    };

    for (const c of cards) {
      if (!matchesStudyScope(c, scopeWithoutCats)) continue;
      const existing = catMap.get(c.category);
      if (!existing) {
        const sec = getCategorySection(c.category);
        catMap.set(c.category, {
          id: c.category,
          nameEn: c.categoryNameEn,
          count: 1,
          sectionId: sec.id,
          sectionTitle: sec.title,
          sectionOrder: sec.order,
          sortOrder: getCategorySortOrder(c.category),
        });
      } else {
        existing.count += 1;
      }
    }

    const sectionMap = new Map<
      string,
      {
        id: string;
        title: string;
        order: number;
        items: Array<{ id: string; nameEn: string; count: number; sortOrder: number }>;
      }
    >();
    for (const cat of catMap.values()) {
      let sec = sectionMap.get(cat.sectionId);
      if (!sec) {
        sec = { id: cat.sectionId, title: cat.sectionTitle, order: cat.sectionOrder, items: [] };
        sectionMap.set(cat.sectionId, sec);
      }
      sec.items.push({ id: cat.id, nameEn: cat.nameEn, count: cat.count, sortOrder: cat.sortOrder });
    }

    const sections = Array.from(sectionMap.values()).sort((a, b) => a.order - b.order);
    for (const sec of sections) {
      sec.items.sort((a, b) => a.sortOrder - b.sortOrder || b.count - a.count);
    }
    return sections;
  }, [cards, settings.activeDisciplines, settings.onlyCommonMagWag, settings.activeLevels]);

  const liveQueue = useMemo(
    () =>
      buildStudyQueue(cards, progressMap, settings, todayRecord, Date.now(), {
        buriedCardIds,
      }),
    [cards, progressMap, settings, todayRecord, buriedCardIds]
  );

  const isFiltered =
    settings.onlyCommonMagWag ||
    settings.activeDisciplines.length < 3 ||
    settings.activeLevels.length < 4 ||
    settings.activeCategories.length > 0;

  const pruneCategoriesForNextScope = (
    nextDisciplines: Discipline[],
    nextCommon: boolean,
    nextLevels: LevelNumber[]
  ) => {
    const nextScope = {
      activeDisciplines: nextDisciplines,
      onlyCommonMagWag: nextCommon,
      activeLevels: nextLevels,
      activeCategories: [] as string[],
    };
    const validCats = new Set(cards.filter((c) => matchesStudyScope(c, nextScope)).map((c) => c.category));
    return settings.activeCategories.filter((cat) => validCats.has(cat));
  };

  const toggleTrack = (disc: Discipline) => {
    // If Common MAG+WAG mode is active and user taps MAG or WAG, exit Common mode cleanly
    if (settings.onlyCommonMagWag && disc !== 'Both') {
      const nextDisciplines: Discipline[] = settings.activeDisciplines.includes('Both')
        ? [disc, 'Both']
        : [disc];
      onUpdateSettings({
        onlyCommonMagWag: false,
        activeDisciplines: nextDisciplines,
        activeCategories: pruneCategoriesForNextScope(nextDisciplines, false, settings.activeLevels),
      });
      return;
    }

    const exists = settings.activeDisciplines.includes(disc);
    if (!settings.onlyCommonMagWag && exists && settings.activeDisciplines.length === 1) return;

    const nextDisciplines = exists
      ? settings.activeDisciplines.filter((d) => d !== disc)
      : [...settings.activeDisciplines, disc];

    onUpdateSettings({
      activeDisciplines: nextDisciplines,
      activeCategories: pruneCategoriesForNextScope(
        nextDisciplines,
        settings.onlyCommonMagWag,
        settings.activeLevels
      ),
    });
  };

  const toggleCommonOnly = () => {
    const nextCommon = !settings.onlyCommonMagWag;
    const nextDisciplines: Discipline[] = nextCommon
      ? Array.from(new Set<Discipline>(['MAG', 'WAG', ...settings.activeDisciplines]))
      : settings.activeDisciplines.length > 0
        ? settings.activeDisciplines
        : ['MAG', 'WAG', 'Both'];

    onUpdateSettings({
      onlyCommonMagWag: nextCommon,
      activeDisciplines: nextDisciplines,
      activeCategories: pruneCategoriesForNextScope(
        nextDisciplines,
        nextCommon,
        settings.activeLevels
      ),
    });
  };

  const toggleLevel = (lvl: LevelNumber) => {
    const exists = settings.activeLevels.includes(lvl);
    if (exists && settings.activeLevels.length === 1) return;
    const nextLevels = (
      exists
        ? settings.activeLevels.filter((l) => l !== lvl)
        : [...settings.activeLevels, lvl].sort()
    ) as LevelNumber[];
    onUpdateSettings({
      activeLevels: nextLevels,
      activeCategories: pruneCategoriesForNextScope(
        settings.activeDisciplines,
        settings.onlyCommonMagWag,
        nextLevels
      ),
    });
  };

  const toggleCategory = (catId: string) => {
    const exists = settings.activeCategories.includes(catId);
    const nextCategories = exists
      ? settings.activeCategories.filter((c) => c !== catId)
      : [...settings.activeCategories, catId];
    onUpdateSettings({ activeCategories: nextCategories });
  };

  const toggleSectionCategories = (catIds: string[]) => {
    const allSelected = catIds.every((id) => settings.activeCategories.includes(id));
    if (allSelected) {
      const removeSet = new Set(catIds);
      onUpdateSettings({
        activeCategories: settings.activeCategories.filter((id) => !removeSet.has(id)),
      });
    } else {
      const merged = Array.from(new Set([...settings.activeCategories, ...catIds]));
      onUpdateSettings({ activeCategories: merged });
    }
  };

  const handleResetAll = () => {
    onUpdateSettings({
      activeDisciplines: ['MAG', 'WAG', 'Both'],
      onlyCommonMagWag: false,
      activeLevels: [1, 2, 3, 4],
      activeCategories: [],
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="scope-sheet-title"
      data-testid="scope-sheet"
      style={backdropStyle}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-xs sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={sheetStyle}
        className="flex flex-col w-full max-w-lg max-h-[86svh] rounded-t-3xl sm:rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl overflow-hidden"
      >
        {/* Drag Handle (Mobile Swipe-Down Affordance) */}
        <div
          {...dragHandleProps}
          data-testid="scope-sheet-handle"
          className="sm:hidden pt-3 pb-1 flex justify-center touch-none cursor-grab active:cursor-grabbing"
          aria-hidden="true"
        >
          <div className="h-1 w-10 rounded-full bg-[var(--border-strong)]" />
        </div>

        {/* Sheet Header */}
        <div
          {...dragHandleProps}
          className="flex items-center justify-between gap-4 px-5 pt-3 pb-3.5 border-b border-[var(--border-subtle)] touch-none"
        >
          <div>
            <h2
              id="scope-sheet-title"
              className="font-display text-base font-bold text-[var(--text-primary)]"
            >
              Study Scope
            </h2>
            <p className="text-xs text-[var(--text-muted)] tabular-nums">
              {liveQueue.totalActiveCards} matching terms · {liveQueue.orderedIds.length} ready today
            </p>
          </div>
          <div className="flex items-center gap-1">
            {isFiltered && (
              <button
                type="button"
                onClick={handleResetAll}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-medium text-[var(--accent)] hover:bg-[var(--accent-soft)] min-h-[40px] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close study scope"
              className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Filter Controls */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* 1. Track / Discipline + Common MAG & WAG Toggle */}
          <div className="space-y-2.5">
            <div className="flex items-baseline justify-between">
              <p className="text-xs font-semibold text-[var(--text-muted)]">Track</p>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    activeDisciplines: ['MAG', 'WAG', 'Both'],
                    onlyCommonMagWag: false,
                  })
                }
                className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
              >
                All tracks
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {TRACK_OPTIONS.map((opt) => {
                const active =
                  opt.id === 'Both'
                    ? settings.activeDisciplines.includes('Both')
                    : !settings.onlyCommonMagWag && settings.activeDisciplines.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggleTrack(opt.id)}
                    aria-pressed={active}
                    className={`rounded-xl border px-3 py-2.5 text-xs font-semibold min-h-[44px] transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* 1-Tap Common MAG & WAG Only Toggle */}
            <button
              type="button"
              onClick={toggleCommonOnly}
              aria-pressed={settings.onlyCommonMagWag}
              className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors min-h-[46px] cursor-pointer ${
                settings.onlyCommonMagWag
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)]/80 text-[var(--text-primary)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Common MAG &amp; WAG only
                </p>
                <p className="text-[11px] text-[var(--text-muted)] truncate">
                  Exclude MAG-only &amp; WAG-only apparatus terms
                </p>
              </div>
              <span
                aria-hidden="true"
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                  settings.onlyCommonMagWag
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-contrast)]'
                    : 'border-[var(--border-strong)] bg-transparent'
                }`}
              >
                {settings.onlyCommonMagWag && <Check className="w-3.5 h-3.5" />}
              </span>
            </button>
          </div>

          {/* 2. Levels (1-Tap Quick Multi-Select) */}
          <div>
            <div className="flex items-baseline justify-between">
              <p className="text-xs font-semibold text-[var(--text-muted)]">Levels</p>
              <button
                type="button"
                onClick={() => onUpdateSettings({ activeLevels: [1, 2, 3, 4] })}
                className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
              >
                All levels
              </button>
            </div>
            <div className="mt-2 grid grid-cols-4 gap-2">
              {LEVEL_OPTIONS.map((opt) => {
                const active = settings.activeLevels.includes(opt.level);
                return (
                  <button
                    key={opt.level}
                    type="button"
                    onClick={() => toggleLevel(opt.level)}
                    aria-pressed={active}
                    className={`flex flex-col items-center justify-center rounded-xl border px-2 py-2 min-h-[48px] transition-colors cursor-pointer ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span className="font-display text-xs font-bold">{opt.short}</span>
                    <span className="text-[10px] opacity-80 truncate max-w-full">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Direction Quick Toggle */}
          <div className="flex items-center justify-between gap-4">
            <p className="text-xs font-semibold text-[var(--text-muted)]">Direction</p>
            <div
              role="group"
              aria-label="Study direction"
              className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-1"
            >
              {(
                [
                  { id: 'en-de', label: 'EN → DE' },
                  { id: 'de-en', label: 'DE → EN' },
                  { id: 'mixed', label: 'Mixed' },
                ] as Array<{ id: StudyDirection; label: string }>
              ).map((opt) => {
                const active = settings.direction === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateSettings({ direction: opt.id })}
                    aria-pressed={active}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold min-h-[34px] whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Categories (Compact Multi-Select List) */}
          <div>
            <div className="flex items-baseline justify-between">
              <p className="text-xs font-semibold text-[var(--text-muted)]">
                Categories{' '}
                {settings.activeCategories.length > 0
                  ? `(${settings.activeCategories.length} selected)`
                  : '(All)'}
              </p>
              {settings.activeCategories.length > 0 && (
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ activeCategories: [] })}
                  className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
                >
                  Select all
                </button>
              )}
            </div>

            <div className="mt-2 space-y-3" data-testid="scope-category-groups">
              {groupedCategories.map((section) => {
                const sectionCatIds = section.items.map((item) => item.id);
                const allSectionSelected =
                  sectionCatIds.length > 0 &&
                  sectionCatIds.every((id) => settings.activeCategories.includes(id));
                const implicitlyAll = settings.activeCategories.length === 0;

                return (
                  <div
                    key={section.id}
                    className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] overflow-hidden"
                  >
                    <div className="flex items-center justify-between gap-2 px-3.5 py-2 bg-[var(--bg-subtle)]/55 border-b border-[var(--border-subtle)]">
                      <span className="text-[11px] font-semibold text-[var(--text-muted)] truncate">
                        {section.title}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleSectionCategories(sectionCatIds)}
                        className="text-[11px] font-semibold text-[var(--accent)] hover:underline whitespace-nowrap cursor-pointer shrink-0"
                      >
                        {allSectionSelected ? 'Clear group' : 'Select group'}
                      </button>
                    </div>
                    <div className="divide-y divide-[var(--border-subtle)]">
                      {section.items.map((cat) => {
                        const selected = settings.activeCategories.includes(cat.id);
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => toggleCategory(cat.id)}
                            aria-pressed={selected}
                            className={`flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors min-h-[44px] cursor-pointer ${
                              selected
                                ? 'bg-[var(--accent-soft)]/70 text-[var(--text-primary)]'
                                : 'hover:bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                            }`}
                          >
                            <span className="text-xs sm:text-sm font-medium leading-snug line-clamp-2">
                              {cat.nameEn}
                            </span>
                            <span className="flex items-center gap-2 shrink-0">
                              <span className="font-mono-num text-xs text-[var(--text-muted)]">
                                {cat.count}
                              </span>
                              <span
                                aria-hidden="true"
                                className={`flex h-5 w-5 items-center justify-center rounded-md border transition-colors ${
                                  selected
                                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-contrast)]'
                                    : implicitlyAll
                                      ? 'border-[var(--border-strong)] bg-transparent'
                                      : 'border-[var(--border-subtle)] bg-transparent'
                                }`}
                              >
                                {selected && <Check className="w-3.5 h-3.5" />}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Sticky Bottom Done Action */}
        <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-3.5 pb-safe">
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[48px] rounded-2xl bg-[var(--accent)] px-5 py-3 text-sm font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] active:scale-[0.99] transition-all cursor-pointer"
          >
            Done · {liveQueue.orderedIds.length} ready ({liveQueue.totalActiveCards} terms)
          </button>
        </div>
      </div>
    </div>
  );
};
