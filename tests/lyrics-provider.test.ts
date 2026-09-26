import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearLyricsCache, loadLyricsForTrack } from "../lib/lyrics";

const mockStorage = vi.hoisted(() => new Map<string, string>());
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn((key: string) => Promise.resolve(mockStorage.get(key) ?? null)),
    setItem: vi.fn((key: string, value: string) => { mockStorage.set(key, value); return Promise.resolve(); }),
    removeItem: vi.fn((key: string) => { mockStorage.delete(key); return Promise.resolve(); }),
  },
}));

function response(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(),
    json: async () => body,
  } as Response;
}

describe("LRCLIB-only lyrics service", () => {
  beforeEach(() => {
    mockStorage.clear();
    clearLyricsCache();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("loads time-synchronized lyrics from LRCLIB using artist, title, and duration in seconds", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => response(200, {
      trackName: "Yellow",
      artistName: "Coldplay",
      duration: 267,
      syncedLyrics: "[00:01.00]Look at the stars",
      plainLyrics: "Look at the stars",
    }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await loadLyricsForTrack({ title: "Yellow", artist: "Coldplay", duration: 266, album: "Parachutes" });

    expect(result?.provider).toBe("LRCLIB");
    expect(result?.synced).toBe(true);
    expect(result?.lines[0]).toEqual({ time: 1, text: "Look at the stars." });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    const request = new URL(String(url));
    expect(request.origin).toBe("https://lrclib.net");
    expect(request.pathname).toBe("/api/get");
    expect(request.searchParams.get("track_name")).toBe("Yellow");
    expect(request.searchParams.get("artist_name")).toBe("Coldplay");
    expect(request.searchParams.get("album_name")).toBe("Parachutes");
    expect(request.searchParams.get("duration")).toBe("266");
    expect(new Headers(init?.headers).get("Lrclib-Client")).toContain("one/1.0");
  });

  it("continues within LRCLIB and prefers synchronized lyrics when exact lookup returns plain text", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname === "/api/get") return response(200, {
        trackName: "Yellow",
        artistName: "Coldplay",
        plainLyrics: "Look at the stars",
        syncedLyrics: null,
      });
      if (url.pathname === "/api/search" && url.searchParams.has("track_name")) {
        return response(200, [{
          trackName: "Coldplay - Yellow",
          artistName: "Coldplay",
          duration: 267,
          syncedLyrics: "[00:35.66]Look at the stars",
          plainLyrics: "Look at the stars",
        }]);
      }
      return response(500, { message: "unexpected request" });
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await loadLyricsForTrack({ title: "Yellow", artist: "Coldplay", duration: 267 });

    expect(result?.synced).toBe(true);
    expect(result?.lines[0]).toEqual({ time: 35.66, text: "Look at the stars." });
    expect(fetchMock.mock.calls.map(([url]) => new URL(String(url)).pathname)).toEqual(["/api/get", "/api/search"]);
    expect(fetchMock.mock.calls.every(([url]) => new URL(String(url)).origin === "https://lrclib.net")).toBe(true);
  });

  it("recovers from LRCLIB HTTP 520 on exact lookup by retrying and using search", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname === "/api/get") return response(520, { message: "origin error" });
      if (url.pathname === "/api/search" && url.searchParams.has("track_name")) {
        return response(200, [{
          trackName: "Keep It Tucked",
          artistName: "ThxSoMch",
          duration: 173,
          syncedLyrics: "[00:01.00]Recovered line",
          plainLyrics: "Recovered line",
        }]);
      }
      return response(404, { message: "not found" });
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await loadLyricsForTrack({ title: "Keep It Tucked", artist: "ThxSoMch", duration: 173 });

    expect(result?.synced).toBe(true);
    expect(result?.lines[0]?.text).toBe("Recovered line.");
    expect(fetchMock.mock.calls.filter(([url]) => new URL(String(url)).pathname === "/api/get")).toHaveLength(3);
    expect(new URL(String(fetchMock.mock.calls[3]?.[0])).pathname).toBe("/api/search");
  });

  it("searches by title alone when the track artist is unknown", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname === "/api/search" && url.searchParams.has("track_name")) {
        return response(200, [{ trackName: "Yellow", artistName: "Coldplay", syncedLyrics: "[00:01.00]Look at the stars" }]);
      }
      return response(404, { message: "not found" });
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await loadLyricsForTrack({ title: "Yellow", artist: "Artista desconhecido" });

    expect(result?.synced).toBe(true);
    const request = new URL(String(fetchMock.mock.calls[0][0]));
    expect(request.origin).toBe("https://lrclib.net");
    expect(request.pathname).toBe("/api/search");
    expect(request.searchParams.get("track_name")).toBe("Yellow");
    expect(request.searchParams.has("artist_name")).toBe(false);
  });

  it("shows no results when neither LRCLIB search returns a match", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => response(404, { message: "not found" }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await loadLyricsForTrack({ title: "Unknown track", artist: "Unknown artist" });

    expect(result).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls.map(([url]) => new URL(String(url)).pathname)).toEqual([
      "/api/search", "/api/search",
    ]);
    expect(fetchMock.mock.calls.every(([url]) => new URL(String(url)).origin === "https://lrclib.net")).toBe(true);
  });

  it("retries transient network failures within one lookup and caches only the recovered lyrics", async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new Error("network unavailable"))
      .mockRejectedValueOnce(new Error("network unavailable"))
      .mockResolvedValue(response(200, { syncedLyrics: "[00:01.00]Recovered lyrics" }));
    vi.stubGlobal("fetch", fetchMock);
    const track = { title: "Retry song", artist: "Retry artist" };

    const recovered = await loadLyricsForTrack(track);

    expect(recovered?.synced).toBe(true);
    expect(fetchMock.mock.calls).toHaveLength(3);
    expect(await loadLyricsForTrack(track)).toEqual(recovered);
    expect(fetchMock.mock.calls).toHaveLength(3);
    expect(fetchMock.mock.calls.every(([url]) => new URL(String(url)).origin === "https://lrclib.net")).toBe(true);
  });

  it("coalesces duplicate requests for the same track into one LRCLIB lookup", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => response(200, { syncedLyrics: "[00:01.00]Same request" }));
    vi.stubGlobal("fetch", fetchMock);
    const track = { title: "Concurrent song", artist: "One artist" };

    const [first, second] = await Promise.all([loadLyricsForTrack(track), loadLyricsForTrack(track)]);

    expect(first?.lines).toEqual(second?.lines);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not expose web, local-file, or translation lyrics sources in the app or player", async () => {
    const [{ readFileSync }, { join }] = await Promise.all([import("node:fs"), import("node:path")]);
    const app = readFileSync(join(process.cwd(), "app", "(tabs)", "index.tsx"), "utf8");
    const player = readFileSync(join(process.cwd(), "components", "player-lyrics.tsx"), "utf8");
    const screen = readFileSync(join(process.cwd(), "app", "(tabs)", "index.tsx"), "utf8");
    const service = readFileSync(join(process.cwd(), "lib", "lyrics.ts"), "utf8");
    expect(service).not.toMatch(/lyrics\.ovh|mymemory|NativeModules|FileSystem|readEmbeddedLyrics|readLocalLyrics/i);
    expect(app).not.toMatch(/translateLyrics|showPortugueseLyrics|translationLoading|Traduzir letra|name="language"/i);
    expect(player).not.toMatch(/Traduzir letra|ORIGINAL|PORTUGUÊS|onToggleTranslation|language/i);
    expect(player).toContain("Tentar novamente");
    expect(player).toContain("Falha na busca do LRCLIB");
    expect(screen).toContain("lyricsReloadAttempt");
    expect(screen).toContain("onRetry={() => setLyricsReloadAttempt");
  });
});
