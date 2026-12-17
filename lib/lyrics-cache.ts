import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import { buildLyricsResult, isLyricsResult, reparseSyncedText, type LyricsResult, type LyricsTrack } from "./lyrics-model";

// Versão do formato persistido. Ao mudar o formato, suba o número: as entradas
// antigas passam a ser ignoradas e removidas, sem risco de ler lixo.
export const LYRICS_CACHE_VERSION = 7;
/** Letra sincronizada é estável: 30 dias evitam consultas repetidas ao LRCLIB. */
export const SYNCED_LYRICS_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** Letra só simples (sem timestamps) envelhece antes: 7 dias. */
export const PLAIN_LYRICS_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** "Não encontrado" é reavaliado em 12 horas, para não repetir buscas inúteis nem esconder lançamentos novos. */
export const NOT_FOUND_LYRICS_TTL_MS = 12 * 60 * 60 * 1000;
/** Teto de entradas no AsyncStorage; as mais antigas são podadas primeiro. */
export const LYRICS_CACHE_MAX_ENTRIES = 400;

const CACHE_PREFIX = `one.lyrics.lrclib.v${LYRICS_CACHE_VERSION}.`;
/** Chaves do cache antigo (via backend); removidas na primeira manutenção. */
const LEGACY_CACHE_PREFIXES = ["one.lyrics.server.v5."];

type PersistentLyricsEntry = { version: number; savedAt: number; result: LyricsResult | null };
/** Entrada de cache já validada: `result: null` é o cache negativo ("não encontrado"). */
export type CachedLyricsEntry = { savedAt: number; result: LyricsResult | null };

let legacyCleanupDone = false;

function hash(value: string) {
  let result = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 16777619);
  }
  return (result >>> 0).toString(36);
}

function storageKey(key: string) {
  return `${CACHE_PREFIX}${hash(key)}`;
}

function lrcDirectory() {
  const root = FileSystem.documentDirectory ?? FileSystem.cacheDirectory;
  return root ? `${root}cache/lyrics/` : null;
}

function lrcFile(key: string) {
  const directory = lrcDirectory();
  return directory ? `${directory}${hash(key)}.lrc` : null;
}

async function writeLrcFile(key: string, text: string) {
  const directory = lrcDirectory();
  const path = lrcFile(key);
  if (!directory || !path) return;
  try {
    const info = await FileSystem.getInfoAsync(directory);
    if (!info.exists) await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
    await FileSystem.writeAsStringAsync(path, text, { encoding: FileSystem.EncodingType.UTF8 });
  } catch {
    // AsyncStorage remains a complete fallback if the optional file cache fails.
  }
}

async function readLrcFile(key: string): Promise<CachedLyricsEntry | null> {
  const path = lrcFile(key);
  if (!path) return null;
  try {
    const info = await FileSystem.getInfoAsync(path);
    if (!info.exists || !info.modificationTime) return null;
    const cached: CachedLyricsEntry = {
      savedAt: info.modificationTime * 1000,
      result: buildLyricsResult({ syncedLyrics: await FileSystem.readAsStringAsync(path, { encoding: FileSystem.EncodingType.UTF8 }) }),
    };
    return cached.result && isCachedLyricsFresh(cached) ? cached : null;
  } catch {
    return null;
  }
}

/** Identidade da faixa no cache: artista, título, álbum e duração (arredondada). */
export function lyricsCacheKey(track: LyricsTrack) {
  return [track.artist ?? "", track.title, track.album ?? "", Math.round(track.duration ?? 0)]
    .join("\u0000")
    .toLowerCase();
}

/** TTL aplicável ao conteúdo: sincronizada, simples ou "não encontrado". */
export function lyricsCacheTtlMs(result: LyricsResult | null) {
  if (!result) return NOT_FOUND_LYRICS_TTL_MS;
  return result.synced ? SYNCED_LYRICS_TTL_MS : PLAIN_LYRICS_TTL_MS;
}

export function isCachedLyricsFresh(entry: CachedLyricsEntry, now = Date.now()) {
  if (!Number.isFinite(entry.savedAt)) return false;
  const age = now - entry.savedAt;
  return age >= 0 && age < lyricsCacheTtlMs(entry.result);
}

async function listStorageKeys(): Promise<readonly string[] | null> {
  const getAllKeys = AsyncStorage.getAllKeys;
  if (typeof getAllKeys !== "function") return null;
  try {
    return await getAllKeys();
  } catch {
    return null;
  }
}

async function removeStorageKeys(keys: string[]) {
  await Promise.all(keys.map((key) => AsyncStorage.removeItem(key).catch(() => undefined)));
}

/**
 * Mantém o AsyncStorage sob controle: remove o cache legado (v5, via backend),
 * descarta entradas quebradas/vencidas e, acima do teto, apaga as mais antigas.
 */
export async function prunePersistentLyricsCache() {
  const keys = await listStorageKeys();
  if (!keys) return;
  if (!legacyCleanupDone) {
    legacyCleanupDone = true;
    const legacy = keys.filter((key) => LEGACY_CACHE_PREFIXES.some((prefix) => key.startsWith(prefix)));
    if (legacy.length > 0) await removeStorageKeys(legacy);
  }
  const ownKeys = keys.filter((key) => key.startsWith(CACHE_PREFIX));
  if (ownKeys.length <= LYRICS_CACHE_MAX_ENTRIES) return;
  const dated = await Promise.all(ownKeys.map(async (key) => {
    try {
      const raw = await AsyncStorage.getItem(key);
      const savedAt = raw ? Number((JSON.parse(raw) as Partial<PersistentLyricsEntry>).savedAt) : 0;
      return { key, savedAt: Number.isFinite(savedAt) ? savedAt : 0 };
    } catch {
      return { key, savedAt: 0 };
    }
  }));
  dated.sort((a, b) => b.savedAt - a.savedAt);
  await removeStorageKeys(dated.slice(LYRICS_CACHE_MAX_ENTRIES).map((entry) => entry.key));
}

/** Lê a entrada persistida; devolve null quando não existe, está vencida ou está corrompida. */
export async function readPersistentLyrics(key: string): Promise<CachedLyricsEntry | null> {
  const storage = storageKey(key);
  try {
    const raw = await AsyncStorage.getItem(storage);
    if (!raw) return readLrcFile(key);
    const entry = JSON.parse(raw) as Partial<PersistentLyricsEntry>;
    const savedAt = Number(entry.savedAt);
    if (entry.version !== LYRICS_CACHE_VERSION || !Number.isFinite(savedAt)) {
      await removeStorageKeys([storage]);
      return null;
    }
    let result: LyricsResult | null = null;
    if (entry.result !== null) {
      if (!isLyricsResult(entry.result)) {
        await removeStorageKeys([storage]);
        return null;
      }
      result = reparseSyncedText(entry.result);
    }
    const cached: CachedLyricsEntry = { savedAt, result };
    if (!isCachedLyricsFresh(cached)) {
      await removeStorageKeys([storage]);
      return readLrcFile(key);
    }
    return cached;
  } catch {
    return null;
  }
}

/** Persiste o resultado (inclusive "não encontrado") e mantém o limite de entradas. */
export async function writePersistentLyrics(key: string, result: LyricsResult | null) {
  if (result?.syncedText) void writeLrcFile(key, result.syncedText);
  const entry: PersistentLyricsEntry = { version: LYRICS_CACHE_VERSION, savedAt: Date.now(), result };
  try {
    await AsyncStorage.setItem(storageKey(key), JSON.stringify(entry));
  } catch {
    return;
  }
  await prunePersistentLyricsCache();
}

/** Só para testes: permite repetir a limpeza do cache legado no mesmo processo. */
export function resetLyricsCacheMaintenance() {
  legacyCleanupDone = false;
}
