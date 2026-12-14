import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  getWallpaperMediaType,
  isAppOwnedWallpaperUri,
  isValidWallpaperVideoDuration,
  parseStoredAppWallpaper,
} from "../lib/app-wallpaper";

const playerSource = readFileSync("app/(tabs)/index.tsx", "utf8");
const wallpaperLayerSource = readFileSync("components/app-wallpaper-layer.tsx", "utf8");

describe("app wallpaper", () => {
  it("accepts static images and identifies video assets without trusting conflicting metadata", () => {
    expect(getWallpaperMediaType({ type: "image", uri: "content://provider/photo" })).toBe("photo");
    expect(getWallpaperMediaType({ type: null, mimeType: "image/avif" })).toBe("photo");
    expect(getWallpaperMediaType({ type: null, fileName: "cover.webp" })).toBe("photo");
    expect(getWallpaperMediaType({ type: "video", uri: "content://provider/asset" })).toBe("video");
    expect(getWallpaperMediaType({ type: null, mimeType: "video/quicktime" })).toBe("video");
    expect(getWallpaperMediaType({ type: null, fileName: "wallpaper.MOV" })).toBe("video");
    expect(getWallpaperMediaType({ type: "image", fileName: "mislabeled.mp4" })).toBeNull();
    expect(getWallpaperMediaType({ type: "video", mimeType: "image/jpeg", uri: "asset" })).toBeNull();
    expect(getWallpaperMediaType({ type: null, uri: "content://provider/unknown" })).toBeNull();
  });

  it("accepts only a known, positive video duration of at most 15 seconds", () => {
    expect(isValidWallpaperVideoDuration(1)).toBe(true);
    expect(isValidWallpaperVideoDuration(15_000)).toBe(true);
    expect(isValidWallpaperVideoDuration(15_001)).toBe(false);
    expect(isValidWallpaperVideoDuration(0)).toBe(false);
    expect(isValidWallpaperVideoDuration(null)).toBe(false);
    expect(isValidWallpaperVideoDuration(Number.NaN)).toBe(false);
  });

  it("restores valid image/video records and rejects malformed or over-limit video state", () => {
    expect(parseStoredAppWallpaper(JSON.stringify({ type: "photo", uri: "file:///Documents/wallpapers/photo.jpg" }))).toEqual({
      type: "photo",
      uri: "file:///Documents/wallpapers/photo.jpg",
    });
    expect(parseStoredAppWallpaper(JSON.stringify({ type: "video", uri: "file:///Documents/wallpapers/clip.mp4", durationMs: 15_000 }))).toEqual({
      type: "video",
      uri: "file:///Documents/wallpapers/clip.mp4",
      durationMs: 15_000,
    });
    expect(parseStoredAppWallpaper(JSON.stringify({ type: "video", uri: "file:///Documents/wallpapers/long.mp4", durationMs: 15_001 }))).toBeNull();
    expect(parseStoredAppWallpaper(JSON.stringify({ type: "video", uri: "file:///Documents/wallpapers/unknown.mp4" }))).toBeNull();
    expect(parseStoredAppWallpaper("not-json")).toBeNull();
    expect(parseStoredAppWallpaper(null)).toBeNull();
  });

  it("restricts cleanup to copies stored inside the app-owned wallpaper directory", () => {
    const documents = "file:///app/Documents/";
    expect(isAppOwnedWallpaperUri("file:///app/Documents/wallpapers/clip.mp4", documents)).toBe(true);
    expect(isAppOwnedWallpaperUri("file:///other/photo.jpg", documents)).toBe(false);
    expect(isAppOwnedWallpaperUri("file:///app/Documents/other.jpg", documents)).toBe(false);
    expect(isAppOwnedWallpaperUri(null, documents)).toBe(false);
  });

  it("selects video with a picker limit and renders a muted, looping video wallpaper", () => {
    expect(playerSource).toContain('mediaTypes: ["images", "videos"]');
    expect(playerSource).toContain("videoMaxDuration: 15");
    expect(playerSource).toContain("readVideoDurationMs(copiedUri)");
    expect(playerSource).toContain("isAppOwnedWallpaperUri(uri, FileSystem.documentDirectory)");
    expect(wallpaperLayerSource).toContain("<VideoView");
    expect(wallpaperLayerSource).toContain("videoPlayer.loop = true");
    expect(wallpaperLayerSource).toContain("videoPlayer.muted = true");
    expect(wallpaperLayerSource).toContain("videoPlayer.volume = 0");
    expect(wallpaperLayerSource).toContain('videoPlayer.audioMixingMode = "mixWithOthers"');
    expect(wallpaperLayerSource).toContain('AppState.addEventListener("change"');
    expect(wallpaperLayerSource).toContain('player.addListener("sourceLoad"');
  });

  it("recovers Android picker results after MainActivity is recreated", () => {
    expect(playerSource).toContain("ImagePicker.getPendingResultAsync()");
    expect(playerSource).toContain("saveAppWallpaperAsset(pendingResult.assets[0], false)");
    expect(playerSource).toContain('if ("code" in pendingResult)');
    expect(playerSource).toContain("wallpaperPickerActiveRef.current");
  });
});
