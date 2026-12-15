import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, EyeOff, RotateCcw, Undo2, Volume2, X } from 'lucide-react';
import {
  createInitialProgress,
  previewRatings,
} from '../domain/srs';
import { isSpeechSupported, speakGerman, stopSpeech } from '../domain/speech';
import type {
  ActiveSessionConfig,
  Card,
  CardProgress,
  KruccoSettings,
  Rating,
} from '../domain/types';

export type UndoSnapshot =
  | {
      kind: 'rate';
      cardId: string;
      prevProgress: CardProgress | undefined;
      wasNew: boolean;
      rating: Rating;
      dateKey: string;
      prevQueue: string[];
      prevCompletedCount: number;
    }
  | {
      kind: 'hide';
      cardId: string;
      prevQueue: string[];
      prevCompletedCount: number;
      prevRevealed: boolean;
    };

interface FlashcardSessionProps {
  session: ActiveSessionConfig;
  cardsById: Map<string, Card>;
  progressMap: Record<string, CardProgress>;
  settings: KruccoSettings;
  onRateSrs: (
    cardId: string,
    rating: Rating
  ) => {
    nextProgress: CardProgress;
    intervalMinutes: number;
    prevProgress: CardProgress | undefined;
    wasNew: boolean;
    dateKey: string;
  };
  onUndoSrs: (snapshot: {
    cardId: string;
    prevProgress: CardProgress | undefined;
    wasNew: boolean;
    rating: Rating;
    dateKey: string;
  }) => void;
  onHideCard: (cardId: string) => void;
  onUnhideCard: (cardId: string) => void;
  onClose: () => void;
  onRestartSession: (nextSession: ActiveSessionConfig) => void;
}

const FONT_SIZE_CLASSES = {
  compact: {
    term: 'text-2xl sm:text-3xl',
    sentence: 'text-lg sm:text-2xl',
  },
  standard: {
    term: 'text-[1.75rem] sm:text-4xl',
    sentence: 'text-xl sm:text-2xl',
  },
  large: {
    term: 'text-3xl sm:text-[2.65rem]',
    sentence: 'text-2xl sm:text-3xl',
  },
};

export const FlashcardSession: React.FC<FlashcardSessionProps> = ({
  session,
  cardsById,
  progressMap,
  settings,
  onRateSrs,
  onUndoSrs,
  onHideCard,
  onUnhideCard,
  onClose,
  onRestartSession,
}) => {
  const [queue, setQueue] = useState<string[]>(session.cardIds);
  const [completedCount, setCompletedCount] = useState(0);
  const [totalInitial] = useState(session.cardIds.length);
  const [revealed, setRevealed] = useState(false);
  const [speakingTarget, setSpeakingTarget] = useState<'main' | 'usage' | null>(null);
  const [undoStack, setUndoStack] = useState<UndoSnapshot[]>([]);

  // Category test tracking
  const [testCorrectIds, setTestCorrectIds] = useState<string[]>([]);
  const [testMissedIds, setTestMissedIds] = useState<string[]>([]);
  // SRS session summary tracking
  const [sessionRatings, setSessionRatings] = useState<Record<Rating, number>>({
    again: 0,
    hard: 0,
    good: 0,
    easy: 0,
  });

  const isTestMode = session.mode === 'category-test';
  const currentCardId = queue[0];
  const currentCard = currentCardId ? cardsById.get(currentCardId) : undefined;
  const speechAvailable = isSpeechSupported();

  const currentProgress = useMemo(() => {
    if (!currentCardId) return null;
    return progressMap[currentCardId] || createInitialProgress(currentCardId, settings);
  }, [currentCardId, progressMap, settings]);

  const ratingPreviews = useMemo(() => {
    if (!currentProgress) return null;
    return previewRatings(currentProgress, settings, Date.now());
  }, [currentProgress, settings]);

  const handleSpeakMain = useCallback(() => {
    if (!currentCard) return;
    setSpeakingTarget('main');
    speakGerman(currentCard.german, settings.speechRate, () => setSpeakingTarget(null));
  }, [currentCard, settings.speechRate]);

  const handleSpeakUsage = useCallback(() => {
    if (!currentCard?.usageDe) return;
    setSpeakingTarget('usage');
    speakGerman(currentCard.usageDe, settings.speechRate, () => setSpeakingTarget(null));
  }, [currentCard, settings.speechRate]);

  useEffect(() => {
    return () => stopSpeech();
  }, [currentCardId]);

  useEffect(() => {
    if (revealed && settings.autoPlayAudio && currentCard) {
      handleSpeakMain();
    }
  }, [revealed, settings.autoPlayAudio, currentCard, handleSpeakMain]);

  const handleReveal = useCallback(() => {
    if (!revealed && currentCard) {
      setRevealed(true);
    }
  }, [revealed, currentCard]);

  const handleHideCurrent = useCallback(() => {
    if (!currentCardId) return;
    stopSpeech();
    setSpeakingTarget(null);
    onHideCard(currentCardId);
    setUndoStack((prev) => [
      ...prev.slice(-19),
      {
        kind: 'hide',
        cardId: currentCardId,
        prevQueue: queue,
        prevCompletedCount: completedCount,
        prevRevealed: revealed,
      },
    ]);
    setRevealed(false);
    setQueue((prev) => prev.filter((id) => id !== currentCardId));
  }, [currentCardId, onHideCard, queue, completedCount, revealed]);

  const handleSrsAnswer = useCallback(
    (rating: Rating) => {
      if (!currentCardId || !revealed) return;
      stopSpeech();
      setSpeakingTarget(null);

      const res = onRateSrs(currentCardId, rating);

      setUndoStack((prev) => [
        ...prev.slice(-19),
        {
          kind: 'rate',
          cardId: currentCardId,
          prevProgress: res.prevProgress,
          wasNew: res.wasNew,
          rating,
          dateKey: res.dateKey,
          prevQueue: queue,
          prevCompletedCount: completedCount,
        },
      ]);

      setSessionRatings((prev) => ({ ...prev, [rating]: prev[rating] + 1 }));
      setRevealed(false);

      const rest = queue.slice(1);
      const shouldRequeue =
        (res.nextProgress.state === 'learning' || res.nextProgress.state === 'relearning') &&
        res.intervalMinutes <= 20;

      if (shouldRequeue) {
        const insertAt = rating === 'again' ? Math.min(2, rest.length) : Math.min(4, rest.length);
        const nextQueue = [...rest];
        nextQueue.splice(insertAt, 0, currentCardId);
        setQueue(nextQueue);
      } else {
        setCompletedCount((c) => c + 1);
        setQueue(rest);
      }
    },
    [currentCardId, revealed, onRateSrs, queue, completedCount]
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    stopSpeech();
    setSpeakingTarget(null);

    const last = undoStack[undoStack.length - 1];
    if (last.kind === 'hide') {
      onUnhideCard(last.cardId);
      setUndoStack((prev) => prev.slice(0, -1));
      setQueue(last.prevQueue);
      setCompletedCount(last.prevCompletedCount);
      setRevealed(last.prevRevealed);
      return;
    }

    onUndoSrs({
      cardId: last.cardId,
      prevProgress: last.prevProgress,
      wasNew: last.wasNew,
      rating: last.rating,
      dateKey: last.dateKey,
    });

    setUndoStack((prev) => prev.slice(0, -1));
    setSessionRatings((prev) => ({
      ...prev,
      [last.rating]: Math.max(0, prev[last.rating] - 1),
    }));
    setQueue(last.prevQueue);
    setCompletedCount(last.prevCompletedCount);
    setRevealed(true);
  }, [undoStack, onUndoSrs, onUnhideCard]);

  const handleTestAnswer = useCallback(
    (correct: boolean) => {
      if (!currentCardId || !revealed) return;
      stopSpeech();
      setSpeakingTarget(null);

      if (correct) {
        setTestCorrectIds((prev) => [...prev, currentCardId]);
      } else {
        setTestMissedIds((prev) => [...prev, currentCardId]);
      }
      setCompletedCount((c) => c + 1);
      setRevealed(false);
      setQueue((prev) => prev.slice(1));
    },
    [currentCardId, revealed]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key.toLowerCase() === 'z' && (e.metaKey || e.ctrlKey || !revealed)) {
        if (undoStack.length > 0) {
          e.preventDefault();
          handleUndo();
          return;
        }
      }
      if (!currentCard) return;

      if (!revealed && (e.code === 'Space' || e.key === 'Enter')) {
        e.preventDefault();
        handleReveal();
        return;
      }

      if (revealed) {
        if (e.key.toLowerCase() === 'a') {
          e.preventDefault();
          handleSpeakMain();
          return;
        }
        if (isTestMode) {
          if (e.key === '1') {
            e.preventDefault();
            handleTestAnswer(false);
          } else if (e.key === '2' || e.code === 'Space') {
            e.preventDefault();
            handleTestAnswer(true);
          }
        } else {
          if (e.key === '1') {
            e.preventDefault();
            handleSrsAnswer('again');
          } else if (e.key === '2') {
            e.preventDefault();
            handleSrsAnswer('hard');
          } else if (e.key === '3' || e.code === 'Space') {
            e.preventDefault();
            handleSrsAnswer('good');
          } else if (e.key === '4') {
            e.preventDefault();
            handleSrsAnswer('easy');
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    currentCard,
    revealed,
    isTestMode,
    undoStack.length,
    handleReveal,
    handleSpeakMain,
    handleSrsAnswer,
    handleTestAnswer,
    handleUndo,
    onClose,
  ]);

  const progressPct =
    totalInitial > 0 ? Math.min(100, Math.round((completedCount / totalInitial) * 100)) : 100;

  // Session Complete Screen
  if (!currentCard) {
    const totalAnswered = isTestMode
      ? testCorrectIds.length + testMissedIds.length
      : sessionRatings.again + sessionRatings.hard + sessionRatings.good + sessionRatings.easy;
    const accuracy =
      isTestMode && totalAnswered > 0
        ? Math.round((testCorrectIds.length / totalAnswered) * 100)
        : null;

    return (
      <main className="min-h-[100svh] flex flex-col items-center justify-center px-5 py-10">
        <div className="w-full max-w-md rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-7 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
            <Check className="w-6 h-6" />
          </div>
          <h1 className="mt-4 font-display text-2xl font-bold text-[var(--text-primary)]">
            {isTestMode ? 'Test Complete' : 'Session Complete'}
          </h1>
          <p className="mt-1.5 text-sm text-[var(--text-muted)] tabular-nums">
            {isTestMode
              ? `${testCorrectIds.length} of ${totalAnswered} correct (${accuracy ?? 0}%)`
              : `${completedCount} cards completed · ${totalAnswered} reviews`}
          </p>

          {!isTestMode && (
            <div className="mt-6 grid grid-cols-4 gap-2 text-center">
              <div className="rounded-xl border px-2 py-2.5 rating-btn-again">
                <div className="font-display tabular-nums text-base font-bold">{sessionRatings.again}</div>
                <div className="text-[11px] font-medium">Again</div>
              </div>
              <div className="rounded-xl border px-2 py-2.5 rating-btn-hard">
                <div className="font-display tabular-nums text-base font-bold">{sessionRatings.hard}</div>
                <div className="text-[11px] font-medium">Hard</div>
              </div>
              <div className="rounded-xl border px-2 py-2.5 rating-btn-good">
                <div className="font-display tabular-nums text-base font-bold">{sessionRatings.good}</div>
                <div className="text-[11px] font-medium">Good</div>
              </div>
              <div className="rounded-xl border px-2 py-2.5 rating-btn-easy">
                <div className="font-display tabular-nums text-base font-bold">{sessionRatings.easy}</div>
                <div className="text-[11px] font-medium">Easy</div>
              </div>
            </div>
          )}

          {isTestMode && testMissedIds.length > 0 && (
            <div className="mt-6 text-left rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
              <p className="text-xs font-semibold text-[var(--text-muted)]">
                Missed ({testMissedIds.length})
              </p>
              <ul className="mt-2 divide-y divide-[var(--border-subtle)] max-h-48 overflow-y-auto">
                {testMissedIds.map((id) => {
                  const c = cardsById.get(id);
                  if (!c) return null;
                  return (
                    <li key={id} className="py-2 text-sm flex items-baseline justify-between gap-3">
                      <span className="text-[var(--text-muted)]">{c.english}</span>
                      <span className="font-semibold text-[var(--text-primary)] text-right">
                        {c.german}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <div className="mt-7 flex flex-col gap-2.5">
            {isTestMode && testMissedIds.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  onRestartSession({
                    mode: 'category-test',
                    title: `${session.title} — Retry`,
                    cardIds: testMissedIds,
                  })
                }
                className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] px-5 py-3 text-sm font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] min-h-[48px] cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Retry Missed ({testMissedIds.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className={`w-full rounded-2xl px-5 py-3 text-sm font-semibold min-h-[48px] cursor-pointer ${
                isTestMode && testMissedIds.length > 0
                  ? 'border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                  : 'bg-[var(--accent)] text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)]'
              }`}
            >
              Done
            </button>
          </div>
        </div>
      </main>
    );
  }

  const promptText = settings.direction === 'en-de' ? currentCard.english : currentCard.german;
  const answerText = settings.direction === 'en-de' ? currentCard.german : currentCard.english;
  const isSentenceCard = currentCard.kind === 'sentence' || promptText.length > 52 || answerText.length > 52;
  const textScale = isSentenceCard
    ? FONT_SIZE_CLASSES[settings.fontSize].sentence
    : FONT_SIZE_CLASSES[settings.fontSize].term;

  const disciplineDisplay = currentCard.discipline === 'Both' ? 'Body & Gym' : currentCard.discipline;

  const abbrParts: string[] = [];
  if (settings.showAbbreviations) {
    if (currentCard.abbrDe) abbrParts.push(`DE ${currentCard.abbrDe}`);
    if (currentCard.abbrEn && currentCard.abbrEn !== currentCard.abbrDe) {
      abbrParts.push(`EN ${currentCard.abbrEn}`);
    }
  }

  const hasUsage = settings.showExamples && Boolean(currentCard.usageDe);
  const explanationText =
    settings.showExamples ? currentCard.explanation || currentCard.notes || null : null;

  const srsButtons: Array<{
    rating: Rating;
    label: string;
    className: string;
  }> = [
    { rating: 'again', label: 'Again', className: 'rating-btn-again' },
    { rating: 'hard', label: 'Hard', className: 'rating-btn-hard' },
    { rating: 'good', label: 'Good', className: 'rating-btn-good' },
    { rating: 'easy', label: 'Easy', className: 'rating-btn-easy' },
  ];

  return (
    <div className="h-[100svh] flex flex-col bg-[var(--bg-canvas)] overflow-hidden">
      {/* Minimal Distraction-Free Top Bar */}
      <header className="mx-auto w-full max-w-2xl px-4 pt-3 pb-2 flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close session"
          className="flex h-11 w-11 items-center justify-center rounded-xl text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="text-center min-w-0 flex-1">
          <p className="text-xs font-medium text-[var(--text-muted)] truncate">
            {session.title}
          </p>
          {settings.showRemainingCount && (
            <p className="font-mono-num text-[11px] text-[var(--text-muted)]" data-testid="session-counter">
              {completedCount} done · {queue.length} left
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-0.5 shrink-0">
          {undoStack.length > 0 && (
            <button
              type="button"
              onClick={handleUndo}
              aria-label="Undo last action"
              title="Undo last action"
              className="flex h-11 w-11 items-center justify-center rounded-xl text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Undo2 className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={handleHideCurrent}
            aria-label="Hide this card"
            title="Hide this card from future study"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <EyeOff className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Style 3 Flashcard Container */}
      <main className="flex-1 min-h-0 mx-auto w-full max-w-2xl px-3.5 sm:px-5 pb-4 pt-1 flex flex-col">
        <div className="flex-1 min-h-0 flex flex-col rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
          {/* Thin Accent Top Progress Bar */}
          <div className="h-1.5 w-full bg-[var(--ring-track)] shrink-0">
            <div
              className="h-full bg-[var(--accent)] transition-all duration-300 ease-out"
              style={{ width: `${Math.max(4, progressPct)}%` }}
            />
          </div>

          {/* Scrollable Card Content — Prompt anchored at fixed top position so it NEVER shifts on reveal */}
          <div className="flex-1 min-h-0 overflow-y-auto px-5 pt-5 pb-6 sm:px-10 sm:pt-7 flex flex-col">
            {/* Quiet Unboxed Metadata Kicker (fixed height slot when enabled) */}
            {settings.showCategoryKicker && (
              <p
                className="text-center text-xs font-medium text-[var(--text-muted)] shrink-0"
                data-testid="card-kicker"
              >
                <span>{currentCard.categoryNameEn}</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>{disciplineDisplay}</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>L{currentCard.level}</span>
              </p>
            )}

            {/* Fixed-Position Prompt Block (identical coordinates before and after reveal) */}
            <div className="mt-8 sm:mt-11 flex items-start justify-between gap-4 shrink-0">
              <h2
                onClick={!revealed ? handleReveal : undefined}
                className={`font-display font-medium leading-snug tracking-tight transition-colors ${textScale} ${
                  revealed
                    ? 'text-[var(--text-secondary)]'
                    : 'text-[var(--text-primary)] cursor-pointer'
                }`}
                data-testid="card-prompt"
              >
                {promptText}
              </h2>

              {settings.direction === 'de-en' && speechAvailable && (
                <button
                  type="button"
                  onClick={handleSpeakMain}
                  aria-label="Listen to German pronunciation"
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer ${
                    speakingTarget === 'main'
                      ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                      : 'bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent-soft-hover)]'
                  }`}
                >
                  <Volume2 className="w-5 h-5" />
                </button>
              )}
            </div>

            {/* Lower Area: Tap-to-Reveal Zone (unrevealed) OR Answer + Context (revealed) */}
            {!revealed ? (
              <button
                type="button"
                onClick={handleReveal}
                aria-label="Reveal answer"
                className="mt-5 flex-1 w-full flex flex-col items-start justify-start pt-5 border-t border-transparent text-left cursor-pointer group"
              >
                <span className="text-xs text-[var(--text-muted)] opacity-75 group-hover:opacity-100 transition-opacity">
                  Tap to reveal {settings.direction === 'en-de' ? 'German' : 'English'}
                </span>
              </button>
            ) : (
              <div className="mt-5 pt-5 border-t border-[var(--border-subtle)]">
                {/* Answer + German Audio */}
                <div className="flex items-center justify-between gap-4">
                  <p
                    className={`font-display font-bold leading-snug tracking-tight text-[var(--text-primary)] ${textScale}`}
                    data-testid="card-answer"
                  >
                    {answerText}
                  </p>

                  {settings.direction === 'en-de' && speechAvailable && (
                    <button
                      type="button"
                      onClick={handleSpeakMain}
                      aria-label="Listen to German pronunciation"
                      title="Listen (A)"
                      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer ${
                        speakingTarget === 'main'
                          ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                          : 'bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent-soft-hover)]'
                      }`}
                    >
                      <Volume2 className="w-5 h-5" />
                    </button>
                  )}
                </div>

                {abbrParts.length > 0 && (
                  <p className="mt-2.5 font-mono-num text-xs text-[var(--text-muted)]">
                    {abbrParts.join(' · ')}
                  </p>
                )}

                {/* Quiet Usage Example & Gym Explanation (when available) */}
                {(hasUsage || explanationText) && (
                  <div
                    className="mt-5 pt-4 border-t border-[var(--border-subtle)] space-y-2.5"
                    data-testid="card-context"
                  >
                    {hasUsage && currentCard.usageDe && (
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[var(--text-primary)] leading-relaxed">
                            “{currentCard.usageDe}”
                          </p>
                          {currentCard.usageEn && (
                            <p className="mt-0.5 text-xs text-[var(--text-muted)] leading-relaxed">
                              {currentCard.usageEn}
                            </p>
                          )}
                        </div>
                        {speechAvailable && (
                          <button
                            type="button"
                            onClick={handleSpeakUsage}
                            aria-label="Listen to German example sentence"
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer ${
                              speakingTarget === 'usage'
                                ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                                : 'bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-[var(--accent)]'
                            }`}
                          >
                            <Volume2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    )}

                    {explanationText && (
                      <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                        {explanationText}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Pinned Thumb-Zone Footer Controls */}
          <div className="shrink-0 border-t border-[var(--border-subtle)]/70 bg-[var(--bg-surface)] px-4 sm:px-8 pt-3.5 pb-4 pb-safe">
            {!revealed ? (
              <button
                type="button"
                onClick={handleReveal}
                className="w-full min-h-[52px] rounded-2xl bg-[var(--accent)] px-6 py-3.5 text-base font-semibold text-[var(--accent-contrast)] transition-colors hover:bg-[var(--accent-hover)] active:scale-[0.99] cursor-pointer"
              >
                Show Answer
              </button>
            ) : isTestMode ? (
              <div className="grid grid-cols-2 gap-3" data-testid="test-rating-bar">
                <button
                  type="button"
                  onClick={() => handleTestAnswer(false)}
                  className="flex flex-col items-center justify-center rounded-2xl border px-4 py-3 min-h-[56px] transition-all active:scale-[0.98] cursor-pointer rating-btn-again"
                >
                  <span className="text-sm font-semibold">Missed</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleTestAnswer(true)}
                  className="flex flex-col items-center justify-center rounded-2xl border px-4 py-3 min-h-[56px] transition-all active:scale-[0.98] cursor-pointer rating-btn-good"
                >
                  <span className="text-sm font-semibold">Got it</span>
                </button>
              </div>
            ) : (
              <div
                className="grid grid-cols-4 gap-2 sm:gap-3"
                data-testid="srs-rating-bar"
              >
                {srsButtons.map((btn) => {
                  const preview = ratingPreviews?.[btn.rating];
                  return (
                    <button
                      key={btn.rating}
                      type="button"
                      onClick={() => handleSrsAnswer(btn.rating)}
                      className={`flex flex-col items-center justify-center rounded-2xl border px-1.5 py-2.5 sm:py-3 min-h-[58px] transition-all duration-150 active:scale-[0.97] cursor-pointer ${btn.className}`}
                    >
                      <span className="text-sm font-semibold leading-tight whitespace-nowrap">
                        {btn.label}
                      </span>
                      {settings.showButtonIntervals && preview && (
                        <span className="mt-1 font-mono-num text-[11px] sm:text-xs opacity-90 whitespace-nowrap">
                          ({preview.label})
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {revealed && !isTestMode && (
              <p className="mt-2.5 hidden sm:block text-center text-[11px] text-[var(--text-muted)]">
                Keys: 1 Again · 2 Hard · 3 Good · 4 Easy · A Listen
              </p>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
