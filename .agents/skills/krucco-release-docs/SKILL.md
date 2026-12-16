---
name: krucco-release-docs
description: >-
  Use after any feature round, refactor, dataset/storage change, or before
  finishing a task to ensure all Krucco docs, workflows, and verification checks
  are 100% in sync and passing.
---

# Krucco Release & Docs Workflow

1. **Audit component & domain docs:** Compare changed files in `src/domain/`, `src/components/`, `src/hooks/`, `public/`, and `.github/workflows/` against `AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/COMPONENTS.md`, `docs/STYLE_GUIDE.md`, and `docs/PWA_GITHUB_PAGES.md`.
2. **Verify constants & counts:** Confirm bundled term counts (870 official terms), `localStorage` keys (`krucco_*_v1`), `BackupPayload` fields, `VitePWA.includeAssets` in `vite.config.ts`, and `package.json` scripts match the documentation.
3. **Check GitHub Pages PWA integrity:** Confirm `base: './'` in `vite.config.ts`, relative manifest/icon paths (`./`, `pwa-*.png`), `public/.nojekyll`, and `import.meta.env.BASE_URL` for bundled JSON fetches.
4. **Run full verification:**
   - `npm run check` (`npm run lint && npm test && npm run build`)
   - Verify `dist/manifest.webmanifest`, `dist/sw.js`, and `dist/.nojekyll` exist after `npm run build`.
   - When UI or layout changed, visually verify at `390×844` with zero console errors and zero horizontal overflow.
