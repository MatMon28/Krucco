import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

const ROOT_DIR = import.meta.dirname;

export default defineConfig(({command}) => {
  return {
    base: './',
    define:
      command === 'build'
        ? {
            'process.env.NODE_ENV': JSON.stringify('production'),
          }
        : undefined,
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'react-vendor',
                test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                priority: 20,
              },
            ],
          },
        },
      },
    },
    plugins: [
      {
        name: 'krucco-official-decks',
        resolveId(id: string) {
          if (id === 'virtual:krucco-official-decks') {
            return '\0virtual:krucco-official-decks';
          }
          return null;
        },
        load(id: string) {
          if (id !== '\0virtual:krucco-official-decks') {
            return null;
          }
          const deckFiles = {
            mag: path.resolve(ROOT_DIR, 'public/assets/aistudio/mag_german_english_vocab_951ec2a7.json'),
            wag: path.resolve(ROOT_DIR, 'public/assets/aistudio/wag_german_english_vocab_6e0f3446.json'),
            body: path.resolve(ROOT_DIR, 'public/assets/aistudio/body_conditioning_pain_german_english_f08eeb05.json'),
            hall: path.resolve(ROOT_DIR, 'public/assets/aistudio/gym_hall_cues_conditioning_german_english_ce79538b.json'),
          };
          for (const filePath of Object.values(deckFiles)) {
            this.addWatchFile(filePath);
          }
          const readJson = (filePath: string) => JSON.stringify(JSON.parse(fs.readFileSync(filePath, 'utf8')));
          return [
            `export const RAW_OFFICIAL_DECKS = {`,
            `  mag: ${readJson(deckFiles.mag)},`,
            `  wag: ${readJson(deckFiles.wag)},`,
            `  body: ${readJson(deckFiles.body)},`,
            `  hall: ${readJson(deckFiles.hall)},`,
            `};`,
          ].join('\n');
        },
      },
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        // All icons, HTML, CSS, JS, and self-hosted woff2 fonts are matched once by globPatterns below.
        // Keeping includeAssets empty prevents duplicate precache entries with conflicting revisions.
        includeAssets: [],
        manifest: {
          id: './',
          name: 'Krucco — German Gymnastics Flashcards',
          short_name: 'Krucco',
          description:
            'Minimalist offline-first German artistic gymnastics flashcards with authentic Anki spaced repetition.',
          theme_color: '#FAF8F8',
          background_color: '#FAF8F8',
          display: 'standalone',
          start_url: './',
          scope: './',
          icons: [
            {
              src: 'pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: ['assets/aistudio/**'],
          navigateFallback: 'index.html',
          ignoreURLParametersMatching: [/.*/],
          maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(ROOT_DIR, 'dist');
          const srcAssets = path.resolve(ROOT_DIR, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(ROOT_DIR, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
