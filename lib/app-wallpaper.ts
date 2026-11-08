export const APP_WALLPAPER_STORAGE_KEY = "one.wallpaper.v1";
export const MAX_APP_WALLPAPER_VIDEO_DURATION_MS = 15_000;

export type AppWallpaper = {
  type: "photo" | "video";
  uri: string;
  durationMs?: number;
};

export function isAllowedWallpaperVideoDuration(durationMs: number | null | undefined): durationMs is number {
  return (
    typeof durationMs === "number" &&
    Number.isFinite(durationMs) &&
    durationMs > 0 &&
    durationMs <= MAX_APP_WALLPAPER_VIDEO_DURATION_MS
  );
}

export function parseStoredAppWallpaper(value: string | null): AppWallpaper | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const candidate = parsed as Record<string, unknown>;
    if (typeof candidate.uri !== "string" || candidate.uri.length === 0) return null;
    if (candidate.type === "photo") return { type: "photo", uri: candidate.uri };
    const durationMs = candidate.durationMs;
    if (candidate.type === "video" && isAllowedWallpaperVideoDuration(durationMs as number | null | undefined)) {
      return { type: "video", uri: candidate.uri, durationMs: durationMs as number };
    }
    return null;
  } catch {
    return null;
  }
}
