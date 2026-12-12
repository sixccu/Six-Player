import { getApiBaseUrl } from "@/constants/oauth";
import { apiCall } from "@/lib/_core/api";
import { isCachedLyricsFresh, lyricsCacheKey, readPersistentLyrics, writePersistentLyrics, type CachedLyricsEntry } from "./lyrics-cache";
import { LrclibError, lookupLrclibLyrics, resetLrclibClientState } from "./lrclib";
import { isLyricsResult, reparseSyncedText, type LyricsResult, type LyricsTrack } from "./lyrics-model";

export type { LyricsResult, LyricsTrack } from "./lyrics-model";

export type LoadLyricsOptions = {
  /** Ignora memória e AsyncStorage e busca de novo (botão "Tentar novamente"). */
  bypassCache?: boolean;
};

// Cache em memória (positivo e negativo) + persistido em AsyncStorage, ver lib/lyrics-cache.ts.
const memoryCache = new Map<string, CachedLyricsEntry>();
const inFlightLookups = new Map<string, Promise<LyricsResult | null>>();

function inFlightKey(key: string, bypassCache: boolean) {
  return bypassCache ? `${key}\u0000refresh` : key;
}

/** Reserva: o proxy do app, usado só quando o LRCLIB falha por rede e há backend configurado. */
async function requestLyricsFromServer(track: LyricsTrack): Promise<LyricsResult | null> {
  const params = new URLSearchParams({ title: track.title.trim(), artist: track.artist.trim() });
  if (track.album?.trim()) params.set("album", track.album.trim());
  if (track.duration && Number.isFinite(track.duration)) params.set("duration", String(Math.round(track.duration)));
  const result = await apiCall<unknown>(`/api/lyrics?${params.toString()}`);
  if (result === null) return null;
  if (!isLyricsResult(result)) throw new Error("O servidor retornou um formato de letras inválido.");
  return reparseSyncedText(result);
}

async function lookupLyrics(track: LyricsTrack): Promise<LyricsResult | null> {
  try {
    return await lookupLrclibLyrics(track);
  } catch (error) {
    // Só falhas do próprio LRCLIB caem para o proxy; bugs inesperados continuam subindo.
    if (!(error instanceof LrclibError) || !getApiBaseUrl()) throw error;
    return requestLyricsFromServer(track);
  }
}

/**
 * Carrega a letra de uma faixa falando direto com o LRCLIB.
 * Ordem: memória → AsyncStorage (com TTL) → LRCLIB → proxy (só se configurado).
 * `null` significa "não encontrado" e também fica em cache, por 12 horas.
 */
export async function loadLyricsForTrack(track: LyricsTrack, options: LoadLyricsOptions = {}): Promise<LyricsResult | null> {
  const title = track.title?.trim() ?? "";
  if (!title) return null;
  const normalizedTrack: LyricsTrack = { ...track, title, artist: track.artist?.trim() ?? "" };
  const key = lyricsCacheKey(normalizedTrack);
  const bypassCache = options.bypassCache === true;

  if (!bypassCache) {
    const memoryEntry = memoryCache.get(key);
    if (memoryEntry && isCachedLyricsFresh(memoryEntry)) return memoryEntry.result;
    if (memoryEntry) memoryCache.delete(key);
  }
  const flightKey = inFlightKey(key, bypassCache);
  const inFlight = inFlightLookups.get(flightKey);
  if (inFlight) return inFlight;

  const lookup = (async () => {
    if (!bypassCache) {
      const persisted = await readPersistentLyrics(key);
      if (persisted) {
        memoryCache.set(key, persisted);
        return persisted.result;
      }
    }
    const result = await lookupLyrics(normalizedTrack);
    const entry: CachedLyricsEntry = { savedAt: Date.now(), result };
    memoryCache.set(key, entry);
    void writePersistentLyrics(key, result).catch(() => undefined);
    return result;
  })();
  inFlightLookups.set(flightKey, lookup);
  try {
    return await lookup;
  } finally {
    if (inFlightLookups.get(flightKey) === lookup) inFlightLookups.delete(flightKey);
  }
}

/** Limpa só a memória (o cache persistido continua válido) e zera a fila do LRCLIB. */
export function clearLyricsCache() {
  memoryCache.clear();
  inFlightLookups.clear();
  resetLrclibClientState();
}

export { getActiveLyricIndex, getActiveLyricWordIndex, getLyricProgress, getNextLyricTimestamp, getLyricKaraokeSegments, parseLrc, parsePlainLyrics } from "./lyrics-parser";
export type { LyricsLine, LyricsWord, LyricKaraokeSegment } from "./lyrics-parser";
