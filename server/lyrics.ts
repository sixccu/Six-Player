import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { lyricsCache } from "../drizzle/schema";
import { parseLrc, parsePlainLyrics, type LyricsLine } from "../lib/lyrics-parser";
import { getDb } from "./db";

export type LyricsTrack = { title: string; artist: string; album?: string; duration?: number };
export type LyricsResult = {
  lines: LyricsLine[];
  /** Plain Lyrics returned by LRCLIB, retained even when the synchronized version is displayed. */
  plainText: string;
  /** Original LRC text, including timestamps, when LRCLIB has a synchronized version. */
  syncedText: string | null;
  synced: boolean;
  provider: "LRCLIB";
};

type LrclibResponse = {
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
};
export type StoredLyrics = {
  plainLyrics: string | null;
  syncedLyrics: string | null;
  cachedAt: number;
  found: boolean;
};
export type LyricsCacheStore = {
  get(key: string): Promise<StoredLyrics | null>;
  set(key: string, track: LyricsTrack, entry: StoredLyrics): Promise<void>;
};

const NEGATIVE_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const POSITIVE_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const LRCLIB_CLIENT = "one/1.0 (https://github.com/onexxee-cpu/one)";
const memoryCache = new Map<string, StoredLyrics>();
const inFlightLookups = new Map<string, Promise<LyricsResult | null>>();
let lrclibLastRequestAt = 0;
let lrclibRetryAfter = 0;
let lrclibRequestQueue: Promise<void> = Promise.resolve();

class LyricsServiceError extends Error {
  constructor(message: string, readonly retryable = false, readonly status?: number) { super(message); }
}

export class LyricsPersistenceError extends Error {
  constructor(message: string) { super(message); }
}

const mysqlLyricsStore: LyricsCacheStore = {
  async get(key) {
    const db = await getDb();
    if (!db) throw new LyricsPersistenceError("O cache permanente de letras precisa de DATABASE_URL configurada no servidor.");
    const rows = await db.select().from(lyricsCache).where(eq(lyricsCache.cacheKey, key)).limit(1);
    const row = rows[0];
    if (!row) return null;
    return {
      plainLyrics: row.plainLyrics,
      syncedLyrics: row.syncedLyrics,
      cachedAt: new Date(row.cachedAt).getTime(),
      found: row.found === 1,
    };
  },
  async set(key, track, entry) {
    const db = await getDb();
    if (!db) throw new LyricsPersistenceError("O cache permanente de letras precisa de DATABASE_URL configurada no servidor.");
    const cachedAt = new Date(entry.cachedAt);
    const values = {
      cacheKey: key,
      trackTitle: track.title.trim(),
      artistName: track.artist.trim(),
      albumName: track.album?.trim() || null,
      durationSeconds: Math.round(track.duration ?? 0),
      plainLyrics: entry.plainLyrics,
      syncedLyrics: entry.syncedLyrics,
      found: entry.found ? 1 : 0,
      cachedAt,
    };
    await db.insert(lyricsCache).values(values).onDuplicateKeyUpdate({
      set: {
        trackTitle: values.trackTitle,
        artistName: values.artistName,
        albumName: values.albumName,
        durationSeconds: values.durationSeconds,
        plainLyrics: values.plainLyrics,
        syncedLyrics: values.syncedLyrics,
        found: values.found,
        cachedAt,
      },
    });
  },
};

function normalizeForMatch(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
function hasKnownArtist(value: string) {
  const artist = normalizeForMatch(value);
  return Boolean(artist) && !["artista desconhecido", "unknown artist", "desconhecido", "unknown", "n a"].includes(artist);
}
function cacheKey(track: LyricsTrack) {
  // Normalize durations into five-second buckets: close reports for the same
  // audio file share a cache entry, while distinct edits/remasters do not.
  const durationBucket = Number.isFinite(track.duration) && (track.duration ?? 0) > 0
    ? String(Math.floor((track.duration ?? 0) / 5) * 5)
    : "";
  const identity = [track.artist, track.title, track.album ?? ""]
    .map((part) => normalizeForMatch(String(part))).concat(durationBucket).join("\u0000");
  return createHash("sha256").update(identity).digest("hex");
}
function cacheEntryIsFresh(entry: StoredLyrics) {
  const ttl = entry.found ? POSITIVE_CACHE_TTL_MS : NEGATIVE_CACHE_TTL_MS;
  return Date.now() - entry.cachedAt < ttl;
}
function makeResult(entry: Pick<StoredLyrics, "plainLyrics" | "syncedLyrics">): LyricsResult | null {
  const plainText = entry.plainLyrics?.trim() ?? "";
  const syncedText = entry.syncedLyrics?.trim() ?? "";
  const syncedLines = syncedText ? parseLrc(syncedText) : [];
  const plainLines = plainText ? parsePlainLyrics(plainText) : [];
  const lines = syncedLines.length > 0 ? syncedLines : plainLines;
  if (lines.length === 0) return null;
  return {
    lines,
    plainText,
    syncedText: syncedLines.length > 0 ? syncedText : null,
    synced: syncedLines.length > 0,
    provider: "LRCLIB",
  };
}
function retryDelayMs(retryAfter: string | null) {
  if (!retryAfter) return 30_000;
  const seconds = Number(retryAfter);
  return Number.isFinite(seconds) ? Math.max(1_000, seconds * 1000) : Math.max(1_000, Date.parse(retryAfter) - Date.now());
}

async function fetchLrclibJson<T>(url: string): Promise<T | null> {
  const precedingRequest = lrclibRequestQueue;
  let releaseQueue: (() => void) | undefined;
  lrclibRequestQueue = new Promise<void>((resolve) => { releaseQueue = resolve; });
  await precedingRequest;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    if (Date.now() < lrclibRetryAfter) {
      const seconds = Math.ceil((lrclibRetryAfter - Date.now()) / 1000);
      throw new LyricsServiceError(`O LRCLIB pediu uma pausa. Tente novamente em ${seconds} s.`);
    }
    const delay = Math.max(0, 300 - (Date.now() - lrclibLastRequestAt));
    if (delay) await new Promise<void>((resolve) => setTimeout(resolve, delay));
    if (Date.now() < lrclibRetryAfter) throw new LyricsServiceError("O LRCLIB pediu uma pausa por excesso de consultas. Tente novamente em instantes.");
    const response = await fetch(url, { headers: { "Lrclib-Client": LRCLIB_CLIENT }, signal: controller.signal });
    lrclibLastRequestAt = Date.now();
    if (response.status === 404) return null;
    if (response.status === 429) {
      lrclibRetryAfter = Date.now() + retryDelayMs(response.headers.get("Retry-After"));
      throw new LyricsServiceError("O LRCLIB limitou temporariamente as consultas. Tente novamente em instantes.");
    }
    if (response.status === 520) {
      throw new LyricsServiceError("O LRCLIB retornou HTTP 520 (falha temporária da borda/origem, não o código de rate limit 429). Tentaremos novamente em instantes.", true, 520);
    }
    if (!response.ok) throw new LyricsServiceError(`O LRCLIB respondeu com erro HTTP ${response.status}.`, response.status >= 500, response.status);
    return await response.json() as T;
  } catch (error) {
    lrclibLastRequestAt = Date.now();
    if (error instanceof LyricsServiceError) throw error;
    if (controller.signal.aborted) throw new LyricsServiceError("O LRCLIB demorou demais para responder. Tente novamente.", true);
    throw new LyricsServiceError("O servidor não conseguiu conectar ao LRCLIB. Tente novamente.", true);
  } finally {
    clearTimeout(timeout);
    releaseQueue?.();
  }
}

function bestLrclibResults(items: LrclibResponse[], track: LyricsTrack) {
  const title = normalizeForMatch(track.title);
  const artist = hasKnownArtist(track.artist) ? normalizeForMatch(track.artist) : "";
  const duration = track.duration ?? 0;
  const matches = items.flatMap((item) => {
    const candidateTitle = normalizeForMatch(item.trackName ?? "");
    const candidateArtist = normalizeForMatch(item.artistName ?? "");
    const titleMatches = Boolean(title) && (candidateTitle === title || candidateTitle.includes(title) || title.includes(candidateTitle));
    const artistMatches = !artist || candidateArtist === artist || candidateArtist.includes(artist) || artist.includes(candidateArtist);
    const durationDifference = duration && item.duration ? Math.abs(item.duration - duration) : 0;
    const parsed = makeResult({ plainLyrics: item.plainLyrics ?? null, syncedLyrics: item.syncedLyrics ?? null });
    if (!titleMatches || !artistMatches || !parsed) return [];
    const score = Number(candidateTitle === title) * 5 + Number(Boolean(artist) && candidateArtist === artist) * 4
      + (durationDifference ? Math.max(0, 3 - durationDifference / 10) : 1);
    return [{ plainLyrics: item.plainLyrics?.trim() || null, syncedLyrics: parsed.synced ? item.syncedLyrics?.trim() || null : null, score }];
  }).sort((a, b) => b.score - a.score);
  return {
    syncedLyrics: matches.find((match) => match.syncedLyrics)?.syncedLyrics ?? null,
    plainLyrics: matches.find((match) => match.plainLyrics)?.plainLyrics ?? null,
  };
}

async function lookupLrclib(track: LyricsTrack): Promise<Pick<StoredLyrics, "plainLyrics" | "syncedLyrics">> {
  const title = track.title.trim();
  const artist = track.artist.trim();
  let exactPlain: string | null = null;

  if (hasKnownArtist(artist)) {
    const exactLookup = async (includeDuration: boolean) => {
      const params = new URLSearchParams({ artist_name: artist, track_name: title });
      if (track.album?.trim()) params.set("album_name", track.album.trim());
      if (includeDuration && track.duration && track.duration >= 1 && track.duration <= 3600) params.set("duration", String(Math.round(track.duration)));
      return fetchLrclibJson<LrclibResponse>(`https://lrclib.net/api/get?${params}`);
    };
    let exact: LrclibResponse | null = null;
    let exactLookupFailed = false;
    try {
      exact = await exactLookup(true);
    } catch (error) {
      // LRCLIB's /api/get may return a transient Cloudflare 520 while /api/search
      // remains healthy; keep searching instead of repeating the failing route.
      if (!(error instanceof LyricsServiceError) || !error.retryable) throw error;
      exactLookupFailed = true;
    }
    if (exact?.syncedLyrics?.trim() && makeResult({ plainLyrics: exact.plainLyrics ?? null, syncedLyrics: exact.syncedLyrics })) {
      return { plainLyrics: exact.plainLyrics?.trim() || null, syncedLyrics: exact.syncedLyrics.trim() };
    }
    if (exact?.plainLyrics?.trim()) exactPlain = exact.plainLyrics.trim();
    if (!exact?.syncedLyrics?.trim() && !exact?.plainLyrics?.trim() && track.duration && !exactLookupFailed) {
      exact = await exactLookup(false);
      if (exact?.syncedLyrics?.trim() && makeResult({ plainLyrics: exact.plainLyrics ?? null, syncedLyrics: exact.syncedLyrics })) {
        return { plainLyrics: exact.plainLyrics?.trim() || exactPlain, syncedLyrics: exact.syncedLyrics.trim() };
      }
      if (!exactPlain && exact?.plainLyrics?.trim()) exactPlain = exact.plainLyrics.trim();
    }
  }

  const search = async (params: URLSearchParams) => {
    const items = await fetchLrclibJson<LrclibResponse[]>(`https://lrclib.net/api/search?${params}`);
    return Array.isArray(items) ? bestLrclibResults(items, track) : { syncedLyrics: null, plainLyrics: null };
  };
  const structuredParams = new URLSearchParams({ track_name: title });
  if (hasKnownArtist(artist)) structuredParams.set("artist_name", artist);
  if (track.album?.trim()) structuredParams.set("album_name", track.album.trim());
  let results = await search(structuredParams);
  if (results.syncedLyrics) return { plainLyrics: results.plainLyrics ?? exactPlain, syncedLyrics: results.syncedLyrics };

  const keywords = [hasKnownArtist(artist) ? artist : "", title].filter(Boolean).join(" ");
  if (keywords) {
    const broadResults = await search(new URLSearchParams({ q: keywords }));
    if (broadResults.syncedLyrics) return { plainLyrics: broadResults.plainLyrics ?? results.plainLyrics ?? exactPlain, syncedLyrics: broadResults.syncedLyrics };
    if (!results.plainLyrics) results = broadResults;
  }
  return { plainLyrics: results.plainLyrics ?? exactPlain, syncedLyrics: null };
}

async function lookupWithTransientRetry(track: LyricsTrack) {
  try {
    return await lookupLrclib(track);
  } catch (error) {
    if (!(error instanceof LyricsServiceError) || !error.retryable) throw error;
    await new Promise<void>((resolve) => setTimeout(resolve, 800));
    return lookupLrclib(track);
  }
}

export async function loadServerLyricsForTrack(track: LyricsTrack, store: LyricsCacheStore = mysqlLyricsStore): Promise<LyricsResult | null> {
  const title = track.title.trim();
  if (!title) return null;
  const key = cacheKey({ ...track, title });
  const memoryEntry = memoryCache.get(key);
  if (memoryEntry && cacheEntryIsFresh(memoryEntry)) return makeResult(memoryEntry);
  const inFlight = inFlightLookups.get(key);
  if (inFlight) return inFlight;

  const lookup = (async () => {
    const stored = await store.get(key);
    if (stored && cacheEntryIsFresh(stored)) {
      memoryCache.set(key, stored);
      return makeResult(stored);
    }

    const found = await lookupWithTransientRetry({ ...track, title });
    const entry: StoredLyrics = {
      ...found,
      found: Boolean(found.plainLyrics || found.syncedLyrics),
      cachedAt: Date.now(),
    };
    // Persist before responding: neither a successful nor an empty result is
    // reported as cached until it has safely reached durable storage.
    await store.set(key, { ...track, title }, entry);
    memoryCache.set(key, entry);
    return makeResult(entry);
  })();
  inFlightLookups.set(key, lookup);
  try {
    return await lookup;
  } finally {
    if (inFlightLookups.get(key) === lookup) inFlightLookups.delete(key);
  }
}

export function clearServerLyricsMemoryCache() {
  memoryCache.clear();
  inFlightLookups.clear();
  lrclibLastRequestAt = 0;
  lrclibRetryAfter = 0;
  lrclibRequestQueue = Promise.resolve();
}
