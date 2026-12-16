import { normalizeGermanFolded, stripGermanArticle } from './search';

export type TypeAnswerVerdict = 'exact' | 'close' | 'mismatch';

export interface TypeAnswerDiffSegment {
  text: string;
  kind: 'match' | 'wrong' | 'missing';
}

export interface TypeAnswerResult {
  verdict: TypeAnswerVerdict;
  hint: string | null;
  matchedTarget: string;
  segments: TypeAnswerDiffSegment[];
  accuracyPct: number;
}

function normalizeWhitespace(input: string): string {
  return input.trim().replace(/\s+/g, ' ');
}

function splitAnswerCandidates(expected: string): string[] {
  const full = normalizeWhitespace(expected);
  if (!full) return [''];
  if (!full.includes('/')) return [full];

  const parts = full
    .split('/')
    .map((part) => normalizeWhitespace(part))
    .filter(Boolean);

  if (parts.length <= 1) return [full];
  // Include individual slash variants plus the full string in case user typed both
  return [...parts, full];
}

interface LcsDiff {
  segments: TypeAnswerDiffSegment[];
  matchedChars: number;
}

/**
 * Computes an Anki-style character-by-character diff using Longest Common Subsequence
 * (case-insensitive comparison for alignment, exact char equality for 'match').
 */
function computeCharDiff(typed: string, target: string): LcsDiff {
  const a = Array.from(typed);
  const b = Array.from(target);
  const m = a.length;
  const n = b.length;

  // Guard against extremely long inputs with a simple fallback
  if (m * n > 40_000) {
    if (typed === target) {
      return { segments: [{ text: typed, kind: 'match' }], matchedChars: n };
    }
    return {
      segments: [
        ...(typed ? [{ text: typed, kind: 'wrong' as const }] : []),
        ...(target ? [{ text: target, kind: 'missing' as const }] : []),
      ],
      matchedChars: 0,
    };
  }

  // DP table storing LCS length
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const raw: TypeAnswerDiffSegment[] = [];
  let i = 0;
  let j = 0;
  let matchedChars = 0;

  while (i < m && j < n) {
    if (a[i] === b[j]) {
      raw.push({ text: a[i], kind: 'match' });
      matchedChars += 1;
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      raw.push({ text: a[i], kind: 'wrong' });
      i += 1;
    } else {
      raw.push({ text: b[j], kind: 'missing' });
      j += 1;
    }
  }

  while (i < m) {
    raw.push({ text: a[i], kind: 'wrong' });
    i += 1;
  }
  while (j < n) {
    raw.push({ text: b[j], kind: 'missing' });
    j += 1;
  }

  // Merge consecutive segments of the same kind
  const merged: TypeAnswerDiffSegment[] = [];
  for (const seg of raw) {
    const prev = merged[merged.length - 1];
    if (prev && prev.kind === seg.kind) {
      prev.text += seg.text;
    } else {
      merged.push({ ...seg });
    }
  }

  return { segments: merged, matchedChars };
}

/**
 * Evaluates a user's typed answer against an official card answer (supporting slash-separated
 * synonyms like "der Barren / der Parallelbarren" and German umlaut/article nuances).
 */
export function evaluateTypedAnswer(
  rawTyped: string,
  rawExpected: string,
  isGermanTarget: boolean = true
): TypeAnswerResult {
  const typed = normalizeWhitespace(rawTyped);
  const candidates = splitAnswerCandidates(rawExpected);

  // Pick the best-matching candidate variant
  let bestTarget = candidates[0];
  let bestDiff = computeCharDiff(typed, bestTarget);
  let bestScore = -1;

  for (const candidate of candidates) {
    if (typed === candidate) {
      return {
        verdict: 'exact',
        hint: null,
        matchedTarget: candidate,
        segments: [{ text: candidate, kind: 'match' }],
        accuracyPct: 100,
      };
    }

    const diff = computeCharDiff(typed, candidate);
    const denom = Math.max(Array.from(typed).length, Array.from(candidate).length, 1);
    const score = diff.matchedChars / denom;
    if (score > bestScore) {
      bestScore = score;
      bestTarget = candidate;
      bestDiff = diff;
    }
  }

  const denom = Math.max(Array.from(typed).length, Array.from(bestTarget).length, 1);
  const accuracyPct = Math.round((bestDiff.matchedChars / denom) * 100);

  // Check if it's a close match (case, umlauts/ß, punctuation, or omitted German article)
  const foldedTyped = normalizeGermanFolded(typed);
  const foldedTarget = normalizeGermanFolded(bestTarget);

  if (foldedTyped.length > 0 && foldedTyped === foldedTarget) {
    const isCaseOnly = typed.toLowerCase() === bestTarget.toLowerCase();
    return {
      verdict: 'close',
      hint: isCaseOnly ? 'Check capitalization' : 'Check umlauts / spelling',
      matchedTarget: bestTarget,
      segments: bestDiff.segments,
      accuracyPct,
    };
  }

  if (isGermanTarget) {
    const strippedTyped = stripGermanArticle(typed);
    const strippedTarget = stripGermanArticle(bestTarget);
    if (strippedTyped.length > 0 && strippedTyped === strippedTarget) {
      return {
        verdict: 'close',
        hint: 'Check article (der / die / das)',
        matchedTarget: bestTarget,
        segments: bestDiff.segments,
        accuracyPct,
      };
    }
  }

  return {
    verdict: 'mismatch',
    hint: null,
    matchedTarget: bestTarget,
    segments: bestDiff.segments,
    accuracyPct,
  };
}
