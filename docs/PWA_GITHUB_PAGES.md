# Deploying Krucco as a PWA on GitHub Pages

Krucco is pre-configured to deploy directly to **GitHub Pages** as a standalone, offline-capable Progressive Web App (PWA) at any repository subpath (`https://<username>.github.io/<repo>/`).

## Included Files

- `vite.config.ts` — Uses `base: './'`, `import.meta.dirname`, `react-vendor` code-splitting, the `krucco-official-decks` virtual module (embedding all 1,112 terms from `public/assets/aistudio/*.json` directly in the bundle), and `vite-plugin-pwa` with relative `id: './'`, `start_url: './'`, `scope: './'`, relative icon paths, `ignoreURLParametersMatching: [/.*/]`, and deduplicated Workbox precaching of HTML, JS, CSS, icons, and self-hosted `.woff2` fonts.
- `public/.nojekyll` — Copied into `dist/.nojekyll` so GitHub Pages serves Workbox and Vite assets without Jekyll filtering.
- `index.html` — Uses relative icon paths (`./apple-touch-icon.png`, `./icon.svg`), zero external font or API links, anti-FOUC theme bootstrap, and iOS standalone PWA meta tags.
- `src/domain/officialDeckLoader.ts` & `src/main.tsx` — Loads all 1,112 official terms synchronously from the embedded bundle (zero runtime `fetch()` calls) and registers the service worker statically so repeat opens load identically offline, on weak WiFi, or online.
- `.github/workflows/pages.yml` — Automatically builds and deploys `dist/` to GitHub Pages on every push to `main`, release publication, or manual dispatch.
- `.github/workflows/ci.yml` — Runs `npm run lint`, `npm test`, `npm run build`, and verifies `dist/manifest.webmanifest`, `dist/sw.js`, and `dist/.nojekyll` on pushes and PRs.

## One-Time GitHub Setup

1. Push this repository to GitHub with `main` as the default branch.
2. In your GitHub repository, open **Settings → Pages**.
3. Under **Build and deployment → Source**, select **GitHub Actions**.
4. Push to `main` (or manually trigger **Actions → Deploy Krucco PWA to GitHub Pages → Run workflow**).
5. Your live PWA URL will appear in the workflow's `deploy` job summary (`https://<username>.github.io/<repo>/`).

## Installing on Your Phone

- **iPhone (Safari)**: Open the GitHub Pages URL → tap **Share** → **Add to Home Screen**.
- **Android (Chrome)**: Open the GitHub Pages URL → tap the **Install Krucco** prompt (or **Settings → Install Krucco** inside the app) or **⋮ → Install app**.
- **Offline Gym Use**: Open Krucco once while online; the service worker precaches the app and all 1,112 terms so study sessions, browsing, editing, and audio work with Airplane Mode enabled.
