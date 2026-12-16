export const APP_WALLPAPER_STORAGE_KEY = "one.wallpaper.v1";

export type WallpaperAssetDescriptor = {
  type?: string | null;
  mimeType?: string | null;
  uri?: string | null;
  fileName?: string | null;
};

export type AppWallpaper = {
  type: "photo";
  uri: string;
};

const IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "heic", "heif", "avif", "gif", "bmp"]);

export function getWallpaperMediaType(asset: WallpaperAssetDescriptor): "photo" | null {
  if (asset.type === "video" || asset.mimeType?.toLowerCase().startsWith("video/")) return null;
  if (asset.type === "image") return "photo";
  const extension = `${asset.fileName ?? ""} ${asset.uri ?? ""}`.match(/\.([a-z0-9]+)(?:[?#\s]|$)/i)?.[1]?.toLowerCase();
  if (IMAGE_EXTENSIONS.has(extension ?? "") || asset.mimeType?.toLowerCase().startsWith("image/")) return "photo";
  return null;
}

export function parseStoredAppWallpaper(value: string | null): AppWallpaper | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const candidate = parsed as Record<string, unknown>;
    if (candidate.type !== "photo" || typeof candidate.uri !== "string" || candidate.uri.length === 0) return null;
    return { type: "photo", uri: candidate.uri };
  } catch {
    return null;
  }
}
