/**
 * Converts server-relative storage paths into absolute URLs for native Image.
 * Web can keep the relative path when no base URL is available.
 */
export function resolveWallpaperUrl(imageUrl?: string, apiBaseUrl = ""): string | undefined {
  if (!imageUrl) return undefined;
  if (/^https?:\/\//i.test(imageUrl)) return imageUrl;
  if (!apiBaseUrl) return imageUrl;
  return `${apiBaseUrl.replace(/\/$/, "")}/${imageUrl.replace(/^\//, "")}`;
}
