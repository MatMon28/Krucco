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
- **Hide / Unhide Cards**: Hide cards you don't need right from a flashcard session (with Undo) or from the Deck Browser, and restore them anytime.
- **Offline German Pronunciation**: Native `de-DE` Web Speech synthesis supporting slower and faster playback (`0.75×`, `1×`, `1.15×`, `1.3×`, `1.5×`).
- **Local-First & Portable**: All progress, settings, custom cards, and hidden cards live in `localStorage` with one-tap JSON backup export/restore and CSV/JSON deck import.

## Commands

```bash
npm install                                                      # Install dependencies
npm run dev                                                      # Start Vite dev server (port 3000)
npm run lint                                                     # TypeScript check (tsc --noEmit)
npm run build                                                    # Production build + PWA service worker
npx tsx --test src/domain/srs.test.ts src/domain/importer.test.ts # Run domain unit tests
```

## Documentation

- [`AGENTS.md`](./AGENTS.md) — Guide for AI coding agents & contributors (invariants, rules, verification workflow)
- [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) — State flow, datasets, SM-2 scheduler, common MAG/WAG classifier, storage schema
- [`docs/COMPONENTS.md`](./docs/COMPONENTS.md) — Component-by-component inventory, props, interactions, and shortcuts
- [`docs/STYLE_GUIDE.md`](./docs/STYLE_GUIDE.md) — Style 3 (Chalk & Dusty Rose) visual tokens, typography, and mobile ergonomics
