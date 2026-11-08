import { describe, expect, it } from "vitest";
import { isAllowedWallpaperVideoDuration, parseStoredAppWallpaper } from "../lib/app-wallpaper";

describe("app wallpaper", () => {
  it("accepts a 15-second video but rejects longer or unknown durations", () => {
    expect(isAllowedWallpaperVideoDuration(15_000)).toBe(true);
    expect(isAllowedWallpaperVideoDuration(15_001)).toBe(false);
    expect(isAllowedWallpaperVideoDuration(0)).toBe(false);
    expect(isAllowedWallpaperVideoDuration(null)).toBe(false);
    expect(isAllowedWallpaperVideoDuration(Number.NaN)).toBe(false);
  });

  it("loads only valid photo and video wallpaper records", () => {
    expect(parseStoredAppWallpaper(JSON.stringify({ type: "photo", uri: "file:///wallpaper.jpg" }))).toEqual({
      type: "photo",
      uri: "file:///wallpaper.jpg",
    });
    expect(parseStoredAppWallpaper(JSON.stringify({ type: "video", uri: "file:///wallpaper.mp4", durationMs: 12_000 }))).toEqual({
      type: "video",
      uri: "file:///wallpaper.mp4",
      durationMs: 12_000,
    });
    expect(parseStoredAppWallpaper(JSON.stringify({ type: "video", uri: "file:///long.mp4", durationMs: 15_001 }))).toBeNull();
    expect(parseStoredAppWallpaper("not-json")).toBeNull();
    expect(parseStoredAppWallpaper(null)).toBeNull();
  });
});
