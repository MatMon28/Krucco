---
name: krucco-new-feature
description: >-
  Use when implementing a new Krucco feature, view, bottom sheet, modal, or
  study control in source code to ensure pure domain logic, storage/backup
  compatibility, Style 3 minimalism, and docs stay consistent.
---

# Krucco New Feature Checklist

Route first via `AGENTS.md`, `docs/ARCHITECTURE.md`, and `docs/COMPONENTS.md`, then verify each item:

1. **Reuse before building:** Check `src/domain/` and `src/components/` first; extend existing sheets/modals (`ScopeSheet`, `DeckBrowserModal`, `CardEditorModal`, `FlashcardSession` Card Options) instead of duplicating UI patterns.
2. **Pure domain & additive storage:**
   - Read `src/domain/AGENTS.md` before changing `src/domain/`.
   - Put scheduling, filtering, override, and parsing logic in `src/domain/` with zero React imports and add `node:test` coverage in `src/domain/srs.test.ts` or `src/domain/importer.test.ts`.
   - Persist new state in `src/domain/storage.ts` under `krucco_*_v1` keys and add optional fields to `BackupPayload` (`version: 1`) so older backups still restore cleanly.
3. **Style 3 & phone-first minimalism (`390×844`):**
   - Follow `docs/STYLE_GUIDE.md` — use semantic CSS custom properties from `src/index.css` (`var(--bg-canvas)`, `var(--bg-surface)`, `var(--accent)`, `.rating-btn-*`); avoid raw Tailwind palette classes.
   - Use native `<button>`, `<input>`, `<select>`, `tabular-nums` on numbers, `>= 44px` tap targets, inline confirmations (never `window.alert`/`confirm`/`prompt`), and zero horizontal overflow.
   - Preserve fixed prompt coordinates on reveal in `FlashcardSession.tsx` and keep Learn Home minimal with its full top-area tap-to-start trigger.
4. **Docs sync (same change):** Update `docs/ARCHITECTURE.md`, `docs/COMPONENTS.md`, and `AGENTS.md` (plus `docs/PWA_GITHUB_PAGES.md` if PWA/build paths changed).
5. **Verification:** Run `npm run check` (`npm run lint && npm test && npm run build`) and verify interactive mobile UX at `390×844` with zero console errors.
