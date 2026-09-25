/**
 * Fluid background palette + mass choreography.
 *
 * The expanded player reproduces the organic "lava lamp" look of the Apple
 * Music now-playing screen: huge, extremely diffuse colour masses that drift,
 * deform and melt into each other forever. This module owns the pure parts of
 * that behaviour so they stay testable:
 *
 * 1. `buildFluidPalette` derives the colours of the masses from the cover art.
 * 2. `buildFluidBlobs` returns the deterministic choreography (placement, soft
 *    colour clusters, drift amplitudes) used by the renderer.
 *
 * A mass is deliberately **not** a single circle: it is a cluster of several
 * irregular lights placed asymmetrically, so the lit area has no geometric
 * outline and no defined circle edge.
 */

export type FluidCore = {
  /** Normalised centre of the light inside the mass box. */
  cx: number;
  cy: number;
  /** Normalised radius of the light, before its soft falloff. */
  r: number;
  /** Peak strength of the light, relative to the mass opacity. */
  strength: number;
};

export type FluidBlobSpec = {
  colorIndex: number;
  left: number;
  top: number;
  width: number;
  height: number;
  opacity: number;
  cores: FluidCore[];
  /** Index of the shared clock that drives this mass. */
  clock: 0 | 1 | 2;
  /** Phase offset, in turns, inside that clock. */
  phase: number;
  /** Drift direction, so neighbouring masses never travel in lockstep. */
  direction: 1 | -1;
  /** Travel distance as a fraction of the mass box. */
  driftX: number;
  driftY: number;
  /** Peak non-uniform scale deviation, which is what "melts" the mass. */
  morph: number;
  /** Slow rotation amplitude, in degrees. */
  rotate: number;
};

/** Durations of the three shared clocks, in milliseconds. */
export const FLUID_CLOCK_DURATIONS = [18000, 24000, 31000] as const;

/** Number of palette slots consumed by the field. */
export const FLUID_PALETTE_SIZE = 6;

/**
 * Peak alpha of a single light, before the mass opacity is applied. Lights
 * overlap heavily, so a single light stays well below full opacity while their
 * union reaches the luminous level of the reference app.
 */
export const FLUID_CORE_PEAK_ALPHA = 0.92;

const FALLBACK_COVER_COLOR = "#3a3a3a";

/**
 * Hue offsets stay small on purpose: Apple Music keeps the artwork identity, so
 * the masses must read as neighbouring shades of the same cover, never as an
 * unrelated rainbow. Saturation and lightness carry most of the variation.
 */
const HUE_OFFSETS = [-0.03, 0.035, -0.055, 0.06, 0.01, 0.075];
const LIGHTNESS_DELTAS = [0.05, -0.04, 0.02, -0.07, 0.08, -0.01];
const SATURATION_SCALES = [1, 0.94, 1.04, 0.9, 0.8, 1.08];

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

export function isValidHexColor(value: string | undefined): value is string {
  const raw = value?.trim().replace("#", "") ?? "";
  return /^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw);
}

function normalizeHex(value: string | undefined) {
  const raw = value?.replace("#", "").trim() ?? "";
  if (/^[0-9a-f]{3}$/i.test(raw)) {
    return `#${raw
      .split("")
      .map((channel) => `${channel}${channel}`)
      .join("")
      .toLowerCase()}`;
  }
  if (/^[0-9a-f]{6}$/i.test(raw)) return `#${raw.toLowerCase()}`;
  return FALLBACK_COVER_COLOR;
}

export function hexToRgb(value: string | undefined) {
  const hex = normalizeHex(value).slice(1);
  return {
    red: Number.parseInt(hex.slice(0, 2), 16),
    green: Number.parseInt(hex.slice(2, 4), 16),
    blue: Number.parseInt(hex.slice(4, 6), 16),
  };
}

export function rgbToHsl(red: number, green: number, blue: number) {
  const r = red / 255;
  const g = green / 255;
  const b = blue / 255;
  const maximum = Math.max(r, g, b);
  const minimum = Math.min(r, g, b);
  const lightness = (maximum + minimum) / 2;
  if (maximum === minimum) return { hue: 0, saturation: 0, lightness };
  const delta = maximum - minimum;
  const saturation = lightness > 0.5 ? delta / (2 - maximum - minimum) : delta / (maximum + minimum);
  let hue = 0;
  if (maximum === r) hue = (g - b) / delta + (g < b ? 6 : 0);
  else if (maximum === g) hue = (b - r) / delta + 2;
  else hue = (r - g) / delta + 4;
  return { hue: (hue / 6 + 1) % 1, saturation, lightness };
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

export function hslToHex(hue: number, saturation: number, lightness: number) {
  const normalizedHue = ((hue % 1) + 1) % 1;
  const safeSaturation = clamp(saturation, 0, 1);
  const safeLightness = clamp(lightness, 0, 1);
  if (safeSaturation === 0) {
    const channel = Math.round(safeLightness * 255)
      .toString(16)
      .padStart(2, "0");
    return `#${channel}${channel}${channel}`;
  }
  const q = safeLightness < 0.5 ? safeLightness * (1 + safeSaturation) : safeLightness + safeSaturation - safeLightness * safeSaturation;
  const p = 2 * safeLightness - q;
  const red = hueToRgb(p, q, normalizedHue + 1 / 3);
  const green = hueToRgb(p, q, normalizedHue);
  const blue = hueToRgb(p, q, normalizedHue - 1 / 3);
  return `#${[red, green, blue]
    .map((channel) => clamp(Math.round(channel * 255), 0, 255).toString(16).padStart(2, "0"))
    .join("")}`;
}

export function hexToRgba(value: string | undefined, alpha: number) {
  const { red, green, blue } = hexToRgb(value);
  return `rgba(${red},${green},${blue},${clamp(alpha, 0, 1).toFixed(3)})`;
}

export type FluidPaletteSource = {
  /** Average colour of the cover art, extracted natively. */
  dominantColor?: string;
  /** Richer palette extracted from the cover art, strongest colour first. */
  coverPalette?: string[];
  size?: number;
};

/**
 * Sanitises the palette extracted from the cover art, dropping invalid entries
 * and duplicates while keeping the original order.
 */
export function normalizeCoverPalette(coverPalette?: string[], limit = 5): string[] {
  if (!coverPalette?.length) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const color of coverPalette) {
    if (!isValidHexColor(color)) continue;
    const hex = normalizeHex(color);
    if (seen.has(hex)) continue;
    seen.add(hex);
    result.push(hex);
    if (result.length >= limit) break;
  }
  return result;
}

/**
 * Builds the colours of the masses from the current cover art.
 *
 * When the native reader supplied a multi-colour cover palette those colours
 * anchor the field, which is what makes different albums change character
 * instead of only brightness. Without a palette the dominant colour is expanded
 * into a harmonious family. A colourless cover stays near-neutral on purpose, so
 * the background never invents a hue the artwork does not own.
 */
export function buildFluidPalette({ dominantColor, coverPalette, size = FLUID_PALETTE_SIZE }: FluidPaletteSource = {}): string[] {
  const anchors = normalizeCoverPalette(coverPalette);

  const buildFromColor = (value: string, index: number) => {
    const { red, green, blue } = hexToRgb(value);
    const { hue, saturation, lightness } = rgbToHsl(red, green, blue);
    const offset = HUE_OFFSETS[index % HUE_OFFSETS.length];
    const saturationScale = SATURATION_SCALES[index % SATURATION_SCALES.length];
    const lightnessDelta = LIGHTNESS_DELTAS[index % LIGHTNESS_DELTAS.length];
    if (saturation < 0.1) {
      // Neutral artwork: keep the field grey instead of tinting it.
      return hslToHex(hue, Math.min(saturation, 0.06), clamp(lightness + lightnessDelta * 0.6, 0.14, 0.4));
    }
    return hslToHex(
      hue + offset,
      clamp(saturation * saturationScale, 0.28, 0.94),
      clamp(lightness + lightnessDelta, 0.26, 0.6),
    );
  };

  if (anchors.length >= 2) {
    return Array.from({ length: size }, (_value, index) => buildFromColor(anchors[index % anchors.length], index));
  }

  const { red, green, blue } = hexToRgb(anchors[0] ?? dominantColor);
  const { hue, saturation, lightness } = rgbToHsl(red, green, blue);

  if (saturation < 0.12) {
    const baseLightness = clamp(lightness > 0 ? lightness : 0.26, 0.2, 0.44);
    return Array.from({ length: size }, (_value, index) => {
      const delta = LIGHTNESS_DELTAS[index % LIGHTNESS_DELTAS.length];
      return hslToHex(hue, Math.min(saturation, 0.06), clamp(baseLightness + delta * 0.7, 0.14, 0.48));
    });
  }

  const baseSaturation = clamp(saturation * 1.05 + 0.18, 0.42, 0.92);
  const baseLightness = clamp(lightness, 0.4, 0.54);

  return Array.from({ length: size }, (_value, index) => {
    const hueOffset = HUE_OFFSETS[index % HUE_OFFSETS.length];
    const saturationScale = SATURATION_SCALES[index % SATURATION_SCALES.length];
    const lightnessDelta = LIGHTNESS_DELTAS[index % LIGHTNESS_DELTAS.length];
    return hslToHex(
      hue + hueOffset,
      clamp(baseSaturation * saturationScale, 0.32, 0.94),
      clamp(baseLightness + lightnessDelta, 0.26, 0.62),
    );
  });
}

/**
 * Deep, near-black tone the field sits on. It follows the artwork hue instead of
 * using pure black, which keeps the dark areas of the background from looking
 * grey next to the luminous masses.
 */
export function buildFluidBaseColor({ dominantColor, coverPalette }: FluidPaletteSource = {}) {
  const anchors = normalizeCoverPalette(coverPalette);
  const { red, green, blue } = hexToRgb(anchors[0] ?? dominantColor);
  const { hue, saturation } = rgbToHsl(red, green, blue);
  return hslToHex(hue, Math.min(saturation, 0.32), 0.05);
}

/**
 * Falloff used by the gradient stops.
 *
 * The reference backdrop is bright and saturated along the middle of each mass
 * and only then dissolves, so the curve is a short plateau followed by a
 * gaussian tail. A purely linear falloff would leave a perceptible ring where
 * the light ends.
 */
export function coreFalloff(progress: number, sharpness = 3.6, plateau = 0.1) {
  const clamped = clamp(progress, 0, 1);
  if (clamped <= plateau) return 1;
  const tail = (clamped - plateau) / (1 - plateau);
  return Math.exp(-sharpness * tail * tail);
}

/** Deterministic pseudo-random value in 0..1, stable across platforms. */
function seededValue(seed: number) {
  const value = Math.sin(seed * 12.9898) * 43758.5453;
  return value - Math.floor(value);
}

/**
 * Builds an irregular cluster of lights for one mass.
 *
 * The lights are placed asymmetrically and at different radii, so their union
 * reads as an amorphous colour pool instead of a circle. Total coverage is
 * intentionally larger than the mass box so the pool always bleeds past it.
 */
export function buildCoreCluster(seed: number, count = 4): FluidCore[] {
  const cores: FluidCore[] = [];
  for (let index = 0; index < count; index += 1) {
    const angle = seededValue(seed + index * 3.71) * Math.PI * 2;
    const distance = 0.14 + seededValue(seed + index * 7.13) * 0.44;
    const radius = 0.34 + seededValue(seed + index * 5.37) * 0.26;
    cores.push({
      cx: clamp(0.5 + Math.cos(angle) * distance, 0.1, 0.9),
      cy: clamp(0.5 + Math.sin(angle) * distance, 0.1, 0.9),
      r: radius,
      // The light that sits closest to the middle carries the cluster.
      strength: index === 0 ? 1 : 0.62 + seededValue(seed + index * 2.19) * 0.38,
    });
  }
  return cores;
}

/**
 * Blueprint of the mass field. Fractions are relative to the screen, so the same
 * composition covers portrait, landscape and split-screen: every mass is
 * oversized, anchored off-screen and reaches past the centre of the surface.
 */
type BlobBlueprint = Omit<FluidBlobSpec, "colorIndex" | "cores"> & { coreSeed: number; coreCount: number };

const BLUEPRINT: BlobBlueprint[] = [
  {
    left: -0.52,
    top: -0.36,
    width: 1.54,
    height: 1.02,
    opacity: 0.66,
    clock: 0,
    phase: 0.11,
    direction: 1,
    driftX: 0.42,
    driftY: 0.39,
    morph: 0.64,
    rotate: 5,
    coreSeed: 1.3,
    coreCount: 1,
  },
  {
    left: 0.44,
    top: -0.3,
    width: 1.4,
    height: 0.94,
    opacity: 0.6,
    clock: 1,
    phase: 0.33,
    direction: -1,
    driftX: 0.44,
    driftY: 0.4,
    morph: 0.68,
    rotate: 4.6,
    coreSeed: 2.9,
    coreCount: 1,
  },
  {
    left: -0.4,
    top: 0.44,
    width: 1.48,
    height: 0.96,
    opacity: 0.62,
    clock: 2,
    phase: 0.58,
    direction: 1,
    driftX: 0.42,
    driftY: 0.4,
    morph: 0.66,
    rotate: 5.2,
    coreSeed: 4.7,
    coreCount: 1,
  },
  {
    left: 0.4,
    top: 0.52,
    width: 1.44,
    height: 0.94,
    opacity: 0.58,
    clock: 0,
    phase: 0.79,
    direction: -1,
    driftX: 0.46,
    driftY: 0.42,
    morph: 0.62,
    rotate: 4.8,
    coreSeed: 6.1,
    coreCount: 1,
  },
  {
    left: 0.02,
    top: 0.04,
    width: 1.06,
    height: 0.7,
    opacity: 0.52,
    clock: 1,
    phase: 0.93,
    direction: 1,
    driftX: 0.18,
    driftY: 0.24,
    morph: 0.3,
    rotate: 3.6,
    coreSeed: 7.9,
    coreCount: 1,
  },
  {
    left: -0.22,
    top: -0.06,
    width: 1.72,
    height: 0.66,
    opacity: 0.46,
    clock: 2,
    phase: 0.26,
    direction: -1,
    driftX: 0.28,
    driftY: 0.16,
    morph: 0.17,
    rotate: 2.2,
    coreSeed: 9.4,
    coreCount: 1,
  },
];

export function buildFluidBlobs(paletteSize = FLUID_PALETTE_SIZE): FluidBlobSpec[] {
  return BLUEPRINT.map(({ coreSeed, coreCount, ...blob }, index) => ({
    ...blob,
    colorIndex: paletteSize > 0 ? index % paletteSize : 0,
    cores: buildCoreCluster(coreSeed, coreCount),
  }));
}

/** Palette slots consumed per mass, exported for the renderer. */
export const FLUID_BLOB_CORE_COUNTS = BLUEPRINT.map((blob) => blob.coreCount);
