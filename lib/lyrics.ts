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
  albumName?: string;
  duration?: number;
};
type PersistentLyricsEntry = { version: 4; savedAt: number; result: LyricsResult };

class LyricsServiceError extends Error {
  constructor(message: string, readonly retryable = false, readonly trySearchFallback = false) { super(message); }
}

const lyricsCache = new Map<string, LyricsResult>();
const inFlightLookups = new Map<string, Promise<LyricsResult | null>>();
// v4 avoids stale/negative entries and results from the earlier lookup behavior.
const CACHE_PREFIX = "one.lyrics.lrclib.v4.";
const SYNCED_CACHE_MAX_AGE = 90 * 24 * 60 * 60 * 1000;
const PLAIN_CACHE_MAX_AGE = 24 * 60 * 60 * 1000;
const LRCLIB_CLIENT = "one/1.0 (https://github.com/onexxee-cpu/one)";
const TRANSIENT_FETCH_ATTEMPTS = 3;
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
function makeResult(lines: LyricsLine[], synced: boolean): LyricsResult | null {
  if (lines.length === 0) return null;
  return { lines, plainText: lines.map((line) => line.text).join("\n"), synced, provider: "LRCLIB" };
}
function syncedResult(value?: string | null) {
  if (!value?.trim()) return null;
  return makeResult(parseLrc(value), true);
}
function plainResult(value?: string | null) {
  if (!value?.trim()) return null;
  return makeResult(parsePlainLyrics(value), false);
}
function responseResults(item: LrclibResponse) {
  return {
    synced: syncedResult(item.syncedLyrics),
    plain: plainResult(item.plainLyrics),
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
  try {
    let lastTransientError: LyricsServiceError | undefined;
    for (let attempt = 0; attempt < TRANSIENT_FETCH_ATTEMPTS; attempt += 1) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12_000);
      try {
        if (Date.now() < lrclibRetryAfter) {
          const seconds = Math.ceil((lrclibRetryAfter - Date.now()) / 1000);
          throw new LyricsServiceError(`O LRCLIB pediu uma pausa. Tente novamente em ${seconds} s.`);
        }
        const minimumGap = Math.max(0, 300 - (Date.now() - lrclibLastRequestAt));
        if (minimumGap) await new Promise<void>((resolve) => setTimeout(resolve, minimumGap));
        if (Date.now() < lrclibRetryAfter) {
          throw new LyricsServiceError("O LRCLIB pediu uma pausa por excesso de consultas. Tente novamente em instantes.");
        }
        const response = await fetch(url, {
          headers: { "Lrclib-Client": LRCLIB_CLIENT },
          signal: controller.signal,
        });
        lrclibLastRequestAt = Date.now();
        if (response.status === 404) return null;
        if (response.status === 429) {
          lrclibRetryAfter = Date.now() + retryDelayMs(response.headers.get("Retry-After"));
          throw new LyricsServiceError("O LRCLIB limitou temporariamente as consultas. Tente novamente em instantes.");
        }
        if (!response.ok) {
          const transientServerError = response.status >= 500 || response.status === 408 || response.status === 425;
          throw new LyricsServiceError(`O LRCLIB respondeu com erro HTTP ${response.status}.`, transientServerError, transientServerError);
        }
        return await response.json() as T;
      } catch (error) {
        lrclibLastRequestAt = Date.now();
        const normalizedError = error instanceof LyricsServiceError
          ? error
          : new LyricsServiceError(
            controller.signal.aborted
              ? "O LRCLIB demorou demais para responder. Tente novamente."
              : "Não foi possível conectar ao LRCLIB. Verifique a conexão e tente novamente.",
            true,
          );
        if (!normalizedError.retryable || attempt === TRANSIENT_FETCH_ATTEMPTS - 1) throw normalizedError;
        lastTransientError = normalizedError;
        await new Promise<void>((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
      } finally {
        clearTimeout(timeout);
      }
    }
    throw lastTransientError ?? new LyricsServiceError("Não foi possível consultar o LRCLIB. Tente novamente.", true);
  } finally {
    releaseQueue?.();
  }
}
async function readPersistentCache(key: string): Promise<LyricsResult | null> {
  try {
    const storage = storageKey(key);
    const raw = await AsyncStorage.getItem(storage);
    if (!raw) return null;
    const entry = JSON.parse(raw) as Partial<PersistentLyricsEntry>;
    const maxAge = entry.result?.synced ? SYNCED_CACHE_MAX_AGE : PLAIN_CACHE_MAX_AGE;
    if (entry.version !== 4 || !Number.isFinite(entry.savedAt) || Date.now() - Number(entry.savedAt) > maxAge
      || entry.result?.provider !== "LRCLIB" || !Array.isArray(entry.result.lines) || entry.result.lines.length === 0) {
      void AsyncStorage.removeItem(storage).catch(() => undefined);
      return null;
    }
    return entry.result as LyricsResult;
  } catch {
    return null;
  }
}
async function savePersistentCache(key: string, result: LyricsResult) {
  const entry: PersistentLyricsEntry = { version: 4, savedAt: Date.now(), result };
  await AsyncStorage.setItem(storageKey(key), JSON.stringify(entry)).catch(() => undefined);
}
function normalizeForMatch(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
function hasKnownArtist(value: string) {
  const artist = normalizeForMatch(value);
  return Boolean(artist) && !["artista desconhecido", "unknown artist", "desconhecido", "unknown", "n a"].includes(artist);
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
    const hasLyrics = Boolean(item.syncedLyrics?.trim() || item.plainLyrics?.trim());
    if (!titleMatches || !artistMatches || !hasLyrics) return [];
    const parsed = responseResults(item);
    if (!parsed.synced && !parsed.plain) return [];
    const score = Number(candidateTitle === title) * 5 + Number(Boolean(artist) && candidateArtist === artist) * 4
      + (durationDifference ? Math.max(0, 3 - durationDifference / 10) : 1);
    return [{ ...parsed, score }];
  }).sort((a, b) => b.score - a.score);
  return {
    synced: matches.find((match) => match.synced)?.synced ?? null,
    plain: matches.find((match) => match.plain)?.plain ?? null,
  };
}
async function lookupLrclib(track: LyricsTrack): Promise<LyricsResult | null> {
  const title = track.title.trim();
  const artist = track.artist.trim();
  if (!title) return null;
  let exactPlain: LyricsResult | null = null;
  let exactLookupFailure: LyricsServiceError | null = null;
  let searchFailure: LyricsServiceError | null = null;

  // /api/get is the most precise lookup, but it can return only plain text;
  // retain that as a fallback while searching LRCLIB for a timed version.
  if (hasKnownArtist(artist)) {
    const exactLookup = async (includeDuration: boolean) => {
      const params = new URLSearchParams({ artist_name: artist, track_name: title });
      if (track.album?.trim()) params.set("album_name", track.album.trim());
      if (includeDuration && track.duration && track.duration >= 1 && track.duration <= 3600) {
        params.set("duration", String(Math.round(track.duration)));
      }
      return fetchLrclibJson<LrclibResponse>(`https://lrclib.net/api/get?${params}`);
    };
    const tryExactLookup = async (includeDuration: boolean) => {
      try {
        return await exactLookup(includeDuration);
      } catch (error) {
        if (!(error instanceof LyricsServiceError) || !error.trySearchFallback) throw error;
        exactLookupFailure = error;
        return null;
      }
    };
    let exact = await tryExactLookup(true);
    let parsed = exact ? responseResults(exact) : null;
    if (parsed?.synced) return parsed.synced;
    if (parsed?.plain) exactPlain = parsed.plain;
    // Retry without duration when the local duration is rounded or does not match LRCLIB.
    if (!parsed?.synced && !parsed?.plain && track.duration && !exactLookupFailure) {
      exact = await tryExactLookup(false);
      parsed = exact ? responseResults(exact) : null;
      if (parsed?.synced) return parsed.synced;
      if (!exactPlain && parsed?.plain) exactPlain = parsed.plain;
    }
  }

  const search = async (params: URLSearchParams) => {
    try {
      const items = await fetchLrclibJson<LrclibResponse[]>(`https://lrclib.net/api/search?${params}`);
      return Array.isArray(items) ? bestLrclibResults(items, track) : { synced: null, plain: null };
    } catch (error) {
      if (!(error instanceof LyricsServiceError) || !error.trySearchFallback) throw error;
      searchFailure ??= error;
      return { synced: null, plain: null };
    }
  };
  const structuredParams = new URLSearchParams({ track_name: title });
  if (hasKnownArtist(artist)) structuredParams.set("artist_name", artist);
  if (track.album?.trim()) structuredParams.set("album_name", track.album.trim());
  let results = await search(structuredParams);
  if (results.synced) return results.synced;

  // A keyword search is a second LRCLIB-only pass for differences in artist/title formatting.
  const keywords = [hasKnownArtist(artist) ? artist : "", title].filter(Boolean).join(" ");
  if (keywords && !searchFailure) {
    const broadResults = await search(new URLSearchParams({ q: keywords }));
    if (broadResults.synced) return broadResults.synced;
    if (!results.plain) results = broadResults;
  }
  const foundLyrics = results.plain ?? exactPlain;
  if (foundLyrics) return foundLyrics;
  if (searchFailure) throw searchFailure;
  if (exactLookupFailure) throw exactLookupFailure;
  return null;
}

export async function loadLyricsForTrack(track: LyricsTrack): Promise<LyricsResult | null> {
  const key = cacheKey(track);
  const cached = lyricsCache.get(key);
  if (cached) return cached;
  const inFlight = inFlightLookups.get(key);
  if (inFlight) return inFlight;
  const lookup = (async () => {
    const persisted = await readPersistentCache(key);
    if (persisted) {
      lyricsCache.set(key, persisted);
      return persisted;
    }
    const result = await lookupLrclib(track);
    // Do not memoize or persist a not-found result or a transient connection failure.
    if (result) {
      lyricsCache.set(key, result);
      await savePersistentCache(key, result);
    }
    return result;
  })();
  inFlightLookups.set(key, lookup);
  try {
    return await lookup;
  } finally {
    if (inFlightLookups.get(key) === lookup) inFlightLookups.delete(key);
  }
}
export function clearLyricsCache() {
  lyricsCache.clear();
  inFlightLookups.clear();
}
export { getActiveLyricIndex, getLyricProgress, parseLrc, parsePlainLyrics } from "./lyrics-parser";
