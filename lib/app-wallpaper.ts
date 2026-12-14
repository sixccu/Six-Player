export const APP_WALLPAPER_STORAGE_KEY = "one.wallpaper.v1";
export const MAX_WALLPAPER_VIDEO_DURATION_MS = 15_000;

export type WallpaperAssetDescriptor = {
  type?: string | null;
  mimeType?: string | null;
  uri?: string | null;
  fileName?: string | null;
  duration?: number | null;
};

export type WallpaperMediaType = "photo" | "video";

export type AppWallpaper =
  | { type: "photo"; uri: string }
  | { type: "video"; uri: string; durationMs: number };

const VIDEO_EXTENSIONS = new Set(["mp4", "mov", "m4v", "3gp", "webm", "mkv"]);
const IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "heic", "heif", "avif", "gif", "bmp"]);

export function getWallpaperMediaType(asset: WallpaperAssetDescriptor): WallpaperMediaType | null {
  const mimeType = asset.mimeType?.toLowerCase() ?? "";
  const extension = `${asset.fileName ?? ""} ${asset.uri ?? ""}`.match(/\.([a-z0-9]+)(?:[?#\s]|$)/i)?.[1]?.toLowerCase();
  const explicitVideo = asset.type === "video" || mimeType.startsWith("video/") || VIDEO_EXTENSIONS.has(extension ?? "");
  const explicitImage = asset.type === "image" || mimeType.startsWith("image/") || IMAGE_EXTENSIONS.has(extension ?? "");
  if (explicitVideo && explicitImage) return null;
  if (explicitVideo) return "video";
  if (explicitImage) return "photo";
  return null;
}

export function isValidWallpaperVideoDuration(durationMs: number | null | undefined): durationMs is number {
  return typeof durationMs === "number"
    && Number.isFinite(durationMs)
    && durationMs > 0
    && durationMs <= MAX_WALLPAPER_VIDEO_DURATION_MS;
}

export function isAppOwnedWallpaperUri(uri: string | null | undefined, documentsDirectory: string | null | undefined): boolean {
  if (!uri || !documentsDirectory) return false;
  const normalizedRoot = documentsDirectory.endsWith("/") ? documentsDirectory : `${documentsDirectory}/`;
  const ownedDirectory = `${normalizedRoot}wallpapers/`;
  return uri.startsWith(ownedDirectory) && !uri.slice(ownedDirectory.length).includes("../");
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
    if (candidate.type === "video" && typeof durationMs === "number" && isValidWallpaperVideoDuration(durationMs)) {
      return { type: "video", uri: candidate.uri, durationMs };
    }
    return null;
  } catch {
    return null;
  }
}
