# AGENTS.md — Contributor & AI Agent Handoff Guide

This file summarizes everything another engineer or AI coding agent needs to safely extend **Krucco** without breaking domain invariants, offline behavior, or the mobile-first visual system.

## 1. Tech Stack & Runtime

- **Framework**: React 19 + TypeScript + Vite 8 (SPA, no backend required)
- **Styling**: Tailwind CSS v4 (`@import "tailwindcss";` in `src/index.css`) + CSS custom properties (`var(--bg-canvas)`, `var(--accent)`, etc.)
- **Icons**: `lucide-react`
- **PWA / Offline**: `vite-plugin-pwa` (Workbox precaching configured in `vite.config.ts`)
- **Tests**: Node native test runner (`node:test`) executed via `npx tsx --test`

## 2. Repository Map

```text
/
├── AGENTS.md                        # This handoff guide
├── README.md                        # Quick-start overview
├── docs/
│   ├── ARCHITECTURE.md              # Data flow, SM-2 rules, storage keys, common MAG/WAG logic
│   ├── COMPONENTS.md                # Full UI component inventory & prop contracts
│   └── STYLE_GUIDE.md               # Style 3 tokens, typography, 4-color ratings, mobile layout rules
├── public/
│   ├── assets/aistudio/             # Official bundled JSON decks (precached by PWA)
│   │   ├── mag_german_english_vocab_951ec2a7.json                (284 terms)
│   │   ├── wag_german_english_vocab_6e0f3446.json                (306 terms)
│   │   └── body_conditioning_pain_german_english_f08eeb05.json   (280 terms)
│   ├── icon.svg                     # Vector app icon
│   ├── pwa-192x192.png              # PWA icon
│   ├── pwa-512x512.png              # PWA icon
│   ├── pwa-maskable-512x512.png     # Maskable PWA icon
│   └── apple-touch-icon.png         # iOS home screen icon
└── src/
    ├── App.tsx                      # Root state owner, dataset loader, tab & modal router
    ├── index.css                    # Dual-theme CSS tokens, typography helpers, 4 rating button themes
    ├── main.tsx                     # React entrypoint
    ├── domain/                      # Pure TypeScript business logic (unit-tested, React-free)
    │   ├── types.ts                 # Shared domain interfaces & settings schema
    │   ├── commonTerms.ts           # Shared MAG+WAG classifier & Study Scope matcher
    │   ├── srs.ts                   # Anki SM-2 scheduler, queue builder, streaks, studied/mastered helpers
    │   ├── importer.ts              # FIG JSON + RFC-4180 CSV parser & deduplicating card merger
    │   ├── storage.ts               # localStorage persistence & JSON backup export/restore
    │   ├── speech.ts                # Native de-DE Web Speech helper
    │   ├── srs.test.ts              # Unit tests for SRS, scope, common filter, studied/hidden logic
    │   └── importer.test.ts         # Unit tests verifying all 870 bundled terms & CSV/JSON imports
    ├── hooks/
    │   ├── useOnlineStatus.ts       # Online/offline listener for OfflineIndicator
    │   └── usePWAInstall.ts         # beforeinstallprompt + iOS standalone detection
    └── components/                  # Minimal, mobile-first React components
        ├── Navigation.tsx           # DesktopTopBar, MobileBottomNav, OfflineIndicator
        ├── LearnHome.tsx            # Minimal daily ring hero + Start Session + 1-tap Study Scope trigger
        ├── ScopeSheet.tsx           # Thumb-friendly bottom sheet (Tracks, Common MAG/WAG, Levels, Direction, Categories)
        ├── FlashcardSession.tsx     # Distraction-free session with fixed-position prompt, Hide, Undo & 4-color ratings
        ├── CategoriesView.tsx       # 2-row Track/Level filters, Study Filter, Studied-only Test, compact category list
        ├── ProgressView.tsx         # Daily KPIs, mastery breakdown, 14-day chart, tabbed Levels/Categories progress
        ├── SettingsView.tsx         # Always-visible Appearance + Study/Audio, collapsible Anki/Display/Data panels
        ├── DeckBrowserModal.tsx     # Searchable deck browser, Add Custom Term form, Hide/Unhide per card
        └── PWAInstallButton.tsx     # Native install / iOS Add-to-Home-Screen guidance
```

## 3. Non-Negotiable Product & UX Invariants

Keep these invariants intact whenever modifying the app:

1. **Mobile-first minimalism (`390×844` primary viewport)**:
   - Keep Learn Home on mobile strictly to Wordmark + Daily Ring + Queue Summary + **Start Session** + 1-tap **Study Scope** button (desktop-only Study Overview stays `hidden md:flex`).
   - Keep Settings uncluttered using collapsible disclosure sections (`aria-expanded`) for advanced Anki, Display, and Deck/Backup controls.
   - Maintain `>= 44px` tap targets and zero horizontal overflow (`scrollWidth <= innerWidth`).
2. **Fixed prompt position on card reveal (`FlashcardSession.tsx`)**:
   - The prompt term above the divider MUST NOT shift vertically or horizontally when the user taps to reveal the answer. Keep it anchored at a fixed top offset (`mt-8 sm:mt-11`) rather than vertically centered with `justify-center`.
3. **4 distinctly colored rating buttons**:
   - **Again** (crimson-rose), **Hard** (amber), **Good** (emerald green), **Easy** (cerulean blue), defined via `.rating-btn-*` classes in `src/index.css` for both Light and Dark modes.
4. **Common MAG & WAG filtering (`src/domain/commonTerms.ts`)**:
   - Note that the bundled MAG JSON has `excludes_discipline: "WAG"`, meaning shared gymnastics terms are split across both MAG and WAG files (e.g. `der Sprung` is in WAG, `der Landebereich` is in MAG).
   - Filtering by **Common MAG & WAG** uses `isCommonMagWagCard(card)` to pull shared terms from both files while strictly excluding MAG-only (`pommel_horse`, `rings`, `parallel_bars`, `horizontal_bar`, etc.) and WAG-only (`uneven_bars`, `beam_floor_dance`, beam/artistry terms, etc.).
5. **Studied-only tests & configurable test limit**:
   - Tests (`mode: 'category-test'`) MUST only include cards where `isCardStudied(progressMap[card.id])` is `true`, sliced to `settings.testCardLimit`.
   - Test buttons remain disabled when 0 cards in the filter/category have been studied.
6. **Hidden cards**:
   - Hiding a card (`hiddenCardIds`) removes it from `visibleCards` (queues, counts, categories, progress, scope) without deleting it or its history, and is reversible via Undo in-session or the Deck Browser (`Hidden` filter).
7. **Offline-first & no browser dialogs**:
   - Never use `window.alert`, `window.confirm`, or `window.prompt`. Use inline two-step confirmations.
   - Any new static JSON dataset placed in `public/assets/aistudio/` MUST also be added to `VitePWA.includeAssets` in `vite.config.ts`.

## 4. Verification Checklist Before Finishing Any Change

1. Run pure domain unit tests:
   ```bash
   npx tsx --test src/domain/srs.test.ts src/domain/importer.test.ts
   ```
2. Run TypeScript lint & production build:
   ```bash
   npm run lint
   npm run build
   ```
3. Visually verify at mobile (`390×844`) — confirm zero console errors, zero horizontal overflow, fixed prompt reveal geometry, and clean Light & Dark contrast.
