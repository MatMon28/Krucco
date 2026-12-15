# Component Inventory

All UI components live in `src/components/`. Every interactive element uses native `<button>`, `<input>`, or `<select>` elements (no clickable `<div>`s) and honors `44px` minimum touch targets on mobile.

## `Navigation.tsx`
- **`DesktopTopBar`**: Sticky desktop header (`hidden md:block`, `h-16`) with brand wordmark, 4 nav tabs (`Learn`, `Categories`, `Progress`, `Settings`), and `Start Session` CTA (outlined on `learn` tab to avoid competing with the hero CTA).
- **`MobileBottomNav`**: Fixed 4-tab bottom bar (`md:hidden`, `h-16` + `.pb-safe`) for thumb navigation.
- **`OfflineIndicator`**: Quiet floating status toast shown only when `navigator.onLine === false`.

## `LearnHome.tsx`
- **Purpose**: Minimal single-focal-point home screen.
- **Mobile**: Renders only `Krucco` wordmark, SVG daily progress ring (`todayReviewed of dailyGoal`), quiet queue summary (`due · new · streak`), full-width **Start Session** (or **Practice Extra Cards**) CTA, and 1-tap **Study Scope** button directly beneath.
- **Desktop (`md:`)**: Adds a supporting `Study Overview` aside card (streak, mastered count, in-progress count, active scope count, and quick links).
- **Key Props**: `queue`, `settings`, `onStartSession`, `onPracticeAhead`, `onOpenScope`, `onNavigate`.

## `ScopeSheet.tsx`
- **Purpose**: 1-tap mobile bottom sheet / desktop dialog to adjust Study Scope without navigating to Settings.
- **Controls**:
  - **Track** (`MAG`, `WAG`, `Body & Pain`) + **Common MAG & WAG only** toggle (prunes invalid category selections automatically).
  - **Levels** (`L1 Basics`, `L2 Core`, `L3 Advanced`, `L4 Elite` + `All levels`).
  - **Direction** (`EN → DE`, `DE → EN`).
  - **Categories** scrollable multi-select list with live term counts.
  - Sticky footer CTA showing live ready count & total matching terms.

## `FlashcardSession.tsx`
- **Purpose**: Full-viewport (`h-[100svh]`) distraction-free SRS study and test runner.
- **Layout Invariant**: The prompt `<h2>` (`data-testid="card-prompt"`) is anchored at a fixed top offset (`mt-8 sm:mt-11`) beneath the quiet category/track/level kicker so revealing the answer never shifts the prompt position.
- **Header Controls**: Close (`×`), session title & remaining counter, **Undo last action** (`Undo2` — undoes either a rating or hiding a card), and **Hide this card** (`EyeOff`).
- **Revealed Content**: Hairline divider, bold answer with German audio button, optional FIG abbreviations, and optional revealed context block (`usageDe` with dedicated speaker button, `usageEn`, `explanation`).
- **Thumb-Zone Footer**:
  - Unrevealed: full-width **Show Answer** button.
  - SRS mode: 4 distinctly color-coded rating buttons (`Again`, `Hard`, `Good`, `Easy`) with live interval previews.
  - Test mode: 2-button (`Missed`, `Got it`) bar; completion summary lists missed cards with a 1-tap **Retry Missed** button.
- **Keyboard Shortcuts**: `Space`/`Enter` reveal, `1`–`4` rate (`Space` = Good), `A` speak German, `Z` (or `Cmd/Ctrl+Z`) undo, `Esc` close.

## `CategoriesView.tsx`
- **Purpose**: Fast browsing and launching of filtered SRS study sessions and studied-only tests.
- **Controls**:
  - Two symmetrical 5-column segmented rows: **Track** (`All | Common | MAG | WAG | Body`) and **Level** (`All | L1 | L2 | L3 | L4`).
  - **Study Filter** (due cards in filter) and **Test (N)** (strictly studied cards in filter, capped by `testCardLimit`; disabled when 0 studied).
  - Hairline-divided compact category list with per-category **Study** and **Test** buttons (per-category **Test** is also restricted to studied cards capped by `testCardLimit`).

## `ProgressView.tsx`
- **Purpose**: Compact progress overview.
- **Sections**: 4-card KPI grid (Mastered, Streak, Pass Rate, Due Now), compact Maturity bar + 14-day review bar chart, and a tabbed `Levels | Categories` mastery breakdown card.

## `SettingsView.tsx`
- **Purpose**: Clean, phone-first settings screen avoiding long scroll walls.
- **Always Visible**:
  - **Appearance**: Theme (`light` / `dark` / `system`), Accent (`Rose` / `Coral` / `Crimson` / `Cobalt`), Card Text Size (`compact` / `standard` / `large`).
  - **Study & Audio**: 1-tap **Study scope** row (opens `ScopeSheet`), Direction (`EN → DE` / `DE → EN`), 3-column numeric limits (**Daily goal**, **New / day**, **Test limit**), Auto-play German audio switch, and **Voice speed** (`0.75×`, `1×`, `1.15×`, `1.3×`, `1.5×`) + Test button.
- **Collapsible Disclosure Sections (`aria-expanded`)**:
  1. **Anki Timesteps & Scaling**: Presets, learning/relearning step inputs with validation, SM-2 numeric inputs, live repetition growth preview, and 4-color sample rating preview.
  2. **Card Display & Queue**: Switches for `showExamples`, `showCategoryKicker`, `showAbbreviations`, `showButtonIntervals`, `showRemainingCount`, plus `newCardOrder` and `dailyReviewLimit`.
  3. **Deck, Import & Backup**: Library counts (`active · hidden · custom`), quick **Hidden (N)** & **Browse** buttons, CSV/JSON file import with preview, JSON backup export/restore, `PWAInstallButton`, and inline two-step Reset Progress.

## `DeckBrowserModal.tsx`
- **Purpose**: Searchable modal over all 870+ terms (including custom and hidden cards).
- **Features**: Live text search, filter dropdown (`All`, `Common MAG+WAG`, `MAG`, `WAG`, `Body & Pain`, `Hidden (N)`), inline **Add Term** form, German audio playback, **Hide / Unhide** toggle per row, and delete button for custom cards.

## `PWAInstallButton.tsx`
- **Purpose**: Renders native PWA install CTA when `beforeinstallprompt` fires, iOS Safari Add-to-Home-Screen hint when applicable, or an installed confirmation message in standalone mode.
