import React, { useEffect, useRef } from 'react';
import {
  SWIPE_LOCK_DISTANCE,
  SWIPE_LOCK_RATIO,
  applyEdgeResistance,
  shouldCommitHorizontalSwipe,
} from '../domain/gestures';
import type { AppTab } from '../domain/types';
import { haptic } from '../utils/haptics';
import { prefersReducedMotion, setPagePosition } from '../utils/pagePosition';

interface PageSwiperProps {
  tabs: readonly AppTab[];
  activeTab: AppTab;
  onChangeTab: (tab: AppTab) => void;
  disabled?: boolean;
  children: React.ReactNode;
}

function hasScrollableHorizontalAncestor(origin: Element, boundary: HTMLElement, dx: number): boolean {
  for (let el: Element | null = origin; el && el !== boundary; el = el.parentElement) {
    if (!(el instanceof HTMLElement)) continue;
    if (el.scrollWidth <= el.clientWidth + 1) continue;
    if (!/auto|scroll/.test(getComputedStyle(el).overflowX)) continue;
    if (dx < 0 ? el.scrollLeft + el.clientWidth < el.scrollWidth - 1 : el.scrollLeft > 1) {
      return true;
    }
  }
  return false;
}

/**
 * Kohei-inspired horizontal tab swipe container.
 * Keeps vertical scrolling 100% native (`touch-pan-y`), publishes live fractional tab position
 * to `pagePosition` so MobileBottomNav's indicator glides smoothly with the finger, and
 * preserves per-tab scroll positions across switches.
 */
export const PageSwiper: React.FC<PageSwiperProps> = ({
  tabs,
  activeTab,
  onChangeTab,
  disabled = false,
  children,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const scrollPositionsRef = useRef<Map<AppTab, number>>(new Map());
  const prevTabRef = useRef<AppTab>(activeTab);
  const swipeDirectionRef = useRef<number>(0);

  const latestRef = useRef({ tabs, activeTab, onChangeTab, disabled });
  latestRef.current = { tabs, activeTab, onChangeTab, disabled };

  // Animate subtle entrance on tab change and restore saved per-tab scroll position
  useEffect(() => {
    const prevTab = prevTabRef.current;
    if (prevTab === activeTab) return;

    const prevIndex = tabs.indexOf(prevTab);
    const nextIndex = tabs.indexOf(activeTab);
    prevTabRef.current = activeTab;

    const targetScroll = scrollPositionsRef.current.get(activeTab) ?? 0;
    window.scrollTo({ top: targetScroll, behavior: 'instant' as ScrollBehavior });

    const el = railRef.current;
    if (!el || prefersReducedMotion()) return;

    const dir =
      swipeDirectionRef.current !== 0
        ? swipeDirectionRef.current
        : nextIndex > prevIndex
          ? 1
          : -1;
    swipeDirectionRef.current = 0;

    if (typeof el.animate === 'function') {
      el.animate(
        [
          { transform: `translate3d(${dir * 26}px, 0, 0)`, opacity: 0.72 },
          { transform: 'translate3d(0, 0, 0)', opacity: 1 },
        ],
        {
          duration: 190,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        }
      );
    }
  }, [activeTab, tabs]);

  useEffect(() => {
    const surface = containerRef.current;
    const rail = railRef.current;
    if (!surface || !rail) return;

    let drag: {
      id: number;
      origin: Element;
      startX: number;
      startY: number;
      startTime: number;
      scrollY: number;
      width: number;
      locked: boolean;
      side: -1 | 0 | 1;
      offset: number;
      lastX: number;
      lastTime: number;
      velocity: number;
    } | null = null;

    let blockClick = false;

    const resetVisual = (animateBack: boolean) => {
      setPagePosition(null);
      if (!rail) return;
      if (animateBack && !prefersReducedMotion()) {
        rail.style.transition = 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)';
        rail.style.transform = 'translate3d(0, 0, 0)';
        window.setTimeout(() => {
          if (rail) {
            rail.style.transition = '';
            rail.style.transform = '';
            rail.style.willChange = '';
          }
        }, 210);
      } else {
        rail.style.transition = '';
        rail.style.transform = '';
        rail.style.willChange = '';
      }
    };

    const cancelDrag = () => {
      const g = drag;
      drag = null;
      if (g?.locked) {
        resetVisual(true);
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      blockClick = false;
      if (latestRef.current.disabled || !event.isPrimary || event.button !== 0) return;
      // Only handle touch/pen or narrow mobile viewports for page swipes so desktop text selection stays crisp
      if (event.pointerType === 'mouse' && window.innerWidth >= 768) return;

      const origin = event.target;
      if (
        !(origin instanceof Element) ||
        origin.closest(
          '[data-no-swipe], [role="dialog"], input, textarea, select, [contenteditable="true"]'
        )
      ) {
        return;
      }

      drag = {
        id: event.pointerId,
        origin,
        startX: event.clientX,
        startY: event.clientY,
        startTime: event.timeStamp,
        scrollY: window.scrollY,
        width: Math.max(1, surface.clientWidth),
        locked: false,
        side: 0,
        offset: 0,
        lastX: event.clientX,
        lastTime: event.timeStamp,
        velocity: 0,
      };
    };

    const onPointerMove = (event: PointerEvent) => {
      const g = drag;
      if (!g || g.id !== event.pointerId) return;

      const dx = event.clientX - g.startX;
      const dy = event.clientY - g.startY;

      if (!g.locked) {
        if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)) {
          drag = null;
          return;
        }
        if (Math.abs(dx) < SWIPE_LOCK_DISTANCE || Math.abs(dx) < Math.abs(dy) * SWIPE_LOCK_RATIO) {
          return;
        }
        if (hasScrollableHorizontalAncestor(g.origin, surface, dx)) {
          drag = null;
          return;
        }
        g.locked = true;
        blockClick = true;
        rail.style.transition = 'none';
        rail.style.willChange = 'transform';
        try {
          surface.setPointerCapture(event.pointerId);
        } catch {
          // Ignore if unsupported
        }
      }

      if (event.cancelable) event.preventDefault();

      const side: -1 | 1 = dx < 0 ? 1 : -1;
      g.side = side;

      const { tabs: currentTabs, activeTab: current } = latestRef.current;
      const index = currentTabs.indexOf(current);
      const hasNeighbor = index >= 0 && Boolean(currentTabs[index + side]);

      const dt = event.timeStamp - g.lastTime;
      if (dt > 0) {
        g.velocity = (event.clientX - g.lastX) / dt;
      }
      g.lastX = event.clientX;
      g.lastTime = event.timeStamp;

      const pull = dx - Math.sign(dx) * SWIPE_LOCK_DISTANCE;
      const travel = g.width;
      g.offset = applyEdgeResistance(pull, hasNeighbor, travel);

      if (prefersReducedMotion()) return;
      // Subtle visual drag (damped 0.35x on content for clean lightweight feel without duplicating DOM trees)
      rail.style.transform = `translate3d(${Math.round(g.offset * 0.35)}px, 0, 0)`;

      if (index >= 0) {
        const clampedPos = Math.max(
          0,
          Math.min(currentTabs.length - 1, index - g.offset / travel)
        );
        setPagePosition(clampedPos);
      }
    };

    const onPointerUp = (event: PointerEvent) => {
      const g = drag;
      if (!g || g.id !== event.pointerId) return;
      drag = null;

      try {
        if (surface.hasPointerCapture(event.pointerId)) {
          surface.releasePointerCapture(event.pointerId);
        }
      } catch {
        // Ignore
      }

      if (!g.locked) return;

      const dx = event.clientX - g.startX;
      const distance = -dx * g.side;
      const elapsed = Math.max(1, event.timeStamp - g.startTime);
      const velocity = event.timeStamp - g.lastTime < 120 ? -g.velocity * g.side : 0;

      const { tabs: currentTabs, activeTab: current, onChangeTab: changeTab } = latestRef.current;
      const index = currentTabs.indexOf(current);
      const targetTab = index >= 0 && g.side !== 0 ? currentTabs[index + g.side] : undefined;

      const committed =
        Boolean(targetTab) &&
        distance > 0 &&
        shouldCommitHorizontalSwipe({
          distance,
          width: g.width,
          elapsedMs: elapsed,
          instantVelocityPxPerMs: velocity,
          mode: 'tab',
        });

      if (committed && targetTab) {
        scrollPositionsRef.current.set(current, g.scrollY);
        swipeDirectionRef.current = g.side;
        resetVisual(false);
        haptic('light');
        changeTab(targetTab);
      } else {
        resetVisual(true);
      }
    };

    const onLostCapture = (event: PointerEvent) => {
      if (event.type === 'lostpointercapture' && event.target !== surface) return;
      if (drag?.id === event.pointerId) cancelDrag();
    };

    const onClickCapture = (event: MouseEvent) => {
      if (blockClick && event.detail !== 0) {
        event.preventDefault();
        event.stopPropagation();
      }
      blockClick = false;
    };

    const onTouchMove = (event: TouchEvent) => {
      if (drag?.locked && event.touches.length === 1 && event.cancelable) {
        event.preventDefault();
      }
    };

    surface.addEventListener('pointerdown', onPointerDown);
    surface.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onLostCapture);
    surface.addEventListener('lostpointercapture', onLostCapture);
    window.addEventListener('blur', cancelDrag);
    surface.addEventListener('click', onClickCapture, true);

    return () => {
      surface.removeEventListener('pointerdown', onPointerDown);
      surface.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onLostCapture);
      surface.removeEventListener('lostpointercapture', onLostCapture);
      window.removeEventListener('blur', cancelDrag);
      surface.removeEventListener('click', onClickCapture, true);
      setPagePosition(null);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      data-testid="page-swiper"
      className="relative overflow-x-clip touch-pan-y min-h-[calc(100svh-4rem)] md:min-h-0"
    >
      <div ref={railRef} className="relative">
        {children}
      </div>
    </div>
  );
};
