import { parseBackupPayload } from './storage';
import type {
  BackupPayload,
  Card,
  CardNotesMap,
  CardOverridesMap,
  CardProgress,
  DailyStatsMap,
  DayRecord,
  RatingCounts,
} from './types';

export const SYNC_CODE_GZIP_PREFIX = 'KRUCCO1:';
export const SYNC_CODE_RAW_PREFIX = 'KRUCCO1U:';

export interface BackupMergeSummary {
  incomingProgressCount: number;
  updatedCardsCount: number;
  keptLocalCardsCount: number;
  updatedDaysCount: number;
  addedCustomCardsCount: number;
  addedNotesCount: number;
  addedOverridesCount: number;
  addedGymQuestionsCount: number;
  addedHiddenCount: number;
}

export interface BackupMergeResult {
  merged: BackupPayload;
  summary: BackupMergeSummary;
}

function isProgressNewer(incoming: CardProgress, local: CardProgress): boolean {
  const incTime = incoming.lastReviewedAt ?? 0;
  const locTime = local.lastReviewedAt ?? 0;
  if (incTime !== locTime) return incTime > locTime;
  if (incoming.reps !== local.reps) return incoming.reps > local.reps;
  if (incoming.intervalDays !== local.intervalDays) return incoming.intervalDays > local.intervalDays;
  if (incoming.lapses !== local.lapses) return incoming.lapses > local.lapses;
  return false;
}

function areProgressRecordsEqual(a: CardProgress, b: CardProgress): boolean {
  return (
    a.state === b.state &&
    a.stepIndex === b.stepIndex &&
    a.reps === b.reps &&
    a.easeFactor === b.easeFactor &&
    a.intervalDays === b.intervalDays &&
    a.dueAt === b.dueAt &&
    a.lapses === b.lapses &&
    a.lastReviewedAt === b.lastReviewedAt
  );
}

function mergeRatings(a?: RatingCounts, b?: RatingCounts): RatingCounts | undefined {
  if (!a && !b) return undefined;
  return {
    again: Math.max(a?.again ?? 0, b?.again ?? 0),
    hard: Math.max(a?.hard ?? 0, b?.hard ?? 0),
    good: Math.max(a?.good ?? 0, b?.good ?? 0),
    easy: Math.max(a?.easy ?? 0, b?.easy ?? 0),
  };
}

function mergeDayRecord(local: DayRecord | undefined, incoming: DayRecord): {
  record: DayRecord;
  changed: boolean;
} {
  if (!local) {
    return {
      record: {
        reviewed: incoming.reviewed,
        newLearned: incoming.newLearned,
        passed: incoming.passed,
        ...(typeof incoming.reviewCardsDone === 'number'
          ? { reviewCardsDone: incoming.reviewCardsDone }
          : {}),
        ...(incoming.studiedCardIds ? { studiedCardIds: [...new Set(incoming.studiedCardIds)] } : {}),
        ...(incoming.ratings ? { ratings: { ...incoming.ratings } } : {}),
      },
      changed: true,
    };
  }

  const localUnique = new Set(local.studiedCardIds ?? []);
  const incomingUnique = incoming.studiedCardIds ?? [];
  let addedUnique = false;
  for (const id of incomingUnique) {
    if (!localUnique.has(id)) {
      localUnique.add(id);
      addedUnique = true;
    }
  }
  const mergedUnique = localUnique.size > 0 ? Array.from(localUnique) : undefined;
  const mergedRatings = mergeRatings(local.ratings, incoming.ratings);
  const ratingsTotal = mergedRatings
    ? mergedRatings.again + mergedRatings.hard + mergedRatings.good + mergedRatings.easy
    : 0;
  const reviewed = Math.max(
    local.reviewed,
    incoming.reviewed,
    mergedUnique?.length ?? 0,
    ratingsTotal
  );
  const newLearned = Math.max(local.newLearned, incoming.newLearned);
  const passed = Math.max(local.passed, incoming.passed);
  const mergedReviewCardsDone =
    typeof local.reviewCardsDone === 'number' || typeof incoming.reviewCardsDone === 'number'
      ? Math.max(local.reviewCardsDone ?? 0, incoming.reviewCardsDone ?? 0)
      : undefined;

  const ratingsChanged =
    Boolean(mergedRatings) &&
    (!local.ratings ||
      mergedRatings!.again !== local.ratings.again ||
      mergedRatings!.hard !== local.ratings.hard ||
      mergedRatings!.good !== local.ratings.good ||
      mergedRatings!.easy !== local.ratings.easy);

  const changed =
    addedUnique ||
    reviewed !== local.reviewed ||
    newLearned !== local.newLearned ||
    passed !== local.passed ||
    mergedReviewCardsDone !== local.reviewCardsDone ||
    ratingsChanged;

  return {
    record: {
      reviewed,
      newLearned,
      passed,
      ...(mergedReviewCardsDone !== undefined ? { reviewCardsDone: mergedReviewCardsDone } : {}),
      ...(mergedUnique ? { studiedCardIds: mergedUnique } : {}),
      ...(mergedRatings ? { ratings: mergedRatings } : {}),
    },
    changed,
  };
}

/**
 * Deterministic, conflict-free merge of an incoming Krucco backup into the current device state.
 * Preserves local device settings (theme, font size, active scope) while keeping the freshest
 * per-card SRS progress, unioning daily streaks/activity, and combining custom words, notes,
 * card edits, hidden cards, and "Ask in the gym" bookmarks from both devices.
 */
export function mergeBackupPayloads(
  local: BackupPayload,
  incoming: BackupPayload
): BackupMergeResult {
  const mergedProgress: Record<string, CardProgress> = { ...local.progress };
  let updatedCardsCount = 0;
  let keptLocalCardsCount = 0;

  const incomingProgressEntries = Object.entries(incoming.progress);
  for (const [cardId, incProg] of incomingProgressEntries) {
    const locProg = mergedProgress[cardId];
    if (!locProg) {
      mergedProgress[cardId] = incProg;
      updatedCardsCount += 1;
    } else if (isProgressNewer(incProg, locProg)) {
      mergedProgress[cardId] = incProg;
      updatedCardsCount += 1;
    } else if (!areProgressRecordsEqual(locProg, incProg)) {
      keptLocalCardsCount += 1;
    }
  }

  const mergedDailyStats: DailyStatsMap = { ...local.dailyStats };
  let updatedDaysCount = 0;
  for (const [dateKey, incDay] of Object.entries(incoming.dailyStats)) {
    const res = mergeDayRecord(mergedDailyStats[dateKey], incDay);
    mergedDailyStats[dateKey] = res.record;
    if (res.changed) updatedDaysCount += 1;
  }

  const customById = new Map<string, Card>();
  for (const c of local.customCards) {
    customById.set(c.id, c);
  }
  let addedCustomCardsCount = 0;
  for (const c of incoming.customCards) {
    if (!customById.has(c.id)) {
      customById.set(c.id, c);
      addedCustomCardsCount += 1;
    }
  }

  const mergedNotes: CardNotesMap = { ...(local.cardNotes ?? {}) };
  let addedNotesCount = 0;
  for (const [cardId, note] of Object.entries(incoming.cardNotes ?? {})) {
    const trimmed = note.trim();
    if (!trimmed) continue;
    if (!mergedNotes[cardId]) {
      mergedNotes[cardId] = trimmed;
      addedNotesCount += 1;
    }
  }

  const mergedOverrides: CardOverridesMap = { ...(local.cardOverrides ?? {}) };
  let addedOverridesCount = 0;
  for (const [cardId, ov] of Object.entries(incoming.cardOverrides ?? {})) {
    if (!mergedOverrides[cardId]) {
      mergedOverrides[cardId] = ov;
      addedOverridesCount += 1;
    }
  }

  const localHiddenSet = new Set(local.hiddenCardIds ?? []);
  let addedHiddenCount = 0;
  for (const id of incoming.hiddenCardIds ?? []) {
    if (!localHiddenSet.has(id)) {
      localHiddenSet.add(id);
      addedHiddenCount += 1;
    }
  }

  const localGymSet = new Set(local.gymQuestionCardIds ?? []);
  let addedGymQuestionsCount = 0;
  for (const id of incoming.gymQuestionCardIds ?? []) {
    if (!localGymSet.has(id)) {
      localGymSet.add(id);
      addedGymQuestionsCount += 1;
    }
  }

  return {
    merged: {
      version: 1,
      app: 'Krucco',
      exportedAt: new Date().toISOString(),
      settings: local.settings,
      progress: mergedProgress,
      dailyStats: mergedDailyStats,
      customCards: Array.from(customById.values()),
      hiddenCardIds: Array.from(localHiddenSet),
      cardNotes: mergedNotes,
      gymQuestionCardIds: Array.from(localGymSet),
      cardOverrides: mergedOverrides,
    },
    summary: {
      incomingProgressCount: incomingProgressEntries.length,
      updatedCardsCount,
      keptLocalCardsCount,
      updatedDaysCount,
      addedCustomCardsCount,
      addedNotesCount,
      addedOverridesCount,
      addedGymQuestionsCount,
      addedHiddenCount,
    },
  };
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const normalized = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function gzipBytes(input: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream('gzip');
  const writer = cs.writable.getWriter();
  const copy = new Uint8Array(input.byteLength);
  copy.set(input);
  await writer.write(copy);
  await writer.close();
  const buf = await new Response(cs.readable).arrayBuffer();
  return new Uint8Array(buf);
}

async function gunzipBytes(input: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('gzip');
  const writer = ds.writable.getWriter();
  const copy = new Uint8Array(input.byteLength);
  copy.set(input);
  await writer.write(copy);
  await writer.close();
  const buf = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(buf);
}

export function isSyncCode(raw: string): boolean {
  const trimmed = raw.trim();
  return trimmed.startsWith(SYNC_CODE_GZIP_PREFIX) || trimmed.startsWith(SYNC_CODE_RAW_PREFIX);
}

/**
 * Encodes a BackupPayload into a compact, copy-pasteable sync code (`KRUCCO1:...`).
 * Uses native gzip CompressionStream when available, with a graceful raw fallback.
 */
export async function encodeSyncCode(
  payload: BackupPayload,
  forceUncompressed = false
): Promise<string> {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(payload));
  if (!forceUncompressed && typeof CompressionStream === 'function') {
    try {
      const compressed = await gzipBytes(jsonBytes);
      return `${SYNC_CODE_GZIP_PREFIX}${bytesToBase64Url(compressed)}`;
    } catch {
      // Fall through to raw encoding
    }
  }
  return `${SYNC_CODE_RAW_PREFIX}${bytesToBase64Url(jsonBytes)}`;
}

/**
 * Parses either a plain Krucco JSON backup OR a copy-paste `KRUCCO1:` / `KRUCCO1U:` sync code.
 */
export async function parseBackupOrSyncCode(rawInput: string): Promise<{
  payload: BackupPayload | null;
  error: string | null;
}> {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { payload: null, error: 'Paste a Krucco sync code or select a backup file first.' };
  }

  if (trimmed.startsWith(SYNC_CODE_GZIP_PREFIX)) {
    const encoded = trimmed.slice(SYNC_CODE_GZIP_PREFIX.length).replace(/\s+/g, '');
    if (!encoded) {
      return { payload: null, error: 'This sync code looks incomplete.' };
    }
    if (typeof DecompressionStream !== 'function') {
      return {
        payload: null,
        error: 'This browser cannot decompress sync codes. Use a .json backup file instead.',
      };
    }
    try {
      const compressed = base64UrlToBytes(encoded);
      const rawBytes = await gunzipBytes(compressed);
      const jsonText = new TextDecoder().decode(rawBytes);
      return parseBackupPayload(jsonText);
    } catch {
      return {
        payload: null,
        error: 'Could not read sync code. Make sure the entire KRUCCO1:... code was copied.',
      };
    }
  }

  if (trimmed.startsWith(SYNC_CODE_RAW_PREFIX)) {
    const encoded = trimmed.slice(SYNC_CODE_RAW_PREFIX.length).replace(/\s+/g, '');
    if (!encoded) {
      return { payload: null, error: 'This sync code looks incomplete.' };
    }
    try {
      const rawBytes = base64UrlToBytes(encoded);
      const jsonText = new TextDecoder().decode(rawBytes);
      return parseBackupPayload(jsonText);
    } catch {
      return {
        payload: null,
        error: 'Could not read sync code. Make sure the entire KRUCCO1U:... code was copied.',
      };
    }
  }

  return parseBackupPayload(trimmed);
}

/**
 * Formats an ISO backup timestamp into a quiet relative label for Settings.
 */
export function formatRelativeBackupTime(
  isoTimestamp: string | null,
  nowMs: number = Date.now()
): string {
  if (!isoTimestamp) return 'Not backed up yet';
  const ts = Date.parse(isoTimestamp);
  if (!Number.isFinite(ts)) return 'Not backed up yet';
  const diffMs = Math.max(0, nowMs - ts);
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Yesterday';
  return `${diffDays}d ago`;
}
