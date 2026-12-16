# Krucco

Offline-first German artistic gymnastics flashcards Progressive Web App (PWA) designed primarily for mobile use.

## What's Inside

- **870 curated German–English terms & gym sentences** bundled for offline use:
  - 284 official FIG Men's Artistic Gymnastics (MAG) terms
  - 306 official FIG Women's Artistic Gymnastics (WAG) terms
  - 280 Body, Conditioning, Pain & Spoken Gym Sentences with German usage examples and explanations
- **Progressive Anki SM-2 spaced repetition** with customizable learning/relearning steps, ease factors, interval modifiers, live repetition growth preview, and 4 color-coded rating buttons (**Again**, **Hard**, **Good**, **Easy**).
- **Fast Scope & Track Filtering**: 1-tap Study Scope bottom sheet on Learn Home (Tracks, **Common MAG & WAG only**, Levels L1–L4, Direction, Categories) plus symmetrical filter bars in Categories.
- **Studied-Only Tests**: Category and filtered tests draw exclusively from cards you have already studied, capped by your configurable **Test limit** in Settings.
- **Ask in the gym Folder**: Tap the question icon right in a learning session (or card browser) to save cards you want to confirm with coaches/teammates in the gym.
- **Edit Any Card & Browse Everything**: Modify any official or custom card directly from an active session or the full paginated **Card Browser** (with 1-tap restore-original for official terms), and browse every category or term without starting a session.
- **Hide / Unhide & Bury Cards**: Hide cards you don't need permanently or bury them until tomorrow (both with Undo).
- **Offline German Pronunciation**: Native `de-DE` Web Speech synthesis supporting slower and faster playback (`0.75×`, `1×`, `1.15×`, `1.3×`, `1.5×`).
- **Local-First & Portable**: All progress, settings, custom cards, edits, notes, and folders live in `localStorage` with one-tap JSON backup export/restore and CSV/JSON deck import.
- **Ready for GitHub Pages PWA**: Includes relative Vite base paths (`base: './'`), Workbox offline caching, `public/.nojekyll`, and GitHub Actions deployment workflows.

## Commands

```bash
npm install     # Install dependencies
npm run dev     # Start Vite dev server (port 3000)
npm run lint    # TypeScript check (tsc --noEmit)
npm test        # Run domain unit tests
npm run build   # Production build + PWA service worker
npm run check   # Full verification (lint + test + build)
```

## Documentation

- [`AGENTS.md`](./AGENTS.md) — Antigravity agent rules, invariants, skills, and hooks
- [`docs/PWA_GITHUB_PAGES.md`](./docs/PWA_GITHUB_PAGES.md) — Deploying Krucco as a PWA on GitHub Pages
- [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) — State flow, datasets, SM-2 scheduler, common MAG/WAG classifier, storage schema
- [`docs/COMPONENTS.md`](./docs/COMPONENTS.md) — Component-by-component inventory, props, interactions, and shortcuts
- [`docs/STYLE_GUIDE.md`](./docs/STYLE_GUIDE.md) — Style 3 (Chalk & Dusty Rose) visual tokens, typography, and mobile ergonomics
