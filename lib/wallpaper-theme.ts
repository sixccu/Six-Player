export type WallpaperTheme = {
  accent: string;
  secondary: string;
  tertiary: string;
  colors: string[];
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

function hexToHsl(value: string) {
  const hex = normalizeHex(value).slice(1);
  const red = Number.parseInt(hex.slice(0, 2), 16) / 255;
  const green = Number.parseInt(hex.slice(2, 4), 16) / 255;
  const blue = Number.parseInt(hex.slice(4, 6), 16) / 255;
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const lightness = (max + min) / 2;
  if (max === min) return { hue: 0, saturation: 0, lightness };
  const delta = max - min;
  const saturation = lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let hue = 0;
  if (max === red) hue = (green - blue) / delta + (green < blue ? 6 : 0);
  else if (max === green) hue = (blue - red) / delta + 2;
  else hue = (red - green) / delta + 4;
  return { hue: hue / 6, saturation, lightness };
}

function hueToRgb(p: number, q: number, t: number) {
  let next = t;
  if (next < 0) next += 1;
  if (next > 1) next -= 1;
  if (next < 1 / 6) return p + (q - p) * 6 * next;
  if (next < 1 / 2) return q;
  if (next < 2 / 3) return p + (q - p) * (2 / 3 - next) * 6;
  return p;
}

function hslToHex(hue: number, saturation: number, lightness: number) {
  if (saturation === 0) {
    const channel = Math.round(lightness * 255).toString(16).padStart(2, "0");
    return `#${channel}${channel}${channel}`;
  }
  const q = lightness < 0.5 ? lightness * (1 + saturation) : lightness + saturation - lightness * saturation;
  const p = 2 * lightness - q;
  const red = hueToRgb(p, q, hue + 1 / 3);
  const green = hueToRgb(p, q, hue);
  const blue = hueToRgb(p, q, hue - 1 / 3);
  return `#${[red, green, blue].map((channel) => Math.round(channel * 255).toString(16).padStart(2, "0")).join("")}`;
}

function paletteFromAccent(value: string) {
  const hsl = hexToHsl(value);
  const saturation = Math.max(0.28, hsl.saturation);
  const secondary = hslToHex((hsl.hue + 0.08) % 1, Math.min(1, saturation * 1.08), Math.max(0.2, Math.min(0.68, hsl.lightness + 0.04)));
  const tertiary = hslToHex((hsl.hue + 0.92) % 1, Math.min(1, saturation * 0.92), Math.max(0.16, Math.min(0.58, hsl.lightness - 0.08)));
  return [normalizeHex(value), secondary, tertiary];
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
  const colors = paletteFromAccent(value ?? DEFAULT_WALLPAPER_ACCENT);
  const accent = colors[0];
  return {
    accent,
    secondary: colors[1],
    tertiary: colors[2],
    colors,
    accentSoft: rgbaFromHex(accent, 0.42),
    accentSurface: rgbaFromHex(accent, 0.18),
    accentBorder: rgbaFromHex(accent, 0.58),
    accentText: lightenHex(accent, 0.42),
  };
}
