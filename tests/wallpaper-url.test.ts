import { describe, expect, it } from "vitest";

import { resolveWallpaperUrl } from "../lib/wallpaper-url";

describe("resolveWallpaperUrl", () => {
  it("converts a server-relative storage path to an absolute API URL", () => {
    expect(resolveWallpaperUrl("/manus-storage/one/wallpapers/original.jpg", "https://api.example.com/"))
      .toBe("https://api.example.com/manus-storage/one/wallpapers/original.jpg");
  });

  it("keeps an already absolute URL unchanged", () => {
    const url = "https://cdn.example.com/wallpaper.jpg";
    expect(resolveWallpaperUrl(url, "https://api.example.com")).toBe(url);
  });

  it("returns undefined when no wallpaper URL is available", () => {
    expect(resolveWallpaperUrl(undefined, "https://api.example.com")).toBeUndefined();
  });
});
