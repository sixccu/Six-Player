import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearLyricsCache, loadLyricsForTrack } from "../lib/lyrics";

const mockStorage = vi.hoisted(() => new Map<string, string>());
const mockApiCall = vi.hoisted(() => vi.fn());
const mockGetApiBaseUrl = vi.hoisted(() => vi.fn(() => "https://api.example"));
vi.mock("expo-file-system/legacy", () => ({
  documentDirectory: "file:///documents/",
  cacheDirectory: "file:///cache/",
  EncodingType: { UTF8: "utf8" },
  getInfoAsync: vi.fn(() => Promise.resolve({ exists: false })),
  makeDirectoryAsync: vi.fn(() => Promise.resolve()),
  writeAsStringAsync: vi.fn(() => Promise.resolve()),
  readAsStringAsync: vi.fn(() => Promise.resolve("")),
}));
vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
vi.mock("@/constants/oauth", () => ({ getApiBaseUrl: mockGetApiBaseUrl }));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn((key: string) => Promise.resolve(mockStorage.get(key) ?? null)),
    setItem: vi.fn((key: string, value: string) => { mockStorage.set(key, value); return Promise.resolve(); }),
    removeItem: vi.fn((key: string) => { mockStorage.delete(key); return Promise.resolve(); }),
    getAllKeys: vi.fn(() => Promise.resolve([...mockStorage.keys()])),
  },
}));
vi.mock("@/lib/_core/api", () => ({ apiCall: mockApiCall }));

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

function response(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(),
    json: async () => body,
  } as unknown as Response;
}
function requestedPath(input: RequestInfo | URL) {
  return new URL(String(input)).pathname;
}
function ageCachedEntries(ageMs: number) {
  for (const [key, raw] of [...mockStorage]) {
    const entry = JSON.parse(raw) as { savedAt: number };
    mockStorage.set(key, JSON.stringify({ ...entry, savedAt: Date.now() - ageMs }));
  }
}
const syncedRecord = {
  trackName: "Yellow",
  artistName: "Coldplay",
  duration: 267,
  plainLyrics: "Look at the stars",
  syncedLyrics: "[00:01.00]Look at the stars",
};
const syncedResult = {
  lines: [{ time: 1, text: "Look at the stars." }],
  plainText: "Look at the stars",
  syncedText: "[00:01.00]Look at the stars",
  synced: true,
  provider: "LRCLIB" as const,
};
const track = { title: "Yellow", artist: "Coldplay", album: "Parachutes", duration: 267 };

describe("cliente de letras direto no LRCLIB com cache local", () => {
  beforeEach(() => {
    mockStorage.clear();
    clearLyricsCache();
    mockApiCall.mockReset();
    mockGetApiBaseUrl.mockReturnValue("https://api.example");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("busca direto no LRCLIB, sem passar pelo backend do app", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL) => response(200, syncedRecord));
    vi.stubGlobal("fetch", fetchMock);

    const result = await loadLyricsForTrack(track);

    expect(result).toEqual(syncedResult);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(requestedPath(fetchMock.mock.calls[0]?.[0] as RequestInfo | URL)).toBe("/api/get");
    expect(mockApiCall).not.toHaveBeenCalled();
    expect(mockStorage.size).toBe(1);
  });

  it("não repete a chamada enquanto o cache local está válido", async () => {
    const fetchMock = vi.fn(async () => response(200, syncedRecord));
    vi.stubGlobal("fetch", fetchMock);

    const first = await loadLyricsForTrack(track);
    clearLyricsCache();
    const cached = await loadLyricsForTrack(track);

    expect(cached).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(mockApiCall).not.toHaveBeenCalled();
  });

  it("mantém a letra sincronizada por 30 dias e só então busca de novo", async () => {
    const fetchMock = vi.fn(async () => response(200, syncedRecord));
    vi.stubGlobal("fetch", fetchMock);

    await loadLyricsForTrack(track);
    clearLyricsCache();
    ageCachedEntries(29 * DAY);
    await expect(loadLyricsForTrack(track)).resolves.toEqual(syncedResult);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    clearLyricsCache();
    ageCachedEntries(31 * DAY);
    await expect(loadLyricsForTrack(track)).resolves.toEqual(syncedResult);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("mantém a letra simples por 7 dias e renova depois disso", async () => {
    const fetchMock = vi.fn(async () => response(200, {
      trackName: "Plain song",
      artistName: "Plain artist",
      duration: 180,
      plainLyrics: "First line\nSecond line",
      syncedLyrics: null,
    }));
    vi.stubGlobal("fetch", fetchMock);
    const plainTrack = { title: "Plain song", artist: "Plain artist", duration: 180 };

    const result = await loadLyricsForTrack(plainTrack);
    expect(result?.synced).toBe(false);
    expect(result?.syncedText).toBeNull();
    expect(result?.lines.map((line) => line.time)).toEqual([-1, -1]);

    clearLyricsCache();
    ageCachedEntries(6 * DAY);
    await loadLyricsForTrack(plainTrack);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    clearLyricsCache();
    ageCachedEntries(8 * DAY);
    await loadLyricsForTrack(plainTrack);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("cacheia 'não encontrado' por 12 horas para não repetir buscas inúteis", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => (
      requestedPath(input) === "/api/get" ? response(404, {}) : response(200, [])
    ));
    vi.stubGlobal("fetch", fetchMock);
    const missingTrack = { title: "Missing song", artist: "Missing artist" };

    await expect(loadLyricsForTrack(missingTrack)).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);

    clearLyricsCache();
    ageCachedEntries(11 * HOUR);
    await expect(loadLyricsForTrack(missingTrack)).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);

    clearLyricsCache();
    ageCachedEntries(13 * HOUR);
    await expect(loadLyricsForTrack(missingTrack)).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("não cacheia 429 como 'não encontrado'", async () => {
    const fetchMock = vi.fn(async () => response(429, {}));
    vi.stubGlobal("fetch", fetchMock);
    mockGetApiBaseUrl.mockReturnValue("");

    await expect(loadLyricsForTrack(track)).rejects.toThrow(/limitou temporariamente as consultas/);
    expect(mockStorage.size).toBe(0);

    fetchMock.mockImplementation(async () => response(200, syncedRecord));
    clearLyricsCache();
    await expect(loadLyricsForTrack(track)).resolves.toEqual(syncedResult);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("devolve erro amigável quando o LRCLIB está fora do ar e não há backend de reserva", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => response(503, {})));
    mockGetApiBaseUrl.mockReturnValue("");

    await expect(loadLyricsForTrack(track)).rejects.toThrow(/O LRCLIB respondeu com erro HTTP 503/);
    expect(mockApiCall).not.toHaveBeenCalled();
  });

  it("usa o proxy do app como reserva quando o LRCLIB falha por rede", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Network request failed"); }));
    mockApiCall.mockResolvedValue(syncedResult);

    const result = await loadLyricsForTrack(track);

    expect(result).toEqual(syncedResult);
    expect(mockApiCall).toHaveBeenCalledTimes(1);
    const request = new URL(mockApiCall.mock.calls[0]?.[0] as string, "https://app.example");
    expect(request.pathname).toBe("/api/lyrics");
    expect(request.searchParams.get("title")).toBe("Yellow");
    expect(request.searchParams.get("artist")).toBe("Coldplay");
    expect(request.searchParams.get("album")).toBe("Parachutes");
    expect(request.searchParams.get("duration")).toBe("267");
  });

  it("recusa um formato inválido devolvido pelo proxy", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Network request failed"); }));
    mockApiCall.mockResolvedValue({ provider: "OUTRO", lines: [] });

    await expect(loadLyricsForTrack(track)).rejects.toThrow(/formato de letras inválido/);
  });

  it("reprocessa Enhanced LRC do syncedText, inclusive após recarregar do cache", async () => {
    const fetchMock = vi.fn(async () => response(200, {
      trackName: "Karaoke test",
      artistName: "One artist",
      plainLyrics: "Never gonna",
      syncedLyrics: "[00:01.00]<00:01.00>Never <00:01.42>gonna",
    }));
    vi.stubGlobal("fetch", fetchMock);
    const karaokeTrack = { title: "Karaoke test", artist: "One artist" };

    const first = await loadLyricsForTrack(karaokeTrack);
    expect(first?.lines[0].words).toEqual([{ time: 1, text: "Never " }, { time: 1.42, text: "gonna" }]);

    clearLyricsCache();
    const cached = await loadLyricsForTrack(karaokeTrack);
    expect(cached?.lines[0].words).toEqual(first?.lines[0].words);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("ignora o cache quando bypassCache é pedido (botão 'Tentar novamente')", async () => {
    const fetchMock = vi.fn(async () => response(200, syncedRecord));
    vi.stubGlobal("fetch", fetchMock);

    await loadLyricsForTrack(track);
    await loadLyricsForTrack(track, { bypassCache: true });

    expect(fetchMock).toHaveBeenCalledTimes(2);
  }, 15_000);

  it("coalesce buscas simultâneas da mesma faixa em uma única requisição", async () => {
    let signalStarted: (() => void) | undefined;
    const started = new Promise<void>((resolve) => { signalStarted = resolve; });
    let resolveFetch: ((value: Response) => void) | undefined;
    const fetchMock = vi.fn(() => {
      signalStarted?.();
      return new Promise<Response>((resolve) => { resolveFetch = resolve; });
    });
    vi.stubGlobal("fetch", fetchMock);

    const first = loadLyricsForTrack(track);
    const second = loadLyricsForTrack(track);
    await started;
    resolveFetch?.(response(200, syncedRecord));

    const [firstResult, secondResult] = await Promise.all([first, second]);
    expect(firstResult).toEqual(secondResult);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("mantém a integração do app com o player e o proxy de reserva", async () => {
    const [{ readFileSync }, { join }] = await Promise.all([import("node:fs"), import("node:path")]);
    const app = readFileSync(join(process.cwd(), "app", "(tabs)", "index.tsx"), "utf8");
    const player = readFileSync(join(process.cwd(), "components", "player-lyrics.tsx"), "utf8");
    const client = readFileSync(join(process.cwd(), "lib", "lyrics.ts"), "utf8");
    const lrclib = readFileSync(join(process.cwd(), "lib", "lrclib.ts"), "utf8");
    const server = readFileSync(join(process.cwd(), "server", "lyrics.ts"), "utf8");
    const envLoader = readFileSync(join(process.cwd(), "scripts", "load-env.js"), "utf8");
    expect(client).toContain("loadLyricsForTrack");
    expect(client).toContain("/api/lyrics");
    expect(client).not.toMatch(/lyrics\.ovh|mymemory|NativeModules|FileSystem|readEmbeddedLyrics|readLocalLyrics/i);
    expect(lrclib).toContain("https://lrclib.net");
    expect(lrclib).toContain("/api/get");
    expect(lrclib).toContain("/api/search");
    expect(lrclib).toContain("SixPlayer/1.1.0");
    expect(server).toContain("https://lrclib.net/api/get");
    expect(envLoader).toContain('API_BASE_URL: "EXPO_PUBLIC_API_BASE_URL"');
    expect(app).not.toMatch(/translateLyrics|showPortugueseLyrics|translationLoading|Traduzir letra|name="language"/i);
    expect(player).not.toMatch(/Traduzir letra|ORIGINAL|PORTUGUÊS|onToggleTranslation|language/i);
    expect(player).toContain("Tentar novamente");
    expect(player).toContain("Sincronizadas");
    expect(player).not.toContain("Simples");
    expect(player).toContain("Boolean(result?.synced)");
    expect(app).toContain("lyricsReloadAttempt");
    expect(app).toContain("lyricsRetryTrackIdRef.current = activeTrackRef.current?.id ?? null");
    expect(app).toContain("const bypassCache = lyricsReloadAttempt > 0 && lyricsRetryTrackIdRef.current === lyricsTrackId");
    expect(app).toContain("onRetry={retryLyrics}");
  });
});
