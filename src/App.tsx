import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import type { BrowserFilter } from './components/DeckBrowserModal';
import { LearnHome } from './components/LearnHome';
import { DesktopTopBar, MobileBottomNav, OfflineIndicator } from './components/Navigation';
import { PageSwiper } from './components/PageSwiper';
import type { CategoryOption } from './components/QuickAddWordModal';
import { setHapticsEnabled } from './utils/haptics';
import {
  getDayUniqueCardCount,
  recordReviewInDailyStats,
  undoReviewInDailyStats,
} from './domain/analytics';
import { loadCachedOfficialDeck, selectPracticeAheadIds } from './domain/deckCache';
import { applyCardOverrides, isInboxCard, mergeCards } from './domain/importer';
import { preloadOfficialDecks } from './domain/officialDeckLoader';
import {
  buildStudyQueue,
  computeStreak,
  createInitialProgress,
  getLocalDateKey,
  getTodayRecord,
  isCardLearning,
  isCardMastered,
  scheduleCard,
} from './domain/srs';
import {
  createBackupPayload,
  loadBuriedCards,
  loadCardNotes,
  loadCardOverrides,
  loadCustomCards,
  loadDailyStats,
  loadGymQuestionCardIds,
  loadHiddenCardIds,
  loadProgressMap,
  loadSettings,
  parseBackupPayload,
  saveBuriedCards,
  saveCardNotes,
  saveCardOverrides,
  saveCustomCards,
  saveDailyStats,
  saveGymQuestionCardIds,
  saveHiddenCardIds,
  saveProgressMap,
  saveSettings,
} from './domain/storage';
import type {
  ActiveSessionConfig,
  AppTab,
  BuriedCardsMap,
  Card,
  CardNotesMap,
  CardOverride,
  CardOverridesMap,
  CardProgress,
  DailyStatsMap,
  KruccoSettings,
  LevelMeta,
  Rating,
} from './domain/types';

// Lazy-load secondary tabs, active session, and modals so Learn Home parses & paints as fast as possible
const loadFlashcardSession = () =>
  import('./components/FlashcardSession').then((m) => ({ default: m.FlashcardSession }));
const FlashcardSession = lazy(loadFlashcardSession);
const CategoriesView = lazy(() =>
  import('./components/CategoriesView').then((m) => ({ default: m.CategoriesView }))
);
const ProgressView = lazy(() =>
  import('./components/ProgressView').then((m) => ({ default: m.ProgressView }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const DeckBrowserModal = lazy(() =>
  import('./components/DeckBrowserModal').then((m) => ({ default: m.DeckBrowserModal }))
);
const ScopeSheet = lazy(() =>
  import('./components/ScopeSheet').then((m) => ({ default: m.ScopeSheet }))
);
const QuickAddWordModal = lazy(() =>
  import('./components/QuickAddWordModal').then((m) => ({ default: m.QuickAddWordModal }))
);

const DARK_THEME_COLORS: Record<KruccoSettings['accent'], string> = {
  rose: '#141316',
  coral: '#11151C',
  crimson: '#121318',
  cobalt: '#11151D',
};

const LIGHT_THEME_COLORS: Record<KruccoSettings['accent'], string> = {
  rose: '#FAF8F8',
  coral: '#F8FAFC',
  crimson: '#FAFAFA',
  cobalt: '#F8FAFC',
};

const APP_TABS: readonly AppTab[] = ['learn', 'categories', 'progress', 'settings'];

function ViewLoadingFallback() {
  return (
    <div className="min-h-[50svh] flex items-center justify-center px-6">
      <div
        aria-label="Loading view"
        className="h-5 w-5 rounded-full border-2 border-[var(--border-strong)] border-t-[var(--accent)] animate-spin"
      />
    </div>
  );
}

export default function App() {
  // Synchronously hydrate from versioned localStorage cache on repeat opens (0ms loading screen)
  const [officialDeck, setOfficialDeck] = useState<{
    cards: Card[];
    levels: LevelMeta[];
    loading: boolean;
    error: string | null;
  }>(() => {
    const cached = loadCachedOfficialDeck();
    if (cached) {
      return {
        cards: cached.cards,
        levels: cached.levels,
        loading: false,
        error: null,
      };
    }
    return {
      cards: [],
      levels: [],
      loading: true,
      error: null,
    };
  });

  const bundledCards = officialDeck.cards;
  const levels = officialDeck.levels;
  const loadingDeck = officialDeck.loading;
  const deckError = officialDeck.error;

  const [settings, setSettings] = useState<KruccoSettings>(() => loadSettings());
  const [progressMap, setProgressMap] = useState<Record<string, CardProgress>>(() =>
    loadProgressMap()
  );
  const [dailyStats, setDailyStats] = useState<DailyStatsMap>(() => loadDailyStats());
  const [customCards, setCustomCards] = useState<Card[]>(() => loadCustomCards());
  const [hiddenCardIds, setHiddenCardIds] = useState<string[]>(() => loadHiddenCardIds());
  const [buriedCards, setBuriedCards] = useState<BuriedCardsMap>(() => loadBuriedCards());
  const [cardNotes, setCardNotes] = useState<CardNotesMap>(() => loadCardNotes());
  const [gymQuestionCardIds, setGymQuestionCardIds] = useState<string[]>(() =>
    loadGymQuestionCardIds()
  );
  const [cardOverrides, setCardOverrides] = useState<CardOverridesMap>(() => loadCardOverrides());

  const [activeTab, setActiveTab] = useState<AppTab>('learn');
  const [activeSession, setActiveSession] = useState<ActiveSessionConfig | null>(null);
  const [sessionNonce, setSessionNonce] = useState(0);
  const [clockTick, setClockTick] = useState(() => Date.now());
  const [deckBrowserState, setDeckBrowserState] = useState<{
    filter: BrowserFilter;
    categoryId?: string | null;
    subcategoryId?: string | null;
  } | null>(null);
  const [showScopeSheet, setShowScopeSheet] = useState(false);
  const [showQuickAdd, setShowQuickAdd] = useState(false);

  const launchSession = useCallback((config: ActiveSessionConfig) => {
    setSessionNonce((n) => n + 1);
    setActiveSession(config);
  }, []);

  // Keep today's date key, streak, buried cards, and due learning cards fresh when returning to the PWA
  useEffect(() => {
    const refreshClock = () => {
      if (document.visibilityState === 'visible') {
        setClockTick(Date.now());
      }
    };
    const intervalId = window.setInterval(refreshClock, 60_000);
    window.addEventListener('focus', refreshClock);
    document.addEventListener('visibilitychange', refreshClock);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refreshClock);
      document.removeEventListener('visibilitychange', refreshClock);
    };
  }, []);

  useEffect(() => {
    setHapticsEnabled(settings.enableHaptics);
  }, [settings.enableHaptics]);

  // Defer offline service worker registration & FlashcardSession prefetch until after first paint
  useEffect(() => {
    const scheduleIdle = (fn: () => void, fallbackMs: number) => {
      if (typeof window.requestIdleCallback === 'function') {
        const id = window.requestIdleCallback(fn, { timeout: fallbackMs * 2 });
        return () => window.cancelIdleCallback(id);
      }
      const id = window.setTimeout(fn, fallbackMs);
      return () => window.clearTimeout(id);
    };

    const cancelPrefetch = scheduleIdle(() => {
      void loadFlashcardSession().catch(() => {});
    }, 450);

    const cancelSw = scheduleIdle(() => {
      void import('virtual:pwa-register')
        .then(({ registerSW }) => {
          registerSW({ immediate: true });
        })
        .catch(() => {
          // Ignore in non-SW test contexts
        });
    }, 1000);

    return () => {
      cancelPrefetch();
      cancelSw();
    };
  }, []);

  // Desktop quick-search shortcut (/ or Cmd/Ctrl+K) to open Card Browser immediately
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (activeSession || showScopeSheet || showQuickAdd || deckBrowserState !== null) return;
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isTyping) return;

      const isSlash = e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey;
      const isCmdK = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k';
      if (isSlash || isCmdK) {
        e.preventDefault();
        setDeckBrowserState({ filter: 'ALL', categoryId: null, subcategoryId: null });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeSession, showScopeSheet, showQuickAdd, deckBrowserState]);

  // On cold first-ever open (cache miss), await the eagerly started official deck fetch
  useEffect(() => {
    if (!loadingDeck) return;
    let cancelled = false;

    void preloadOfficialDecks()
      .then((loaded) => {
        if (cancelled) return;
        setOfficialDeck({
          cards: loaded.cards,
          levels: loaded.levels,
          loading: false,
          error: null,
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setOfficialDeck((prev) => ({
          ...prev,
          loading: false,
          error: err instanceof Error ? err.message : 'Failed to load vocabulary deck.',
        }));
      });

    return () => {
      cancelled = true;
    };
  }, [loadingDeck]);

  // Sync theme (Light / Dark / System) and Accent onto <html> + <meta name="theme-color">
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.accent = settings.accent;

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const isDark =
        settings.colorMode === 'dark' ||
        (settings.colorMode === 'system' && mediaQuery.matches);
      root.classList.toggle('dark', isDark);

      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) {
        meta.setAttribute(
          'content',
          isDark ? DARK_THEME_COLORS[settings.accent] : LIGHT_THEME_COLORS[settings.accent]
        );
      }
    };

    applyTheme();
    mediaQuery.addEventListener('change', applyTheme);
    return () => mediaQuery.removeEventListener('change', applyTheme);
  }, [settings.colorMode, settings.accent]);

  const allCards = useMemo(
    () => applyCardOverrides(mergeCards(bundledCards, customCards).merged, cardOverrides),
    [bundledCards, customCards, cardOverrides]
  );

  const hiddenSet = useMemo(() => new Set(hiddenCardIds), [hiddenCardIds]);
  const gymQuestionSet = useMemo(() => new Set(gymQuestionCardIds), [gymQuestionCardIds]);
  const overriddenSet = useMemo(() => new Set(Object.keys(cardOverrides)), [cardOverrides]);

  const visibleCards = useMemo(
    () => (hiddenSet.size === 0 ? allCards : allCards.filter((c) => !hiddenSet.has(c.id))),
    [allCards, hiddenSet]
  );

  const validGymQuestionIds = useMemo(() => {
    const known = new Set(allCards.map((c) => c.id));
    return gymQuestionCardIds.filter((id) => known.has(id));
  }, [allCards, gymQuestionCardIds]);

  const inboxCardIds = useMemo(
    () => allCards.filter(isInboxCard).map((c) => c.id),
    [allCards]
  );

  const availableCategories = useMemo<CategoryOption[]>(() => {
    const map = new Map<string, CategoryOption>();
    for (const c of allCards) {
      if (isInboxCard(c)) continue;
      if (!map.has(c.category)) {
        map.set(c.category, {
          id: c.category,
          nameEn: c.categoryNameEn,
          nameDe: c.categoryNameDe,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.nameEn.localeCompare(b.nameEn));
  }, [allCards]);

  const cardsById = useMemo(() => {
    const map = new Map<string, Card>();
    for (const c of allCards) map.set(c.id, c);
    return map;
  }, [allCards]);

  const nowMs = clockTick;
  const todayKey = getLocalDateKey(nowMs);
  const todayRecord = useMemo(() => getTodayRecord(dailyStats, nowMs), [dailyStats, nowMs]);
  const todayCardsStudied = useMemo(
    () => getDayUniqueCardCount(todayKey, dailyStats, progressMap),
    [todayKey, dailyStats, progressMap]
  );
  const streak = useMemo(() => computeStreak(dailyStats, nowMs), [dailyStats, nowMs]);

  const todayBuriedSet = useMemo(() => {
    const set = new Set<string>();
    for (const [cardId, buriedDate] of Object.entries(buriedCards)) {
      if (buriedDate === todayKey) set.add(cardId);
    }
    return set;
  }, [buriedCards, todayKey]);

  const studyQueue = useMemo(
    () =>
      buildStudyQueue(visibleCards, progressMap, settings, todayRecord, nowMs, {
        buriedCardIds: todayBuriedSet,
      }),
    [visibleCards, progressMap, settings, todayRecord, nowMs, todayBuriedSet]
  );

  const { masteredCount, learningCount } = useMemo(() => {
    let mastered = 0;
    let learning = 0;
    for (const c of visibleCards) {
      const p = progressMap[c.id];
      if (isCardMastered(p)) mastered += 1;
      else if (isCardLearning(p)) learning += 1;
    }
    return { masteredCount: mastered, learningCount: learning };
  }, [visibleCards, progressMap]);

  // Optional ?autostart=1 support for direct session entry
  useEffect(() => {
    if (loadingDeck || activeSession || studyQueue.orderedIds.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      launchSession({
        mode: 'srs',
        title: "Today's Session",
        cardIds: studyQueue.orderedIds,
      });
    }
  }, [loadingDeck, activeSession, studyQueue.orderedIds, launchSession]);

  const handleUpdateSettings = useCallback((patch: Partial<KruccoSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  const handleHideCard = useCallback((cardId: string) => {
    setHiddenCardIds((prev) => {
      if (prev.includes(cardId)) return prev;
      const next = [...prev, cardId];
      saveHiddenCardIds(next);
      return next;
    });
  }, []);

  const handleUnhideCard = useCallback((cardId: string) => {
    setHiddenCardIds((prev) => {
      const next = prev.filter((id) => id !== cardId);
      saveHiddenCardIds(next);
      return next;
    });
  }, []);

  const handleToggleHideCard = useCallback((cardId: string) => {
    setHiddenCardIds((prev) => {
      const next = prev.includes(cardId)
        ? prev.filter((id) => id !== cardId)
        : [...prev, cardId];
      saveHiddenCardIds(next);
      return next;
    });
  }, []);

  const handleBuryCard = useCallback((cardId: string) => {
    const key = getLocalDateKey();
    setBuriedCards((prev) => {
      const next = { ...prev, [cardId]: key };
      saveBuriedCards(next);
      return next;
    });
  }, []);

  const handleUnburyCard = useCallback((cardId: string) => {
    setBuriedCards((prev) => {
      if (!(cardId in prev)) return prev;
      const next = { ...prev };
      delete next[cardId];
      saveBuriedCards(next);
      return next;
    });
  }, []);

  const handleSaveCardNote = useCallback((cardId: string, note: string) => {
    setCardNotes((prev) => {
      const next = { ...prev };
      if (note.trim().length > 0) {
        next[cardId] = note.trim();
      } else {
        delete next[cardId];
      }
      saveCardNotes(next);
      return next;
    });
  }, []);

  const handleResetSingleCard = useCallback((cardId: string) => {
    setProgressMap((prev) => {
      if (!(cardId in prev)) return prev;
      const next = { ...prev };
      delete next[cardId];
      saveProgressMap(next);
      return next;
    });
  }, []);

  const handleToggleGymQuestion = useCallback((cardId: string) => {
    setGymQuestionCardIds((prev) => {
      const next = prev.includes(cardId)
        ? prev.filter((id) => id !== cardId)
        : [cardId, ...prev];
      saveGymQuestionCardIds(next);
      return next;
    });
  }, []);

  const handleSaveCardOverride = useCallback(
    (cardId: string, override: CardOverride) => {
      const isCustom = customCards.some((c) => c.id === cardId);
      if (isCustom) {
        setCustomCards((prev) => {
          const idx = prev.findIndex((c) => c.id === cardId);
          if (idx === -1) return prev;
          const next = [...prev];
          const existing = next[idx];
          next[idx] = {
            ...existing,
            english: override.english?.trim() || existing.english,
            german: override.german?.trim() || existing.german,
            discipline: override.discipline ?? existing.discipline,
            level: override.level ?? existing.level,
            category: override.category?.trim() || existing.category,
            categoryNameEn: override.categoryNameEn?.trim() || existing.categoryNameEn,
            categoryNameDe: override.categoryNameDe?.trim() || existing.categoryNameDe,
            abbrDe: override.abbrDe !== undefined ? override.abbrDe : existing.abbrDe,
            abbrEn: override.abbrEn !== undefined ? override.abbrEn : existing.abbrEn,
            usageDe: override.usageDe !== undefined ? override.usageDe : existing.usageDe,
            usageEn: override.usageEn !== undefined ? override.usageEn : existing.usageEn,
            explanation:
              override.explanation !== undefined ? override.explanation : existing.explanation,
          };
          saveCustomCards(next);
          return next;
        });
        return;
      }

      setCardOverrides((prev) => {
        const next = { ...prev, [cardId]: override };
        saveCardOverrides(next);
        return next;
      });
    },
    [customCards]
  );

  const handleResetCardOverride = useCallback((cardId: string) => {
    setCardOverrides((prev) => {
      if (!(cardId in prev)) return prev;
      const next = { ...prev };
      delete next[cardId];
      saveCardOverrides(next);
      return next;
    });
  }, []);

  const handleStartDifficultSession = useCallback(
    (cardIds: string[]) => {
      if (cardIds.length === 0) return;
      launchSession({
        mode: 'filtered-srs',
        title: 'Difficult Cards',
        cardIds,
      });
    },
    [launchSession]
  );

  const handleStartDailySession = useCallback(() => {
    if (studyQueue.orderedIds.length === 0) return;
    launchSession({
      mode: 'srs',
      title: "Today's Session",
      cardIds: studyQueue.orderedIds,
    });
  }, [studyQueue.orderedIds, launchSession]);

  const handlePracticeAhead = useCallback(() => {
    const ids = selectPracticeAheadIds(
      visibleCards,
      progressMap,
      settings,
      todayRecord,
      Date.now(),
      todayBuriedSet,
      15
    );
    if (ids.length === 0) return;
    launchSession({
      mode: 'filtered-srs',
      title: 'Extra Practice',
      cardIds: ids,
    });
  }, [visibleCards, progressMap, settings, todayRecord, todayBuriedSet, launchSession]);

  const handleRateSrs = useCallback(
    (cardId: string, rating: Rating) => {
      const now = Date.now();
      const rawPrev = progressMap[cardId];
      const baseProgress = rawPrev || createInitialProgress(cardId, settings);
      const wasNew = baseProgress.state === 'new';
      const result = scheduleCard(baseProgress, rating, settings, now);

      setProgressMap((prev) => {
        const nextMap = { ...prev, [cardId]: result.next };
        saveProgressMap(nextMap);
        return nextMap;
      });

      const dateKey = getLocalDateKey(now);
      const existingTodayIds = dailyStats[dateKey]?.studiedCardIds;
      const wasFirstCardToday =
        !Array.isArray(existingTodayIds) || !existingTodayIds.includes(cardId);

      setDailyStats((prev) => {
        const { nextStats } = recordReviewInDailyStats(prev, {
          dateKey,
          cardId,
          rating,
          wasNew,
        });
        saveDailyStats(nextStats);
        return nextStats;
      });

      return {
        nextProgress: result.next,
        intervalMinutes: result.intervalMinutes,
        prevProgress: rawPrev,
        wasNew,
        wasFirstCardToday,
        dateKey,
      };
    },
    [progressMap, dailyStats, settings]
  );

  const handleUndoSrs = useCallback(
    (snapshot: {
      cardId: string;
      prevProgress: CardProgress | undefined;
      wasNew: boolean;
      wasFirstCardToday?: boolean;
      rating: Rating;
      dateKey: string;
    }) => {
      setProgressMap((prev) => {
        const nextMap = { ...prev };
        if (snapshot.prevProgress) {
          nextMap[snapshot.cardId] = snapshot.prevProgress;
        } else {
          delete nextMap[snapshot.cardId];
        }
        saveProgressMap(nextMap);
        return nextMap;
      });

      setDailyStats((prev) => {
        const nextStats = undoReviewInDailyStats(prev, {
          dateKey: snapshot.dateKey,
          cardId: snapshot.cardId,
          rating: snapshot.rating,
          wasNew: snapshot.wasNew,
          wasFirstCardToday: snapshot.wasFirstCardToday,
        });
        saveDailyStats(nextStats);
        return nextStats;
      });
    },
    []
  );

  const handleImportCards = useCallback(
    (incoming: Card[]) => {
      const mergedAgainstAll = mergeCards(allCards, incoming);
      const existingIds = new Set(bundledCards.map((c) => c.id));
      const nextCustom = mergedAgainstAll.merged
        .filter((c) => c.isCustom || !existingIds.has(c.id))
        .map((c) => ({ ...c, isCustom: true }));
      setCustomCards(nextCustom);
      saveCustomCards(nextCustom);
      return {
        addedCount: mergedAgainstAll.addedCount,
        updatedCount: mergedAgainstAll.updatedCount,
        skippedCount: mergedAgainstAll.skippedCount,
      };
    },
    [allCards, bundledCards]
  );

  const handleAddCustomCard = useCallback((card: Card) => {
    setCustomCards((prev) => {
      const next = [card, ...prev];
      saveCustomCards(next);
      return next;
    });
  }, []);

  const handleQuickAddWord = useCallback(
    (card: Card, addToAskGym: boolean) => {
      handleAddCustomCard(card);
      if (addToAskGym) {
        setGymQuestionCardIds((prev) => {
          if (prev.includes(card.id)) return prev;
          const next = [card.id, ...prev];
          saveGymQuestionCardIds(next);
          return next;
        });
      }
    },
    [handleAddCustomCard]
  );

  const handleDeleteCustomCard = useCallback((cardId: string) => {
    setCustomCards((prev) => {
      const next = prev.filter((c) => c.id !== cardId);
      saveCustomCards(next);
      return next;
    });
    setProgressMap((prev) => {
      if (!(cardId in prev)) return prev;
      const next = { ...prev };
      delete next[cardId];
      saveProgressMap(next);
      return next;
    });
    setHiddenCardIds((prev) => {
      if (!prev.includes(cardId)) return prev;
      const next = prev.filter((id) => id !== cardId);
      saveHiddenCardIds(next);
      return next;
    });
    setBuriedCards((prev) => {
      if (!(cardId in prev)) return prev;
      const next = { ...prev };
      delete next[cardId];
      saveBuriedCards(next);
      return next;
    });
    setCardNotes((prev) => {
      if (!(cardId in prev)) return prev;
      const next = { ...prev };
      delete next[cardId];
      saveCardNotes(next);
      return next;
    });
    setGymQuestionCardIds((prev) => {
      if (!prev.includes(cardId)) return prev;
      const next = prev.filter((id) => id !== cardId);
      saveGymQuestionCardIds(next);
      return next;
    });
  }, []);

  const handleExportBackup = useCallback(() => {
    const payload = createBackupPayload(
      settings,
      progressMap,
      dailyStats,
      customCards,
      hiddenCardIds,
      cardNotes,
      gymQuestionCardIds,
      cardOverrides
    );
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `krucco-backup-${getLocalDateKey()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [
    settings,
    progressMap,
    dailyStats,
    customCards,
    hiddenCardIds,
    cardNotes,
    gymQuestionCardIds,
    cardOverrides,
  ]);

  const handleRestoreBackup = useCallback((rawText: string) => {
    const parsed = parseBackupPayload(rawText);
    if (!parsed.payload || parsed.error) {
      return { ok: false, message: parsed.error || 'Invalid backup file.' };
    }
    setSettings(parsed.payload.settings);
    saveSettings(parsed.payload.settings);
    setProgressMap(parsed.payload.progress);
    saveProgressMap(parsed.payload.progress);
    setDailyStats(parsed.payload.dailyStats);
    saveDailyStats(parsed.payload.dailyStats);
    setCustomCards(parsed.payload.customCards);
    saveCustomCards(parsed.payload.customCards);
    const restoredHidden = parsed.payload.hiddenCardIds ?? [];
    setHiddenCardIds(restoredHidden);
    saveHiddenCardIds(restoredHidden);
    const restoredNotes = parsed.payload.cardNotes ?? {};
    setCardNotes(restoredNotes);
    saveCardNotes(restoredNotes);
    const restoredGymQuestions = parsed.payload.gymQuestionCardIds ?? [];
    setGymQuestionCardIds(restoredGymQuestions);
    saveGymQuestionCardIds(restoredGymQuestions);
    const restoredOverrides = parsed.payload.cardOverrides ?? {};
    setCardOverrides(restoredOverrides);
    saveCardOverrides(restoredOverrides);
    return {
      ok: true,
      message: `Backup restored (${Object.keys(parsed.payload.progress).length} card records, ${parsed.payload.customCards.length} custom terms).`,
    };
  }, []);

  const handleResetProgress = useCallback(() => {
    setProgressMap({});
    saveProgressMap({});
    setDailyStats({});
    saveDailyStats({});
    setBuriedCards({});
    saveBuriedCards({});
  }, []);

  if (deckError && allCards.length === 0) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[var(--bg-canvas)] px-6 text-center">
        <p className="font-display text-xl font-bold text-[var(--text-primary)]">
          Could not load vocabulary deck
        </p>
        <p className="mt-2 text-sm text-[var(--text-muted)]">{deckError}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-5 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-contrast)] cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  // Distraction-Free Active Flashcard Session
  if (activeSession) {
    return (
      <>
        <Suspense fallback={<ViewLoadingFallback />}>
          <FlashcardSession
            key={`session-${sessionNonce}`}
            session={activeSession}
            cardsById={cardsById}
            categories={availableCategories}
            progressMap={progressMap}
            cardNotes={cardNotes}
            gymQuestionIds={gymQuestionSet}
            overriddenCardIds={overriddenSet}
            settings={settings}
            onRateSrs={handleRateSrs}
            onUndoSrs={handleUndoSrs}
            onHideCard={handleHideCard}
            onUnhideCard={handleUnhideCard}
            onBuryCard={handleBuryCard}
            onUnburyCard={handleUnburyCard}
            onSaveCardNote={handleSaveCardNote}
            onToggleGymQuestion={handleToggleGymQuestion}
            onSaveCardOverride={handleSaveCardOverride}
            onResetCardOverride={handleResetCardOverride}
            onResetCard={handleResetSingleCard}
            onClose={() => {
              setClockTick(Date.now());
              setActiveSession(null);
            }}
            onRestartSession={launchSession}
          />
        </Suspense>
        <OfflineIndicator />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <DesktopTopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onStartSession={handleStartDailySession}
        hasCardsToStudy={!loadingDeck && studyQueue.orderedIds.length > 0}
        inboxCount={inboxCardIds.length}
      />

      <PageSwiper
        tabs={APP_TABS}
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        disabled={
          !settings.enableSwipeGestures ||
          showScopeSheet ||
          showQuickAdd ||
          deckBrowserState !== null
        }
      >
        {activeTab === 'learn' && (
          <LearnHome
            todayCardsStudied={todayCardsStudied}
            todayReviewsCount={todayRecord.reviewed}
            dailyGoal={settings.dailyGoal}
            streak={streak}
            masteredCount={masteredCount}
            learningCount={learningCount}
            totalDeckCount={visibleCards.length}
            inboxCount={inboxCardIds.length}
            queue={studyQueue}
            settings={settings}
            isDeckLoading={loadingDeck}
            onStartSession={handleStartDailySession}
            onPracticeAhead={handlePracticeAhead}
            onOpenScope={() => setShowScopeSheet(true)}
            onOpenQuickAdd={() => setShowQuickAdd(true)}
            onOpenInbox={() =>
              setDeckBrowserState({ filter: 'INBOX', categoryId: null, subcategoryId: null })
            }
            onNavigate={setActiveTab}
          />
        )}

        {activeTab === 'categories' && (
          <Suspense fallback={<ViewLoadingFallback />}>
            <CategoriesView
              cards={visibleCards}
              progressMap={progressMap}
              testCardLimit={settings.testCardLimit}
              gymQuestionIds={validGymQuestionIds}
              inboxCardIds={inboxCardIds}
              onStartCustomSession={launchSession}
              onOpenBrowser={(opts) =>
                setDeckBrowserState({
                  filter: opts?.filter ?? 'ALL',
                  categoryId: opts?.categoryId ?? null,
                  subcategoryId: opts?.subcategoryId ?? null,
                })
              }
            />
          </Suspense>
        )}

        {activeTab === 'progress' && (
          <Suspense fallback={<ViewLoadingFallback />}>
            <ProgressView
              cards={visibleCards}
              levels={levels}
              progressMap={progressMap}
              dailyStats={dailyStats}
              dailyGoal={settings.dailyGoal}
              onStartDifficultSession={handleStartDifficultSession}
            />
          </Suspense>
        )}

        {activeTab === 'settings' && (
          <Suspense fallback={<ViewLoadingFallback />}>
            <SettingsView
              settings={settings}
              totalCardsCount={visibleCards.length}
              hiddenCardsCount={hiddenCardIds.length}
              customCardsCount={customCards.length}
              onUpdateSettings={handleUpdateSettings}
              onOpenScope={() => setShowScopeSheet(true)}
              onImportCards={handleImportCards}
              onOpenDeckBrowser={(filter = 'ALL') =>
                setDeckBrowserState({ filter, categoryId: null, subcategoryId: null })
              }
              onExportBackup={handleExportBackup}
              onRestoreBackup={handleRestoreBackup}
              onResetProgress={handleResetProgress}
            />
          </Suspense>
        )}
      </PageSwiper>

      <MobileBottomNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        inboxCount={inboxCardIds.length}
      />
      <OfflineIndicator />

      {showScopeSheet && (
        <Suspense fallback={null}>
          <ScopeSheet
            cards={visibleCards}
            progressMap={progressMap}
            todayRecord={todayRecord}
            buriedCardIds={todayBuriedSet}
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onClose={() => setShowScopeSheet(false)}
          />
        </Suspense>
      )}

      {showQuickAdd && (
        <Suspense fallback={null}>
          <QuickAddWordModal
            categories={availableCategories}
            existingCards={allCards}
            gymQuestionIds={gymQuestionSet}
            onToggleGymQuestion={handleToggleGymQuestion}
            onSave={handleQuickAddWord}
            onClose={() => setShowQuickAdd(false)}
          />
        </Suspense>
      )}

      {deckBrowserState !== null && (
        <Suspense fallback={null}>
          <DeckBrowserModal
            cards={allCards}
            categories={availableCategories}
            progressMap={progressMap}
            hiddenCardIds={hiddenSet}
            gymQuestionIds={gymQuestionSet}
            overriddenCardIds={overriddenSet}
            initialFilter={deckBrowserState.filter}
            initialCategory={deckBrowserState.categoryId ?? null}
            initialSubcategory={deckBrowserState.subcategoryId ?? null}
            speechRate={settings.speechRate}
            onAddCustomCard={handleAddCustomCard}
            onDeleteCustomCard={handleDeleteCustomCard}
            onToggleHideCard={handleToggleHideCard}
            onToggleGymQuestion={handleToggleGymQuestion}
            onSaveCardOverride={handleSaveCardOverride}
            onResetCardOverride={handleResetCardOverride}
            onStartStudySession={launchSession}
            onClose={() => setDeckBrowserState(null)}
          />
        </Suspense>
      )}
    </div>
  );
}
