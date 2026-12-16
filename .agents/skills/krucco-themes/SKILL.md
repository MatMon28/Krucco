---
name: krucco-themes
description: >-
  Use when creating or editing Krucco Style 3 CSS tokens, Light/Dark modes,
  accent palettes (Rose, Coral, Crimson, Cobalt), 4-color rating buttons, or
  PWA theme colors.
---

# Krucco Themes Workflow

1. Read `docs/STYLE_GUIDE.md` and `src/index.css` first.
2. **Semantic tokens only:** Define surface, ink, border, ring, and rating colors in `src/index.css` using CSS custom properties (`--bg-canvas`, `--bg-surface`, `--bg-subtle`, `--text-primary`, `--text-secondary`, `--text-muted`, `--accent`, `--accent-soft`, `.rating-btn-again|hard|good|easy`). Never scatter raw Tailwind color classes (`bg-red-500`, `text-blue-600`) across components.
3. **Dual-mode & 4-accent parity:** Every token change must maintain WCAG AA contrast (`>= 4.5:1` for text) across both Light (`:root`) and Dark (`.dark`) modes and all 4 accents (`[data-accent="rose|coral|crimson|cobalt"]`).
4. **Distinct 4-color rating buttons:** Keep **Again** (crimson-rose), **Hard** (amber), **Good** (emerald), and **Easy** (cerulean blue) clearly distinguishable in both Light and Dark themes.
5. **Sync canvas & status bar colors:** If Light/Dark canvas colors change for any accent, update `LIGHT_THEME_COLORS` and `DARK_THEME_COLORS` in `src/App.tsx`, the anti-flash bootstrap `<script>` in `index.html`, and `background_color` / `theme_color` in `vite.config.ts`.
6. Update `docs/STYLE_GUIDE.md` and run `npm run check`, then visually inspect both Light and Dark modes at `390×844`.
