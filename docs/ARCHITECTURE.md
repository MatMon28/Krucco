# Architecture & Domain Logic

## 1. Data Flow & State Ownership

All application state is owned centrally in `src/App.tsx` and persisted client-side in `localStorage` via `src/domain/storage.ts`. Pure logic lives in `src/domain/` with zero React dependencies so it can be unit-tested directly with `node:test`.

```text
public/assets/aistudio/*.json  ──► normalizeFigDataset() ──► mergeCards() ──► bundledCards (1,112)
                                                                                   │
localStorage (customCards)     ───────────────────────────────────────────► mergeCards()
                                                                                   │
localStorage (cardOverrides)   ──────────────────────────────────► applyCardOverrides() ──► allCards
                                                                                   │
localStorage (hiddenCardIds)   ───────────────────────────────────────────► filter ──► visibleCards
                                                                                   │
                                                        ┌──────────────────────────┼───────────────────────┐
                                                        ▼                          ▼                       ▼
                                                buildStudyQueue()          CategoriesView             ProgressView
                                               (LearnHome + Scope)   (Groups, Browse, Tests)     (Analytics & Forecasts)
```

## 2. Bundled Datasets & Connection-Independent Startup (1,112 Official Terms)

Loaded synchronously via `src/domain/officialDeckLoader.ts` (backed by the Vite `virtual:krucco-official-decks` build plugin reading `public/assets/aistudio/*.json`) and precached offline by Workbox (`vite.config.ts`):
- **Zero runtime network fetches**: All 1,112 official terms are embedded directly into the app bundle and normalized once synchronously at frame 0, eliminating runtime JSON `fetch()` calls, cold-load spinners, and weak-WiFi error screens.
- **Self-hosted variable fonts**: `DM Sans`, `Plus Jakarta Sans`, and `JetBrains Mono` (`latin` + `latin-ext` `.woff2` subsets from `@fontsource-variable/*`) are bundled locally in `src/index.css` and precached by the service worker—zero `fonts.googleapis.com` or `fonts.gstatic.com` requests.
- **Instant navigation & Cache-First PWA shell**: All primary tabs (`LearnHome`, `CategoriesView`, `ProgressView`, `SettingsView`), `FlashcardSession`, and modals (`ScopeSheet`, `QuickAddWordModal`, `DeckBrowserModal`) are statically bundled alongside `react-vendor`, visited tabs stay mounted (`hidden` when inactive), and `virtual:pwa-register` registers synchronously in `src/main.tsx` so Workbox serves every asset from CacheStorage identically on weak WiFi, offline, or strong connections.

| File | Track (`discipline`) | Count | Notes |
| --- | --- | ---: | --- |
| `mag_german_english_vocab_951ec2a7.json` | `'MAG'` | 284 | Has `excludes_discipline: "WAG"` (no duplicate strings with WAG) |
| `wag_german_english_vocab_6e0f3446.json` | `'WAG'` | 306 | Contains shared apparatus terms (Vault, Floor, general equipment) + WAG-specific |
| `body_conditioning_pain_german_english_f08eeb05.json` | `'Both'` (JSON `"ALL"`) | 280 | Schema 1.1: adds `type` (`term` \| `sentence`), `usage_de`, `usage_en`, `explanation` |
| `gym_hall_cues_conditioning_german_english_ce79538b.json` | `'Both'` (JSON `"ALL"`) | 242 | Colloquial gym hall terms, equipment setup, coaching cues, hall sentences, and conditioning drills; source links stripped while retaining all Swiss (`CH`) and Austrian (`AT`) `region` usage notes |

### Common MAG & WAG Classification (`src/domain/commonTerms.ts`)

Because the MAG JSON intentionally omits duplicates already listed in the WAG JSON, shared artistic gymnastics vocabulary exists across both files. `isCommonMagWagCard(card)` returns `true` for 344 MAG/WAG terms that apply to both men's and women's gymnastics by excluding:
- Apparatus-exclusive categories: `pommel_horse`, `rings`, `parallel_bars`, `horizontal_bar`, `uneven_bars`, `beam_floor_dance`
- Discipline-specific term IDs inside shared categories (e.g. `Men's Artistic Gymnastics`, `Women's Artistic Gymnastics`, apparatus parts like pommels/cables/rails, attire like leotard/singlet, beam-only or pommel-only faults, and Men's/Women's Technical Committees).

`matchesStudyScope(card, settings)` evaluates:
1. `activeLevels` (`1`–`4`)
2. `onlyCommonMagWag`: if `true`, MAG/WAG cards must pass `isCommonMagWagCard(card)` and Body & Pain (`discipline === 'Both'`) is included if `'Both'` is in `activeDisciplines`. If `false`, `activeDisciplines.includes(card.discipline)`.
3. `activeCategories`: empty array = all categories; non-empty = explicit category whitelist.

## 3. Spaced Repetition Engine (`src/domain/srs.ts`)

Authentic progressive Anki SM-2 algorithm:
- **States**: `'new'` → `'learning'` → `'review'` (and `'relearning'` on lapse).
- **Learning steps**: Defaults `[1, 10]` minutes; configurable via `parseStepsString()` supporting `m`, `h`, `d` tokens (up to 8 steps). Intraday steps (`< 1d`) use exact timestamps while interday steps (`>= 1d`) and all review intervals align to **local `00:00` midnight** (`addLocalCalendarDaysStartMs()`, DST-safe) so next-day cards are immediately ready at `00:00` regardless of what hour they were studied the day before.
- **Review scaling**:
  - **Again**: sends card to `'relearning'`, decreases `easeFactor` by `0.20` (floor `1.30`), increments `lapses`, sets post-relearning interval via `lapseNewInterval`.
  - **Hard**: multiplies previous interval by `hardIntervalMultiplier * intervalModifier` (min `prev + 1d`), decreases `easeFactor` by `0.15`.
  - **Good**: multiplies `(prevInterval + overdueDays / 2)` by `easeFactor * intervalModifier` (min `hardDays + 1d`), preserves `easeFactor`.
  - **Easy**: multiplies `(prevInterval + overdueDays)` by `easeFactor * easyBonus * intervalModifier` (min `goodDays + 1d`), increases `easeFactor` by `0.15`.
- **Mixed daily session queue**: `buildStudyQueue()` collects due learning/review cards (using `00:00` local-day boundaries via `isCardDueForStudy()` and isolating `dailyReviewLimit` via `reviewCardsDone` so learning repetitions never steal review quota) plus today's eligible new cards, then passes them through deterministic `mixQueueCards(dueIds, newIds, dateKey)` so reviews and new words appear in a balanced mixed order across the session rather than in separate back-to-back blocks.
- **In-session requeue**: Learning/relearning cards with intervals `<= 20m` are reinserted into the active session queue (`Again` after ~2 cards, `Hard`/`Good` after ~4 cards).
- **Unsorted `Inbox` folder**: Words saved via Quick Add without choosing a category use the sentinel `INBOX_CATEGORY_ID = '__inbox__'` (`INBOX_CATEGORY_NAME = 'Inbox'`). `isInboxCard(card)` detects them to drive the Home reminder, Categories badge dot, and `Inbox` folder until the user assigns a category in `CardEditorModal`.
- **Status & Anki helpers**:
  - `isCardStudied(progress)`: `state !== 'new' || lastReviewedAt !== null || reps > 0` (gates all Test modes).
  - `isCardMastered(progress)`: `state === 'review' && intervalDays >= 21`.
  - `isCardLearning(progress)`: studied and not yet mastered.
  - `isCardLeech(progress)`: `lapses >= 4` (flags stubborn cards inside Card Info).
  - `getDifficultCardIds(cards, progressMap)`: studied cards with `lapses >= 2 || easeFactor <= 1.9`, sorted hardest-first for 1-tap drilling in `ProgressView`.
  - `getNext7DaysForecast(cards, progressMap, nowMs)`: 7-day upcoming review workload forecast starting Today (grouping overdue cards into Today).
  - `resolveCardDirection(cardId, direction, dateKey)`: resolves `'mixed'` deterministically per card/day via FNV-1a hash so cards alternate EN→DE and DE→EN without flipping mid-reveal.
  - `sanitizeDayRecord(input)` & `applyBulkCardStatus(progressMap, cardIds, targetStatus, settings)`: pure editable-stats helpers powering daily activity edits and bulk mastery/learning/reset updates in `ProgressView`.

### Subcategory Taxonomy (`src/domain/subcategories.ts`)

All 25 official bundled categories are organized into 5 expandable thematic groups (`Gymnastics Foundations`, `Apparatus & Skills`, `Execution & Competition`, `Gym Hall & Coaching`, `Body, Conditioning & Recovery`, plus conditional `Custom Topics` for user-created categories). Each official category maps 100% of its 1,112 bundled terms deterministically into 2–4 curated gymnastics subcategories via `getCardSubcategory(card)` and `getSubcategoriesForCategory(categoryId, cards)`, enabling whole-group, category, or subcategory browsing, studying, and studied-only testing.

### Mobile Gesture Math (`src/domain/gestures.ts`)

Pure gesture thresholds and directional intent helpers modeled on smooth spring/swipe physics (`swipeCommitDistance`, `cardSwipeCommitDistance`, `cardSwipeDeepDistance`, `resolveCardSwipePreview`, `shouldCommitHorizontalSwipe`, `shouldDismissSheet`, `resolveCardSwipeAction`, `applyEdgeResistance`). In SRS mode, revealed-card horizontal drags support progressive 4-tier selection (`Hard → Again` left, `Good → Easy` right; fast left flicks commit `Again`, fast right flicks commit `Good`), while Test mode stays 2-tier (`Missed` / `Got it`). Kept React-free for direct unit testing alongside `src/utils/pagePosition.ts` (zero-rerender fractional swipe position store) and `src/utils/haptics.ts` (`navigator.vibrate` tactile feedback).

### Study Analytics (`src/domain/analytics.ts`)

Pure, React-free analytics helpers separating **unique cards studied** (`studiedCardIds`) from **total review repetitions** (`reviewed`) and tracking exact per-button presses (`ratings: { again, hard, good, easy }`):
- `recordReviewInDailyStats()` & `undoReviewInDailyStats()`: update daily counts and `studiedCardIds` cleanly while preserving exact Undo semantics.
- `getDayUniqueCardIds()` & `getDayUniqueCardCount()`: combine persisted `studiedCardIds` with cards whose `progressMap[id].lastReviewedAt` falls on that local date so existing history upgrades cleanly without losing today's unique card count.
- `resolveDateRange()` & `computePeriodAnalytics()`: aggregate `Day`, `Week`, `Month`, and `Custom` date ranges into unique cards, total reviews, answer-button totals/percentages, recall rate, active days, and adaptive chart buckets (daily for `<= 31d`, weekly for `32–140d`, monthly for `> 140d`).
- `computeLongestStreak()` & `computeDeckHealth()`: compute best streak, average ease, average review interval, total lapses, and total study days.

### German-Aware Search & Duplicate Detection (`src/domain/search.ts`)

Pure, React-free text matching and formatting utilities:
- `normalizeSearchBase()` & `normalizeGermanFolded()`: fold German umlauts and `ß` (`ä↔a/ae`, `ö↔o/oe`, `ü↔u/ue`, `ß↔ss`) so keyboards without umlauts match official German vocabulary effortlessly.
- `matchesCardSearch(card, query)`: multi-token search across German/English terms, categories, abbreviations, usage examples, explanations, notes, and `CH`/`AT` regional markers.
- `findSimilarCards(cards, german, english)`: article- and umlaut-insensitive duplicate detector powering Quick Add's inline "Already in deck" check.
- `formatSessionDuration(ms)`: compact elapsed duration formatter for session and test completion summaries.

### Startup Deck Cache & Smart Practice Ahead (`src/domain/deckCache.ts`)

- `loadCachedOfficialDeck()` & `saveCachedOfficialDeck()`: versioned, quota-safe `localStorage` cache for normalized official cards and level metadata.
- `selectPracticeAheadIds()`: powers **Practice Extra Cards** when today's queue is caught up by pulling any capped due/new cards first, then prioritizing in-scope non-buried studied cards by soonest `dueAt` (breaking ties by lowest `easeFactor` and most `lapses`), followed by unseen cards.

### On-Demand Cross-Device Sync & Smart Merge (`src/domain/syncBackup.ts`)

- `mergeBackupPayloads(local, incoming)`: pure, deterministic conflict-free merge keeping the newer `lastReviewedAt` per card, unioning daily `studiedCardIds` and maxing daily counters so streaks never shrink, combining custom words, notes, overrides, hidden cards, and gym questions, and preserving local device settings by default.
- `encodeSyncCode()` & `parseBackupOrSyncCode()`: compresses `BackupPayload` (`version: 1`) into a copy-pasteable `KRUCCO1:...` gzip+base64url sync code (with raw `KRUCCO1U:...` fallback) and accepts both plain `.json` backups and sync codes seamlessly.
- `formatRelativeBackupTime()`: formats `lastBackupAt` into concise relative labels in Settings.

## 4. Persistence & Backup Schema (`src/domain/storage.ts`)

| `localStorage` Key | Type | Purpose |
| --- | --- | --- |
| `krucco_settings_v1` | `KruccoSettings` | Theme, accent, font size, SM-2 params, limits, `testCardLimit`, `onlyCommonMagWag`, `direction` (`en-de`/`de-en`/`mixed`), scope, audio, display, `enableSwipeGestures`, `enableHaptics`, and `enableSoundEffects` toggles |
| `krucco_progress_v1` | `Record<string, CardProgress>` | Per-card SM-2 state, ease, due timestamp, reps, lapses |
| `krucco_daily_stats_v1` | `DailyStatsMap` | Local-date keyed `{ reviewed, newLearned, passed, reviewCardsDone?, studiedCardIds?, ratings? }` tracking repetitions, review-quota usage, unique cards studied, and `again`/`hard`/`good`/`easy` button presses for the daily ring, streak, and timeframe analytics |
| `krucco_custom_cards_v1` | `Card[]` | User-added or imported custom vocabulary cards |
| `krucco_hidden_cards_v1` | `string[]` | Card IDs permanently suspended/hidden by the user |
| `krucco_buried_cards_v1` | `BuriedCardsMap` | Card IDs buried for today (`cardId -> YYYY-MM-DD`); expired dates are pruned automatically on load |
| `krucco_card_notes_v1` | `CardNotesMap` | Personal mnemonics / coaching notes keyed by `cardId` |
| `krucco_gym_questions_v1` | `string[]` | Card IDs saved to the **"Ask in the gym"** folder for translation confirmation at training |
| `krucco_card_overrides_v1` | `CardOverridesMap` | Non-destructive per-card edits overlaid on bundled cards (supports restoring the original anytime) |
| `krucco_last_backup_at_v1` | `string` | ISO timestamp of the most recent export, share, or sync-code copy |
| `krucco_official_deck_cache_v1` | `CachedOfficialDeck` | Versioned normalized cache of the 1,112 official bundled terms for instant repeat startup (auto-regenerated on miss/version bump) |

JSON backups (`BackupPayload`, `version: 1`, `app: 'Krucco'`) bundle `settings`, `progress`, `dailyStats`, `customCards`, and optional `hiddenCardIds`, `cardNotes`, `gymQuestionCardIds`, and `cardOverrides` (backward-compatible with earlier v1 backups).

## 5. Audio Engine (`src/domain/speech.ts`)

Uses browser `window.speechSynthesis` with `de-DE` voice preference (prioritizing offline `localService` voices). Strips parenthetical plural annotations like `(Pl. die Geräte)` for natural phrasing and clamps `utterance.rate` to `[0.6, 1.8]` (UI offers `0.75×`, `1×`, `1.15×`, `1.3×`, `1.5×`).
