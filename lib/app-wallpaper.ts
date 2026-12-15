export const APP_WALLPAPER_STORAGE_KEY = "one.wallpaper.v1";

export type WallpaperAssetDescriptor = {
  type?: string | null;
  mimeType?: string | null;
  uri?: string | null;
  fileName?: string | null;
};

export type AppWallpaper = {
  type: "photo" | "video";
  uri: string;
  durationMs?: number;
};

const VIDEO_EXTENSIONS = new Set(["mp4", "mov", "m4v", "3gp", "webm", "mkv"]);
const IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "heic", "heif", "avif", "gif", "bmp"]);

export function getWallpaperMediaType(asset: WallpaperAssetDescriptor): "photo" | "video" | null {
  if (asset.type === "video") return "video";
  if (asset.type === "image") return "photo";
  const mimeType = asset.mimeType?.toLowerCase() ?? "";
  const extension = `${asset.fileName ?? ""} ${asset.uri ?? ""}`.match(/\.([a-z0-9]+)(?:[?#\s]|$)/i)?.[1]?.toLowerCase();

  if (asset.type === "video" || mimeType.startsWith("video/") || VIDEO_EXTENSIONS.has(extension ?? "")) return "video";
  if (asset.type === "image" || mimeType.startsWith("image/") || IMAGE_EXTENSIONS.has(extension ?? "")) return "photo";
  return null;
}

export function parseStoredAppWallpaper(value: string | null): AppWallpaper | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const candidate = parsed as Record<string, unknown>;
    if ((candidate.type !== "photo" && candidate.type !== "video") || typeof candidate.uri !== "string" || candidate.uri.length === 0) return null;
    if (candidate.type === "video") {
      const durationMs = typeof candidate.durationMs === "number" && Number.isFinite(candidate.durationMs) ? candidate.durationMs : undefined;
      if (durationMs !== undefined && (durationMs <= 0 || durationMs > 15_000)) return null;
      return { type: "video", uri: candidate.uri, durationMs };
    }
    return { type: "photo", uri: candidate.uri };
  } catch {
    return null;
  }
}
