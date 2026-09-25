import AsyncStorage from "@react-native-async-storage/async-storage";
import { parseLrc, parsePlainLyrics, type LyricsLine } from "./lyrics-parser";

export type LyricsTrack = { title: string; artist: string; album?: string; duration?: number };
export type LyricsResult = {
  lines: LyricsLine[];
  plainText: string;
  synced: boolean;
  provider: "LRCLIB";
};
type LrclibResponse = {
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
  trackName?: string;
  artistName?: string;
  duration?: number;
};
type PersistentLyricsEntry = { version: 3; savedAt: number; result: LyricsResult | null };

const lyricsCache = new Map<string, LyricsResult | null>();
// v3 deliberately prevents previously cached non-LRCLIB/local lyrics from being reused.
const CACHE_PREFIX = "one.lyrics.lrclib.v3.";
const NEGATIVE_CACHE_MAX_AGE = 12 * 60 * 60 * 1000;
const POSITIVE_CACHE_MAX_AGE = 180 * 24 * 60 * 60 * 1000;
const LRCLIB_CLIENT = "one/1.0 (https://github.com/onexxee-cpu/one)";
let lrclibLastRequestAt = 0;
let lrclibRetryAfter = 0;
let lrclibRequestQueue: Promise<void> = Promise.resolve();

function hash(value: string) {
  let result = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 16777619);
  }
  return (result >>> 0).toString(36);
}
function storageKey(key: string) { return `${CACHE_PREFIX}${hash(key)}`; }
function cacheKey(track: LyricsTrack) {
  return [track.artist, track.title, track.album ?? "", Math.round(track.duration ?? 0)].join("\u0000").toLowerCase();
}
function makeResult(value: string): LyricsResult | null {
  const syncedLines = parseLrc(value);
  if (syncedLines.length > 0) {
    return { lines: syncedLines, plainText: syncedLines.map((line) => line.text).join("\n"), synced: true, provider: "LRCLIB" };
  }
  const plainLines = parsePlainLyrics(value);
  if (plainLines.length === 0) return null;
  return { lines: plainLines, plainText: plainLines.map((line) => line.text).join("\n"), synced: false, provider: "LRCLIB" };
}
async function fetchLrclibJson<T>(url: string): Promise<T | null> {
  const precedingRequest = lrclibRequestQueue;
  let releaseQueue: (() => void) | undefined;
  lrclibRequestQueue = new Promise<void>((resolve) => { releaseQueue = resolve; });
  await precedingRequest;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    if (Date.now() < lrclibRetryAfter) return null;
    const delay = Math.max(0, 300 - (Date.now() - lrclibLastRequestAt));
    if (delay) await new Promise<void>((resolve) => setTimeout(resolve, delay));
    if (Date.now() < lrclibRetryAfter) return null;
    const response = await fetch(url, {
      headers: { "Lrclib-Client": LRCLIB_CLIENT },
      signal: controller.signal,
    });
    lrclibLastRequestAt = Date.now();
    if (response.status === 429) {
      const retryAfter = response.headers.get("Retry-After");
      const retryDelay = retryAfter && Number.isFinite(Number(retryAfter))
        ? Number(retryAfter) * 1000
        : retryAfter ? Math.max(0, Date.parse(retryAfter) - Date.now()) : 30_000;
      lrclibRetryAfter = Date.now() + retryDelay;
      return null;
    }
    if (!response.ok) return null;
    return await response.json() as T;
  } catch {
    lrclibLastRequestAt = Date.now();
    return null;
  } finally {
    clearTimeout(timeout);
    releaseQueue?.();
  }
}
async function readPersistentCache(key: string): Promise<{ found: boolean; result: LyricsResult | null }> {
  try {
    const storage = storageKey(key);
    const raw = await AsyncStorage.getItem(storage);
    if (!raw) return { found: false, result: null };
    const entry = JSON.parse(raw) as Partial<PersistentLyricsEntry>;
    const maxAge = entry.result ? POSITIVE_CACHE_MAX_AGE : NEGATIVE_CACHE_MAX_AGE;
    if (entry.version !== 3 || !Number.isFinite(entry.savedAt) || Date.now() - Number(entry.savedAt) > maxAge) {
      void AsyncStorage.removeItem(storage).catch(() => undefined);
      return { found: false, result: null };
    }
    if (entry.result?.provider === "LRCLIB" && Array.isArray(entry.result.lines)) {
      lyricsCache.set(key, entry.result as LyricsResult);
      return { found: true, result: entry.result as LyricsResult };
    }
    if (!entry.result) {
      lyricsCache.set(key, null);
      return { found: true, result: null };
    }
    void AsyncStorage.removeItem(storage).catch(() => undefined);
    return { found: false, result: null };
  } catch {
    return { found: false, result: null };
  }
}
async function savePersistentCache(key: string, result: LyricsResult | null) {
  const entry: PersistentLyricsEntry = { version: 3, savedAt: Date.now(), result };
  await AsyncStorage.setItem(storageKey(key), JSON.stringify(entry)).catch(() => undefined);
}
function normalizeForMatch(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
function bestLrclibMatch(items: LrclibResponse[], track: LyricsTrack) {
  const title = normalizeForMatch(track.title);
  const artist = normalizeForMatch(track.artist);
  const duration = track.duration ?? 0;
  return items.map((item) => {
    const candidateTitle = normalizeForMatch(item.trackName ?? "");
    const candidateArtist = normalizeForMatch(item.artistName ?? "");
    const titleMatches = candidateTitle === title || candidateTitle.includes(title) || title.includes(candidateTitle);
    const artistMatches = candidateArtist === artist || candidateArtist.includes(artist) || artist.includes(candidateArtist);
    const durationMatches = !duration || !item.duration || Math.abs(item.duration - duration) <= 8;
    const hasLyrics = Boolean(item.syncedLyrics?.trim() || item.plainLyrics?.trim());
    return {
      item,
      valid: titleMatches && artistMatches && durationMatches && hasLyrics,
      score: Number(titleMatches) * 2 + Number(artistMatches) * 2 + Number(durationMatches),
    };
  }).filter((item) => item.valid).sort((a, b) => b.score - a.score)[0]?.item;
}
async function lookupLrclib(track: LyricsTrack): Promise<LyricsResult | null> {
  const exactLookup = async (includeDuration: boolean) => {
    const params = new URLSearchParams({ artist_name: track.artist, track_name: track.title });
    if (track.album) params.set("album_name", track.album);
    if (includeDuration && track.duration && track.duration >= 1 && track.duration <= 3600) {
      params.set("duration", String(Math.round(track.duration)));
    }
    const payload = await fetchLrclibJson<LrclibResponse>(`https://lrclib.net/api/get?${params}`);
    return payload?.syncedLyrics ? makeResult(payload.syncedLyrics)
      : payload?.plainLyrics ? makeResult(payload.plainLyrics) : null;
  };
  // LRCLIB's exact endpoint uses a tight duration match; retry without it,
  // then search LRCLIB itself and choose the closest title/artist match.
  const exact = await exactLookup(true) ?? (track.duration ? await exactLookup(false) : null);
  if (exact) return exact;
  const params = new URLSearchParams({ q: `${track.artist} ${track.title}` });
  const items = await fetchLrclibJson<LrclibResponse[]>(`https://lrclib.net/api/search?${params}`);
  const match = Array.isArray(items) ? bestLrclibMatch(items, track) : undefined;
  return match?.syncedLyrics ? makeResult(match.syncedLyrics)
    : match?.plainLyrics ? makeResult(match.plainLyrics) : null;
}
export async function loadLyricsForTrack(track: LyricsTrack): Promise<LyricsResult | null> {
  const key = cacheKey(track);
  if (lyricsCache.has(key)) return lyricsCache.get(key) ?? null;
  const persisted = await readPersistentCache(key);
  if (persisted.found) return persisted.result;
  const result = await lookupLrclib(track);
  lyricsCache.set(key, result);
  await savePersistentCache(key, result);
  return result;
}
export function clearLyricsCache() { lyricsCache.clear(); }
export { getActiveLyricIndex, getLyricProgress, parseLrc, parsePlainLyrics } from "./lyrics-parser";
