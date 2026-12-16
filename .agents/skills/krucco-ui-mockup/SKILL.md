---
name: krucco-ui-mockup
description: >-
  Use when the user wants to design, prototype, or preview a UI mockup of a
  Krucco screen, flashcard layout, bottom sheet, or dialog before editing real
  source code.
---

# Krucco UI Mockup Workflow

1. **Do not touch repo files** (`src/`, `docs/`) while iterating on a mockup.
2. Read `docs/STYLE_GUIDE.md` only if you need exact token or typography details, and build a self-contained `.html` artifact in the artifact directory (`UserFacing: true`, `RequestFeedback: false`).
3. Embed the prototype inline in chat with `<agent-embed src="file:///..."></agent-embed>`.
4. Build the mockup with:
   - The allowlisted Tailwind script: `https://www.gstatic.com/antigravity/web/dev/tailwindcss.min.js`.
   - A `390px` phone-width frame matching Krucco's mobile-first single-column layout.
   - A compact top preview bar with a **Light / Dark** toggle using **Style 3** tokens (`#FAF8F8` chalk light / `#141316` warm charcoal dark, Dusty Rose `#C95B63` / `#E57F87`).
   - Interactive state toggles (e.g., card unrevealed/revealed, bottom sheet open/closed, Ask in the gym active) so the user can test layout, fixed prompt position, and contrast directly.
   - Reuse existing Krucco component patterns (bottom sheets, hairline-divided lists, 4-color rating buttons) unless the user requests something new.
5. Wait for explicit user approval before modifying real React/TSX source files.
