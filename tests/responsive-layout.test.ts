import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { computeDesktopPlayerLayout, computePlayerLayout, getMiniPlayerHeight, getPlayerHeaderHeight, getPlayerMetaHeight } from "../lib/player-layout";

const homeSource = readFileSync("app/(tabs)/index.tsx", "utf8");
const lyricsSource = readFileSync("components/player-lyrics.tsx", "utf8");
const settingsSource = readFileSync("components/player-settings.tsx", "utf8");
const callbackSource = readFileSync("app/oauth/callback.tsx", "utf8");
const appSettingsSource = readFileSync("app/settings.tsx", "utf8");
const themeLabSource = readFileSync("app/dev/theme-lab.tsx", "utf8");
const fluidPreviewSource = readFileSync("app/dev/fluid-preview.tsx", "utf8");
const rootLayoutSource = readFileSync("app/_layout.tsx", "utf8");

const insetProfiles = [
  { top: 24, bottom: 16, left: 0, right: 0 },
  { top: 28, bottom: 24, left: 0, right: 0 },
];

describe("Android responsive layout profiles", () => {
  it("keeps player geometry in logical dp independent of physical display density", () => {
    const logical = { width: 360, height: 800, insets: insetProfiles[0] };
    const baseline = computePlayerLayout(logical);
    for (const density of [1, 1.5, 2, 2.75, 3.5]) {
      const physicalWidth = Math.round(logical.width * density);
      const physicalHeight = Math.round(logical.height * density);
      const convertedToDp = { width: physicalWidth / density, height: physicalHeight / density, insets: logical.insets };
      const result = computePlayerLayout(convertedToDp);
      expect(result.cover.x).toBeCloseTo(baseline.cover.x, 0);
      expect(result.cover.y).toBeCloseTo(baseline.cover.y, 0);
      expect(result.cover.size).toBeCloseTo(baseline.cover.size, 0);
      expect(result.progressTop).toBeCloseTo(baseline.progressTop, 0);
      expect(result.transportTop).toBeCloseTo(baseline.transportTop, 0);
    }
  });

  it("keeps core controls and metadata within portrait and split-screen windows at large font scales", () => {
    const windows = [
      { width: 320, height: 568, insets: insetProfiles[0] },
      { width: 360, height: 640, insets: insetProfiles[0] },
      { width: 393, height: 873, insets: insetProfiles[1] },
      { width: 360, height: 520, insets: { top: 0, bottom: 16, left: 0, right: 0 } },
    ];
    for (const fontScale of [1, 1.3, 1.5, 2]) {
      for (const window of windows) {
        const layout = computePlayerLayout({ ...window, fontScale });
        expect(layout.cover.size).toBeGreaterThanOrEqual(64);
        expect(layout.metaTop).toBeGreaterThan(layout.utilityActionsTop);
        expect(layout.progressTop).toBeGreaterThanOrEqual(layout.metaTop + getPlayerMetaHeight(fontScale) + 9);
        expect(layout.transportTop).toBeGreaterThanOrEqual(layout.progressTop);
        expect(layout.miniPlayerHeight).toBe(getMiniPlayerHeight(fontScale));
        expect(layout.headerHeight).toBe(getPlayerHeaderHeight(fontScale));
        expect(layout.miniCover.y).toBeGreaterThanOrEqual(layout.miniTop);
        expect(layout.miniCover.y + layout.miniCover.size).toBeLessThanOrEqual(window.height - window.insets.bottom + 0.01);
      }
    }
  });

  it("keeps landscape geometry valid at larger font scales", () => {
    for (const fontScale of [1, 1.3, 1.5, 2]) {
      const layout = computeDesktopPlayerLayout({
        width: 820,
        height: 360,
        insets: { top: 24, bottom: 20, left: 0, right: 0 },
        fontScale,
      });
      expect(layout.headerHeight).toBeGreaterThanOrEqual(42);
      expect(layout.panelTop).toBeGreaterThan(layout.headerTop + layout.headerHeight);
      expect(layout.miniPlayerHeight).toBeGreaterThanOrEqual(64);
      expect(layout.cover.x + layout.cover.size).toBeLessThan(layout.width - layout.contentRight);
    }
  });

  it("keeps player control dimensions stable and adapts library cards to narrow dp viewports", () => {
    for (const fontScale of [1, 1.3, 1.5, 2, 3]) {
      expect(getPlayerMetaHeight(fontScale)).toBe(getPlayerMetaHeight(1));
      expect(getPlayerHeaderHeight(fontScale)).toBe(getPlayerHeaderHeight(1));
      expect(getMiniPlayerHeight(fontScale)).toBe(getMiniPlayerHeight(1));
    }
    expect(rootLayoutSource).toContain("maxFontSizeMultiplier: 1.15");
    expect(homeSource).toContain("Math.min(154, Math.max(100, (windowWidth - insets.left - insets.right - 58) / 2))");
    expect(homeSource).toContain("const layoutScale = Math.min(1, windowWidth / 360)");
    expect(homeSource).toContain("transform: [{ scale: layoutScale }] }");
    expect(homeSource).toContain("size={21 * layoutScale}");
  });

  it("does not disable Android font scaling and scrolls text-heavy overlays", () => {
    expect(lyricsSource).not.toContain("allowFontScaling={false}");
    expect(homeSource).toContain("<ScrollView style={styles.actionSheetScroll}");
    expect(settingsSource).toContain("<ScrollView");
    expect(callbackSource).toContain("<ScrollView");
    expect(appSettingsSource).toContain("minWidth: 0, flexShrink: 1");
    expect(themeLabSource).toContain("<ScrollView");
    expect(fluidPreviewSource).toContain("flex: 1");
    expect(homeSource).not.toContain("PixelRatio.get(");
  });
});
