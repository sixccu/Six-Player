import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearLyricsCache, loadLyricsForTrack } from "../lib/lyrics";

const mockStorage = vi.hoisted(() => new Map<string, string>());
const mockApiCall = vi.hoisted(() => vi.fn());
const mockGetApiBaseUrl = vi.hoisted(() => vi.fn(() => "https://api.example"));
vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
vi.mock("@/constants/oauth", () => ({ getApiBaseUrl: mockGetApiBaseUrl }));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn((key: string) => Promise.resolve(mockStorage.get(key) ?? null)),
    setItem: vi.fn((key: string, value: string) => { mockStorage.set(key, value); return Promise.resolve(); }),
    removeItem: vi.fn((key: string) => { mockStorage.delete(key); return Promise.resolve(); }),
  },
}));
vi.mock("@/lib/_core/api", () => ({ apiCall: mockApiCall }));

const syncedResult = {
  lines: [{ time: 1, text: "Olhe para as estrelas." }],
  plainText: "Olhe para as estrelas",
  syncedText: "[00:01.00]Olhe para as estrelas",
  synced: true,
  provider: "LRCLIB" as const,
};

describe("server-backed lyrics client", () => {
  beforeEach(() => {
    mockStorage.clear();
    clearLyricsCache();
    mockApiCall.mockReset();
    mockGetApiBaseUrl.mockReturnValue("https://api.example");
  });

  it("loads both LRCLIB variants through the app server and includes track metadata", async () => {
    mockApiCall.mockResolvedValue(syncedResult);

    const result = await loadLyricsForTrack({ title: "Yellow", artist: "Coldplay", album: "Parachutes", duration: 267 });

    expect(result).toEqual(syncedResult);
    expect(mockApiCall).toHaveBeenCalledTimes(1);
    const [endpoint] = mockApiCall.mock.calls[0] as [string];
    const request = new URL(endpoint, "https://app.example");
    expect(request.pathname).toBe("/api/lyrics");
    expect(request.searchParams.get("title")).toBe("Yellow");
    expect(request.searchParams.get("artist")).toBe("Coldplay");
    expect(request.searchParams.get("album")).toBe("Parachutes");
    expect(request.searchParams.get("duration")).toBe("267");
  });

  it("reuses persistent device cache without contacting the server again", async () => {
    mockApiCall.mockResolvedValue(syncedResult);
    const track = { title: "Yellow", artist: "Coldplay" };

    await loadLyricsForTrack(track);
    clearLyricsCache();
    const cached = await loadLyricsForTrack(track);

    expect(cached).toEqual(syncedResult);
    expect(mockApiCall).toHaveBeenCalledTimes(1);
  });

  it("reparses Enhanced LRC timestamps from the preserved syncedText, including after cache reload", async () => {
    mockApiCall.mockResolvedValue({
      ...syncedResult,
      lines: [{ time: 1, text: "Never gonna" }],
      syncedText: "[00:01.00]<00:01.00>Never <00:01.42>gonna",
    });
    const track = { title: "Karaoke test", artist: "One artist" };
    const first = await loadLyricsForTrack(track);
    expect(first?.lines[0].words).toEqual([{ time: 1, text: "Never " }, { time: 1.42, text: "gonna" }]);

    clearLyricsCache();
    const cached = await loadLyricsForTrack(track);
    expect(cached?.lines[0].words).toEqual(first?.lines[0].words);
    expect(mockApiCall).toHaveBeenCalledTimes(1);
  });

  it("returns no result when the server has no lyrics", async () => {
    mockApiCall.mockResolvedValue(null);

    await expect(loadLyricsForTrack({ title: "Unknown track", artist: "Unknown artist" })).resolves.toBeNull();
    expect(mockApiCall).toHaveBeenCalledTimes(1);
  });

  it("explains when a native build is missing its public backend URL", async () => {
    mockGetApiBaseUrl.mockReturnValue("");

    await expect(loadLyricsForTrack({ title: "No server", artist: "One artist" }))
      .rejects.toThrow("EXPO_PUBLIC_API_BASE_URL");
    expect(mockApiCall).not.toHaveBeenCalled();
  });

  it("coalesces concurrent requests for the same track into one server lookup", async () => {
    let signalStarted: (() => void) | undefined;
    const started = new Promise<void>((resolve) => { signalStarted = resolve; });
    let resolveRequest: ((value: typeof syncedResult) => void) | undefined;
    mockApiCall.mockImplementation(() => {
      signalStarted?.();
      return new Promise((resolve) => { resolveRequest = resolve; });
    });
    const track = { title: "Concurrent song", artist: "One artist" };

    const first = loadLyricsForTrack(track);
    const second = loadLyricsForTrack(track);
    await started;
    resolveRequest?.(syncedResult);

    const [firstResult, secondResult] = await Promise.all([first, second]);
    expect(firstResult).toEqual(secondResult);
    expect(mockApiCall).toHaveBeenCalledTimes(1);
  });

  it("keeps app/player behavior limited to LRCLIB through the server endpoint", async () => {
    const [{ readFileSync }, { join }] = await Promise.all([import("node:fs"), import("node:path")]);
    const app = readFileSync(join(process.cwd(), "app", "(tabs)", "index.tsx"), "utf8");
    const player = readFileSync(join(process.cwd(), "components", "player-lyrics.tsx"), "utf8");
    const client = readFileSync(join(process.cwd(), "lib", "lyrics.ts"), "utf8");
    const server = readFileSync(join(process.cwd(), "server", "lyrics.ts"), "utf8");
    const envLoader = readFileSync(join(process.cwd(), "scripts", "load-env.js"), "utf8");
    expect(client).not.toMatch(/lrclib\.net\/api|lyrics\.ovh|mymemory|NativeModules|FileSystem|readEmbeddedLyrics|readLocalLyrics/i);
    expect(server).toContain("https://lrclib.net/api/get");
    expect(server).toContain("https://lrclib.net/api/search");
    expect(envLoader).toContain('API_BASE_URL: "EXPO_PUBLIC_API_BASE_URL"');
    expect(app).not.toMatch(/translateLyrics|showPortugueseLyrics|translationLoading|Traduzir letra|name="language"/i);
    expect(player).not.toMatch(/Traduzir letra|ORIGINAL|PORTUGUÊS|onToggleTranslation|language/i);
    expect(player).toContain("Tentar novamente");
    expect(player).toContain("Sincronizadas");
    expect(player).not.toContain("Simples");
    expect(player).toContain("Boolean(result?.synced)");
    expect(app).toContain("lyricsReloadAttempt");
    expect(app).toContain("const retryLyrics = useCallback(() => setLyricsReloadAttempt");
    expect(app).toContain("onRetry={retryLyrics}");
  });
});
