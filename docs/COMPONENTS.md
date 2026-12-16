# Component Inventory

All UI components live in `src/components/`. Every interactive element uses native `<button>`, `<input>`, or `<select>` elements (no clickable `<div>`s) and honors `44px` minimum touch targets on mobile.

## `Navigation.tsx`
- **`DesktopTopBar`**: Sticky desktop header (`hidden md:block`, `h-16`) with brand wordmark, 4 nav tabs (`Learn`, `Categories`, `Progress`, `Settings` — `Categories` shows a rose badge dot whenever `inboxCount > 0`; clicking the active tab smoothly scrolls to the top), and `Start Session` CTA (outlined on `learn` tab to avoid competing with the hero CTA).
- **`MobileBottomNav`**: Fixed 4-tab bottom bar (`md:hidden`, `h-16` + `.pb-safe`, solid `bg-[var(--bg-canvas)]` matching the page background) for thumb navigation with a sliding top accent bar driven directly by `src/utils/pagePosition.ts` (zero React re-renders during horizontal drags), tactile haptics on tab switches, tap-active-tab smooth scroll-to-top, and a subtle rose indicator dot on `Categories` when unsorted words sit in `Inbox`.
- **`OfflineIndicator`**: Quiet floating status toast shown only when `navigator.onLine === false`.

## `PageSwiper.tsx`
- **Purpose**: Horizontal swipe navigation container across the 4 primary tabs (`Learn` ↔ `Categories` ↔ `Progress` ↔ `Settings`) with native vertical scrolling (`touch-pan-y`), damped edge resistance on the first/last tabs, per-tab scroll position restoration, `[data-no-swipe]` & horizontally scrollable ancestor yielding, and `prefers-reduced-motion` support.

## `LearnHome.tsx`
- **Purpose**: Minimal single-focal-point home screen.
- **Mobile**: Renders an accent-tinted **Inbox reminder** banner above the hero whenever unsorted words exist (`inboxCount > 0`), the `Krucco` wordmark, SVG daily progress ring (`completedToday of totalToday` labeled `cards today`, where cards still due in learning are excluded from `completedToday` so `completed + due + new === totalToday`, plus a quiet `{todayReviewsCount} reviews` line whenever cards were repeated), quiet queue summary (`due · new · streak`), full-width **Start Session** (or **Practice Extra Cards**) CTA, and a paired **Study Scope** + **+ Word** quick-add action row directly beneath.
- **Tap-to-Start Hero**: The entire upper hero region above **Start Session** (`[data-testid="hero-start-trigger"]`, including wordmark, ring, queue summary, and surrounding top area) is a full-width accessible `<button>` that starts the session on tap.
- **Desktop (`md:`)**: Adds a supporting `Study Overview` aside card (today's completed cards & reviews, streak, mastered count, in-progress count, active scope count, and quick links).
- **Key Props**: `inboxCount`, `todayCardsStudied`, `todayReviewsCount`, `todayTarget`, `queue`, `settings`, `isDeckLoading`, `onStartSession`, `onPracticeAhead`, `onOpenScope`, `onOpenQuickAdd`, `onOpenInbox`, `onNavigate`. On first-ever cold opens, renders immediately with a quiet loading button state instead of blocking behind a full-screen splash.

## `QuickAddWordModal.tsx`
- **Purpose**: Fast phone-first bottom sheet / desktop modal launched right from `LearnHome` (`+ Word`) to capture a new German/English word in seconds. Supports swipe-down-to-dismiss on mobile via `useSheetSwipeDismiss`.
- **Behavior**: Autofocuses the German input, runs umlaut/article-tolerant duplicate detection (`findSimilarCards`) to quietly surface existing matches with a 1-tap **"Ask in gym"** toggle, defaults Category to **`Inbox`** (so users can save immediately without picking a category and organize later, or pick an existing category / create a new one), and tucks optional Track, Level, Example sentence, and **"Ask in the gym"** toggle behind a clean disclosure.

## `ScopeSheet.tsx`
- **Purpose**: 1-tap mobile bottom sheet / desktop dialog (with swipe-down-to-dismiss on mobile and `Escape` key closing) to adjust Study Scope without navigating to Settings.
- **Controls**:
  - **Track** (`MAG`, `WAG`, `Body & Pain`) + **Common MAG & WAG only** toggle (prunes invalid category selections automatically).
  - **Levels** (`L1 Basics`, `L2 Core`, `L3 Advanced`, `L4 Elite` + `All levels`).
  - **Direction** (`EN → DE`, `DE → EN`, `Mixed`).
  - **Categories** organized into the 5 thematic groups with live term counts and 1-tap **Select group / Clear group** toggles.
  - Sticky footer CTA showing live ready count & total matching terms (excluding hidden and today-buried cards).

## `FlashcardSession.tsx`
- **Purpose**: Full-viewport (`h-[100dvh]`) distraction-free SRS study and test runner. Launching a session pushes a browser history entry (`kruccoSessionId`) and guards the 20px screen edge zone so mobile back button / edge-swipe back gestures return cleanly to the Learn Home page instead of exiting the PWA.
- **Layout Invariant**: The prompt `<h2>` (`data-testid="card-prompt"`) is anchored at a fixed top offset (`mt-8 sm:mt-11`) beneath the quiet category/track/level kicker so revealing the answer never shifts the prompt position (even in `Mixed` direction).
- **Header Controls**: Close (`×`), session title & live Anki 3-color queue breakdown (`New · Learn · Due` in SRS mode with the active card's bucket underlined; `done · left` in Test mode), **Undo last action** (`Undo2` — undoes rating, test answer, hiding, or burying a card), 1-tap **Type in the answer** toggle (`Keyboard`), 1-tap **Ask in the gym** quick button (`MessageCircleQuestion`, highlighted in accent when flagged with haptic feedback), and **Card options** (`MoreHorizontal`, showing a subtle dot when the card has a personal note, custom edit, or leech flag).
- **Card Options Bottom Sheet**:
  - 2×2 quick actions: **Edit card** (opens `CardEditorModal` directly over the session), **Ask in the gym** toggle, **Bury today** (skip until tomorrow, supports Undo), and **Hide card** (suspend permanently, supports Undo).
  - **Personal note / mnemonic** editor saved per card and shown quietly on reveal.
  - **Card info** (State, Ease %, Interval, Reps · Lapses, Leech flag at `>= 4` lapses) + inline 2-tap **Reset card** back to New.
- **Type-in-the-Answer Mode (Optional)**: When toggled ON (`settings.typeAnswerMode`), shows a thumb-zone answer input with quick German umlaut keys (`ä`, `ö`, `ü`, `ß`) above **Check Answer** without shifting `[data-testid="card-prompt"]`, and displays an Anki-style character-by-character diff (`[data-testid="type-answer-diff"]`) with article/umlaut/variant awareness on reveal.
- **Revealed Content & Smart Audio**: Hairline divider, bold answer with German audio button, optional FIG abbreviations, quiet regional indicator when `region` is `'CH'` or `'AT'`, and revealed context block (`usageDe` with dedicated speaker button, `usageEn`, `explanation`, plus user's personal note). When Auto-play audio is enabled, `DE → EN` cards speak the German prompt immediately on card appearance while `EN → DE` cards speak on reveal.
- **Thumb-Zone Footer (Stationary)**:
  - Unrevealed: full-width **Show Answer** button.
  - SRS mode: 4 distinctly color-coded rating buttons (`Again`, `Hard`, `Good`, `Easy`) with live interval previews; during a swipe drag, the targeted button highlights (`rating-btn-swipe-active`) while the other three dim.
  - Test mode: 2-button (`Missed`, `Got it`) bar with full Undo support; completion summary displays accuracy, elapsed duration, and missed cards with a 1-tap **Retry Missed** button.
- **Touch Gestures, Rich Visual HUD & Undo Toast**: Swipe up anywhere on an unrevealed card to reveal; after reveal, dragging the card left (`Hard → Again`) or right (`Good → Easy`; or `Missed` / `Got it` in Test mode) tilts the card with a semantic colored border while displaying a stationary floating difficulty HUD (`[data-testid="card-swipe-cue"]`) with icon, rating name, live next interval, progress bar, release/pull-further hint, and haptic tier detents. Double-tap the revealed answer to replay German pronunciation. Swipe-rating (SRS or Test), burying, or hiding displays a 2.6-second thumb-zone Undo toast (`[data-testid="session-undo-toast"]`). Card Options also supports swipe-down-to-dismiss on mobile.
- **Keyboard Shortcuts**: `Space`/`Enter` reveal, `1`–`4` rate (`Space` = Good), `A` speak German, `Z` (or `Cmd/Ctrl+Z`) undo, `Esc` close modal/sheet or session.

## `CardEditorModal.tsx`
- **Purpose**: Mobile-first bottom sheet / desktop modal (with swipe-down-to-dismiss on mobile) to modify any bundled or custom card (`german`, `english`, `category`, `discipline`, `level`, `abbrDe`, `abbrEn`, `usageDe`, `usageEn`, `explanation`) directly from an active session or from the Card Browser. Supports graduating unsorted `Inbox` cards into an existing or newly created category.
- **Restore Original**: Bundled card edits are stored non-destructively in `cardOverrides`, displaying a 1-tap **Restore original** button whenever an official card has been modified.

## `CategoriesView.tsx`
- **Purpose**: Fast browsing and launching of filtered SRS study sessions, studied-only tests, grouped thematic sections, expandable subcategories, the **`Inbox`** unsorted folder, the **"Ask in the gym"** folder, and direct card browsing.
- **Controls**:
  - Header **Browse Cards** button (`[data-testid="browse-all-btn"]`) opens `DeckBrowserModal` immediately without starting a session or test.
  - Conditional accented **`Inbox`** folder banner shown whenever words were saved without a category, with **Organize** CTA opening `DeckBrowserModal` filtered to `Inbox`.
  - Dedicated **"Ask in the gym"** folder bar with live card count, **Browse**, and **Study** buttons.
  - Two symmetrical 5-column segmented rows: **Track** (`All | Common | MAG | WAG | Body`) and **Level** (`All | L1 | L2 | L3 | L4`).
  - **Study Filter** (due cards in filter) and **Test (N)** (strictly studied cards in filter, capped by `testCardLimit`; disabled when 0 studied).
  - **Expandable Thematic Groups & Subcategories**: Categories are organized into 5 expandable accordion groups (`Gymnastics Foundations`, `Apparatus & Skills`, `Execution & Competition`, `Gym Hall & Coaching`, `Body, Conditioning & Recovery`, plus conditional `Custom Topics`). Every group header provides 1-tap whole-group **Study** and studied-only **Test** buttons alongside an expandable drawer (`aria-expanded`, rotating `ChevronDown`). Expanding a group reveals its categories, each expandable into curated subcategories with 1-tap **Browse**, **Study**, studied-only **Test**, and **Browse all N**.

## `ProgressView.tsx`
- **Purpose**: Read-only study analytics, answer-button distribution, and workload forecast dashboard.
- **Sections**:
  - **Timeframe Switcher (`Day | Week | Month | Custom`)**: `Day` mode includes `<` / `>` day-by-day stepping with a `Today` jump button; `Custom` mode provides `From` / `To` native date pickers plus 1-tap `Last 14d`, `Last 90d`, and `All time` presets.
  - **4-Card Period KPI Grid**: Clearly separates **Cards studied** (unique cards in range + new learned), **Total reviews** (button presses + `× per card` or `avg/active day`), **Recall rate** (`Good + Easy` share + pass/fail breakdown), and **Streak** (current days + all-time best).
  - **Answer Buttons Breakdown**: 4-color stacked distribution bar and 2×2 / 4-column tiles showing exact press counts and percentages for **Again**, **Hard**, **Good**, and **Easy** across the selected timeframe (noting legacy pre-tracking reviews when applicable).
  - **Conditional Difficult Cards Drill**: 1-tap drill trigger shown whenever studied cards have `lapses >= 2` or `easeFactor <= 1.9`.
  - **Activity & Forecast Chart**: Adaptive daily/weekly/monthly bar chart with **History | Next 7d** tab switch, **Cards | Reviews** metric toggle, and tap-any-bar detail pill showing exact cards, reviews, and `A / H / G / E` breakdown for that bucket.
  - **Maturity & Deck Health**: Compact deck maturity bar (`Mastered`, `Learning`, `New`) alongside **Avg ease**, **Avg interval**, **Total lapses**, and **Study days**.
  - **12-Week Study Heatmap**: Anki-style Monday-aligned 12-week activity calendar scaled to `dailyGoal`, with tap-any-day inspection showing exact cards studied and reviews.
  - **Read-Only Mastery Breakdown**: Tabbed `Levels | Categories` progress bars showing mastered + learning ratios across every level and category.

## `SettingsView.tsx`
- **Purpose**: Clean, phone-first settings screen avoiding long scroll walls.
- **Always Visible**:
  - **Appearance**: Theme (`light` / `dark` / `system`), Accent (`Rose` / `Coral` / `Crimson` / `Cobalt`), Card Text Size (`compact` / `standard` / `large`).
  - **Study & Audio**: 1-tap **Study scope** row (opens `ScopeSheet`), Direction (`EN → DE` / `DE → EN` / `Mixed`), 3-column numeric limits (**Daily goal**, **New / day**, **Test limit**), Auto-play German audio switch, and **Voice speed** (`0.75×`, `1×`, `1.15×`, `1.3×`, `1.5×`) + Test button.
- **Collapsible Disclosure Sections (`aria-expanded`)**:
  1. **Anki Timesteps & Scaling**: Presets, learning/relearning step inputs with validation, SM-2 numeric inputs, live repetition growth preview, and 4-color sample rating preview.
  2. **Gestures, Display & Queue**: Switches for `enableSwipeGestures`, `enableHaptics`, `enableSoundEffects`, `showExamples`, `showCategoryKicker`, `showAbbreviations`, `showButtonIntervals`, `typeAnswerMode`, `showRemainingCount`, plus `newCardOrder` and `dailyReviewLimit`.
  3. **Deck, Sync & Backup**: Library counts (`active · hidden · custom`), quick **Hidden (N)** & **Browse** buttons, CSV/JSON file import with preview, on-demand cross-device sync (**Share / Drive** via native Web Share API, **Download JSON**, **Copy sync code** `KRUCCO1:...`, **Import file** / **Paste code** with Smart Merge preview offering **Merge with this device** or **Replace all**, and quiet `lastBackupAt` status), `PWAInstallButton`, and inline two-step Reset Progress.

## `DeckBrowserModal.tsx`
- **Purpose**: Full paginated card browser over all 1,112+ terms (including `Inbox`, custom, edited, gym-flagged, and hidden cards) accessible directly from Categories (whole category or specific subcategory), LearnHome's Inbox reminder, Settings, or via desktop `/` / `Cmd/Ctrl+K` quick-search shortcut without starting a session. Supports swipe-down-to-dismiss on mobile and `Escape` key closing.
- **Features**: Umlaut/ß-tolerant multi-word search (`matchesCardSearch`) with automatic desktop search focus, filter dropdown (`All`, `Inbox (N)`, `Ask in the gym (N)`, `Common MAG+WAG`, `MAG`, `WAG`, `Body & Pain`, `Hidden (N)`), 1-tap **Study (N)** CTA to drill the current search/filter immediately, 1-tap **Clear filters** in empty search states, quiet `CH`/`AT` region and mastery status metadata (`Mastered` / `Learning`), optional clearable category & subcategory scope breadcrumb (`Whole category` / `Show all`), paginated loading (**Show more** / **Show all**) with no hard cap, inline **Add** form (blank category routes to `Inbox`), German audio playback, **Ask in the gym** toggle, **Edit** button (`CardEditorModal`), **Hide / Unhide** toggle, and inline 2-tap delete confirmation for custom cards.

## `PWAInstallButton.tsx`
- **Purpose**: Renders native PWA install CTA when `beforeinstallprompt` fires, iOS Safari Add-to-Home-Screen hint when applicable, or an installed confirmation message in standalone mode.
