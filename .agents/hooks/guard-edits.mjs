import fs from 'node:fs';
import path from 'node:path';

const raw = fs.readFileSync(0, 'utf8').trim();
const payload = raw ? JSON.parse(raw) : {};
const args = payload?.toolCall?.args || {};
const editedPath = String(
  args.Path || args.path || args.TargetFile || args.file_path || ''
).replace(/\\/g, '/');

const repoRoot =
  payload?.cwd ||
  path.resolve(
    path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')),
    '../..'
  );

const RAW_PALETTE_RE =
  /\b(?:bg|text|border|ring|fill|stroke)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/g;

const FORBIDDEN_DIALOG_RE = /\bwindow\.(?:alert|confirm|prompt)\s*\(/g;

const SUPPRESSION_RE = new RegExp(
  [
    '@ts-' + 'ignore',
    '@ts-' + 'expect-error',
    'eslint-' + 'disable',
    ':\\s*' + 'any\\b',
    '\\bas\\s+' + 'any\\b',
  ].join('|'),
  'g'
);

function checkComponentTokens(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  const rel = path.relative(repoRoot, filePath).replace(/\\/g, '/');

  const paletteMatches = [...new Set(content.match(RAW_PALETTE_RE) ?? [])];
  if (paletteMatches.length > 0) {
    console.error(
      `Raw Tailwind palette colour class(es) in ${rel}: ${paletteMatches.join(', ')}\n` +
        `Use Krucco Style 3 semantic CSS variables (var(--bg-canvas), var(--bg-surface), var(--accent), .rating-btn-*) instead.`
    );
    process.exit(1);
  }

  if (/font-family\s*:/.test(content) || /\bfont-\[/.test(content)) {
    console.error(
      `Hardcoded font-family in ${rel}: inherit Krucco's font utilities (font-display, font-mono-num) from src/index.css.`
    );
    process.exit(1);
  }
}

function checkDomainLayer(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  const rel = path.relative(repoRoot, filePath).replace(/\\/g, '/');

  if (/from\s+['"](?:react|react-dom|lucide-react|\.\.\/components\/)/.test(content)) {
    console.error(
      `Domain layer violation in ${rel}: src/domain/ must remain pure TypeScript with zero React/UI imports.`
    );
    process.exit(1);
  }
}

function checkForbiddenDialogs(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  const rel = path.relative(repoRoot, filePath).replace(/\\/g, '/');

  const matches = content.match(FORBIDDEN_DIALOG_RE) ?? [];
  if (matches.length > 0) {
    console.error(
      `Forbidden browser dialog in ${rel}: ${[...new Set(matches)].join(', ')}\n` +
        `Use inline confirmations or modals instead of window.alert/confirm/prompt.`
    );
    process.exit(1);
  }
}

function checkSuppressions(filePath) {
  if (!fs.existsSync(filePath)) return;
  const rel = path.relative(repoRoot, filePath).replace(/\\/g, '/');
  const content = fs.readFileSync(filePath, 'utf8');
  const matches = content.match(SUPPRESSION_RE) ?? [];
  if (matches.length > 0) {
    console.error(
      `Anti-cheating suppression violation in ${rel}: found ${matches.length} suppression(s): ${[...new Set(matches)].join(', ')}\n` +
        `Remove @ts-ignore, @ts-expect-error, eslint-disable, ': any', and 'as any' instead of silencing checks.`
    );
    process.exit(1);
  }
}

try {
  if (editedPath) {
    const normalizedPath = editedPath.replace(/\\/g, '/');
    const resolved = path.isAbsolute(normalizedPath)
      ? normalizedPath
      : path.resolve(repoRoot, normalizedPath);
    const rel = path.relative(repoRoot, resolved).replace(/\\/g, '/');

    if (/^src\/components\/.*\.(?:tsx|ts)$/.test(rel) || rel === 'src/App.tsx') {
      checkComponentTokens(resolved);
    }
    if (/^src\/domain\/.*\.ts$/.test(rel)) {
      checkDomainLayer(resolved);
    }
    if (/^src\/.*\.(?:tsx|ts)$/.test(rel)) {
      checkForbiddenDialogs(resolved);
    }
    if (/^src\/.*\.(?:tsx|ts)$/.test(rel) || rel === 'vite.config.ts') {
      checkSuppressions(resolved);
    }
  }
  process.stdout.write('{}\n');
} catch (err) {
  const msg = err?.stderr?.toString() || err?.message || String(err);
  console.error(msg);
  process.exit(1);
}
