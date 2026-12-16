# src/domain/AGENTS.md — Domain & SRS Layer Rules

Read this before modifying any file in `src/domain/`.

## Layer boundary

- **Pure TypeScript only:** Never import `react`, `react-dom`, `lucide-react`, or anything from `src/components/` inside `src/domain/`. Enforced by `.agents/hooks/guard-edits.mjs`.
- Every scheduling, filtering, override, and parsing function must remain deterministic and testable via `npm test` (`npx tsx --test`).

## Scheduler invariants (`src/domain/srs.ts`)

- Keep SM-2 states strictly `'new' | 'learning' | 'review' | 'relearning'` and ratings `'again' | 'hard' | 'good' | 'easy'`.
- Preserve progressive review interval growth (`Hard < Good < Easy` unless capped at `maxIntervalDays`), ease floor `1.30`, and custom learning/relearning step parsing (`m`, `h`, `d`).
- `buildStudyQueue()` must respect `activeDisciplines`, `onlyCommonMagWag`, `activeLevels`, `activeCategories`, `hiddenCardIds`, `buriedCardIds`, and daily quotas.
- `resolveCardDirection()` must remain deterministic per `(dateKey, cardId)` in `'mixed'` mode so cards never flip direction mid-reveal.
- `isCardStudied()` gates every test mode; do not relax it to include unseen cards.

## Datasets, overrides & storage (`commonTerms.ts`, `importer.ts`, `storage.ts`)

- Official bundled JSON files total 870 terms (284 MAG + 306 WAG + 280 Body/Conditioning/Pain). Any new bundled JSON file must also be added to `VitePWA.includeAssets` in `vite.config.ts` and verified in `src/domain/importer.test.ts`.
- User edits to any card are stored non-destructively in `krucco_card_overrides_v1` and merged via `applyCardOverrides()` so bundled defaults can always be restored.
- Keep all new `BackupPayload` fields optional for backward compatibility with existing v1 backups.
- Update `src/domain/srs.test.ts` or `src/domain/importer.test.ts` whenever changing domain behavior, then run `npm test`.
