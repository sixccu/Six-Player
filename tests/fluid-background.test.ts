import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildFluidBaseColor,
  buildFluidBlobs,
  buildFluidPalette,
  FLUID_CORE_PEAK_ALPHA,
  FLUID_PALETTE_SIZE,
  hexToRgb,
  hexToRgba,
  hslToHex,
  normalizeCoverPalette,
  rgbToHsl,
} from "../lib/fluid-palette";
import { closedCurvePath, organicCorePath, organicPoints } from "../lib/fluid-shape";

const pluginSource = readFileSync("plugins/with-six-native.cjs", "utf8");
const playerSource = readFileSync("app/(tabs)/index.tsx", "utf8");
const fieldSource = readFileSync("components/fluid-color-field.tsx", "utf8");
const backgroundSource = readFileSync("components/player-fluid-background.tsx", "utf8");
const nativeBackgroundSource = readFileSync("native/android/SpicyDynamicBackgroundView.kt", "utf8");
const kawarpSource = readFileSync("native/android/KawarpBackground.kt", "utf8");

describe("fluid background palette", () => {
  it("derives a harmonious family from the cover dominant colour", () => {
    const palette = buildFluidPalette({ dominantColor: "#c4452f" });
    expect(palette).toHaveLength(FLUID_PALETTE_SIZE);
    for (const color of palette) expect(color).toMatch(/^#[0-9a-f]{6}$/);
    // Blobs must react to the artwork, so the family keeps its hue identity.
    const hues = palette.map((color) => {
      const { red, green, blue } = hexToRgb(color);
      return rgbToHsl(red, green, blue).hue;
    });
    const reference = rgbToHsl(...(Object.values(hexToRgb("#c4452f")) as [number, number, number])).hue;
    for (const hue of hues) {
      const difference = Math.abs(hue - reference);
      const separation = Math.min(difference, 1 - difference);
      expect(separation).toBeLessThan(0.2);
    }
  });

  it("keeps colourless covers neutral instead of inventing a hue", () => {
    const palette = buildFluidPalette({ dominantColor: "#4a4a4a" });
    for (const color of palette) {
      const { red, green, blue } = hexToRgb(color);
      expect(rgbToHsl(red, green, blue).saturation).toBeLessThan(0.12);
    }
  });

  it("anchors the field on the native cover palette when available", () => {
    const palette = buildFluidPalette({ dominantColor: "#101010", coverPalette: ["#1d3f8f", "#d94f2b", "#1d3f8f"] });
    expect(palette).toHaveLength(FLUID_PALETTE_SIZE);
    const blues = palette.filter((color) => {
      const { red, green, blue } = hexToRgb(color);
      return rgbToHsl(red, green, blue).hue > 0.5 && rgbToHsl(red, green, blue).hue < 0.72;
    });
    expect(blues.length).toBeGreaterThan(0);
  });

  it("sanitizes extracted cover colours", () => {
    expect(normalizeCoverPalette(["#ABCDEF", "#abcdef", "not-a-colour", "#123456"], 4)).toEqual(["#abcdef", "#123456"]);
    expect(normalizeCoverPalette(undefined)).toEqual([]);
  });

  it("builds a dark base tone that follows the artwork", () => {
    const warm = buildFluidBaseColor({ dominantColor: "#c4452f" });
    const cool = buildFluidBaseColor({ dominantColor: "#2f6fc4" });
    expect(warm).toMatch(/^#[0-9a-f]{6}$/);
    expect(cool).toMatch(/^#[0-9a-f]{6}$/);
    for (const color of [warm, cool]) {
      const { red, green, blue } = hexToRgb(color);
      expect(rgbToHsl(red, green, blue).lightness).toBeLessThan(0.12);
    }
  });
});

describe("fluid blob choreography", () => {
  it("covers the whole surface with oversized, off-screen masses", () => {
    const blobs = buildFluidBlobs();
    expect(blobs.length).toBeGreaterThanOrEqual(5);
    for (const blob of blobs) {
      // Every mass either straddles an edge or is wider/taller than the screen,
      // so the field never exposes an empty corner or a hard border.
      const bleedsPastEdge = blob.left <= 0 || blob.top <= 0 || blob.width >= 1 || blob.height >= 1;
      expect(bleedsPastEdge).toBe(true);
      // The masses jointly cover the surface: each one is big enough to hold the
      // centre on at least one axis, so no hole can appear between them.
      const spansCentre = blob.left + blob.width >= 0.5 && blob.top + blob.height >= 0.5;
      expect(spansCentre).toBe(true);
      // No visible circle: each mass is a cluster of several soft lights, never a
      // single radial spot, and it always spans most of the surface.
      expect(blob.width).toBeGreaterThan(0.6);
      expect(blob.height).toBeGreaterThan(0.6);
      expect(blob.opacity).toBeGreaterThan(0.2);
      expect(blob.opacity).toBeLessThan(0.75);
      expect(blob.opacity * FLUID_CORE_PEAK_ALPHA).toBeLessThan(0.75);
      // One irregular gradient per colour keeps the field light to render.
      expect(blob.cores).toHaveLength(1);
      for (const core of blob.cores) {
        // The light must stay inside its own box, and the gradient must reach
        // full transparency before the box edge.
        expect(core.cx + core.r).toBeLessThan(1.52);
        expect(core.cy + core.r).toBeLessThan(1.52);
        expect(core.cx - core.r).toBeGreaterThan(-0.48);
        expect(core.r).toBeGreaterThan(0.2);
        expect(core.strength).toBeGreaterThan(0.3);
      }
      expect(blob.morph).toBeGreaterThan(0);
      expect(blob.rotate).toBeGreaterThan(0);
      expect(blob.driftX).toBeGreaterThan(0);
      expect(blob.driftY).toBeGreaterThan(0);
    }
  });

  it("uses four independently moving color regions and strong organic distortion", () => {
    const colors = buildFluidBlobs(4).slice(0, 4);
    expect(colors).toHaveLength(4);
    expect(new Set(colors.map((blob) => blob.colorIndex))).toHaveLength(4);
    expect(colors.every((blob) => blob.cores.length === 1 && blob.morph >= 0.6 && blob.driftX >= 0.4)).toBe(true);
    expect(fieldSource).toContain("const CURVE_SAMPLES = 12");
    expect(fieldSource).toContain("useNativeDriver: true");
  });

  it("maps every mass onto the palette", () => {
    const blobs = buildFluidBlobs(FLUID_PALETTE_SIZE);
    const indices = blobs.map((blob) => blob.colorIndex);
    expect(indices.every((index) => index >= 0 && index < FLUID_PALETTE_SIZE)).toBe(true);
    expect(new Set(indices).size).toBeGreaterThan(1);
  });
});

describe("organic shapes", () => {
  it("builds irregular closed contours with no straight geometric outline", () => {
    const points = organicPoints(3.7, 40, 12, 0.2);
    expect(points).toHaveLength(12);
    const radii = points.map((point) => Math.hypot(point.x - 50, point.y - 50));
    const minimum = Math.min(...radii);
    const maximum = Math.max(...radii);
    expect(maximum - minimum).toBeGreaterThan(2);
    const path = closedCurvePath(points);
    expect(path.startsWith("M")).toBe(true);
    expect(path.endsWith("Z")).toBe(true);
    expect(path).toContain("C");
  });

  it("keeps paths deterministic so the field renders identically on every mount", () => {
    expect(organicCorePath(1.25, 50, 50, 40, 0.22, 12)).toBe(organicCorePath(1.25, 50, 50, 40, 0.22, 12));
    expect(organicCorePath(1.25, 50, 50, 40, 0.22, 12)).not.toBe(organicCorePath(2.25, 50, 50, 40, 0.22, 12));
  });
});

describe("fluid colour helpers", () => {
  it("converts hex to rgb, hsl and rgba", () => {
    expect(hexToRgb("#ffffff")).toEqual({ red: 255, green: 255, blue: 255 });
    expect(hexToRgb("#000")).toEqual({ red: 0, green: 0, blue: 0 });
    expect(hexToRgba("#ffffff", 0.5)).toBe("rgba(255,255,255,0.500)");
    expect(hexToRgb(hslToHex(0.5, 1, 0.5))).toEqual({ red: 0, green: 255, blue: 255 });
  });
});

describe("native cover palette extraction", () => {
  it("keeps the dominant colour and adds a separated multi-colour palette", () => {
    expect(pluginSource).toContain('result.putString("dominantColor"');
    expect(pluginSource).toContain("RGBToHSV");
    expect(pluginSource).toContain('result.putArray("coverColors", coverColors)');
    expect(pluginSource).toContain("selectedHues");
    expect(pluginSource).toContain("inJustDecodeBounds = true");
    expect(pluginSource).toContain("options.inSampleSize = sampleSize");
  });

  it("carries native cover data through the track and displays the active album art", () => {
    expect(playerSource).toContain("coverColors?: string[]");
    expect(playerSource).toContain("return nativeMetadata;");
    expect(playerSource).toContain("coverColors: embedded?.coverColors");
    expect(playerSource).toContain("coverColors: enrichedTrack.coverColors");
    expect(playerSource).toContain("const activeCover = useMemo(");
    expect(playerSource).toContain("const coverUri = pendingMiniTrack ? pendingMiniTrack.coverUri : activeTrack?.coverUri");
  });

  it("samples large native artwork and adapts visual complexity without touching audio", () => {
    expect(pluginSource).toContain("inJustDecodeBounds = true");
    expect(pluginSource).toContain("options.inSampleSize = sampleSize");
    expect(pluginSource).toContain("inPreferredConfig = android.graphics.Bitmap.Config.ARGB_8888");
    expect(pluginSource).toContain("bitmap.compress(android.graphics.Bitmap.CompressFormat.JPEG, 100, output)");
    expect(pluginSource).toContain('File(reactContext.cacheDir, "album-covers")');
    expect(pluginSource).toContain("artworkUriCache[uriString]");
    expect(pluginSource).toContain('result.putString("coverUri", coverUri)');
    expect(fieldSource).toContain('quality === "low" ? 3 : quality === "medium" ? 4 : 6');
    expect(backgroundSource).toContain('quality="medium"');
    expect(backgroundSource).toContain("blurRadius={useGpuCoverBlur ? 0 : COVER_BLUR_RADIUS}");
    expect(backgroundSource).toContain('palette={layer.palette.slice(0, 4)}');
    expect(fieldSource).toContain("nativeBlurField: { filter: [{ blur: 20 }] }");
    expect(fieldSource).toContain("const CURVE_SAMPLES = 12");
    expect(backgroundSource).toContain("function SpicyCoverMotion");
    expect(backgroundSource).toContain("const circles = [");
    expect(backgroundSource).toContain("useNativeDriver: true");
    expect(backgroundSource).toContain("borderRadius: circle.size / 2");
    expect(backgroundSource).not.toContain("makeArtworkMasses");
  });
});

describe("cover transition isolation", () => {
  it("invalidates old cover work and clears the visible album before decoding the next one", () => {
    expect(nativeBackgroundSource).toContain("workGeneration.incrementAndGet()");
    expect(nativeBackgroundSource).toContain("kawarp?.clearAlbum()");
    expect(nativeBackgroundSource).toContain("renderer.clear()");
  });

  it("does not recycle a Kawarp cover until the black shader has been drawn", () => {
    expect(kawarpSource).toContain("private val retiredAlbums");
    expect(kawarpSource).toContain("canvas.drawRect(0f, 0f, width, height, paint)");
    expect(kawarpSource).toContain("retiredAlbums.toList().forEach");
  });
});
