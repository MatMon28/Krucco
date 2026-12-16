# Style Guide (Style 3 — Chalk & Soft Dusty Rose)

Krucco uses a quiet, Swiss-athletic, mobile-first visual system designed for rapid daily focus without visual clutter.

## 1. Color System (`src/index.css`)

All surfaces, borders, text, and accents are driven by CSS custom properties synced via `<html class="dark" data-accent="rose|coral|crimson|cobalt">`.

### Default Palette: Dusty Rose (`data-accent="rose"`)

| Token | Light Mode (Chalk) | Dark Mode (Warm Charcoal) | Usage |
| --- | --- | --- | --- |
| `--bg-canvas` | `#FAF8F8` | `#141316` | Page canvas & mobile bottom nav |
| `--bg-surface` | `#FFFFFF` | `#1D1B20` | Primary cards, sheets |
| `--bg-subtle` | `#F4ECEC` | `#26232A` | Segmented control tracks, hover tints |
| `--border-subtle` | `#EBE2E3` | `#2F2B34` | Hairline card borders & row dividers |
| `--border-strong` | `#D8CBCD` | `#423D48` | Inputs & secondary outlined buttons |
| `--text-primary` | `#1A1718` | `#F5F2F3` | Headings, German answers, key metrics |
| `--text-secondary` | `#4E4749` | `#CBC4C7` | Revealed prompts, body copy |
| `--text-muted` | `#766D70` | `#988F93` | Quiet kickers, counts, subtitles |
| `--accent` | `#C95B63` | `#E57F87` | Primary CTAs, progress ring, active indicators |
| `--accent-soft` | `#F7E6E8` | `#352126` | Tinted buttons, audio badges, active scope chips |
| `--ring-track` | `#F1E3E5` | `#2E2428` | Progress ring & bar tracks |

Additional selectable accent presets in Settings: `coral`, `crimson`, and `cobalt`.

## 2. Semantic Rating Button Colors

The 4 Anki rating buttons use distinct semantic hues so users can rate by muscle memory without mis-tapping:

| Rating | CSS Class | Light Surface / Text | Dark Surface / Text |
| --- | --- | --- | --- |
| **Again** | `.rating-btn-again` | `#FDECEF` / `#9E2A38` | `#381C21` / `#FCA5AF` |
| **Hard** | `.rating-btn-hard` | `#FDF3E3` / `#94530E` | `#352614` / `#FCD38D` |
| **Good** | `.rating-btn-good` | `#E8F6EE` / `#1D6B45` | `#173024` / `#8CE2B7` |
| **Easy** | `.rating-btn-easy` | `#E8F2FC` / `#1D558F` | `#18293D` / `#94C6FA` |

## 3. Typography

Loaded via Google Fonts in `index.html`:
- **Display & Headings (`.font-display`)**: `Plus Jakarta Sans` — wordmark, headings, flashcard prompts/answers, and large numeric displays (always paired with `tabular-nums` so zeroes aren't slashed).
- **UI Body**: `DM Sans` — labels, subtitles, usage examples, and buttons.
- **Technical / Timesteps (`.font-mono-num`)**: `JetBrains Mono` (`tabular-nums`) — interval hints `(1m)`, `(4d)`, numeric inputs, counters, and step strings.

## 4. Layout & Minimalism Rules

1. **Zero decorative pill clutter**: Metadata kickers (`Conditioning, Strength & Flexibility · Body & Gym · L1`) and inline summaries render as plain muted text separated by middle dots (`·`), never wrapped in rounded badges.
2. **One focal anchor per screen**: Avoid competing solid accent buttons on the same screen. Secondary actions use subtle `--bg-surface` + `--border-strong` or `--accent-soft`.
3. **Mobile ergonomics (`390×844` baseline)**:
   - Minimum `44×44px` tap targets (`min-h-[44px]` / `h-11 w-11`).
   - Bottom-pinned thumb-zone controls on Flashcard sessions and Scope Sheet with `.pb-safe` (`env(safe-area-inset-bottom)`).
   - Fixed top-anchored prompt geometry on flashcards so tapping to reveal causes `0px` vertical or horizontal shift.
   - Respect `prefers-reduced-motion: reduce`.
