import React, { useEffect, useRef } from 'react';
import { BarChart3, GraduationCap, LayoutGrid, Settings, WifiOff } from 'lucide-react';
import type { AppTab } from '../domain/types';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { haptic } from '../utils/haptics';
import { getPagePosition, subscribePagePosition } from '../utils/pagePosition';

interface NavigationProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onStartSession: () => void;
  hasCardsToStudy: boolean;
  inboxCount?: number;
}

const NAV_ITEMS: Array<{ id: AppTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'learn', label: 'Learn', icon: GraduationCap },
  { id: 'categories', label: 'Categories', icon: LayoutGrid },
  { id: 'progress', label: 'Progress', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const DesktopTopBar: React.FC<NavigationProps> = ({
  activeTab,
  onSelectTab,
  onStartSession,
  hasCardsToStudy,
  inboxCount = 0,
}) => {
  return (
    <header className="hidden md:block sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-8 px-6 h-16">
        {/* Zone 1: Single-element brand wordmark */}
        <button
          type="button"
          onClick={() => {
            if (activeTab === 'learn') {
              window.scrollTo({ top: 0, behavior: 'smooth' });
            } else {
              onSelectTab('learn');
            }
          }}
          className="font-display text-xl font-extrabold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0 cursor-pointer"
        >
          Krucco
        </button>

        {/* Zone 2: 4 clean single-line text nav links */}
        <nav aria-label="Primary navigation" className="flex items-center gap-7">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (active) {
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  } else {
                    onSelectTab(item.id);
                  }
                }}
                aria-current={active ? 'page' : undefined}
                className={`relative py-1 text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer ${
                  active
                    ? 'text-[var(--accent)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {item.label}
                {item.id === 'categories' && inboxCount > 0 && (
                  <span
                    aria-label={`${inboxCount} unsorted in Inbox`}
                    className="ml-1.5 inline-block h-2 w-2 rounded-full bg-[var(--accent)] align-middle"
                  />
                )}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-0 right-0 h-[2px] rounded-full bg-[var(--accent)]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary CTA (subtle when Learn Home already hosts the hero Start Session anchor) */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={onStartSession}
            disabled={!hasCardsToStudy}
            className={`inline-flex items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold transition-colors duration-150 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'learn'
                ? 'border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                : 'bg-[var(--accent)] text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)]'
            }`}
          >
            Start Session
          </button>
        </div>
      </div>
    </header>
  );
};

export const MobileBottomNav: React.FC<{
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  inboxCount?: number;
}> = ({ activeTab, onSelectTab, inboxCount = 0 }) => {
  const indicatorRef = useRef<HTMLDivElement>(null);
  const activeIndex = Math.max(
    0,
    NAV_ITEMS.findIndex((item) => item.id === activeTab)
  );

  // Live zero-rerender tracking of horizontal page swipe position (inspired by Kohei)
  useEffect(() => {
    const syncIndicator = () => {
      const el = indicatorRef.current;
      if (!el) return;
      const pos = getPagePosition();
      if (pos !== null) {
        el.style.transition = 'none';
        el.style.transform = `translate3d(${pos * 100}%, 0, 0)`;
      } else {
        el.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
        el.style.transform = `translate3d(${activeIndex * 100}%, 0, 0)`;
      }
    };

    syncIndicator();
    return subscribePagePosition(syncIndicator);
  }, [activeIndex]);

  return (
    <nav
      aria-label="Mobile navigation"
      data-no-swipe="true"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md pb-safe"
    >
      {/* Sliding active indicator bar that glides live with PageSwiper drags */}
      <div className="relative h-0.5 w-full overflow-hidden" aria-hidden="true">
        <div
          ref={indicatorRef}
          className="h-full w-1/4 flex justify-center"
          style={{ transform: `translate3d(${activeIndex * 100}%, 0, 0)` }}
        >
          <span className="h-full w-10 rounded-full bg-[var(--accent)]" />
        </div>
      </div>

      <div className="grid grid-cols-4 h-[62px]">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          const showBadge = item.id === 'categories' && inboxCount > 0;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (active) {
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                } else {
                  haptic('light');
                  onSelectTab(item.id);
                }
              }}
              aria-current={active ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-1 min-h-[44px] min-w-[44px] transition-colors duration-150 cursor-pointer ${
                active
                  ? 'text-[var(--accent)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span className="relative">
                <Icon className="w-5 h-5" />
                {showBadge && (
                  <span
                    data-testid="nav-inbox-dot"
                    aria-label={`${inboxCount} unsorted in Inbox`}
                    className="absolute -top-0.5 -right-1 h-2 w-2 rounded-full bg-[var(--accent)]"
                  />
                )}
              </span>
              <span className="text-[11px] font-medium leading-none tracking-tight whitespace-nowrap">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 md:bottom-5 left-4 z-50 flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] shadow-md"
    >
      <WifiOff className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
      <span>Offline mode — all 1,100+ terms work locally</span>
    </div>
  );
};
