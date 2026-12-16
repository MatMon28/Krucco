import { useCallback, useEffect, useMemo, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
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
import { matchesStudyScope } from './domain/commonTerms';
import { applyCardOverrides, isInboxCard, mergeCards, normalizeFigDataset } from './domain/importer';
import {
  applyBulkCardStatus,
  buildStudyQueue,
  computeStreak,
  createInitialProgress,
  getLocalDateKey,
  getTodayRecord,
  isCardLearning,
  isCardMastered,
  sanitizeDayRecord,
  scheduleCard,
  type BulkCardTargetStatus,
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

const BASE_URL = import.meta.env.BASE_URL || './';
const MAG_VOCAB_URL = `${BASE_URL}assets/aistudio/mag_german_english_vocab_951ec2a7.json`;
const WAG_VOCAB_URL = `${BASE_URL}assets/aistudio/wag_german_english_vocab_6e0f3446.json`;
const BODY_VOCAB_URL = `${BASE_URL}assets/aistudio/body_conditioning_pain_german_english_f08eeb05.json`;
const HALL_VOCAB_URL = `${BASE_URL}assets/aistudio/gym_hall_cues_conditioning_german_english_ce79538b.json`;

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
  const [bundledCards, setBundledCards] = useState<Card[]>([]);
  const [levels, setLevels] = useState<LevelMeta[]>([]);
  const [loadingDeck, setLoadingDeck] = useState(true);
  const [deckError, setDeckError] = useState<string | null>(null);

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
  const [deckBrowserState, setDeckBrowserState] = useState<{
    filter: BrowserFilter;
    categoryId?: string | null;
    subcategoryId?: string | null;
  } | null>(null);
  const [showScopeSheet, setShowScopeSheet] = useState(false);
  const [showQuickAdd, setShowQuickAdd] = useState(false);

  useEffect(() => {
    setHapticsEnabled(settings.enableHaptics);
  }, [settings.enableHaptics]);

  // Register offline service worker cleanly
  useEffect(() => {
    try {
      registerSW({ immediate: true });
    } catch {
      // Ignore in non-SW test contexts
    }
  }, []);

  // Load all 4 bundled German gymnastics decks (MAG, WAG, Body/Pain, and Gym Hall/Cues = 1,112 terms)
  useEffect(() => {
    let cancelled = false;

    async function loadOfficialDecks() {
      try {
        const [magRes, wagRes, bodyRes, hallRes] = await Promise.all([
          fetch(MAG_VOCAB_URL),
          fetch(WAG_VOCAB_URL),
          fetch(BODY_VOCAB_URL),
          fetch(HALL_VOCAB_URL),
        ]);
        if (!magRes.ok || !wagRes.ok || !bodyRes.ok || !hallRes.ok) {
          throw new Error('Could not load official vocabulary datasets.');
        }
        const [magJson, wagJson, bodyJson, hallJson] = await Promise.all([
          magRes.json(),
          wagRes.json(),
          bodyRes.json(),
          hallRes.json(),
        ]);
        if (cancelled) return;

        const mag = normalizeFigDataset(magJson, 'MAG');
        const wag = normalizeFigDataset(wagJson, 'WAG');
        const body = normalizeFigDataset(bodyJson, 'Both');
        const hall = normalizeFigDataset(hallJson, 'Both');
        const magWag = mergeCards(mag.cards, wag.cards).merged;
        const withBody = mergeCards(magWag, body.cards).merged;
        const mergedOfficial = mergeCards(withBody, hall.cards).merged;

        setBundledCards(mergedOfficial);
        setLevels(mag.levels.length > 0 ? mag.levels : wag.levels);
        setDeckError(null);
      } catch (err) {
        if (!cancelled) {
          setDeckError(err instanceof Error ? err.message : 'Failed to load vocabulary deck.');
        }
      } finally {
        if (!cancelled) {
          setLoadingDeck(false);
        }
      }
    }

    void loadOfficialDecks();
    return () => {
      cancelled = true;
    };
  }, []);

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

  const nowMs = Date.now();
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
      setActiveSession({
        mode: 'srs',
        title: "Today's Session",
        cardIds: studyQueue.orderedIds,
      });
    }
  }, [loadingDeck, activeSession, studyQueue.orderedIds]);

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

  const handleStartDifficultSession = useCallback((cardIds: string[]) => {
    if (cardIds.length === 0) return;
    setActiveSession({
      mode: 'filtered-srs',
      title: 'Difficult Cards',
      cardIds,
    });
  }, []);

  const handleStartDailySession = useCallback(() => {
    if (studyQueue.orderedIds.length === 0) return;
    setActiveSession({
      mode: 'srs',
      title: "Today's Session",
      cardIds: studyQueue.orderedIds,
    });
  }, [studyQueue.orderedIds]);

  const handlePracticeAhead = useCallback(() => {
    const extraQueue = buildStudyQueue(visibleCards, progressMap, settings, todayRecord, Date.now(), {
      ignoreLimits: true,
      buriedCardIds: todayBuriedSet,
    });
    const ids =
      extraQueue.orderedIds.length > 0
        ? extraQueue.orderedIds.slice(0, 15)
        : visibleCards
            .filter((c) => !todayBuriedSet.has(c.id) && matchesStudyScope(c, settings))
            .slice(0, 15)
            .map((c) => c.id);

    if (ids.length === 0) return;
    setActiveSession({
      mode: 'filtered-srs',
      title: 'Extra Practice',
      cardIds: ids,
    });
  }, [visibleCards, progressMap, settings, todayRecord, todayBuriedSet]);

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
      setDailyStats((prev) => {
        const existing = prev[dateKey] || { reviewed: 0, newLearned: 0, passed: 0 };
        const nextStats: DailyStatsMap = {
          ...prev,
          [dateKey]: {
            reviewed: existing.reviewed + 1,
            newLearned: existing.newLearned + (wasNew ? 1 : 0),
            passed: existing.passed + (rating === 'again' ? 0 : 1),
          },
        };
        saveDailyStats(nextStats);
        return nextStats;
      });

      return {
        nextProgress: result.next,
        intervalMinutes: result.intervalMinutes,
        prevProgress: rawPrev,
        wasNew,
        dateKey,
      };
    },
    [progressMap, settings]
  );

  const handleUndoSrs = useCallback(
    (snapshot: {
      cardId: string;
      prevProgress: CardProgress | undefined;
      wasNew: boolean;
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
        const existing = prev[snapshot.dateKey];
        if (!existing) return prev;
        const nextStats: DailyStatsMap = {
          ...prev,
          [snapshot.dateKey]: {
            reviewed: Math.max(0, existing.reviewed - 1),
            newLearned: Math.max(0, existing.newLearned - (snapshot.wasNew ? 1 : 0)),
            passed: Math.max(0, existing.passed - (snapshot.rating === 'again' ? 0 : 1)),
          },
        };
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

  const handleUpdateDayStats = useCallback(
    (dateKey: string, input: { reviewed: number; passed: number; newLearned: number } | null) => {
      setDailyStats((prev) => {
        const nextStats: DailyStatsMap = { ...prev };
        const clean = input ? sanitizeDayRecord(input) : null;
        if (!clean) {
          delete nextStats[dateKey];
        } else {
          nextStats[dateKey] = clean;
        }
        saveDailyStats(nextStats);
        return nextStats;
      });
    },
    []
  );

  const handleBulkUpdateCardsStatus = useCallback(
    (cardIds: string[], target: BulkCardTargetStatus) => {
      setProgressMap((prev) => {
        const nextMap = applyBulkCardStatus(prev, cardIds, target, settings, Date.now());
        saveProgressMap(nextMap);
        return nextMap;
      });
    },
    [settings]
  );

  if (loadingDeck) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[var(--bg-canvas)] px-6 text-center">
        <p className="font-display text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
          Krucco
        </p>
        <p className="mt-2 text-sm text-[var(--text-muted)]">Loading official FIG vocabulary…</p>
      </div>
    );
  }

  if (deckError) {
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
        <FlashcardSession
          key={`${activeSession.title}-${activeSession.cardIds.length}-${activeSession.cardIds[0] || 'empty'}`}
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
          onClose={() => setActiveSession(null)}
          onRestartSession={(next) => setActiveSession(next)}
        />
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
        hasCardsToStudy={studyQueue.orderedIds.length > 0}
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
            todayReviewed={todayRecord.reviewed}
            dailyGoal={settings.dailyGoal}
            streak={streak}
            masteredCount={masteredCount}
            learningCount={learningCount}
            totalDeckCount={visibleCards.length}
            inboxCount={inboxCardIds.length}
            queue={studyQueue}
            settings={settings}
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
          <CategoriesView
            cards={visibleCards}
            progressMap={progressMap}
            testCardLimit={settings.testCardLimit}
            gymQuestionIds={validGymQuestionIds}
            inboxCardIds={inboxCardIds}
            onStartCustomSession={(config) => setActiveSession(config)}
            onOpenBrowser={(opts) =>
              setDeckBrowserState({
                filter: opts?.filter ?? 'ALL',
                categoryId: opts?.categoryId ?? null,
                subcategoryId: opts?.subcategoryId ?? null,
              })
            }
          />
        )}

        {activeTab === 'progress' && (
          <ProgressView
            cards={visibleCards}
            levels={levels}
            progressMap={progressMap}
            dailyStats={dailyStats}
            dailyGoal={settings.dailyGoal}
            onStartDifficultSession={handleStartDifficultSession}
            onUpdateDailyGoal={(dailyGoal) => handleUpdateSettings({ dailyGoal })}
            onUpdateDayStats={handleUpdateDayStats}
            onBulkUpdateCardsStatus={handleBulkUpdateCardsStatus}
          />
        )}

        {activeTab === 'settings' && (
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
        )}
      </PageSwiper>

      <MobileBottomNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        inboxCount={inboxCardIds.length}
      />
      <OfflineIndicator />

      {showScopeSheet && (
        <ScopeSheet
          cards={visibleCards}
          progressMap={progressMap}
          todayRecord={todayRecord}
          buriedCardIds={todayBuriedSet}
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onClose={() => setShowScopeSheet(false)}
        />
      )}

      {showQuickAdd && (
        <QuickAddWordModal
          categories={availableCategories}
          onSave={handleQuickAddWord}
          onClose={() => setShowQuickAdd(false)}
        />
      )}

      {deckBrowserState !== null && (
        <DeckBrowserModal
          cards={allCards}
          categories={availableCategories}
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
          onClose={() => setDeckBrowserState(null)}
        />
      )}
    </div>
  );
}
