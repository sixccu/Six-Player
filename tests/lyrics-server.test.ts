import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearServerLyricsMemoryCache, loadServerLyricsForTrack, type LyricsCacheStore, type StoredLyrics } from "../server/lyrics";

function response(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(),
    json: async () => body,
  } as Response;
}
function createStore() {
  const records = new Map<string, StoredLyrics>();
  const store: LyricsCacheStore = {
    get: vi.fn(async (key) => records.get(key) ?? null),
    set: vi.fn(async (key, _track, value) => { records.set(key, value); }),
  };
  return { records, store };
}

describe("durable server-side LRCLIB cache", () => {
  beforeEach(() => {
    clearServerLyricsMemoryCache();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("fetches and retains plain plus synced LRCLIB text, preferring synced lines", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => response(200, {
      trackName: "Yellow",
      artistName: "Coldplay",
      duration: 267,
      plainLyrics: "Look at the stars\nLook how they shine for you",
      syncedLyrics: "[00:01.00]Look at the stars\n[00:04.00]Look how they shine for you",
    }));
    vi.stubGlobal("fetch", fetchMock);
    const { store } = createStore();

    const result = await loadServerLyricsForTrack({ title: "Yellow", artist: "Coldplay", duration: 266 }, store);

    expect(result?.synced).toBe(true);
    expect(result?.plainText).toBe("Look at the stars\nLook how they shine for you");
    expect(result?.syncedText).toContain("[00:01.00]");
    expect(result?.lines[0]).toEqual({ time: 1, text: "Look at the stars." });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(store.set).toHaveBeenCalledTimes(1);
    const [url] = fetchMock.mock.calls[0] as [RequestInfo | URL];
    const request = new URL(String(url));
    expect(request.origin).toBe("https://lrclib.net");
    expect(request.pathname).toBe("/api/get");
    expect(request.searchParams.get("duration")).toBe("266");
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get("Lrclib-Client")).toContain("one/1.0");
  });

  it("falls back to LRCLIB search when exact lookup returns transient HTTP 520", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname === "/api/get") return response(520, {});
      return response(200, [{
        trackName: "Keep It Tucked",
        artistName: "ThxSoMch",
        plainLyrics: "You keep it tucked",
        syncedLyrics: "[00:35.00]You keep it tucked",
      }]);
    });
    vi.stubGlobal("fetch", fetchMock);
    const { store } = createStore();

    const result = await loadServerLyricsForTrack({ title: "Keep It Tucked", artist: "ThxSoMch" }, store);

    expect(result?.synced).toBe(true);
    expect(result?.lines[0]).toEqual({ time: 35, text: "You keep it tucked." });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(new URL(String(fetchMock.mock.calls[1]?.[0])).pathname).toBe("/api/search");
  });

  it("serves a stored database result after the in-memory process cache is cleared", async () => {
    const fetchMock = vi.fn(async () => response(200, {
      trackName: "Persisted song",
      artistName: "Artist",
      plainLyrics: "Saved on the server",
      syncedLyrics: "[00:02.00]Saved on the server",
    }));
    vi.stubGlobal("fetch", fetchMock);
    const { store } = createStore();
    const track = { title: "Persisted song", artist: "Artist", duration: 181 };

    const first = await loadServerLyricsForTrack(track, store);
    clearServerLyricsMemoryCache();
    const second = await loadServerLyricsForTrack({ ...track, duration: 184 }, store);

    expect(second).toEqual(first);
    expect(second?.plainText).toBe("Saved on the server");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(store.set).toHaveBeenCalledTimes(1);
  });

  it("separates different versions of the same title by duration while tolerating small reports", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const duration = Number(new URL(String(input)).searchParams.get("duration"));
      return response(200, { trackName: "Same", artistName: "Artist", syncedLyrics: `[00:01.00]Version ${duration}` });
    });
    vi.stubGlobal("fetch", fetchMock);
    const { store } = createStore();
    const first = await loadServerLyricsForTrack({ title: "Same", artist: "Artist", duration: 181 }, store);
    const nearbyReport = await loadServerLyricsForTrack({ title: "Same", artist: "Artist", duration: 184 }, store);
    const remaster = await loadServerLyricsForTrack({ title: "Same", artist: "Artist", duration: 240 }, store);

    expect(first?.lines[0]?.text).toBe("Version 181.");
    expect(nearbyReport).toEqual(first);
    expect(remaster?.lines[0]?.text).toBe("Version 240.");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(store.set).toHaveBeenCalledTimes(2);
  });

  it("refreshes a positive cache entry after its 30-day validity period", async () => {
    let requestCount = 0;
    const fetchMock = vi.fn(async () => {
      requestCount += 1;
      return response(200, { syncedLyrics: `[00:01.00]Refresh ${requestCount}` });
    });
    vi.stubGlobal("fetch", fetchMock);
    const { records, store } = createStore();
    const track = { title: "Refresh me", artist: "Artist", duration: 180 };
    await loadServerLyricsForTrack(track, store);
    const [key, entry] = [...records.entries()][0];
    records.set(key, { ...entry, cachedAt: Date.now() - 31 * 24 * 60 * 60 * 1000 });
    clearServerLyricsMemoryCache();

    const refreshed = await loadServerLyricsForTrack(track, store);
    expect(refreshed?.lines[0]?.text).toBe("Refresh 2.");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(store.set).toHaveBeenCalledTimes(2);
  });

  it("exposes plain-only lyrics when LRCLIB has no synchronized track", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname === "/api/get") return response(200, { plainLyrics: "First line\nSecond line", syncedLyrics: null });
      return response(200, []);
    });
    vi.stubGlobal("fetch", fetchMock);
    const { store } = createStore();

    const result = await loadServerLyricsForTrack({ title: "Plain song", artist: "Plain artist" }, store);

    expect(result?.synced).toBe(false);
    expect(result?.syncedText).toBeNull();
    expect(result?.plainText).toBe("First line\nSecond line");
    expect(result?.lines.map((line) => line.time)).toEqual([-1, -1]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("caches a not-found result briefly, preventing repeat LRCLIB searches", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      return url.pathname === "/api/get" ? response(404, {}) : response(200, []);
    });
    vi.stubGlobal("fetch", fetchMock);
    const { records, store } = createStore();
    const track = { title: "Missing song", artist: "Missing artist" };

    await expect(loadServerLyricsForTrack(track, store)).resolves.toBeNull();
    clearServerLyricsMemoryCache();
    await expect(loadServerLyricsForTrack(track, store)).resolves.toBeNull();

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(store.set).toHaveBeenCalledTimes(1);
    expect([...records.values()][0]?.found).toBe(false);
  });

  it("coalesces simultaneous server requests for one track", async () => {
    let signalStarted: (() => void) | undefined;
    const started = new Promise<void>((resolve) => { signalStarted = resolve; });
    let resolveFetch: ((value: Response) => void) | undefined;
    const fetchMock = vi.fn(() => {
      signalStarted?.();
      return new Promise<Response>((resolve) => { resolveFetch = resolve; });
    });
    vi.stubGlobal("fetch", fetchMock);
    const { store } = createStore();
    const track = { title: "Same request", artist: "One artist" };

    const first = loadServerLyricsForTrack(track, store);
    const second = loadServerLyricsForTrack(track, store);
    await started;
    resolveFetch?.(response(200, { syncedLyrics: "[00:01.00]Same request" }));

    const [firstResult, secondResult] = await Promise.all([first, second]);
    expect(firstResult).toEqual(secondResult);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(store.set).toHaveBeenCalledTimes(1);
  });
});
