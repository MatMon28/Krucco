import React, { useState } from 'react';
import { Check, Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    if (compact) return null;
    return (
      <div className="inline-flex items-center gap-2 text-sm text-[var(--text-muted)]">
        <Check className="w-4 h-4 text-[var(--accent)]" />
        <span>Installed on this device</span>
      </div>
    );
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-contrast)] transition-colors hover:bg-[var(--accent-hover)] min-h-[44px] whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-4 h-4" />
        <span>Install Krucco</span>
      </button>
    );
  }

  if (compact && !isIOS) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)] min-h-[44px] whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-4 h-4 text-[var(--accent)]" />
        <span>{isIOS ? 'Install on iOS' : 'How to Install App'}</span>
      </button>

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-sm rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <h3
                id="pwa-install-guide-title"
                className="font-display text-lg font-bold text-[var(--text-primary)]"
              >
                Install Krucco Offline
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install guide"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isIOS ? (
              <ol className="mt-4 space-y-2.5 text-sm text-[var(--text-secondary)]">
                <li className="flex items-start gap-2">
                  <span className="font-mono-num font-semibold text-[var(--accent)]">1.</span>
                  <span>
                    Tap the <strong className="inline-flex items-center gap-1 font-semibold text-[var(--text-primary)]"><Share className="w-3.5 h-3.5" /> Share</strong> button in Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono-num font-semibold text-[var(--accent)]">2.</span>
                  <span>
                    Scroll down and select <strong className="font-semibold text-[var(--text-primary)]">Add to Home Screen</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono-num font-semibold text-[var(--accent)]">3.</span>
                  <span>Launch Krucco anytime — even with no gym Wi-Fi.</span>
                </li>
              </ol>
            ) : (
              <p className="mt-4 text-sm leading-relaxed text-[var(--text-secondary)]">
                Open your browser menu or address bar install icon and choose{' '}
                <strong className="font-semibold text-[var(--text-primary)]">Install app</strong>{' '}
                (or <strong className="font-semibold text-[var(--text-primary)]">Add to Home Screen</strong>).
                All 590 official MAG &amp; WAG terms are cached for offline gym study.
              </p>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 w-full rounded-xl bg-[var(--accent)] py-2.5 text-sm font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] min-h-[44px] cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
};
