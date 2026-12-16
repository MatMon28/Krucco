import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Clock,
  EyeOff,
  Gauge,
  Keyboard,
  MessageCircleQuestion,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Sparkles,
  StickyNote,
  Undo2,
  Volume2,
  X,
} from 'lucide-react';
import { CardEditorModal } from './CardEditorModal';
import type { CategoryOption } from './QuickAddWordModal';
import {
  CARD_DRAG_MAX_OFFSET,
  classifyCardSwipeAxis,
  computeCardDragTransform,
  resolveCardSwipeOutcome,
  resolveCardSwipePreview,
} from '../domain/gestures';
import type { CardSwipeAction } from '../domain/gestures';
import { formatSessionDuration } from '../domain/search';
import {
  countSessionQueueBuckets,
  createInitialProgress,
  formatIntervalMinutes,
  getLocalDateKey,
  isCardLeech,
  isCardStudied,
  previewRatings,
  resolveCardDirection,
} from '../domain/srs';
import { evaluateTypedAnswer } from '../domain/typeAnswer';
import { isSpeechSupported, speakGerman, stopSpeech } from '../domain/speech';
import { useSheetSwipeDismiss } from '../hooks/useSheetSwipeDismiss';
import { haptic } from '../utils/haptics';
import { playUiSound } from '../utils/sounds';
import { prefersReducedMotion } from '../utils/pagePosition';
import type {
  ActiveSessionConfig,
  Card,
  CardNotesMap,
  CardOverride,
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
      wasReview?: boolean;
      wasFirstCardToday?: boolean;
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
    }
  | {
      kind: 'bury';
      cardId: string;
      prevQueue: string[];
      prevCompletedCount: number;
      prevRevealed: boolean;
    }
  | {
      kind: 'test';
      cardId: string;
      correct: boolean;
      prevQueue: string[];
      prevCompletedCount: number;
    };

interface FlashcardSessionProps {
  session: ActiveSessionConfig;
  cardsById: Map<string, Card>;
  categories?: CategoryOption[];
  progressMap: Record<string, CardProgress>;
  cardNotes: CardNotesMap;
  gymQuestionIds: Set<string>;
  overriddenCardIds: Set<string>;
  settings: KruccoSettings;
  onRateSrs: (
    cardId: string,
    rating: Rating
  ) => {
    nextProgress: CardProgress;
    intervalMinutes: number;
    prevProgress: CardProgress | undefined;
    wasNew: boolean;
    wasReview?: boolean;
    wasFirstCardToday?: boolean;
    dateKey: string;
  };
  onUndoSrs: (snapshot: {
    cardId: string;
    prevProgress: CardProgress | undefined;
    wasNew: boolean;
    wasReview?: boolean;
    wasFirstCardToday?: boolean;
    rating: Rating;
    dateKey: string;
  }) => void;
  onHideCard: (cardId: string) => void;
  onUnhideCard: (cardId: string) => void;
  onBuryCard: (cardId: string) => void;
  onUnburyCard: (cardId: string) => void;
  onSaveCardNote: (cardId: string, note: string) => void;
  onToggleGymQuestion: (cardId: string) => void;
  onSaveCardOverride: (cardId: string, override: CardOverride) => void;
  onResetCardOverride: (cardId: string) => void;
  onResetCard: (cardId: string) => void;
  onToggleTypeAnswer?: () => void;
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
  categories,
  progressMap,
  cardNotes,
  gymQuestionIds,
  overriddenCardIds,
  settings,
  onRateSrs,
  onUndoSrs,
  onHideCard,
  onUnhideCard,
  onBuryCard,
  onUnburyCard,
  onSaveCardNote,
  onToggleGymQuestion,
  onSaveCardOverride,
  onResetCardOverride,
  onResetCard,
  onToggleTypeAnswer,
  onClose,
  onRestartSession,
}) => {
  const [queue, setQueue] = useState<string[]>(session.cardIds);
  const [completedCount, setCompletedCount] = useState(0);
  const [totalInitial] = useState(session.cardIds.length);
  const [revealed, setRevealed] = useState(false);
  const [typedAnswer, setTypedAnswer] = useState('');
  const typeInputRef = useRef<HTMLInputElement>(null);
  const [speakingTarget, setSpeakingTarget] = useState<'main' | 'usage' | null>(null);
  const [undoStack, setUndoStack] = useState<UndoSnapshot[]>([]);

  // Card Options & Card Editor state
  const [showOptions, setShowOptions] = useState(false);
  const [showEditor, setShowEditor] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [confirmCardReset, setConfirmCardReset] = useState(false);

  // Kohei-inspired transient thumb-zone Undo notice (for swipe-rates, bury, hide)
  const [undoToastLabel, setUndoToastLabel] = useState<string | null>(null);
  const undoToastTimerRef = useRef<number | null>(null);

  // Post-reveal horizontal card swipe state & animation refs
  const [cardDragX, setCardDragX] = useState(0);
  const [cardDragging, setCardDragging] = useState(false);
  const [swipeExitAction, setSwipeExitAction] = useState<CardSwipeAction | null>(null);
  const [cardEnterTick, setCardEnterTick] = useState(0);
  const cardSurfaceRef = useRef<HTMLDivElement>(null);
  const cardScrollRef = useRef<HTMLDivElement>(null);
  const swipeExitActionRef = useRef<CardSwipeAction | null>(null);
  const swipeExitTimerRef = useRef<number | null>(null);
  const springBackTimerRef = useRef<number | null>(null);
  const dragRafRef = useRef<number | null>(null);
  const pendingDragXRef = useRef<number | null>(null);
  const lastAnswerTapRef = useRef<number>(0);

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
  const sessionStartedAtRef = useRef<number>(Date.now());
  const [sessionFinishedAt, setSessionFinishedAt] = useState<number | null>(null);

  const todayKey = useMemo(() => getLocalDateKey(), []);
  const isTestMode = session.mode === 'category-test';
  const currentCardId = queue[0];
  const currentCard = currentCardId ? cardsById.get(currentCardId) : undefined;
  const speechAvailable = useMemo(() => isSpeechSupported(), []);
  const currentDirection = useMemo(
    () => (currentCard ? resolveCardDirection(currentCard.id, settings.direction, todayKey) : 'en-de'),
    [currentCard, settings.direction, todayKey]
  );

  const rawProgress = currentCardId ? progressMap[currentCardId] : undefined;
  const currentProgress = useMemo(() => {
    if (!currentCardId) return null;
    return rawProgress || createInitialProgress(currentCardId, settings);
  }, [currentCardId, rawProgress, settings]);

  const currentPersonalNote = currentCardId ? cardNotes[currentCardId] || '' : '';
  const currentIsGymQuestion = currentCardId ? gymQuestionIds.has(currentCardId) : false;
  const currentHasOverride = currentCardId ? overriddenCardIds.has(currentCardId) : false;
  const currentIsLeech = isCardLeech(rawProgress);
  const currentIsStudied = isCardStudied(rawProgress);

  const ratingPreviews = useMemo(() => {
    if (!currentProgress) return null;
    return previewRatings(currentProgress, settings, Date.now());
  }, [currentProgress, settings]);

  const queueBuckets = useMemo(
    () => countSessionQueueBuckets(queue, progressMap),
    [queue, progressMap]
  );

  const handleInsertUmlaut = useCallback((char: string) => {
    haptic('light');
    const input = typeInputRef.current;
    if (!input) {
      setTypedAnswer((prev) => prev + char);
      return;
    }
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? input.value.length;
    const next = `${input.value.slice(0, start)}${char}${input.value.slice(end)}`;
    setTypedAnswer(next);
    window.requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(start + char.length, start + char.length);
    });
  }, []);

  const handleOpenOptions = useCallback(() => {
    setNoteDraft(currentPersonalNote);
    setConfirmCardReset(false);
    setShowOptions(true);
  }, [currentPersonalNote]);

  const showUndoToast = useCallback((label: string) => {
    if (undoToastTimerRef.current !== null) {
      window.clearTimeout(undoToastTimerRef.current);
    }
    setUndoToastLabel(label);
    undoToastTimerRef.current = window.setTimeout(() => {
      setUndoToastLabel(null);
      undoToastTimerRef.current = null;
    }, 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (undoToastTimerRef.current !== null) {
        window.clearTimeout(undoToastTimerRef.current);
      }
    };
  }, []);

  const handleCloseOptions = useCallback(() => {
    setShowOptions(false);
    setConfirmCardReset(false);
  }, []);

  const optionsSheetSwipe = useSheetSwipeDismiss({
    onClose: handleCloseOptions,
    enabled: showOptions && !showEditor,
  });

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
    setTypedAnswer('');
    return () => stopSpeech();
  }, [currentCardId]);

  useEffect(() => {
    if (!currentCard && completedCount > 0) {
      haptic('success');
      playUiSound('complete');
      setSessionFinishedAt((prev) => prev ?? Date.now());
    }
  }, [currentCard, completedCount]);

  useEffect(() => {
    if (!settings.autoPlayAudio || !currentCard) return;
    if (currentDirection === 'de-en' && !revealed) {
      handleSpeakMain();
    } else if (currentDirection === 'en-de' && revealed) {
      handleSpeakMain();
    }
  }, [revealed, settings.autoPlayAudio, currentCard, currentDirection, handleSpeakMain]);

  const handleReveal = useCallback(() => {
    if (!revealed && currentCard) {
      haptic('light');
      playUiSound('reveal');
      setRevealed(true);
    }
  }, [revealed, currentCard]);

  const handleHideCurrent = useCallback(() => {
    if (!currentCardId) return;
    stopSpeech();
    haptic('light');
    setSpeakingTarget(null);
    setShowOptions(false);
    setConfirmCardReset(false);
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
    showUndoToast('Card hidden');
  }, [currentCardId, onHideCard, queue, completedCount, revealed, showUndoToast]);

  const handleBuryCurrent = useCallback(() => {
    if (!currentCardId) return;
    stopSpeech();
    haptic('light');
    setSpeakingTarget(null);
    setShowOptions(false);
    setConfirmCardReset(false);
    onBuryCard(currentCardId);
    setUndoStack((prev) => [
      ...prev.slice(-19),
      {
        kind: 'bury',
        cardId: currentCardId,
        prevQueue: queue,
        prevCompletedCount: completedCount,
        prevRevealed: revealed,
      },
    ]);
    setRevealed(false);
    setQueue((prev) => prev.filter((id) => id !== currentCardId));
    showUndoToast('Buried until tomorrow');
  }, [currentCardId, onBuryCard, queue, completedCount, revealed, showUndoToast]);

  const handleSaveNote = useCallback(() => {
    if (!currentCardId) return;
    onSaveCardNote(currentCardId, noteDraft.trim());
    setShowOptions(false);
  }, [currentCardId, noteDraft, onSaveCardNote]);

  const handleConfirmResetCard = useCallback(() => {
    if (!currentCardId) return;
    onResetCard(currentCardId);
    setConfirmCardReset(false);
    setShowOptions(false);
  }, [currentCardId, onResetCard]);

  const clearSwipeTimers = useCallback(() => {
    if (swipeExitTimerRef.current !== null) {
      window.clearTimeout(swipeExitTimerRef.current);
      swipeExitTimerRef.current = null;
    }
    if (springBackTimerRef.current !== null) {
      window.clearTimeout(springBackTimerRef.current);
      springBackTimerRef.current = null;
    }
    if (dragRafRef.current !== null) {
      window.cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = null;
    }
    pendingDragXRef.current = null;
  }, []);

  const resetCardSurfaceTransform = useCallback(() => {
    clearSwipeTimers();
    const el = cardSurfaceRef.current;
    if (el) {
      el.style.transition = 'none';
      el.style.transform = '';
      el.style.opacity = '';
      el.style.willChange = '';
    }
    swipeExitActionRef.current = null;
    setSwipeExitAction(null);
    setCardDragging(false);
    setCardDragX(0);
  }, [clearSwipeTimers]);

  useEffect(() => {
    return () => {
      clearSwipeTimers();
    };
  }, [clearSwipeTimers]);

  // Crisp subtle entrance animation when advancing to the next card after a swipe (never on reveal)
  useEffect(() => {
    if (cardEnterTick === 0 || prefersReducedMotion()) return;
    const el = cardSurfaceRef.current;
    if (!el || typeof el.animate !== 'function') return;
    el.animate(
      [
        { opacity: 0.45, transform: 'translate3d(0, 10px, 0) scale(0.965)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
      ],
      {
        duration: 190,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      }
    );
  }, [cardEnterTick]);

  const handleSrsAnswer = useCallback(
    (rating: Rating, viaSwipe = false) => {
      if (!currentCardId || !revealed) return;
      if (!viaSwipe && swipeExitActionRef.current !== null) return;
      stopSpeech();
      haptic(rating === 'again' ? 'warning' : 'medium');
      playUiSound(rating);
      if (!viaSwipe) {
        setCardEnterTick((t) => t + 1);
      }
      setSpeakingTarget(null);
      resetCardSurfaceTransform();

      const res = onRateSrs(currentCardId, rating);

      setUndoStack((prev) => [
        ...prev.slice(-19),
        {
          kind: 'rate',
          cardId: currentCardId,
          prevProgress: res.prevProgress,
          wasNew: res.wasNew,
          wasReview: res.wasReview,
          wasFirstCardToday: res.wasFirstCardToday,
          rating,
          dateKey: res.dateKey,
          prevQueue: queue,
          prevCompletedCount: completedCount,
        },
      ]);

      setSessionRatings((prev) => ({ ...prev, [rating]: prev[rating] + 1 }));
      setRevealed(false);
      setTypedAnswer('');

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

      if (viaSwipe) {
        const labelMap: Record<Rating, string> = {
          again: 'Rated Again',
          hard: 'Rated Hard',
          good: 'Rated Good',
          easy: 'Rated Easy',
        };
        showUndoToast(labelMap[rating]);
      }
    },
    [currentCardId, revealed, onRateSrs, queue, completedCount, showUndoToast, resetCardSurfaceTransform]
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    stopSpeech();
    haptic('warning');
    setSpeakingTarget(null);
    resetCardSurfaceTransform();
    setUndoToastLabel(null);
    if (undoToastTimerRef.current !== null) {
      window.clearTimeout(undoToastTimerRef.current);
      undoToastTimerRef.current = null;
    }

    const last = undoStack[undoStack.length - 1];
    if (last.kind === 'hide') {
      onUnhideCard(last.cardId);
      setUndoStack((prev) => prev.slice(0, -1));
      setQueue(last.prevQueue);
      setCompletedCount(last.prevCompletedCount);
      setRevealed(last.prevRevealed);
      return;
    }

    if (last.kind === 'bury') {
      onUnburyCard(last.cardId);
      setUndoStack((prev) => prev.slice(0, -1));
      setQueue(last.prevQueue);
      setCompletedCount(last.prevCompletedCount);
      setRevealed(last.prevRevealed);
      return;
    }

    if (last.kind === 'test') {
      if (last.correct) {
        setTestCorrectIds((prev) => prev.slice(0, -1));
      } else {
        setTestMissedIds((prev) => prev.slice(0, -1));
      }
      setUndoStack((prev) => prev.slice(0, -1));
      setQueue(last.prevQueue);
      setCompletedCount(last.prevCompletedCount);
      setRevealed(true);
      return;
    }

    onUndoSrs({
      cardId: last.cardId,
      prevProgress: last.prevProgress,
      wasNew: last.wasNew,
      wasReview: last.wasReview,
      wasFirstCardToday: last.wasFirstCardToday,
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
  }, [undoStack, onUndoSrs, onUnhideCard, onUnburyCard, resetCardSurfaceTransform]);

  const handleTestAnswer = useCallback(
    (correct: boolean, viaSwipe = false) => {
      if (!currentCardId || !revealed) return;
      if (!viaSwipe && swipeExitActionRef.current !== null) return;
      stopSpeech();
      haptic(correct ? 'medium' : 'warning');
      playUiSound(correct ? 'good' : 'again');
      if (!viaSwipe) {
        setCardEnterTick((t) => t + 1);
      }
      setSpeakingTarget(null);
      resetCardSurfaceTransform();

      setUndoStack((prev) => [
        ...prev.slice(-19),
        {
          kind: 'test',
          cardId: currentCardId,
          correct,
          prevQueue: queue,
          prevCompletedCount: completedCount,
        },
      ]);

      if (correct) {
        setTestCorrectIds((prev) => [...prev, currentCardId]);
      } else {
        setTestMissedIds((prev) => [...prev, currentCardId]);
      }
      setCompletedCount((c) => c + 1);
      setRevealed(false);
      setTypedAnswer('');
      setQueue((prev) => prev.slice(1));

      if (viaSwipe) {
        showUndoToast(correct ? 'Marked Got it' : 'Marked Missed');
      }
    },
    [currentCardId, revealed, queue, completedCount, showUndoToast, resetCardSurfaceTransform]
  );

  const commitSwipeAction = useCallback(
    (action: CardSwipeAction) => {
      setCardEnterTick((t) => t + 1);
      if (action === 'again') handleSrsAnswer('again', true);
      else if (action === 'hard') handleSrsAnswer('hard', true);
      else if (action === 'good') handleSrsAnswer('good', true);
      else if (action === 'easy') handleSrsAnswer('easy', true);
      else if (action === 'got-it') handleTestAnswer(true, true);
      else if (action === 'missed') handleTestAnswer(false, true);
    },
    [handleSrsAnswer, handleTestAnswer]
  );

  const triggerSwipeExit = useCallback(
    (action: CardSwipeAction, direction: -1 | 1, width: number) => {
      if (swipeExitActionRef.current !== null) return;
      clearSwipeTimers();
      swipeExitActionRef.current = action;
      setSwipeExitAction(action);
      setCardDragging(false);

      const el = cardSurfaceRef.current;
      if (!el || prefersReducedMotion()) {
        resetCardSurfaceTransform();
        commitSwipeAction(action);
        return;
      }

      const flyOutX = Math.round(direction * (Math.max(width, 320) + 120));
      el.style.willChange = 'transform, opacity';
      el.style.transition =
        'transform 190ms cubic-bezier(0.22, 1, 0.36, 1), opacity 170ms ease-out';
      el.style.transform = `translate3d(${flyOutX}px, 28px, 0) rotate(${direction * 16}deg)`;
      el.style.opacity = '0';

      swipeExitTimerRef.current = window.setTimeout(() => {
        swipeExitTimerRef.current = null;
        resetCardSurfaceTransform();
        commitSwipeAction(action);
      }, 185);
    },
    [clearSwipeTimers, resetCardSurfaceTransform, commitSwipeAction]
  );

  const gestureContextRef = useRef({
    enableSwipeGestures: settings.enableSwipeGestures,
    revealed,
    isTestMode,
    showOptions,
    showEditor,
    handleReveal,
    triggerSwipeExit,
  });
  gestureContextRef.current = {
    enableSwipeGestures: settings.enableSwipeGestures,
    revealed,
    isTestMode,
    showOptions,
    showEditor,
    handleReveal,
    triggerSwipeExit,
  };

  const hasActiveCard = Boolean(currentCard);

  // Native non-passive touch + pointer gesture engine for smooth mobile 60fps card swipes.
  // Touchcancel / pointercancel / blur ALWAYS spring back cleanly and NEVER commit a rating.
  useEffect(() => {
    const surface = cardSurfaceRef.current;
    if (!hasActiveCard || !surface) return;

    type GestureSource = 'touch' | 'pointer';
    interface ActiveCardGesture {
      source: GestureSource;
      id: number;
      startX: number;
      startY: number;
      startTime: number;
      lastX: number;
      lastY: number;
      lastTime: number;
      velocityX: number;
      width: number;
      lockedAxis: 'none' | 'horizontal' | 'vertical';
      lastDetentKey: string;
    }

    let active: ActiveCardGesture | null = null;
    let blockClick = false;
    let lastTouchStartAt = 0;

    const flushDragPreview = (dx: number) => {
      pendingDragXRef.current = null;
      if (dragRafRef.current !== null) {
        window.cancelAnimationFrame(dragRafRef.current);
        dragRafRef.current = null;
      }
      setCardDragX(dx);
    };

    const scheduleDragPreview = (dx: number) => {
      pendingDragXRef.current = dx;
      if (dragRafRef.current !== null) return;
      dragRafRef.current = window.requestAnimationFrame(() => {
        dragRafRef.current = null;
        if (pendingDragXRef.current !== null) {
          const next = pendingDragXRef.current;
          pendingDragXRef.current = null;
          setCardDragX(next);
        }
      });
    };

    const applyCardDragVisual = (dx: number) => {
      if (prefersReducedMotion()) return;
      const { x, y, rotateDeg } = computeCardDragTransform(dx);
      surface.style.transition = 'none';
      surface.style.willChange = 'transform, opacity';
      surface.style.transform = `translate3d(${x}px, ${y}px, 0) rotate(${rotateDeg}deg)`;
      surface.style.opacity = '1';
    };

    const springBackVisual = () => {
      if (springBackTimerRef.current !== null) {
        window.clearTimeout(springBackTimerRef.current);
        springBackTimerRef.current = null;
      }
      flushDragPreview(0);
      setCardDragging(false);

      if (prefersReducedMotion()) {
        surface.style.transition = 'none';
        surface.style.transform = '';
        surface.style.opacity = '';
        surface.style.willChange = '';
        return;
      }

      surface.style.transition =
        'transform 240ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease-out';
      surface.style.transform = 'translate3d(0, 0, 0) rotate(0deg)';
      surface.style.opacity = '1';

      springBackTimerRef.current = window.setTimeout(() => {
        springBackTimerRef.current = null;
        if (!active && swipeExitActionRef.current === null) {
          surface.style.transition = '';
          surface.style.transform = '';
          surface.style.opacity = '';
          surface.style.willChange = '';
        }
      }, 250);
    };

    const releasePointerIfCaptured = (source: GestureSource, id: number) => {
      if (source !== 'pointer') return;
      try {
        if (surface.hasPointerCapture(id)) {
          surface.releasePointerCapture(id);
        }
      } catch {
        // Ignore if unsupported
      }
    };

    const cancelActiveGesture = () => {
      const g = active;
      if (!g) return;
      active = null;
      releasePointerIfCaptured(g.source, g.id);
      if (g.lockedAxis === 'horizontal') {
        springBackVisual();
      } else {
        setCardDragging(false);
        flushDragPreview(0);
      }
    };

    const startGesture = (
      source: GestureSource,
      id: number,
      clientX: number,
      clientY: number,
      timeStamp: number,
      target: EventTarget | null
    ) => {
      const ctx = gestureContextRef.current;
      if (
        !ctx.enableSwipeGestures ||
        ctx.showOptions ||
        ctx.showEditor ||
        swipeExitActionRef.current !== null
      ) {
        return;
      }
      if (
        target instanceof Element &&
        target.closest('button:not([data-allow-card-gesture="true"]), input, textarea, select, a')
      ) {
        return;
      }
      const viewportWidth = window.innerWidth || 390;
      if (clientX <= 20 || clientX >= viewportWidth - 20) {
        return;
      }

      if (springBackTimerRef.current !== null) {
        window.clearTimeout(springBackTimerRef.current);
        springBackTimerRef.current = null;
      }

      blockClick = false;
      const width = surface.clientWidth || window.innerWidth || 390;
      active = {
        source,
        id,
        startX: clientX,
        startY: clientY,
        startTime: timeStamp,
        lastX: clientX,
        lastY: clientY,
        lastTime: timeStamp,
        velocityX: 0,
        width,
        lockedAxis: 'none',
        lastDetentKey: 'idle',
      };
    };

    const moveGesture = (
      source: GestureSource,
      id: number,
      clientX: number,
      clientY: number,
      timeStamp: number,
      preventDefault: () => void
    ) => {
      const g = active;
      if (!g || g.source !== source || g.id !== id) return;
      const ctx = gestureContextRef.current;

      const dx = clientX - g.startX;
      const dy = clientY - g.startY;
      const scrollEl = cardScrollRef.current;
      const canScrollVertically = scrollEl
        ? scrollEl.scrollHeight > scrollEl.clientHeight + 4
        : false;

      if (g.lockedAxis === 'none') {
        if (!ctx.revealed) {
          if (dy < -42 && Math.abs(dy) > Math.abs(dx) * 1.2) {
            if (!canScrollVertically) preventDefault();
            active = null;
            blockClick = true;
            ctx.handleReveal();
          }
          return;
        }

        const axis = classifyCardSwipeAxis({ dx, dy, canScrollVertically });
        if (axis === 'vertical') {
          g.lockedAxis = 'vertical';
          active = null;
          return;
        }
        if (axis !== 'horizontal') {
          return;
        }

        g.lockedAxis = 'horizontal';
        blockClick = true;
        preventDefault();
        setCardDragging(true);
        if (source === 'pointer') {
          try {
            surface.setPointerCapture(id);
          } catch {
            // Ignore if unsupported
          }
        }
      }

      if (g.lockedAxis !== 'horizontal') return;
      preventDefault();

      const dt = timeStamp - g.lastTime;
      if (dt > 0) {
        g.velocityX = (clientX - g.lastX) / dt;
      }
      g.lastX = clientX;
      g.lastY = clientY;
      g.lastTime = timeStamp;

      const clamped = Math.max(-CARD_DRAG_MAX_OFFSET, Math.min(CARD_DRAG_MAX_OFFSET, dx));
      applyCardDragVisual(clamped);

      const preview = resolveCardSwipePreview({
        dx: clamped,
        width: g.width,
        isTestMode: ctx.isTestMode,
      });
      const detentKey = preview.committed
        ? `${preview.action ?? 'none'}-${preview.tier}`
        : preview.action ?? 'uncommitted';
      if (detentKey !== g.lastDetentKey) {
        if (preview.committed) {
          haptic('light');
        }
        g.lastDetentKey = detentKey;
        flushDragPreview(clamped);
      } else {
        scheduleDragPreview(clamped);
      }
    };

    const endGesture = (
      source: GestureSource,
      id: number,
      clientX: number,
      timeStamp: number
    ) => {
      const g = active;
      if (!g || g.source !== source || g.id !== id) return;
      active = null;
      releasePointerIfCaptured(source, id);

      const ctx = gestureContextRef.current;
      if (g.lockedAxis !== 'horizontal' || !ctx.revealed) {
        setCardDragging(false);
        flushDragPreview(0);
        return;
      }

      // Guard against mobile browser lift glitches reporting clientX === 0
      const effectiveEndX = clientX === 0 && Math.abs(g.lastX) > 20 ? g.lastX : clientX;
      const dx = effectiveEndX - g.startX;
      const elapsed = Math.max(1, timeStamp - g.startTime);
      const velocity = timeStamp - g.lastTime < 120 ? g.velocityX : 0;

      const action = resolveCardSwipeOutcome({
        dx,
        width: g.width,
        elapsedMs: elapsed,
        instantVelocityPxPerMs: velocity,
        isTestMode: ctx.isTestMode,
        cancelled: false,
      });

      if (!action) {
        springBackVisual();
        return;
      }

      ctx.triggerSwipeExit(action, dx > 0 ? 1 : -1, g.width);
    };

    // Native Touch Events (primary path on iOS Safari & Android Chrome)
    const onTouchStart = (event: TouchEvent) => {
      lastTouchStartAt = performance.now();
      if (event.touches.length !== 1) {
        cancelActiveGesture();
        return;
      }
      const touch = event.touches[0];
      startGesture('touch', touch.identifier, touch.clientX, touch.clientY, event.timeStamp, event.target);
    };

    const onTouchMove = (event: TouchEvent) => {
      if (!active || active.source !== 'touch') return;
      if (event.touches.length !== 1) {
        cancelActiveGesture();
        return;
      }
      let matched: Touch | null = null;
      for (let i = 0; i < event.touches.length; i += 1) {
        if (event.touches[i].identifier === active.id) {
          matched = event.touches[i];
          break;
        }
      }
      if (!matched) return;
      moveGesture('touch', matched.identifier, matched.clientX, matched.clientY, event.timeStamp, () => {
        if (event.cancelable) event.preventDefault();
      });
    };

    const onTouchEnd = (event: TouchEvent) => {
      if (!active || active.source !== 'touch') return;
      let matched: Touch | null = null;
      for (let i = 0; i < event.changedTouches.length; i += 1) {
        if (event.changedTouches[i].identifier === active.id) {
          matched = event.changedTouches[i];
          break;
        }
      }
      if (!matched) return;
      endGesture('touch', matched.identifier, matched.clientX, event.timeStamp);
    };

    const onTouchCancel = () => {
      if (active?.source === 'touch') {
        cancelActiveGesture();
      }
    };

    // Pointer Events (desktop mouse/pen & synthetic pointer interactions)
    const onPointerDown = (event: PointerEvent) => {
      if (!event.isPrimary || event.button !== 0) return;
      // Avoid double-handling when native Touch Events already own the gesture
      if (event.pointerType === 'touch' && (active?.source === 'touch' || performance.now() - lastTouchStartAt < 600)) {
        return;
      }
      startGesture('pointer', event.pointerId, event.clientX, event.clientY, event.timeStamp, event.target);
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!active || active.source !== 'pointer' || active.id !== event.pointerId) return;
      moveGesture('pointer', event.pointerId, event.clientX, event.clientY, event.timeStamp, () => {
        if (event.cancelable) event.preventDefault();
      });
    };

    const onPointerUp = (event: PointerEvent) => {
      if (!active || active.source !== 'pointer' || active.id !== event.pointerId) return;
      endGesture('pointer', event.pointerId, event.clientX, event.timeStamp);
    };

    const onPointerCancel = (event: PointerEvent) => {
      if (event.type === 'lostpointercapture' && event.target !== surface) return;
      if (active?.source === 'pointer' && active.id === event.pointerId) {
        cancelActiveGesture();
      }
    };

    const onClickCapture = (event: MouseEvent) => {
      if (blockClick && event.detail !== 0) {
        event.preventDefault();
        event.stopPropagation();
      }
      blockClick = false;
    };

    surface.addEventListener('touchstart', onTouchStart, { passive: true });
    surface.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchCancel, { passive: true });
    surface.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    surface.addEventListener('lostpointercapture', onPointerCancel);
    window.addEventListener('blur', cancelActiveGesture);
    surface.addEventListener('click', onClickCapture, true);

    return () => {
      surface.removeEventListener('touchstart', onTouchStart);
      surface.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchCancel);
      surface.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      surface.removeEventListener('lostpointercapture', onPointerCancel);
      window.removeEventListener('blur', cancelActiveGesture);
      surface.removeEventListener('click', onClickCapture, true);
    };
  }, [hasActiveCard]);

  const handleAnswerTap = useCallback(() => {
    if (!speechAvailable) return;
    const now = Date.now();
    if (now - lastAnswerTapRef.current < 320) {
      lastAnswerTapRef.current = 0;
      haptic('light');
      handleSpeakMain();
    } else {
      lastAnswerTapRef.current = now;
    }
  }, [speechAvailable, handleSpeakMain]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showEditor) return;
      if (showOptions) {
        if (e.key === 'Escape') {
          e.preventDefault();
          handleCloseOptions();
        }
        return;
      }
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
    showEditor,
    showOptions,
    handleCloseOptions,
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

    const elapsedLabel = formatSessionDuration(
      (sessionFinishedAt ?? Date.now()) - sessionStartedAtRef.current
    );

    return (
      <main className="min-h-[100svh] flex flex-col items-center justify-center px-5 py-10">
        <div className="w-full max-w-md rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-7 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
            <Check className="w-6 h-6" />
          </div>
          <h1 className="mt-4 font-display text-2xl font-bold text-[var(--text-primary)]">
            {isTestMode ? 'Test Complete' : 'Session Complete'}
          </h1>
          <p className="mt-1.5 text-sm text-[var(--text-muted)] tabular-nums" data-testid="session-complete-summary">
            {isTestMode
              ? `${testCorrectIds.length} of ${totalAnswered} correct (${accuracy ?? 0}%) · ${elapsedLabel}`
              : `${completedCount} ${completedCount === 1 ? 'card' : 'cards'} · ${totalAnswered} ${totalAnswered === 1 ? 'review' : 'reviews'} · ${elapsedLabel}`}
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

  const resolvedDirection = currentDirection;
  const promptText = resolvedDirection === 'en-de' ? currentCard.english : currentCard.german;
  const answerText = resolvedDirection === 'en-de' ? currentCard.german : currentCard.english;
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
  const hasPersonalNote = currentPersonalNote.trim().length > 0;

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

  const cardIntervalLabel =
    currentProgress && currentProgress.intervalDays > 0
      ? formatIntervalMinutes(currentProgress.intervalDays * 1440)
      : '—';

  const typedResult =
    settings.typeAnswerMode && revealed && typedAnswer.trim().length > 0
      ? evaluateTypedAnswer(typedAnswer, answerText, resolvedDirection === 'en-de')
      : null;

  return (
    <div className="h-[100dvh] flex flex-col bg-[var(--bg-canvas)] overflow-hidden">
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
            isTestMode ? (
              <p className="font-mono-num text-[11px] text-[var(--text-muted)]" data-testid="session-counter">
                {completedCount} done · {queue.length} left
              </p>
            ) : (
              <p
                className="font-mono-num text-[11px] font-semibold flex items-center justify-center gap-2"
                data-testid="session-counter"
                aria-label={`${queueBuckets.newCount} new, ${queueBuckets.learningCount} learning, ${queueBuckets.reviewCount} due`}
                title="New · Learning · Due"
              >
                <span
                  className={`anki-count-new ${
                    queueBuckets.activeBucket === 'new' ? 'underline underline-offset-2' : 'opacity-80'
                  }`}
                >
                  {queueBuckets.newCount}
                </span>
                <span className="text-[var(--border-strong)]" aria-hidden="true">·</span>
                <span
                  className={`anki-count-learn ${
                    queueBuckets.activeBucket === 'learning' ? 'underline underline-offset-2' : 'opacity-80'
                  }`}
                >
                  {queueBuckets.learningCount}
                </span>
                <span className="text-[var(--border-strong)]" aria-hidden="true">·</span>
                <span
                  className={`anki-count-due ${
                    queueBuckets.activeBucket === 'review' ? 'underline underline-offset-2' : 'opacity-80'
                  }`}
                >
                  {queueBuckets.reviewCount}
                </span>
              </p>
            )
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
          {onToggleTypeAnswer && (
            <button
              type="button"
              onClick={() => {
                haptic('light');
                onToggleTypeAnswer();
              }}
              aria-pressed={settings.typeAnswerMode}
              aria-label={
                settings.typeAnswerMode
                  ? 'Turn off Type in the answer mode'
                  : 'Turn on Type in the answer mode'
              }
              title={
                settings.typeAnswerMode
                  ? 'Type-in-answer ON (tap to disable)'
                  : 'Type in the answer (spelling check)'
              }
              data-testid="type-answer-toggle"
              className={`flex h-11 w-11 items-center justify-center rounded-xl transition-colors cursor-pointer ${
                settings.typeAnswerMode
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent-soft-hover)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Keyboard className="w-5 h-5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              haptic('light');
              onToggleGymQuestion(currentCard.id);
            }}
            aria-pressed={currentIsGymQuestion}
            aria-label={
              currentIsGymQuestion
                ? 'Remove from Ask in the gym folder'
                : 'Add to Ask in the gym folder'
            }
            title={
              currentIsGymQuestion
                ? 'In "Ask in the gym" folder (tap to remove)'
                : 'Add to "Ask in the gym" folder'
            }
            data-testid="gym-folder-btn"
            className={`flex h-11 w-11 items-center justify-center rounded-xl transition-colors cursor-pointer ${
              currentIsGymQuestion
                ? 'bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent-soft-hover)]'
                : 'text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
            }`}
          >
            <MessageCircleQuestion className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={handleOpenOptions}
            aria-label="Card options"
            title="Card options (Edit, Bury, Hide, Note, Info)"
            data-testid="card-options-btn"
            className="relative flex h-11 w-11 items-center justify-center rounded-xl text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <MoreHorizontal className="w-5 h-5" />
            {(hasPersonalNote || currentIsLeech || currentHasOverride) && (
              <span
                aria-hidden="true"
                className="absolute top-2.5 right-2.5 h-1.5 w-1.5 rounded-full bg-[var(--accent)]"
              />
            )}
          </button>
        </div>
      </header>

      {/* Main Style 3 Flashcard Container */}
      <main className="flex-1 min-h-0 mx-auto w-full max-w-2xl px-3.5 sm:px-5 pb-4 pt-1 flex flex-col">
        {(() => {
          const swipePreview = resolveCardSwipePreview({
            dx: cardDragX,
            width: cardSurfaceRef.current?.clientWidth || 390,
            isTestMode,
          });
          const swipeAction = swipeExitAction ?? swipePreview.action;
          const swipeCommitted = swipeExitAction !== null || swipePreview.committed;

          const swipeVisual =
            swipeAction === 'again'
              ? {
                  label: 'Again',
                  interval: ratingPreviews?.again.label ?? null,
                  badgeClass: 'rating-btn-again',
                  cardClass: 'swipe-card-again',
                  fillClass: 'swipe-fill-again',
                  icon: RotateCcw,
                }
              : swipeAction === 'hard'
                ? {
                    label: 'Hard',
                    interval: ratingPreviews?.hard.label ?? null,
                    badgeClass: 'rating-btn-hard',
                    cardClass: 'swipe-card-hard',
                    fillClass: 'swipe-fill-hard',
                    icon: Gauge,
                  }
                : swipeAction === 'good'
                  ? {
                      label: 'Good',
                      interval: ratingPreviews?.good.label ?? null,
                      badgeClass: 'rating-btn-good',
                      cardClass: 'swipe-card-good',
                      fillClass: 'swipe-fill-good',
                      icon: Check,
                    }
                  : swipeAction === 'easy'
                    ? {
                        label: 'Easy',
                        interval: ratingPreviews?.easy.label ?? null,
                        badgeClass: 'rating-btn-easy',
                        cardClass: 'swipe-card-easy',
                        fillClass: 'swipe-fill-easy',
                        icon: Sparkles,
                      }
                    : swipeAction === 'got-it'
                      ? {
                          label: 'Got it',
                          interval: null,
                          badgeClass: 'rating-btn-good',
                          cardClass: 'swipe-card-good',
                          fillClass: 'swipe-fill-good',
                          icon: Check,
                        }
                      : swipeAction === 'missed'
                        ? {
                            label: 'Missed',
                            interval: null,
                            badgeClass: 'rating-btn-again',
                            cardClass: 'swipe-card-again',
                            fillClass: 'swipe-fill-again',
                            icon: RotateCcw,
                          }
                        : null;

          const nextTierLabel =
            swipeExitAction !== null
              ? null
              : swipePreview.nextTierAction === 'easy'
                ? 'Easy'
                : swipePreview.nextTierAction === 'again'
                  ? 'Again'
                  : null;

          const swipeStatusHint = !swipeVisual
            ? null
            : !swipeCommitted
              ? `Keep swiping for ${swipeVisual.label}`
              : nextTierLabel
                ? `Release for ${swipeVisual.label} · Pull further for ${nextTierLabel}`
                : `Release to rate ${swipeVisual.label}`;

          const swipeBarPct = !swipeCommitted
            ? Math.round(swipePreview.commitProgress * 100)
            : nextTierLabel
              ? Math.round(swipePreview.nextTierProgress * 100)
              : 100;

          const regionalLabel =
            currentCard.region === 'CH'
              ? 'Switzerland (CH)'
              : currentCard.region === 'AT'
                ? 'Austria (AT)'
                : null;

          return (
            <div className="relative flex-1 min-h-0 flex flex-col gap-2.5">
              {/* Stationary Floating Live Swipe Difficulty Banner (never slides off-screen while dragging) */}
              {swipeVisual && (
                <div
                  aria-live="polite"
                  data-testid="card-swipe-cue"
                  style={{
                    opacity: swipeCommitted ? 1 : Math.max(0.78, swipePreview.commitProgress),
                  }}
                  className={`pointer-events-none absolute inset-x-2.5 sm:inset-x-5 top-3 z-30 rounded-2xl border px-3.5 py-2.5 shadow-md transition-colors duration-100 ${swipeVisual.badgeClass}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <swipeVisual.icon className="w-4 h-4 shrink-0" />
                      <span className="font-display text-sm font-bold tracking-tight truncate">
                        {swipeVisual.label}
                      </span>
                      {settings.showButtonIntervals && swipeVisual.interval && (
                        <span className="font-mono-num text-xs opacity-85 shrink-0">
                          · {swipeVisual.interval}
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] font-semibold opacity-90 shrink-0">
                      {swipeCommitted ? 'Ready' : 'Swiping'}
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full rounded-full bg-current/15 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-[width] duration-75 ${swipeVisual.fillClass}`}
                      style={{ width: `${Math.max(8, swipeBarPct)}%` }}
                    />
                  </div>
                  {swipeStatusHint && (
                    <p className="mt-1.5 text-[11px] font-medium leading-tight opacity-90">
                      {swipeStatusHint}
                    </p>
                  )}
                </div>
              )}

              {/* Draggable Flashcard Surface */}
              <div
                ref={cardSurfaceRef}
                data-testid="flashcard-surface"
                data-swipe-action={swipeAction ?? ''}
                data-swipe-committed={swipeCommitted ? 'true' : 'false'}
                data-swipe-exiting={swipeExitAction ? 'true' : 'false'}
                className={`relative flex-1 min-h-0 flex flex-col rounded-3xl border bg-[var(--bg-surface)] overflow-hidden touch-pan-y transition-[border-color,box-shadow] duration-150 ${
                  cardDragging ? 'select-none' : ''
                } ${swipeVisual ? swipeVisual.cardClass : 'border-[var(--border-subtle)]'}`}
              >

              {/* Thin Accent Top Momentum Bar (compositor scaleX) */}
              <div className="h-1.5 w-full bg-[var(--ring-track)] shrink-0 overflow-hidden">
                <div
                  className="h-full w-full origin-left bg-[var(--accent)] transition-transform duration-300 ease-out"
                  style={{ transform: `scaleX(${Math.max(0.04, Math.min(1, progressPct / 100))})` }}
                />
              </div>

              {/* Scrollable Card Content — Prompt anchored at fixed top position so it NEVER shifts on reveal */}
              <div
                ref={cardScrollRef}
                className="flex-1 min-h-0 overflow-y-auto touch-pan-y px-5 pt-5 pb-6 sm:px-10 sm:pt-7 flex flex-col"
              >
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
                    {(currentCard.region === 'CH' || currentCard.region === 'AT') && (
                      <>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span className="font-semibold text-[var(--accent)]">{currentCard.region}</span>
                      </>
                    )}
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

                  {resolvedDirection === 'de-en' && speechAvailable && (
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
                    data-allow-card-gesture="true"
                    aria-label="Reveal answer"
                    className="mt-5 flex-1 w-full flex flex-col items-start justify-start pt-5 border-t border-transparent text-left cursor-pointer group"
                  >
                    <span className="text-xs text-[var(--text-muted)] opacity-75 group-hover:opacity-100 transition-opacity">
                      Tap to reveal {resolvedDirection === 'en-de' ? 'German' : 'English'}
                    </span>
                  </button>
                ) : (
                  <div className="krucco-reveal-in mt-5 pt-5 border-t border-[var(--border-subtle)]">
                    {/* Answer + German Audio (double-tap answer to replay German audio) */}
                    <div className="flex items-center justify-between gap-4">
                      <p
                        onClick={handleAnswerTap}
                        className={`font-display font-bold leading-snug tracking-tight text-[var(--text-primary)] ${textScale}`}
                        data-testid="card-answer"
                      >
                        {answerText}
                      </p>

                  {resolvedDirection === 'en-de' && speechAvailable && (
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

                {typedResult && (
                  <div
                    data-testid="type-answer-diff"
                    className="mt-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 px-3.5 py-2.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                      <span
                        className={
                          typedResult.verdict === 'exact'
                            ? 'anki-count-due'
                            : typedResult.verdict === 'close'
                              ? 'text-[var(--accent)]'
                              : 'anki-count-learn'
                        }
                      >
                        {typedResult.verdict === 'exact'
                          ? 'Exact match'
                          : typedResult.hint || 'Check spelling'}
                      </span>
                      <span className="font-mono-num text-[var(--text-muted)]">
                        {typedResult.accuracyPct}%
                      </span>
                    </div>
                    <p className="mt-1.5 font-mono-num text-sm leading-relaxed break-words">
                      {typedResult.segments.map((seg, idx) => (
                        <span
                          key={idx}
                          className={`rounded-[3px] px-0.5 ${
                            seg.kind === 'match'
                              ? 'type-diff-match'
                              : seg.kind === 'wrong'
                                ? 'type-diff-wrong'
                                : 'type-diff-missing'
                          }`}
                        >
                          {seg.text}
                        </span>
                      ))}
                    </p>
                  </div>
                )}

                {abbrParts.length > 0 && (
                  <p className="mt-2.5 font-mono-num text-xs text-[var(--text-muted)]">
                    {abbrParts.join(' · ')}
                  </p>
                )}

                {/* Quiet Usage Example, Regional Note, Gym Explanation & Personal Mnemonic Note */}
                {(hasUsage || explanationText || hasPersonalNote || regionalLabel) && (
                  <div
                    className="mt-5 pt-4 border-t border-[var(--border-subtle)] space-y-2.5"
                    data-testid="card-context"
                  >
                    {regionalLabel && (
                      <p className="text-[11px] font-semibold text-[var(--accent)]">
                        Regional usage · {regionalLabel}
                      </p>
                    )}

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

                    {hasPersonalNote && (
                      <p
                        className="flex items-start gap-2 text-xs leading-relaxed text-[var(--text-secondary)]"
                        data-testid="card-personal-note"
                      >
                        <StickyNote className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[var(--accent)]" />
                        <span>{currentPersonalNote}</span>
                      </p>
                    )}
                  </div>
                )}
              </div>
                )}
                </div>
              </div>

              {/* Transient Thumb-Zone Undo Toast (stationary below card) */}
              {undoToastLabel && undoStack.length > 0 && (
                <div
                  role="status"
                  data-testid="session-undo-toast"
                  className="krucco-toast-in relative z-20 flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs shrink-0"
                >
                  <span className="text-[var(--text-secondary)] font-medium">{undoToastLabel}</span>
                  <button
                    type="button"
                    onClick={handleUndo}
                    className="inline-flex items-center gap-1 font-semibold text-[var(--accent)] hover:underline cursor-pointer min-h-[32px] px-1"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    <span>Undo</span>
                  </button>
                </div>
              )}

              {/* Stationary Pinned Thumb-Zone Footer Controls */}
              <div className="relative z-20 shrink-0 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 sm:px-6 pt-3 pb-3.5 pb-safe">
            {!revealed ? (
              <div className="space-y-2.5">
                {settings.typeAnswerMode && (
                  <div className="space-y-1.5">
                    {resolvedDirection === 'en-de' && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-[var(--text-muted)]">
                          Type German answer
                        </span>
                        <div className="flex items-center gap-1" role="group" aria-label="German characters">
                          {(['ä', 'ö', 'ü', 'ß'] as const).map((ch) => (
                            <button
                              key={ch}
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => handleInsertUmlaut(ch)}
                              className="h-8 min-w-[34px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] active:scale-95 cursor-pointer"
                            >
                              {ch}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    <input
                      ref={typeInputRef}
                      type="text"
                      value={typedAnswer}
                      onChange={(e) => setTypedAnswer(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          e.currentTarget.blur();
                          handleReveal();
                        }
                      }}
                      placeholder={
                        resolvedDirection === 'en-de'
                          ? 'Type German term (e.g. der Überschlag)...'
                          : 'Type English translation...'
                      }
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="off"
                      spellCheck={false}
                      data-testid="type-answer-input"
                      aria-label="Type your answer"
                      className="w-full min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                )}
                <button
                  type="button"
                  onClick={handleReveal}
                  className="w-full min-h-[52px] rounded-2xl bg-[var(--accent)] px-6 py-3.5 text-base font-semibold text-[var(--accent-contrast)] transition-colors hover:bg-[var(--accent-hover)] active:scale-[0.99] cursor-pointer"
                >
                  {settings.typeAnswerMode && typedAnswer.trim().length > 0
                    ? 'Check Answer'
                    : 'Show Answer'}
                </button>
              </div>
            ) : isTestMode ? (
              <div className="grid grid-cols-2 gap-3" data-testid="test-rating-bar">
                <button
                  type="button"
                  onClick={() => handleTestAnswer(false)}
                  data-swipe-highlighted={swipeAction === 'missed' ? 'true' : 'false'}
                  className={`flex flex-col items-center justify-center rounded-2xl border px-4 py-3 min-h-[56px] transition-all duration-150 active:scale-[0.98] cursor-pointer rating-btn-again ${
                    swipeAction === 'missed'
                      ? 'rating-btn-swipe-active'
                      : swipeAction
                        ? 'opacity-35 scale-[0.97]'
                        : ''
                  }`}
                >
                  <span className="text-sm font-semibold">Missed</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleTestAnswer(true)}
                  data-swipe-highlighted={swipeAction === 'got-it' ? 'true' : 'false'}
                  className={`flex flex-col items-center justify-center rounded-2xl border px-4 py-3 min-h-[56px] transition-all duration-150 active:scale-[0.98] cursor-pointer rating-btn-good ${
                    swipeAction === 'got-it'
                      ? 'rating-btn-swipe-active'
                      : swipeAction
                        ? 'opacity-35 scale-[0.97]'
                        : ''
                  }`}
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
                  const isSwipeHighlighted = swipeAction === btn.rating;
                  const isSwipeDimmed = Boolean(swipeAction) && !isSwipeHighlighted;
                  return (
                    <button
                      key={btn.rating}
                      type="button"
                      onClick={() => handleSrsAnswer(btn.rating)}
                      data-rating={btn.rating}
                      data-swipe-highlighted={isSwipeHighlighted ? 'true' : 'false'}
                      className={`flex flex-col items-center justify-center rounded-2xl border px-1.5 py-2.5 sm:py-3 min-h-[58px] transition-all duration-150 active:scale-[0.97] cursor-pointer ${btn.className} ${
                        isSwipeHighlighted
                          ? 'rating-btn-swipe-active'
                          : isSwipeDimmed
                            ? 'opacity-35 scale-[0.97]'
                            : ''
                      }`}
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

            {revealed && settings.enableSwipeGestures && (
              <p className="mt-2 sm:hidden text-center text-[11px] text-[var(--text-muted)]">
                {isTestMode
                  ? 'Swipe left: Missed · Swipe right: Got it'
                  : 'Swipe left: Hard → Again · Swipe right: Good → Easy'}
              </p>
            )}

            {revealed && !isTestMode && (
              <p className="mt-2.5 hidden sm:block text-center text-[11px] text-[var(--text-muted)]">
                Keys: 1 Again · 2 Hard · 3 Good · 4 Easy · A Listen
              </p>
            )}
          </div>
            </div>
          );
        })()}
      </main>

      {/* Minimal Anki Card Options Bottom Sheet */}
      {showOptions && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="card-options-title"
          data-testid="card-options-sheet"
          style={optionsSheetSwipe.backdropStyle}
          className="krucco-backdrop-in fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] sm:p-6"
          onClick={(e) => {
            if (e.target === e.currentTarget) handleCloseOptions();
          }}
        >
          <div
            style={optionsSheetSwipe.sheetStyle}
            className="krucco-sheet-in flex flex-col w-full max-w-md max-h-[86svh] rounded-t-3xl sm:rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl overflow-hidden"
          >
            <div
              {...optionsSheetSwipe.dragHandleProps}
              className="sm:hidden pt-3 pb-1 flex justify-center touch-none cursor-grab active:cursor-grabbing"
              aria-hidden="true"
            >
              <div className="h-1 w-10 rounded-full bg-[var(--border-strong)]" />
            </div>

            <div
              {...optionsSheetSwipe.dragHandleProps}
              className="flex items-center justify-between gap-3 px-5 pt-3 pb-3 border-b border-[var(--border-subtle)] touch-none"
            >
              <div className="min-w-0">
                <h2
                  id="card-options-title"
                  className="font-display text-base font-bold text-[var(--text-primary)]"
                >
                  Card Options
                </h2>
                <p className="text-xs text-[var(--text-muted)] truncate">
                  {currentCard.categoryNameEn} · L{currentCard.level}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCloseOptions}
                aria-label="Close card options"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5 pb-safe">
              {/* Quick Actions: Edit, Ask in the gym, Bury, Hide */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowOptions(false);
                    setShowEditor(true);
                  }}
                  data-testid="edit-card-btn"
                  className="flex flex-col items-start gap-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-3 text-left transition-colors hover:bg-[var(--bg-subtle)] min-h-[64px] cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                    <Pencil className="w-3.5 h-3.5 text-[var(--accent)]" />
                    <span>Edit card</span>
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {currentHasOverride ? 'Edited · tap to change' : 'Fix translation or example'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleGymQuestion(currentCard.id)}
                  aria-pressed={currentIsGymQuestion}
                  className={`flex flex-col items-start gap-1 rounded-2xl border px-3.5 py-3 text-left transition-colors min-h-[64px] cursor-pointer ${
                    currentIsGymQuestion
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                    <MessageCircleQuestion className="w-3.5 h-3.5 text-[var(--accent)]" />
                    <span>Ask in the gym</span>
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {currentIsGymQuestion ? 'Saved to folder' : 'Confirm at training'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleBuryCurrent}
                  data-testid="bury-card-btn"
                  className="flex flex-col items-start gap-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-3 text-left transition-colors hover:bg-[var(--bg-subtle)] min-h-[64px] cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                    <Clock className="w-3.5 h-3.5 text-[var(--accent)]" />
                    <span>Bury today</span>
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    Skip until tomorrow
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleHideCurrent}
                  data-testid="hide-card-btn"
                  className="flex flex-col items-start gap-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-3 text-left transition-colors hover:bg-[var(--bg-subtle)] min-h-[64px] cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                    <EyeOff className="w-3.5 h-3.5 text-[var(--accent)]" />
                    <span>Hide card</span>
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    Suspend permanently
                  </span>
                </button>
              </div>

              {/* Personal Mnemonic Note */}
              <div className="space-y-2">
                <label
                  htmlFor="card-note-input"
                  className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)]"
                >
                  <StickyNote className="w-3.5 h-3.5" />
                  <span>Personal note / mnemonic</span>
                </label>
                <textarea
                  id="card-note-input"
                  rows={2}
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  placeholder="Add a memory cue or coaching note…"
                  className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] resize-none"
                />
                <div className="flex items-center justify-end gap-2">
                  {hasPersonalNote && (
                    <button
                      type="button"
                      onClick={() => {
                        onSaveCardNote(currentCard.id, '');
                        setNoteDraft('');
                        setShowOptions(false);
                      }}
                      className="rounded-xl px-3 py-2 text-xs font-medium text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] min-h-[38px] cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleSaveNote}
                    data-testid="save-note-btn"
                    className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] min-h-[38px] cursor-pointer"
                  >
                    Save note
                  </button>
                </div>
              </div>

              {/* Anki Card Info + Forget / Reset */}
              {!isTestMode && currentProgress && (
                <div className="border-t border-[var(--border-subtle)] pt-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text-muted)]">
                      Card info
                    </span>
                    {currentIsLeech && (
                      <span className="text-[11px] font-semibold text-[#9e2a38] dark:text-[#fca5af]">
                        Leech ({currentProgress.lapses} lapses)
                      </span>
                    )}
                  </div>

                  <dl className="grid grid-cols-4 gap-2 text-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                    <div>
                      <dt className="text-[10px] text-[var(--text-muted)]">State</dt>
                      <dd className="mt-0.5 text-xs font-semibold capitalize text-[var(--text-primary)]">
                        {currentProgress.state}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] text-[var(--text-muted)]">Ease</dt>
                      <dd className="mt-0.5 font-mono-num text-xs font-semibold text-[var(--text-primary)]">
                        {Math.round(currentProgress.easeFactor * 100)}%
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] text-[var(--text-muted)]">Interval</dt>
                      <dd className="mt-0.5 font-mono-num text-xs font-semibold text-[var(--text-primary)]">
                        {cardIntervalLabel}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] text-[var(--text-muted)]">Reps · Lapses</dt>
                      <dd className="mt-0.5 font-mono-num text-xs font-semibold text-[var(--text-primary)]">
                        {currentProgress.reps} · {currentProgress.lapses}
                      </dd>
                    </div>
                  </dl>

                  {currentIsStudied && (
                    <div className="flex items-center justify-between gap-3 pt-1">
                      <span className="text-xs text-[var(--text-muted)]">
                        Reset this card back to New
                      </span>
                      {!confirmCardReset ? (
                        <button
                          type="button"
                          onClick={() => setConfirmCardReset(true)}
                          className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] min-h-[36px] cursor-pointer"
                        >
                          Reset card
                        </button>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmCardReset(false)}
                            className="rounded-xl px-2.5 py-1.5 text-xs font-medium text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] min-h-[36px] cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={handleConfirmResetCard}
                            className="rounded-xl px-3 py-1.5 text-xs font-semibold rating-btn-again border min-h-[36px] cursor-pointer"
                          >
                            Confirm
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Edit Current Card Modal */}
      {showEditor && (
        <CardEditorModal
          card={currentCard}
          categories={categories}
          hasOverride={currentHasOverride}
          onSave={(override) => onSaveCardOverride(currentCard.id, override)}
          onResetOverride={() => onResetCardOverride(currentCard.id)}
          onClose={() => setShowEditor(false)}
        />
      )}
    </div>
  );
};
