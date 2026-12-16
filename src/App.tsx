import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CategoriesView } from './components/CategoriesView';
import { DeckBrowserModal, type BrowserFilter } from './components/DeckBrowserModal';
import { FlashcardSession } from './components/FlashcardSession';
import { LearnHome } from './components/LearnHome';
import { DesktopTopBar, MobileBottomNav, OfflineIndicator } from './components/Navigation';
import { PageSwiper } from './components/PageSwiper';
import { ProgressView } from './components/ProgressView';
import { QuickAddWordModal, type CategoryOption } from './components/QuickAddWordModal';
import { ScopeSheet } from './components/ScopeSheet';
import { SettingsView } from './components/SettingsView';
import { setHapticsEnabled } from './utils/haptics';
import { setSoundEffectsEnabled } from './utils/sounds';
import {
  encodeSyncCode,
  mergeBackupPayloads,
  parseBackupOrSyncCode,
  type BackupMergeSummary,
} from './domain/syncBackup';
import {
  computeTodayProgressSummary,
  recordReviewInDailyStats,
  undoReviewInDailyStats,
} from './domain/analytics';
import { selectPracticeAheadIds } from './domain/deckCache';
import { applyCardOverrides, isInboxCard, mergeCards } from './domain/importer';
import { getBundledOfficialDecks } from './domain/officialDeckLoader';
import {
  addLocalCalendarDaysStartMs,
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
  loadLastBackupAt,
  loadProgressMap,
  loadSettings,
  saveBuriedCards,
  saveCardNotes,
  saveCardOverrides,
  saveCustomCards,
  saveDailyStats,
  saveGymQuestionCardIds,
  saveHiddenCardIds,
  saveLastBackupAt,
  saveProgressMap,
  saveSettings,
} from './domain/storage';
import type {
  ActiveSessionConfig,
  AppTab,
  BackupPayload,
  BuriedCardsMap,
  Card,
  CardNotesMap,
  CardOverride,
  CardOverridesMap,
  CardProgress,
  DailyStatsMap,
  KruccoSettings,
  Rating,
} from './domain/types';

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

export default function App() {
  // Statically embedded official decks hydrate synchronously on frame 0 with zero network requests
  const { cards: bundledCards, levels } = useMemo(() => getBundledOfficialDecks(), []);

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
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(() => loadLastBackupAt());

  const [activeTab, setActiveTab] = useState<AppTab>('learn');
  const [visitedTabs, setVisitedTabs] = useState<Record<AppTab, boolean>>({
    learn: true,
    categories: false,
    progress: false,
    settings: false,
  });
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

  const handleSelectTab = useCallback((tab: AppTab) => {
    setActiveTab(tab);
    setVisitedTabs((prev) => (prev[tab] ? prev : { ...prev, [tab]: true }));
  }, []);

  const handleOpenScope = useCallback(() => setShowScopeSheet(true), []);
  const handleCloseScope = useCallback(() => setShowScopeSheet(false), []);
  const handleOpenQuickAdd = useCallback(() => setShowQuickAdd(true), []);
  const handleCloseQuickAdd = useCallback(() => setShowQuickAdd(false), []);
  const handleOpenInbox = useCallback(
    () => setDeckBrowserState({ filter: 'INBOX', categoryId: null, subcategoryId: null }),
    []
  );
  const handleOpenCategoriesBrowser = useCallback(
    (opts?: {
      filter?: BrowserFilter;
      categoryId?: string | null;
      subcategoryId?: string | null;
    }) =>
      setDeckBrowserState({
        filter: opts?.filter ?? 'ALL',
        categoryId: opts?.categoryId ?? null,
        subcategoryId: opts?.subcategoryId ?? null,
      }),
    []
  );
  const handleOpenSettingsBrowser = useCallback(
    (filter: 'ALL' | 'HIDDEN' = 'ALL') =>
      setDeckBrowserState({ filter, categoryId: null, subcategoryId: null }),
    []
  );
  const handleCloseDeckBrowser = useCallback(() => setDeckBrowserState(null), []);

  const activeSessionHistoryIdRef = useRef<number | null>(null);
  const historySeqRef = useRef(0);

  const launchSession = useCallback((config: ActiveSessionConfig) => {
    if (activeSessionHistoryIdRef.current === null) {
      const nextId = ++historySeqRef.current;
      activeSessionHistoryIdRef.current = nextId;
      try {
        const currentState =
          window.history.state && typeof window.history.state === 'object'
            ? (window.history.state as Record<string, unknown>)
            : {};
        const nextState = { ...currentState, kruccoSessionId: nextId };
        if (typeof currentState.kruccoSessionId === 'number') {
          window.history.replaceState(nextState, '', window.location.href);
        } else {
          window.history.pushState(nextState, '', window.location.href);
        }
      } catch {
        // Ignore History API restrictions in sandboxed environments
      }
    }
    setSessionNonce((n) => n + 1);
    setActiveSession(config);
  }, []);

  const handleCloseSession = useCallback(() => {
    const activeId = activeSessionHistoryIdRef.current;
    activeSessionHistoryIdRef.current = null;
    setClockTick(Date.now());
    setActiveSession(null);
    if (activeId !== null) {
      try {
        const currentState = window.history.state as { kruccoSessionId?: number } | null;
        if (currentState?.kruccoSessionId === activeId) {
          window.history.back();
        }
      } catch {
        // Ignore History API restrictions
      }
    }
  }, []);

  // Intercept mobile back button / edge-swipe back gesture during a running session
  // so it returns cleanly to the app home page instead of exiting the PWA
  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      const activeId = activeSessionHistoryIdRef.current;
      if (activeId === null) return;
      const stateId =
        (event.state as { kruccoSessionId?: number } | null)?.kruccoSessionId ?? null;
      if (stateId === activeId) return;

      activeSessionHistoryIdRef.current = null;
      setClockTick(Date.now());
      setActiveSession(null);
      setShowScopeSheet(false);
      setShowQuickAdd(false);
      setDeckBrowserState(null);
      setActiveTab('learn');
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Keep today's date key, streak, buried cards, and due cards fresh across 00:00 rollover and app resume
  useEffect(() => {
    const refreshClock = () => {
      if (document.visibilityState === 'visible') {
        setClockTick(Date.now());
      }
    };
    const intervalId = window.setInterval(refreshClock, 60_000);
    let midnightTimerId: number | null = null;
    const scheduleMidnightRollover = () => {
      const now = Date.now();
      const msUntilMidnight = Math.max(1000, addLocalCalendarDaysStartMs(now, 1) - now + 100);
      midnightTimerId = window.setTimeout(() => {
        setClockTick(Date.now());
        scheduleMidnightRollover();
      }, msUntilMidnight);
    };
    scheduleMidnightRollover();
    window.addEventListener('focus', refreshClock);
    document.addEventListener('visibilitychange', refreshClock);
    return () => {
      window.clearInterval(intervalId);
      if (midnightTimerId !== null) window.clearTimeout(midnightTimerId);
      window.removeEventListener('focus', refreshClock);
      document.removeEventListener('visibilitychange', refreshClock);
    };
  }, []);

  useEffect(() => {
    setHapticsEnabled(settings.enableHaptics);
  }, [settings.enableHaptics]);

  useEffect(() => {
    setSoundEffectsEnabled(settings.enableSoundEffects);
  }, [settings.enableSoundEffects]);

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

  const todayProgress = useMemo(
    () =>
      computeTodayProgressSummary({
        todayKey,
        dailyStats,
        progressMap,
        queueOrderedIds: studyQueue.orderedIds,
      }),
    [todayKey, dailyStats, progressMap, studyQueue.orderedIds]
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
    if (activeSession || studyQueue.orderedIds.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      launchSession({
        mode: 'srs',
        title: "Today's Session",
        cardIds: studyQueue.orderedIds,
      });
    }
  }, [activeSession, studyQueue.orderedIds, launchSession]);

  const handleUpdateSettings = useCallback((patch: Partial<KruccoSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  const handleToggleTypeAnswer = useCallback(() => {
    setSettings((prev) => {
      const next = { ...prev, typeAnswerMode: !prev.typeAnswerMode };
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
      const wasReview = baseProgress.state === 'review';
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
          wasReview,
        });
        saveDailyStats(nextStats);
        return nextStats;
      });

      return {
        nextProgress: result.next,
        intervalMinutes: result.intervalMinutes,
        prevProgress: rawPrev,
        wasNew,
        wasReview,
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
      wasReview?: boolean;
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
          wasReview: snapshot.wasReview,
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

  const buildCurrentBackupPayload = useCallback(
    () =>
      createBackupPayload(
        settings,
        progressMap,
        dailyStats,
        customCards,
        hiddenCardIds,
        cardNotes,
        gymQuestionCardIds,
        cardOverrides
      ),
    [
      settings,
      progressMap,
      dailyStats,
      customCards,
      hiddenCardIds,
      cardNotes,
      gymQuestionCardIds,
      cardOverrides,
    ]
  );

  const recordBackupTimestamp = useCallback(() => {
    const iso = new Date().toISOString();
    setLastBackupAt(iso);
    saveLastBackupAt(iso);
  }, []);

  const handleShareOrExportBackup = useCallback(
    async (mode: 'share' | 'download'): Promise<{ ok: boolean; message: string }> => {
      const payload = buildCurrentBackupPayload();
      const jsonText = JSON.stringify(payload, null, 2);
      const filename = `krucco-backup-${getLocalDateKey()}.json`;

      if (mode === 'share' && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
          const file = new File([jsonText], filename, { type: 'application/json' });
          const canShareFiles =
            typeof navigator.canShare !== 'function' || navigator.canShare({ files: [file] });
          if (canShareFiles) {
            await navigator.share({
              title: 'Krucco Backup',
              text: 'Krucco German gymnastics vocabulary progress backup',
              files: [file],
            });
            recordBackupTimestamp();
            return {
              ok: true,
              message: 'Backup shared. Save it to Google Drive, iCloud, Files, or AirDrop.',
            };
          }
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            return { ok: true, message: 'Share cancelled.' };
          }
          // Fall through to standard file download if native file sharing is rejected
        }
      }

      const blob = new Blob([jsonText], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      recordBackupTimestamp();
      return { ok: true, message: `Saved ${filename}.` };
    },
    [buildCurrentBackupPayload, recordBackupTimestamp]
  );

  const handleCopySyncCode = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    try {
      const code = await encodeSyncCode(buildCurrentBackupPayload());
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
      } else {
        const ta = document.createElement('textarea');
        ta.value = code;
        ta.setAttribute('readonly', 'true');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      recordBackupTimestamp();
      return {
        ok: true,
        message: 'Sync code copied — paste it in Krucco on your other device.',
      };
    } catch {
      return {
        ok: false,
        message: 'Could not copy to clipboard. Use Share or Download JSON instead.',
      };
    }
  }, [buildCurrentBackupPayload, recordBackupTimestamp]);

  const handlePreviewBackupSync = useCallback(
    async (
      rawInput: string
    ): Promise<
      { ok: true; payload: BackupPayload; summary: BackupMergeSummary } | { ok: false; error: string }
    > => {
      const parsed = await parseBackupOrSyncCode(rawInput);
      if (!parsed.payload || parsed.error) {
        return { ok: false, error: parsed.error || 'Could not read backup data.' };
      }
      const { summary } = mergeBackupPayloads(buildCurrentBackupPayload(), parsed.payload);
      return { ok: true, payload: parsed.payload, summary };
    },
    [buildCurrentBackupPayload]
  );

  const applyBackupState = useCallback((target: BackupPayload) => {
    setSettings(target.settings);
    saveSettings(target.settings);
    setProgressMap(target.progress);
    saveProgressMap(target.progress);
    setDailyStats(target.dailyStats);
    saveDailyStats(target.dailyStats);
    setCustomCards(target.customCards);
    saveCustomCards(target.customCards);
    const restoredHidden = target.hiddenCardIds ?? [];
    setHiddenCardIds(restoredHidden);
    saveHiddenCardIds(restoredHidden);
    const restoredNotes = target.cardNotes ?? {};
    setCardNotes(restoredNotes);
    saveCardNotes(restoredNotes);
    const restoredGymQuestions = target.gymQuestionCardIds ?? [];
    setGymQuestionCardIds(restoredGymQuestions);
    saveGymQuestionCardIds(restoredGymQuestions);
    const restoredOverrides = target.cardOverrides ?? {};
    setCardOverrides(restoredOverrides);
    saveCardOverrides(restoredOverrides);
  }, []);

  const handleApplyBackup = useCallback(
    (incoming: BackupPayload, strategy: 'merge' | 'replace') => {
      if (strategy === 'merge') {
        const { merged, summary } = mergeBackupPayloads(buildCurrentBackupPayload(), incoming);
        applyBackupState(merged);
        const parts: string[] = [];
        if (summary.updatedCardsCount > 0) parts.push(`${summary.updatedCardsCount} cards updated`);
        if (summary.keptLocalCardsCount > 0) parts.push(`${summary.keptLocalCardsCount} newer local kept`);
        if (summary.addedCustomCardsCount > 0) parts.push(`+${summary.addedCustomCardsCount} custom`);
        if (summary.addedNotesCount > 0) parts.push(`+${summary.addedNotesCount} notes`);
        if (summary.updatedDaysCount > 0) parts.push(`${summary.updatedDaysCount} study days merged`);
        return {
          ok: true,
          message:
            parts.length > 0
              ? `Merged cleanly (${parts.join(' · ')}).`
              : 'Already up to date — no newer changes found.',
        };
      }

      applyBackupState(incoming);
      return {
        ok: true,
        message: `Replaced device data (${Object.keys(incoming.progress).length} card records, ${incoming.customCards.length} custom terms).`,
      };
    },
    [buildCurrentBackupPayload, applyBackupState]
  );

  const handleResetProgress = useCallback(() => {
    setProgressMap({});
    saveProgressMap({});
    setDailyStats({});
    saveDailyStats({});
    setBuriedCards({});
    saveBuriedCards({});
  }, []);

  // Distraction-Free Active Flashcard Session
  if (activeSession) {
    return (
      <>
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
          onToggleTypeAnswer={handleToggleTypeAnswer}
          onClose={handleCloseSession}
          onRestartSession={launchSession}
        />
        <OfflineIndicator />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <DesktopTopBar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onStartSession={handleStartDailySession}
        hasCardsToStudy={studyQueue.orderedIds.length > 0}
        inboxCount={inboxCardIds.length}
      />

      <PageSwiper
        tabs={APP_TABS}
        activeTab={activeTab}
        onChangeTab={handleSelectTab}
        disabled={
          !settings.enableSwipeGestures ||
          showScopeSheet ||
          showQuickAdd ||
          deckBrowserState !== null
        }
      >
        <div hidden={activeTab !== 'learn'}>
          <LearnHome
            todayCardsStudied={todayProgress.completedToday}
            todayReviewsCount={todayRecord.reviewed}
            todayTarget={todayProgress.totalToday}
            streak={streak}
            masteredCount={masteredCount}
            learningCount={learningCount}
            totalDeckCount={visibleCards.length}
            inboxCount={inboxCardIds.length}
            queue={studyQueue}
            settings={settings}
            isDeckLoading={false}
            onStartSession={handleStartDailySession}
            onPracticeAhead={handlePracticeAhead}
            onOpenScope={handleOpenScope}
            onOpenQuickAdd={handleOpenQuickAdd}
            onOpenInbox={handleOpenInbox}
            onNavigate={handleSelectTab}
          />
        </div>

        {visitedTabs.categories && (
          <div hidden={activeTab !== 'categories'}>
            <CategoriesView
              cards={visibleCards}
              progressMap={progressMap}
              testCardLimit={settings.testCardLimit}
              gymQuestionIds={validGymQuestionIds}
              inboxCardIds={inboxCardIds}
              nowMs={nowMs}
              onStartCustomSession={launchSession}
              onOpenBrowser={handleOpenCategoriesBrowser}
            />
          </div>
        )}

        {visitedTabs.progress && (
          <div hidden={activeTab !== 'progress'}>
            <ProgressView
              cards={visibleCards}
              levels={levels}
              progressMap={progressMap}
              dailyStats={dailyStats}
              dailyGoal={settings.dailyGoal}
              todayCompletedCount={todayProgress.completedToday}
              todayTargetCount={todayProgress.totalToday}
              todayInProgressCount={todayProgress.inProgressToday}
              nowMs={nowMs}
              onStartDifficultSession={handleStartDifficultSession}
            />
          </div>
        )}

        {visitedTabs.settings && (
          <div hidden={activeTab !== 'settings'}>
            <SettingsView
              settings={settings}
              totalCardsCount={visibleCards.length}
              hiddenCardsCount={hiddenCardIds.length}
              customCardsCount={customCards.length}
              lastBackupAt={lastBackupAt}
              onUpdateSettings={handleUpdateSettings}
              onOpenScope={handleOpenScope}
              onImportCards={handleImportCards}
              onOpenDeckBrowser={handleOpenSettingsBrowser}
              onShareOrExportBackup={handleShareOrExportBackup}
              onCopySyncCode={handleCopySyncCode}
              onPreviewBackupSync={handlePreviewBackupSync}
              onApplyBackup={handleApplyBackup}
              onResetProgress={handleResetProgress}
            />
          </div>
        )}
      </PageSwiper>

      <MobileBottomNav
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        inboxCount={inboxCardIds.length}
      />
      <OfflineIndicator />

      {showScopeSheet && (
        <ScopeSheet
          cards={visibleCards}
          liveQueue={studyQueue}
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onClose={handleCloseScope}
        />
      )}

      {showQuickAdd && (
        <QuickAddWordModal
          categories={availableCategories}
          existingCards={allCards}
          gymQuestionIds={gymQuestionSet}
          onToggleGymQuestion={handleToggleGymQuestion}
          onSave={handleQuickAddWord}
          onClose={handleCloseQuickAdd}
        />
      )}

      {deckBrowserState !== null && (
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
          onClose={handleCloseDeckBrowser}
        />
      )}
    </div>
  );
}
