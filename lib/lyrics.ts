import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import { NativeModules, Platform } from "react-native";
import { parseLrc, parsePlainLyrics, type LyricsLine } from "@/lib/lyrics-parser";

export type LyricsTrack = { title: string; artist: string; album?: string; duration?: number; uri?: string };
export type LyricsResult = {
  lines: LyricsLine[];
  plainText: string;
  synced: boolean;
  source: "local" | "network";
  provider?: "LRCLIB" | "Lyrics.ovh" | "MyMemory";
};
type LrclibResponse = { plainLyrics?: string | null; syncedLyrics?: string | null; trackName?: string; artistName?: string; duration?: number };
type NativeLyricsReader = { getLyrics?: (uri: string) => Promise<string | null> };
type PersistentLyricsEntry = { version: 2; savedAt: number; result: LyricsResult | null };
type MyMemoryResponse = { responseData?: { translatedText?: string; detectedLanguage?: string }; responseStatus?: number; quotaFinished?: boolean };

const lyricsCache = new Map<string, LyricsResult | null>();
const translationCache = new Map<string, LyricsResult>();
const CACHE_PREFIX = "one.lyrics.v2.";
const TRANSLATION_PREFIX = "one.lyrics.translation.v1.";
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
function storageKey(prefix: string, key: string) { return `${prefix}${hash(key)}`; }
function cacheKey(track: LyricsTrack) {
  return [track.artist, track.title, track.album ?? "", Math.round(track.duration ?? 0)].join("\u0000").toLowerCase();
}
function siblingUri(uri: string, extension: string) {
  const withoutQuery = uri.split(/[?#]/, 1)[0];
  const slashIndex = withoutQuery.lastIndexOf("/");
  if (slashIndex < 0) return undefined;
  const fileName = withoutQuery.slice(slashIndex + 1);
  const dotIndex = fileName.lastIndexOf(".");
  if (dotIndex <= 0) return undefined;
  return `${withoutQuery.slice(0, slashIndex + 1)}${fileName.slice(0, dotIndex)}${extension}`;
}
function makeResult(value: string, source: "local" | "network", provider?: LyricsResult["provider"]): LyricsResult | null {
  const syncedLines = parseLrc(value);
  if (syncedLines.length > 0) return { lines: syncedLines, plainText: syncedLines.map((line) => line.text).join("\n"), synced: true, source, provider };
  const plainLines = parsePlainLyrics(value);
  if (plainLines.length === 0) return null;
  return { lines: plainLines, plainText: plainLines.map((line) => line.text).join("\n"), synced: false, source, provider };
}
async function fetchJson<T>(url: string, headers?: HeadersInit, lrclibRequest = false): Promise<T | null> {
  let releaseQueue: (() => void) | undefined;
  if (lrclibRequest) {
    const precedingRequest = lrclibRequestQueue;
    lrclibRequestQueue = new Promise<void>((resolve) => { releaseQueue = resolve; });
    await precedingRequest;
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    if (lrclibRequest) {
      if (Date.now() < lrclibRetryAfter) return null;
      const delay = Math.max(0, 300 - (Date.now() - lrclibLastRequestAt));
      if (delay) await new Promise<void>((resolve) => setTimeout(resolve, delay));
      if (Date.now() < lrclibRetryAfter) return null;
    }
    const response = await fetch(url, { headers, signal: controller.signal });
    if (lrclibRequest) {
      lrclibLastRequestAt = Date.now();
      if (response.status === 429) {
        const retryAfter = response.headers.get("Retry-After");
        const retryDelay = retryAfter && Number.isFinite(Number(retryAfter))
          ? Number(retryAfter) * 1000
          : retryAfter ? Math.max(0, Date.parse(retryAfter) - Date.now()) : 30_000;
        lrclibRetryAfter = Date.now() + retryDelay;
        return null;
      }
    }
    if (!response.ok) return null;
    return await response.json() as T;
  } catch {
    if (lrclibRequest) lrclibLastRequestAt = Date.now();
    return null;
  } finally {
    clearTimeout(timeout);
    releaseQueue?.();
  }
}
async function readPersistentCache(key: string): Promise<{ found: boolean; result: LyricsResult | null }> {
  try {
    const storage = storageKey(CACHE_PREFIX, key);
    const raw = await AsyncStorage.getItem(storage);
    if (!raw) return { found: false, result: null };
    const entry = JSON.parse(raw) as Partial<PersistentLyricsEntry>;
    const maxAge = entry.result ? POSITIVE_CACHE_MAX_AGE : NEGATIVE_CACHE_MAX_AGE;
    if (entry.version !== 2 || !Number.isFinite(entry.savedAt) || Date.now() - Number(entry.savedAt) > maxAge) {
      void AsyncStorage.removeItem(storage).catch(() => undefined);
      return { found: false, result: null };
    }
    if (entry.result && Array.isArray(entry.result.lines)) {
      lyricsCache.set(key, entry.result as LyricsResult);
      return { found: true, result: entry.result as LyricsResult };
    }
    lyricsCache.set(key, null);
    return { found: true, result: null };
  } catch { return { found: false, result: null }; }
}
async function savePersistentCache(key: string, result: LyricsResult | null) {
  const entry: PersistentLyricsEntry = { version: 2, savedAt: Date.now(), result };
  await AsyncStorage.setItem(storageKey(CACHE_PREFIX, key), JSON.stringify(entry)).catch(() => undefined);
}
async function readEmbeddedLyrics(track: LyricsTrack) {
  if (!track.uri || Platform.OS !== "android") return null;
  const nativeReader = NativeModules.OneAudioMetadata as NativeLyricsReader | undefined;
  if (!nativeReader?.getLyrics) return null;
  try { const value = await nativeReader.getLyrics(track.uri); return value?.trim() ? makeResult(value, "local") : null; }
  catch { return null; }
}
async function readLocalLyrics(track: LyricsTrack) {
  if (!track.uri || Platform.OS === "web") return null;
  for (const extension of [".lrc", ".txt"]) {
    const candidate = siblingUri(track.uri, extension);
    if (!candidate) continue;
    try {
      const info = await FileSystem.getInfoAsync(candidate);
      if (!info.exists || info.isDirectory) continue;
      const content = await FileSystem.readAsStringAsync(candidate, { encoding: FileSystem.EncodingType.UTF8 });
      const result = makeResult(content, "local");
      if (result) return result;
    } catch { /* Content URIs and tracks without readable siblings are common on Android. */ }
  }
  return null;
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
    return { item, valid: titleMatches && artistMatches && durationMatches && hasLyrics, score: Number(titleMatches) * 2 + Number(artistMatches) * 2 + Number(durationMatches) };
  }).filter((item) => item.valid).sort((a, b) => b.score - a.score)[0]?.item;
}
async function lookupLrclib(track: LyricsTrack): Promise<LyricsResult | null> {
  const headers = { "Lrclib-Client": LRCLIB_CLIENT };
  const exactLookup = async (includeDuration: boolean) => {
    const params = new URLSearchParams({ artist_name: track.artist, track_name: track.title });
    if (track.album) params.set("album_name", track.album);
    if (includeDuration && track.duration && track.duration >= 1 && track.duration <= 3600) params.set("duration", String(Math.round(track.duration)));
    const payload = await fetchJson<LrclibResponse>(`https://lrclib.net/api/get?${params}`, headers, true);
    return payload?.syncedLyrics ? makeResult(payload.syncedLyrics, "network", "LRCLIB")
      : payload?.plainLyrics ? makeResult(payload.plainLyrics, "network", "LRCLIB") : null;
  };
  // LRCLIB uses a tight duration match; retry without duration if the library's
  // duration metadata is rounded or otherwise slightly inaccurate.
  const exact = await exactLookup(true) ?? (track.duration ? await exactLookup(false) : null);
  if (exact) return exact;
  const params = new URLSearchParams({ q: `${track.artist} ${track.title}` });
  const items = await fetchJson<LrclibResponse[]>(`https://lrclib.net/api/search?${params}`, headers, true);
  const match = Array.isArray(items) ? bestLrclibMatch(items, track) : undefined;
  return match?.syncedLyrics ? makeResult(match.syncedLyrics, "network", "LRCLIB")
    : match?.plainLyrics ? makeResult(match.plainLyrics, "network", "LRCLIB") : null;
}
async function lookupWebLyrics(track: LyricsTrack): Promise<LyricsResult | null> {
  const suggestions = await fetchJson<{ data?: { title?: string; artist?: { name?: string } }[] }>(
    `https://api.lyrics.ovh/suggest/${encodeURIComponent(`${track.artist} ${track.title}`)}`,
  );
  const wantedTitle = normalizeForMatch(track.title);
  const wantedArtist = normalizeForMatch(track.artist);
  const suggestion = suggestions?.data?.slice(0, 10).find((item) => {
    const title = normalizeForMatch(item.title ?? "");
    const artist = normalizeForMatch(item.artist?.name ?? "");
    return (title === wantedTitle || title.includes(wantedTitle) || wantedTitle.includes(title))
      && (artist === wantedArtist || artist.includes(wantedArtist) || wantedArtist.includes(artist));
  });
  const candidates = suggestion?.title && suggestion.artist?.name
    ? [{ artist: suggestion.artist.name, title: suggestion.title }, { artist: track.artist, title: track.title }]
    : [{ artist: track.artist, title: track.title }];
  for (const candidate of candidates) {
    const artist = encodeURIComponent(candidate.artist.trim());
    const title = encodeURIComponent(candidate.title.trim());
    const payload = await fetchJson<{ lyrics?: string }>(`https://api.lyrics.ovh/v1/${artist}/${title}`);
    if (payload?.lyrics) return makeResult(payload.lyrics, "network", "Lyrics.ovh");
  }
  return null;
}
export async function loadLyricsForTrack(track: LyricsTrack): Promise<LyricsResult | null> {
  const key = cacheKey(track);
  if (lyricsCache.has(key)) return lyricsCache.get(key) ?? null;
  const persisted = await readPersistentCache(key);
  if (persisted.found) return persisted.result;
  const local = await readEmbeddedLyrics(track) ?? await readLocalLyrics(track);
  if (local) {
    lyricsCache.set(key, local);
    await savePersistentCache(key, local);
    return local;
  }
  // LRCLIB is the primary catalog; automatically search an additional online
  // lyrics catalog when LRCLIB has no usable result for this track.
  const result = await lookupLrclib(track) ?? await lookupWebLyrics(track);
  lyricsCache.set(key, result);
  await savePersistentCache(key, result);
  return result;
}
function batchesOf(lines: LyricsLine[], limit: number) {
  const batches: LyricsLine[][] = [];
  let batch: LyricsLine[] = [];
  let size = 0;
  for (const line of lines) {
    if (batch.length && size + line.text.length + 1 > limit) { batches.push(batch); batch = []; size = 0; }
    batch.push(line);
    size += line.text.length + 1;
  }
  if (batch.length) batches.push(batch);
  return batches;
}
async function translateBatch(lines: LyricsLine[]) {
  const params = new URLSearchParams({ q: lines.map((line) => line.text).join("\n"), langpair: "autodetect|pt-BR" });
  const response = await fetchJson<MyMemoryResponse>(`https://api.mymemory.translated.net/get?${params}`);
  if (response?.quotaFinished) throw new Error("O limite diário gratuito de tradução foi atingido. Tente novamente amanhã.");
  if (!response?.responseData?.translatedText || (response.responseStatus && response.responseStatus !== 200)) {
    throw new Error("O serviço de tradução não conseguiu traduzir estas letras agora.");
  }
  const translatedLines = response.responseData.translatedText.trim().split(/\r?\n/).map((line) => line.trim());
  if (translatedLines.length !== lines.length) throw new Error("Não foi possível preservar a sincronização das linhas traduzidas.");
  return { detectedLanguage: response.responseData.detectedLanguage?.toLowerCase() ?? "", translatedLines };
}
export async function translateLyricsToPortuguese(result: LyricsResult): Promise<LyricsResult> {
  const key = hash(result.lines.map((line) => `${line.time}\u0000${line.text}`).join("\u0001"));
  const cached = translationCache.get(key);
  if (cached) return cached;
  const persistedKey = storageKey(TRANSLATION_PREFIX, key);
  try {
    const saved = await AsyncStorage.getItem(persistedKey);
    if (saved) {
      const parsed = JSON.parse(saved) as LyricsResult;
      if (Array.isArray(parsed?.lines) && parsed.lines.length === result.lines.length) { translationCache.set(key, parsed); return parsed; }
    }
  } catch { /* Best-effort cache. */ }
  const translated: string[] = [];
  let detectedLanguage = "";
  for (const batch of batchesOf(result.lines, 430)) {
    const response = await translateBatch(batch);
    if (!detectedLanguage) detectedLanguage = response.detectedLanguage;
    translated.push(...response.translatedLines);
  }
  const lines = detectedLanguage.startsWith("pt") ? result.lines
    : result.lines.map((line, index) => ({ ...line, text: translated[index] || line.text }));
  const translatedResult: LyricsResult = { ...result, lines, plainText: lines.map((line) => line.text).join("\n"), provider: "MyMemory" };
  translationCache.set(key, translatedResult);
  await AsyncStorage.setItem(persistedKey, JSON.stringify(translatedResult)).catch(() => undefined);
  return translatedResult;
}
export function clearLyricsCache() { lyricsCache.clear(); translationCache.clear(); }
export { getActiveLyricIndex, getLyricProgress, parseLrc, parsePlainLyrics } from "@/lib/lyrics-parser";
