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
                                               (LearnHome + Scope)   (Groups, Browse, Tests)     (Editable Stats & 14d)
```

## 2. Bundled Datasets (1,112 Official Terms)

Loaded in parallel on startup in `src/App.tsx` and precached offline by Workbox (`vite.config.ts`):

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
- **Learning steps**: Defaults `[1, 10]` minutes; configurable via `parseStepsString()` supporting `m`, `h`, `d` tokens (up to 8 steps).
- **Review scaling**:
  - **Again**: sends card to `'relearning'`, decreases `easeFactor` by `0.20` (floor `1.30`), increments `lapses`, sets post-relearning interval via `lapseNewInterval`.
  - **Hard**: multiplies previous interval by `hardIntervalMultiplier * intervalModifier` (min `prev + 1d`), decreases `easeFactor` by `0.15`.
  - **Good**: multiplies previous interval by `easeFactor * intervalModifier` (min `hardDays + 1d`), preserves `easeFactor`.
  - **Easy**: multiplies previous interval by `easeFactor * easyBonus * intervalModifier` (min `goodDays + 1d`), increases `easeFactor` by `0.15`.
- **Mixed daily session queue**: `buildStudyQueue()` collects due learning/review cards from previous days plus today's eligible new cards, then passes them through deterministic `mixQueueCards(dueIds, newIds, dateKey)` so reviews and new words appear in a balanced mixed order across the session rather than in separate back-to-back blocks.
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

## 4. Persistence & Backup Schema (`src/domain/storage.ts`)

| `localStorage` Key | Type | Purpose |
| --- | --- | --- |
| `krucco_settings_v1` | `KruccoSettings` | Theme, accent, font size, SM-2 params, limits, `testCardLimit`, `onlyCommonMagWag`, `direction` (`en-de`/`de-en`/`mixed`), scope, audio, display, `enableSwipeGestures`, and `enableHaptics` toggles |
| `krucco_progress_v1` | `Record<string, CardProgress>` | Per-card SM-2 state, ease, due timestamp, reps, lapses |
| `krucco_daily_stats_v1` | `DailyStatsMap` | Local-date keyed `{ reviewed, newLearned, passed }` counts for daily ring, streak, and 14-day chart |
| `krucco_custom_cards_v1` | `Card[]` | User-added or imported custom vocabulary cards |
| `krucco_hidden_cards_v1` | `string[]` | Card IDs permanently suspended/hidden by the user |
| `krucco_buried_cards_v1` | `BuriedCardsMap` | Card IDs buried for today (`cardId -> YYYY-MM-DD`); expired dates are pruned automatically on load |
| `krucco_card_notes_v1` | `CardNotesMap` | Personal mnemonics / coaching notes keyed by `cardId` |
| `krucco_gym_questions_v1` | `string[]` | Card IDs saved to the **"Ask in the gym"** folder for translation confirmation at training |
| `krucco_card_overrides_v1` | `CardOverridesMap` | Non-destructive per-card edits overlaid on bundled cards (supports restoring the original anytime) |

JSON backups (`BackupPayload`, `version: 1`, `app: 'Krucco'`) bundle `settings`, `progress`, `dailyStats`, `customCards`, and optional `hiddenCardIds`, `cardNotes`, `gymQuestionCardIds`, and `cardOverrides` (backward-compatible with earlier v1 backups).

## 5. Audio Engine (`src/domain/speech.ts`)

Uses browser `window.speechSynthesis` with `de-DE` voice preference (prioritizing offline `localService` voices). Strips parenthetical plural annotations like `(Pl. die Geräte)` for natural phrasing and clamps `utterance.rate` to `[0.6, 1.8]` (UI offers `0.75×`, `1×`, `1.15×`, `1.3×`, `1.5×`).
