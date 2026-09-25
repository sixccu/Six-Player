import * as FileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";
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

const lyricsCache = new Map<string, LyricsResult | null>();
const LRCLIB_CLIENT = "one/1.0 (https://github.com/onexxee-cpu/one)";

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

  const localResult = await readLocalLyrics(track);
  if (localResult) {
    lyricsCache.set(key, localResult);
    return localResult;
  }

  try {
    const params = new URLSearchParams({
      artist_name: track.artist,
      track_name: track.title,
      ...(track.album ? { album_name: track.album } : {}),
      ...(track.duration && track.duration >= 1 && track.duration <= 3600
        ? { duration: String(Math.round(track.duration)) }
        : {}),
    });
    const response = await fetch(`https://lrclib.net/api/get?${params.toString()}`, {
      headers: { "Lrclib-Client": LRCLIB_CLIENT },
    });
    if (response.status === 404) {
      lyricsCache.set(key, null);
      return null;
    }
    if (!response.ok) return null;
    const payload = await response.json() as LrclibResponse;
    const result = payload.syncedLyrics ? makeResult(payload.syncedLyrics, "network") : payload.plainLyrics ? makeResult(payload.plainLyrics, "network") : null;
    lyricsCache.set(key, result);
    return result;
  } catch {
    // Lyrics are an optional enhancement; playback must remain independent of the network.
    return null;
  }
}

export function clearLyricsCache() {
  lyricsCache.clear();
}

export { getActiveLyricIndex, parseLrc, parsePlainLyrics } from "@/lib/lyrics-parser";
