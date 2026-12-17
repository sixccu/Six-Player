import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  LYRICS_CACHE_VERSION,
  LYRICS_CACHE_MAX_ENTRIES,
  NOT_FOUND_LYRICS_TTL_MS,
  PLAIN_LYRICS_TTL_MS,
  SYNCED_LYRICS_TTL_MS,
  isCachedLyricsFresh,
  lyricsCacheKey,
  lyricsCacheTtlMs,
  prunePersistentLyricsCache,
  readPersistentLyrics,
  resetLyricsCacheMaintenance,
  writePersistentLyrics,
} from "../lib/lyrics-cache";

const mockStorage = vi.hoisted(() => new Map<string, string>());
const mockFiles = vi.hoisted(() => new Map<string, { text: string; modificationTime: number }>());
vi.mock("expo-file-system/legacy", () => ({
  documentDirectory: "file:///documents/",
  cacheDirectory: "file:///cache/",
  EncodingType: { UTF8: "utf8" },
  getInfoAsync: vi.fn((path: string) => Promise.resolve(mockFiles.has(path) ? { exists: true, modificationTime: mockFiles.get(path)!.modificationTime } : { exists: false })),
  makeDirectoryAsync: vi.fn(() => Promise.resolve()),
  writeAsStringAsync: vi.fn((path: string, text: string) => { mockFiles.set(path, { text, modificationTime: Date.now() / 1000 }); return Promise.resolve(); }),
  readAsStringAsync: vi.fn((path: string) => Promise.resolve(mockFiles.get(path)?.text ?? "")),
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn((key: string) => Promise.resolve(mockStorage.get(key) ?? null)),
    setItem: vi.fn((key: string, value: string) => { mockStorage.set(key, value); return Promise.resolve(); }),
    removeItem: vi.fn((key: string) => { mockStorage.delete(key); return Promise.resolve(); }),
    getAllKeys: vi.fn(() => Promise.resolve([...mockStorage.keys()])),
  },
}));

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const syncedResult = {
  lines: [{ time: 1, text: "Olhe para as estrelas." }],
  plainText: "Olhe para as estrelas",
  syncedText: "[00:01.00]Olhe para as estrelas",
  synced: true,
  provider: "LRCLIB" as const,
};
const plainResult = {
  lines: [{ time: -1, text: "Olhe para as estrelas." }],
  plainText: "Olhe para as estrelas",
  syncedText: null,
  synced: false,
  provider: "LRCLIB" as const,
};

function storedKeys() {
  return [...mockStorage.keys()];
}
function ageEntries(ageMs: number) {
  for (const [key, raw] of [...mockStorage]) {
    const entry = JSON.parse(raw) as { savedAt: number };
    mockStorage.set(key, JSON.stringify({ ...entry, savedAt: Date.now() - ageMs }));
  }
}

describe("cache local de letras", () => {
  beforeEach(() => {
    mockStorage.clear();
    mockFiles.clear();
    resetLyricsCacheMaintenance();
  });

  it("aplica TTL de 30 dias para sincronizada, 7 dias para simples e 12 horas para não encontrado", () => {
    expect(lyricsCacheTtlMs(syncedResult)).toBe(SYNCED_LYRICS_TTL_MS);
    expect(lyricsCacheTtlMs(plainResult)).toBe(PLAIN_LYRICS_TTL_MS);
    expect(lyricsCacheTtlMs(null)).toBe(NOT_FOUND_LYRICS_TTL_MS);
    expect(SYNCED_LYRICS_TTL_MS).toBe(30 * DAY);
    expect(PLAIN_LYRICS_TTL_MS).toBe(7 * DAY);
    expect(NOT_FOUND_LYRICS_TTL_MS).toBe(12 * HOUR);
    expect(isCachedLyricsFresh({ savedAt: Date.now() - 29 * DAY, result: syncedResult })).toBe(true);
    expect(isCachedLyricsFresh({ savedAt: Date.now() - 31 * DAY, result: syncedResult })).toBe(false);
    expect(isCachedLyricsFresh({ savedAt: Date.now() - 6 * DAY, result: plainResult })).toBe(true);
    expect(isCachedLyricsFresh({ savedAt: Date.now() - 8 * DAY, result: plainResult })).toBe(false);
    expect(isCachedLyricsFresh({ savedAt: Date.now() - 11 * HOUR, result: null })).toBe(true);
    expect(isCachedLyricsFresh({ savedAt: Date.now() - 13 * HOUR, result: null })).toBe(false);
  });

  it("guarda e lê o resultado no AsyncStorage, reaproveitando o parse do LRC", async () => {
    const key = lyricsCacheKey({ title: "Estrelas", artist: "Artista" });
    await writePersistentLyrics(key, syncedResult);

    const cached = await readPersistentLyrics(key);

    expect(cached?.result?.synced).toBe(true);
    expect(cached?.result?.lines).toEqual(syncedResult.lines);
    expect(storedKeys()).toHaveLength(1);
    expect(storedKeys()[0]).toMatch(new RegExp(`^one\\.lyrics\\.lrclib\\.v${LYRICS_CACHE_VERSION}\\.`));
  });

  it("salva LRC UTF-8 em cache/lyrics e consegue recuperá-lo sem a entrada JSON", async () => {
    const key = lyricsCacheKey({ title: "Estrelas", artist: "Artista" });
    await writePersistentLyrics(key, syncedResult);
    await new Promise((resolve) => setTimeout(resolve, 0));
    mockStorage.clear();

    const cached = await readPersistentLyrics(key);

    expect([...mockFiles.values()][0]?.text).toBe("[00:01.00]Olhe para as estrelas");
    expect(cached?.result?.syncedText).toBe("[00:01.00]Olhe para as estrelas");
  });

  it("persiste o cache negativo de 'não encontrado'", async () => {
    const key = lyricsCacheKey({ title: "Inexistente", artist: "Artista" });
    await writePersistentLyrics(key, null);

    const cached = await readPersistentLyrics(key);

    expect(cached).not.toBeNull();
    expect(cached?.result).toBeNull();
  });

  it("descarta a entrada vencida e apaga a chave do AsyncStorage", async () => {
    const key = lyricsCacheKey({ title: "Vencida", artist: "Artista" });
    await writePersistentLyrics(key, plainResult);
    ageEntries(8 * DAY);

    await expect(readPersistentLyrics(key)).resolves.toBeNull();
    expect(storedKeys()).toHaveLength(0);
  });

  it("ignora entradas corrompidas ou de outra versão de formato", async () => {
    const key = lyricsCacheKey({ title: "Quebrada", artist: "Artista" });
    mockStorage.set("one.lyrics.lrclib.v6.corrompida", "{não é json");
    mockStorage.set("one.lyrics.lrclib.v6.antiga", JSON.stringify({ version: 5, savedAt: Date.now(), result: syncedResult }));

    await expect(readPersistentLyrics("corrompida")).resolves.toBeNull();
    await expect(readPersistentLyrics("antiga")).resolves.toBeNull();
    await expect(readPersistentLyrics(key)).resolves.toBeNull();
  });

  it("remove o cache legado (v5, via backend) na manutenção", async () => {
    mockStorage.set("one.lyrics.server.v5.abc", JSON.stringify({ version: 5, savedAt: Date.now(), result: syncedResult }));
    mockStorage.set("outra.chave", "x");

    await prunePersistentLyricsCache();

    expect(storedKeys()).toEqual(["outra.chave"]);
  });

  it(`poda as entradas mais antigas para manter no máximo ${LYRICS_CACHE_MAX_ENTRIES}`, async () => {
    for (let index = 0; index < LYRICS_CACHE_MAX_ENTRIES + 5; index += 1) {
      mockStorage.set(`one.lyrics.lrclib.v${LYRICS_CACHE_VERSION}.k${index}`, JSON.stringify({
        version: LYRICS_CACHE_VERSION,
        savedAt: Date.now() - (LYRICS_CACHE_MAX_ENTRIES + 5 - index) * 1000,
        result: syncedResult,
      }));
    }

    await writePersistentLyrics(lyricsCacheKey({ title: "Nova", artist: "Artista" }), syncedResult);

    expect(storedKeys().length).toBeLessThanOrEqual(LYRICS_CACHE_MAX_ENTRIES);
    expect(storedKeys()).not.toContain(`one.lyrics.lrclib.v${LYRICS_CACHE_VERSION}.k0`);
    expect(storedKeys()).not.toContain(`one.lyrics.lrclib.v${LYRICS_CACHE_VERSION}.k5`);
    expect(storedKeys()).toContain(`one.lyrics.lrclib.v${LYRICS_CACHE_VERSION}.k10`);
  });
});
