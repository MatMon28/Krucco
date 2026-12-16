import { useCallback, useEffect, useRef, useState } from 'react';
import { shouldDismissSheet } from '../domain/gestures';
import { haptic } from '../utils/haptics';
import { prefersReducedMotion } from '../utils/pagePosition';

interface UseSheetSwipeDismissOptions {
  onClose: () => void;
  enabled?: boolean;
}

/**
 * Kohei-inspired swipe-down-to-close hook for mobile bottom sheets.
 * Attach `handleProps` to the sheet drag handle / header area, and apply `sheetStyle` + `backdropStyle`
 * to the dialog panel and scrim respectively.
 */
export function useSheetSwipeDismiss({ onClose, enabled = true }: UseSheetSwipeDismissOptions) {
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);

  const stateRef = useRef<{
    pointerId: number;
    startY: number;
    startX: number;
    lastY: number;
    lastTime: number;
    velocityY: number;
    locked: boolean;
  } | null>(null);

  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (!enabled || !e.isPrimary || e.button !== 0) return;
      // Don't hijack button clicks or form controls inside header
      const target = e.target;
      if (
        target instanceof Element &&
        target.closest('button, input, select, textarea, a, [data-no-sheet-drag]')
      ) {
        return;
      }

      stateRef.current = {
        pointerId: e.pointerId,
        startY: e.clientY,
        startX: e.clientX,
        lastY: e.clientY,
        lastTime: e.timeStamp,
        velocityY: 0,
        locked: false,
      };
    },
    [enabled]
  );

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLElement>) => {
    const g = stateRef.current;
    if (!g || g.pointerId !== e.pointerId) return;

    const dy = e.clientY - g.startY;
    const dx = e.clientX - g.startX;

    if (!g.locked) {
      if (dy < 6) {
        if (Math.abs(dx) > 10 || dy < -10) stateRef.current = null;
        return;
      }
      if (Math.abs(dx) > dy * 0.9) {
        stateRef.current = null;
        return;
      }
      g.locked = true;
      setDragging(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture is unsupported
      }
    }

    const dt = e.timeStamp - g.lastTime;
    if (dt > 0) {
      g.velocityY = (e.clientY - g.lastY) / dt;
    }
    g.lastY = e.clientY;
    g.lastTime = e.timeStamp;

    setDragY(Math.max(0, dy));
  }, []);

  const finishDrag = useCallback((e: React.PointerEvent<HTMLElement>) => {
    const g = stateRef.current;
    if (!g || g.pointerId !== e.pointerId) return;
    stateRef.current = null;

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }

    if (!g.locked) return;

    const dy = Math.max(0, e.clientY - g.startY);
    const vel = e.timeStamp - g.lastTime < 120 ? g.velocityY : 0;

    setDragging(false);
    if (shouldDismissSheet(dy, vel)) {
      haptic('light');
      setDragY(0);
      onCloseRef.current();
    } else {
      setDragY(0);
    }
  }, []);

  const reduced = prefersReducedMotion();
  const sheetStyle: React.CSSProperties | undefined =
    dragY > 0
      ? {
          transform: `translate3d(0, ${dragY}px, 0)`,
          transition: dragging || reduced ? 'none' : 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)',
        }
      : dragging
        ? undefined
        : {
            transition: reduced ? 'none' : 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)',
          };

  const backdropOpacity = dragY > 0 ? Math.max(0.25, 1 - dragY / 340) : 1;
  const backdropStyle: React.CSSProperties | undefined =
    dragY > 0 ? { opacity: backdropOpacity } : undefined;

  return {
    dragHandleProps: {
      onPointerDown,
      onPointerMove,
      onPointerUp: finishDrag,
      onPointerCancel: finishDrag,
    },
    sheetStyle,
    backdropStyle,
    isDragging: dragging,
  };
}
