import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import { NativeModules, Platform } from "react-native";
import { parseLrc, parsePlainLyrics, type LyricsLine } from "@/lib/lyrics-parser";

export type LyricsTrack = {
  title: string;
  artist: string;
  album?: string;
  duration?: number;
  uri?: string;
};
export type LyricsResult = {
  lines: LyricsLine[];
  plainText: string;
  synced: boolean;
  source: "local" | "network";
};
type LrclibResponse = {
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
};
type NativeLyricsReader = { getLyrics?: (uri: string) => Promise<string | null> };
type PersistentLyricsEntry = { version: 1; savedAt: number; result: LyricsResult | null };

const lyricsCache = new Map<string, LyricsResult | null>();
const CACHE_PREFIX = "one.lyrics.v1.";
const NEGATIVE_CACHE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const POSITIVE_CACHE_MAX_AGE = 180 * 24 * 60 * 60 * 1000;
const LRCLIB_CLIENT = "one/1.0 (https://github.com/onexxee-cpu/one)";

function cacheKey(track: LyricsTrack) {
  return [track.artist, track.title, track.album ?? "", Math.round(track.duration ?? 0)].join("\u0000").toLowerCase();
}
function storageKey(key: string) {
  let hash = 2166136261;
  for (let index = 0; index < key.length; index += 1) {
    hash ^= key.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `${CACHE_PREFIX}${(hash >>> 0).toString(36)}`;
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
function makeResult(value: string, source: "local" | "network"): LyricsResult | null {
  const syncedLines = parseLrc(value);
  if (syncedLines.length > 0) {
    return {
      lines: syncedLines,
      plainText: syncedLines.map((line) => line.text).join("\n"),
      synced: true,
      source,
    };
  }
  const plainLines = parsePlainLyrics(value);
  if (plainLines.length === 0) return null;
  return { lines: plainLines, plainText: plainLines.map((line) => line.text).join("\n"), synced: false, source };
}
async function readPersistentCache(key: string): Promise<{ found: boolean; result: LyricsResult | null }> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(key));
    if (!raw) return { found: false, result: null };
    const entry = JSON.parse(raw) as Partial<PersistentLyricsEntry>;
    const maxAge = entry.result ? POSITIVE_CACHE_MAX_AGE : NEGATIVE_CACHE_MAX_AGE;
    if (entry.version !== 1 || !Number.isFinite(entry.savedAt) || Date.now() - Number(entry.savedAt) > maxAge) {
      void AsyncStorage.removeItem(storageKey(key)).catch(() => undefined);
      return { found: false, result: null };
    }
    if (entry.result && Array.isArray(entry.result.lines)) {
      const result = entry.result as LyricsResult;
      lyricsCache.set(key, result);
      return { found: true, result };
    }
    lyricsCache.set(key, null);
    return { found: true, result: null };
  } catch {
    return { found: false, result: null };
  }
}
async function savePersistentCache(key: string, result: LyricsResult | null) {
  const entry: PersistentLyricsEntry = { version: 1, savedAt: Date.now(), result };
  await AsyncStorage.setItem(storageKey(key), JSON.stringify(entry)).catch(() => undefined);
}
async function readEmbeddedLyrics(track: LyricsTrack) {
  if (!track.uri || Platform.OS !== "android") return null;
  const nativeReader = NativeModules.OneAudioMetadata as NativeLyricsReader | undefined;
  if (!nativeReader?.getLyrics) return null;
  try {
    const value = await nativeReader.getLyrics(track.uri);
    return value?.trim() ? makeResult(value, "local") : null;
  } catch {
    return null;
  }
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
    } catch {
      // Content URIs and files without a readable sibling are common on Android.
    }
  }
  return null;
}
export async function loadLyricsForTrack(track: LyricsTrack): Promise<LyricsResult | null> {
  const key = cacheKey(track);
  if (lyricsCache.has(key)) return lyricsCache.get(key) ?? null;
  const persisted = await readPersistentCache(key);
  if (persisted.found) return persisted.result;

  const localResult = await readEmbeddedLyrics(track) ?? await readLocalLyrics(track);
  if (localResult) {
    lyricsCache.set(key, localResult);
    await savePersistentCache(key, localResult);
    return localResult;
  }

  try {
    const controller = new AbortController();
    const requestTimeout = setTimeout(() => controller.abort(), 8_000);
    const params = new URLSearchParams({
      artist_name: track.artist,
      track_name: track.title,
      ...(track.album ? { album_name: track.album } : {}),
      ...(track.duration && track.duration >= 1 && track.duration <= 3600
        ? { duration: String(Math.round(track.duration)) }
        : {}),
    });
    let response: Response;
    try {
      response = await fetch(`https://lrclib.net/api/get?${params.toString()}`, {
        headers: { "Lrclib-Client": LRCLIB_CLIENT },
        signal: controller.signal,
      });
    } finally {
      clearTimeout(requestTimeout);
    }
    if (response.status === 404) {
      lyricsCache.set(key, null);
      await savePersistentCache(key, null);
      return null;
    }
    if (!response.ok) return null;
    const payload = await response.json() as LrclibResponse;
    const result = payload.syncedLyrics
      ? makeResult(payload.syncedLyrics, "network")
      : payload.plainLyrics
        ? makeResult(payload.plainLyrics, "network")
        : null;
    lyricsCache.set(key, result);
    await savePersistentCache(key, result);
    return result;
  } catch {
    // A failed lookup stays retryable and never blocks local audio playback.
    return null;
  }
}
export function clearLyricsCache() {
  lyricsCache.clear();
}
export { getActiveLyricIndex, parseLrc, parsePlainLyrics } from "@/lib/lyrics-parser";
