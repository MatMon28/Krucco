# AGENTS.md — Krucco Antigravity Guide

Offline-first German artistic gymnastics flashcards PWA (React 19 + TypeScript + Vite 8 + Tailwind CSS v4 + `vite-plugin-pwa`), shipping 870 official MAG, WAG, and Body/Conditioning/Pain terms with authentic Anki SM-2 spaced repetition.

## Routing (read only what your task touches)

- Architecture, SM-2 rules, common MAG/WAG logic, storage keys: `docs/ARCHITECTURE.md`
- Component inventory & prop contracts: `docs/COMPONENTS.md`
- Style 3 tokens, typography, 4-color rating buttons, mobile layout rules: `docs/STYLE_GUIDE.md`
- GitHub Pages deployment & offline PWA setup: `docs/PWA_GITHUB_PAGES.md`

## Do not read (unless explicitly required)

- `node_modules/`, `dist/`, `.playwright-cli/`, `.aistudio/`, `dev-dist/`
- `package-lock.json`
- `public/assets/aistudio/*.json` (870 bundled terms — inspect with a short node/rg query rather than reading whole JSON files into context)

## Large files (> 500 lines; grep symbol first, read only needed line range)

- `src/components/SettingsView.tsx`
- `src/components/FlashcardSession.tsx`
- `src/domain/srs.ts`
- `src/App.tsx`
- `src/components/DeckBrowserModal.tsx`

## Token efficiency

- **Grep before reading:** Locate symbols first, then read only the needed line range.
- **Batch tool calls:** Issue independent reads and edits in parallel; finish all edits before running verification.
- **Skip planning overhead:** Execute directly for clearly scoped tasks.
- **Keep replies concise:** Do not re-summarize diffs or repeat file contents.

## Hard invariants

- **Verification integrity:** Never silence compiler, lint, or test errors (`: any`, `as any`, `@ts-ignore`, `@ts-expect-error`, `eslint-disable`, or weakened/skipped assertions in `src/domain/*.test.ts`). Enforced automatically by `.agents/hooks/guard-edits.mjs`.
- **Style 3 semantic tokens & 4 rating colors:** Use CSS custom properties from `src/index.css` (`var(--bg-canvas)`, `var(--bg-surface)`, `var(--accent)`, `.rating-btn-again|hard|good|easy`) instead of raw Tailwind color palettes (`bg-red-500`, `text-blue-600`, etc.) in components. Preserve distinct Light and Dark contrast for all 4 rating buttons.
- **Mobile-first minimalism (`390×844` primary viewport):**
  - Keep Learn Home minimal: Wordmark + Daily Ring + Queue Summary + **Start Session** + 1-tap **Study Scope** trigger (desktop overview stays `hidden md:flex`).
  - Tapping anywhere on Learn Home above **Start Session** (`[data-testid="hero-start-trigger"]`) starts the session immediately.
  - Keep `>= 44px` tap targets on primary interactive controls and zero horizontal overflow (`scrollWidth <= innerWidth`).
- **Fixed prompt position on card reveal (`FlashcardSession.tsx`):** The prompt term (`[data-testid="card-prompt"]`) MUST NOT shift vertically or horizontally when tapping to reveal the answer (preserve fixed top anchor `mt-8 sm:mt-11` in `en-de`, `de-en`, and `mixed` modes).
- **Common MAG & WAG filtering (`src/domain/commonTerms.ts`):** The bundled MAG dataset excludes duplicates already in WAG; `isCommonMagWagCard(card)` pulls shared terms from both files while strictly excluding MAG-only and WAG-only apparatus terms.
- **Studied-only tests & configurable test limit:** Tests (`mode: 'category-test'`) MUST only include cards where `isCardStudied(progressMap[card.id])` is `true`, capped at `settings.testCardLimit`.
- **Additive storage & backups (`src/domain/storage.ts`):** Every new persisted user field (hidden cards, buried cards, personal notes, "Ask in the gym" folder, card overrides) must remain optional in `BackupPayload` (`version: 1`) so older backups restore cleanly.
- **Layer boundaries & no browser dialogs:** Files in `src/domain/` must stay React-free and unit-testable with `node:test`. Never use `window.alert`, `window.confirm`, or `window.prompt` — use inline confirmations.
- **GitHub Pages PWA relative paths:** Keep `base: './'` in `vite.config.ts`, relative manifest/icon paths (`./`, `pwa-*.png`), `import.meta.env.BASE_URL` for bundled JSON fetches, and `public/.nojekyll` so the build runs identically on `localhost`, root domains, and GitHub Pages subpaths (`/<repo>/`).
- **Docs sync:** Update affected `docs/*.md` and `AGENTS.md` in the same change.

## Scoped rules (read when working in that area)

- `src/domain/AGENTS.md` — Anki SM-2 scheduler, scope matching, datasets, storage, and unit tests

## Antigravity skills (`.agents/skills/`)

- `krucco-new-feature` — checklist for implementing any new feature, view, modal, or persisted user action
- `krucco-themes` — Style 3 CSS tokens, Light/Dark modes, 4 accents, and rating button styling
- `krucco-ui-mockup` — interactive 390px HTML mockup workflow before editing React code
- `krucco-release-docs` — keeping docs, workflows, and verification checks in sync before finishing

## Verification ladder

1. Iterate with targeted checks: `npm run lint` (`tsc --noEmit`) and `npm test` (`tsx --test src/domain/srs.test.ts src/domain/importer.test.ts src/domain/subcategories.test.ts src/domain/gestures.test.ts`).
2. Before finishing any change, run `npm run check` (`npm run lint && npm test && npm run build`).
3. For interactive UI or layout changes, verify at mobile (`390×844`) in a headless browser: zero console errors, zero horizontal overflow, fixed prompt reveal geometry, and clean Light/Dark contrast.
