import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import { getApiBaseUrl } from "@/constants/oauth";
import { apiCall } from "@/lib/_core/api";
import { parseLrc, parsePlainLyrics, type LyricsLine } from "./lyrics-parser";

export type LyricsTrack = { title: string; artist: string; album?: string; duration?: number };
export type LyricsResult = {
  lines: LyricsLine[];
  plainText: string;
  syncedText: string | null;
  synced: boolean;
  provider: "LRCLIB";
};
type PersistentLyricsEntry = { version: 5; savedAt: number; result: LyricsResult };

const lyricsCache = new Map<string, LyricsResult>();
const inFlightLookups = new Map<string, Promise<LyricsResult | null>>();
const CACHE_PREFIX = "one.lyrics.server.v5.";
const SYNCED_CACHE_MAX_AGE = 90 * 24 * 60 * 60 * 1000;
const PLAIN_CACHE_MAX_AGE = 24 * 60 * 60 * 1000;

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
function isLyricsResult(value: unknown): value is LyricsResult {
  if (!value || typeof value !== "object") return false;
  const result = value as Partial<LyricsResult>;
  return result.provider === "LRCLIB" && typeof result.synced === "boolean" && typeof result.plainText === "string"
    && (result.syncedText === null || typeof result.syncedText === "string")
    && Array.isArray(result.lines) && result.lines.length > 0
    && result.lines.every((line) => typeof line?.time === "number" && typeof line?.text === "string"
      && (line.words === undefined || Array.isArray(line.words) && line.words.every((word) => Number.isFinite(word?.time) && typeof word?.text === "string")));
}
function reparseSyncedText(result: LyricsResult): LyricsResult {
  if (!result.synced || !result.syncedText) return result;
  const lines = parseLrc(result.syncedText);
  return lines.length > 0 ? { ...result, lines } : result;
}
async function readPersistentCache(key: string): Promise<LyricsResult | null> {
  try {
    const storage = storageKey(key);
    const raw = await AsyncStorage.getItem(storage);
    if (!raw) return null;
    const entry = JSON.parse(raw) as Partial<PersistentLyricsEntry>;
    const maxAge = entry.result?.synced ? SYNCED_CACHE_MAX_AGE : PLAIN_CACHE_MAX_AGE;
    if (entry.version !== 5 || !Number.isFinite(entry.savedAt) || Date.now() - Number(entry.savedAt) > maxAge || !isLyricsResult(entry.result)) {
      void AsyncStorage.removeItem(storage).catch(() => undefined);
      return null;
    }
    return reparseSyncedText(entry.result);
  } catch {
    return null;
  }
}
async function savePersistentCache(key: string, result: LyricsResult) {
  const entry: PersistentLyricsEntry = { version: 5, savedAt: Date.now(), result };
  await AsyncStorage.setItem(storageKey(key), JSON.stringify(entry)).catch(() => undefined);
}

async function requestLyricsFromServer(track: LyricsTrack): Promise<LyricsResult | null> {
  if (Platform.OS !== "web" && !getApiBaseUrl()) {
    throw new Error("Configure EXPO_PUBLIC_API_BASE_URL no build para conectar ao servidor de letras.");
  }
  const params = new URLSearchParams({ title: track.title.trim(), artist: track.artist.trim() });
  if (track.album?.trim()) params.set("album", track.album.trim());
  if (track.duration && Number.isFinite(track.duration)) params.set("duration", String(Math.round(track.duration)));
  const result = await apiCall<unknown>(`/api/lyrics?${params.toString()}`);
  if (result === null) return null;
  if (!isLyricsResult(result)) throw new Error("O servidor retornou um formato de letras inválido.");
  return reparseSyncedText(result);
}

export async function loadLyricsForTrack(track: LyricsTrack): Promise<LyricsResult | null> {
  const title = track.title.trim();
  if (!title) return null;
  const normalizedTrack = { ...track, title };
  const key = cacheKey(normalizedTrack);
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
    const result = await requestLyricsFromServer(normalizedTrack);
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

export { getActiveLyricIndex, getActiveLyricWordIndex, getLyricProgress, getNextLyricTimestamp, getLyricKaraokeSegments, parseLrc, parsePlainLyrics } from "./lyrics-parser";
export type { LyricsLine, LyricsWord, LyricKaraokeSegment } from "./lyrics-parser";
