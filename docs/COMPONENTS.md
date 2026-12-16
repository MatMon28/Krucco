# Component Inventory

All UI components live in `src/components/`. Every interactive element uses native `<button>`, `<input>`, or `<select>` elements (no clickable `<div>`s) and honors `44px` minimum touch targets on mobile.

## `Navigation.tsx`
- **`DesktopTopBar`**: Sticky desktop header (`hidden md:block`, `h-16`) with brand wordmark, 4 nav tabs (`Learn`, `Categories`, `Progress`, `Settings` — `Categories` shows a rose badge dot whenever `inboxCount > 0`), and `Start Session` CTA (outlined on `learn` tab to avoid competing with the hero CTA).
- **`MobileBottomNav`**: Fixed 4-tab bottom bar (`md:hidden`, `h-16` + `.pb-safe`) for thumb navigation with a sliding top accent bar driven directly by `src/utils/pagePosition.ts` (zero React re-renders during horizontal drags), tactile haptics on tab switches, and a subtle rose indicator dot on `Categories` when unsorted words sit in `Inbox`.
- **`OfflineIndicator`**: Quiet floating status toast shown only when `navigator.onLine === false`.

## `PageSwiper.tsx`
- **Purpose**: Horizontal swipe navigation container across the 4 primary tabs (`Learn` ↔ `Categories` ↔ `Progress` ↔ `Settings`) with native vertical scrolling (`touch-pan-y`), damped edge resistance on the first/last tabs, per-tab scroll position restoration, `[data-no-swipe]` & horizontally scrollable ancestor yielding, and `prefers-reduced-motion` support.

## `LearnHome.tsx`
- **Purpose**: Minimal single-focal-point home screen.
- **Mobile**: Renders an accent-tinted **Inbox reminder** banner above the hero whenever unsorted words exist (`inboxCount > 0`), the `Krucco` wordmark, SVG daily progress ring (`todayReviewed of dailyGoal`), quiet queue summary (`due · new · streak`), full-width **Start Session** (or **Practice Extra Cards**) CTA, and a paired **Study Scope** + **+ Word** quick-add action row directly beneath.
- **Tap-to-Start Hero**: The entire upper hero region above **Start Session** (`[data-testid="hero-start-trigger"]`, including wordmark, ring, queue summary, and surrounding top area) is a full-width accessible `<button>` that starts the session on tap.
- **Desktop (`md:`)**: Adds a supporting `Study Overview` aside card (streak, mastered count, in-progress count, active scope count, and quick links).
- **Key Props**: `inboxCount`, `queue`, `settings`, `onStartSession`, `onPracticeAhead`, `onOpenScope`, `onOpenQuickAdd`, `onOpenInbox`, `onNavigate`.

## `QuickAddWordModal.tsx`
- **Purpose**: Fast phone-first bottom sheet / desktop modal launched right from `LearnHome` (`+ Word`) to capture a new German/English word in seconds. Supports swipe-down-to-dismiss on mobile via `useSheetSwipeDismiss`.
- **Behavior**: Autofocuses the German input, defaults Category to **`Inbox`** (so users can save immediately without picking a category and organize later, or pick an existing category / create a new one), and tucks optional Track, Level, Example sentence, and **"Ask in the gym"** toggle behind a clean disclosure.

## `ScopeSheet.tsx`
- **Purpose**: 1-tap mobile bottom sheet / desktop dialog (with swipe-down-to-dismiss on mobile) to adjust Study Scope without navigating to Settings.
- **Controls**:
  - **Track** (`MAG`, `WAG`, `Body & Pain`) + **Common MAG & WAG only** toggle (prunes invalid category selections automatically).
  - **Levels** (`L1 Basics`, `L2 Core`, `L3 Advanced`, `L4 Elite` + `All levels`).
  - **Direction** (`EN → DE`, `DE → EN`, `Mixed`).
  - **Categories** scrollable multi-select list with live term counts.
  - Sticky footer CTA showing live ready count & total matching terms (excluding hidden and today-buried cards).

## `FlashcardSession.tsx`
- **Purpose**: Full-viewport (`h-[100svh]`) distraction-free SRS study and test runner.
- **Layout Invariant**: The prompt `<h2>` (`data-testid="card-prompt"`) is anchored at a fixed top offset (`mt-8 sm:mt-11`) beneath the quiet category/track/level kicker so revealing the answer never shifts the prompt position (even in `Mixed` direction).
- **Header Controls**: Close (`×`), session title & remaining counter, **Undo last action** (`Undo2` — undoes rating, hiding, or burying a card), 1-tap **Ask in the gym** quick button (`MessageCircleQuestion`, highlighted in accent when flagged), and **Card options** (`MoreHorizontal`, showing a subtle dot when the card has a personal note, custom edit, or leech flag).
- **Card Options Bottom Sheet**:
  - 2×2 quick actions: **Edit card** (opens `CardEditorModal` directly over the session), **Ask in the gym** toggle, **Bury today** (skip until tomorrow, supports Undo), and **Hide card** (suspend permanently, supports Undo).
  - **Personal note / mnemonic** editor saved per card and shown quietly on reveal.
  - **Card info** (State, Ease %, Interval, Reps · Lapses, Leech flag at `>= 4` lapses) + inline 2-tap **Reset card** back to New.
- **Revealed Content**: Hairline divider, bold answer with German audio button, optional FIG abbreviations, quiet regional indicator when `region` is `'CH'` or `'AT'`, and revealed context block (`usageDe` with dedicated speaker button, `usageEn`, `explanation`, plus user's personal note).
- **Thumb-Zone Footer (Stationary)**:
  - Unrevealed: full-width **Show Answer** button.
  - SRS mode: 4 distinctly color-coded rating buttons (`Again`, `Hard`, `Good`, `Easy`) with live interval previews; during a swipe drag, the targeted button highlights (`rating-btn-swipe-active`) while the other three dim.
  - Test mode: 2-button (`Missed`, `Got it`) bar; completion summary lists missed cards with a 1-tap **Retry Missed** button.
- **Touch Gestures, Rich Visual HUD & Undo Toast**: Swipe up anywhere on an unrevealed card to reveal; after reveal, dragging the card left (`Hard → Again`) or right (`Good → Easy`; or `Missed` / `Got it` in Test mode) tilts the card with a semantic colored border while displaying a stationary floating difficulty HUD (`[data-testid="card-swipe-cue"]`) with icon, rating name, live next interval, progress bar, release/pull-further hint, and haptic tier detents. Double-tap the revealed answer to replay German pronunciation. Swipe-rating, burying, or hiding displays a 2.6-second thumb-zone Undo toast (`[data-testid="session-undo-toast"]`). Card Options also supports swipe-down-to-dismiss on mobile.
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
- **Purpose**: Compact, editable progress & workload overview.
- **Sections**:
  - Header with 1-tap **Edit stats** button (`[data-testid="edit-stats-btn"]`) opening a swipe-down-dismissible **Edit Stats** sheet (`[data-testid="stats-editor-sheet"]`) to update the **Daily goal** and edit or clear any day in the last 14 days (`Reviewed`, `Passed`, `New learned`, `Mark goal met`, `Clear day`), recalculating Streak, Today, and Recall live.
  - 4-card KPI grid (Streak, clickable Today card, Mastered, Recall).
  - Conditional **Difficult cards (N)** 1-tap drill trigger (shown only when studied cards have `lapses >= 2` or `easeFactor <= 1.9`).
  - Compact Maturity bar + tabbed **Last 14d | Next 7d** chart card (each 14-day bar is clickable to edit that specific day directly; Next 7d shows Anki-style due workload forecast).
  - Tabbed `Levels | Categories` mastery breakdown card where tapping any row expands inline **Mark mastered**, **Mark learning**, and 2-tap **Reset** controls.

## `SettingsView.tsx`
- **Purpose**: Clean, phone-first settings screen avoiding long scroll walls.
- **Always Visible**:
  - **Appearance**: Theme (`light` / `dark` / `system`), Accent (`Rose` / `Coral` / `Crimson` / `Cobalt`), Card Text Size (`compact` / `standard` / `large`).
  - **Study & Audio**: 1-tap **Study scope** row (opens `ScopeSheet`), Direction (`EN → DE` / `DE → EN` / `Mixed`), 3-column numeric limits (**Daily goal**, **New / day**, **Test limit**), Auto-play German audio switch, and **Voice speed** (`0.75×`, `1×`, `1.15×`, `1.3×`, `1.5×`) + Test button.
- **Collapsible Disclosure Sections (`aria-expanded`)**:
  1. **Anki Timesteps & Scaling**: Presets, learning/relearning step inputs with validation, SM-2 numeric inputs, live repetition growth preview, and 4-color sample rating preview.
  2. **Gestures, Display & Queue**: Switches for `enableSwipeGestures`, `enableHaptics`, `showExamples`, `showCategoryKicker`, `showAbbreviations`, `showButtonIntervals`, `showRemainingCount`, plus `newCardOrder` and `dailyReviewLimit`.
  3. **Deck, Import & Backup**: Library counts (`active · hidden · custom`), quick **Hidden (N)** & **Browse** buttons, CSV/JSON file import with preview, JSON backup export/restore (including personal notes), `PWAInstallButton`, and inline two-step Reset Progress.

## `DeckBrowserModal.tsx`
- **Purpose**: Full paginated card browser over all 1,112+ terms (including `Inbox`, custom, edited, gym-flagged, and hidden cards) accessible directly from Categories (whole category or specific subcategory), LearnHome's Inbox reminder, or Settings without starting a session. Supports swipe-down-to-dismiss on mobile.
- **Features**: Live text search, filter dropdown (`All`, `Inbox (N)`, `Ask in the gym (N)`, `Common MAG+WAG`, `MAG`, `WAG`, `Body & Pain`, `Hidden (N)`), optional clearable category & subcategory scope breadcrumb (`Whole category` / `Show all`), paginated loading (**Show more** / **Show all**) with no hard cap, inline **Add** form (blank category routes to `Inbox`), German audio playback, **Ask in the gym** toggle, **Edit** button (`CardEditorModal`), **Hide / Unhide** toggle, and delete button for custom cards.

## `PWAInstallButton.tsx`
- **Purpose**: Renders native PWA install CTA when `beforeinstallprompt` fires, iOS Safari Add-to-Home-Screen hint when applicable, or an installed confirmation message in standalone mode.
