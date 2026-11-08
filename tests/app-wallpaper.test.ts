import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getWallpaperMediaType, isAllowedWallpaperVideoDuration, parseStoredAppWallpaper } from "../lib/app-wallpaper";

const playerSource = readFileSync("app/(tabs)/index.tsx", "utf8");

describe("app wallpaper", () => {
  it("accepts a 15-second video but rejects longer or unknown durations", () => {
    expect(isAllowedWallpaperVideoDuration(15_000)).toBe(true);
    expect(isAllowedWallpaperVideoDuration(15_001)).toBe(false);
    expect(isAllowedWallpaperVideoDuration(0)).toBe(false);
    expect(isAllowedWallpaperVideoDuration(null)).toBe(false);
    expect(isAllowedWallpaperVideoDuration(Number.NaN)).toBe(false);
  });

  it("classifies media even when Android omits asset type or MIME", () => {
    expect(getWallpaperMediaType({ type: "video", uri: "content://provider/asset" })).toBe("video");
    expect(getWallpaperMediaType({ type: null, mimeType: "video/quicktime" })).toBe("video");
    expect(getWallpaperMediaType({ type: null, fileName: "wallpaper.MOV" })).toBe("video");
    expect(getWallpaperMediaType({ type: null, mimeType: "image/avif" })).toBe("photo");
    expect(getWallpaperMediaType({ type: null, fileName: "cover.webp" })).toBe("photo");
    expect(getWallpaperMediaType({ type: null, uri: "content://provider/unknown" })).toBeNull();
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

  it("recovers Android picker results after MainActivity is recreated", () => {
    expect(playerSource).toContain("ImagePicker.getPendingResultAsync()");
    expect(playerSource).toContain("saveAppWallpaperAsset(pendingResult.assets[0], false)");
    expect(playerSource).toContain('if ("code" in pendingResult)');
    expect(playerSource).toContain("wallpaperPickerActiveRef.current");
  });
});
