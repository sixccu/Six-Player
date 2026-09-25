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
  });

  it("loads lyrics from LRCLIB and sends only requests to lrclib.net", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => response(200, {
      trackName: "Yellow",
      artistName: "Coldplay",
      syncedLyrics: "[00:01.00]Look at the stars",
      plainLyrics: "Look at the stars",
    }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await loadLyricsForTrack({ title: "Yellow", artist: "Coldplay", duration: 260 });

    expect(result?.provider).toBe("LRCLIB");
    expect(result?.synced).toBe(true);
    expect(result?.lines[0].text).toBe("Look at the stars.");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    for (const [input, init] of fetchMock.mock.calls) {
      expect(String(input)).toMatch(/^https:\/\/lrclib\.net\/api\//);
      expect(new Headers(init?.headers).get("Lrclib-Client")).toContain("one/1.0");
    }
  });

  it("uses only LRCLIB's exact and search endpoints when no lyrics match", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => response(404, { message: "not found" }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await loadLyricsForTrack({ title: "Unknown track", artist: "Unknown artist" });

    expect(result).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
      expect.stringMatching(/^https:\/\/lrclib\.net\/api\/get\?/),
      expect.stringMatching(/^https:\/\/lrclib\.net\/api\/search\?/),
    ]);
  });

  it("does not expose web, local-file, or translation lyrics sources in the app or player", async () => {
    const [{ readFileSync }, { join }] = await Promise.all([import("node:fs"), import("node:path")]);
    const app = readFileSync(join(process.cwd(), "app", "(tabs)", "index.tsx"), "utf8");
    const player = readFileSync(join(process.cwd(), "components", "player-lyrics.tsx"), "utf8");
    const service = readFileSync(join(process.cwd(), "lib", "lyrics.ts"), "utf8");

    expect(service).not.toMatch(/lyrics\.ovh|mymemory|NativeModules|FileSystem|readEmbeddedLyrics|readLocalLyrics/i);
    expect(app).not.toMatch(/translateLyrics|showPortugueseLyrics|translationLoading|Traduzir letra|name="language"/i);
    expect(player).not.toMatch(/Traduzir letra|ORIGINAL|PORTUGUÊS|onToggleTranslation|language/i);
  });
});
