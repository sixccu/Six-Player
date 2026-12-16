import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getWallpaperMediaType, parseStoredAppWallpaper } from "../lib/app-wallpaper";

const playerSource = readFileSync("app/(tabs)/index.tsx", "utf8");
const wallpaperLayerSource = readFileSync("components/app-wallpaper-layer.tsx", "utf8");

describe("app wallpaper", () => {
  it("accepts supported images and rejects videos", () => {
    expect(getWallpaperMediaType({ type: "image", uri: "content://provider/photo" })).toBe("photo");
    expect(getWallpaperMediaType({ type: null, mimeType: "image/avif" })).toBe("photo");
    expect(getWallpaperMediaType({ type: null, fileName: "cover.webp" })).toBe("photo");
    expect(getWallpaperMediaType({ type: "video", uri: "content://provider/asset" })).toBeNull();
    expect(getWallpaperMediaType({ type: null, mimeType: "video/quicktime" })).toBeNull();
    expect(getWallpaperMediaType({ type: null, fileName: "wallpaper.MOV" })).toBeNull();
    expect(getWallpaperMediaType({ type: "image", fileName: "mislabeled.mp4" })).toBe("photo");
    expect(getWallpaperMediaType({ type: null, uri: "content://provider/unknown" })).toBeNull();
  });

  it("loads saved image wallpapers and rejects legacy video wallpapers", () => {
    expect(parseStoredAppWallpaper(JSON.stringify({ type: "photo", uri: "file:///wallpaper.jpg" }))).toEqual({
      type: "photo",
      uri: "file:///wallpaper.jpg",
    });
    expect(parseStoredAppWallpaper(JSON.stringify({ type: "video", uri: "file:///wallpaper.mp4", durationMs: 12_000 }))).toBeNull();
    expect(parseStoredAppWallpaper("not-json")).toBeNull();
    expect(parseStoredAppWallpaper(null)).toBeNull();
  });

  it("opens the picker for images only and renders a static image wallpaper", () => {
    expect(playerSource).toContain('mediaTypes: ["images"]');
    expect(playerSource).not.toContain("videoMaxDuration");
    expect(wallpaperLayerSource).toContain("<ExpoImage");
    expect(wallpaperLayerSource).not.toContain("expo-video");
  });

  it("recovers Android picker results after MainActivity is recreated", () => {
    expect(playerSource).toContain("ImagePicker.getPendingResultAsync()");
    expect(playerSource).toContain("saveAppWallpaperAsset(pendingResult.assets[0], false)");
    expect(playerSource).toContain('if ("code" in pendingResult)');
    expect(playerSource).toContain("wallpaperPickerActiveRef.current");
  });
});
