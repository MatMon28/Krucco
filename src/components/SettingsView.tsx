import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Download,
  RotateCcw,
  Share2,
  SlidersHorizontal,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  SRS_PRESETS,
  formatStepsString,
  parseStepsString,
  previewRatings,
  simulateRepetitionGrowth,
} from '../domain/srs';
import { parseImportedFile } from '../domain/importer';
import { isSpeechSupported, speakGerman } from '../domain/speech';
import {
  formatRelativeBackupTime,
  type BackupMergeSummary,
} from '../domain/syncBackup';
import { playUiSound, setSoundEffectsEnabled } from '../utils/sounds';
import type {
  AccentPreset,
  BackupPayload,
  Card,
  CardProgress,
  ColorMode,
  Discipline,
  FontSizePreset,
  KruccoSettings,
  NewCardOrder,
  StudyDirection,
} from '../domain/types';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  settings: KruccoSettings;
  totalCardsCount: number;
  hiddenCardsCount: number;
  customCardsCount: number;
  lastBackupAt: string | null;
  onUpdateSettings: (patch: Partial<KruccoSettings>) => void;
  onOpenScope: () => void;
  onImportCards: (incoming: Card[]) => { addedCount: number; updatedCount: number; skippedCount: number };
  onOpenDeckBrowser: (initialFilter?: 'ALL' | 'HIDDEN') => void;
  onShareOrExportBackup: (mode: 'share' | 'download') => Promise<{ ok: boolean; message: string }>;
  onCopySyncCode: () => Promise<{ ok: boolean; message: string }>;
  onPreviewBackupSync: (
    rawInput: string
  ) => Promise<
    { ok: true; payload: BackupPayload; summary: BackupMergeSummary } | { ok: false; error: string }
  >;
  onApplyBackup: (
    incoming: BackupPayload,
    strategy: 'merge' | 'replace'
  ) => { ok: boolean; message: string };
  onResetProgress: () => void;
}

const ACCENT_OPTIONS: Array<{
  id: AccentPreset;
  name: string;
  swatchLight: string;
  swatchDark: string;
}> = [
  { id: 'rose', name: 'Rose', swatchLight: '#C95B63', swatchDark: '#E57F87' },
  { id: 'coral', name: 'Coral', swatchLight: '#D95D5B', swatchDark: '#EB7371' },
  { id: 'crimson', name: 'Crimson', swatchLight: '#B8434E', swatchDark: '#E06B75' },
  { id: 'cobalt', name: 'Cobalt', swatchLight: '#2B62B8', swatchDark: '#6395E8' },
];

type DisclosureSection = 'anki' | 'display' | 'data';

interface NumericSettingInputProps {
  id: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  className: string;
  onCommit: (nextValue: number) => void;
}

const NumericSettingInput: React.FC<NumericSettingInputProps> = ({
  id,
  value,
  min,
  max,
  step = 1,
  className,
  onCommit,
}) => {
  const [draft, setDraft] = useState<string>(() => String(value));
  const [isFocused, setIsFocused] = useState(false);
  const valueOnFocusRef = useRef<number>(value);
  const skipNextBlurRef = useRef(false);

  useEffect(() => {
    if (!isFocused) {
      setDraft(String(value));
    }
  }, [value, isFocused]);

  const commitDraft = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed === '') {
      const restored = valueOnFocusRef.current;
      setDraft(String(restored));
      if (restored !== value) {
        onCommit(restored);
      }
      return;
    }
    const parsed = Number.parseInt(trimmed, 10);
    if (!Number.isFinite(parsed)) {
      const restored = valueOnFocusRef.current;
      setDraft(String(restored));
      if (restored !== value) {
        onCommit(restored);
      }
      return;
    }
    const clamped = Math.min(max, Math.max(min, parsed));
    setDraft(String(clamped));
    if (clamped !== value) {
      onCommit(clamped);
    }
  };

  const handleFocus = () => {
    valueOnFocusRef.current = value;
    setIsFocused(true);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const digitsOnly = e.target.value.replace(/\D/g, '');
    setDraft(digitsOnly);
    if (digitsOnly === '') return;
    const parsed = Number.parseInt(digitsOnly, 10);
    if (Number.isFinite(parsed) && parsed >= min && parsed <= max && parsed !== value) {
      onCommit(parsed);
    }
  };

  const handleBlur = () => {
    setIsFocused(false);
    if (skipNextBlurRef.current) {
      skipNextBlurRef.current = false;
      return;
    }
    commitDraft(draft);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.currentTarget.blur();
    } else if (e.key === 'Escape') {
      skipNextBlurRef.current = true;
      const restored = valueOnFocusRef.current;
      setDraft(String(restored));
      if (restored !== value) {
        onCommit(restored);
      }
      setIsFocused(false);
      e.currentTarget.blur();
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const base = draft === '' ? valueOnFocusRef.current : Number.parseInt(draft, 10);
      const safeBase = Number.isFinite(base) ? base : value;
      const delta = e.key === 'ArrowUp' ? step : -step;
      const next = Math.min(max, Math.max(min, safeBase + delta));
      setDraft(String(next));
      if (next !== value) {
        onCommit(next);
      }
    }
  };

  return (
    <input
      id={id}
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      enterKeyHint="done"
      autoComplete="off"
      spellCheck={false}
      value={draft}
      onFocus={handleFocus}
      onChange={handleChange}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      className={className}
    />
  );
};

export const SettingsView: React.FC<SettingsViewProps> = React.memo(({
  settings,
  totalCardsCount,
  hiddenCardsCount,
  customCardsCount,
  lastBackupAt,
  onUpdateSettings,
  onOpenScope,
  onImportCards,
  onOpenDeckBrowser,
  onShareOrExportBackup,
  onCopySyncCode,
  onPreviewBackupSync,
  onApplyBackup,
  onResetProgress,
}) => {
  const [openSections, setOpenSections] = useState<Record<DisclosureSection, boolean>>({
    anki: false,
    display: false,
    data: false,
  });

  const [learnStepsText, setLearnStepsText] = useState(() =>
    formatStepsString(settings.learningStepsMinutes)
  );
  const [learnStepsError, setLearnStepsError] = useState<string | null>(null);

  const [relearnStepsText, setRelearnStepsText] = useState(() =>
    formatStepsString(settings.relearningStepsMinutes)
  );
  const [relearnStepsError, setRelearnStepsError] = useState<string | null>(null);

  const formattedLearnSteps = formatStepsString(settings.learningStepsMinutes);
  const formattedRelearnSteps = formatStepsString(settings.relearningStepsMinutes);

  useEffect(() => {
    setLearnStepsText((prev) =>
      parseStepsString(prev).error ? prev : formattedLearnSteps
    );
  }, [formattedLearnSteps]);

  useEffect(() => {
    setRelearnStepsText((prev) =>
      parseStepsString(prev).error ? prev : formattedRelearnSteps
    );
  }, [formattedRelearnSteps]);

  // Import & backup state
  const [importDiscipline, setImportDiscipline] = useState<Discipline>('Both');
  const [pendingImport, setPendingImport] = useState<{
    filename: string;
    cards: Card[];
    warnings: string[];
  } | null>(null);
  const [importFeedback, setImportFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [backupFeedback, setBackupFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [showPasteCode, setShowPasteCode] = useState(false);
  const [syncCodeDraft, setSyncCodeDraft] = useState('');
  const [pendingSync, setPendingSync] = useState<{
    sourceLabel: string;
    payload: BackupPayload;
    summary: BackupMergeSummary;
  } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const canNativeShare = useMemo(
    () => typeof navigator !== 'undefined' && typeof navigator.share === 'function',
    []
  );
  const lastBackupLabel = useMemo(() => formatRelativeBackupTime(lastBackupAt), [lastBackupAt]);

  const importInputRef = useRef<HTMLInputElement>(null);
  const restoreInputRef = useRef<HTMLInputElement>(null);

  const toggleSection = (key: DisclosureSection) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const speechAvailable = useMemo(() => isSpeechSupported(), []);

  const growthSteps = useMemo(
    () => (openSections.anki ? simulateRepetitionGrowth(settings) : []),
    [openSections.anki, settings]
  );

  const sampleReviewPreview = useMemo(() => {
    if (!openSections.anki) return null;
    const sampleCard: CardProgress = {
      cardId: '__sample__',
      state: 'review',
      stepIndex: 0,
      reps: 3,
      easeFactor: settings.startingEase,
      intervalDays: 6,
      dueAt: 0,
      lapses: 0,
      lastReviewedAt: null,
    };
    return previewRatings(sampleCard, settings, Date.now());
  }, [openSections.anki, settings]);

  const scopeSummary = useMemo(() => {
    const tracks = settings.onlyCommonMagWag
      ? settings.activeDisciplines.includes('Both')
        ? 'Common & Body'
        : 'Common MAG+WAG'
      : settings.activeDisciplines.length === 3
        ? 'All tracks'
        : settings.activeDisciplines.map((d) => (d === 'Both' ? 'Body' : d)).join(' & ');
    const lvls =
      settings.activeLevels.length === 4
        ? 'L1–L4'
        : settings.activeLevels
            .slice()
            .sort()
            .map((l) => `L${l}`)
            .join(', ');
    const cats =
      settings.activeCategories.length === 0
        ? 'All topics'
        : `${settings.activeCategories.length} ${settings.activeCategories.length === 1 ? 'topic' : 'topics'}`;
    return `${tracks} · ${lvls} · ${cats}`;
  }, [
    settings.onlyCommonMagWag,
    settings.activeDisciplines,
    settings.activeLevels,
    settings.activeCategories,
  ]);

  const handleLearnStepsChange = (value: string) => {
    setLearnStepsText(value);
    const parsed = parseStepsString(value);
    if (parsed.error) {
      setLearnStepsError(parsed.error);
    } else {
      setLearnStepsError(null);
      onUpdateSettings({ learningStepsMinutes: parsed.steps });
    }
  };

  const handleRelearnStepsChange = (value: string) => {
    setRelearnStepsText(value);
    const parsed = parseStepsString(value);
    if (parsed.error) {
      setRelearnStepsError(parsed.error);
    } else {
      setRelearnStepsError(null);
      onUpdateSettings({ relearningStepsMinutes: parsed.steps });
    }
  };

  const applyPreset = (patch: Partial<KruccoSettings>) => {
    onUpdateSettings(patch);
    if (patch.learningStepsMinutes) {
      setLearnStepsText(formatStepsString(patch.learningStepsMinutes));
      setLearnStepsError(null);
    }
    if (patch.relearningStepsMinutes) {
      setRelearnStepsText(formatStepsString(patch.relearningStepsMinutes));
      setRelearnStepsError(null);
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const res = parseImportedFile(text, file.name, importDiscipline);
    if (res.error) {
      setPendingImport(null);
      setImportFeedback({ type: 'err', text: res.error });
    } else {
      setImportFeedback(null);
      setPendingImport({ filename: file.name, cards: res.cards, warnings: res.warnings });
    }
  };

  const handleConfirmImport = () => {
    if (!pendingImport) return;
    const result = onImportCards(pendingImport.cards);
    setImportFeedback({
      type: 'ok',
      text: `Imported ${result.addedCount} added, ${result.updatedCount} updated, ${result.skippedCount} skipped.`,
    });
    setPendingImport(null);
  };

  const handleShareBackup = async (mode: 'share' | 'download') => {
    const res = await onShareOrExportBackup(mode);
    setBackupFeedback({ type: res.ok ? 'ok' : 'err', text: res.message });
  };

  const handleCopyCode = async () => {
    const res = await onCopySyncCode();
    setBackupFeedback({ type: res.ok ? 'ok' : 'err', text: res.message });
  };

  const handleRestoreSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const preview = await onPreviewBackupSync(text);
    if (!preview.ok) {
      setPendingSync(null);
      setBackupFeedback({ type: 'err', text: preview.error });
      return;
    }
    setBackupFeedback(null);
    setPendingSync({
      sourceLabel: file.name,
      payload: preview.payload,
      summary: preview.summary,
    });
  };

  const handlePreviewPastedCode = async () => {
    const preview = await onPreviewBackupSync(syncCodeDraft);
    if (!preview.ok) {
      setPendingSync(null);
      setBackupFeedback({ type: 'err', text: preview.error });
      return;
    }
    setBackupFeedback(null);
    setPendingSync({
      sourceLabel: 'Sync code',
      payload: preview.payload,
      summary: preview.summary,
    });
  };

  const handleConfirmSyncStrategy = (strategy: 'merge' | 'replace') => {
    if (!pendingSync) return;
    const res = onApplyBackup(pendingSync.payload, strategy);
    setBackupFeedback({ type: res.ok ? 'ok' : 'err', text: res.message });
    setPendingSync(null);
    setSyncCodeDraft('');
    setShowPasteCode(false);
  };

  return (
    <main className="mx-auto w-full max-w-3xl px-4 pt-5 pb-28 md:px-6 md:py-10">
      <header>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)]">
          Settings
        </h1>
      </header>

      <div className="mt-5 space-y-5">
        {/* 1. ESSENTIALS: APPEARANCE */}
        <section
          aria-labelledby="settings-appearance-heading"
          className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)]"
        >
          <div className="px-4 py-3">
            <h2
              id="settings-appearance-heading"
              className="text-xs font-semibold text-[var(--text-muted)]"
            >
              Appearance
            </h2>
          </div>

          {/* Theme Mode */}
          <div className="flex items-center justify-between gap-3 px-4 py-3.5">
            <span className="text-sm font-medium text-[var(--text-primary)]">Theme</span>
            <div
              role="group"
              aria-label="Theme mode"
              className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-1"
            >
              {(['light', 'dark', 'system'] as ColorMode[]).map((mode) => {
                const active = settings.colorMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onUpdateSettings({ colorMode: mode })}
                    aria-pressed={active}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition-colors min-h-[34px] whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {mode}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Accent Color */}
          <div className="px-4 py-3.5 space-y-2.5">
            <span className="block text-sm font-medium text-[var(--text-primary)]">Accent</span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {ACCENT_OPTIONS.map((opt) => {
                const active = settings.accent === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateSettings({ accent: opt.id })}
                    aria-pressed={active}
                    className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors min-h-[44px] cursor-pointer ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    <span
                      className="h-3.5 w-3.5 rounded-full shrink-0 border border-black/10 dark:hidden"
                      style={{ backgroundColor: opt.swatchLight }}
                      aria-hidden="true"
                    />
                    <span
                      className="hidden h-3.5 w-3.5 rounded-full shrink-0 border border-white/15 dark:inline-block"
                      style={{ backgroundColor: opt.swatchDark }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{opt.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Card Text Size */}
          <div className="flex items-center justify-between gap-3 px-4 py-3.5">
            <span className="text-sm font-medium text-[var(--text-primary)]">Text size</span>
            <div
              role="group"
              aria-label="Card text size"
              className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-1"
            >
              {(['compact', 'standard', 'large'] as FontSizePreset[]).map((sz) => {
                const active = settings.fontSize === sz;
                return (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => onUpdateSettings({ fontSize: sz })}
                    aria-pressed={active}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition-colors min-h-[34px] whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {sz}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* 2. ESSENTIALS: STUDY & AUDIO */}
        <section
          aria-labelledby="settings-study-heading"
          className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)]"
        >
          <div className="px-4 py-3">
            <h2
              id="settings-study-heading"
              className="text-xs font-semibold text-[var(--text-muted)]"
            >
              Study &amp; Audio
            </h2>
          </div>

          {/* 1-Tap Study Scope Sheet Trigger */}
          <button
            type="button"
            onClick={onOpenScope}
            className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-[var(--bg-subtle)]/60 transition-colors min-h-[54px] cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <SlidersHorizontal className="w-4 h-4 text-[var(--accent)] shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-[var(--text-primary)]">Study scope</p>
                <p className="text-xs text-[var(--text-muted)] truncate">{scopeSummary}</p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          </button>

          {/* Card Direction */}
          <div className="flex items-center justify-between gap-3 px-4 py-3.5">
            <span className="text-sm font-medium text-[var(--text-primary)]">Direction</span>
            <div
              role="group"
              aria-label="Card direction"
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
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Daily Goal, New/Day & Test Card Limit */}
          <div className="grid grid-cols-3 gap-2.5 px-4 py-3.5">
            <div>
              <label htmlFor="daily-goal" className="block text-xs font-medium text-[var(--text-muted)]">
                Daily goal
              </label>
              <NumericSettingInput
                id="daily-goal"
                min={1}
                max={200}
                value={settings.dailyGoal}
                onCommit={(dailyGoal) => onUpdateSettings({ dailyGoal })}
                className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-2 font-mono-num text-sm text-[var(--text-primary)] min-h-[42px]"
              />
            </div>

            <div>
              <label htmlFor="daily-new-limit" className="block text-xs font-medium text-[var(--text-muted)]">
                New / day
              </label>
              <NumericSettingInput
                id="daily-new-limit"
                min={0}
                max={200}
                value={settings.dailyNewLimit}
                onCommit={(dailyNewLimit) => onUpdateSettings({ dailyNewLimit })}
                className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-2 font-mono-num text-sm text-[var(--text-primary)] min-h-[42px]"
              />
            </div>

            <div>
              <label htmlFor="test-card-limit" className="block text-xs font-medium text-[var(--text-muted)]">
                Test limit
              </label>
              <NumericSettingInput
                id="test-card-limit"
                min={1}
                max={200}
                value={settings.testCardLimit}
                onCommit={(testCardLimit) => onUpdateSettings({ testCardLimit })}
                className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-2 font-mono-num text-sm text-[var(--text-primary)] min-h-[42px]"
              />
            </div>
          </div>

          {/* Auto-Play German Audio */}
          <div className="flex items-center justify-between gap-3 px-4 py-3.5">
            <div>
              <p className="text-sm font-medium text-[var(--text-primary)]">Auto-play German audio</p>
              <p className="text-xs text-[var(--text-muted)]">Speak term automatically on reveal</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.autoPlayAudio}
              aria-label="Auto-play German pronunciation on reveal"
              onClick={() => onUpdateSettings({ autoPlayAudio: !settings.autoPlayAudio })}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                settings.autoPlayAudio ? 'bg-[var(--accent)]' : 'bg-[var(--border-strong)]'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                  settings.autoPlayAudio ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Voice Speed (supports slower & faster than 1x) + Test */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 py-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-[var(--text-primary)]">Voice speed</span>
              {speechAvailable && (
                <button
                  type="button"
                  onClick={() => speakGerman('der Handstand', settings.speechRate)}
                  aria-label="Test German voice"
                  className="sm:hidden inline-flex items-center gap-1 rounded-xl bg-[var(--accent-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft-hover)] min-h-[34px] cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>Test</span>
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <div
                role="group"
                aria-label="Speech speed"
                className="grid grid-cols-5 sm:inline-flex w-full sm:w-auto rounded-xl bg-[var(--bg-subtle)] p-1"
              >
                {[0.75, 1.0, 1.15, 1.3, 1.5].map((rate) => {
                  const active = settings.speechRate === rate;
                  return (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => onUpdateSettings({ speechRate: rate })}
                      aria-pressed={active}
                      className={`rounded-lg px-2 py-1.5 font-mono-num text-xs font-semibold min-h-[34px] whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {rate}×
                    </button>
                  );
                })}
              </div>
              {speechAvailable && (
                <button
                  type="button"
                  onClick={() => speakGerman('der Handstand', settings.speechRate)}
                  aria-label="Test German voice"
                  className="hidden sm:flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent-soft-hover)] cursor-pointer"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </section>

        {/* 3. COLLAPSIBLE: ANKI TIMESTEPS & REPETITION SCALING */}
        <section
          aria-labelledby="settings-anki-heading"
          className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden"
        >
          <button
            type="button"
            onClick={() => toggleSection('anki')}
            aria-expanded={openSections.anki}
            aria-controls="panel-anki"
            className="flex w-full items-center justify-between gap-3 px-4 py-4 text-left hover:bg-[var(--bg-subtle)]/50 transition-colors min-h-[56px] cursor-pointer"
          >
            <div className="min-w-0">
              <h2
                id="settings-anki-heading"
                className="text-sm font-semibold text-[var(--text-primary)]"
              >
                Anki Timesteps &amp; Scaling
              </h2>
              <p className="mt-0.5 font-mono-num text-xs text-[var(--text-muted)] truncate">
                {formatStepsString(settings.learningStepsMinutes)} · Grad {settings.graduatingIntervalDays}d · Ease {Math.round(settings.startingEase * 100)}%
              </p>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-[var(--text-muted)] shrink-0 transition-transform duration-200 ${
                openSections.anki ? 'rotate-180' : ''
              }`}
            />
          </button>

          {openSections.anki && (
            <div
              id="panel-anki"
              className="border-t border-[var(--border-subtle)] px-4 py-4 space-y-5"
            >
              {/* Quick Presets */}
              <div className="grid grid-cols-3 gap-2">
                {SRS_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset.patch)}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-2.5 text-left transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]/40 min-h-[44px] cursor-pointer"
                  >
                    <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                      {preset.name}
                    </p>
                    <p className="mt-0.5 font-mono-num text-[11px] text-[var(--text-muted)] truncate">
                      {preset.patch.learningStepsMinutes
                        ? formatStepsString(preset.patch.learningStepsMinutes)
                        : preset.description}
                    </p>
                  </button>
                ))}
              </div>

              {/* Learning & Relearning Step Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="learning-steps-input"
                    className="block text-xs font-medium text-[var(--text-primary)]"
                  >
                    Learning steps (m, h, d)
                  </label>
                  <input
                    id="learning-steps-input"
                    type="text"
                    value={learnStepsText}
                    onChange={(e) => handleLearnStepsChange(e.target.value)}
                    placeholder="1m, 10m"
                    className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-num text-sm text-[var(--text-primary)] min-h-[42px]"
                  />
                  {learnStepsError && (
                    <p role="alert" className="mt-1 text-xs text-[#9e2a38] dark:text-[#fca5af]">
                      {learnStepsError}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="relearning-steps-input"
                    className="block text-xs font-medium text-[var(--text-primary)]"
                  >
                    Relearning steps
                  </label>
                  <input
                    id="relearning-steps-input"
                    type="text"
                    value={relearnStepsText}
                    onChange={(e) => handleRelearnStepsChange(e.target.value)}
                    placeholder="10m"
                    className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-num text-sm text-[var(--text-primary)] min-h-[42px]"
                  />
                  {relearnStepsError && (
                    <p role="alert" className="mt-1 text-xs text-[#9e2a38] dark:text-[#fca5af]">
                      {relearnStepsError}
                    </p>
                  )}
                </div>
              </div>

              {/* Numeric SM-2 Parameters */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="grad-days" className="block text-xs text-[var(--text-muted)]">
                    Graduating (d)
                  </label>
                  <NumericSettingInput
                    id="grad-days"
                    min={1}
                    max={30}
                    value={settings.graduatingIntervalDays}
                    onCommit={(graduatingIntervalDays) =>
                      onUpdateSettings({ graduatingIntervalDays })
                    }
                    className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-num text-sm text-[var(--text-primary)] min-h-[42px]"
                  />
                </div>

                <div>
                  <label htmlFor="easy-days" className="block text-xs text-[var(--text-muted)]">
                    Easy (d)
                  </label>
                  <NumericSettingInput
                    id="easy-days"
                    min={2}
                    max={60}
                    value={settings.easyIntervalDays}
                    onCommit={(easyIntervalDays) => onUpdateSettings({ easyIntervalDays })}
                    className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-num text-sm text-[var(--text-primary)] min-h-[42px]"
                  />
                </div>

                <div>
                  <label htmlFor="starting-ease" className="block text-xs text-[var(--text-muted)]">
                    Start ease (%)
                  </label>
                  <NumericSettingInput
                    id="starting-ease"
                    min={130}
                    max={400}
                    step={5}
                    value={Math.round(settings.startingEase * 100)}
                    onCommit={(pct) => onUpdateSettings({ startingEase: pct / 100 })}
                    className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-num text-sm text-[var(--text-primary)] min-h-[42px]"
                  />
                </div>

                <div>
                  <label htmlFor="interval-modifier" className="block text-xs text-[var(--text-muted)]">
                    Modifier (%)
                  </label>
                  <NumericSettingInput
                    id="interval-modifier"
                    min={50}
                    max={200}
                    step={5}
                    value={Math.round(settings.intervalModifier * 100)}
                    onCommit={(pct) => onUpdateSettings({ intervalModifier: pct / 100 })}
                    className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-num text-sm text-[var(--text-primary)] min-h-[42px]"
                  />
                </div>

                <div>
                  <label htmlFor="hard-factor" className="block text-xs text-[var(--text-muted)]">
                    Hard (%)
                  </label>
                  <NumericSettingInput
                    id="hard-factor"
                    min={100}
                    max={180}
                    step={5}
                    value={Math.round(settings.hardIntervalMultiplier * 100)}
                    onCommit={(pct) => onUpdateSettings({ hardIntervalMultiplier: pct / 100 })}
                    className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-num text-sm text-[var(--text-primary)] min-h-[42px]"
                  />
                </div>

                <div>
                  <label htmlFor="easy-bonus" className="block text-xs text-[var(--text-muted)]">
                    Easy bonus (%)
                  </label>
                  <NumericSettingInput
                    id="easy-bonus"
                    min={105}
                    max={250}
                    step={5}
                    value={Math.round(settings.easyBonus * 100)}
                    onCommit={(pct) => onUpdateSettings({ easyBonus: pct / 100 })}
                    className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-num text-sm text-[var(--text-primary)] min-h-[42px]"
                  />
                </div>

                <div>
                  <label htmlFor="lapse-interval" className="block text-xs text-[var(--text-muted)]">
                    Lapse keep (%)
                  </label>
                  <NumericSettingInput
                    id="lapse-interval"
                    min={0}
                    max={80}
                    step={5}
                    value={Math.round(settings.lapseNewInterval * 100)}
                    onCommit={(pct) => onUpdateSettings({ lapseNewInterval: pct / 100 })}
                    className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-num text-sm text-[var(--text-primary)] min-h-[42px]"
                  />
                </div>

                <div>
                  <label htmlFor="max-interval" className="block text-xs text-[var(--text-muted)]">
                    Max (days)
                  </label>
                  <NumericSettingInput
                    id="max-interval"
                    min={30}
                    max={3650}
                    value={settings.maxIntervalDays}
                    onCommit={(maxIntervalDays) => onUpdateSettings({ maxIntervalDays })}
                    className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-num text-sm text-[var(--text-primary)] min-h-[42px]"
                  />
                </div>
              </div>

              {/* Live Repetition Growth Preview */}
              <div className="border-t border-[var(--border-subtle)] pt-4 space-y-3">
                <p className="text-xs font-medium text-[var(--text-muted)]">
                  Consecutive Good growth
                </p>
                <div
                  className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs"
                  data-testid="growth-preview"
                >
                  {growthSteps.map((st, idx) => (
                    <React.Fragment key={`${st.title}-${idx}`}>
                      <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                        {st.label}
                      </span>
                      {idx < growthSteps.length - 1 && (
                        <span className="text-[var(--text-muted)]" aria-hidden="true">
                          →
                        </span>
                      )}
                    </React.Fragment>
                  ))}
                </div>

                {sampleReviewPreview && (
                  <div className="grid grid-cols-4 gap-2 pt-1">
                    <div className="rounded-xl border px-1.5 py-2 text-center rating-btn-again">
                      <div className="text-[11px] font-semibold">Again</div>
                      <div className="font-mono-num text-[11px]">{sampleReviewPreview.again.label}</div>
                    </div>
                    <div className="rounded-xl border px-1.5 py-2 text-center rating-btn-hard">
                      <div className="text-[11px] font-semibold">Hard</div>
                      <div className="font-mono-num text-[11px]">{sampleReviewPreview.hard.label}</div>
                    </div>
                    <div className="rounded-xl border px-1.5 py-2 text-center rating-btn-good">
                      <div className="text-[11px] font-semibold">Good</div>
                      <div className="font-mono-num text-[11px]">{sampleReviewPreview.good.label}</div>
                    </div>
                    <div className="rounded-xl border px-1.5 py-2 text-center rating-btn-easy">
                      <div className="text-[11px] font-semibold">Easy</div>
                      <div className="font-mono-num text-[11px]">{sampleReviewPreview.easy.label}</div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>

        {/* 4. COLLAPSIBLE: CARD DISPLAY & QUEUE */}
        <section
          aria-labelledby="settings-display-heading"
          className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden"
        >
          <button
            type="button"
            onClick={() => toggleSection('display')}
            aria-expanded={openSections.display}
            aria-controls="panel-display"
            className="flex w-full items-center justify-between gap-3 px-4 py-4 text-left hover:bg-[var(--bg-subtle)]/50 transition-colors min-h-[56px] cursor-pointer"
          >
            <div className="min-w-0">
              <h2
                id="settings-display-heading"
                className="text-sm font-semibold text-[var(--text-primary)]"
              >
                Gestures, Display &amp; Queue
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-muted)] truncate">
                {settings.enableSwipeGestures ? 'Gestures on' : 'Gestures off'} ·{' '}
                {settings.showExamples ? 'Examples on' : 'Examples off'} ·{' '}
                {settings.newCardOrder === 'level'
                  ? 'Level 1 → 4'
                  : settings.newCardOrder === 'category'
                    ? 'By category'
                    : 'Shuffled'}
              </p>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-[var(--text-muted)] shrink-0 transition-transform duration-200 ${
                openSections.display ? 'rotate-180' : ''
              }`}
            />
          </button>

          {openSections.display && (
            <div
              id="panel-display"
              className="border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]"
            >
              {(
                [
                  {
                    key: 'enableSwipeGestures',
                    label: 'Swipe gestures',
                    desc: 'Swipe between tabs and swipe left/right to rate cards',
                  },
                  {
                    key: 'enableHaptics',
                    label: 'Haptic feedback',
                    desc: 'Subtle vibration on card ratings, swipes, and tab switches',
                  },
                  {
                    key: 'enableSoundEffects',
                    label: 'Subtle sound effects',
                    desc: 'Soft click on reveal and gentle chimes on ratings & completion',
                  },
                  {
                    key: 'showExamples',
                    label: 'Usage examples & explanations',
                    desc: 'Show German example sentences and cues on reveal',
                  },
                  {
                    key: 'showCategoryKicker',
                    label: 'Apparatus & level kicker',
                    desc: 'Quiet metadata line above the card prompt',
                  },
                  {
                    key: 'showAbbreviations',
                    label: 'FIG abbreviations',
                    desc: 'Show abbr_de and abbr_en on reveal',
                  },
                  {
                    key: 'showButtonIntervals',
                    label: 'Button interval hints',
                    desc: 'Show (1m), (10m), (4d) on rating buttons',
                  },
                  {
                    key: 'typeAnswerMode',
                    label: 'Type in the answer',
                    desc: 'Type German/English answers with umlaut keys and Anki diff check',
                  },
                  {
                    key: 'showRemainingCount',
                    label: 'Remaining card counter',
                    desc: 'Display live New · Learn · Due counter in session header',
                  },
                ] as const
              ).map((item) => {
                const checked = settings[item.key];
                return (
                  <div
                    key={item.key}
                    className="flex items-center justify-between gap-3 px-4 py-3.5"
                  >
                    <div>
                      <p className="text-sm font-medium text-[var(--text-primary)]">{item.label}</p>
                      <p className="text-xs text-[var(--text-muted)]">{item.desc}</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={checked}
                      aria-label={item.label}
                      onClick={() => {
                        const nextVal = !checked;
                        onUpdateSettings({ [item.key]: nextVal });
                        if (item.key === 'enableSoundEffects' && nextVal) {
                          setSoundEffectsEnabled(true);
                          playUiSound('good');
                        }
                      }}
                      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                        checked ? 'bg-[var(--accent)]' : 'bg-[var(--border-strong)]'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                          checked ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                );
              })}

              {/* New Card Order */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5">
                <span className="text-sm font-medium text-[var(--text-primary)]">New card order</span>
                <div
                  role="group"
                  aria-label="New card order"
                  className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-1 self-start sm:self-auto"
                >
                  {(
                    [
                      { id: 'level', label: 'L1 → L4' },
                      { id: 'category', label: 'Category' },
                      { id: 'random', label: 'Shuffled' },
                    ] as Array<{ id: NewCardOrder; label: string }>
                  ).map((opt) => {
                    const active = settings.newCardOrder === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdateSettings({ newCardOrder: opt.id })}
                        aria-pressed={active}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold min-h-[34px] whitespace-nowrap cursor-pointer ${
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
              </div>

              {/* Max Reviews / Day */}
              <div className="flex items-center justify-between gap-3 px-4 py-3.5">
                <label htmlFor="daily-review-limit" className="text-sm font-medium text-[var(--text-primary)]">
                  Max reviews / day
                </label>
                <NumericSettingInput
                  id="daily-review-limit"
                  min={0}
                  max={999}
                  value={settings.dailyReviewLimit}
                  onCommit={(dailyReviewLimit) => onUpdateSettings({ dailyReviewLimit })}
                  className="w-24 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono-num text-sm text-[var(--text-primary)] min-h-[38px]"
                />
              </div>
            </div>
          )}
        </section>

        {/* 5. COLLAPSIBLE: DECK, IMPORT & OFFLINE APP */}
        <section
          aria-labelledby="settings-data-heading"
          className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden"
        >
          <button
            type="button"
            onClick={() => toggleSection('data')}
            aria-expanded={openSections.data}
            aria-controls="panel-data"
            className="flex w-full items-center justify-between gap-3 px-4 py-4 text-left hover:bg-[var(--bg-subtle)]/50 transition-colors min-h-[56px] cursor-pointer"
          >
            <div className="min-w-0">
              <h2
                id="settings-data-heading"
                className="text-sm font-semibold text-[var(--text-primary)]"
              >
                Deck, Sync &amp; Backup
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-muted)] tabular-nums truncate">
                {totalCardsCount} active{hiddenCardsCount > 0 ? ` · ${hiddenCardsCount} hidden` : ''} · {lastBackupLabel}
              </p>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-[var(--text-muted)] shrink-0 transition-transform duration-200 ${
                openSections.data ? 'rotate-180' : ''
              }`}
            />
          </button>

          {openSections.data && (
            <div
              id="panel-data"
              className="border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]"
            >
              {/* Browse, Hidden & Add Custom Terms */}
              <div className="flex items-center justify-between gap-3 px-4 py-3.5">
                <div>
                  <p className="text-sm font-medium text-[var(--text-primary)]">Vocabulary library</p>
                  <p className="text-xs text-[var(--text-muted)] tabular-nums">
                    {totalCardsCount} active · {hiddenCardsCount} hidden · {customCardsCount} custom
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {hiddenCardsCount > 0 && (
                    <button
                      type="button"
                      onClick={() => onOpenDeckBrowser('HIDDEN')}
                      className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] min-h-[40px] whitespace-nowrap cursor-pointer"
                    >
                      <span>Hidden ({hiddenCardsCount})</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenDeckBrowser('ALL')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] min-h-[40px] whitespace-nowrap cursor-pointer"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-[var(--accent)]" />
                    <span>Browse</span>
                  </button>
                </div>
              </div>

              {/* Import CSV / JSON */}
              <div className="px-4 py-3.5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      Import JSON or CSV
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      Add extra FIG or custom terms locally
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <label htmlFor="import-disc-default" className="sr-only">
                      Default discipline
                    </label>
                    <select
                      id="import-disc-default"
                      value={importDiscipline}
                      onChange={(e) => setImportDiscipline(e.target.value as Discipline)}
                      className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs font-semibold text-[var(--text-primary)] min-h-[40px]"
                    >
                      <option value="Both">Body &amp; Gym</option>
                      <option value="MAG">MAG</option>
                      <option value="WAG">WAG</option>
                    </select>
                    <input
                      ref={importInputRef}
                      type="file"
                      accept=".json,.csv,application/json,text/csv"
                      onChange={handleFileSelect}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => importInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] min-h-[40px] whitespace-nowrap cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5 text-[var(--accent)]" />
                      <span>Import</span>
                    </button>
                  </div>
                </div>

                {pendingImport && (
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 space-y-2.5">
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      Import {pendingImport.cards.length} terms from {pendingImport.filename}?
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleConfirmImport}
                        className="rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] min-h-[38px] cursor-pointer"
                      >
                        Merge
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingImport(null)}
                        className="rounded-xl border border-[var(--border-strong)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] min-h-[38px] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {importFeedback && (
                  <p
                    role={importFeedback.type === 'err' ? 'alert' : 'status'}
                    className={`text-xs font-medium ${
                      importFeedback.type === 'err'
                        ? 'text-[#9e2a38] dark:text-[#fca5af]'
                        : 'text-[#1c6b43] dark:text-[#6ee7b7]'
                    }`}
                  >
                    {importFeedback.text}
                  </p>
                )}
              </div>

              {/* On-Demand Cross-Device Sync & Backup (Drive / iCloud / AirDrop / Sync Code) */}
              <div className="px-4 py-4 space-y-3" data-testid="sync-backup-panel">
                <div className="flex items-baseline justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      Sync &amp; backup
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)] leading-relaxed">
                      Save to Google Drive, iCloud, or AirDrop, or move progress with a sync code.
                    </p>
                  </div>
                  <span
                    data-testid="last-backup-label"
                    className="shrink-0 text-[11px] font-medium text-[var(--text-muted)] tabular-nums whitespace-nowrap"
                  >
                    {lastBackupLabel}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => void handleShareBackup(canNativeShare ? 'share' : 'download')}
                    data-testid="share-backup-btn"
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)]/70 px-3 py-2.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--accent-soft)] transition-colors min-h-[44px] whitespace-nowrap cursor-pointer"
                  >
                    {canNativeShare ? (
                      <Share2 className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                    ) : (
                      <Download className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                    )}
                    <span className="truncate">
                      {canNativeShare ? 'Share / Drive' : 'Download JSON'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleCopyCode()}
                    data-testid="copy-sync-code-btn"
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors min-h-[44px] whitespace-nowrap cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                    <span className="truncate">Copy sync code</span>
                  </button>

                  <input
                    ref={restoreInputRef}
                    type="file"
                    accept=".json,application/json"
                    onChange={handleRestoreSelect}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => restoreInputRef.current?.click()}
                    data-testid="import-backup-file-btn"
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors min-h-[44px] whitespace-nowrap cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                    <span className="truncate">Import file</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowPasteCode((v) => !v);
                      setBackupFeedback(null);
                    }}
                    aria-expanded={showPasteCode}
                    data-testid="paste-sync-code-toggle"
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors min-h-[44px] whitespace-nowrap cursor-pointer ${
                      showPasteCode
                        ? 'border-[var(--accent)]/45 bg-[var(--accent-soft)]/50 text-[var(--text-primary)]'
                        : 'border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    <ClipboardPaste className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                    <span className="truncate">Paste code</span>
                  </button>
                </div>

                {canNativeShare && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => void handleShareBackup('download')}
                      className="text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] underline underline-offset-2 cursor-pointer"
                    >
                      Or download .json file directly
                    </button>
                  </div>
                )}

                {showPasteCode && (
                  <div className="krucco-reveal-in rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 space-y-2.5">
                    <label
                      htmlFor="sync-code-input"
                      className="block text-xs font-medium text-[var(--text-secondary)]"
                    >
                      Paste a <span className="font-mono-num">KRUCCO1:…</span> sync code or backup JSON
                    </label>
                    <textarea
                      id="sync-code-input"
                      data-testid="sync-code-input"
                      rows={3}
                      value={syncCodeDraft}
                      onChange={(e) => setSyncCodeDraft(e.target.value)}
                      placeholder="KRUCCO1:..."
                      className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 font-mono-num text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handlePreviewPastedCode()}
                        disabled={!syncCodeDraft.trim()}
                        data-testid="preview-sync-code-btn"
                        className="rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] disabled:opacity-45 min-h-[40px] cursor-pointer"
                      >
                        Preview sync
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowPasteCode(false);
                          setSyncCodeDraft('');
                          setPendingSync(null);
                        }}
                        className="rounded-xl border border-[var(--border-strong)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] min-h-[40px] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {pendingSync && (
                  <div
                    data-testid="sync-merge-preview"
                    className="krucco-reveal-in rounded-xl border border-[var(--accent)]/40 bg-[var(--bg-canvas)] p-3.5 space-y-3"
                  >
                    <div>
                      <p className="text-xs font-semibold text-[var(--text-primary)]">
                        Ready to sync from {pendingSync.sourceLabel}
                      </p>
                      <p className="mt-1 text-xs text-[var(--text-secondary)] tabular-nums leading-relaxed">
                        {(() => {
                          const s = pendingSync.summary;
                          const items: string[] = [];
                          if (s.updatedCardsCount > 0) items.push(`${s.updatedCardsCount} cards updated`);
                          if (s.keptLocalCardsCount > 0) items.push(`${s.keptLocalCardsCount} newer local kept`);
                          if (s.updatedDaysCount > 0) items.push(`${s.updatedDaysCount} days merged`);
                          if (s.addedCustomCardsCount > 0) items.push(`+${s.addedCustomCardsCount} custom words`);
                          if (s.addedNotesCount > 0) items.push(`+${s.addedNotesCount} notes`);
                          if (s.addedGymQuestionsCount > 0) items.push(`+${s.addedGymQuestionsCount} gym questions`);
                          return items.length > 0
                            ? items.join(' · ')
                            : 'This device already has all reviews from this backup.';
                        })()}
                      </p>
                      <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                        Merge keeps the newest review per card from both devices and preserves your local settings.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleConfirmSyncStrategy('merge')}
                        data-testid="confirm-merge-backup-btn"
                        className="rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] min-h-[40px] cursor-pointer"
                      >
                        Merge with this device
                      </button>
                      <button
                        type="button"
                        onClick={() => handleConfirmSyncStrategy('replace')}
                        data-testid="confirm-replace-backup-btn"
                        className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] min-h-[40px] cursor-pointer"
                      >
                        Replace all
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingSync(null)}
                        className="rounded-xl px-2.5 py-2 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] min-h-[40px] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {backupFeedback && (
                  <p
                    role={backupFeedback.type === 'err' ? 'alert' : 'status'}
                    data-testid="backup-feedback"
                    className={`text-xs font-medium ${
                      backupFeedback.type === 'err'
                        ? 'text-[#9e2a38] dark:text-[#fca5af]'
                        : 'text-[#1c6b43] dark:text-[#6ee7b7]'
                    }`}
                  >
                    {backupFeedback.text}
                  </p>
                )}
              </div>

              {/* Install Offline PWA */}
              <div className="px-4 py-3.5">
                <PWAInstallButton />
              </div>

              {/* Inline Two-Step Reset Progress */}
              <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-[var(--text-primary)]">Reset progress</p>
                  <p className="text-xs text-[var(--text-muted)]">Clears streaks and card history</p>
                </div>
                {!confirmReset ? (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] px-3 py-2 text-xs font-semibold text-[#9e2a38] dark:text-[#fca5af] hover:bg-[var(--bg-subtle)] min-h-[40px] cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onResetProgress();
                        setConfirmReset(false);
                      }}
                      className="rounded-xl bg-[#9e2a38] px-3 py-2 text-xs font-semibold text-white min-h-[40px] cursor-pointer"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="rounded-xl border border-[var(--border-strong)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] min-h-[40px] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
});
