export type WallpaperTheme = {
  accent: string;
  accentSoft: string;
  accentSurface: string;
  accentBorder: string;
  accentText: string;
};

const DEFAULT_WALLPAPER_ACCENT = "#303030";

function normalizeHex(value: string | undefined) {
  const raw = value?.replace("#", "").trim() ?? "";
  if (/^[0-9a-f]{3}$/i.test(raw)) {
    return `#${raw.split("").map((channel) => `${channel}${channel}`).join("").toLowerCase()}`;
  }
  if (/^[0-9a-f]{6}$/i.test(raw)) return `#${raw.toLowerCase()}`;
  return DEFAULT_WALLPAPER_ACCENT;
}

export function rgbaFromHex(value: string | undefined, alpha: number) {
  const hex = normalizeHex(value).slice(1);
  const red = Number.parseInt(hex.slice(0, 2), 16);
  const green = Number.parseInt(hex.slice(2, 4), 16);
  const blue = Number.parseInt(hex.slice(4, 6), 16);
  return `rgba(${red},${green},${blue},${Math.max(0, Math.min(1, alpha))})`;
}

export function lightenHex(value: string | undefined, amount: number) {
  const hex = normalizeHex(value).slice(1);
  const channels = [0, 2, 4].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16));
  return `#${channels.map((channel) => Math.min(255, Math.round(channel + (255 - channel) * amount)).toString(16).padStart(2, "0")).join("")}`;
}

export function getWallpaperTheme(value?: string): WallpaperTheme {
  const accent = normalizeHex(value);
  return {
    accent,
    accentSoft: rgbaFromHex(accent, 0.42),
    accentSurface: rgbaFromHex(accent, 0.18),
    accentBorder: rgbaFromHex(accent, 0.58),
    accentText: lightenHex(accent, 0.42),
  };
}
